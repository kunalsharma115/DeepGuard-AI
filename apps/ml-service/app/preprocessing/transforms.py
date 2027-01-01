"""Standardized image preprocessing transforms matching training and inference."""

from dataclasses import dataclass
from PIL import Image
import torch
from torchvision import transforms

IMAGENET_MEAN = [0.485, 0.456, 0.406]
IMAGENET_STD = [0.229, 0.224, 0.225]


@dataclass
class PreprocessConfig:
    image_size: int = 224
    mean: tuple[float, float, float] = (0.485, 0.456, 0.406)
    std: tuple[float, float, float] = (0.229, 0.224, 0.225)

    @classmethod
    def from_dict(cls, data: dict | None) -> "PreprocessConfig":
        if not data:
            return cls()
        mean_vals = tuple(float(v) for v in data.get("mean", IMAGENET_MEAN))
        std_vals = tuple(float(v) for v in data.get("std", IMAGENET_STD))
        return cls(
            image_size=int(data.get("image_size", 224)),
            mean=(mean_vals[0], mean_vals[1], mean_vals[2]),
            std=(std_vals[0], std_vals[1], std_vals[2]),
        )

    def to_dict(self) -> dict:
        return {
            "image_size": self.image_size,
            "mean": list(self.mean),
            "std": list(self.std),
        }


def build_inference_transform(config: PreprocessConfig) -> transforms.Compose:
    return transforms.Compose(
        [
            transforms.Resize((config.image_size, config.image_size)),
            transforms.ToTensor(),
            transforms.Normalize(mean=list(config.mean), std=list(config.std)),
        ]
    )


def preprocess_batch(
    images: list[Image.Image], config: PreprocessConfig
) -> torch.Tensor:
    transform = build_inference_transform(config)
    tensors = [transform(img.convert("RGB")) for img in images]
    return torch.stack(tensors, dim=0)
