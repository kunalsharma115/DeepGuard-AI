"""
Standalone unseen test & cross-dataset evaluation script for saved checkpoints or ensembles.
"""

import argparse
import json
from pathlib import Path
import sys
import numpy as np
from PIL import Image
from tqdm import tqdm

SERVICE_ROOT = Path(__file__).resolve().parent.parent
if str(SERVICE_ROOT) not in sys.path:
    sys.path.insert(0, str(SERVICE_ROOT))

from app.config import Settings
from app.models.detector import load_detector_engine
from training.dataset import load_metadata_dataframe
from training.metrics import compute_classification_metrics, save_evaluation_plots
from training.train import metadata_from_folder


def main() -> None:
    parser = argparse.ArgumentParser(description="Evaluate a trained DeepGuard checkpoint or ensemble")
    parser.add_argument("--checkpoint", type=Path, required=True, help="Path to .pt checkpoint or ensemble_manifest.json")
    parser.add_argument("--test-csv", type=Path, default=None, help="Metadata CSV of unseen/cross-dataset media")
    parser.add_argument("--test-dir", type=Path, default=None, help="Alternative directory with real/ and fake/ folders")
    parser.add_argument("--threshold", type=float, default=None, help="Override checkpoint decision threshold")
    parser.add_argument("--batch-size", type=int, default=32)
    parser.add_argument("--output-dir", type=Path, default=Path("runs/eval_report"))
    parser.add_argument("--device", type=str, default="auto")
    args = parser.parse_args()

    args.output_dir.mkdir(parents=True, exist_ok=True)
    if args.test_csv is None:
        if args.test_dir is None:
            raise ValueError("Provide either --test-csv or --test-dir.")
        csv_path = metadata_from_folder(args.test_dir, args.output_dir / "eval_metadata.csv")
    else:
        csv_path = args.test_csv

    df = load_metadata_dataframe(csv_path)
    settings = Settings(checkpoint_path=args.checkpoint, device=args.device)
    engine = load_detector_engine(settings)

    threshold = (
        float(args.threshold)
        if args.threshold is not None
        else float(engine.metadata.default_threshold)
    )

    scores: list[float] = []
    paths = df["resolved_path"].tolist()
    for start in tqdm(range(0, len(paths), args.batch_size), desc="Evaluating"):
        batch_paths = paths[start : start + args.batch_size]
        batch_images = []
        for p in batch_paths:
            with Image.open(p) as img:
                batch_images.append(img.convert("RGB"))
        scores.extend(engine.predict_images(batch_images))

    y_true = df["label"].to_numpy()
    y_scores = np.asarray(scores, dtype=np.float64)

    metrics = compute_classification_metrics(y_true, y_scores, threshold=threshold)
    save_evaluation_plots(y_true, y_scores, threshold, args.output_dir)

    report = {
        "model_version": engine.metadata.model_version,
        "architecture": engine.metadata.architecture,
        "trained_on_deepfakes": engine.metadata.trained_on_deepfakes,
        "is_calibrated": engine.metadata.is_calibrated,
        "checkpoint_status": engine.metadata.checkpoint_status,
        "dataset_csv": str(csv_path),
        "metrics": metrics,
    }
    (args.output_dir / "eval_metrics.json").write_text(json.dumps(report, indent=2), encoding="utf-8")

    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
