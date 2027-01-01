"""
Dataset loading, validation, group-aware anti-leakage splitting,
and deepfake-specific augmentations.
"""

from dataclasses import dataclass
import io
from pathlib import Path
import random
import numpy as np
import pandas as pd
from PIL import Image, ImageFilter
from sklearn.model_selection import StratifiedGroupKFold
import torch
from torch.utils.data import Dataset, WeightedRandomSampler
from torchvision import transforms

from app.preprocessing.transforms import IMAGENET_MEAN, IMAGENET_STD


class RandomJPEGCompression:
    """Simulates social-media re-encoding artifacts (WhatsApp/Instagram/YouTube)."""

    def __init__(self, quality_min: int = 40, quality_max: int = 95, p: float = 0.5) -> None:
        self.quality_min = quality_min
        self.quality_max = quality_max
        self.p = p

    def __call__(self, img: Image.Image) -> Image.Image:
        if random.random() > self.p:
            return img
        quality = random.randint(self.quality_min, self.quality_max)
        buffer = io.BytesIO()
        img.convert("RGB").save(buffer, format="JPEG", quality=quality)
        buffer.seek(0)
        return Image.open(buffer).convert("RGB")


class RandomGaussianBlurPIL:
    def __init__(self, radius_min: float = 0.2, radius_max: float = 1.4, p: float = 0.25) -> None:
        self.radius_min = radius_min
        self.radius_max = radius_max
        self.p = p

    def __call__(self, img: Image.Image) -> Image.Image:
        if random.random() > self.p:
            return img
        radius = random.uniform(self.radius_min, self.radius_max)
        return img.filter(ImageFilter.GaussianBlur(radius=radius))


def build_train_transform(image_size: int = 224) -> transforms.Compose:
    return transforms.Compose(
        [
            transforms.RandomResizedCrop(
                size=image_size,
                scale=(0.82, 1.0),
                ratio=(0.9, 1.1),
            ),
            transforms.RandomHorizontalFlip(p=0.5),
            transforms.ColorJitter(brightness=0.18, contrast=0.18, saturation=0.15, hue=0.04),
            RandomJPEGCompression(quality_min=40, quality_max=95, p=0.45),
            RandomGaussianBlurPIL(radius_min=0.2, radius_max=1.3, p=0.2),
            transforms.ToTensor(),
            transforms.Normalize(mean=IMAGENET_MEAN, std=IMAGENET_STD),
            transforms.RandomErasing(p=0.15, scale=(0.02, 0.12)),
        ]
    )


def build_eval_transform(image_size: int = 224) -> transforms.Compose:
    return transforms.Compose(
        [
            transforms.Resize((image_size, image_size)),
            transforms.ToTensor(),
            transforms.Normalize(mean=IMAGENET_MEAN, std=IMAGENET_STD),
        ]
    )


def load_metadata_dataframe(
    csv_path: Path, image_root: Path | None = None
) -> pd.DataFrame:
    """
    Loads and validates a dataset CSV.
    Required columns: `image_path`, `label` (0=real, 1=fake).
    Optional anti-leakage columns: `group_id`, `identity_id`, `source_dataset`, `dhash`.
    """
    if not csv_path.exists():
        raise FileNotFoundError(f"Metadata CSV not found: {csv_path}")

    df = pd.read_csv(csv_path)
    required = {"image_path", "label"}
    missing = required - set(df.columns)
    if missing:
        raise ValueError(f"Metadata CSV missing required columns: {sorted(missing)}")

    df = df.copy()
    df["label"] = df["label"].astype(int)
    if not set(df["label"].unique()).issubset({0, 1}):
        raise ValueError("Labels must strictly be binary: 0 (REAL) or 1 (POTENTIALLY_FAKE).")

    resolved_paths: list[str] = []
    valid_mask: list[bool] = []
    for raw in df["image_path"].astype(str):
        p = Path(raw)
        if not p.is_absolute() and image_root is not None:
            p = (image_root / p).resolve()
        resolved_paths.append(str(p))
        valid_mask.append(p.exists())

    df["resolved_path"] = resolved_paths
    missing_count = int(len(df) - sum(valid_mask))
    if missing_count > 0:
        df = df[valid_mask].reset_index(drop=True)

    if len(df) == 0:
        raise ValueError("No readable image paths remain after dataset validation.")

    if "group_id" not in df.columns:
        # Fallback to parent folder or stem if group_id wasn't provided
        df["group_id"] = df["resolved_path"].apply(lambda x: Path(x).parent.name + "_" + Path(x).stem)
    else:
        df["group_id"] = df["group_id"].astype(str)

    if "identity_id" in df.columns:
        df["split_group"] = df["identity_id"].fillna(df["group_id"]).astype(str)
    else:
        df["split_group"] = df["group_id"].astype(str)

    # Remove exact duplicate dhash rows within different groups to prevent leakage
    if "dhash" in df.columns:
        df = df.drop_duplicates(subset=["dhash", "label"], keep="first").reset_index(drop=True)

    return df


@dataclass
class SplitDataframes:
    train: pd.DataFrame
    val: pd.DataFrame
    test: pd.DataFrame


def group_stratified_split(
    df: pd.DataFrame,
    val_ratio: float = 0.15,
    test_ratio: float = 0.15,
    seed: int = 42,
) -> SplitDataframes:
    """
    Splits dataset into train/val/test ensuring ALL samples sharing `split_group`
    (video_id or identity_id) stay strictly in a single split to prevent data leakage.
    """
    if not (0.05 <= val_ratio <= 0.4) or not (0.05 <= test_ratio <= 0.4):
        raise ValueError("val_ratio and test_ratio must each be between 0.05 and 0.4.")
    if val_ratio + test_ratio >= 0.7:
        raise ValueError("Combined val_ratio + test_ratio must be < 0.7.")

    unique_groups = df["split_group"].nunique()
    if unique_groups < 3:
        raise ValueError(
            f"Need at least 3 distinct groups (`group_id`/`identity_id`) for train/val/test split, found {unique_groups}."
        )

    y = df["label"].to_numpy()
    groups = df["split_group"].to_numpy()

    # Step 1: Carve out test set using StratifiedGroupKFold
    n_splits_test = max(2, int(round(1.0 / test_ratio)))
    n_splits_test = min(n_splits_test, unique_groups)
    sgkf_test = StratifiedGroupKFold(n_splits=n_splits_test, shuffle=True, random_state=seed)
    train_val_idx, test_idx = next(sgkf_test.split(df, y, groups))

    train_val_df = df.iloc[train_val_idx].reset_index(drop=True)
    test_df = df.iloc[test_idx].reset_index(drop=True)

    # Step 2: Carve out validation set from remaining train_val_df
    rel_val_ratio = val_ratio / (1.0 - test_ratio)
    tv_groups = train_val_df["split_group"].nunique()
    n_splits_val = max(2, int(round(1.0 / rel_val_ratio)))
    n_splits_val = min(n_splits_val, tv_groups)
    sgkf_val = StratifiedGroupKFold(n_splits=n_splits_val, shuffle=True, random_state=seed + 1)
    train_idx, val_idx = next(
        sgkf_val.split(
            train_val_df,
            train_val_df["label"].to_numpy(),
            train_val_df["split_group"].to_numpy(),
        )
    )

    train_df = train_val_df.iloc[train_idx].reset_index(drop=True)
    val_df = train_val_df.iloc[val_idx].reset_index(drop=True)

    # Hard assertion: zero group leakage across splits
    train_groups = set(train_df["split_group"])
    val_groups = set(val_df["split_group"])
    test_groups = set(test_df["split_group"])
    assert train_groups.isdisjoint(val_groups), "Group leakage detected between train and val!"
    assert train_groups.isdisjoint(test_groups), "Group leakage detected between train and test!"
    assert val_groups.isdisjoint(test_groups), "Group leakage detected between val and test!"

    return SplitDataframes(train=train_df, val=val_df, test=test_df)


class DeepfakeImageDataset(Dataset):
    def __init__(self, df: pd.DataFrame, transform: transforms.Compose) -> None:
        self.paths = df["resolved_path"].tolist()
        self.labels = df["label"].astype(np.float32).tolist()
        self.groups = df["split_group"].tolist()
        self.transform = transform

    def __len__(self) -> int:
        return len(self.paths)

    def __getitem__(self, index: int) -> tuple[torch.Tensor, torch.Tensor]:
        with Image.open(self.paths[index]) as img:
            rgb = img.convert("RGB")
        tensor = self.transform(rgb)
        label = torch.tensor(self.labels[index], dtype=torch.float32)
        return tensor, label


def build_weighted_sampler(labels: list[int] | np.ndarray) -> WeightedRandomSampler:
    counts = np.bincount(np.asarray(labels, dtype=np.int64), minlength=2)
    class_weights = 1.0 / np.maximum(counts, 1)
    sample_weights = [float(class_weights[int(lbl)]) for lbl in labels]
    return WeightedRandomSampler(
        weights=sample_weights,
        num_samples=len(sample_weights),
        replacement=True,
    )


def compute_pos_weight(labels: list[int] | np.ndarray) -> float:
    arr = np.asarray(labels, dtype=np.int64)
    num_pos = int((arr == 1).sum())
    num_neg = int((arr == 0).sum())
    if num_pos == 0 or num_neg == 0:
        return 1.0
    return float(num_neg / num_pos)
