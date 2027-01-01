# DeepGuard AI — ML Inference & Training Pipeline

## 1. Honest Baseline vs. Trained Checkpoints

By default, no fabricated accuracy claims or fake weights exist in the repository:
- When `apps/ml-service/checkpoints/` has no trained checkpoint, `load_detector_engine()` loads an ImageNet-pretrained `efficientnet_b0` backbone with a deterministic baseline binary head (`trained_on_deepfakes = false`, `is_calibrated = false`) and surfaces clear limitation warnings in every response and UI screen.
- When you train your own model (`training/train.py`) or multi-backbone ensemble (`training/train_ensemble.py`) and export to `checkpoints/`, `ml-service` automatically loads your fine-tuned weights, preprocessing config, temperature calibration scalar, and validation-selected decision threshold.

## 2. Image & Video Inference Flow

### Image Pipeline (`POST /predict/image`)
1. Decode uploaded bytes safely via Pillow (`RGB`).
2. `FaceExtractor` runs OpenCV Haar Cascade (or RetinaFace if `ML_FACE_DETECTOR_BACKEND=retinaface`) to find the largest face, expands the bounding box by 25% margin into a square crop, and falls back to center-crop if no frontal face is visible (`face_detected = false` + warning).
3. `PreprocessConfig` resizes to `image_size` (e.g., `224×224` or `380×380`) and normalizes with ImageNet channel statistics.
4. `DeepfakeDetectorEngine` computes logits across 1 model or $M$ ensemble members, optionally applies horizontal-flip Test-Time Augmentation (TTA), divides logits by temperature $T$, applies sigmoid, and compares against `decision_threshold`.

### Video Pipeline (`POST /predict/video`)
1. Decodes video stream via OpenCV `VideoCapture` using a cleaned-up temporary file.
2. Computes representative frame indices uniformly across video duration (`max_frames=16`, configurable via `ML_VIDEO_MAX_FRAMES` and `ML_VIDEO_SAMPLE_FPS`) rather than running expensive inference on every frame.
3. Extracts face crops per sampled frame and runs batched PyTorch inference.
4. Aggregates frame scores via **`top_40pct_face_frames_mean`**: averages the top 40% highest-scoring face-detected frames so localized partial-clip face swaps are not washed out while avoiding single-frame outlier spikes.
5. Explicitly documents the limitation that frame-level spatial CNNs/ViTs do **not** capture cross-frame temporal motion anomalies (blink rate, flicker, lip-audio sync).

## 3. Training Pipeline Safeguards Against Overfitting & Leakage

1. **Group-Aware Splitting (`StratifiedGroupKFold`):** All frames extracted from a single video or identity share a `split_group`, guaranteeing zero video/identity overlap across train, validation, and test splits.
2. **Perceptual Deduplication (`dHash`):** `face_preprocess.py` computes 64-bit difference hashes to strip near-duplicate consecutive frames before splitting.
3. **Deepfake-Specific Augmentations:** Random JPEG compression (`quality 40–95`), Gaussian blur, color jitter, and RandomErasing prevent the model from relying on fragile raw-PNG compression artifacts.
4. **Two-Stage Fine-Tuning & Imbalance Handling:** Supports `pos_weight` BCE, `WeightedRandomSampler`, or `BinaryFocalLoss`, paired with frozen-backbone warmup followed by differential-LR cosine annealing and early stopping on validation ROC-AUC.
5. **Validation-Only Threshold & Temperature Calibration:** Fits temperature scaling $T$ and selects the optimal threshold (`macro_f1`, `youden`, or `target_fpr`) strictly on the validation set before a single pass on the held-out test set or cross-dataset benchmark.
6. **Ensemble Learning (`train_ensemble.py`):** Blends diverse backbones (e.g., `EfficientNet-B4` + `ConvNeXt-Tiny` + `Swin-Tiny`) with validation-optimized simplex weights (`SLSQP`) minimizing binary cross-entropy.
