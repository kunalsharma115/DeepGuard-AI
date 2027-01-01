"""Tests for FastAPI ML service, checkpoint loading, video frame sampling, and training utils."""

import io
import json
from pathlib import Path
import sys
import cv2
from fastapi.testclient import TestClient
import numpy as np
import pandas as pd
from PIL import Image
import pytest
import torch

SERVICE_ROOT = Path(__file__).resolve().parent.parent
if str(SERVICE_ROOT) not in sys.path:
    sys.path.insert(0, str(SERVICE_ROOT))

from app.config import Settings
from app.main import create_app
from app.models.detector import create_binary_backbone, load_detector_engine
from training.dataset import group_stratified_split
from training.metrics import compute_classification_metrics, select_optimal_threshold


def make_test_jpeg_bytes(width: int = 256, height: int = 256) -> bytes:
    img = Image.new("RGB", (width, height), color=(210, 180, 160))
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=90)
    return buf.getvalue()


def make_test_avi_bytes(tmp_path: Path, num_frames: int = 20, fps: float = 10.0) -> bytes:
    video_path = tmp_path / "sample.avi"
    fourcc = cv2.VideoWriter_fourcc(*"MJPG")
    writer = cv2.VideoWriter(str(video_path), fourcc, fps, (160, 160))
    assert writer.isOpened(), "OpenCV VideoWriter failed to open MJPG AVI"
    for idx in range(num_frames):
        frame = np.full((160, 160, 3), fill_value=(idx * 10) % 255, dtype=np.uint8)
        cv2.circle(frame, (80, 80), 40, (200, 180, 160), -1)
        writer.write(frame)
    writer.release()
    return video_path.read_bytes()


def test_health_and_image_inference_baseline(tmp_path: Path) -> None:
    settings = Settings(checkpoint_dir=tmp_path / "empty_checkpoints", device="cpu")
    app = create_app(settings)
    with TestClient(app) as client:
        health = client.get("/health")
        assert health.status_code == 200
        h_json = health.json()
        assert h_json["status"] == "ok"
        assert h_json["trained_on_deepfakes"] is False
        assert h_json["is_calibrated"] is False
        assert h_json["checkpoint_status"] == "baseline_untrained_head"

        img_bytes = make_test_jpeg_bytes()
        pred = client.post(
            "/predict/image",
            files={"file": ("portrait.jpg", img_bytes, "image/jpeg")},
        )
        assert pred.status_code == 200
        p_json = pred.json()
        assert p_json["prediction_label"] in {"REAL", "POTENTIALLY_FAKE"}
        assert 0.0 <= p_json["model_score"] <= 1.0
        assert p_json["decision_threshold"] == settings.default_threshold
        assert p_json["trained_on_deepfakes"] is False
        assert len(p_json["warnings"]) >= 1
        assert "not definitive proof" in p_json["limitations"].lower()


def test_invalid_image_returns_400(tmp_path: Path) -> None:
    settings = Settings(checkpoint_dir=tmp_path / "empty_checkpoints", device="cpu")
    app = create_app(settings)
    with TestClient(app) as client:
        resp = client.post(
            "/predict/image",
            files={"file": ("fake.jpg", b"not-an-image-at-all", "image/jpeg")},
        )
        assert resp.status_code == 400


def test_video_frame_sampling_and_inference(tmp_path: Path) -> None:
    settings = Settings(
        checkpoint_dir=tmp_path / "empty_checkpoints",
        video_max_frames=6,
        video_sample_fps=2.0,
        device="cpu",
    )
    app = create_app(settings)
    video_bytes = make_test_avi_bytes(tmp_path, num_frames=20, fps=10.0)

    with TestClient(app) as client:
        resp = client.post(
            "/predict/video",
            files={"file": ("clip.avi", video_bytes, "video/x-msvideo")},
        )
        assert resp.status_code == 200
        v_json = resp.json()
        assert v_json["frames_processed"] >= 4
        assert v_json["frames_processed"] <= 6
        assert len(v_json["frame_predictions"]) == v_json["frames_processed"]
        assert 0.0 <= v_json["model_score"] <= 1.0
        assert v_json["prediction_label"] in {"REAL", "POTENTIALLY_FAKE"}
        assert "temporal" in v_json["limitations"].lower()


def test_invalid_video_returns_400(tmp_path: Path) -> None:
    settings = Settings(checkpoint_dir=tmp_path / "empty_checkpoints", device="cpu")
    app = create_app(settings)
    with TestClient(app) as client:
        resp = client.post(
            "/predict/video",
            files={"file": ("broken.mp4", b"corrupted-video-bytes", "video/mp4")},
        )
        assert resp.status_code == 400


def test_invalid_model_checkpoint_reports_degraded_and_503(tmp_path: Path) -> None:
    bad_ckpt = tmp_path / "corrupt.pt"
    bad_ckpt.write_bytes(b"corrupt-torch-weights")

    settings = Settings(checkpoint_path=bad_ckpt, device="cpu")
    app = create_app(settings)
    with TestClient(app) as client:
        health = client.get("/health")
        assert health.status_code == 200
        assert health.json()["status"] == "degraded"
        assert health.json()["checkpoint_status"] == "invalid_checkpoint"

        pred = client.post(
            "/predict/image",
            files={"file": ("test.jpg", make_test_jpeg_bytes(), "image/jpeg")},
        )
        assert pred.status_code == 503


def test_single_and_ensemble_checkpoint_loading(tmp_path: Path) -> None:
    model = create_binary_backbone("efficientnet_b0", pretrained=False)
    ckpt_1 = tmp_path / "m1.pt"
    ckpt_2 = tmp_path / "m2.pt"
    payload = {
        "architecture": "efficientnet_b0",
        "model_version": "test-effnet-v1",
        "model_state_dict": model.state_dict(),
        "trained_on_deepfakes": True,
        "is_calibrated": True,
        "temperature": 1.2,
        "decision_threshold": 0.45,
        "preprocess_config": {"image_size": 224, "mean": [0.485, 0.456, 0.406], "std": [0.229, 0.224, 0.225]},
    }
    torch.save(payload, ckpt_1)
    torch.save(payload, ckpt_2)

    single_engine = load_detector_engine(Settings(checkpoint_path=ckpt_1, device="cpu"))
    assert single_engine.metadata.checkpoint_status == "loaded_checkpoint"
    assert single_engine.metadata.trained_on_deepfakes is True
    assert single_engine.metadata.default_threshold == pytest.approx(0.45)

    manifest = {
        "model_version": "test-ensemble-v1",
        "trained_on_deepfakes": True,
        "is_calibrated": True,
        "decision_threshold": 0.42,
        "use_tta": True,
        "members": [
            {"checkpoint_path": str(ckpt_1), "weight": 0.6},
            {"checkpoint_path": str(ckpt_2), "weight": 0.4},
        ],
    }
    manifest_path = tmp_path / "ensemble_manifest.json"
    manifest_path.write_text(json.dumps(manifest), encoding="utf-8")

    ens_engine = load_detector_engine(Settings(checkpoint_path=manifest_path, device="cpu"))
    assert ens_engine.metadata.checkpoint_status == "loaded_ensemble"
    assert ens_engine.metadata.use_tta is True
    scores = ens_engine.predict_images([Image.new("RGB", (224, 224), color=(100, 120, 140))])
    assert len(scores) == 1
    assert 0.0 <= scores[0] <= 1.0


def test_group_aware_split_prevents_leakage_and_metrics_compute() -> None:
    rows = []
    for vid in range(12):
        label = vid % 2
        for frame in range(4):
            rows.append(
                {
                    "resolved_path": f"vid_{vid}_f{frame}.jpg",
                    "label": label,
                    "split_group": f"video_{vid}",
                }
            )
    df = pd.DataFrame(rows)
    splits = group_stratified_split(df, val_ratio=0.2, test_ratio=0.2, seed=42)

    train_g = set(splits.train["split_group"])
    val_g = set(splits.val["split_group"])
    test_g = set(splits.test["split_group"])
    assert train_g.isdisjoint(val_g)
    assert train_g.isdisjoint(test_g)
    assert val_g.isdisjoint(test_g)

    y_true = np.array([0, 0, 0, 1, 1, 1])
    y_scores = np.array([0.1, 0.25, 0.4, 0.65, 0.8, 0.92])
    thr, _ = select_optimal_threshold(y_true, y_scores, strategy="macro_f1")
    metrics = compute_classification_metrics(y_true, y_scores, threshold=thr)
    assert metrics["roc_auc"] == 1.0
    assert metrics["pr_auc"] == 1.0
    assert metrics["macro_f1"] == 1.0
