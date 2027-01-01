"""
Prepares a compact, balanced, leakage-free face-cropped ZIP bundle for Google Colab training
from existing local datasets (FaceForensics++ crops, Celeb-DF v2 videos, and synthetic images).

Outputs:
  <output-dir>/
    images/<source>/<label>/*.jpg
    metadata.csv              (relative image_path, label, group_id, identity_id, source_dataset)
  <output-dir>/../colab_dataset_bundle.zip
"""

import argparse
import csv
from pathlib import Path
import random
import re
import sys
import zipfile
import cv2
from PIL import Image
from tqdm import tqdm

SERVICE_ROOT = Path(__file__).resolve().parent.parent
if str(SERVICE_ROOT) not in sys.path:
    sys.path.insert(0, str(SERVICE_ROOT))

from app.preprocessing.face_extractor import FaceExtractor
from training.face_preprocess import compute_dhash, hamming_distance_hex

IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}
VIDEO_EXTS = {".mp4", ".mov", ".avi", ".mkv", ".webm"}


def extract_ffpp_group_id(filename: str, label_name: str) -> str:
    """
    Parses video ID from filenames like '000.mp4_100_10.jpg' or '000_003.mp4_10_1.jpg'
    so all frames from the same source video stay strictly in one split.
    """
    match = re.match(r"^([^.]+)\.mp4", filename)
    stem = match.group(1) if match else Path(filename).stem
    return f"ffpp_{label_name}_{stem}"


def collect_from_face_folder(
    folder: Path,
    label_int: int,
    label_name: str,
    source_name: str,
    out_images_dir: Path,
    bundle_root: Path,
    max_samples: int,
    target_size: int,
    seed: int,
    parse_ffpp_group: bool,
) -> list[dict]:
    if not folder.exists():
        return []

    all_files = sorted(p for p in folder.iterdir() if p.is_file() and p.suffix.lower() in IMAGE_EXTS)
    if not all_files:
        return []

    rng = random.Random(seed)
    if len(all_files) > max_samples:
        # Stratified uniform sampling across sorted filenames preserves video diversity
        step = len(all_files) / max_samples
        selected = [all_files[int(i * step)] for i in range(max_samples)]
    else:
        selected = list(all_files)
    rng.shuffle(selected)

    dest_dir = out_images_dir / source_name / label_name
    dest_dir.mkdir(parents=True, exist_ok=True)

    rows: list[dict] = []
    for idx, src_path in enumerate(tqdm(selected, desc=f"{source_name}/{label_name}")):
        group_id = (
            extract_ffpp_group_id(src_path.name, label_name)
            if parse_ffpp_group
            else f"{source_name}_{label_name}_{src_path.stem}"
        )
        out_name = f"{source_name}_{label_name}_{idx:06d}.jpg"
        out_path = dest_dir / out_name
        try:
            with Image.open(src_path) as img:
                rgb = img.convert("RGB")
                if rgb.size != (target_size, target_size):
                    rgb = rgb.resize((target_size, target_size), Image.Resampling.BILINEAR)
                rgb.save(out_path, format="JPEG", quality=92)
                dhash = compute_dhash(rgb)
        except Exception:
            continue

        rows.append(
            {
                "image_path": out_path.relative_to(bundle_root).as_posix(),
                "label": label_int,
                "group_id": group_id,
                "identity_id": group_id,
                "source_dataset": source_name,
                "dhash": dhash,
            }
        )
    return rows


def collect_from_videos(
    video_dirs: list[Path],
    label_int: int,
    label_name: str,
    source_name: str,
    out_images_dir: Path,
    bundle_root: Path,
    max_samples: int,
    frames_per_video: int,
    target_size: int,
    detector_backend: str,
    seed: int,
) -> list[dict]:
    videos: list[Path] = []
    for d in video_dirs:
        if d.exists():
            videos.extend(sorted(p for p in d.rglob("*") if p.is_file() and p.suffix.lower() in VIDEO_EXTS))
    if not videos:
        return []

    rng = random.Random(seed)
    rng.shuffle(videos)

    extractor = FaceExtractor(backend=detector_backend)
    dest_dir = out_images_dir / source_name / label_name
    dest_dir.mkdir(parents=True, exist_ok=True)

    rows: list[dict] = []
    pbar = tqdm(videos, desc=f"{source_name}/{label_name} videos")
    for vid_path in pbar:
        if len(rows) >= max_samples:
            break

        cap = cv2.VideoCapture(str(vid_path))
        total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
        if not cap.isOpened() or total_frames <= 0:
            cap.release()
            continue

        num_sample = min(frames_per_video, total_frames)
        step = (total_frames - 1) / max(1, num_sample - 1)
        indices = [0] if num_sample == 1 else sorted({int(round(i * step)) for i in range(num_sample)})

        group_id = f"{source_name}_{label_name}_{vid_path.stem}"
        seen_hashes: list[str] = []

        for frame_idx in indices:
            if len(rows) >= max_samples:
                break
            cap.set(cv2.CAP_PROP_POS_FRAMES, frame_idx)
            ok, bgr = cap.read()
            if not ok or bgr is None:
                continue
            rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
            res = extractor.extract(Image.fromarray(rgb))
            if not res.face_detected:
                continue

            dhash = compute_dhash(res.cropped_rgb)
            if any(hamming_distance_hex(dhash, prev) <= 4 for prev in seen_hashes):
                continue
            seen_hashes.append(dhash)

            crop = res.cropped_rgb.resize((target_size, target_size), Image.Resampling.BILINEAR)
            out_path = dest_dir / f"{vid_path.stem}_f{frame_idx:05d}.jpg"
            crop.save(out_path, format="JPEG", quality=92)
            rows.append(
                {
                    "image_path": out_path.relative_to(bundle_root).as_posix(),
                    "label": label_int,
                    "group_id": group_id,
                    "identity_id": group_id,
                    "source_dataset": source_name,
                    "dhash": dhash,
                }
            )
        cap.release()
    return rows


def main() -> None:
    parser = argparse.ArgumentParser(description="Bundle local face datasets into a Colab training ZIP")
    parser.add_argument("--ffpp-root", type=Path, default=Path("datasets/ffpp"))
    parser.add_argument("--celebdf-root", type=Path, default=Path("datasets/celebdf"))
    parser.add_argument("--synthetic-root", type=Path, default=Path("datasets/synthetic"))
    parser.add_argument("--output-dir", type=Path, default=Path("colab_bundle"))
    parser.add_argument("--zip-path", type=Path, default=Path("colab_dataset_bundle.zip"))
    parser.add_argument("--ffpp-per-class", type=int, default=6000)
    parser.add_argument("--celebdf-per-class", type=int, default=5000)
    parser.add_argument("--synthetic-per-class", type=int, default=4000)
    parser.add_argument("--target-size", type=int, default=256)
    parser.add_argument("--detector", choices=["opencv_haar", "retinaface"], default="opencv_haar")
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    bundle_root = args.output_dir.resolve()
    images_dir = bundle_root / "images"
    images_dir.mkdir(parents=True, exist_ok=True)

    all_rows: list[dict] = []

    # 1. FaceForensics++ pre-cropped faces (from RghDeep/dataset)
    if args.ffpp_root.exists() and args.ffpp_per_class > 0:
        half_train = int(args.ffpp_per_class * 0.8)
        half_val = args.ffpp_per_class - half_train
        all_rows.extend(collect_from_face_folder(args.ffpp_root / "train" / "real", 0, "real", "ffpp", images_dir, bundle_root, half_train, args.target_size, args.seed, True))
        all_rows.extend(collect_from_face_folder(args.ffpp_root / "val" / "real", 0, "real", "ffpp_val", images_dir, bundle_root, half_val, args.target_size, args.seed + 1, True))
        all_rows.extend(collect_from_face_folder(args.ffpp_root / "train" / "fake", 1, "fake", "ffpp", images_dir, bundle_root, half_train, args.target_size, args.seed + 2, True))
        all_rows.extend(collect_from_face_folder(args.ffpp_root / "val" / "fake", 1, "fake", "ffpp_val", images_dir, bundle_root, half_val, args.target_size, args.seed + 3, True))

    # 2. Celeb-DF v2 video face extraction
    if args.celebdf_root.exists() and args.celebdf_per_class > 0:
        all_rows.extend(
            collect_from_videos(
                [args.celebdf_root / "Celeb-real", args.celebdf_root / "YouTube-real"],
                0,
                "real",
                "celebdf",
                images_dir,
                bundle_root,
                args.celebdf_per_class,
                frames_per_video=10,
                target_size=args.target_size,
                detector_backend=args.detector,
                seed=args.seed,
            )
        )
        all_rows.extend(
            collect_from_videos(
                [args.celebdf_root / "Celeb-synthesis"],
                1,
                "fake",
                "celebdf",
                images_dir,
                bundle_root,
                args.celebdf_per_class,
                frames_per_video=4,
                target_size=args.target_size,
                detector_backend=args.detector,
                seed=args.seed + 1,
            )
        )

    # 3. Synthetic AI vs Real faces (Downloads/Dataset)
    if args.synthetic_root.exists() and args.synthetic_per_class > 0:
        real_dir = args.synthetic_root / "Train" / "Real"
        if not real_dir.exists():
            real_dir = args.synthetic_root / "Test" / "Real"
        fake_dir = args.synthetic_root / "Train" / "Fake"
        if not fake_dir.exists():
            fake_dir = args.synthetic_root / "Test" / "Fake"

        all_rows.extend(collect_from_face_folder(real_dir, 0, "real", "synthetic", images_dir, bundle_root, args.synthetic_per_class, args.target_size, args.seed, False))
        all_rows.extend(collect_from_face_folder(fake_dir, 1, "fake", "synthetic", images_dir, bundle_root, args.synthetic_per_class, args.target_size, args.seed + 1, False))

    if not all_rows:
        raise RuntimeError("No samples collected. Verify dataset paths exist.")

    csv_path = bundle_root / "metadata.csv"
    fieldnames = ["image_path", "label", "group_id", "identity_id", "source_dataset", "dhash"]
    with csv_path.open("w", newline="", encoding="utf-8") as fp:
        writer = csv.DictWriter(fp, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(all_rows)

    real_cnt = sum(1 for r in all_rows if r["label"] == 0)
    fake_cnt = sum(1 for r in all_rows if r["label"] == 1)
    print(f"Prepared {len(all_rows)} images (REAL={real_cnt}, FAKE={fake_cnt}) -> {csv_path}")

    zip_out = args.zip_path.resolve()
    with zipfile.ZipFile(zip_out, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for file_path in tqdm(sorted(bundle_root.rglob("*")), desc="Creating ZIP"):
            if file_path.is_file():
                zf.write(file_path, arcname=file_path.relative_to(bundle_root).as_posix())

    size_mb = zip_out.stat().st_size / (1024 * 1024)
    print(f"Created Colab bundle ZIP: {zip_out} ({size_mb:.1f} MB)")


if __name__ == "__main__":
    main()
