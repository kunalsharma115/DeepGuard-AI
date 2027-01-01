import { z } from 'zod';

export type MediaType = 'IMAGE' | 'VIDEO';
export type PredictionLabel = 'REAL' | 'POTENTIALLY_FAKE';
export type ProcessingStatus = 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED';
export type UserRole = 'USER' | 'ADMIN';

export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const ALLOWED_VIDEO_MIME_TYPES = [
  'video/mp4',
  'video/quicktime',
  'video/x-msvideo',
  'video/webm',
] as const;

export const MODEL_LIMITATIONS_NOTICE =
  'Model predictions are automated statistical estimates, not definitive proof of manipulation. Uncalibrated scores reflect raw model output relative to the selected decision threshold and can be affected by compression, lighting, re-encoding, or out-of-distribution media.';

export const registerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Name must be at least 2 characters')
    .max(80, 'Name must be at most 80 characters'),
  email: z.string().trim().email('Please provide a valid email address').toLowerCase(),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password must be at most 128 characters')
    .regex(/[A-Za-z]/, 'Password must contain at least one letter')
    .regex(/[0-9]/, 'Password must contain at least one number'),
});

export const loginSchema = z.object({
  email: z.string().trim().email('Please provide a valid email address').toLowerCase(),
  password: z.string().min(1, 'Password is required'),
});

export const refreshTokenSchema = z.object({
  refreshToken: z.string().min(10, 'Refresh token is required'),
});

export const updateProfileSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Name must be at least 2 characters')
    .max(80, 'Name must be at most 80 characters'),
});

export const analysisListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
  mediaType: z.enum(['IMAGE', 'VIDEO']).optional(),
  predictionLabel: z.enum(['REAL', 'POTENTIALLY_FAKE']).optional(),
  search: z.string().trim().max(100).optional(),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type AnalysisListQuery = z.infer<typeof analysisListQuerySchema>;

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  createdAt: string;
  updatedAt: string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: string;
}

export interface AuthResponse {
  user: UserProfile;
  tokens: AuthTokens;
}

export interface FramePredictionSummary {
  frameIndex: number;
  timestampSec: number;
  faceDetected: boolean;
  fakeScore: number;
}

export interface AnalysisSummaryDetails {
  summaryText: string;
  faceDetected: boolean;
  numFacesDetected?: number;
  framesWithFaces?: number;
  aggregationMethod?: string;
  maxFrameScore?: number;
  minFrameScore?: number;
  isCalibrated: boolean;
  trainedOnDeepfakes: boolean;
  checkpointStatus: string;
  architecture: string;
  limitations: string;
  warnings: string[];
  framePredictions?: FramePredictionSummary[];
}

export interface AnalysisRecord {
  id: string;
  userId: string;
  mediaType: MediaType;
  originalFilename: string;
  mimeType: string;
  fileSizeBytes: number;
  predictionLabel: PredictionLabel | null;
  modelScore: number | null;
  decisionThreshold: number | null;
  processingStatus: ProcessingStatus;
  processingTimeMs: number | null;
  framesProcessed: number | null;
  modelVersion: string;
  errorMessage: string | null;
  summary: AnalysisSummaryDetails | null;
  createdAt: string;
  updatedAt: string;
}

export interface DashboardSummary {
  totalAnalyses: number;
  completedAnalyses: number;
  failedAnalyses: number;
  imageAnalyses: number;
  videoAnalyses: number;
  realCount: number;
  potentiallyFakeCount: number;
  averageProcessingTimeMs: number | null;
  retentionDays: number;
  activeModel: {
    version: string;
    architecture: string;
    trainedOnDeepfakes: boolean;
    isCalibrated: boolean;
    defaultThreshold: number;
    checkpointStatus: string;
  };
  recentAnalyses: AnalysisRecord[];
}

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
}

export interface PaginatedAnalyses {
  items: AnalysisRecord[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}
