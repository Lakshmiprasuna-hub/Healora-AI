import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { PatientShell } from './PatientShell';
import { useAuth } from '../../contexts/AuthContext';
import { listNotificationsForUser, markNotificationRead } from '../../lib/firestoreDb';
import { formatTimestamp } from '../../lib/firebase';
import type { NotificationRecord } from '../../types';

export function PatientNotificationsPage() {
  const { firebaseUser } = useAuth();
  const [items, setItems] = useState<NotificationRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    if (!firebaseUser) return;
    setLoading(true);
    try {
      const list = await listNotificationsForUser(firebaseUser.uid);
      setItems(list);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [firebaseUser]);

  const handleMarkRead = async (id: string) => {
    await markNotificationRead(id);
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
  };

  return (
    <PatientShell breadcrumb="Notifications">
      <div className="max-w-3xl space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Notification Center</h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            In-app notifications are persisted in real time. External email delivery is marked honestly based on whether an email provider is configured.
          </p>
        </div>

        {loading ? (
          <div className="text-sm text-slate-500">Loading notifications...</div>
        ) : items.length === 0 ? (
          <div className="p-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm text-slate-600 dark:text-slate-400">
            No notifications yet.
          </div>
        ) : (
          <div className="space-y-3">
            {items.map((n) => (
              <div
                key={n.id}
                className={`p-5 rounded-xl border transition-colors ${
                  n.read
                    ? 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                    : 'border-sky-300 dark:border-sky-800 bg-sky-50/40 dark:bg-sky-950/20'
                }`}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {formatTimestamp(n.createdAt)} · {n.read ? 'Read' : 'Unread'} · Email: {n.emailStatus.replace('_', ' ')}
                    </div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">{n.title}</h2>
                    <p className="text-sm text-slate-600 dark:text-slate-300">{n.message}</p>
                  </div>
                  {!n.read && (
                    <button
                      type="button"
                      onClick={() => handleMarkRead(n.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Mark read</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </PatientShell>
  );
}
