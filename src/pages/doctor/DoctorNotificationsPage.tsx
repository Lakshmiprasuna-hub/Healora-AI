import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { DoctorShell } from './DoctorShell';
import { useAuth } from '../../contexts/AuthContext';
import { listNotificationsForDoctor, markNotificationRead } from '../../lib/firestoreDb';
import { formatTimestamp } from '../../lib/firebase';
import type { NotificationRecord } from '../../types';

export function DoctorNotificationsPage() {
  const { firebaseUser, doctorRecord } = useAuth();
  const [items, setItems] = useState<NotificationRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!firebaseUser) return;
    (async () => {
      setLoading(true);
      try {
        const list = await listNotificationsForDoctor(firebaseUser.uid, doctorRecord?.id);
        setItems(list);
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    })();
  }, [firebaseUser, doctorRecord?.id]);

  const markRead = async (id: string) => {
    await markNotificationRead(id);
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
  };

  return (
    <DoctorShell breadcrumb="Notifications">
      <div className="max-w-3xl space-y-5">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Doctor Notifications</h1>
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
                className={`p-5 rounded-xl border ${
                  n.read
                    ? 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                    : 'border-teal-300 dark:border-teal-800 bg-teal-50/40 dark:bg-teal-950/20'
                }`}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {formatTimestamp(n.createdAt)} · Email: {n.emailStatus.replace('_', ' ')}
                    </div>
                    <h2 className="text-sm font-semibold">{n.title}</h2>
                    <p className="text-sm text-slate-600 dark:text-slate-300">{n.message}</p>
                  </div>
                  {!n.read && (
                    <button
                      type="button"
                      onClick={() => markRead(n.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 whitespace-nowrap"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Read</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </DoctorShell>
  );
}
