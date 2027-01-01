import type {
  AnalysisSummaryDetails,
  MediaType,
  PredictionLabel,
  ProcessingStatus,
  UserRole,
} from '@deepguard/shared';

export interface UserEntity {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  createdAt: Date;
  updatedAt: Date;
}

export interface RefreshTokenEntity {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  revokedAt: Date | null;
  createdAt: Date;
}

export interface ModelVersionEntity {
  id: string;
  version: string;
  architecture: string;
  trainedOnDeepfakes: boolean;
  isCalibrated: boolean;
  defaultThreshold: number;
  checkpointStatus: string;
  description: string | null;
  metricsSummary: Record<string, unknown> | null;
  createdAt: Date;
}

export interface AnalysisEntity {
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
  summary: AnalysisSummaryDetails | null;
  errorMessage: string | null;
  expiresAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface DataRepository {
  findUserByEmail(email: string): Promise<UserEntity | null>;
  findUserById(id: string): Promise<UserEntity | null>;
  createUser(input: {
    name: string;
    email: string;
    passwordHash: string;
    role?: UserRole;
  }): Promise<UserEntity>;
  updateUserName(id: string, name: string): Promise<UserEntity>;

  createRefreshToken(input: {
    userId: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<RefreshTokenEntity>;
  findRefreshTokenByHash(tokenHash: string): Promise<RefreshTokenEntity | null>;
  revokeRefreshToken(tokenHash: string): Promise<void>;
  revokeAllUserRefreshTokens(userId: string): Promise<void>;

  upsertModelVersion(input: {
    version: string;
    architecture: string;
    trainedOnDeepfakes: boolean;
    isCalibrated: boolean;
    defaultThreshold: number;
    checkpointStatus: string;
    description?: string | null;
    metricsSummary?: Record<string, unknown> | null;
  }): Promise<ModelVersionEntity>;
  findLatestModelVersion(): Promise<ModelVersionEntity | null>;

  createAnalysis(input: {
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
  }): Promise<AnalysisEntity>;
  updateAnalysisCompleted(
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
  ): Promise<AnalysisEntity>;
  updateAnalysisFailed(id: string, errorMessage: string): Promise<AnalysisEntity>;
  findAnalysisById(id: string): Promise<AnalysisEntity | null>;
  listAnalysesByUser(params: {
    userId: string;
    page: number;
    limit: number;
    mediaType?: MediaType;
    predictionLabel?: PredictionLabel;
    search?: string;
  }): Promise<{ items: AnalysisEntity[]; total: number }>;
  deleteAnalysis(id: string): Promise<void>;
  getDashboardStats(userId: string): Promise<{
    totalAnalyses: number;
    completedAnalyses: number;
    failedAnalyses: number;
    imageAnalyses: number;
    videoAnalyses: number;
    realCount: number;
    potentiallyFakeCount: number;
    averageProcessingTimeMs: number | null;
    recentAnalyses: AnalysisEntity[];
  }>;
  findExpiredAnalyses(now: Date): Promise<AnalysisEntity[]>;
}
