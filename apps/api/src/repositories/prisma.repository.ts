import { Prisma, PrismaClient } from '@prisma/client';
import type {
  AnalysisSummaryDetails,
  MediaType,
  PredictionLabel,
  ProcessingStatus,
  UserRole,
} from '@deepguard/shared';
import type {
  AnalysisEntity,
  DataRepository,
  ModelVersionEntity,
  RefreshTokenEntity,
  UserEntity,
} from './types';

function mapAnalysis(row: {
  id: string;
  userId: string;
  modelVersionId: string | null;
  mediaType: MediaType;
  originalFilename: string;
  storedFileKey: string;
  mimeType: string;
  fileSizeBytes: number;
  predictionLabel: PredictionLabel | null;
  modelScore: number | null;
  decisionThreshold: number | null;
  processingStatus: ProcessingStatus;
  processingTimeMs: number | null;
  framesProcessed: number | null;
  modelVersion: string;
  summary: Prisma.JsonValue | null;
  errorMessage: string | null;
  expiresAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}): AnalysisEntity {
  return {
    ...row,
    summary: (row.summary as AnalysisSummaryDetails | null) ?? null,
  };
}

export class PrismaDataRepository implements DataRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async findUserByEmail(email: string): Promise<UserEntity | null> {
    return this.prisma.user.findUnique({ where: { email } });
  }

  async findUserById(id: string): Promise<UserEntity | null> {
    return this.prisma.user.findUnique({ where: { id } });
  }

  async createUser(input: {
    name: string;
    email: string;
    passwordHash: string;
    role?: UserRole;
  }): Promise<UserEntity> {
    return this.prisma.user.create({
      data: {
        name: input.name,
        email: input.email,
        passwordHash: input.passwordHash,
        role: input.role ?? 'USER',
      },
    });
  }

  async updateUserName(id: string, name: string): Promise<UserEntity> {
    return this.prisma.user.update({
      where: { id },
      data: { name },
    });
  }

  async createRefreshToken(input: {
    userId: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<RefreshTokenEntity> {
    return this.prisma.refreshToken.create({
      data: {
        userId: input.userId,
        tokenHash: input.tokenHash,
        expiresAt: input.expiresAt,
      },
    });
  }

  async findRefreshTokenByHash(tokenHash: string): Promise<RefreshTokenEntity | null> {
    return this.prisma.refreshToken.findUnique({ where: { tokenHash } });
  }

  async revokeRefreshToken(tokenHash: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async revokeAllUserRefreshTokens(userId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async upsertModelVersion(input: {
    version: string;
    architecture: string;
    trainedOnDeepfakes: boolean;
    isCalibrated: boolean;
    defaultThreshold: number;
    checkpointStatus: string;
    description?: string | null;
    metricsSummary?: Record<string, unknown> | null;
  }): Promise<ModelVersionEntity> {
    const row = await this.prisma.modelVersion.upsert({
      where: { version: input.version },
      create: {
        version: input.version,
        architecture: input.architecture,
        trainedOnDeepfakes: input.trainedOnDeepfakes,
        isCalibrated: input.isCalibrated,
        defaultThreshold: input.defaultThreshold,
        checkpointStatus: input.checkpointStatus,
        description: input.description ?? null,
        metricsSummary: (input.metricsSummary ?? Prisma.JsonNull) as Prisma.InputJsonValue,
      },
      update: {
        architecture: input.architecture,
        trainedOnDeepfakes: input.trainedOnDeepfakes,
        isCalibrated: input.isCalibrated,
        defaultThreshold: input.defaultThreshold,
        checkpointStatus: input.checkpointStatus,
        description: input.description ?? null,
        metricsSummary: (input.metricsSummary ?? Prisma.JsonNull) as Prisma.InputJsonValue,
      },
    });

    return {
      ...row,
      metricsSummary: (row.metricsSummary as Record<string, unknown> | null) ?? null,
    };
  }

  async findLatestModelVersion(): Promise<ModelVersionEntity | null> {
    const row = await this.prisma.modelVersion.findFirst({
      orderBy: { createdAt: 'desc' },
    });
    if (!row) return null;
    return {
      ...row,
      metricsSummary: (row.metricsSummary as Record<string, unknown> | null) ?? null,
    };
  }

  async createAnalysis(input: {
    userId: string;
    modelVersionId?: string | null;
    mediaType: MediaType;
    originalFilename: string;
    storedFileKey: string;
    mimeType: string;
    fileSizeBytes: number;
    processingStatus: ProcessingStatus;
    modelVersion: string;
    expiresAt: Date | null;
  }): Promise<AnalysisEntity> {
    const row = await this.prisma.analysis.create({
      data: {
        userId: input.userId,
        modelVersionId: input.modelVersionId ?? null,
        mediaType: input.mediaType,
        originalFilename: input.originalFilename,
        storedFileKey: input.storedFileKey,
        mimeType: input.mimeType,
        fileSizeBytes: input.fileSizeBytes,
        processingStatus: input.processingStatus,
        modelVersion: input.modelVersion,
        expiresAt: input.expiresAt,
      },
    });
    return mapAnalysis(row);
  }

  async updateAnalysisCompleted(
    id: string,
    input: {
      modelVersionId?: string | null;
      predictionLabel: PredictionLabel;
      modelScore: number;
      decisionThreshold: number;
      processingTimeMs: number;
      framesProcessed?: number | null;
      modelVersion: string;
      summary: AnalysisSummaryDetails;
    }
  ): Promise<AnalysisEntity> {
    const row = await this.prisma.analysis.update({
      where: { id },
      data: {
        modelVersionId: input.modelVersionId ?? null,
        predictionLabel: input.predictionLabel,
        modelScore: input.modelScore,
        decisionThreshold: input.decisionThreshold,
        processingStatus: 'COMPLETED',
        processingTimeMs: input.processingTimeMs,
        framesProcessed: input.framesProcessed ?? null,
        modelVersion: input.modelVersion,
        summary: input.summary as unknown as Prisma.InputJsonValue,
        errorMessage: null,
      },
    });
    return mapAnalysis(row);
  }

  async updateAnalysisFailed(id: string, errorMessage: string): Promise<AnalysisEntity> {
    const row = await this.prisma.analysis.update({
      where: { id },
      data: {
        processingStatus: 'FAILED',
        errorMessage,
      },
    });
    return mapAnalysis(row);
  }

  async findAnalysisById(id: string): Promise<AnalysisEntity | null> {
    const row = await this.prisma.analysis.findUnique({ where: { id } });
    return row ? mapAnalysis(row) : null;
  }

  async listAnalysesByUser(params: {
    userId: string;
    page: number;
    limit: number;
    mediaType?: MediaType;
    predictionLabel?: PredictionLabel;
    search?: string;
  }): Promise<{ items: AnalysisEntity[]; total: number }> {
    const where: Prisma.AnalysisWhereInput = {
      userId: params.userId,
      ...(params.mediaType ? { mediaType: params.mediaType } : {}),
      ...(params.predictionLabel ? { predictionLabel: params.predictionLabel } : {}),
      ...(params.search
        ? {
            originalFilename: {
              contains: params.search,
              mode: 'insensitive',
            },
          }
        : {}),
    };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.analysis.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (params.page - 1) * params.limit,
        take: params.limit,
      }),
      this.prisma.analysis.count({ where }),
    ]);

    return {
      items: rows.map(mapAnalysis),
      total,
    };
  }

  async deleteAnalysis(id: string): Promise<void> {
    await this.prisma.analysis.delete({ where: { id } });
  }

  async getDashboardStats(userId: string): Promise<{
    totalAnalyses: number;
    completedAnalyses: number;
    failedAnalyses: number;
    imageAnalyses: number;
    videoAnalyses: number;
    realCount: number;
    potentiallyFakeCount: number;
    averageProcessingTimeMs: number | null;
    recentAnalyses: AnalysisEntity[];
  }> {
    const [
      totalAnalyses,
      completedAnalyses,
      failedAnalyses,
      imageAnalyses,
      videoAnalyses,
      realCount,
      potentiallyFakeCount,
      avgAgg,
      recentRows,
    ] = await this.prisma.$transaction([
      this.prisma.analysis.count({ where: { userId } }),
      this.prisma.analysis.count({ where: { userId, processingStatus: 'COMPLETED' } }),
      this.prisma.analysis.count({ where: { userId, processingStatus: 'FAILED' } }),
      this.prisma.analysis.count({ where: { userId, mediaType: 'IMAGE' } }),
      this.prisma.analysis.count({ where: { userId, mediaType: 'VIDEO' } }),
      this.prisma.analysis.count({ where: { userId, predictionLabel: 'REAL' } }),
      this.prisma.analysis.count({ where: { userId, predictionLabel: 'POTENTIALLY_FAKE' } }),
      this.prisma.analysis.aggregate({
        where: { userId, processingStatus: 'COMPLETED', processingTimeMs: { not: null } },
        _avg: { processingTimeMs: true },
      }),
      this.prisma.analysis.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 5,
      }),
    ]);

    return {
      totalAnalyses,
      completedAnalyses,
      failedAnalyses,
      imageAnalyses,
      videoAnalyses,
      realCount,
      potentiallyFakeCount,
      averageProcessingTimeMs: avgAgg._avg.processingTimeMs
        ? Math.round(avgAgg._avg.processingTimeMs)
        : null,
      recentAnalyses: recentRows.map(mapAnalysis),
    };
  }

  async findExpiredAnalyses(now: Date): Promise<AnalysisEntity[]> {
    const rows = await this.prisma.analysis.findMany({
      where: {
        expiresAt: {
          lt: now,
        },
      },
      take: 200,
    });
    return rows.map(mapAnalysis);
  }
}
