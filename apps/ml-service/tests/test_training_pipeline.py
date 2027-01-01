"""End-to-end smoke tests for training, ensemble optimization, and evaluation scripts."""

import json
from pathlib import Path
import subprocess
import sys
from PIL import Image

SERVICE_ROOT = Path(__file__).resolve().parent.parent


def _create_synthetic_dataset(base_dir: Path) -> None:
    for label_name, base_color in [("real", (200, 170, 150)), ("fake", (140, 120, 190))]:
        for vid in range(5):
            vid_dir = base_dir / label_name / f"vid_{vid}"
            vid_dir.mkdir(parents=True, exist_ok=True)
            for frame_idx in range(2):
                img = Image.new("RGB", (96, 96), color=base_color)
                img.save(vid_dir / f"frame_{frame_idx}.jpg", format="JPEG")


def test_training_ensemble_and_evaluation_cli(tmp_path: Path) -> None:
    data_dir = tmp_path / "dataset"
    _create_synthetic_dataset(data_dir)

    run1_dir = tmp_path / "run_1"
    run2_dir = tmp_path / "run_2"
    ens_dir = tmp_path / "ensemble"
    eval_dir = tmp_path / "eval_out"

    # Train Model 1 (no pretrained download needed in offline tests)
    res1 = subprocess.run(
        [
            sys.executable,
            str(SERVICE_ROOT / "training" / "train.py"),
            "--data-dir",
            str(data_dir),
            "--arch",
            "resnet18",
            "--image-size",
            "64",
            "--batch-size",
            "4",
            "--warmup-epochs",
            "1",
            "--epochs",
            "1",
            "--num-workers",
            "0",
            "--device",
            "cpu",
            "--no-pretrained",
            "--calibrate-temperature",
            "--output-dir",
            str(run1_dir),
        ],
        capture_output=True,
        text=True,
        check=False,
    )
    assert res1.returncode == 0, f"train.py failed:\n{res1.stdout}\n{res1.stderr}"
    assert (run1_dir / "best_model.pt").exists()
    assert (run1_dir / "eval_metrics.json").exists()
    assert (run1_dir / "training_curves.png").exists()

    # Train Model 2
    res2 = subprocess.run(
        [
            sys.executable,
            str(SERVICE_ROOT / "training" / "train.py"),
            "--data-dir",
            str(data_dir),
            "--arch",
            "mobilenetv3_small_050",
            "--image-size",
            "64",
            "--batch-size",
            "4",
            "--warmup-epochs",
            "1",
            "--epochs",
            "1",
            "--num-workers",
            "0",
            "--device",
            "cpu",
            "--no-pretrained",
            "--output-dir",
            str(run2_dir),
        ],
        capture_output=True,
        text=True,
        check=False,
    )
    assert res2.returncode == 0, f"train.py (model 2) failed:\n{res2.stdout}\n{res2.stderr}"

    serving_dir = tmp_path / "serving_ckpts"
    # Build Ensemble + test portable export
    res_ens = subprocess.run(
        [
            sys.executable,
            str(SERVICE_ROOT / "training" / "train_ensemble.py"),
            "--checkpoints",
            str(run1_dir / "best_model.pt"),
            str(run2_dir / "best_model.pt"),
            "--val-csv",
            str(run1_dir / "val_split.csv"),
            "--test-csv",
            str(run1_dir / "test_split.csv"),
            "--batch-size",
            "4",
            "--device",
            "cpu",
            "--export-to-serving",
            "--serving-dir",
            str(serving_dir),
            "--output-dir",
            str(ens_dir),
        ],
        capture_output=True,
        text=True,
        check=False,
    )
    assert res_ens.returncode == 0, f"train_ensemble.py failed:\n{res_ens.stdout}\n{res_ens.stderr}"
    manifest = json.loads((ens_dir / "ensemble_manifest.json").read_text(encoding="utf-8"))
    assert len(manifest["members"]) == 2
    exported_manifest_path = serving_dir / "ensemble_manifest.json"
    assert exported_manifest_path.exists()
    exported_manifest = json.loads(exported_manifest_path.read_text(encoding="utf-8"))
    assert exported_manifest["members"][0]["checkpoint_path"].startswith("members/")
    assert (serving_dir / exported_manifest["members"][0]["checkpoint_path"]).exists()

    # Standalone Cross-Dataset / Test Evaluation
    res_eval = subprocess.run(
        [
            sys.executable,
            str(SERVICE_ROOT / "training" / "evaluate.py"),
            "--checkpoint",
            str(ens_dir / "ensemble_manifest.json"),
            "--test-csv",
            str(run1_dir / "test_split.csv"),
            "--batch-size",
            "4",
            "--device",
            "cpu",
            "--output-dir",
            str(eval_dir),
        ],
        capture_output=True,
        text=True,
        check=False,
    )
    assert res_eval.returncode == 0, f"evaluate.py failed:\n{res_eval.stdout}\n{res_eval.stderr}"
    eval_json = json.loads((eval_dir / "eval_metrics.json").read_text(encoding="utf-8"))
    assert "macro_f1" in eval_json["metrics"]
