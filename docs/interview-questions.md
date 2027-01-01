# DeepGuard AI — Technical Interview Questions & Answers

This guide connects core software engineering and ML concepts directly to how **DeepGuard AI** is implemented.

---

### 1. React Reconciliation & Rendering
**Q: How does React reconciliation work in DeepGuard's UI (for example, in the History table and FrameTimeline)?**  
**A:** React builds a lightweight Virtual DOM tree and diffs changes against the previous render using its reconciliation fiber algorithm. When rendering lists such as `data.items.map((item) => <tr key={item.id}>)` in `HistoryPage.tsx` or `frames.map((frame) => <div key={frame.frameIndex}>)` in `FrameTimeline.tsx`, stable unique keys (`item.id`, `frame.frameIndex`) let React match existing DOM nodes across pagination, filtering, and deletion rather than tearing down and recreating whole rows.

### 2. React Hooks
**Q: Which custom hooks did you build and why?**  
**A:**
- `useAuth` (`apps/web/src/hooks/useAuth.ts`) encapsulates session state, login/register/logout actions, and `AuthContext` access.
- `useMediaUpload` (`apps/web/src/hooks/useAnalyses.ts`) combines TanStack Query's `useMutation` with local `uploadProgress` and `stage` (`uploading` → `analyzing` → `completed`) state via Axios `onUploadProgress`, and automatically invalidates `['analyses']` and `['dashboard-summary']` caches on completion.
- `useEffect` in `ImageAnalysisPage.tsx` creates `URL.createObjectURL(selectedFile)` for local preview and cleans it up in the return callback (`URL.revokeObjectURL`) to prevent browser memory leaks.

### 3. State Management
**Q: Why use TanStack Query alongside React Context instead of Redux?**  
**A:** DeepGuard separates **client/session state** (authenticated user in `AuthContext` and ephemeral toast alerts in `ToastContext`) from **server state** (dashboard stats, analysis history, detail records). TanStack Query handles server-state caching, loading skeletons, background refetching, error states, and cache invalidation on mutations (`deleteMutation`, `upload`) without boilerplate reducers.

### 4. API Integration
**Q: How do the Web and Expo Mobile apps handle expired access tokens seamlessly?**  
**A:** Both `apps/web/src/lib/apiClient.ts` and `apps/mobile/src/lib/apiClient.ts` attach the Bearer JWT in an Axios request interceptor and intercept `401` responses in a response interceptor. A shared promise lock (`refreshPromise` / `refreshLock`) ensures multiple concurrent requests only trigger a single `POST /api/auth/refresh` call, persist the rotated tokens (`localStorage` on web, `expo-secure-store` on mobile), and replay the failed requests cleanly.

### 5. JWT Authentication & Security
**Q: How are JWT access and refresh tokens secured in DeepGuard?**  
**A:** Access tokens (`15m` short TTL) are statelessly verified by `requireAuth` middleware. Refresh tokens (`7d`) are hashed with SHA-256 and stored in PostgreSQL (`refresh_tokens`). Each refresh call revokes the used token and issues a new pair; if a revoked token is replayed, `AuthService.refresh()` treats it as token theft and revokes all active refresh tokens for that user.

### 6. Node.js Event Loop
**Q: Why doesn't ML inference block the Node.js event loop?**  
**A:** Node.js executes JS on a single-threaded event loop optimized for non-blocking I/O. Heavy CPU/GPU matrix multiplications would freeze all concurrent HTTP requests if executed inside Node. Instead, Node offloads tensor execution via async HTTP (`HttpMLServiceClient`) to the separate Python FastAPI service, keeping the event loop free to serve auth, validation, and history requests concurrently.

### 7. REST API Design
**Q: What makes DeepGuard's REST API clean and predictable?**  
**A:** Resource-oriented endpoints (`/api/auth/*`, `/api/analysis/*`, `/api/dashboard/summary`), Zod request validation, centralized `errorMiddleware` mapping `AppError` subclasses (`400`, `401`, `403`, `404`, `409`, `422`, `503`), magic-byte upload validation before storage, rate limiting (`express-rate-limit`), and consistent JSON envelopes `{ success, data }`.

### 8. PostgreSQL Indexing
**Q: Which indexes did you define in Prisma and why?**  
**A:** In `apps/api/prisma/schema.prisma`, `Analysis` defines `@@index([userId, createdAt(sort: Desc)])` so dashboard recent-item queries and paginated user history execute an index scan instead of sorting the entire table; `@@index([userId, mediaType])` and `@@index([userId, predictionLabel])` accelerate filter queries; and `@@index([expiresAt])` optimizes the scheduled retention purge.

### 9. Model Inference
**Q: What happens at runtime when a user uploads an image to Python `ml-service`?**  
**A:** FastAPI keeps the PyTorch `DeepfakeDetectorEngine` loaded in memory (`eval()` mode + `@torch.inference_mode()`). Incoming image bytes are decoded by Pillow, cropped around the primary face by `FaceExtractor`, resized and ImageNet-normalized via `PreprocessConfig`, passed through the backbone(s) + optional horizontal-flip TTA + temperature scaling + sigmoid, and compared against `decision_threshold`.

### 10. CNN Architecture
**Q: What model architecture does DeepGuard use and why?**  
**A:** The baseline uses `EfficientNet-B0` (via `timm`), which uses compound scaling and mobile inverted bottleneck depthwise separable convolutions (`MBConv` + Squeeze-and-Excitation) for strong feature extraction at low CPU/GPU cost. For higher training accuracy, the same `create_binary_backbone()` factory swaps cleanly to `EfficientNet-B4`, `ConvNeXt-Tiny`, `Xception`, or `Swin-Tiny`—or combines them in an ensemble.

### 11. Transfer Learning & Fine-Tuning
**Q: Why does `training/train.py` use two-stage fine-tuning?**  
**A:** ImageNet-pretrained backbones already detect edges, textures, and facial contours. Training the randomly initialized binary head first (`--warmup-epochs`) while freezing the backbone prevents large random gradients from corrupting pretrained filters. Stage 2 unfreezes the backbone with a lower differential learning rate (`lr * 0.25`) and `CosineAnnealingLR` so the convolutional filters adapt delicately to subtle forgery artifacts.

### 12. Data Augmentation
**Q: Which augmentations matter most for deepfake detection?**  
**A:** Beyond flips and color jitter, `training/dataset.py` includes `RandomJPEGCompression` (quality 40–95) and `RandomGaussianBlurPIL`. Without compression augmentation, models memorize lossless PNG sensor noise and fail badly on real-world re-encoded social media images and videos.

### 13. Overfitting & Data Leakage
**Q: How does DeepGuard prevent frame-level data leakage?**  
**A:** Splitting extracted video frames randomly puts near-identical frames from the same video into both train and test sets, causing inflated 99% accuracy that collapses on new videos. DeepGuard assigns every frame from a video/identity the same `split_group`, removes near-duplicate frames using 64-bit `dHash`, and splits strictly with `StratifiedGroupKFold` plus runtime disjointness assertions.

### 14. Precision, Recall, F1 & ROC-AUC
**Q: Why shouldn't you optimize a deepfake detector solely for accuracy?**  
**A:** Deepfake datasets are often imbalanced, and false positives vs. false negatives carry asymmetric costs (falsely accusing an authentic journalist vs. missing a fabricated scam video). `training/metrics.py` tracks **Precision**, **Recall**, **Macro F1**, **ROC-AUC** (ranking quality across all thresholds), and **PR-AUC**, and selects the decision threshold on the validation set (`macro_f1`, `youden`, or `target_fpr`) rather than hardcoding 0.5 or tuning on test data.

### 15. Image Preprocessing
**Q: Why detect and crop faces before passing images to the classifier?**  
**A:** Most deepfakes manipulate facial regions while leaving the background untouched. Passing a full high-resolution scene shrinks the face into tiny pixels after resizing to `224×224`. Cropping the face with a 25% margin preserves jawline, eye, and blending boundary details at full model input resolution.

### 16. Video Frame Sampling
**Q: How does video inference balance accuracy and latency?**  
**A:** Instead of scoring every frame (e.g., 900 frames for a 30s 30fps clip), `video_frames.py` samples up to `ML_VIDEO_MAX_FRAMES` (default 16) uniformly spaced frames, extracts faces, runs batched inference, and aggregates via `top_40pct_face_frames_mean`. This avoids diluting localized manipulations while filtering single-frame noise—while clearly warning users that spatial frame models do not capture temporal motion artifacts.

### 17. Python & Node.js Communication
**Q: How do Node.js and Python communicate reliably?**  
**A:** Node sends `multipart/form-data` over HTTP (`HttpMLServiceClient`) with an explicit `ML_SERVICE_TIMEOUT_MS`. Upstream 4xx errors map to HTTP `422 Unprocessable Entity`, while network failures or `503` degraded checkpoint states map cleanly to `503 Service Unavailable` and mark the PostgreSQL `Analysis` row as `FAILED`.

### 18. Docker & CI/CD
**Q: How are containers and CI configured for production readiness?**  
**A:** `docker-compose.yml` orchestrates `postgres:16-alpine` (persistent `deepguard_pgdata` volume + `pg_isready`), `ml-service` (Python 3.12 + mounted checkpoints), `api` (Node 22 + Prisma migrations + persistent `deepguard_uploads`), and `web` (Nginx serving compiled Vite static assets), all wired with Docker health checks. `.github/workflows/ci.yml` automatically validates Prisma, builds TypeScript packages, runs API/Web Vitest suites, syntax-checks Python, and runs Pytest on every push/PR.
