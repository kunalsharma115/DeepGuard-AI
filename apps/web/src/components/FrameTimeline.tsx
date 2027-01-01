import { useState } from 'react';
import type { FramePredictionSummary } from '@deepguard/shared';
import { BarChart3, Table2 } from 'lucide-react';

export function FrameTimeline({
  frames,
  threshold,
}: {
  frames: FramePredictionSummary[];
  threshold: number;
}) {
  const [viewMode, setViewMode] = useState<'chart' | 'table'>('chart');
  const [selectedFrame, setSelectedFrame] = useState<FramePredictionSummary | null>(
    frames[0] ?? null
  );

  if (!frames.length) {
    return null;
  }

  const thresholdBottomPct = Math.max(4, Math.min(96, threshold * 100));

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            Frame-by-Frame Score Summary
          </h3>
          <p className="text-xs text-slate-500">
            Uniformly sampled video frames evaluated independently by the spatial model
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-3 text-xs text-slate-600">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Real side
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-rose-500" /> Flagged
            </span>
          </div>

          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('chart')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                viewMode === 'chart'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" />
              Timeline
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                viewMode === 'table'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Table2 className="h-3.5 w-3.5" />
              Table
            </button>
          </div>
        </div>
      </div>

      {viewMode === 'chart' ? (
        <>
          <div className="relative rounded-xl border border-slate-100 bg-slate-50/70 p-4 pt-6">
            {/* Threshold line */}
            <div
              className="pointer-events-none absolute left-3 right-3 z-10 border-t-2 border-dashed border-slate-800/60"
              style={{ bottom: `calc(${thresholdBottomPct}% * 0.65 + 48px)` }}
            >
              <span className="absolute -top-5 right-1 rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white">
                Threshold {threshold.toFixed(2)}
              </span>
            </div>

            <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
              {frames.map((frame) => {
                const flagged = frame.fakeScore >= threshold;
                const heightPct = Math.max(8, Math.round(frame.fakeScore * 100));
                const isSelected = selectedFrame?.frameIndex === frame.frameIndex;

                return (
                  <button
                    key={frame.frameIndex}
                    type="button"
                    onClick={() => setSelectedFrame(frame)}
                    className={`flex flex-col items-center rounded-xl border p-2 text-center transition ${
                      isSelected
                        ? 'border-indigo-300 bg-white ring-2 ring-indigo-100'
                        : 'border-slate-200/70 bg-white/80 hover:border-slate-300 hover:bg-white'
                    }`}
                  >
                    <div className="flex h-24 w-full items-end justify-center">
                      <div
                        className={`w-5 rounded-t-md transition-all ${
                          flagged
                            ? 'bg-gradient-to-t from-rose-600 to-rose-400'
                            : 'bg-gradient-to-t from-emerald-600 to-emerald-400'
                        }`}
                        style={{ height: `${heightPct}%` }}
                      />
                    </div>
                    <span className="mt-2 tabular-nums font-mono text-[11px] font-semibold text-slate-800">
                      {frame.fakeScore.toFixed(2)}
                    </span>
                    <span className="tabular-nums text-[10px] text-slate-500">
                      {frame.timestampSec}s
                    </span>
                    <span
                      className={`mt-0.5 rounded px-1 py-0.5 text-[9px] font-medium ${
                        frame.faceDetected
                          ? 'bg-indigo-50 text-indigo-700'
                          : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {frame.faceDetected ? 'Face' : 'Crop'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {selectedFrame ? (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs">
              <span className="font-semibold text-slate-900">
                Selected: Frame #{selectedFrame.frameIndex} at {selectedFrame.timestampSec}s
              </span>
              <div className="flex items-center gap-4 font-mono">
                <span className="text-slate-600">
                  Extraction: {selectedFrame.faceDetected ? 'Face Detected' : 'Center-Crop'}
                </span>
                <span
                  className={`font-semibold ${
                    selectedFrame.fakeScore >= threshold
                      ? 'text-rose-600'
                      : 'text-emerald-600'
                  }`}
                >
                  Score: {selectedFrame.fakeScore.toFixed(4)}
                </span>
              </div>
            </div>
          ) : null}
        </>
      ) : (
        <div className="max-h-72 overflow-y-auto rounded-xl border border-slate-200">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-slate-500">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Frame #</th>
                <th className="px-4 py-2.5 font-semibold">Timestamp</th>
                <th className="px-4 py-2.5 font-semibold">Region</th>
                <th className="px-4 py-2.5 font-semibold">Score</th>
                <th className="px-4 py-2.5 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {frames.map((frame) => {
                const flagged = frame.fakeScore >= threshold;
                return (
                  <tr key={frame.frameIndex} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2 font-mono font-medium text-slate-800">
                      #{frame.frameIndex}
                    </td>
                    <td className="px-4 py-2 font-mono text-slate-600">
                      {frame.timestampSec.toFixed(2)}s
                    </td>
                    <td className="px-4 py-2 text-slate-600">
                      {frame.faceDetected ? 'Detected Face' : 'Center-Crop'}
                    </td>
                    <td className="px-4 py-2 font-mono font-semibold text-slate-900">
                      {frame.fakeScore.toFixed(4)}
                    </td>
                    <td className="px-4 py-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          flagged
                            ? 'bg-rose-50 text-rose-700'
                            : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {flagged ? 'Above T' : 'Below T'}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
