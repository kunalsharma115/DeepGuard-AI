import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Cpu, LogOut, Shield } from 'lucide-react';
import { useDashboardSummary, useUpdateProfile } from '../hooks/useAnalyses';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/useToast';
import { extractApiErrorMessage } from '../lib/apiClient';

export function ProfilePage() {
  const { user, logout } = useAuth();
  const { data: summary } = useDashboardSummary();
  const updateProfile = useUpdateProfile();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [name, setName] = useState(user?.name || '');

  const initials = (user?.name || 'DG')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await updateProfile.mutateAsync({ name });
      showToast({ title: 'Profile updated', variant: 'success' });
    } catch (err) {
      showToast({
        title: 'Update failed',
        message: extractApiErrorMessage(err),
        variant: 'error',
      });
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6 animate-fade-in">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Profile &amp; Workspace Settings
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Manage your profile, inspect ML engine diagnostics, and review retention rules
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
      >
        <div className="flex items-center gap-4 border-b border-slate-100 pb-5">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-100 text-lg font-bold text-indigo-700">
            {initials}
          </div>
          <div>
            <p className="text-base font-semibold text-slate-900">{user?.name}</p>
            <p className="text-sm text-slate-500">{user?.email}</p>
          </div>
        </div>

        <div>
          <label htmlFor="profile-name" className="block text-sm font-medium text-slate-700">
            Display Name
          </label>
          <input
            id="profile-name"
            type="text"
            required
            minLength={2}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-500">Email</label>
            <p className="mt-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-700">
              {user?.email}
            </p>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500">Account Role</label>
            <p className="mt-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-sm text-slate-700">
              {user?.role}
            </p>
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={updateProfile.isPending}
            className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:bg-slate-300"
          >
            {updateProfile.isPending ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </form>

      {summary?.activeModel ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center gap-2.5">
            <Cpu className="h-5 w-5 text-indigo-600" />
            <h2 className="text-sm font-semibold text-slate-900">
              Active ML Engine Configuration
            </h2>
          </div>
          <dl className="mt-4 grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
            <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
              <dt className="text-slate-500">Version</dt>
              <dd className="mt-1 truncate font-mono font-semibold text-slate-900">
                {summary.activeModel.version}
              </dd>
            </div>
            <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
              <dt className="text-slate-500">Checkpoint Status</dt>
              <dd className="mt-1 truncate font-mono font-semibold text-slate-900">
                {summary.activeModel.checkpointStatus}
              </dd>
            </div>
            <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
              <dt className="text-slate-500">Default Threshold</dt>
              <dd className="mt-1 font-mono font-semibold text-slate-900">
                {summary.activeModel.defaultThreshold.toFixed(2)}
              </dd>
            </div>
          </dl>
        </div>
      ) : null}

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex items-start gap-3">
          <Shield className="mt-0.5 h-5 w-5 text-indigo-600" />
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Data Privacy &amp; Retention Policy
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Uploaded images and videos are stored securely using randomized UUID keys and
              automatically purged after{' '}
              <span className="font-mono font-semibold text-slate-900">
                {summary?.retentionDays ?? 30} days
              </span>
              . Deleting an analysis from History removes both the database record and stored file
              immediately.
            </p>
          </div>
        </div>

        <div className="mt-5 border-t border-slate-100 pt-4">
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-100"
          >
            <LogOut className="h-4 w-4" />
            Sign Out of All Sessions
          </button>
        </div>
      </div>
    </div>
  );
}
