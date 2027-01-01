"""
Multi-backbone Ensemble training & calibration script for DeepGuard AI.

Combines 2+ trained deepfake checkpoints (for example, EfficientNet-B4 + ConvNeXt-Tiny + Xception)
using validation-optimized ensemble weights and optional temperature calibration, then
evaluates ensemble gains against each individual model on the unseen test split.
"""

import argparse
import json
from pathlib import Path
import shutil
import sys
import numpy as np
from scipy.optimize import minimize
import torch
from torch.utils.data import DataLoader

SERVICE_ROOT = Path(__file__).resolve().parent.parent
if str(SERVICE_ROOT) not in sys.path:
    sys.path.insert(0, str(SERVICE_ROOT))

from app.models.detector import load_single_checkpoint, resolve_device
from training.dataset import DeepfakeImageDataset, build_eval_transform, load_metadata_dataframe
from training.metrics import (
    compute_classification_metrics,
    save_evaluation_plots,
    select_optimal_threshold,
)
from training.train import collect_logits, fit_temperature_scaling


def optimize_ensemble_weights(
    val_probs_list: list[np.ndarray], val_labels: np.ndarray
) -> list[float]:
    """Finds non-negative simplex weights minimizing validation binary cross-entropy."""
    num_models = len(val_probs_list)
    stacked = np.stack(val_probs_list, axis=0)  # [M, N]
    eps = 1e-6

    def loss_fn(weights: np.ndarray) -> float:
        w = weights / np.sum(weights)
        blended = np.clip(np.dot(w, stacked), eps, 1.0 - eps)
        bce = -np.mean(
            val_labels * np.log(blended) + (1.0 - val_labels) * np.log(1.0 - blended)
        )
        return float(bce)

    init_w = np.ones(num_models, dtype=np.float64) / num_models
    bounds = [(0.05, 1.0) for _ in range(num_models)]
    res = minimize(loss_fn, init_w, method="SLSQP", bounds=bounds)
    opt_w = np.maximum(res.x, 0.0)
    opt_w = opt_w / np.sum(opt_w)
    return [round(float(w), 4) for w in opt_w]


def main() -> None:
    parser = argparse.ArgumentParser(description="Optimize and export a DeepGuard ensemble")
    parser.add_argument("--checkpoints", nargs="+", type=Path, required=True)
    parser.add_argument("--val-csv", type=Path, required=True)
    parser.add_argument("--test-csv", type=Path, required=True)
    parser.add_argument("--output-dir", type=Path, default=Path("runs/ensemble_1"))
    parser.add_argument("--model-version", type=str, default="deepguard-ensemble-v1.0")
    parser.add_argument("--batch-size", type=int, default=32)
    parser.add_argument("--threshold-strategy", choices=["macro_f1", "youden", "target_fpr"], default="macro_f1")
    parser.add_argument("--use-tta", action="store_true")
    parser.add_argument("--export-to-serving", action="store_true")
    parser.add_argument("--serving-dir", type=Path, default=SERVICE_ROOT / "checkpoints")
    parser.add_argument("--device", type=str, default="auto")
    args = parser.parse_args()

    if len(args.checkpoints) < 2:
        raise ValueError("Provide at least 2 checkpoint paths to build an ensemble.")

    device = resolve_device(args.device)
    args.output_dir.mkdir(parents=True, exist_ok=True)

    val_df = load_metadata_dataframe(args.val_csv)
    test_df = load_metadata_dataframe(args.test_csv)

    val_probs_members: list[np.ndarray] = []
    test_probs_members: list[np.ndarray] = []
    val_labels_ref: np.ndarray | None = None
    test_labels_ref: np.ndarray | None = None
    member_configs: list[dict] = []
    individual_test_results: dict[str, dict] = {}

    for ckpt_path in args.checkpoints:
        member, payload = load_single_checkpoint(ckpt_path, device)
        member.model.to(device)
        img_size = member.preprocess_config.image_size

        val_loader = DataLoader(
            DeepfakeImageDataset(val_df, build_eval_transform(img_size)),
            batch_size=args.batch_size,
            shuffle=False,
        )
        test_loader = DataLoader(
            DeepfakeImageDataset(test_df, build_eval_transform(img_size)),
            batch_size=args.batch_size,
            shuffle=False,
        )

        val_logits, val_labels = collect_logits(member.model, val_loader, device)
        test_logits, test_labels = collect_logits(member.model, test_loader, device)
        val_labels_ref = val_labels
        test_labels_ref = test_labels

        temp = fit_temperature_scaling(val_logits, val_labels)
        val_probs = 1.0 / (1.0 + np.exp(-(val_logits / temp)))
        test_probs = 1.0 / (1.0 + np.exp(-(test_logits / temp)))

        val_probs_members.append(val_probs)
        test_probs_members.append(test_probs)

        member_thr = float(payload.get("decision_threshold", 0.5))
        member_name = f"{member.architecture}_{ckpt_path.stem}"
        individual_test_results[member_name] = compute_classification_metrics(
            test_labels, test_probs, threshold=member_thr
        )
        member_configs.append(
            {
                "checkpoint_path": str(ckpt_path.resolve()),
                "architecture": member.architecture,
                "temperature": temp,
            }
        )

    assert val_labels_ref is not None and test_labels_ref is not None
    weights = optimize_ensemble_weights(val_probs_members, val_labels_ref)
    for cfg, w in zip(member_configs, weights):
        cfg["weight"] = w

    val_ensemble = np.sum([w * p for w, p in zip(weights, val_probs_members)], axis=0)
    test_ensemble = np.sum([w * p for w, p in zip(weights, test_probs_members)], axis=0)

    optimal_threshold, val_metrics = select_optimal_threshold(
        val_labels_ref, val_ensemble, strategy=args.threshold_strategy
    )
    test_metrics = compute_classification_metrics(
        test_labels_ref, test_ensemble, threshold=optimal_threshold
    )
    save_evaluation_plots(test_labels_ref, test_ensemble, optimal_threshold, args.output_dir)

    manifest = {
        "model_version": args.model_version,
        "trained_on_deepfakes": True,
        "is_calibrated": True,
        "decision_threshold": optimal_threshold,
        "use_tta": args.use_tta,
        "members": member_configs,
    }
    (args.output_dir / "ensemble_manifest.json").write_text(
        json.dumps(manifest, indent=2), encoding="utf-8"
    )

    report = {
        "model_version": args.model_version,
        "weights": weights,
        "selected_threshold": optimal_threshold,
        "validation_metrics": val_metrics,
        "ensemble_test_metrics": test_metrics,
        "individual_member_test_metrics": individual_test_results,
    }
    (args.output_dir / "ensemble_eval_metrics.json").write_text(
        json.dumps(report, indent=2), encoding="utf-8"
    )

    if args.export_to_serving:
        serving_dir = args.serving_dir
        members_dir = serving_dir / "members"
        members_dir.mkdir(parents=True, exist_ok=True)

        portable_members: list[dict] = []
        for idx, cfg in enumerate(member_configs):
            src_ckpt = Path(cfg["checkpoint_path"])
            dst_name = f"member_{idx}_{cfg['architecture']}.pt"
            dst_ckpt = members_dir / dst_name
            shutil.copy2(src_ckpt, dst_ckpt)
            portable_members.append(
                {
                    **cfg,
                    "checkpoint_path": f"members/{dst_name}",
                }
            )

        serving_manifest_payload = {
            **manifest,
            "members": portable_members,
        }
        serving_manifest = serving_dir / "ensemble_manifest.json"
        serving_manifest.write_text(
            json.dumps(serving_manifest_payload, indent=2), encoding="utf-8"
        )
        print(f"Exported portable ensemble manifest to {serving_manifest}")

    print(
        f"Ensemble complete. Weights={weights}, Threshold={optimal_threshold:.4f}, "
        f"Test Macro-F1={test_metrics['macro_f1']}, Test ROC-AUC={test_metrics['roc_auc']}"
    )


if __name__ == "__main__":
    main()
