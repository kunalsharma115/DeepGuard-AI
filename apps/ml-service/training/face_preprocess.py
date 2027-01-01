"""
Offline face extraction and perceptual deduplication tool for preparing deepfake datasets.

Extracts representative frames from videos (or loads images), crops padded square faces,
computes 64-bit difference hashes (dHash) to drop near-duplicate frames, and writes a
metadata CSV with strict `group_id` tracking to prevent data leakage across splits.
"""

import argparse
import csv
from pathlib import Path
import sys
import cv2
import numpy as np
from PIL import Image
from tqdm import tqdm

SERVICE_ROOT = Path(__file__).resolve().parent.parent
if str(SERVICE_ROOT) not in sys.path:
    sys.path.insert(0, str(SERVICE_ROOT))

from app.preprocessing.face_extractor import FaceExtractor


IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}
VIDEO_EXTS = {".mp4", ".mov", ".avi", ".mkv", ".webm"}


def compute_dhash(image: Image.Image, hash_size: int = 8) -> str:
    """Computes a 64-bit perceptual difference hash (hex string) for near-duplicate checks."""
    gray = image.convert("L").resize((hash_size + 1, hash_size), Image.Resampling.LANCZOS)
    pixels = np.asarray(gray, dtype=np.int16)
    diff = pixels[:, 1:] > pixels[:, :-1]
    bits = "".join("1" if bit else "0" for bit in diff.flatten())
    return f"{int(bits, 2):016x}"


def hamming_distance_hex(h1: str, h2: str) -> int:
    return (int(h1, 16) ^ int(h2, 16)).bit_count()


def extract_from_video(
    video_path: Path,
    out_dir: Path,
    extractor: FaceExtractor,
    max_frames: int,
    dedup_hamming: int,
    require_face: bool,
) -> list[tuple[Path, str, bool]]:
    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        return []

    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    if total_frames <= 0:
        cap.release()
        return []

    num_sample = min(max_frames, total_frames)
    if num_sample == 1:
        indices = [0]
    else:
        step = (total_frames - 1) / (num_sample - 1)
        indices = sorted({int(round(i * step)) for i in range(num_sample)})

    saved: list[tuple[Path, str, bool]] = []
    seen_hashes: list[str] = []

    for idx in indices:
        cap.set(cv2.CAP_PROP_POS_FRAMES, idx)
        ok, bgr = cap.read()
        if not ok or bgr is None:
            continue
        rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
        res = extractor.extract(Image.fromarray(rgb))
        if require_face and not res.face_detected:
            continue

        dhash = compute_dhash(res.cropped_rgb)
        if any(hamming_distance_hex(dhash, prev) <= dedup_hamming for prev in seen_hashes):
            continue
        seen_hashes.append(dhash)

        out_path = out_dir / f"{video_path.stem}_f{idx:05d}.jpg"
        res.cropped_rgb.save(out_path, format="JPEG", quality=95)
        saved.append((out_path, dhash, res.face_detected))

    cap.release()
    return saved


def main() -> None:
    parser = argparse.ArgumentParser(description="Prepare face crops and group-safe metadata CSV")
    parser.add_argument("--input-dir", type=Path, required=True, help="Directory with raw videos or images")
    parser.add_argument("--output-dir", type=Path, required=True, help="Directory to write face crops")
    parser.add_argument("--metadata-csv", type=Path, required=True, help="Output CSV path (appends if exists)")
    parser.add_argument("--label", choices=["real", "fake"], required=True, help="Class label for input-dir")
    parser.add_argument("--source-dataset", type=str, default="custom", help="Dataset source tag")
    parser.add_argument("--max-frames-per-video", type=int, default=16)
    parser.add_argument("--detector", choices=["opencv_haar", "retinaface"], default="opencv_haar")
    parser.add_argument("--dedup-hamming", type=int, default=4, help="Max dHash Hamming distance treated as duplicate")
    parser.add_argument("--allow-no-face", action="store_true", help="Keep center-crop fallback if no face detected")
    args = parser.parse_args()

    label_int = 0 if args.label == "real" else 1
    args.output_dir.mkdir(parents=True, exist_ok=True)
    args.metadata_csv.parent.mkdir(parents=True, exist_ok=True)

    extractor = FaceExtractor(backend=args.detector)
    files = sorted(p for p in args.input_dir.rglob("*") if p.is_file())
    write_header = not args.metadata_csv.exists()

    rows: list[dict[str, str | int]] = []
    for file_path in tqdm(files, desc=f"Extracting {args.label} faces"):
        ext = file_path.suffix.lower()
        group_id = f"{args.source_dataset}_{args.label}_{file_path.stem}"

        if ext in VIDEO_EXTS:
            extracted = extract_from_video(
                video_path=file_path,
                out_dir=args.output_dir,
                extractor=extractor,
                max_frames=args.max_frames_per_video,
                dedup_hamming=args.dedup_hamming,
                require_face=not args.allow_no_face,
            )
            for out_path, dhash, face_detected in extracted:
                rows.append(
                    {
                        "image_path": str(out_path.resolve()),
                        "label": label_int,
                        "group_id": group_id,
                        "identity_id": group_id,
                        "source_dataset": args.source_dataset,
                        "dhash": dhash,
                        "face_detected": int(face_detected),
                    }
                )
        elif ext in IMAGE_EXTS:
            try:
                with Image.open(file_path) as img:
                    res = extractor.extract(img.convert("RGB"))
            except Exception:
                continue
            if not args.allow_no_face and not res.face_detected:
                continue
            dhash = compute_dhash(res.cropped_rgb)
            out_path = args.output_dir / f"{file_path.stem}.jpg"
            res.cropped_rgb.save(out_path, format="JPEG", quality=95)
            rows.append(
                {
                    "image_path": str(out_path.resolve()),
                    "label": label_int,
                    "group_id": group_id,
                    "identity_id": group_id,
                    "source_dataset": args.source_dataset,
                    "dhash": dhash,
                    "face_detected": int(res.face_detected),
                }
            )

    fieldnames = [
        "image_path",
        "label",
        "group_id",
        "identity_id",
        "source_dataset",
        "dhash",
        "face_detected",
    ]
    with args.metadata_csv.open("a", newline="", encoding="utf-8") as fp:
        writer = csv.DictWriter(fp, fieldnames=fieldnames)
        if write_header:
            writer.writeheader()
        writer.writerows(rows)

    print(f"Saved {len(rows)} face samples to {args.output_dir} and updated {args.metadata_csv}")


if __name__ == "__main__":
    main()
