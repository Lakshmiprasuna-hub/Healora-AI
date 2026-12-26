import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { APP_CONFIG } from '../config/brand';
import { useAuth } from '../contexts/AuthContext';
import type { UserRole } from '../types';

const ROLES: Array<{
  id: UserRole;
  title: string;
  image: string;
  alt: string;
  buttonClass: string;
}> = [
  {
    id: 'patient',
    title: 'Patient Portal',
    image: APP_CONFIG.assets.portalPatient,
    alt: 'Patient smiling in a bright clinic lounge',
    buttonClass: 'bg-sky-700 hover:bg-sky-800',
  },
  {
    id: 'doctor',
    title: 'Doctor Portal',
    image: APP_CONFIG.assets.portalDoctor,
    alt: 'Doctor in a white coat in a hospital corridor',
    buttonClass: 'bg-teal-700 hover:bg-teal-800',
  },
  {
    id: 'admin',
    title: 'Admin Portal',
    image: APP_CONFIG.assets.portalAdmin,
    alt: 'Healthcare administrator working at a desk',
    buttonClass: 'bg-emerald-700 hover:bg-emerald-800',
  },
];

export function LoginPage() {
  const [params] = useSearchParams();
  const initialRole = (params.get('role') as UserRole) || null;
  const [selectedRole, setSelectedRole] = useState<UserRole | null>(
    initialRole && ['patient', 'doctor', 'admin'].includes(initialRole) ? initialRole : null,
  );
  const [loading, setLoading] = useState(false);
  const {
    signInForRole,
    authError,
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

  const handleLogin = async (role: UserRole, useRedirect = false) => {
    if (loading) return;
    setSelectedRole(role);
    clearAuthError();
    setLoading(true);
    try {
      const result = await signInForRole(role, { useRedirect });
      if (result.redirecting) return;
      if (result.ok) {
        navigate(result.redirect);
      }
    } finally {
      setLoading(false);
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
            to="/"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </Link>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 flex flex-col justify-center py-12">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white text-center">
          Select Your Portal
        </h1>

        {authError && (
          <div className="mt-6 max-w-2xl mx-auto w-full p-4 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 text-sm text-rose-800 dark:text-rose-200 text-center space-y-2">
            <p>{authError}</p>
            {popupBlockedRole && (
              <button
                type="button"
                disabled={loading}
                onClick={() => void handleLogin(popupBlockedRole, true)}
                className="inline-flex px-4 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90"
              >
                Use Redirect Sign-In Instead
              </button>
            )}
          </div>
        )}

        <div className="mt-8 grid grid-cols-1 md:grid-cols-3 gap-6">
          {ROLES.map((role) => {
            const active = selectedRole === role.id;
            return (
              <div
                key={role.id}
                className={`group flex flex-col rounded-2xl border overflow-hidden bg-white dark:bg-slate-900 transition-all hover:shadow-md ${
                  active
                    ? 'border-sky-600 dark:border-sky-500'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="aspect-[4/3] overflow-hidden bg-slate-100 dark:bg-slate-800">
                  <img
                    src={role.image}
                    alt={role.alt}
                    className="w-full h-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                </div>
                <div className="p-5 flex flex-col gap-3">
                  <h2 className="text-lg font-semibold text-slate-900 dark:text-white text-center">
                    {role.title}
                  </h2>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void handleLogin(role.id)}
                    className={`w-full px-4 py-2.5 text-sm font-semibold rounded-lg text-white disabled:opacity-60 transition-colors whitespace-nowrap ${role.buttonClass}`}
                  >
                    {loading && selectedRole === role.id
                      ? 'Signing in...'
                      : `Continue as ${role.id.charAt(0).toUpperCase() + role.id.slice(1)}`}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </main>
    </div>
  );
}
