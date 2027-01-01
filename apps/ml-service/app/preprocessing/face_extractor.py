"""Face detection and square padded cropping utilities."""

from dataclasses import dataclass
import cv2
import numpy as np
from PIL import Image


@dataclass
class FaceExtractionResult:
    cropped_rgb: Image.Image
    face_detected: bool
    num_faces_detected: int
    bbox: tuple[int, int, int, int] | None = None


class FaceExtractor:
    """Extracts the primary face region with margin, or falls back to center square crop."""

    def __init__(self, backend: str = "opencv_haar", margin_ratio: float = 0.25) -> None:
        self.backend = backend
        self.margin_ratio = margin_ratio
        cascade_path = cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
        self.haar_cascade = cv2.CascadeClassifier(cascade_path)
        if self.haar_cascade.empty():
            raise RuntimeError(f"Failed to load OpenCV Haar cascade from {cascade_path}")

    def extract(self, rgb_image: Image.Image) -> FaceExtractionResult:
        np_rgb = np.array(rgb_image.convert("RGB"))
        height, width = np_rgb.shape[:2]

        boxes: list[tuple[int, int, int, int]] = []
        if self.backend == "retinaface":
            boxes = self._detect_retinaface(np_rgb)
        if not boxes:
            boxes = self._detect_haar(np_rgb)

        if boxes:
            # Select the largest detected face area
            x, y, w, h = max(boxes, key=lambda b: b[2] * b[3])
            crop_box = self._padded_square_box(x, y, w, h, width, height)
            cropped = rgb_image.crop(crop_box)
            return FaceExtractionResult(
                cropped_rgb=cropped,
                face_detected=True,
                num_faces_detected=len(boxes),
                bbox=(x, y, w, h),
            )

        # Graceful center square fallback when no frontal face is found
        side = min(width, height)
        left = max(0, (width - side) // 2)
        top = max(0, (height - side) // 2)
        cropped = rgb_image.crop((left, top, left + side, top + side))
        return FaceExtractionResult(
            cropped_rgb=cropped,
            face_detected=False,
            num_faces_detected=0,
            bbox=None,
        )

    def _detect_haar(self, np_rgb: np.ndarray) -> list[tuple[int, int, int, int]]:
        gray = cv2.cvtColor(np_rgb, cv2.COLOR_RGB2GRAY)
        gray = cv2.equalizeHist(gray)
        detections = self.haar_cascade.detectMultiScale(
            gray,
            scaleFactor=1.1,
            minNeighbors=5,
            minSize=(40, 40),
        )
        if len(detections) == 0:
            return []
        return [(int(x), int(y), int(w), int(h)) for (x, y, w, h) in detections]

    def _detect_retinaface(self, np_rgb: np.ndarray) -> list[tuple[int, int, int, int]]:
        try:
            from retinaface import RetinaFace  # type: ignore

            bgr = cv2.cvtColor(np_rgb, cv2.COLOR_RGB2BGR)
            faces = RetinaFace.detect_faces(bgr)
            if not isinstance(faces, dict):
                return []
            boxes: list[tuple[int, int, int, int]] = []
            for face_data in faces.values():
                area = face_data.get("facial_area")
                if area and len(area) == 4:
                    x1, y1, x2, y2 = [int(v) for v in area]
                    boxes.append((x1, y1, max(1, x2 - x1), max(1, y2 - y1)))
            return boxes
        except Exception:
            return []

    def _padded_square_box(
        self, x: int, y: int, w: int, h: int, img_w: int, img_h: int
    ) -> tuple[int, int, int, int]:
        cx = x + w / 2.0
        cy = y + h / 2.0
        side = int(max(w, h) * (1.0 + 2.0 * self.margin_ratio))
        side = max(16, min(side, max(img_w, img_h)))

        x1 = int(round(cx - side / 2.0))
        y1 = int(round(cy - side / 2.0))
        x2 = x1 + side
        y2 = y1 + side

        if x1 < 0:
            x2 = min(img_w, x2 - x1)
            x1 = 0
        if y1 < 0:
            y2 = min(img_h, y2 - y1)
            y1 = 0
        if x2 > img_w:
            shift = x2 - img_w
            x1 = max(0, x1 - shift)
            x2 = img_w
        if y2 > img_h:
            shift = y2 - img_h
            y1 = max(0, y1 - shift)
            y2 = img_h

        return (x1, y1, x2, y2)
