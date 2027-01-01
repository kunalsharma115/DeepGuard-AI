"""Pydantic request and response schemas for DeepGuard ML service."""

from typing import Literal
from pydantic import BaseModel, Field


class HealthResponse(BaseModel):
    status: Literal["ok", "degraded"]
    service: str
    device: str
    model_version: str
    architecture: str
    trained_on_deepfakes: bool
    is_calibrated: bool
    default_threshold: float
    checkpoint_status: str
    error: str | None = None


class FramePredictionItem(BaseModel):
    frame_index: int
    timestamp_sec: float
    face_detected: bool
    fake_score: float = Field(..., ge=0.0, le=1.0)


class ImagePredictionResponse(BaseModel):
    prediction_label: Literal["REAL", "POTENTIALLY_FAKE"]
    model_score: float = Field(..., ge=0.0, le=1.0)
    decision_threshold: float = Field(..., ge=0.0, le=1.0)
    processing_time_ms: int
    model_version: str
    architecture: str
    trained_on_deepfakes: bool
    is_calibrated: bool
    checkpoint_status: str
    summary_text: str
    face_detected: bool
    num_faces_detected: int
    limitations: str
    warnings: list[str]


class VideoPredictionResponse(BaseModel):
    prediction_label: Literal["REAL", "POTENTIALLY_FAKE"]
    model_score: float = Field(..., ge=0.0, le=1.0)
    decision_threshold: float = Field(..., ge=0.0, le=1.0)
    processing_time_ms: int
    frames_processed: int
    frames_with_faces: int
    aggregation_method: str
    max_frame_score: float = Field(..., ge=0.0, le=1.0)
    min_frame_score: float = Field(..., ge=0.0, le=1.0)
    model_version: str
    architecture: str
    trained_on_deepfakes: bool
    is_calibrated: bool
    checkpoint_status: str
    summary_text: str
    face_detected: bool
    limitations: str
    warnings: list[str]
    frame_predictions: list[FramePredictionItem]
