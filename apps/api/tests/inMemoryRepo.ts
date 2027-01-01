import crypto from 'node:crypto';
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
} from '../src/repositories/types';

export class InMemoryDataRepository implements DataRepository {
  public users: UserEntity[] = [];
  public refreshTokens: RefreshTokenEntity[] = [];
  public modelVersions: ModelVersionEntity[] = [];
  public analyses: AnalysisEntity[] = [];

  async findUserByEmail(email: string): Promise<UserEntity | null> {
    return this.users.find((u) => u.email === email) ?? null;
  }

  async findUserById(id: string): Promise<UserEntity | null> {
    return this.users.find((u) => u.id === id) ?? null;
  }

  async createUser(input: {
    name: string;
    email: string;
    passwordHash: string;
    role?: UserRole;
  }): Promise<UserEntity> {
    const now = new Date();
    const user: UserEntity = {
      id: crypto.randomUUID(),
      name: input.name,
      email: input.email,
      passwordHash: input.passwordHash,
      role: input.role ?? 'USER',
      createdAt: now,
      updatedAt: now,
    };
    this.users.push(user);
    return user;
  }

  async updateUserName(id: string, name: string): Promise<UserEntity> {
    const user = this.users.find((u) => u.id === id);
    if (!user) throw new Error('User not found');
    user.name = name;
    user.updatedAt = new Date();
    return user;
  }

  async createRefreshToken(input: {
    userId: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<RefreshTokenEntity> {
    const token: RefreshTokenEntity = {
      id: crypto.randomUUID(),
      userId: input.userId,
      tokenHash: input.tokenHash,
      expiresAt: input.expiresAt,
      revokedAt: null,
      createdAt: new Date(),
    };
    this.refreshTokens.push(token);
    return token;
  }

  async findRefreshTokenByHash(tokenHash: string): Promise<RefreshTokenEntity | null> {
    return this.refreshTokens.find((t) => t.tokenHash === tokenHash) ?? null;
  }

  async revokeRefreshToken(tokenHash: string): Promise<void> {
    const token = this.refreshTokens.find((t) => t.tokenHash === tokenHash);
    if (token && !token.revokedAt) {
      token.revokedAt = new Date();
    }
  }

  async revokeAllUserRefreshTokens(userId: string): Promise<void> {
    const now = new Date();
    for (const token of this.refreshTokens) {
      if (token.userId === userId && !token.revokedAt) {
        token.revokedAt = now;
      }
    }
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
    const existing = this.modelVersions.find((m) => m.version === input.version);
    if (existing) {
      Object.assign(existing, input);
      return existing;
    }
    const created: ModelVersionEntity = {
      id: crypto.randomUUID(),
      version: input.version,
      architecture: input.architecture,
      trainedOnDeepfakes: input.trainedOnDeepfakes,
      isCalibrated: input.isCalibrated,
      defaultThreshold: input.defaultThreshold,
      checkpointStatus: input.checkpointStatus,
      description: input.description ?? null,
      metricsSummary: input.metricsSummary ?? null,
      createdAt: new Date(),
    };
    this.modelVersions.push(created);
    return created;
  }

  async findLatestModelVersion(): Promise<ModelVersionEntity | null> {
    if (this.modelVersions.length === 0) return null;
    return [...this.modelVersions].sort(
      (a, b) => b.createdAt.getTime() - a.createdAt.getTime()
    )[0];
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
    const now = new Date();
    const record: AnalysisEntity = {
      id: crypto.randomUUID(),
      userId: input.userId,
      modelVersionId: input.modelVersionId ?? null,
      mediaType: input.mediaType,
      originalFilename: input.originalFilename,
      storedFileKey: input.storedFileKey,
      mimeType: input.mimeType,
      fileSizeBytes: input.fileSizeBytes,
      predictionLabel: null,
      modelScore: null,
      decisionThreshold: null,
      processingStatus: input.processingStatus,
      processingTimeMs: null,
      framesProcessed: null,
      modelVersion: input.modelVersion,
      summary: null,
      errorMessage: null,
      expiresAt: input.expiresAt,
      createdAt: now,
      updatedAt: now,
    };
    this.analyses.push(record);
    return record;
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
    const row = this.analyses.find((a) => a.id === id);
    if (!row) throw new Error('Analysis not found');
    row.modelVersionId = input.modelVersionId ?? null;
    row.predictionLabel = input.predictionLabel;
    row.modelScore = input.modelScore;
    row.decisionThreshold = input.decisionThreshold;
    row.processingStatus = 'COMPLETED';
    row.processingTimeMs = input.processingTimeMs;
    row.framesProcessed = input.framesProcessed ?? null;
    row.modelVersion = input.modelVersion;
    row.summary = input.summary;
    row.errorMessage = null;
    row.updatedAt = new Date();
    return row;
  }

  async updateAnalysisFailed(id: string, errorMessage: string): Promise<AnalysisEntity> {
    const row = this.analyses.find((a) => a.id === id);
    if (!row) throw new Error('Analysis not found');
    row.processingStatus = 'FAILED';
    row.errorMessage = errorMessage;
    row.updatedAt = new Date();
    return row;
  }

  async findAnalysisById(id: string): Promise<AnalysisEntity | null> {
    return this.analyses.find((a) => a.id === id) ?? null;
  }

  async listAnalysesByUser(params: {
    userId: string;
    page: number;
    limit: number;
    mediaType?: MediaType;
    predictionLabel?: PredictionLabel;
    search?: string;
  }): Promise<{ items: AnalysisEntity[]; total: number }> {
    const filtered = this.analyses
      .filter((a) => a.userId === params.userId)
      .filter((a) => (!params.mediaType ? true : a.mediaType === params.mediaType))
      .filter((a) =>
        !params.predictionLabel ? true : a.predictionLabel === params.predictionLabel
      )
      .filter((a) =>
        !params.search
          ? true
          : a.originalFilename.toLowerCase().includes(params.search.toLowerCase())
      )
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

    const start = (params.page - 1) * params.limit;
    return {
      items: filtered.slice(start, start + params.limit),
      total: filtered.length,
    };
  }

  async deleteAnalysis(id: string): Promise<void> {
    this.analyses = this.analyses.filter((a) => a.id !== id);
  }

  async getDashboardStats(userId: string) {
    const userRows = this.analyses.filter((a) => a.userId === userId);
    const times = userRows
      .filter((a) => a.processingStatus === 'COMPLETED' && a.processingTimeMs !== null)
      .map((a) => a.processingTimeMs as number);

    return {
      totalAnalyses: userRows.length,
      completedAnalyses: userRows.filter((a) => a.processingStatus === 'COMPLETED').length,
      failedAnalyses: userRows.filter((a) => a.processingStatus === 'FAILED').length,
      imageAnalyses: userRows.filter((a) => a.mediaType === 'IMAGE').length,
      videoAnalyses: userRows.filter((a) => a.mediaType === 'VIDEO').length,
      realCount: userRows.filter((a) => a.predictionLabel === 'REAL').length,
      potentiallyFakeCount: userRows.filter(
        (a) => a.predictionLabel === 'POTENTIALLY_FAKE'
      ).length,
      averageProcessingTimeMs:
        times.length > 0 ? Math.round(times.reduce((s, v) => s + v, 0) / times.length) : null,
      recentAnalyses: [...userRows]
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .slice(0, 5),
    };
  }

  async findExpiredAnalyses(now: Date): Promise<AnalysisEntity[]> {
    return this.analyses.filter((a) => a.expiresAt !== null && a.expiresAt < now);
  }
}
