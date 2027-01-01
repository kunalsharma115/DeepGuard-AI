# DeepGuard AI — REST API Documentation

Base URL (Node API): `http://localhost:4000/api`  
Base URL (Python ML Service): `http://localhost:8000`

All Node.js responses follow a consistent envelope:

```json
{
  "success": true,
  "data": { }
}
```

Error responses return:

```json
{
  "success": false,
  "error": {
    "code": "BAD_REQUEST",
    "message": "Human-readable explanation"
  }
}
```

---

## Authentication Endpoints

| Method | Path | Auth | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/register` | Public | Create account (`name`, `email`, `password`), returns `{ user, tokens }`. |
| `POST` | `/api/auth/login` | Public | Verify credentials and issue access + refresh JWT pair. |
| `POST` | `/api/auth/refresh` | Public | Rotate refresh token and issue fresh token pair. |
| `POST` | `/api/auth/logout` | Public | Revoke refresh token session. |
| `GET` | `/api/auth/me` | Bearer JWT | Return current authenticated user profile. |
| `PATCH` | `/api/auth/me` | Bearer JWT | Update display `name`. |

---

## Analysis Endpoints

| Method | Path | Auth | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/analysis/image` | Bearer JWT | Multipart field `file` (JPEG/PNG/WEBP, magic-byte checked). Runs ML inference and stores record. |
| `POST` | `/api/analysis/video` | Bearer JWT | Multipart field `file` (MP4/MOV/AVI/WEBM, magic-byte checked). Samples frames and aggregates scores. |
| `GET` | `/api/analysis` | Bearer JWT | Paginated history (`page`, `limit`, `mediaType`, `predictionLabel`, `search`). |
| `GET` | `/api/analysis/:id` | Bearer JWT | Fetch detailed record (enforces user ownership or `ADMIN` role). |
| `DELETE` | `/api/analysis/:id` | Bearer JWT | Delete database record and stored media file (enforces ownership). |

---

## Dashboard & Health Endpoints

| Method | Path | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/dashboard/summary` | Bearer JWT | Totals, real vs potentially fake counts, average latency, active ML metadata, recent 5 analyses. |
| `GET` | `/api/health` | Public | Reports API health, PostgreSQL connectivity, and ML service reachability. |

---

## Python ML Inference Service Endpoints

| Method | Path | Description |
| :--- | :--- | :--- |
| `GET` | `/health` | Returns loaded model version, architecture, `trained_on_deepfakes`, `is_calibrated`, threshold, and status (`ok` / `degraded`). |
| `POST` | `/model/reload` | Hot-reloads `checkpoints/ensemble_manifest.json` or `checkpoints/best_model.pt`. |
| `POST` | `/predict/image` | Runs face detection, preprocessing, and single/ensemble CNN inference on uploaded image bytes. |
| `POST` | `/predict/video` | Uniformly samples up to `ML_VIDEO_MAX_FRAMES` frames, runs batched face cropping + inference, and aggregates via `top_40pct_face_frames_mean`. |
