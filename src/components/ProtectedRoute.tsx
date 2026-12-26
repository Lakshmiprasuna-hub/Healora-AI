import type { ReactNode } from 'react';
import { Navigate, Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import type { UserRole } from '../types';

interface ProtectedRouteProps {
  allowedRole: UserRole;
  children: ReactNode;
}

export function ProtectedRoute({ allowedRole, children }: ProtectedRouteProps) {
  const { authReady, firebaseUser, isAdmin, signOut } = useAuth();

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="text-sm text-slate-500 dark:text-slate-400">Loading workspace...</div>
      </div>
    );
  }

  if (!firebaseUser) {
    return <Navigate to={`/login?role=${allowedRole}`} replace />;
  }

  if (allowedRole === 'admin' && !isAdmin) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-6">
        <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center">
          <h1 className="text-xl font-semibold text-slate-900 dark:text-white">
            Admin Access Required
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            Your signed-in account ({firebaseUser.email}) does not have platform administrator permissions.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => void signOut()}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              Sign Out &amp; Switch Account
            </button>
            <Link
              to="/login"
              className="inline-flex px-4 py-2 text-sm font-medium rounded-lg bg-sky-700 text-white hover:bg-sky-800 transition-colors"
            >
              Return to Role Selection
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
