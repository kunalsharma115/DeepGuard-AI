import type { DashboardSummary } from '@deepguard/shared';
import type { AppEnv } from '../config/env';
import type { DataRepository } from '../repositories/types';
import { toAnalysisRecord } from './analysis.service';
import type { MLServiceClient } from './mlClient.service';

export class DashboardService {
  constructor(
    private readonly repo: DataRepository,
    private readonly mlClient: MLServiceClient,
    private readonly env: AppEnv
  ) {}

  async getSummary(userId: string): Promise<DashboardSummary> {
    const [stats, mlHealth, latestDbModel] = await Promise.all([
      this.repo.getDashboardStats(userId),
      this.mlClient.healthCheck(),
      this.repo.findLatestModelVersion(),
    ]);

    const activeModel = mlHealth.model
      ? {
          version: mlHealth.model.modelVersion,
          architecture: mlHealth.model.architecture,
          trainedOnDeepfakes: mlHealth.model.trainedOnDeepfakes,
          isCalibrated: mlHealth.model.isCalibrated,
          defaultThreshold: mlHealth.model.defaultThreshold,
          checkpointStatus: mlHealth.model.checkpointStatus,
        }
      : latestDbModel
        ? {
            version: latestDbModel.version,
            architecture: latestDbModel.architecture,
            trainedOnDeepfakes: latestDbModel.trainedOnDeepfakes,
            isCalibrated: latestDbModel.isCalibrated,
            defaultThreshold: latestDbModel.defaultThreshold,
            checkpointStatus: `${latestDbModel.checkpointStatus} (ml-service offline)`,
          }
        : {
            version: 'unavailable',
            architecture: 'efficientnet_b0 (baseline)',
            trainedOnDeepfakes: false,
            isCalibrated: false,
            defaultThreshold: 0.5,
            checkpointStatus: 'ml_service_unreachable',
          };

    return {
      totalAnalyses: stats.totalAnalyses,
      completedAnalyses: stats.completedAnalyses,
      failedAnalyses: stats.failedAnalyses,
      imageAnalyses: stats.imageAnalyses,
      videoAnalyses: stats.videoAnalyses,
      realCount: stats.realCount,
      potentiallyFakeCount: stats.potentiallyFakeCount,
      averageProcessingTimeMs: stats.averageProcessingTimeMs,
      retentionDays: this.env.FILE_RETENTION_DAYS,
      activeModel,
      recentAnalyses: stats.recentAnalyses.map(toAnalysisRecord),
    };
  }
}
