# DeepGuard AI — Full-Stack Deepfake Detection Platform

DeepGuard AI is a full-stack media screening platform allowing users to upload images and videos, evaluate potential synthetic manipulation using a PyTorch inference service, inspect prediction scores vs. calibrated/uncalibrated thresholds, and manage private analysis history across Web and Mobile.

> **Important Disclaimer:** Model predictions are automated statistical estimates, **not** definitive proof of manipulation. Uncalibrated scores must not be interpreted as guaranteed probabilities.

---

## Project Structure

```text
DeepGuard/
├── apps/
│   ├── web/          # React 18 + Vite + TypeScript + Tailwind + TanStack Query + Axios
│   ├── mobile/       # Expo + React Native + TypeScript + React Navigation + SecureStore
│   ├── api/          # Node.js + Express + TypeScript + Prisma + PostgreSQL + JWT + Zod
│   └── ml-service/   # Python + FastAPI + PyTorch + timm + OpenCV + Training Pipeline
├── packages/
│   └── shared/       # Shared TypeScript types & Zod validation schemas
├── docs/             # Architecture, DB design, API docs, ML pipeline, Interview Q&A
├── .github/workflows/
│   └── ci.yml        # Automated Node & Python CI pipeline
├── docker-compose.yml
├── .env.example
└── package.json
```

---

## Quick Start (Docker Compose)

1. Copy `.env.example` to `.env` and adjust secrets if desired.
2. Start all services (`postgres`, `ml-service`, `api`, `web`):
   ```bash
   docker compose up --build
   ```
3. Access:
   - Web Frontend: `http://localhost:5173`
   - Node API: `http://localhost:4000/api/health`
   - Python ML Service: `http://localhost:8000/health`

---

## Local Development Setup

### Prerequisites
- Node.js `>= 20` (tested on `v22.17.0`)
- Python `>= 3.11` (tested on `3.13`)
- PostgreSQL `16` (via Docker `docker compose up -d postgres` or local PostgreSQL)

### 1. Install Dependencies & Generate Prisma Client
```bash
cp .env.example .env
npm install
npm run build:shared
npm run prisma:generate
npm run prisma:migrate
```

### 2. Start Services (3 Terminals)
```bash
# Terminal 1: Python ML Inference Service
cd apps/ml-service
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload

# Terminal 2: Node.js Express API
npm run dev:api

# Terminal 3: React Vite Web App
npm run dev:web
```

### 3. Run the Expo Mobile App
Set `EXPO_PUBLIC_API_URL` in `.env` (use `http://10.0.2.2:4000/api` for Android emulator or `http://<YOUR_LAN_IP>:4000/api` for a physical device):
```bash
npm run dev:mobile
```

---

## Model Training, Recommended Datasets & Ensemble Learning

No fabricated checkpoint or accuracy is shipped by default. Without a checkpoint in `apps/ml-service/checkpoints/`, the inference service runs an honest `EfficientNet-B0` baseline backbone with an untrained classification head (`trained_on_deepfakes=false`) and displays explicit warnings.

To train a high-accuracy model or multi-backbone ensemble yourself, see the complete step-by-step instructions in [`apps/ml-service/training/README.md`](apps/ml-service/training/README.md):
- **Recommended Datasets:** FaceForensics++ (`c23`/`c40`), Celeb-DF v2, DFDC, DeeperForensics-1.0, WildDeepfake, plus CIFAKE/GenImage for AI-generated images.
- **Recommended Models:** `efficientnet_b4`, `convnext_tiny`, `xception`, and `swin_tiny_patch4_window7_224`.
- **Ensemble Learning:** Train 2–3 diverse architectures with `training/train.py`, combine them with `training/train_ensemble.py` (validation-optimized weights + temperature scaling + TTA), and export `checkpoints/ensemble_manifest.json` directly into the serving service.

---

## Running Automated Tests

```bash
# Build & Typecheck all TypeScript workspaces
npm run build
npm run typecheck

# Run Node API integration tests + React Web component tests
npm test

# Run Python ML inference, checkpoint & training pipeline tests
cd apps/ml-service
pytest -v
```

---

## Documentation
- [System Architecture](docs/architecture.md)
- [Database Design](docs/database-design.md)
- [REST API Reference](docs/api-documentation.md)
- [ML Inference & Training Pipeline](docs/ml-pipeline.md)
- [Technical Interview Questions & Answers](docs/interview-questions.md)
