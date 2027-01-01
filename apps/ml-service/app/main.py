"""DeepGuard AI FastAPI ML Inference Service."""

from contextlib import asynccontextmanager
import io
import time
from fastapi import FastAPI, File, HTTPException, UploadFile
from PIL import Image, UnidentifiedImageError

from app.config import Settings, get_settings
from app.models.detector import (
    CheckpointLoadError,
    DeepfakeDetectorEngine,
    aggregate_video_scores,
    load_detector_engine,
)
from app.preprocessing.face_extractor import FaceExtractor
from app.preprocessing.video_frames import VideoDecodeError, sample_video_frames
from app.schemas import (
    FramePredictionItem,
    HealthResponse,
    ImagePredictionResponse,
    VideoPredictionResponse,
)

IMAGE_LIMITATIONS = (
    "Predictions are automated statistical estimates from a spatial CNN/ViT classifier and "
    "are not definitive proof of manipulation. Results are sensitive to heavy compression, "
    "low resolution, occlusion, and unseen generative generators."
)

VIDEO_LIMITATIONS = (
    "Frame-level spatial classification evaluates sampled video frames independently and does "
    "not model cross-frame temporal motion inconsistencies, blinking cadence, or audio-visual sync. "
    "Treat predictions as screening indicators rather than definitive forensic proof."
)


class AppState:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.face_extractor = FaceExtractor(backend=settings.face_detector_backend)
        self.engine: DeepfakeDetectorEngine | None = None
        self.load_error: str | None = None
        self.reload_model()

    def reload_model(self) -> None:
        try:
            self.engine = load_detector_engine(self.settings)
            self.load_error = None
        except CheckpointLoadError as exc:
            self.engine = None
            self.load_error = str(exc)


def create_app(custom_settings: Settings | None = None) -> FastAPI:
    settings = custom_settings or get_settings()

    @asynccontextmanager
    async def lifespan(fastapi_app: FastAPI):
        fastapi_app.state.ml = AppState(settings)
        yield

    fastapi_app = FastAPI(
        title="DeepGuard AI ML Inference Service",
        version="1.0.0",
        lifespan=lifespan,
    )

    def get_state() -> AppState:
        if not hasattr(fastapi_app.state, "ml"):
            fastapi_app.state.ml = AppState(settings)
        return fastapi_app.state.ml

    def require_engine(state: AppState) -> DeepfakeDetectorEngine:
        if state.engine is None:
            raise HTTPException(
                status_code=503,
                detail=f"Model checkpoint failed to load: {state.load_error or 'unknown error'}",
            )
        return state.engine

    @fastapi_app.get("/health", response_model=HealthResponse)
    def health_check() -> HealthResponse:
        state = get_state()
        if state.engine is None:
            return HealthResponse(
                status="degraded",
                service=state.settings.service_name,
                device="unavailable",
                model_version="invalid-checkpoint",
                architecture="unavailable",
                trained_on_deepfakes=False,
                is_calibrated=False,
                default_threshold=state.settings.default_threshold,
                checkpoint_status="invalid_checkpoint",
                error=state.load_error,
            )

        meta = state.engine.metadata
        return HealthResponse(
            status="ok",
            service=state.settings.service_name,
            device=str(state.engine.device),
            model_version=meta.model_version,
            architecture=meta.architecture,
            trained_on_deepfakes=meta.trained_on_deepfakes,
            is_calibrated=meta.is_calibrated,
            default_threshold=meta.default_threshold,
            checkpoint_status=meta.checkpoint_status,
            error=None,
        )

    @fastapi_app.post("/model/reload", response_model=HealthResponse)
    def reload_model() -> HealthResponse:
        state = get_state()
        state.reload_model()
        return health_check()

    @fastapi_app.post("/predict/image", response_model=ImagePredictionResponse)
    async def predict_image(file: UploadFile = File(...)) -> ImagePredictionResponse:
        started = time.perf_counter()
        state = get_state()
        engine = require_engine(state)

        payload = await file.read()
        if not payload:
            raise HTTPException(status_code=400, detail="Uploaded image file is empty.")
        if len(payload) > state.settings.max_image_bytes:
            raise HTTPException(status_code=413, detail="Image exceeds ML service size limit.")

        try:
            with Image.open(io.BytesIO(payload)) as img:
                rgb_image = img.convert("RGB")
        except (UnidentifiedImageError, OSError) as exc:
            raise HTTPException(
                status_code=400,
                detail="Invalid or corrupted image file; unable to decode image bytes.",
            ) from exc

        extraction = state.face_extractor.extract(rgb_image)
        scores = engine.predict_images([extraction.cropped_rgb])
        score = scores[0]
        meta = engine.metadata
        threshold = meta.default_threshold
        label = "POTENTIALLY_FAKE" if score >= threshold else "REAL"

        warnings: list[str] = []
        if not meta.trained_on_deepfakes:
            warnings.append(
                "Running baseline ImageNet backbone with an untrained classification head. "
                "Train the pipeline on real/fake datasets and place checkpoints/best_model.pt "
                "before trusting predictions."
            )
        if not extraction.face_detected:
            warnings.append(
                "No clear frontal face was detected; center-crop fallback was used, which reduces reliability."
            )
        if not meta.is_calibrated:
            warnings.append(
                "Model score is uncalibrated and should not be interpreted as a guaranteed probability."
            )

        summary_text = (
            f"Analyzed {'detected face crop' if extraction.face_detected else 'center-cropped image'} "
            f"using {meta.architecture}. Score {score:.3f} vs decision threshold {threshold:.2f} "
            f"yields '{label}'."
        )

        elapsed_ms = max(1, int((time.perf_counter() - started) * 1000))
        return ImagePredictionResponse(
            prediction_label=label,
            model_score=score,
            decision_threshold=threshold,
            processing_time_ms=elapsed_ms,
            model_version=meta.model_version,
            architecture=meta.architecture,
            trained_on_deepfakes=meta.trained_on_deepfakes,
            is_calibrated=meta.is_calibrated,
            checkpoint_status=meta.checkpoint_status,
            summary_text=summary_text,
            face_detected=extraction.face_detected,
            num_faces_detected=extraction.num_faces_detected,
            limitations=IMAGE_LIMITATIONS,
            warnings=warnings,
        )

    @fastapi_app.post("/predict/video", response_model=VideoPredictionResponse)
    async def predict_video(file: UploadFile = File(...)) -> VideoPredictionResponse:
        started = time.perf_counter()
        state = get_state()
        engine = require_engine(state)

        payload = await file.read()
        if not payload:
            raise HTTPException(status_code=400, detail="Uploaded video file is empty.")
        if len(payload) > state.settings.max_video_bytes:
            raise HTTPException(status_code=413, detail="Video exceeds ML service size limit.")

        try:
            extraction_res = sample_video_frames(
                payload,
                max_frames=state.settings.video_max_frames,
                sample_fps=state.settings.video_sample_fps,
            )
        except VideoDecodeError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

        face_results = [state.face_extractor.extract(frame.image) for frame in extraction_res.frames]
        cropped_images = [res.cropped_rgb for res in face_results]
        face_flags = [res.face_detected for res in face_results]

        frame_scores = engine.predict_images(cropped_images)
        aggregated_score, aggregation_method = aggregate_video_scores(frame_scores, face_flags)

        meta = engine.metadata
        threshold = meta.default_threshold
        label = "POTENTIALLY_FAKE" if aggregated_score >= threshold else "REAL"
        frames_with_faces = sum(1 for flag in face_flags if flag)

        warnings: list[str] = []
        if not meta.trained_on_deepfakes:
            warnings.append(
                "Running baseline ImageNet backbone with an untrained classification head. "
                "Train the pipeline on real/fake datasets and place checkpoints/best_model.pt "
                "before trusting predictions."
            )
        if frames_with_faces == 0:
            warnings.append(
                "No frontal faces detected in any sampled frame; center-crop fallback was used across frames."
            )
        elif frames_with_faces < len(frame_scores):
            warnings.append(
                f"Faces detected in {frames_with_faces} of {len(frame_scores)} sampled frames; "
                "video score prioritized face-containing frames."
            )
        if not meta.is_calibrated:
            warnings.append(
                "Model score is uncalibrated and should not be interpreted as a guaranteed probability."
            )

        frame_predictions = [
            FramePredictionItem(
                frame_index=frame.frame_index,
                timestamp_sec=frame.timestamp_sec,
                face_detected=face_res.face_detected,
                fake_score=score,
            )
            for frame, face_res, score in zip(
                extraction_res.frames, face_results, frame_scores
            )
        ]

        summary_text = (
            f"Sampled {len(frame_scores)} representative frames ({frames_with_faces} with faces) "
            f"from {extraction_res.duration_sec:.1f}s video ({extraction_res.fps:.1f} fps). "
            f"Aggregated score ({aggregation_method}) = {aggregated_score:.3f} vs threshold {threshold:.2f} "
            f"yields '{label}'."
        )

        elapsed_ms = max(1, int((time.perf_counter() - started) * 1000))
        return VideoPredictionResponse(
            prediction_label=label,
            model_score=aggregated_score,
            decision_threshold=threshold,
            processing_time_ms=elapsed_ms,
            frames_processed=len(frame_scores),
            frames_with_faces=frames_with_faces,
            aggregation_method=aggregation_method,
            max_frame_score=round(max(frame_scores), 6),
            min_frame_score=round(min(frame_scores), 6),
            model_version=meta.model_version,
            architecture=meta.architecture,
            trained_on_deepfakes=meta.trained_on_deepfakes,
            is_calibrated=meta.is_calibrated,
            checkpoint_status=meta.checkpoint_status,
            summary_text=summary_text,
            face_detected=frames_with_faces > 0,
            limitations=VIDEO_LIMITATIONS,
            warnings=warnings,
            frame_predictions=frame_predictions,
        )

    return fastapi_app


app = create_app()
