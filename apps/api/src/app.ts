import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { env as defaultEnv, type AppEnv } from './config/env';
import { prisma } from './lib/prisma';
import { createAuthMiddleware } from './middleware/auth.middleware';
import { errorMiddleware } from './middleware/error.middleware';
import { createRateLimiters } from './middleware/rateLimit.middleware';
import { createUploadMiddleware } from './middleware/upload.middleware';
import { PrismaDataRepository } from './repositories/prisma.repository';
import type { DataRepository } from './repositories/types';
import { createAnalysisRouter } from './routes/analysis.routes';
import { createAuthRouter } from './routes/auth.routes';
import { createDashboardRouter } from './routes/dashboard.routes';
import { AnalysisService } from './services/analysis.service';
import { AuthService } from './services/auth.service';
import { DashboardService } from './services/dashboard.service';
import { HttpMLServiceClient, type MLServiceClient } from './services/mlClient.service';
import { LocalDiskStorageService, type StorageService } from './services/storage.service';

export interface AppDependencies {
  env?: AppEnv;
  repo?: DataRepository;
  storage?: StorageService;
  mlClient?: MLServiceClient;
  checkDbHealth?: () => Promise<boolean>;
}

export function createApp(deps: AppDependencies = {}): {
  app: Express;
  services: {
    authService: AuthService;
    analysisService: AnalysisService;
    dashboardService: DashboardService;
  };
} {
  const appEnv = deps.env ?? defaultEnv;
  const repo = deps.repo ?? new PrismaDataRepository(prisma);
  const storage = deps.storage ?? new LocalDiskStorageService(appEnv.UPLOAD_STORAGE_DIR);
  const mlClient =
    deps.mlClient ?? new HttpMLServiceClient(appEnv.ML_SERVICE_URL, appEnv.ML_SERVICE_TIMEOUT_MS);

  const authService = new AuthService(repo, appEnv);
  const analysisService = new AnalysisService(repo, storage, mlClient, appEnv);
  const dashboardService = new DashboardService(repo, mlClient, appEnv);

  const requireAuth = createAuthMiddleware(authService);
  const { apiLimiter, authLimiter } = createRateLimiters(appEnv);
  const uploads = createUploadMiddleware(appEnv);

  const app = express();
  app.set('trust proxy', 1);

  const allowedOrigins = appEnv.CORS_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(new Error('CORS origin not allowed'));
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));

  if (appEnv.NODE_ENV !== 'test') {
    app.use(morgan('combined'));
  }

  app.use('/api', apiLimiter);

  app.get('/api/health', async (_req, res) => {
    let dbOk = false;
    if (deps.checkDbHealth) {
      dbOk = await deps.checkDbHealth();
    } else {
      try {
        await prisma.$queryRaw`SELECT 1`;
        dbOk = true;
      } catch {
        dbOk = false;
      }
    }

    const mlHealth = await mlClient.healthCheck();

    res.status(dbOk ? 200 : 503).json({
      success: dbOk,
      data: {
        status: dbOk ? 'ok' : 'degraded',
        service: 'deepguard-api',
        database: dbOk ? 'connected' : 'disconnected',
        mlService: mlHealth.reachable ? 'connected' : 'unreachable',
        model: mlHealth.model ?? null,
      },
    });
  });

  app.use('/api/auth', authLimiter, createAuthRouter(authService, requireAuth));
  app.use('/api/analysis', createAnalysisRouter(analysisService, requireAuth, uploads));
  app.use('/api/dashboard', createDashboardRouter(dashboardService, requireAuth));

  app.use((_req, res) => {
    res.status(404).json({
      success: false,
      error: {
        code: 'ROUTE_NOT_FOUND',
        message: 'Endpoint does not exist',
      },
    });
  });

  app.use(errorMiddleware);

  return {
    app,
    services: {
      authService,
      analysisService,
      dashboardService,
    },
  };
}
