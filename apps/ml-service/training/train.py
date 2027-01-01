"""
Reproducible two-stage transfer learning & fine-tuning script for DeepGuard AI.

Features:
- Group-aware stratified train/val/test split (prevents frame/identity data leakage)
- Class imbalance handling (pos_weight BCE, WeightedRandomSampler, or Focal Loss)
- Two-stage training: frozen backbone warmup -> differential-LR full fine-tuning
- CosineAnnealingLR scheduler + early stopping on validation ROC-AUC
- Temperature scaling calibration + validation-based optimal threshold selection
- Automatic GPU (CUDA + AMP) with seamless CPU fallback
- Exports checkpoint, configs, split manifest, evaluation metrics, and plots
"""

import argparse
import json
from pathlib import Path
import random
import sys
import numpy as np
import pandas as pd
from scipy.optimize import minimize_scalar
import torch
import torch.nn as nn
from torch.utils.data import DataLoader
from tqdm import tqdm

SERVICE_ROOT = Path(__file__).resolve().parent.parent
if str(SERVICE_ROOT) not in sys.path:
    sys.path.insert(0, str(SERVICE_ROOT))

from app.models.detector import create_binary_backbone, resolve_device
from app.preprocessing.transforms import PreprocessConfig
from training.dataset import (
    DeepfakeImageDataset,
    build_eval_transform,
    build_train_transform,
    build_weighted_sampler,
    compute_pos_weight,
    group_stratified_split,
    load_metadata_dataframe,
)
from training.metrics import (
    compute_classification_metrics,
    save_evaluation_plots,
    save_training_curves,
    select_optimal_threshold,
)


def seed_everything(seed: int) -> None:
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    torch.cuda.manual_seed_all(seed)
    torch.backends.cudnn.deterministic = True
    torch.backends.cudnn.benchmark = False


class BinaryFocalLoss(nn.Module):
    def __init__(self, alpha: float = 0.25, gamma: float = 2.0) -> None:
        super().__init__()
        self.alpha = alpha
        self.gamma = gamma
        self.bce = nn.BCEWithLogitsLoss(reduction="none")

    def forward(self, logits: torch.Tensor, targets: torch.Tensor) -> torch.Tensor:
        bce_loss = self.bce(logits, targets)
        probs = torch.sigmoid(logits)
        pt = probs * targets + (1.0 - probs) * (1.0 - targets)
        alpha_t = self.alpha * targets + (1.0 - self.alpha) * (1.0 - targets)
        focal_weight = alpha_t * torch.pow(1.0 - pt, self.gamma)
        return (focal_weight * bce_loss).mean()


def metadata_from_folder(data_dir: Path, out_csv: Path) -> Path:
    """Convenience helper when user passes --data-dir containing real/ and fake/ folders."""
    exts = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}
    rows: list[dict] = []
    for folder_name, label in [("real", 0), ("fake", 1)]:
        sub = data_dir / folder_name
        if not sub.exists():
            continue
        for img_path in sorted(p for p in sub.rglob("*") if p.is_file() and p.suffix.lower() in exts):
            # If files sit in video subfolders (e.g. real/vid_01/frame_1.jpg), preserve parent folder as group_id
            rel_parent = img_path.parent.relative_to(sub)
            group_id = (
                f"{folder_name}_{rel_parent.as_posix()}"
                if str(rel_parent) != "."
                else f"{folder_name}_{img_path.stem}"
            )
            rows.append(
                {
                    "image_path": str(img_path.resolve()),
                    "label": label,
                    "group_id": group_id,
                    "identity_id": group_id,
                    "source_dataset": data_dir.name,
                }
            )
    if not rows:
        raise ValueError(f"No valid images found inside {data_dir}/real or {data_dir}/fake.")
    out_csv.parent.mkdir(parents=True, exist_ok=True)
    pd.DataFrame(rows).to_csv(out_csv, index=False)
    return out_csv


def set_backbone_trainable(model: nn.Module, trainable: bool) -> None:
    classifier = model.get_classifier() if hasattr(model, "get_classifier") else None
    classifier_params = set(classifier.parameters()) if isinstance(classifier, nn.Module) else set()
    for param in model.parameters():
        if param in classifier_params:
            param.requires_grad = True
        else:
            param.requires_grad = trainable


def fit_temperature_scaling(val_logits: np.ndarray, val_labels: np.ndarray) -> float:
    """Optimizes scalar temperature T > 0 on validation logits to calibrate probabilities."""
    logits_t = torch.tensor(val_logits, dtype=torch.float32)
    labels_t = torch.tensor(val_labels, dtype=torch.float32)
    bce = nn.BCEWithLogitsLoss()

    def nll(temp: float) -> float:
        return float(bce(logits_t / temp, labels_t).item())

    result = minimize_scalar(nll, bounds=(0.25, 5.0), method="bounded")
    return round(float(result.x), 4)


@torch.inference_mode()
def collect_logits(
    model: nn.Module, loader: DataLoader, device: torch.device
) -> tuple[np.ndarray, np.ndarray]:
    model.eval()
    all_logits: list[np.ndarray] = []
    all_labels: list[np.ndarray] = []
    for images, labels in loader:
        images = images.to(device, non_blocking=True)
        logits = model(images).squeeze(-1)
        all_logits.append(logits.detach().cpu().numpy())
        all_labels.append(labels.numpy())
    return np.concatenate(all_logits), np.concatenate(all_labels).astype(np.int64)


def run_epoch(
    model: nn.Module,
    loader: DataLoader,
    criterion: nn.Module,
    optimizer: torch.optim.Optimizer | None,
    scaler: torch.amp.GradScaler | None,
    device: torch.device,
    use_amp: bool,
) -> float:
    is_train = optimizer is not None
    model.train(is_train)
    running_loss = 0.0
    total_samples = 0

    for images, labels in tqdm(loader, leave=False, desc="Train" if is_train else "Val"):
        images = images.to(device, non_blocking=True)
        labels = labels.to(device, non_blocking=True)

        if is_train:
            optimizer.zero_grad(set_to_none=True)

        with torch.set_grad_enabled(is_train):
            with torch.amp.autocast(device_type=device.type, enabled=use_amp):
                logits = model(images).squeeze(-1)
                loss = criterion(logits, labels)

            if is_train and optimizer is not None:
                if scaler is not None and use_amp:
                    scaler.scale(loss).backward()
                    scaler.unscale_(optimizer)
                    torch.nn.utils.clip_grad_norm_(model.parameters(), max_norm=2.0)
                    scaler.step(optimizer)
                    scaler.update()
                else:
                    loss.backward()
                    torch.nn.utils.clip_grad_norm_(model.parameters(), max_norm=2.0)
                    optimizer.step()

        batch_size = images.size(0)
        running_loss += float(loss.item()) * batch_size
        total_samples += batch_size

    return running_loss / max(1, total_samples)


def main() -> None:
    parser = argparse.ArgumentParser(description="Train a DeepGuard AI deepfake detector")
    parser.add_argument("--metadata-csv", type=Path, default=None)
    parser.add_argument("--data-dir", type=Path, default=None, help="Alternative folder with real/ and fake/")
    parser.add_argument("--image-root", type=Path, default=None)
    parser.add_argument("--arch", type=str, default="efficientnet_b0")
    parser.add_argument("--model-version", type=str, default=None)
    parser.add_argument("--output-dir", type=Path, default=Path("runs/experiment_1"))
    parser.add_argument("--image-size", type=int, default=224)
    parser.add_argument("--batch-size", type=int, default=32)
    parser.add_argument("--warmup-epochs", type=int, default=2)
    parser.add_argument("--epochs", type=int, default=12)
    parser.add_argument("--lr", type=float, default=3e-4)
    parser.add_argument("--weight-decay", type=float, default=1e-4)
    parser.add_argument("--val-ratio", type=float, default=0.15)
    parser.add_argument("--test-ratio", type=float, default=0.15)
    parser.add_argument(
        "--imbalance-strategy",
        choices=["pos_weight", "sampler", "focal", "none"],
        default="pos_weight",
    )
    parser.add_argument(
        "--threshold-strategy",
        choices=["macro_f1", "youden", "target_fpr"],
        default="macro_f1",
    )
    parser.add_argument("--max-fpr", type=float, default=0.1)
    parser.add_argument("--patience", type=int, default=5)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--num-workers", type=int, default=2)
    parser.add_argument("--device", type=str, default="auto")
    parser.add_argument("--no-pretrained", action="store_true")
    parser.add_argument("--calibrate-temperature", action="store_true")
    parser.add_argument("--export-to-serving", action="store_true")
    args = parser.parse_args()

    seed_everything(args.seed)
    device = resolve_device(args.device)
    use_amp = device.type == "cuda"

    args.output_dir.mkdir(parents=True, exist_ok=True)
    model_version = args.model_version or f"deepguard-{args.arch}-v1.0"

    if args.metadata_csv is None:
        if args.data_dir is None:
            raise ValueError("Provide either --metadata-csv or --data-dir.")
        csv_path = metadata_from_folder(args.data_dir, args.output_dir / "generated_metadata.csv")
    else:
        csv_path = args.metadata_csv

    df = load_metadata_dataframe(csv_path, image_root=args.image_root)
    splits = group_stratified_split(
        df, val_ratio=args.val_ratio, test_ratio=args.test_ratio, seed=args.seed
    )

    # Save reproducible split manifests
    splits_payload = {
        "train_count": len(splits.train),
        "val_count": len(splits.val),
        "test_count": len(splits.test),
        "train_groups": sorted(splits.train["split_group"].unique().tolist()),
        "val_groups": sorted(splits.val["split_group"].unique().tolist()),
        "test_groups": sorted(splits.test["split_group"].unique().tolist()),
    }
    (args.output_dir / "splits.json").write_text(json.dumps(splits_payload, indent=2), encoding="utf-8")
    splits.train.to_csv(args.output_dir / "train_split.csv", index=False)
    splits.val.to_csv(args.output_dir / "val_split.csv", index=False)
    splits.test.to_csv(args.output_dir / "test_split.csv", index=False)

    train_ds = DeepfakeImageDataset(splits.train, build_train_transform(args.image_size))
    val_ds = DeepfakeImageDataset(splits.val, build_eval_transform(args.image_size))
    test_ds = DeepfakeImageDataset(splits.test, build_eval_transform(args.image_size))

    sampler = None
    shuffle_train = True
    if args.imbalance_strategy == "sampler":
        sampler = build_weighted_sampler(splits.train["label"].to_numpy())
        shuffle_train = False

    pin_memory = device.type == "cuda"
    train_loader = DataLoader(
        train_ds,
        batch_size=args.batch_size,
        shuffle=shuffle_train,
        sampler=sampler,
        num_workers=args.num_workers,
        pin_memory=pin_memory,
    )
    val_loader = DataLoader(
        val_ds,
        batch_size=args.batch_size,
        shuffle=False,
        num_workers=args.num_workers,
        pin_memory=pin_memory,
    )
    test_loader = DataLoader(
        test_ds,
        batch_size=args.batch_size,
        shuffle=False,
        num_workers=args.num_workers,
        pin_memory=pin_memory,
    )

    model = create_binary_backbone(args.arch, pretrained=not args.no_pretrained).to(device)
    preprocess_cfg = PreprocessConfig(image_size=args.image_size)
    (args.output_dir / "preprocess_config.json").write_text(
        json.dumps(preprocess_cfg.to_dict(), indent=2), encoding="utf-8"
    )

    if args.imbalance_strategy == "pos_weight":
        pw = torch.tensor([compute_pos_weight(splits.train["label"].to_numpy())], device=device)
        criterion: nn.Module = nn.BCEWithLogitsLoss(pos_weight=pw)
    elif args.imbalance_strategy == "focal":
        criterion = BinaryFocalLoss()
    else:
        criterion = nn.BCEWithLogitsLoss()

    scaler = torch.amp.GradScaler(device.type, enabled=use_amp)

    # Save training config
    train_config = {
        "arch": args.arch,
        "model_version": model_version,
        "image_size": args.image_size,
        "batch_size": args.batch_size,
        "warmup_epochs": args.warmup_epochs,
        "epochs": args.epochs,
        "lr": args.lr,
        "weight_decay": args.weight_decay,
        "imbalance_strategy": args.imbalance_strategy,
        "threshold_strategy": args.threshold_strategy,
        "seed": args.seed,
        "device": str(device),
        "pretrained": not args.no_pretrained,
    }
    (args.output_dir / "train_config.json").write_text(
        json.dumps(train_config, indent=2), encoding="utf-8"
    )
    (args.output_dir / "model_version.txt").write_text(model_version + "\n", encoding="utf-8")

    history: list[dict] = []
    best_score = -1.0
    epochs_without_improve = 0
    best_ckpt_path = args.output_dir / "best_model.pt"

    total_epochs = args.warmup_epochs + args.epochs
    optimizer: torch.optim.Optimizer | None = None
    scheduler: torch.optim.lr_scheduler.CosineAnnealingLR | None = None

    for epoch in range(1, total_epochs + 1):
        if epoch == 1 and args.warmup_epochs > 0:
            set_backbone_trainable(model, trainable=False)
            trainable_params = [p for p in model.parameters() if p.requires_grad]
            optimizer = torch.optim.AdamW(
                trainable_params, lr=args.lr * 3.0, weight_decay=args.weight_decay
            )
            scheduler = None
        elif epoch == args.warmup_epochs + 1:
            set_backbone_trainable(model, trainable=True)
            classifier = model.get_classifier() if hasattr(model, "get_classifier") else None
            head_ids = (
                {id(p) for p in classifier.parameters()}
                if isinstance(classifier, nn.Module)
                else set()
            )
            backbone_params = [p for p in model.parameters() if id(p) not in head_ids]
            head_params = [p for p in model.parameters() if id(p) in head_ids]
            param_groups = [{"params": backbone_params, "lr": args.lr * 0.25}]
            if head_params:
                param_groups.append({"params": head_params, "lr": args.lr})
            optimizer = torch.optim.AdamW(param_groups, weight_decay=args.weight_decay)
            scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(
                optimizer, T_max=max(1, args.epochs), eta_min=1e-6
            )

        train_loss = run_epoch(model, train_loader, criterion, optimizer, scaler, device, use_amp)
        val_loss = run_epoch(model, val_loader, criterion, None, None, device, use_amp)
        if scheduler is not None:
            scheduler.step()

        val_logits, val_labels = collect_logits(model, val_loader, device)
        val_probs = 1.0 / (1.0 + np.exp(-val_logits))
        val_metrics = compute_classification_metrics(val_labels, val_probs, threshold=0.5)

        selection_metric = (
            val_metrics["roc_auc"]
            if val_metrics["roc_auc"] is not None
            else val_metrics["macro_f1"]
        )
        history.append(
            {
                "epoch": epoch,
                "stage": "warmup" if epoch <= args.warmup_epochs else "finetune",
                "train_loss": round(train_loss, 5),
                "val_loss": round(val_loss, 5),
                "val_roc_auc": val_metrics["roc_auc"],
                "val_macro_f1": val_metrics["macro_f1"],
            }
        )
        print(
            f"[Epoch {epoch}/{total_epochs}] train_loss={train_loss:.4f} val_loss={val_loss:.4f} "
            f"val_auc={val_metrics['roc_auc']} val_f1={val_metrics['macro_f1']}"
        )

        if selection_metric > best_score:
            best_score = selection_metric
            epochs_without_improve = 0
            torch.save(
                {
                    "architecture": args.arch,
                    "model_version": model_version,
                    "model_state_dict": model.state_dict(),
                    "trained_on_deepfakes": True,
                    "is_calibrated": False,
                    "temperature": 1.0,
                    "decision_threshold": 0.5,
                    "preprocess_config": preprocess_cfg.to_dict(),
                    "val_metrics_at_save": val_metrics,
                },
                best_ckpt_path,
            )
        else:
            epochs_without_improve += 1
            if epoch > args.warmup_epochs and epochs_without_improve >= args.patience:
                print(f"Early stopping triggered at epoch {epoch}.")
                break

    save_training_curves(history, args.output_dir / "training_curves.png")

    # Reload best checkpoint for validation calibration, threshold selection, and test evaluation
    best_payload = torch.load(best_ckpt_path, map_location=device, weights_only=False)
    model.load_state_dict(best_payload["model_state_dict"], strict=True)

    val_logits, val_labels = collect_logits(model, val_loader, device)
    temperature = (
        fit_temperature_scaling(val_logits, val_labels)
        if args.calibrate_temperature
        else 1.0
    )
    val_probs = 1.0 / (1.0 + np.exp(-(val_logits / temperature)))
    optimal_threshold, val_best_metrics = select_optimal_threshold(
        val_labels, val_probs, strategy=args.threshold_strategy, max_fpr=args.max_fpr
    )

    test_logits, test_labels = collect_logits(model, test_loader, device)
    test_probs = 1.0 / (1.0 + np.exp(-(test_logits / temperature)))
    test_metrics = compute_classification_metrics(test_labels, test_probs, threshold=optimal_threshold)
    save_evaluation_plots(test_labels, test_probs, optimal_threshold, args.output_dir)

    # Update checkpoint with calibrated temperature, optimal validation threshold, and metrics
    best_payload["is_calibrated"] = bool(args.calibrate_temperature)
    best_payload["temperature"] = temperature
    best_payload["decision_threshold"] = optimal_threshold
    best_payload["metrics_summary"] = {
        "validation": val_best_metrics,
        "test": test_metrics,
    }
    torch.save(best_payload, best_ckpt_path)

    eval_report = {
        "model_version": model_version,
        "architecture": args.arch,
        "temperature": temperature,
        "is_calibrated": bool(args.calibrate_temperature),
        "selected_threshold": optimal_threshold,
        "threshold_strategy": args.threshold_strategy,
        "validation_metrics": val_best_metrics,
        "test_metrics": test_metrics,
        "history": history,
    }
    (args.output_dir / "eval_metrics.json").write_text(
        json.dumps(eval_report, indent=2), encoding="utf-8"
    )

    if args.export_to_serving:
        serving_path = SERVICE_ROOT / "checkpoints" / "best_model.pt"
        serving_path.parent.mkdir(parents=True, exist_ok=True)
        torch.save(best_payload, serving_path)
        print(f"Exported checkpoint to {serving_path}")

    print(
        f"Training complete. Best threshold={optimal_threshold:.4f}, "
        f"Test Macro-F1={test_metrics['macro_f1']}, Test ROC-AUC={test_metrics['roc_auc']}"
    )


if __name__ == "__main__":
    main()
