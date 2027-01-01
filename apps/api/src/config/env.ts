import dotenv from 'dotenv';
import path from 'node:path';
import { z } from 'zod';

dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });
dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  CORS_ORIGINS: z.string().default('http://localhost:5173,http://localhost:8081'),
  DATABASE_URL: z
    .string()
    .default('postgresql://deepguard:deepguard_dev_pass@localhost:5432/deepguard?schema=public'),
  JWT_ACCESS_SECRET: z
    .string()
    .min(16)
    .default('deepguard-dev-access-secret-change-in-production-32chars'),
  JWT_REFRESH_SECRET: z
    .string()
    .min(16)
    .default('deepguard-dev-refresh-secret-change-in-production-32chars'),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),
  UPLOAD_STORAGE_DIR: z.string().default(path.resolve(process.cwd(), 'uploads')),
  MAX_IMAGE_SIZE_MB: z.coerce.number().positive().default(10),
  MAX_VIDEO_SIZE_MB: z.coerce.number().positive().default(50),
  FILE_RETENTION_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(900000),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(200),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(30),
  ML_SERVICE_URL: z.string().url().default('http://localhost:8000'),
  ML_SERVICE_TIMEOUT_MS: z.coerce.number().int().positive().default(60000),
});

export type AppEnv = z.infer<typeof envSchema>;

export const env: AppEnv = envSchema.parse(process.env);
