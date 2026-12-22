import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, KeyRound, Lock, Mail, Stethoscope } from 'lucide-react';
import { APP_CONFIG } from '../../config/brand';
import { useAuth } from '../../contexts/AuthContext';

export function DoctorLoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resetMode, setResetMode] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const { signInForRole, signInDoctorWithEmail, resetDoctorPassword, clearAuthError } = useAuth();
  const navigate = useNavigate();

  const handleGoogleSignIn = async () => {
    setLocalError(null);
    setNotice(null);
    clearAuthError();
    setSubmitting(true);
    try {
      const res = await signInForRole('doctor');
      if (res.ok) {
        navigate(res.redirect);
      } else {
        setLocalError(res.error || 'Unable to sign in with Google.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setNotice(null);
    clearAuthError();

    if (resetMode) {
      if (!email.trim()) {
        setLocalError('Enter your registered email address first.');
        return;
      }
      setSubmitting(true);
      try {
        const res = await resetDoctorPassword(email);
        if (res.ok) {
          setNotice(res.message);
        } else {
          setLocalError(res.message);
        }
      } finally {
        setSubmitting(false);
      }
      return;
    }

    setSubmitting(true);
    try {
      const res = await signInDoctorWithEmail(email, password);
      if (res.ok) {
        navigate(res.redirect);
      } else {
        setLocalError(res.error || 'Unable to sign in.');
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
        <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 sm:p-8 space-y-6">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-teal-50 dark:bg-teal-950/70 text-teal-700 dark:text-teal-400 flex items-center justify-center shrink-0">
              <Stethoscope className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                {resetMode ? 'Reset Doctor Password' : 'Doctor Sign In'}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {resetMode
                  ? 'Enter your email address to receive a password reset link.'
                  : 'Sign in using your registered doctor email and password.'}
              </p>
            </div>
          </div>

          {localError && (
            <div className="p-3.5 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-800 dark:text-rose-200 leading-relaxed">
              {localError}
            </div>
          )}

          {notice && (
            <div className="p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-xs text-emerald-800 dark:text-emerald-200 leading-relaxed">
              {notice}
            </div>
          )}

          {!resetMode && (
            <div className="space-y-4">
              <button
                type="button"
                disabled={submitting}
                onClick={handleGoogleSignIn}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg bg-sky-700 text-white hover:bg-sky-800 disabled:opacity-60 transition-colors"
              >
                <Stethoscope className="w-4 h-4" />
                <span>{submitting ? 'Signing in...' : 'Continue as Doctor with Google'}</span>
              </button>
              <div className="flex items-center gap-3 text-[11px] uppercase tracking-wider text-slate-400">
                <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                <span>or email &amp; password</span>
                <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} autoComplete="on" className="space-y-4">
            <div>
              <label htmlFor="doctor-email" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="doctor-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Enter your email address"
                  className="w-full pl-9 pr-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
            </div>

            {!resetMode && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="doctor-password" className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setResetMode(true);
                      setLocalError(null);
                      setNotice(null);
                    }}
                    className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="doctor-password"
                    type="password"
                    required
                    minLength={6}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full pl-9 pr-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-60 transition-colors"
            >
              <KeyRound className="w-4 h-4" />
              <span>
                {submitting
                  ? resetMode ? 'Sending...' : 'Signing in...'
                  : resetMode ? 'Send Reset Link' : 'Sign In'}
              </span>
            </button>

            {resetMode && (
              <button
                type="button"
                onClick={() => {
                  setResetMode(false);
                  setLocalError(null);
                  setNotice(null);
                }}
                className="w-full py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:underline"
              >
                Back to Sign In
              </button>
            )}
          </form>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 text-center space-y-2">
            <p className="text-xs text-slate-600 dark:text-slate-400">
              New Doctor?{' '}
              <Link
                to="/doctor/register"
                className="font-semibold text-teal-700 dark:text-teal-400 hover:underline"
              >
                Register Here
              </Link>
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Only administrator-approved doctors can access patient appointment records.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
