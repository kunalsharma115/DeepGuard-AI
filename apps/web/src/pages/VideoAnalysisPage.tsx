import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Cpu, Film, Info, Layers, Shield } from 'lucide-react';
import { DropzoneUpload } from '../components/DropzoneUpload';
import { useMediaUpload } from '../hooks/useAnalyses';
import { useToast } from '../hooks/useToast';
import { extractApiErrorMessage } from '../lib/apiClient';

export function VideoAnalysisPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const upload = useMediaUpload('video');

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [mediaSpecs, setMediaSpecs] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl(null);
      setMediaSpecs(null);
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setPreviewUrl(url);

    const video = document.createElement('video');
    video.preload = 'metadata';
    video.onloadedmetadata = () => {
      const dims =
        video.videoWidth && video.videoHeight
          ? `${video.videoWidth}×${video.videoHeight}`
          : '';
      const dur = Number.isFinite(video.duration) ? `${video.duration.toFixed(1)}s` : '';
      setMediaSpecs([dims, dur].filter(Boolean).join(' · ') || null);
    };
    video.src = url;

    return () => URL.revokeObjectURL(url);
  }, [selectedFile]);

  const handleSelectFile = (file: File | null) => {
    setErrorMsg(null);
    upload.resetProgress();
    if (file && file.size > 50 * 1024 * 1024) {
      setErrorMsg('Video exceeds the 50 MB maximum upload limit.');
      return;
    }
    setSelectedFile(file);
  };

  const handleSubmit = async () => {
    if (!selectedFile) return;
    setErrorMsg(null);
    try {
      const record = await upload.mutateAsync(selectedFile);
      showToast({ title: 'Video analysis complete', variant: 'success' });
      navigate(`/analysis/${record.id}/result`);
    } catch (err) {
      const message = extractApiErrorMessage(err);
      setErrorMsg(message);
      showToast({ title: 'Video analysis failed', message, variant: 'error' });
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Video Deepfake Analysis
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Representative frames are uniformly sampled, face-cropped, scored in batch, and
          aggregated into a video-level screening summary.
        </p>
      </div>

      <div className="flex items-start gap-3 rounded-xl border border-indigo-100 bg-indigo-50/70 p-4 text-sm text-indigo-950">
        <Info className="mt-0.5 h-5 w-5 shrink-0 text-indigo-600" />
        <p>
          To keep processing fast, DeepGuard samples up to 16 representative frames rather than
          running inference on every frame. Frame-level spatial classification does not detect
          cross-frame temporal motion artifacts or audio-visual desync.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <DropzoneUpload
          kind="video"
          accept="video/mp4,video/quicktime,video/x-msvideo,video/webm"
          maxSizeMb={50}
          selectedFile={selectedFile}
          previewUrl={previewUrl}
          mediaSpecs={mediaSpecs}
          stage={upload.stage}
          uploadProgress={upload.uploadProgress}
          onSelectFile={handleSelectFile}
          onSubmit={() => void handleSubmit()}
          errorMessage={errorMsg}
        />

        <aside className="h-fit space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-900">Video Inference Specs</h2>
          <div className="space-y-3.5 text-xs text-slate-600">
            <div className="flex items-start gap-2.5">
              <Shield className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
              <div>
                <p className="font-semibold text-slate-800">1. Container Validation</p>
                <p className="mt-0.5">
                  Checks MP4, MOV, AVI, and WEBM binary signatures before decoding via OpenCV.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <Film className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
              <div>
                <p className="font-semibold text-slate-800">2. Uniform Frame Sampling</p>
                <p className="mt-0.5">
                  Samples up to 16 frames across clip duration instead of scoring redundant frames.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <Layers className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
              <div>
                <p className="font-semibold text-slate-800">3. Top-40% Face Aggregation</p>
                <p className="mt-0.5">
                  Prioritizes face-detected frames and averages the top 40% scores so localized
                  edits aren&apos;t diluted.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <Cpu className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
              <div>
                <p className="font-semibold text-slate-800">4. Frame Timeline Output</p>
                <p className="mt-0.5">
                  Returns timestamps, face-detection flags, and per-frame scores for inspection.
                </p>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
