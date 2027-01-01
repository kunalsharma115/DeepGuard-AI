import { env } from './config/env';
import { logger } from './lib/logger';
import { prisma } from './lib/prisma';
import { createApp } from './app';

const { app, services } = createApp();

const server = app.listen(env.PORT, () => {
  logger.info('DeepGuard API server listening', {
    port: env.PORT,
    nodeEnv: env.NODE_ENV,
  });
});

// Periodically purge expired uploads under configured retention policy
const retentionTimer = setInterval(() => {
  void services.analysisService.purgeExpiredAnalyses().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : 'Retention purge failed';
    logger.error('Retention cleanup job failed', { message });
  });
}, 6 * 60 * 60 * 1000);

retentionTimer.unref();

async function shutdown(signal: string): Promise<void> {
  logger.info('Shutting down API server', { signal });
  clearInterval(retentionTimer);
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on('SIGINT', () => {
  void shutdown('SIGINT');
});

process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});
