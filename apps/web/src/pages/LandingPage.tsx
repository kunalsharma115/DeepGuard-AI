import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Cpu,
  Database,
  FileVideo,
  ImagePlus,
  Layers,
  Lock,
  ScanFace,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';

export function LandingPage() {
  const { isAuthenticated } = useAuth();

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-indigo-700 text-white shadow-sm">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <span className="text-lg font-bold tracking-tight text-slate-900">
                DeepGuard
              </span>
              <span className="ml-1.5 rounded-md bg-indigo-50 px-1.5 py-0.5 text-xs font-semibold text-indigo-700">
                AI
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-3">
            {isAuthenticated ? (
              <Link
                to="/dashboard"
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
              >
                Open Dashboard
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="rounded-xl px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100"
                >
                  Sign In
                </Link>
                <Link
                  to="/register"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
                >
                  Get Started
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main>
        {/* Hero Split Section */}
        <section className="relative overflow-hidden border-b border-slate-200/70 bg-gradient-to-b from-white via-slate-50/70 to-slate-50 py-16 sm:py-24">
          <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-2">
            <div className="animate-fade-in">
              <span className="inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50 px-3.5 py-1 text-xs font-semibold text-indigo-700">
                <ScanFace className="h-3.5 w-3.5" />
                Full-Stack Media Authenticity Platform
              </span>

              <h1 className="mt-5 text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl sm:leading-[1.12]">
                Screen images and videos for synthetic facial manipulation
              </h1>

              <p className="mt-5 text-lg leading-relaxed text-slate-600">
                DeepGuard AI pairs magic-byte validated media ingestion, automated face
                extraction, configurable video frame sampling, and PyTorch CNN/Ensemble
                inference inside an auditable web and mobile workflow.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3.5">
                <Link
                  to={isAuthenticated ? '/analyze/image' : '/register'}
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-6 py-3.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
                >
                  Start Analyzing Media
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  to="/login"
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-6 py-3.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  Try Demo Workspace
                </Link>
              </div>

              <div className="mt-8 flex flex-wrap gap-2">
                {[
                  'React + TypeScript',
                  'Node.js + Prisma',
                  'PostgreSQL',
                  'FastAPI + PyTorch',
                  'Expo Mobile',
                ].map((tech) => (
                  <span
                    key={tech}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-mono text-[11px] font-medium text-slate-600"
                  >
                    {tech}
                  </span>
                ))}
              </div>
            </div>

            {/* Illustrative UI Preview Card */}
            <div className="animate-slide-up rounded-2xl border border-slate-200 bg-white p-6 shadow-xl shadow-slate-200/60">
              <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                <div>
                  <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    Illustrative Result Preview
                  </span>
                  <p className="mt-1.5 text-sm font-semibold text-slate-900">
                    interview_clip_sample.mp4
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Threshold Comparison
                </span>
              </div>

              <div className="mt-5 grid grid-cols-3 gap-3">
                <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
                  <p className="text-[11px] text-slate-500">Decision Threshold</p>
                  <p className="mt-1 font-mono text-base font-bold text-slate-900">0.50</p>
                </div>
                <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
                  <p className="text-[11px] text-slate-500">Frame Sampling</p>
                  <p className="mt-1 font-mono text-base font-bold text-slate-900">16 frames</p>
                </div>
                <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
                  <p className="text-[11px] text-slate-500">Aggregation</p>
                  <p className="mt-1 truncate font-mono text-xs font-semibold text-indigo-700">
                    top_40%_face
                  </p>
                </div>
              </div>

              {/* Sample visual bars */}
              <div className="mt-5 rounded-xl border border-slate-100 bg-slate-50 p-4">
                <div className="mb-3 flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-700">
                    Sampled Frame Score Profile
                  </span>
                  <span className="font-mono text-slate-500">Face-Cropped Region</span>
                </div>
                <div className="grid grid-cols-8 items-end gap-2 pt-2">
                  {[28, 34, 24, 41, 31, 36, 26, 30].map((val, idx) => (
                    <div key={idx} className="flex flex-col items-center gap-1">
                      <div className="flex h-16 w-full items-end justify-center">
                        <div
                          className="w-3.5 rounded-t bg-emerald-500/85"
                          style={{ height: `${val}%` }}
                        />
                      </div>
                      <span className="font-mono text-[10px] text-slate-500">F{idx + 1}</span>
                    </div>
                  ))}
                </div>
              </div>

              <p className="mt-4 text-xs text-slate-500">
                Note: Preview illustrates the dashboard UI layout. Actual scores reflect the
                active checkpoint loaded by the ML service.
              </p>
            </div>
          </div>
        </section>

        {/* 4-Stage Pipeline Architecture */}
        <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <div className="mb-10 max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
              End-to-End Engineering Pipeline
            </p>
            <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Built for production reliability, not just a notebook script
            </h2>
          </div>

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                step: '01',
                icon: Lock,
                title: 'Magic-Byte Validation',
                desc: 'Inspects JPEG, PNG, WEBP, MP4, MOV, AVI, and WEBM file headers before saving under randomized UUID keys.',
              },
              {
                step: '02',
                icon: ImagePlus,
                title: 'Face Crop & Sampling',
                desc: 'Extracts padded square face regions on images and uniformly samples representative frames on videos.',
              },
              {
                step: '03',
                icon: Cpu,
                title: 'PyTorch & Ensemble Ready',
                desc: 'Supports single backbones or weighted calibrated ensembles with temperature scaling and TTA.',
              },
              {
                step: '04',
                icon: Database,
                title: 'PostgreSQL Audit Trail',
                desc: 'Persists prediction scores, thresholds, model versions, frame breakdowns, and retention cleanup.',
              },
            ].map(({ step, icon: Icon, title, desc }) => (
              <div
                key={step}
                className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
              >
                <div className="flex items-center justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                    <Icon className="h-5 w-5" />
                  </div>
                  <span className="font-mono text-xs font-bold text-slate-400">{step}</span>
                </div>
                <h3 className="mt-4 text-base font-semibold text-slate-900">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{desc}</p>
              </div>
            ))}
          </div>

          {/* Capabilities Strip */}
          <div className="mt-10 grid gap-5 md:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex items-center gap-2.5 text-sm font-semibold text-slate-900">
                <FileVideo className="h-5 w-5 text-indigo-600" />
                Video Frame Aggregation &amp; Limitations
              </div>
              <p className="mt-2 text-sm text-slate-600">
                Rather than decoding every frame unnecessarily, DeepGuard samples representative
                frames and computes <code className="font-mono text-xs">top_40pct_face_frames_mean</code>.
                Limitations of spatial frame-level models are always disclosed clearly on every
                result card.
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex items-center gap-2.5 text-sm font-semibold text-slate-900">
                <Layers className="h-5 w-5 text-indigo-600" />
                Scientific &amp; Calibration Transparency
              </div>
              <p className="mt-2 text-sm text-slate-600">
                Predictions are statistical screening estimates relative to a validation-tuned
                threshold—never definitive forensic proof. Uncalibrated raw scores are always
                explicitly marked as uncalibrated.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white py-8">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 text-xs text-slate-500 sm:px-6">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-indigo-600" />
            <span className="font-semibold text-slate-700">DeepGuard AI</span>
            <span>· Full-Stack Deepfake Detection Platform</span>
          </div>
          <div className="flex gap-5">
            <Link to="/login" className="hover:text-slate-900">
              Sign In
            </Link>
            <Link to="/register" className="hover:text-slate-900">
              Register
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
