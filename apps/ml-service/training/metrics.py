"""Evaluation metrics, threshold optimization, and visualization plots."""

from pathlib import Path
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
from sklearn.metrics import (
    accuracy_score,
    average_precision_score,
    classification_report,
    confusion_matrix,
    f1_score,
    precision_recall_curve,
    precision_score,
    recall_score,
    roc_auc_score,
    roc_curve,
)


def compute_classification_metrics(
    y_true: np.ndarray, y_scores: np.ndarray, threshold: float = 0.5
) -> dict:
    y_true = np.asarray(y_true, dtype=np.int64)
    y_scores = np.asarray(y_scores, dtype=np.float64)
    y_pred = (y_scores >= threshold).astype(np.int64)

    cm = confusion_matrix(y_true, y_pred, labels=[0, 1])
    tn, fp, fn, tp = (int(cm[0, 0]), int(cm[0, 1]), int(cm[1, 0]), int(cm[1, 1]))

    has_both_classes = len(np.unique(y_true)) == 2
    roc_auc = float(roc_auc_score(y_true, y_scores)) if has_both_classes else None
    pr_auc = float(average_precision_score(y_true, y_scores)) if has_both_classes else None

    per_class = classification_report(
        y_true,
        y_pred,
        labels=[0, 1],
        target_names=["REAL", "POTENTIALLY_FAKE"],
        output_dict=True,
        zero_division=0,
    )

    fpr = fp / (fp + tn) if (fp + tn) > 0 else 0.0
    fnr = fn / (fn + tp) if (fn + tp) > 0 else 0.0

    return {
        "threshold": round(float(threshold), 4),
        "num_samples": int(len(y_true)),
        "accuracy": round(float(accuracy_score(y_true, y_pred)), 4),
        "precision_macro": round(float(precision_score(y_true, y_pred, average="macro", zero_division=0)), 4),
        "recall_macro": round(float(recall_score(y_true, y_pred, average="macro", zero_division=0)), 4),
        "macro_f1": round(float(f1_score(y_true, y_pred, average="macro", zero_division=0)), 4),
        "fake_precision": round(float(precision_score(y_true, y_pred, pos_label=1, zero_division=0)), 4),
        "fake_recall": round(float(recall_score(y_true, y_pred, pos_label=1, zero_division=0)), 4),
        "fake_f1": round(float(f1_score(y_true, y_pred, pos_label=1, zero_division=0)), 4),
        "roc_auc": round(roc_auc, 4) if roc_auc is not None else None,
        "pr_auc": round(pr_auc, 4) if pr_auc is not None else None,
        "confusion_matrix": {"tn": tn, "fp": fp, "fn": fn, "tp": tp},
        "false_positive_rate": round(float(fpr), 4),
        "false_negative_rate": round(float(fnr), 4),
        "per_class": per_class,
        "error_analysis": {
            "false_positives_note": (
                f"{fp} authentic media samples were flagged as POTENTIALLY_FAKE (FPR={fpr:.2%}). "
                "False positives typically arise from heavy JPEG compression, motion blur, or harsh lighting."
            ),
            "false_negatives_note": (
                f"{fn} manipulated media samples were missed as REAL (FNR={fnr:.2%}). "
                "False negatives are risky in verification pipelines and often come from unseen generators."
            ),
        },
    }


def select_optimal_threshold(
    y_true: np.ndarray,
    y_val_scores: np.ndarray,
    strategy: str = "macro_f1",
    max_fpr: float = 0.1,
) -> tuple[float, dict]:
    """
    Selects the decision threshold strictly on validation scores (never test scores!).
    Strategies:
      - `macro_f1`: maximizes Macro F1-score across Real & Fake
      - `youden`: maximizes TPR - FPR (J statistic)
      - `target_fpr`: maximizes recall while holding FPR <= max_fpr
    """
    y_true = np.asarray(y_true, dtype=np.int64)
    y_val_scores = np.asarray(y_val_scores, dtype=np.float64)
    candidates = np.linspace(0.10, 0.90, 81)

    best_thr = 0.5
    best_obj = -1e9
    best_metrics: dict = {}

    for thr in candidates:
        metrics = compute_classification_metrics(y_true, y_val_scores, float(thr))
        cm = metrics["confusion_matrix"]
        tpr = cm["tp"] / max(1, cm["tp"] + cm["fn"])
        fpr = cm["fp"] / max(1, cm["fp"] + cm["tn"])

        if strategy == "youden":
            obj = tpr - fpr
        elif strategy == "target_fpr":
            obj = tpr if fpr <= max_fpr else -1.0 - fpr
        else:
            obj = metrics["macro_f1"]

        if obj > best_obj:
            best_obj = obj
            best_thr = float(thr)
            best_metrics = metrics

    return round(best_thr, 4), best_metrics


def save_training_curves(history: list[dict], out_path: Path) -> None:
    if not history:
        return
    epochs = [row["epoch"] for row in history]
    train_losses = [row["train_loss"] for row in history]
    val_losses = [row["val_loss"] for row in history]
    val_aucs = [row.get("val_roc_auc") or 0.0 for row in history]

    fig, axes = plt.subplots(1, 2, figsize=(11, 4.5))
    axes[0].plot(epochs, train_losses, label="Train Loss", marker="o")
    axes[0].plot(epochs, val_losses, label="Val Loss", marker="s")
    axes[0].set_title("Training & Validation Loss")
    axes[0].set_xlabel("Epoch")
    axes[0].set_ylabel("Loss")
    axes[0].grid(alpha=0.3)
    axes[0].legend()

    axes[1].plot(epochs, val_aucs, label="Val ROC-AUC", color="#0f766e", marker="o")
    axes[1].set_title("Validation ROC-AUC")
    axes[1].set_xlabel("Epoch")
    axes[1].set_ylabel("ROC-AUC")
    axes[1].set_ylim(0.0, 1.05)
    axes[1].grid(alpha=0.3)
    axes[1].legend()

    fig.tight_layout()
    fig.savefig(out_path, dpi=150)
    plt.close(fig)


def save_evaluation_plots(
    y_true: np.ndarray, y_scores: np.ndarray, threshold: float, out_dir: Path
) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    y_true = np.asarray(y_true, dtype=np.int64)
    y_scores = np.asarray(y_scores, dtype=np.float64)
    y_pred = (y_scores >= threshold).astype(np.int64)

    # Confusion Matrix plot
    cm = confusion_matrix(y_true, y_pred, labels=[0, 1])
    fig, ax = plt.subplots(figsize=(5, 4.5))
    im = ax.imshow(cm, cmap="Blues")
    ax.set_xticks([0, 1], labels=["REAL (0)", "FAKE (1)"])
    ax.set_yticks([0, 1], labels=["REAL (0)", "FAKE (1)"])
    ax.set_xlabel("Predicted")
    ax.set_ylabel("Actual")
    ax.set_title(f"Confusion Matrix (threshold={threshold:.2f})")
    for i in range(2):
        for j in range(2):
            ax.text(j, i, str(cm[i, j]), ha="center", va="center", color="black", fontsize=12)
    fig.colorbar(im, ax=ax, fraction=0.046)
    fig.tight_layout()
    fig.savefig(out_dir / "confusion_matrix.png", dpi=150)
    plt.close(fig)

    if len(np.unique(y_true)) == 2:
        fpr, tpr, _ = roc_curve(y_true, y_scores)
        roc_auc = roc_auc_score(y_true, y_scores)
        prec, rec, _ = precision_recall_curve(y_true, y_scores)
        pr_auc = average_precision_score(y_true, y_scores)

        fig, axes = plt.subplots(1, 2, figsize=(11, 4.5))
        axes[0].plot(fpr, tpr, label=f"ROC-AUC = {roc_auc:.4f}", color="#1d4ed8")
        axes[0].plot([0, 1], [0, 1], linestyle="--", color="gray")
        axes[0].set_title("ROC Curve")
        axes[0].set_xlabel("False Positive Rate")
        axes[0].set_ylabel("True Positive Rate")
        axes[0].grid(alpha=0.3)
        axes[0].legend()

        axes[1].plot(rec, prec, label=f"PR-AUC = {pr_auc:.4f}", color="#047857")
        axes[1].set_title("Precision-Recall Curve")
        axes[1].set_xlabel("Recall")
        axes[1].set_ylabel("Precision")
        axes[1].grid(alpha=0.3)
        axes[1].legend()

        fig.tight_layout()
        fig.savefig(out_dir / "roc_pr_curves.png", dpi=150)
        plt.close(fig)
