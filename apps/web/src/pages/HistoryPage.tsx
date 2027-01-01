import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { MediaType, PredictionLabel } from '@deepguard/shared';
import { FileVideo, ImagePlus, Search, Trash2 } from 'lucide-react';
import { DashboardSkeleton, EmptyState, ErrorState } from '../components/FeedbackStates';
import { PredictionBadge } from '../components/PredictionBadge';
import { useAnalysisList, useDeleteAnalysis } from '../hooks/useAnalyses';
import { useToast } from '../hooks/useToast';
import { extractApiErrorMessage } from '../lib/apiClient';

export function HistoryPage() {
  const { showToast } = useToast();
  const deleteMutation = useDeleteAnalysis();

  const [page, setPage] = useState(1);
  const [mediaType, setMediaType] = useState<MediaType | ''>('');
  const [predictionLabel, setPredictionLabel] = useState<PredictionLabel | ''>('');
  const [search, setSearch] = useState('');

  const { data, isLoading, isError, error, refetch } = useAnalysisList({
    page,
    limit: 10,
    mediaType: mediaType || undefined,
    predictionLabel: predictionLabel || undefined,
    search: search.trim() || undefined,
  });

  const handleDelete = async (id: string, filename: string) => {
    try {
      await deleteMutation.mutateAsync(id);
      showToast({
        title: 'Deleted analysis',
        message: `${filename} and its stored file were removed.`,
        variant: 'info',
      });
    } catch (err) {
      showToast({
        title: 'Delete failed',
        message: extractApiErrorMessage(err),
        variant: 'error',
      });
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Analysis History
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Filter past predictions, inspect frame breakdowns, or delete records and stored media
          </p>
        </div>
        <div className="flex gap-2">
          <Link
            to="/analyze/image"
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            <ImagePlus className="h-4 w-4" />
            New Scan
          </Link>
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-3">
        <div className="relative">
          <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            placeholder="Search filename..."
            className="w-full rounded-xl border border-slate-300 py-2 pl-9 pr-3 text-sm outline-none focus:border-indigo-500"
          />
        </div>

        <select
          value={mediaType}
          onChange={(e) => {
            setPage(1);
            setMediaType(e.target.value as MediaType | '');
          }}
          className="rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
        >
          <option value="">All Media Types</option>
          <option value="IMAGE">Images Only</option>
          <option value="VIDEO">Videos Only</option>
        </select>

        <select
          value={predictionLabel}
          onChange={(e) => {
            setPage(1);
            setPredictionLabel(e.target.value as PredictionLabel | '');
          }}
          className="rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
        >
          <option value="">All Predictions</option>
          <option value="REAL">Real</option>
          <option value="POTENTIALLY_FAKE">Potentially Fake</option>
        </select>
      </div>

      {isLoading ? <DashboardSkeleton /> : null}
      {isError ? (
        <ErrorState message={extractApiErrorMessage(error)} onRetry={() => void refetch()} />
      ) : null}

      {data && data.items.length === 0 ? (
        <EmptyState
          title="No matching records"
          description="Try adjusting your filters or upload a new image or video."
        />
      ) : null}

      {data && data.items.length > 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          {/* Desktop Table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-5 py-3.5">Filename</th>
                  <th className="px-4 py-3.5">Type</th>
                  <th className="px-4 py-3.5">Result</th>
                  <th className="px-4 py-3.5">Score</th>
                  <th className="px-4 py-3.5">Model</th>
                  <th className="px-4 py-3.5">Date</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5 font-medium text-slate-900">
                      <Link
                        to={`/analysis/${item.id}`}
                        className="inline-flex items-center gap-2 hover:text-indigo-600 hover:underline"
                      >
                        {item.mediaType === 'VIDEO' ? (
                          <FileVideo className="h-4 w-4 text-violet-500" />
                        ) : (
                          <ImagePlus className="h-4 w-4 text-indigo-500" />
                        )}
                        <span className="max-w-[200px] truncate">{item.originalFilename}</span>
                      </Link>
                    </td>
                    <td className="px-4 py-3.5 font-mono text-xs text-slate-600">
                      {item.mediaType}
                    </td>
                    <td className="px-4 py-3.5">
                      <PredictionBadge
                        label={item.predictionLabel}
                        status={item.processingStatus}
                      />
                    </td>
                    <td className="px-4 py-3.5">
                      {item.modelScore !== null ? (
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 w-14 overflow-hidden rounded-full bg-slate-200">
                            <div
                              className={`h-full rounded-full ${
                                item.decisionThreshold !== null &&
                                item.modelScore >= item.decisionThreshold
                                  ? 'bg-rose-500'
                                  : 'bg-emerald-500'
                              }`}
                              style={{ width: `${Math.round(item.modelScore * 100)}%` }}
                            />
                          </div>
                          <span className="tabular-nums font-mono text-xs text-slate-700">
                            {item.modelScore.toFixed(3)}
                          </span>
                        </div>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-4 py-3.5 font-mono text-xs text-slate-500">
                      <span className="block max-w-[160px] truncate">{item.modelVersion}</span>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-500">
                      {new Date(item.createdAt).toLocaleDateString()}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-3">
                        <Link
                          to={`/analysis/${item.id}`}
                          className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
                        >
                          View
                        </Link>
                        <button
                          type="button"
                          onClick={() => void handleDelete(item.id, item.originalFilename)}
                          disabled={deleteMutation.isPending}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          aria-label={`Delete ${item.originalFilename}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Cards */}
          <div className="divide-y divide-slate-100 md:hidden">
            {data.items.map((item) => (
              <div key={item.id} className="space-y-2.5 p-4">
                <div className="flex items-start justify-between gap-3">
                  <Link
                    to={`/analysis/${item.id}`}
                    className="truncate text-sm font-semibold text-slate-900 hover:text-indigo-600"
                  >
                    {item.originalFilename}
                  </Link>
                  <PredictionBadge
                    label={item.predictionLabel}
                    status={item.processingStatus}
                  />
                </div>
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span className="font-mono">
                    {item.mediaType} ·{' '}
                    {item.modelScore !== null ? `Score ${item.modelScore.toFixed(3)}` : 'Failed'}
                  </span>
                  <div className="flex items-center gap-3">
                    <Link
                      to={`/analysis/${item.id}`}
                      className="font-semibold text-indigo-600"
                    >
                      Inspect
                    </Link>
                    <button
                      type="button"
                      onClick={() => void handleDelete(item.id, item.originalFilename)}
                      className="text-rose-600"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3.5 text-xs text-slate-600">
            <span>
              Page {data.pagination.page} of {data.pagination.totalPages} ({data.pagination.total}{' '}
              records)
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-lg border border-slate-300 px-3 py-1.5 font-medium hover:bg-slate-50 disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= data.pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 font-medium hover:bg-slate-50 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
