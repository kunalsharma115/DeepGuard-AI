import { MODEL_LIMITATIONS_NOTICE } from '@deepguard/shared';
import { AlertCircle, Info } from 'lucide-react';

export function DisclaimerBanner({
  trainedOnDeepfakes,
  isCalibrated,
  limitations,
  warnings,
}: {
  trainedOnDeepfakes?: boolean;
  isCalibrated?: boolean;
  limitations?: string;
  warnings?: string[];
}) {
  return (
    <div className="space-y-3">
      {trainedOnDeepfakes === false ? (
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <div>
            <p className="font-semibold">Baseline Untrained Deepfake Head Active</p>
            <p className="mt-1 text-amber-800">
              The ML inference service is currently running an ImageNet-pretrained{' '}
              <code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-xs">
                EfficientNet-B0
              </code>{' '}
              backbone without fine-tuned deepfake weights. Train the pipeline on real/fake
              datasets and place your checkpoint in{' '}
              <code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-xs">
                apps/ml-service/checkpoints/
              </code>{' '}
              for production detection accuracy.
            </p>
          </div>
        </div>
      ) : null}

      <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
        <Info className="mt-0.5 h-5 w-5 shrink-0 text-indigo-600" />
        <div className="space-y-1.5">
          <p className="font-semibold text-slate-900">
            Important Interpretation &amp; Limitations
          </p>
          <p>{limitations || MODEL_LIMITATIONS_NOTICE}</p>
          {isCalibrated === false ? (
            <p className="text-xs font-medium text-slate-600">
              Note: This model output is uncalibrated and must not be read as a guaranteed
              percentage probability of forgery.
            </p>
          ) : null}
          {warnings && warnings.length > 0 ? (
            <ul className="list-disc pl-5 text-xs text-slate-600">
              {warnings.map((warning, idx) => (
                <li key={idx}>{warning}</li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
    </div>
  );
}
