import axios, { AxiosError, AxiosInstance } from 'axios';
import type { AnalysisSummaryDetails, PredictionLabel } from '@deepguard/shared';
import { logger } from '../lib/logger';
import { ServiceUnavailableError, UnprocessableEntityError } from '../utils/errors';

export interface MLModelMetadata {
  modelVersion: string;
  architecture: string;
  trainedOnDeepfakes: boolean;
  isCalibrated: boolean;
  defaultThreshold: number;
  checkpointStatus: string;
  description?: string;
  metricsSummary?: Record<string, unknown> | null;
}

export interface MLImagePredictionResult {
  predictionLabel: PredictionLabel;
  modelScore: number;
  decisionThreshold: number;
  processingTimeMs: number;
  modelVersion: string;
  summary: AnalysisSummaryDetails;
}

export interface MLVideoPredictionResult extends MLImagePredictionResult {
  framesProcessed: number;
}

export interface MLServiceClient {
  healthCheck(): Promise<{ reachable: boolean; model?: MLModelMetadata }>;
  predictImage(
    buffer: Buffer,
    filename: string,
    mimeType: string
  ): Promise<MLImagePredictionResult>;
  predictVideo(
    buffer: Buffer,
    filename: string,
    mimeType: string
  ): Promise<MLVideoPredictionResult>;
}

interface FastAPIPredictResponse {
  prediction_label: PredictionLabel;
  model_score: number;
  decision_threshold: number;
  processing_time_ms: number;
  frames_processed?: number;
  model_version: string;
  architecture: string;
  trained_on_deepfakes: boolean;
  is_calibrated: boolean;
  checkpoint_status: string;
  summary_text: string;
  face_detected: boolean;
  num_faces_detected?: number;
  frames_with_faces?: number;
  aggregation_method?: string;
  max_frame_score?: number;
  min_frame_score?: number;
  limitations: string;
  warnings: string[];
  frame_predictions?: Array<{
    frame_index: number;
    timestamp_sec: number;
    face_detected: boolean;
    fake_score: number;
  }>;
}

export class HttpMLServiceClient implements MLServiceClient {
  private readonly http: AxiosInstance;

  constructor(baseUrl: string, timeoutMs: number) {
    this.http = axios.create({
      baseURL: baseUrl,
      timeout: timeoutMs,
    });
  }

  async healthCheck(): Promise<{ reachable: boolean; model?: MLModelMetadata }> {
    try {
      const response = await this.http.get('/health', { timeout: 5000 });
      const data = response.data as Record<string, unknown>;
      return {
        reachable: true,
        model: {
          modelVersion: String(data.model_version ?? 'unknown'),
          architecture: String(data.architecture ?? 'unknown'),
          trainedOnDeepfakes: Boolean(data.trained_on_deepfakes ?? false),
          isCalibrated: Boolean(data.is_calibrated ?? false),
          defaultThreshold: Number(data.default_threshold ?? 0.5),
          checkpointStatus: String(data.checkpoint_status ?? 'unknown'),
        },
      };
    } catch {
      return { reachable: false };
    }
  }

  async predictImage(
    buffer: Buffer,
    filename: string,
    mimeType: string
  ): Promise<MLImagePredictionResult> {
    return this.sendMultipartPrediction('/predict/image', buffer, filename, mimeType) as Promise<MLImagePredictionResult>;
  }

  async predictVideo(
    buffer: Buffer,
    filename: string,
    mimeType: string
  ): Promise<MLVideoPredictionResult> {
    return this.sendMultipartPrediction('/predict/video', buffer, filename, mimeType) as Promise<MLVideoPredictionResult>;
  }

  private async sendMultipartPrediction(
    endpoint: string,
    buffer: Buffer,
    filename: string,
    mimeType: string
  ): Promise<MLImagePredictionResult | MLVideoPredictionResult> {
    const formData = new FormData();
    const blob = new Blob([new Uint8Array(buffer)], { type: mimeType });
    formData.append('file', blob, filename);

    try {
      const response = await this.http.post<FastAPIPredictResponse>(endpoint, formData, {
        headers: {
          Accept: 'application/json',
        },
        maxBodyLength: Infinity,
        maxContentLength: Infinity,
      });

      const payload = response.data;
      const summary: AnalysisSummaryDetails = {
        summaryText: payload.summary_text,
        faceDetected: payload.face_detected,
        numFacesDetected: payload.num_faces_detected,
        framesWithFaces: payload.frames_with_faces,
        aggregationMethod: payload.aggregation_method,
        maxFrameScore: payload.max_frame_score,
        minFrameScore: payload.min_frame_score,
        isCalibrated: payload.is_calibrated,
        trainedOnDeepfakes: payload.trained_on_deepfakes,
        checkpointStatus: payload.checkpoint_status,
        architecture: payload.architecture,
        limitations: payload.limitations,
        warnings: payload.warnings ?? [],
        framePredictions: payload.frame_predictions?.map((fp) => ({
          frameIndex: fp.frame_index,
          timestampSec: fp.timestamp_sec,
          faceDetected: fp.face_detected,
          fakeScore: fp.fake_score,
        })),
      };

      const base: MLImagePredictionResult = {
        predictionLabel: payload.prediction_label,
        modelScore: payload.model_score,
        decisionThreshold: payload.decision_threshold,
        processingTimeMs: payload.processing_time_ms,
        modelVersion: payload.model_version,
        summary,
      };

      if (typeof payload.frames_processed === 'number') {
        return {
          ...base,
          framesProcessed: payload.frames_processed,
        };
      }

      return base;
    } catch (error) {
      if (axios.isAxiosError(error)) {
        const axiosError = error as AxiosError<{ detail?: string }>;
        if (axiosError.response) {
          const status = axiosError.response.status;
          const detail = axiosError.response.data?.detail || 'Media inference failed in ML service.';
          if (status >= 400 && status < 500) {
            throw new UnprocessableEntityError(detail);
          }
          logger.error('ML inference service returned upstream error', { status });
          throw new ServiceUnavailableError(`ML inference failed (${status}): ${detail}`);
        }
        logger.error('ML inference service connection failed', { code: axiosError.code });
        throw new ServiceUnavailableError('ML inference service is unreachable.');
      }
      throw error;
    }
  }
}
