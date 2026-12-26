import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { APP_CONFIG } from '../../config/brand';
import { useAuth } from '../../contexts/AuthContext';

export function DoctorLoginPage() {
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const {
    signInForRole,
    popupBlockedRole,
    pendingRedirectPath,
    clearPendingRedirectPath,
    clearAuthError,
  } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (pendingRedirectPath) {
      const target = pendingRedirectPath;
      clearPendingRedirectPath();
      navigate(target, { replace: true });
    }
  }, [pendingRedirectPath, clearPendingRedirectPath, navigate]);

  const handleGoogleSignIn = async (useRedirect = false) => {
    if (submitting) return;
    setLocalError(null);
    clearAuthError();
    setSubmitting(true);
    try {
      const res = await signInForRole('doctor', { useRedirect });
      if (res.redirecting) return;
      if (res.ok) {
        navigate('/doctor/appointments', { replace: true });
      } else if (!res.cancelled && res.error) {
        setLocalError(res.error);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="h-16 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="max-w-5xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4">
          <Link to="/" className="text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
            {APP_CONFIG.name}
          </Link>
          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Portal Selection</span>
          </Link>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="aspect-[16/10] overflow-hidden bg-slate-100 dark:bg-slate-800">
            <img
              src={APP_CONFIG.assets.portalDoctor}
              alt="Doctor in a white coat in a hospital corridor"
              className="w-full h-full object-cover object-top"
            />
          </div>
          <div className="p-6 sm:p-7 space-y-5">
            <div className="text-center">
              <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                Doctor Portal
              </h1>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Sign in with your Google account to continue.
              </p>
            </div>

            {localError && (
              <div className="p-3.5 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-800 dark:text-rose-200 text-center space-y-2">
                <p>{localError}</p>
                {popupBlockedRole === 'doctor' && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleGoogleSignIn(true)}
                    className="font-semibold underline text-teal-700 dark:text-teal-300"
                  >
                    Use redirect sign-in instead
                  </button>
                )}
              </div>
            )}

            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleGoogleSignIn(false)}
              className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-3 text-sm font-semibold rounded-lg bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-60 transition-colors"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M21.35 11.1h-9.18v2.98h5.27c-.23 1.23-.92 2.27-1.96 2.96v2.46h3.17c1.86-1.71 2.93-4.23 2.93-7.21 0-.4-.04-.8-.1-1.19h-.13Z"
                />
                <path
                  fill="currentColor"
                  d="M12.17 22c2.65 0 4.88-.88 6.51-2.38l-3.17-2.46c-.88.59-2.01.94-3.34.94-2.57 0-4.74-1.73-5.52-4.06H3.38v2.55A9.99 9.99 0 0 0 12.17 22Z"
                />
                <path
                  fill="currentColor"
                  d="M6.65 14.04a5.98 5.98 0 0 1 0-3.81V7.68H3.38a9.99 9.99 0 0 0 0 8.91l3.27-2.55Z"
                />
                <path
                  fill="currentColor"
                  d="M12.17 6.17c1.44 0 2.74.5 3.76 1.47l2.82-2.82C17.04 3.23 14.82 2.27 12.17 2.27A9.99 9.99 0 0 0 3.38 7.68l3.27 2.55c.78-2.33 2.95-4.06 5.52-4.06Z"
                />
              </svg>
              <span>{submitting ? 'Signing in...' : 'Sign In with Google'}</span>
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
