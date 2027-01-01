# DeepGuard AI — Database Design

DeepGuard AI uses **PostgreSQL 16** managed through **Prisma ORM** (`apps/api/prisma/schema.prisma`).

## Entity Relationship Diagram

```mermaid
erDiagram
    User ||--o{ RefreshToken : owns
    User ||--o{ Analysis : submits
    ModelVersion ||--o{ Analysis : scored_by

    User {
        string id PK
        string name
        string email UK
        string password_hash
        enum role
        datetime created_at
        datetime updated_at
    }

    RefreshToken {
        string id PK
        string user_id FK
        string token_hash UK
        datetime expires_at
        datetime revoked_at
        datetime created_at
    }

    ModelVersion {
        string id PK
        string version UK
        string architecture
        boolean trained_on_deepfakes
        boolean is_calibrated
        float default_threshold
        string checkpoint_status
        json metrics_summary
        datetime created_at
    }

    Analysis {
        string id PK
        string user_id FK
        string model_version_id FK
        enum media_type
        string original_filename
        string stored_file_key
        string mime_type
        int file_size_bytes
        enum prediction_label
        float model_score
        float decision_threshold
        enum processing_status
        int processing_time_ms
        int frames_processed
        string model_version
        json summary
        string error_message
        datetime expires_at
        datetime created_at
        datetime updated_at
    }
```

## Key Design Decisions

1. **No Binary Blobs in PostgreSQL:** Uploaded images and videos are stored via `StorageService` on disk (or S3-compatible object storage in production), while PostgreSQL stores only `stored_file_key` and metadata. This keeps database backups small, prevents WAL bloat, and allows zero-copy streaming.
2. **Hashed Refresh Tokens (`RefreshToken`):** Refresh tokens are hashed with SHA-256 before persistence. Rotation revokes the old token on each `/api/auth/refresh`, and replay of a revoked token invalidates all user sessions (`revokeAllUserRefreshTokens`).
3. **Composite & Filtering Indexes:**
   - `@@index([userId, createdAt(sort: Desc)])` speeds up paginated History and Dashboard "Recent Analyses" queries without full-table scans.
   - `@@index([userId, mediaType])` and `@@index([userId, predictionLabel])` accelerate filtered History queries.
   - `@@index([expiresAt])` makes the retention cleanup job (`purgeExpiredAnalyses`) fast.
4. **Cascade & Retention Integrity:** Deleting a `User` cascades to their `RefreshToken` and `Analysis` rows. Deleting an `Analysis` via the API explicitly invokes `storage.deleteFile(storedFileKey)` before removing the row.
