import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, Cpu, ScanFace, Shield } from 'lucide-react';
import { DropzoneUpload } from '../components/DropzoneUpload';
import { useMediaUpload } from '../hooks/useAnalyses';
import { useToast } from '../hooks/useToast';
import { extractApiErrorMessage } from '../lib/apiClient';

export function ImageAnalysisPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const upload = useMediaUpload('image');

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

    const img = new Image();
    img.onload = () => {
      setMediaSpecs(`${img.naturalWidth}×${img.naturalHeight}px`);
    };
    img.src = url;

    return () => URL.revokeObjectURL(url);
  }, [selectedFile]);

  const handleSelectFile = (file: File | null) => {
    setErrorMsg(null);
    upload.resetProgress();
    if (file && file.size > 10 * 1024 * 1024) {
      setErrorMsg('Image exceeds the 10 MB maximum upload limit.');
      return;
    }
    setSelectedFile(file);
  };

  const handleSubmit = async () => {
    if (!selectedFile) return;
    setErrorMsg(null);
    try {
      const record = await upload.mutateAsync(selectedFile);
      showToast({ title: 'Image analysis complete', variant: 'success' });
      navigate(`/analysis/${record.id}/result`);
    } catch (err) {
      const message = extractApiErrorMessage(err);
      setErrorMsg(message);
      showToast({ title: 'Image analysis failed', message, variant: 'error' });
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Image Deepfake Analysis
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Submit a photo or portrait. DeepGuard verifies magic bytes, detects the primary face,
          and scores it against the active PyTorch model.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <DropzoneUpload
          kind="image"
          accept="image/jpeg,image/png,image/webp"
          maxSizeMb={10}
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
          <h2 className="text-sm font-semibold text-slate-900">Processing Pipeline</h2>
          <div className="space-y-3.5 text-xs text-slate-600">
            <div className="flex items-start gap-2.5">
              <Shield className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
              <div>
                <p className="font-semibold text-slate-800">1. Magic-Byte Verification</p>
                <p className="mt-0.5">
                  Validates raw JPEG/PNG/WEBP file headers server-side rather than trusting file
                  extensions.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <ScanFace className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
              <div>
                <p className="font-semibold text-slate-800">2. Padded Face Extraction</p>
                <p className="mt-0.5">
                  Crops the largest detected face with a 25% boundary margin (or logs center-crop
                  fallback if no face is visible).
                </p>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <Cpu className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
              <div>
                <p className="font-semibold text-slate-800">3. Threshold Scoring</p>
                <p className="mt-0.5">
                  Outputs model score vs. decision threshold along with calibration status and
                  limitations.
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-[11px] text-slate-500">
            <p className="flex items-center gap-1.5 font-semibold text-slate-700">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              Best Input Quality
            </p>
            <p className="mt-1">
              Use clear frontal faces with minimal heavy re-compression filters for the most
              consistent face crop.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
