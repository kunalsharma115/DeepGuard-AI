import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  ChevronRight,
  Cpu,
  FileVideo,
  History,
  ImagePlus,
  LayoutDashboard,
  LogOut,
  Menu,
  ShieldCheck,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import { useDashboardSummary } from '../hooks/useAnalyses';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/useToast';

const NAV_GROUPS = [
  {
    label: 'Workspace',
    items: [
      { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { to: '/analyze/image', label: 'Image Analysis', icon: ImagePlus },
      { to: '/analyze/video', label: 'Video Analysis', icon: FileVideo },
    ],
  },
  {
    label: 'Records & Account',
    items: [
      { to: '/history', label: 'Analysis History', icon: History },
      { to: '/profile', label: 'Profile & Policy', icon: User },
    ],
  },
];

const PAGE_TITLES: Record<string, string> = {
  '/dashboard': 'Overview Dashboard',
  '/analyze/image': 'Image Authenticity Screening',
  '/analyze/video': 'Video Frame Screening',
  '/history': 'Analysis History',
  '/profile': 'Profile & Retention Policy',
};

export function AppLayout() {
  const { user, logout } = useAuth();
  const { data: summary } = useDashboardSummary();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const initials = (user?.name || 'DG')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');

  const handleLogout = async () => {
    await logout();
    showToast({ title: 'Signed out', variant: 'info' });
    navigate('/login');
  };

  const currentPageTitle =
    PAGE_TITLES[location.pathname] ||
    (location.pathname.startsWith('/analysis/') ? 'Forensic Analysis Report' : 'DeepGuard AI');

  const modelTrained = summary?.activeModel.trainedOnDeepfakes;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 lg:flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:flex lg:w-64 lg:flex-col lg:border-r lg:border-slate-200/80 lg:bg-white">
        <div className="flex h-16 items-center gap-2.5 border-b border-slate-100 px-5">
          <Link to="/dashboard" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-indigo-700 text-white shadow-sm">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <span className="text-base font-bold tracking-tight text-slate-900">
                DeepGuard
              </span>
              <span className="ml-1.5 rounded-md bg-indigo-50 px-1.5 py-0.5 text-[11px] font-semibold text-indigo-700">
                AI
              </span>
            </div>
          </Link>
        </div>

        <div className="p-4">
          <Link
            to="/analyze/image"
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
          >
            <Sparkles className="h-4 w-4" />
            New Media Scan
          </Link>
        </div>

        <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-2">
          {NAV_GROUPS.map((group) => (
            <div key={group.label}>
              <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {group.label}
              </p>
              <div className="mt-1.5 space-y-1">
                {group.items.map(({ to, label, icon: Icon }) => (
                  <NavLink
                    key={to}
                    to={to}
                    className={({ isActive }) =>
                      `group flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition-all ${
                        isActive
                          ? 'bg-indigo-50 text-indigo-700 shadow-sm ring-1 ring-indigo-100'
                          : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <span className="flex items-center gap-2.5">
                          <Icon
                            className={`h-4 w-4 ${
                              isActive
                                ? 'text-indigo-600'
                                : 'text-slate-400 group-hover:text-slate-600'
                            }`}
                          />
                          {label}
                        </span>
                        {isActive ? (
                          <ChevronRight className="h-3.5 w-3.5 text-indigo-500" />
                        ) : null}
                      </>
                    )}
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>

        {/* Active ML Engine Status Card */}
        <div className="border-t border-slate-100 p-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <Cpu className="h-3.5 w-3.5 text-indigo-600" />
                ML Engine
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  modelTrained
                    ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                    : 'bg-amber-50 text-amber-800 ring-1 ring-amber-200'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    modelTrained ? 'bg-emerald-500' : 'bg-amber-500'
                  }`}
                />
                {modelTrained ? 'Trained' : 'Baseline'}
              </span>
            </div>
            <p className="mt-1.5 truncate font-mono text-[11px] text-slate-600">
              {summary?.activeModel.version ?? 'Loading engine...'}
            </p>
            {summary?.activeModel ? (
              <p className="mt-0.5 text-[11px] text-slate-500">
                Threshold{' '}
                <span className="font-mono font-semibold text-slate-700">
                  {summary.activeModel.defaultThreshold.toFixed(2)}
                </span>
              </p>
            ) : null}
          </div>

          <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-100 text-xs font-bold text-indigo-700">
                {initials}
              </div>
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-slate-900">
                  {user?.name}
                </p>
                <p className="truncate text-[11px] text-slate-500">{user?.email}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              title="Sign out"
              aria-label="Logout"
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex flex-1 flex-col lg:pl-64">
        <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur">
          <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6 lg:px-8">
            <div className="flex items-center gap-3">
              <Link to="/dashboard" className="flex items-center gap-2 lg:hidden">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
                  <ShieldCheck className="h-4 w-4" />
                </div>
                <span className="text-sm font-bold text-slate-900">DeepGuard AI</span>
              </Link>
              <div className="hidden lg:block">
                <p className="text-sm font-semibold text-slate-900">{currentPageTitle}</p>
              </div>
            </div>

            <div className="hidden items-center gap-2.5 lg:flex">
              <Link
                to="/analyze/image"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                <ImagePlus className="h-3.5 w-3.5 text-indigo-600" />
                Scan Image
              </Link>
              <Link
                to="/analyze/video"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                <FileVideo className="h-3.5 w-3.5 text-indigo-600" />
                Scan Video
              </Link>
            </div>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Toggle navigation"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>

          {mobileMenuOpen ? (
            <div className="border-t border-slate-200 bg-white px-4 py-3 lg:hidden">
              <div className="flex flex-col gap-1">
                {NAV_GROUPS.flatMap((g) => g.items).map(({ to, label, icon: Icon }) => (
                  <NavLink
                    key={to}
                    to={to}
                    onClick={() => setMobileMenuOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium ${
                        isActive
                          ? 'bg-indigo-50 text-indigo-700'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`
                    }
                  >
                    <Icon className="h-4 w-4" />
                    {label}
                  </NavLink>
                ))}
                <button
                  type="button"
                  onClick={handleLogout}
                  className="mt-2 flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-medium text-rose-700"
                >
                  <LogOut className="h-4 w-4" />
                  Logout
                </button>
              </div>
            </div>
          ) : null}
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
