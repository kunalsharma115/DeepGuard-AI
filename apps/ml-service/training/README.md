# DeepGuard AI — Model Training, Dataset & Ensemble Guide

This guide explains how to train a high-accuracy deepfake detection model (and multi-model ensemble) using your own GPU/Colab/cloud setup and plug it directly into DeepGuard AI.

---

## 1. Recommended Public Datasets (Use Multi-Dataset Mixing for High Generalization!)

Training on a single dataset causes models to overfit to one generator's artifacts. Combine multiple datasets and reserve at least one unseen dataset for **cross-dataset evaluation**.

### Video Face-Swap & Facial Reenactment Benchmarks
1. **FaceForensics++ (FF++ c23 & c40)** *(Best foundational benchmark)*
   - Contains 1,000 real YouTube videos + 4 manipulation methods (`Deepfakes`, `Face2Face`, `FaceSwap`, `NeuralTextures`) + `FaceShifter`.
   - Train primarily on `c23` (visually high-quality compression) and include `c40` (heavy compression) so the model survives social media re-encoding.
2. **Celeb-DF (v2)** *(Essential for testing/fine-tuning on clean high-res swaps)*
   - 590 real celebrity videos and 5,639 high-quality deepfakes with far fewer color/blending boundary artifacts than older datasets.
   - Great as a cross-dataset test set OR mixed into training after reserving an unseen subset.
3. **DFDC (Deepfake Detection Challenge — Kaggle/Meta)** *(Best real-world lighting, skin tone & pose diversity)*
   - Massive diversity in camera angles, backgrounds, occlusion, and multiple faces per frame.
4. **DeeperForensics-1.0** *(Best perturbation robustness)*
   - Real faces recorded under varied expressions and camera angles, with realistic distortions.
5. **WildDeepfake** *(In-the-wild internet deepfakes)*
   - Collected directly from public online clips rather than synthetic lab splits; strongly improves real-world robustness.

### Synthetic AI Image / Diffusion Portrait Datasets (Optional for Image Tab)
- **CIFAKE** / **GenImage** / **OpenForensics**: Useful if you also want to catch Stable Diffusion / Midjourney / StyleGAN synthetic portraits alongside face-swaps.

---

## 2. Recommended Model Architectures & Ensemble Strategy

### Top Individual Backbones (All Supported Out-of-the-Box via `--arch`)
| Architecture | `--arch` Flag | Recommended `--image-size` | Why It Works Well |
| :--- | :--- | :--- | :--- |
| **EfficientNet-B4** | `efficientnet_b4` | `380` (or `256`) | Strongest classic CNN baseline in DFDC winning solutions; high resolution preserves subtle blending boundary artifacts. |
| **ConvNeXt-Tiny / Small** | `convnext_tiny` / `convnext_small` | `224` | Modern pure-CNN with 7×7 depthwise kernels; catches both local skin texture anomalies and global facial proportion mismatches. |
| **XceptionNet** | `xception` | `299` | Classic FaceForensics++ benchmark leader using depthwise separable convolutions sensitive to high-frequency artifacts. |
| **Swin-Tiny** | `swin_tiny_patch4_window7_224` | `224` | Hierarchical Vision Transformer; complements CNNs by modeling long-range asymmetry (left vs. right eye/ear lighting). |
| **EfficientNet-B0** | `efficientnet_b0` | `224` | Fast CPU/edge baseline for rapid prototyping and iteration. |

### Why Ensemble Learning Boosts Accuracy & Cross-Dataset ROC-AUC
Combining **architecturally diverse models** (e.g., `EfficientNet-B4` + `ConvNeXt-Tiny` + `Swin-Tiny`) significantly reduces variance and cross-generator overfitting because:
- CNNs (`EfficientNet-B4`, `Xception`) excel at local pixel/frequency blending artifacts around the jawline, nose bridge, and hairline.
- Vision Transformers / Modern large-kernel ConvNets (`Swin-Tiny`, `ConvNeXt`) excel at global semantic consistency (lighting direction, eye gaze alignment, facial symmetry).

Our `train_ensemble.py` script learns **validation-optimal non-negative weights** and **temperature scaling calibration ($T$)** so the ensemble outputs calibrated probability estimates rather than raw uncalibrated logits.

---

## 3. Step-by-Step Training Pipeline

### Step 1: Extract Faces & Build Anti-Leakage Metadata
Never split video frames randomly! Use `face_preprocess.py` so every frame from the same video shares the same `group_id` and near-duplicate frames are removed via 64-bit `dHash`.

```bash
cd apps/ml-service

python training/face_preprocess.py \
  --input-dir /datasets/ffpp/real_videos \
  --output-dir data/processed_faces/real \
  --metadata-csv data/metadata.csv \
  --label real \
  --source-dataset ffpp_c23 \
  --max-frames-per-video 16 \
  --detector retinaface

python training/face_preprocess.py \
  --input-dir /datasets/ffpp/fake_videos \
  --output-dir data/processed_faces/fake \
  --metadata-csv data/metadata.csv \
  --label fake \
  --source-dataset ffpp_c23 \
  --max-frames-per-video 16 \
  --detector retinaface
```

### Step 2: Train Diverse Individual Backbones (Two-Stage Fine-Tuning)

**Model 1: EfficientNet-B4**
```bash
python training/train.py \
  --metadata-csv data/metadata.csv \
  --arch efficientnet_b4 \
  --model-version deepguard-effnetb4-v1.0 \
  --image-size 380 \
  --batch-size 16 \
  --warmup-epochs 2 \
  --epochs 12 \
  --lr 3e-4 \
  --imbalance-strategy pos_weight \
  --threshold-strategy macro_f1 \
  --calibrate-temperature \
  --output-dir runs/effnetb4_v1
```

**Model 2: ConvNeXt-Tiny**
```bash
python training/train.py \
  --metadata-csv data/metadata.csv \
  --arch convnext_tiny \
  --model-version deepguard-convnext-v1.0 \
  --image-size 224 \
  --batch-size 32 \
  --warmup-epochs 2 \
  --epochs 12 \
  --lr 2e-4 \
  --imbalance-strategy pos_weight \
  --calibrate-temperature \
  --output-dir runs/convnext_v1
```

**Model 3 (Optional): Swin-Tiny**
```bash
python training/train.py \
  --metadata-csv data/metadata.csv \
  --arch swin_tiny_patch4_window7_224 \
  --model-version deepguard-swintiny-v1.0 \
  --image-size 224 \
  --batch-size 32 \
  --warmup-epochs 2 \
  --epochs 12 \
  --lr 1e-4 \
  --calibrate-temperature \
  --output-dir runs/swintiny_v1
```

### Step 3: Build & Export the Ensemble
```bash
python training/train_ensemble.py \
  --checkpoints runs/effnetb4_v1/best_model.pt runs/convnext_v1/best_model.pt runs/swintiny_v1/best_model.pt \
  --val-csv runs/effnetb4_v1/val_split.csv \
  --test-csv runs/effnetb4_v1/test_split.csv \
  --model-version deepguard-ensemble-v1.0 \
  --use-tta \
  --export-to-serving \
  --output-dir runs/ensemble_v1
```
Passing `--export-to-serving` automatically writes `checkpoints/ensemble_manifest.json` (or `checkpoints/best_model.pt` for a single model), which `apps/ml-service` loads automatically on restart or via `POST /model/reload`.

### Step 4: Cross-Dataset Evaluation on Unseen Data (e.g., Celeb-DF v2)
```bash
python training/evaluate.py \
  --checkpoint checkpoints/ensemble_manifest.json \
  --test-csv data/celeb_df_test_metadata.csv \
  --output-dir runs/cross_eval_celebdf
```
Inspect `runs/cross_eval_celebdf/eval_metrics.json`, `confusion_matrix.png`, and `roc_pr_curves.png` to verify cross-dataset ROC-AUC, PR-AUC, Macro F1, False Positive Rate, and False Negative Rate before deploying.
