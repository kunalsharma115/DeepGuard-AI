# DeepGuard AI — System Architecture

DeepGuard AI is structured as a modular TypeScript monorepo paired with a dedicated Python PyTorch inference microservice.

```mermaid
flowchart LR
    Web["React Web App (Vite + TS + TanStack Query)"] -->|HTTPS + JWT| API["Node.js + Express API (TS + Zod + Multer)"]
    Mobile["React Native Mobile App (Expo + SecureStore)"] -->|HTTPS + JWT| API
    API -->|Prisma ORM| PG[("PostgreSQL Database")]
    API -->|Magic-Byte Verified Upload| Disk[("Configurable Storage Layer")]
    API -->|Multipart HTTP POST| ML["Python FastAPI ML Service (PyTorch + timm + OpenCV)"]
    ML -->|Loads Single or Ensemble| Ckpt[("Model Checkpoints / Manifest")]
```

## 1. Why a Separate Python ML Process?

- **Language & Ecosystem Fit:** PyTorch, `timm`, OpenCV, and Pillow execute natively in Python with C++/CUDA bindings (`libtorch`, `opencv`). Running inference inside the Node.js V8 process via child processes per request would incur repeated model reload latency (hundreds of milliseconds to seconds per request).
- **Persistent Model Residency:** FastAPI keeps the PyTorch model weights loaded in RAM/VRAM during lifespan startup (`app.state.ml`) so inference requests execute immediately.
- **Independent Scaling & Failure Isolation:** CPU/GPU-heavy tensor forward passes never block the Node.js event loop, which stays responsive for authentication, history queries, and file validation.

## 2. Request Lifecycle (Image / Video Analysis)

1. Client (Web or Expo Mobile) sends `POST /api/analysis/image` or `/video` with `Authorization: Bearer <accessToken>` and multipart file data.
2. Express `rateLimit` and `requireAuth` middleware validate request frequency and verify the JWT signature.
3. Multer buffers the upload up to `MAX_IMAGE_SIZE_MB` / `MAX_VIDEO_SIZE_MB`.
4. `fileValidation.ts` inspects **raw magic bytes** (`FF D8 FF` for JPEG, `89 50 4E 47` for PNG, `RIFF....WEBP`, `ftyp` for MP4/MOV, etc.) rather than trusting client-supplied extensions or MIME strings.
5. `LocalDiskStorageService` writes the media using a randomized UUID key (`images/<uuid>.jpg`), storing only the relative key in PostgreSQL (`stored_file_key`).
6. Node creates an `Analysis` row in `PROCESSING` status and forwards the media buffer to Python `POST /predict/image` or `POST /predict/video`.
7. Python decodes media, runs OpenCV face detection + padded square crop (or uniform frame sampling for video), executes PyTorch inference, and returns score, threshold, prediction label, model version, warnings, and limitations.
8. Node upserts `ModelVersion`, updates the `Analysis` row to `COMPLETED` (or `FAILED` if inference fails), and returns a standardized JSON response.
