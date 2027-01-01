import type { DashboardSummary } from '@deepguard/shared';
import { Cpu, FileVideo, Image as ImageIcon } from 'lucide-react';

export function DashboardCharts({ data }: { data: DashboardSummary }) {
  const totalCompleted = data.realCount + data.potentiallyFakeCount;
  const realPct = totalCompleted > 0 ? (data.realCount / totalCompleted) * 100 : 0;
  const fakePct = totalCompleted > 0 ? (data.potentiallyFakeCount / totalCompleted) * 100 : 0;

  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  const realDash = (realPct / 100) * circumference;
  const fakeDash = (fakePct / 100) * circumference;

  const totalMedia = data.imageAnalyses + data.videoAnalyses;
  const imgPct = totalMedia > 0 ? Math.round((data.imageAnalyses / totalMedia) * 100) : 50;
  const vidPct = totalMedia > 0 ? 100 - imgPct : 50;

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      {/* Prediction Distribution Donut */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Classification Breakdown
            </h2>
            <p className="text-xs text-slate-500">
              Distribution of completed screening outcomes
            </p>
          </div>
          <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-xs font-medium text-slate-600">
            {totalCompleted} scored
          </span>
        </div>

        <div className="mt-6 flex flex-col items-center gap-6 sm:flex-row">
          <div className="relative flex h-32 w-32 shrink-0 items-center justify-center">
            <svg viewBox="0 0 110 110" className="h-32 w-32 -rotate-90">
              <circle
                cx="55"
                cy="55"
                r={radius}
                fill="none"
                stroke="#f1f5f9"
                strokeWidth="12"
              />
              {totalCompleted > 0 ? (
                <>
                  <circle
                    cx="55"
                    cy="55"
                    r={radius}
                    fill="none"
                    stroke="#10b981"
                    strokeWidth="12"
                    strokeDasharray={`${realDash} ${circumference}`}
                    strokeLinecap="butt"
                  />
                  <circle
                    cx="55"
                    cy="55"
                    r={radius}
                    fill="none"
                    stroke="#f43f5e"
                    strokeWidth="12"
                    strokeDasharray={`${fakeDash} ${circumference}`}
                    strokeDashoffset={-realDash}
                    strokeLinecap="butt"
                  />
                </>
              ) : null}
            </svg>
            <div className="absolute text-center">
              <p className="tabular-nums font-mono text-xl font-bold text-slate-900">
                {data.totalAnalyses}
              </p>
              <p className="text-[10px] font-medium uppercase tracking-wider text-slate-500">
                Total
              </p>
            </div>
          </div>

          <div className="w-full space-y-3">
            <div className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5">
              <div className="flex items-center gap-2.5">
                <span className="h-3 w-3 rounded-full bg-emerald-500" />
                <span className="text-sm font-medium text-slate-700">Classified Real</span>
              </div>
              <span className="tabular-nums font-mono text-sm font-semibold text-slate-900">
                {data.realCount} ({realPct.toFixed(0)}%)
              </span>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5">
              <div className="flex items-center gap-2.5">
                <span className="h-3 w-3 rounded-full bg-rose-500" />
                <span className="text-sm font-medium text-slate-700">Potentially Fake</span>
              </div>
              <span className="tabular-nums font-mono text-sm font-semibold text-slate-900">
                {data.potentiallyFakeCount} ({fakePct.toFixed(0)}%)
              </span>
            </div>

            <div className="flex items-center justify-between px-1 text-xs text-slate-500">
              <span>Failed runs</span>
              <span className="tabular-nums font-mono font-medium">{data.failedAnalyses}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Media Mix + Active Engine Telemetry */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Media Mix &amp; Inference Engine
            </h2>
            <p className="text-xs text-slate-500">
              Active PyTorch checkpoint configuration &amp; workload ratio
            </p>
          </div>
          <Cpu className="h-5 w-5 text-indigo-600" />
        </div>

        <div className="mt-5">
          <div className="mb-2 flex items-center justify-between text-xs font-medium text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <ImageIcon className="h-3.5 w-3.5 text-indigo-600" />
              Images: {data.imageAnalyses}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <FileVideo className="h-3.5 w-3.5 text-violet-600" />
              Videos: {data.videoAnalyses}
            </span>
          </div>
          <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="bg-indigo-600 transition-all duration-500"
              style={{ width: `${totalMedia > 0 ? imgPct : 50}%` }}
            />
            <div
              className="bg-violet-500 transition-all duration-500"
              style={{ width: `${totalMedia > 0 ? vidPct : 50}%` }}
            />
          </div>
        </div>

        <dl className="mt-5 grid grid-cols-2 gap-3 text-xs">
          <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
            <dt className="text-slate-500">Model Version</dt>
            <dd className="mt-1 truncate font-mono font-semibold text-slate-900">
              {data.activeModel.version}
            </dd>
          </div>
          <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
            <dt className="text-slate-500">Backbone / Mode</dt>
            <dd className="mt-1 truncate font-mono font-semibold text-slate-900">
              {data.activeModel.architecture}
            </dd>
          </div>
          <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
            <dt className="text-slate-500">Calibration</dt>
            <dd className="mt-1 font-semibold text-slate-900">
              {data.activeModel.isCalibrated ? 'Calibrated' : 'Uncalibrated Raw'}
            </dd>
          </div>
          <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
            <dt className="text-slate-500">File Retention</dt>
            <dd className="mt-1 font-mono font-semibold text-slate-900">
              {data.retentionDays} days
            </dd>
          </div>
        </dl>
      </div>
    </div>
  );
}
