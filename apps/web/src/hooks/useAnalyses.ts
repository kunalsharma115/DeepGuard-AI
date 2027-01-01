import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AnalysisRecord,
  ApiResponse,
  DashboardSummary,
  MediaType,
  PaginatedAnalyses,
  PredictionLabel,
  UpdateProfileInput,
  UserProfile,
} from '@deepguard/shared';
import { apiClient } from '../lib/apiClient';
import { useAuth } from './useAuth';

export function useDashboardSummary() {
  return useQuery({
    queryKey: ['dashboard-summary'],
    queryFn: async () => {
      const response = await apiClient.get<ApiResponse<DashboardSummary>>(
        '/dashboard/summary'
      );
      return response.data.data;
    },
  });
}

export function useAnalysisList(params: {
  page: number;
  limit: number;
  mediaType?: MediaType;
  predictionLabel?: PredictionLabel;
  search?: string;
}) {
  return useQuery({
    queryKey: ['analyses', params],
    queryFn: async () => {
      const response = await apiClient.get<ApiResponse<PaginatedAnalyses>>('/analysis', {
        params: {
          page: params.page,
          limit: params.limit,
          ...(params.mediaType ? { mediaType: params.mediaType } : {}),
          ...(params.predictionLabel ? { predictionLabel: params.predictionLabel } : {}),
          ...(params.search ? { search: params.search } : {}),
        },
      });
      return response.data.data;
    },
  });
}

export function useAnalysisDetail(analysisId: string | undefined) {
  return useQuery({
    queryKey: ['analysis', analysisId],
    enabled: Boolean(analysisId),
    queryFn: async () => {
      const response = await apiClient.get<ApiResponse<AnalysisRecord>>(
        `/analysis/${analysisId}`
      );
      return response.data.data;
    },
  });
}

export type UploadStage = 'idle' | 'uploading' | 'analyzing' | 'completed' | 'error';

export function useMediaUpload(kind: 'image' | 'video') {
  const queryClient = useQueryClient();
  const [uploadProgress, setUploadProgress] = useState(0);
  const [stage, setStage] = useState<UploadStage>('idle');

  const mutation = useMutation({
    mutationFn: async (file: File) => {
      setUploadProgress(0);
      setStage('uploading');

      const formData = new FormData();
      formData.append('file', file);

      const endpoint = kind === 'image' ? '/analysis/image' : '/analysis/video';
      const response = await apiClient.post<ApiResponse<AnalysisRecord>>(endpoint, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress: (event) => {
          if (event.total) {
            const pct = Math.min(100, Math.round((event.loaded / event.total) * 100));
            setUploadProgress(pct);
            if (pct >= 100) {
              setStage('analyzing');
            }
          }
        },
      });
      setStage('completed');
      return response.data.data;
    },
    onSuccess: (record) => {
      queryClient.setQueryData(['analysis', record.id], record);
      void queryClient.invalidateQueries({ queryKey: ['analyses'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
    },
    onError: () => {
      setStage('error');
    },
  });

  const resetProgress = () => {
    setUploadProgress(0);
    setStage('idle');
    mutation.reset();
  };

  return {
    ...mutation,
    uploadProgress,
    stage,
    resetProgress,
  };
}

export function useDeleteAnalysis() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (analysisId: string) => {
      await apiClient.delete(`/analysis/${analysisId}`);
      return analysisId;
    },
    onSuccess: (analysisId) => {
      queryClient.removeQueries({ queryKey: ['analysis', analysisId] });
      void queryClient.invalidateQueries({ queryKey: ['analyses'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
    },
  });
}

export function useUpdateProfile() {
  const { setUser } = useAuth();
  return useMutation({
    mutationFn: async (input: UpdateProfileInput) => {
      const response = await apiClient.patch<ApiResponse<UserProfile>>('/auth/me', input);
      return response.data.data;
    },
    onSuccess: (updated) => {
      setUser(updated);
    },
  });
}
