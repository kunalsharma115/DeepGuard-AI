import type {
  AnalysisListQuery,
  AnalysisRecord,
  MediaType,
  PaginatedAnalyses,
  UserRole,
} from '@deepguard/shared';
import type { AppEnv } from '../config/env';
import { logger } from '../lib/logger';
import type { AnalysisEntity, DataRepository } from '../repositories/types';
import { ForbiddenError, NotFoundError } from '../utils/errors';
import {
  sanitizeFilename,
  validateUploadedImage,
  validateUploadedVideo,
} from '../utils/fileValidation';
import type {
  MLImagePredictionResult,
  MLServiceClient,
  MLVideoPredictionResult,
} from './mlClient.service';
import type { StorageService } from './storage.service';

export function toAnalysisRecord(entity: AnalysisEntity): AnalysisRecord {
  return {
    id: entity.id,
    userId: entity.userId,
    mediaType: entity.mediaType,
    originalFilename: entity.originalFilename,
    mimeType: entity.mimeType,
    fileSizeBytes: entity.fileSizeBytes,
    predictionLabel: entity.predictionLabel,
    modelScore: entity.modelScore,
    decisionThreshold: entity.decisionThreshold,
    processingStatus: entity.processingStatus,
    processingTimeMs: entity.processingTimeMs,
    framesProcessed: entity.framesProcessed,
    modelVersion: entity.modelVersion,
    errorMessage: entity.errorMessage,
    summary: entity.summary,
    createdAt: entity.createdAt.toISOString(),
    updatedAt: entity.updatedAt.toISOString(),
  };
}

export class AnalysisService {
  constructor(
    private readonly repo: DataRepository,
    private readonly storage: StorageService,
    private readonly mlClient: MLServiceClient,
    private readonly env: AppEnv
  ) {}

  async analyzeImage(
    userId: string,
    file: Express.Multer.File
  ): Promise<AnalysisRecord> {
    const validated = validateUploadedImage(file.buffer, file.mimetype);
    return this.processMediaUpload(userId, 'IMAGE', file, validated.detectedMimeType, validated.extension);
  }

  async analyzeVideo(
    userId: string,
    file: Express.Multer.File
  ): Promise<AnalysisRecord> {
    const validated = validateUploadedVideo(file.buffer, file.mimetype);
    return this.processMediaUpload(userId, 'VIDEO', file, validated.detectedMimeType, validated.extension);
  }

  private async processMediaUpload(
    userId: string,
    mediaType: MediaType,
    file: Express.Multer.File,
    detectedMimeType: string,
    extension: string
  ): Promise<AnalysisRecord> {
    const safeName = sanitizeFilename(file.originalname);
    const subDir = mediaType === 'IMAGE' ? 'images' : 'videos';
    const storedFileKey = await this.storage.saveBuffer(file.buffer, extension, subDir);

    const expiresAt = new Date(Date.now() + this.env.FILE_RETENTION_DAYS * 24 * 60 * 60 * 1000);

    const analysis = await this.repo.createAnalysis({
      userId,
      mediaType,
      originalFilename: safeName,
      storedFileKey,
      mimeType: detectedMimeType,
      fileSizeBytes: file.size,
      processingStatus: 'PROCESSING',
      modelVersion: 'pending-detection',
      expiresAt,
    });

    try {
      let result: MLImagePredictionResult | MLVideoPredictionResult;
      let framesProcessed: number | null = null;

      if (mediaType === 'IMAGE') {
        result = await this.mlClient.predictImage(file.buffer, safeName, detectedMimeType);
      } else {
        const videoResult = await this.mlClient.predictVideo(
          file.buffer,
          safeName,
          detectedMimeType
        );
        result = videoResult;
        framesProcessed = videoResult.framesProcessed;
      }

      const modelRecord = await this.repo.upsertModelVersion({
        version: result.modelVersion,
        architecture: result.summary.architecture,
        trainedOnDeepfakes: result.summary.trainedOnDeepfakes,
        isCalibrated: result.summary.isCalibrated,
        defaultThreshold: result.decisionThreshold,
        checkpointStatus: result.summary.checkpointStatus,
      });

      const updated = await this.repo.updateAnalysisCompleted(analysis.id, {
        modelVersionId: modelRecord.id,
        predictionLabel: result.predictionLabel,
        modelScore: result.modelScore,
        decisionThreshold: result.decisionThreshold,
        processingTimeMs: result.processingTimeMs,
        framesProcessed,
        modelVersion: result.modelVersion,
        summary: result.summary,
      });

      logger.info('Media analysis completed', {
        analysisId: updated.id,
        mediaType,
        predictionLabel: updated.predictionLabel,
        processingTimeMs: updated.processingTimeMs,
      });

      return toAnalysisRecord(updated);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unexpected inference failure';
      await this.repo.updateAnalysisFailed(analysis.id, message);
      logger.warn('Media analysis failed', {
        analysisId: analysis.id,
        mediaType,
      });
      throw error;
    }
  }

  async listAnalyses(userId: string, query: AnalysisListQuery): Promise<PaginatedAnalyses> {
    const { items, total } = await this.repo.listAnalysesByUser({
      userId,
      page: query.page,
      limit: query.limit,
      mediaType: query.mediaType,
      predictionLabel: query.predictionLabel,
      search: query.search,
    });

    return {
      items: items.map(toAnalysisRecord),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async getAnalysisById(
    analysisId: string,
    requesterId: string,
    requesterRole: UserRole
  ): Promise<AnalysisRecord> {
    const entity = await this.repo.findAnalysisById(analysisId);
    if (!entity) {
      throw new NotFoundError('Analysis record not found');
    }
    if (entity.userId !== requesterId && requesterRole !== 'ADMIN') {
      throw new ForbiddenError('You do not have permission to view this analysis');
    }
    return toAnalysisRecord(entity);
  }

  async deleteAnalysis(
    analysisId: string,
    requesterId: string,
    requesterRole: UserRole
  ): Promise<void> {
    const entity = await this.repo.findAnalysisById(analysisId);
    if (!entity) {
      throw new NotFoundError('Analysis record not found');
    }
    if (entity.userId !== requesterId && requesterRole !== 'ADMIN') {
      throw new ForbiddenError('You do not have permission to delete this analysis');
    }

    await this.storage.deleteFile(entity.storedFileKey);
    await this.repo.deleteAnalysis(entity.id);

    logger.info('Analysis and associated media file deleted', {
      analysisId: entity.id,
    });
  }

  async purgeExpiredAnalyses(): Promise<number> {
    const expired = await this.repo.findExpiredAnalyses(new Date());
    let deletedCount = 0;

    for (const item of expired) {
      await this.storage.deleteFile(item.storedFileKey);
      await this.repo.deleteAnalysis(item.id);
      deletedCount += 1;
    }

    if (deletedCount > 0) {
      logger.info('Purged expired analyses under retention policy', { deletedCount });
    }
    return deletedCount;
  }
}
