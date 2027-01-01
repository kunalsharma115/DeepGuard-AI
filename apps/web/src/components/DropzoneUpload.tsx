import { useRef, useState, type DragEvent } from 'react';
import {
  CheckCircle2,
  Cpu,
  FileVideo,
  ImagePlus,
  Loader2,
  ShieldCheck,
  UploadCloud,
  X,
} from 'lucide-react';
import type { UploadStage } from '../hooks/useAnalyses';

interface DropzoneUploadProps {
  kind: 'image' | 'video';
  accept: string;
  maxSizeMb: number;
  selectedFile: File | null;
  previewUrl: string | null;
  mediaSpecs?: string | null;
  stage: UploadStage;
  uploadProgress: number;
  onSelectFile: (file: File | null) => void;
  onSubmit: () => void;
  errorMessage?: string | null;
}

export function DropzoneUpload({
  kind,
  accept,
  maxSizeMb,
  selectedFile,
  previewUrl,
  mediaSpecs,
  stage,
  uploadProgress,
  onSelectFile,
  onSubmit,
  errorMessage,
}: DropzoneUploadProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const isBusy = stage === 'uploading' || stage === 'analyzing';

  const handleFile = (file: File | undefined) => {
    if (!file) return;
    onSelectFile(file);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (isBusy) return;
    const file = e.dataTransfer.files?.[0];
    handleFile(file);
  };

  const formatBytes = (bytes: number) => {
    if (bytes < 1024 * 1024) {
      return `${(bytes / 1024).toFixed(1)} KB`;
    }
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  const steps = [
    {
      label: 'Client Validation',
      done: Boolean(selectedFile) || isBusy,
      active: false,
      icon: ShieldCheck,
    },
    {
      label: `Secure Upload (${uploadProgress}%)`,
      done: stage === 'analyzing' || stage === 'completed',
      active: stage === 'uploading',
      icon: UploadCloud,
    },
    {
      label: kind === 'video' ? 'Frame Sampling & PyTorch' : 'Face Crop & PyTorch',
      done: stage === 'completed',
      active: stage === 'analyzing',
      icon: Cpu,
    },
  ];

  return (
    <div className="space-y-5">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!isBusy) setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        onClick={() => !isBusy && inputRef.current?.click()}
        className={`group relative cursor-pointer rounded-2xl border-2 border-dashed p-8 text-center transition-all ${
          isDragging
            ? 'border-indigo-500 bg-indigo-50/80 ring-4 ring-indigo-100'
            : 'border-slate-300 bg-white hover:border-indigo-400 hover:bg-slate-50/60'
        } ${isBusy ? 'cursor-not-allowed opacity-85' : ''}`}
      >
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          className="hidden"
          disabled={isBusy}
          onChange={(e) => handleFile(e.target.files?.[0])}
        />

        {!selectedFile ? (
          <div className="mx-auto flex max-w-md flex-col items-center py-4">
            <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 shadow-sm transition group-hover:scale-105 group-hover:bg-indigo-100">
              {kind === 'image' ? (
                <ImagePlus className="h-8 w-8" />
              ) : (
                <FileVideo className="h-8 w-8" />
              )}
            </div>
            <p className="text-base font-semibold text-slate-900">
              Drag &amp; drop a {kind} here, or click to browse
            </p>
            <p className="mt-1.5 text-sm text-slate-500">
              {kind === 'image'
                ? `Supports JPEG, PNG, and WEBP up to ${maxSizeMb} MB`
                : `Supports MP4, MOV, AVI, and WEBM up to ${maxSizeMb} MB`}
            </p>
            <span className="mt-4 inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-600">
              Verified server-side via magic-byte inspection
            </span>
          </div>
        ) : (
          <div
            className="flex flex-col items-center gap-4"
            onClick={(e) => e.stopPropagation()}
          >
            {previewUrl && kind === 'image' ? (
              <img
                src={previewUrl}
                alt="Selected preview"
                className="max-h-80 rounded-xl border border-slate-200 bg-slate-100 object-contain shadow-sm"
              />
            ) : null}
            {previewUrl && kind === 'video' ? (
              <video
                src={previewUrl}
                controls
                className="max-h-80 w-full max-w-lg rounded-xl border border-slate-200 bg-slate-950 shadow-sm"
              />
            ) : null}

            <div className="flex w-full max-w-lg items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-left">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-900">
                  {selectedFile.name}
                </p>
                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="font-mono">{formatBytes(selectedFile.size)}</span>
                  {mediaSpecs ? (
                    <>
                      <span>·</span>
                      <span className="font-mono text-indigo-700">{mediaSpecs}</span>
                    </>
                  ) : null}
                </div>
              </div>
              {!isBusy ? (
                <button
                  type="button"
                  onClick={() => onSelectFile(null)}
                  className="ml-3 rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-200 hover:text-slate-700"
                  aria-label="Remove selected file"
                >
                  <X className="h-4 w-4" />
                </button>
              ) : null}
            </div>
          </div>
        )}
      </div>

      {isBusy ? (
        <div className="space-y-4 rounded-2xl border border-indigo-100 bg-indigo-50/60 p-5">
          <div className="grid gap-2 sm:grid-cols-3">
            {steps.map(({ label, done, active, icon: StepIcon }) => (
              <div
                key={label}
                className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  done
                    ? 'border-emerald-200 bg-white text-emerald-700'
                    : active
                      ? 'border-indigo-300 bg-white text-indigo-700 shadow-sm'
                      : 'border-slate-200/70 bg-white/50 text-slate-400'
                }`}
              >
                {done ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                ) : active ? (
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin text-indigo-600" />
                ) : (
                  <StepIcon className="h-4 w-4 shrink-0" />
                )}
                <span className="truncate">{label}</span>
              </div>
            ))}
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs font-semibold text-indigo-950">
              <span>
                {stage === 'uploading'
                  ? 'Streaming media to API server...'
                  : kind === 'video'
                    ? 'Sampling frames, cropping faces & running model...'
                    : 'Detecting face region & running PyTorch forward pass...'}
              </span>
              <span className="tabular-nums font-mono">{uploadProgress}%</span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-indigo-100">
              <div
                className={`h-full rounded-full bg-indigo-600 transition-all duration-300 ${
                  stage === 'analyzing' ? 'animate-pulse' : ''
                }`}
                style={{ width: `${stage === 'analyzing' ? 100 : uploadProgress}%` }}
              />
            </div>
          </div>
        </div>
      ) : null}

      {errorMessage ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {errorMessage}
        </div>
      ) : null}

      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-slate-500">
          {selectedFile ? 'Ready to run deepfake screening.' : `Select a ${kind} file to begin.`}
        </p>
        <button
          type="button"
          disabled={!selectedFile || isBusy}
          onClick={onSubmit}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300"
        >
          {isBusy ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <UploadCloud className="h-4 w-4" />
          )}
          {isBusy
            ? stage === 'uploading'
              ? 'Uploading...'
              : 'Analyzing...'
            : `Run ${kind === 'image' ? 'Image' : 'Video'} Analysis`}
        </button>
      </div>
    </div>
  );
}
