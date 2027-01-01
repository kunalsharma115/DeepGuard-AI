"""Video decoding and representative frame sampling utilities."""

from dataclasses import dataclass
import math
import os
import tempfile
import cv2
from PIL import Image


class VideoDecodeError(ValueError):
    """Raised when uploaded video bytes cannot be opened or contain no readable frames."""


@dataclass
class SampledFrame:
    frame_index: int
    timestamp_sec: float
    image: Image.Image


@dataclass
class VideoExtractionResult:
    frames: list[SampledFrame]
    fps: float
    total_frames: int
    duration_sec: float


def sample_video_frames(
    video_bytes: bytes,
    max_frames: int = 16,
    sample_fps: float = 1.0,
) -> VideoExtractionResult:
    """
    Decodes video bytes and extracts up to `max_frames` uniformly spaced
    or FPS-paced representative frames.
    """
    if not video_bytes:
        raise VideoDecodeError("Uploaded video payload is empty.")

    temp_path = None
    capture = None
    try:
        with tempfile.NamedTemporaryFile(suffix=".mp4", delete=False) as tmp:
            tmp.write(video_bytes)
            temp_path = tmp.name

        capture = cv2.VideoCapture(temp_path)
        if not capture.isOpened():
            raise VideoDecodeError("Unable to open video stream. File may be corrupted or unsupported.")

        fps = float(capture.get(cv2.CAP_PROP_FPS) or 0.0)
        if fps <= 0.0 or math.isnan(fps):
            fps = 24.0

        total_frames = int(capture.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
        target_indices: list[int] = []

        if total_frames > 0:
            duration_sec = total_frames / fps
            desired_by_fps = max(1, int(math.floor(duration_sec * sample_fps)))
            num_to_sample = min(max_frames, total_frames, max(4, desired_by_fps))

            if num_to_sample == 1:
                target_indices = [0]
            else:
                step = (total_frames - 1) / (num_to_sample - 1)
                target_indices = sorted({int(round(i * step)) for i in range(num_to_sample)})

            sampled: list[SampledFrame] = []
            for idx in target_indices:
                capture.set(cv2.CAP_PROP_POS_FRAMES, idx)
                ok, frame_bgr = capture.read()
                if not ok or frame_bgr is None:
                    continue
                frame_rgb = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2RGB)
                sampled.append(
                    SampledFrame(
                        frame_index=idx,
                        timestamp_sec=round(idx / fps, 2),
                        image=Image.fromarray(frame_rgb),
                    )
                )
        else:
            # Fallback sequential scan when container metadata omits frame count
            sampled = []
            stride = max(1, int(round(fps / max(sample_fps, 0.25))))
            idx = 0
            while len(sampled) < max_frames:
                ok, frame_bgr = capture.read()
                if not ok or frame_bgr is None:
                    break
                if idx % stride == 0:
                    frame_rgb = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2RGB)
                    sampled.append(
                        SampledFrame(
                            frame_index=idx,
                            timestamp_sec=round(idx / fps, 2),
                            image=Image.fromarray(frame_rgb),
                        )
                    )
                idx += 1
            total_frames = idx
            duration_sec = round(total_frames / fps, 2) if fps > 0 else 0.0

        if not sampled:
            raise VideoDecodeError("Video stream contained zero decodable frames.")

        return VideoExtractionResult(
            frames=sampled,
            fps=round(fps, 2),
            total_frames=total_frames,
            duration_sec=round(duration_sec, 2),
        )
    finally:
        if capture is not None:
            capture.release()
        if temp_path and os.path.exists(temp_path):
            try:
                os.remove(temp_path)
            except OSError:
                pass
