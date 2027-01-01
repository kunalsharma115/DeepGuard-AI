import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileVideo,
  ImagePlus,
} from 'lucide-react';
import { DashboardCharts } from '../components/DashboardCharts';
import { DisclaimerBanner } from '../components/DisclaimerBanner';
import { DashboardSkeleton, EmptyState, ErrorState } from '../components/FeedbackStates';
import { PredictionBadge } from '../components/PredictionBadge';
import { useDashboardSummary } from '../hooks/useAnalyses';
import { useAuth } from '../hooks/useAuth';
import { extractApiErrorMessage } from '../lib/apiClient';

export function DashboardPage() {
  const { user } = useAuth();
  const { data, isLoading, isError, error, refetch } = useDashboardSummary();

  if (isLoading) {
    return <DashboardSkeleton />;
  }

  if (isError || !data) {
    return <ErrorState message={extractApiErrorMessage(error)} onRetry={() => void refetch()} />;
  }

  return (
    <div className="space-y-7 animate-fade-in">
      {/* Header Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
            Screening Workspace
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            Welcome back, {user?.name?.split(' ')[0] || 'Reviewer'}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Monitor media screening volume, classification balance, and active ML model state
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <Link
            to="/analyze/image"
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
          >
            <ImagePlus className="h-4 w-4" />
            Analyze Image
          </Link>
          <Link
            to="/analyze/video"
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            <FileVideo className="h-4 w-4" />
            Analyze Video
          </Link>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-500">Total Analyses</span>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
              <Activity className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-3 tabular-nums font-mono text-3xl font-bold text-slate-900">
            {data.totalAnalyses}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {data.completedAnalyses} completed · {data.failedAnalyses} failed
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-500">Potentially Fake</span>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-rose-50 text-rose-600">
              <AlertTriangle className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-3 tabular-nums font-mono text-3xl font-bold text-rose-600">
            {data.potentiallyFakeCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Score ≥ {data.activeModel.defaultThreshold.toFixed(2)} threshold
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-500">Classified Real</span>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
              <CheckCircle2 className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-3 tabular-nums font-mono text-3xl font-bold text-emerald-600">
            {data.realCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Score &lt; {data.activeModel.defaultThreshold.toFixed(2)} threshold
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-500">Avg Processing Time</span>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
              <Clock className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-3 tabular-nums font-mono text-3xl font-bold text-slate-900">
            {data.averageProcessingTimeMs !== null ? `${data.averageProcessingTimeMs}ms` : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500">End-to-end ML inference latency</p>
        </div>
      </div>

      {/* Charts & Model Telemetry */}
      <DashboardCharts data={data} />

      <DisclaimerBanner
        trainedOnDeepfakes={data.activeModel.trainedOnDeepfakes}
        isCalibrated={data.activeModel.isCalibrated}
      />

      {/* Recent Analyses */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Recent Analyses</h2>
            <p className="text-xs text-slate-500">Last 5 submitted image and video scans</p>
          </div>
          <Link
            to="/history"
            className="inline-flex items-center gap-1 text-sm font-medium text-indigo-600 hover:text-indigo-700"
          >
            View all history
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        {data.recentAnalyses.length === 0 ? (
          <EmptyState
            title="No analyses yet"
            description="Upload your first image or video to test the deepfake detection pipeline."
            action={
              <Link
                to="/analyze/image"
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
              >
                <ImagePlus className="h-4 w-4" />
                Upload Image
              </Link>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-3 pr-4">File</th>
                  <th className="py-3 pr-4">Type</th>
                  <th className="py-3 pr-4">Prediction</th>
                  <th className="py-3 pr-4">Score vs T</th>
                  <th className="py-3 pr-4">Date</th>
                  <th className="py-3 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.recentAnalyses.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="py-3.5 pr-4 font-medium text-slate-900">
                      <Link
                        to={`/analysis/${item.id}`}
                        className="hover:text-indigo-600 hover:underline"
                      >
                        {item.originalFilename}
                      </Link>
                    </td>
                    <td className="py-3.5 pr-4">
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-700">
                        {item.mediaType}
                      </span>
                    </td>
                    <td className="py-3.5 pr-4">
                      <PredictionBadge
                        label={item.predictionLabel}
                        status={item.processingStatus}
                      />
                    </td>
                    <td className="py-3.5 pr-4">
                      {item.modelScore !== null && item.decisionThreshold !== null ? (
                        <div className="flex items-center gap-2.5">
                          <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-200">
                            <div
                              className={`h-full rounded-full ${
                                item.modelScore >= item.decisionThreshold
                                  ? 'bg-rose-500'
                                  : 'bg-emerald-500'
                              }`}
                              style={{ width: `${Math.round(item.modelScore * 100)}%` }}
                            />
                          </div>
                          <span className="tabular-nums font-mono text-xs text-slate-700">
                            {item.modelScore.toFixed(3)} / {item.decisionThreshold.toFixed(2)}
                          </span>
                        </div>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-3.5 pr-4 text-xs text-slate-500">
                      {new Date(item.createdAt).toLocaleString()}
                    </td>
                    <td className="py-3.5 text-right">
                      <Link
                        to={`/analysis/${item.id}`}
                        className="font-semibold text-indigo-600 hover:text-indigo-700"
                      >
                        Inspect
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
