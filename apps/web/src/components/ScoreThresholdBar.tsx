export function ScoreThresholdBar({
  score,
  threshold,
  isCalibrated,
}: {
  score: number;
  threshold: number;
  isCalibrated: boolean;
}) {
  const clampedScore = Math.max(0, Math.min(1, score));
  const clampedThreshold = Math.max(0, Math.min(1, threshold));
  const scorePct = clampedScore * 100;
  const thresholdPct = clampedThreshold * 100;
  const isFake = clampedScore >= clampedThreshold;
  const margin = Math.abs(clampedScore - clampedThreshold);

  // Semi-circle SVG gauge geometry
  const radius = 56;
  const circumference = Math.PI * radius;
  const filledArc = circumference * clampedScore;

  return (
    <div className="rounded-2xl border border-slate-200 bg-gradient-to-br from-white to-slate-50 p-5 shadow-sm">
      <div className="grid items-center gap-6 sm:grid-cols-[180px_1fr]">
        {/* Radial Semi-Gauge */}
        <div className="flex flex-col items-center justify-center">
          <svg viewBox="0 0 140 86" className="w-44 overflow-visible" aria-hidden="true">
            <path
              d="M 14 74 A 56 56 0 0 1 126 74"
              fill="none"
              stroke="#e2e8f0"
              strokeWidth="12"
              strokeLinecap="round"
            />
            <path
              d="M 14 74 A 56 56 0 0 1 126 74"
              fill="none"
              stroke={isFake ? '#f43f5e' : '#10b981'}
              strokeWidth="12"
              strokeLinecap="round"
              strokeDasharray={`${filledArc} ${circumference}`}
            />
            <text
              x="70"
              y="62"
              textAnchor="middle"
              className="fill-slate-900 font-mono text-[20px] font-bold"
            >
              {clampedScore.toFixed(3)}
            </text>
            <text
              x="70"
              y="77"
              textAnchor="middle"
              className="fill-slate-500 text-[9px] font-semibold uppercase tracking-wider"
            >
              {isCalibrated ? 'Calibrated' : 'Raw Score'}
            </text>
          </svg>
        </div>

        {/* Horizontal Decision Bar & Metrics */}
        <div>
          <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                {isCalibrated ? 'Calibrated Score' : 'Uncalibrated Model Score'}
              </p>
              <p className="tabular-nums font-mono text-2xl font-bold text-slate-900">
                {clampedScore.toFixed(4)}
              </p>
            </div>
            <div className="flex gap-4 text-right">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Decision Threshold
                </p>
                <p className="tabular-nums font-mono text-lg font-semibold text-slate-800">
                  {clampedThreshold.toFixed(2)}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Margin
                </p>
                <p
                  className={`tabular-nums font-mono text-lg font-semibold ${
                    isFake ? 'text-rose-600' : 'text-emerald-600'
                  }`}
                >
                  {isFake ? '+' : '-'}
                  {margin.toFixed(3)}
                </p>
              </div>
            </div>
          </div>

          <div className="relative mt-6 h-3.5 w-full overflow-visible rounded-full bg-slate-200/90">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                isFake
                  ? 'bg-gradient-to-r from-amber-400 to-rose-500'
                  : 'bg-gradient-to-r from-emerald-400 to-teal-500'
              }`}
              style={{ width: `${scorePct}%` }}
            />
            <div
              className="absolute -top-2 bottom-0 w-0.5 bg-slate-900"
              style={{ left: `${thresholdPct}%` }}
              title={`Threshold: ${clampedThreshold.toFixed(2)}`}
            >
              <div className="absolute -top-6 -translate-x-1/2 whitespace-nowrap rounded-md bg-slate-900 px-2 py-0.5 font-mono text-[10px] font-semibold text-white shadow">
                T={clampedThreshold.toFixed(2)}
              </div>
            </div>
          </div>

          <div className="mt-2.5 flex justify-between text-[11px] font-medium text-slate-500">
            <span>0.00 · Authentic Region</span>
            <span>1.00 · Manipulation Region</span>
          </div>
        </div>
      </div>
    </div>
  );
}
