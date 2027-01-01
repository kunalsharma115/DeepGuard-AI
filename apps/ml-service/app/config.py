"""Configuration settings for the DeepGuard ML inference service."""

from functools import lru_cache
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_prefix="ML_", extra="ignore")

    service_name: str = "deepguard-ml-service"
    checkpoint_dir: Path = Path(__file__).resolve().parent.parent / "checkpoints"
    checkpoint_path: Path | None = None
    default_arch: str = "efficientnet_b0"
    default_threshold: float = 0.5
    image_size: int = 224
    face_detector_backend: str = "opencv_haar"
    video_max_frames: int = 16
    video_sample_fps: float = 1.0
    max_image_bytes: int = 15 * 1024 * 1024
    max_video_bytes: int = 60 * 1024 * 1024
    device: str = "auto"


@lru_cache
def get_settings() -> Settings:
    return Settings()
