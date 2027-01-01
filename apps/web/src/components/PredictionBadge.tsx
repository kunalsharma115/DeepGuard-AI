import type { PredictionLabel, ProcessingStatus } from '@deepguard/shared';
import { AlertTriangle, CheckCircle2, Clock, XCircle } from 'lucide-react';

export function PredictionBadge({
  label,
  status,
}: {
  label: PredictionLabel | null;
  status: ProcessingStatus;
}) {
  if (status === 'FAILED') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-700">
        <XCircle className="h-3.5 w-3.5" />
        Failed
      </span>
    );
  }

  if (status === 'PENDING' || status === 'PROCESSING' || !label) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-700">
        <Clock className="h-3.5 w-3.5" />
        Processing
      </span>
    );
  }

  if (label === 'POTENTIALLY_FAKE') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-700">
        <AlertTriangle className="h-3.5 w-3.5" />
        Potentially Fake
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
      <CheckCircle2 className="h-3.5 w-3.5" />
      Real
    </span>
  );
}
