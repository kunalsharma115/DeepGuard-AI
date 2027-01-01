import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Copy, Trash2 } from 'lucide-react';
import { DisclaimerBanner } from '../components/DisclaimerBanner';
import { DashboardSkeleton, ErrorState } from '../components/FeedbackStates';
import { FrameTimeline } from '../components/FrameTimeline';
import { PredictionBadge } from '../components/PredictionBadge';
import { ScoreThresholdBar } from '../components/ScoreThresholdBar';
import { useAnalysisDetail, useDeleteAnalysis } from '../hooks/useAnalyses';
import { useToast } from '../hooks/useToast';
import { extractApiErrorMessage } from '../lib/apiClient';

export function AnalysisDetailPage({ isFreshResult = false }: { isFreshResult?: boolean }) {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { data, isLoading, isError, error, refetch } = useAnalysisDetail(id);
  const deleteMutation = useDeleteAnalysis();
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (isLoading) {
    return <DashboardSkeleton />;
  }

  if (isError || !data) {
    return <ErrorState message={extractApiErrorMessage(error)} onRetry={() => void refetch()} />;
  }

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(data, null, 2));
      showToast({
        title: 'Report copied',
        message: 'Analysis JSON summary copied to clipboard.',
        variant: 'success',
      });
    } catch {
      showToast({ title: 'Clipboard unavailable', variant: 'error' });
    }
  };

  const handleDelete = async () => {
    try {
      await deleteMutation.mutateAsync(data.id);
      showToast({
        title: 'Analysis deleted',
        message: 'Record and associated uploaded media removed.',
        variant: 'info',
      });
      navigate('/history');
    } catch (err) {
      showToast({
        title: 'Delete failed',
        message: extractApiErrorMessage(err),
        variant: 'error',
      });
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Link
          to="/history"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to History
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopyJson()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <Copy className="h-4 w-4" />
            Copy JSON Report
          </button>

          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3.5 py-2 text-sm font-medium text-rose-700 hover:bg-rose-50"
            >
              <Trash2 className="h-4 w-4" />
              Delete Analysis
            </button>
          ) : (
            <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5">
              <span className="text-xs font-medium text-rose-900">Delete file &amp; record?</span>
              <button
                type="button"
                disabled={deleteMutation.isPending}
                onClick={() => void handleDelete()}
                className="rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-rose-700"
              >
                {deleteMutation.isPending ? 'Deleting...' : 'Confirm'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="rounded-lg px-2 py-1 text-xs font-medium text-slate-600 hover:bg-white"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      {isFreshResult ? (
        <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900">
          <CheckCircle2 className="h-5 w-5 text-emerald-600" />
          Analysis completed and saved to your history.
        </div>
      ) : null}

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-5">
          <div>
            <p className="font-mono text-xs uppercase tracking-wider text-slate-500">
              {data.mediaType} ANALYSIS · {data.mimeType}
            </p>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">
              {data.originalFilename}
            </h1>
            <p className="mt-1 text-xs text-slate-500">
              Analyzed on {new Date(data.createdAt).toLocaleString()} · ID{' '}
              <span className="font-mono">{data.id}</span>
            </p>
          </div>
          <PredictionBadge label={data.predictionLabel} status={data.processingStatus} />
        </div>

        {data.processingStatus === 'FAILED' ? (
          <div className="mt-5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
            <p className="font-semibold">Inference Failed</p>
            <p className="mt-1">{data.errorMessage || 'Unable to score media.'}</p>
          </div>
        ) : null}

        {data.modelScore !== null && data.decisionThreshold !== null ? (
          <div className="mt-5">
            <ScoreThresholdBar
              score={data.modelScore}
              threshold={data.decisionThreshold}
              isCalibrated={Boolean(data.summary?.isCalibrated)}
            />
          </div>
        ) : null}

        {data.summary?.summaryText ? (
          <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Analysis Summary
            </p>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-700">
              {data.summary.summaryText}
            </p>
          </div>
        ) : null}

        <dl className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-100 bg-slate-50 p-3.5">
            <dt className="text-xs text-slate-500">Processing Time</dt>
            <dd className="mt-1 tabular-nums font-mono text-sm font-semibold text-slate-900">
              {data.processingTimeMs !== null ? `${data.processingTimeMs} ms` : '—'}
            </dd>
          </div>
          <div className="rounded-xl border border-slate-100 bg-slate-50 p-3.5">
            <dt className="text-xs text-slate-500">Model Version</dt>
            <dd className="mt-1 truncate font-mono text-xs font-semibold text-slate-900">
              {data.modelVersion}
            </dd>
          </div>
          <div className="rounded-xl border border-slate-100 bg-slate-50 p-3.5">
            <dt className="text-xs text-slate-500">Face Detection</dt>
            <dd className="mt-1 text-sm font-semibold text-slate-900">
              {data.summary?.faceDetected ? 'Face Detected' : 'Center-Crop Fallback'}
            </dd>
          </div>
          <div className="rounded-xl border border-slate-100 bg-slate-50 p-3.5">
            <dt className="text-xs text-slate-500">
              {data.mediaType === 'VIDEO' ? 'Frames Processed' : 'File Size'}
            </dt>
            <dd className="mt-1 tabular-nums font-mono text-sm font-semibold text-slate-900">
              {data.mediaType === 'VIDEO'
                ? `${data.framesProcessed ?? 0} frames`
                : `${(data.fileSizeBytes / 1024).toFixed(1)} KB`}
            </dd>
          </div>
        </dl>

        {data.mediaType === 'VIDEO' && data.summary?.aggregationMethod ? (
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-100 bg-slate-50 p-3.5">
              <p className="text-xs text-slate-500">Aggregation Method</p>
              <p className="mt-1 font-mono text-xs font-semibold text-slate-900">
                {data.summary.aggregationMethod}
              </p>
            </div>
            <div className="rounded-xl border border-slate-100 bg-slate-50 p-3.5">
              <p className="text-xs text-slate-500">Max / Min Frame Score</p>
              <p className="mt-1 tabular-nums font-mono text-sm font-semibold text-slate-900">
                {data.summary.maxFrameScore?.toFixed(3) ?? '—'} /{' '}
                {data.summary.minFrameScore?.toFixed(3) ?? '—'}
              </p>
            </div>
            <div className="rounded-xl border border-slate-100 bg-slate-50 p-3.5">
              <p className="text-xs text-slate-500">Frames With Faces</p>
              <p className="mt-1 tabular-nums font-mono text-sm font-semibold text-slate-900">
                {data.summary.framesWithFaces ?? 0} / {data.framesProcessed ?? 0}
              </p>
            </div>
          </div>
        ) : null}
      </div>

      {data.summary?.framePredictions && data.decisionThreshold !== null ? (
        <FrameTimeline
          frames={data.summary.framePredictions}
          threshold={data.decisionThreshold}
        />
      ) : null}

      <DisclaimerBanner
        trainedOnDeepfakes={data.summary?.trainedOnDeepfakes}
        isCalibrated={data.summary?.isCalibrated}
        limitations={data.summary?.limitations}
        warnings={data.summary?.warnings}
      />
    </div>
  );
}
