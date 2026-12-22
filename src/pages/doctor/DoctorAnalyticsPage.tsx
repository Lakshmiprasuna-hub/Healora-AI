import { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download } from 'lucide-react';
import { DoctorShell } from './DoctorShell';
import { useAuth } from '../../contexts/AuthContext';
import { listDoctorAppointments } from '../../lib/firestoreDb';
import { exportReportPdf, exportTableCsv } from '../../lib/exporters';
import type { AppointmentRecord } from '../../types';

export function DoctorAnalyticsPage() {
  const { firebaseUser, doctorRecord, isAdmin } = useAuth();
  const [appointments, setAppointments] = useState<AppointmentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [rangeStart, setRangeStart] = useState('');
  const [rangeEnd, setRangeEnd] = useState('');

  useEffect(() => {
    const activeDoctorId = doctorRecord?.id || firebaseUser?.uid || '';
    if (!firebaseUser || !activeDoctorId || (!doctorRecord?.verified && !isAdmin)) {
      setLoading(false);
      return;
    }
    (async () => {
      setLoading(true);
      try {
        const list = await listDoctorAppointments(activeDoctorId);
        setAppointments(list);
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    })();
  }, [firebaseUser, doctorRecord, isAdmin]);

  const filtered = useMemo(() => {
    return appointments.filter((a) => {
      if (rangeStart && a.date < rangeStart) return false;
      if (rangeEnd && a.date > rangeEnd) return false;
      return true;
    });
  }, [appointments, rangeStart, rangeEnd]);

  const counts = useMemo(() => {
    const c = { total: filtered.length, pending: 0, accepted: 0, queued: 0, completed: 0, cancelled: 0 };
    for (const a of filtered) {
      c[a.status] += 1;
    }
    return c;
  }, [filtered]);

  const statusChart = [
    { name: 'Pending', count: counts.pending },
    { name: 'Accepted', count: counts.accepted },
    { name: 'Queued', count: counts.queued },
    { name: 'Completed', count: counts.completed },
    { name: 'Cancelled', count: counts.cancelled },
  ];

  const byDateChart = useMemo(() => {
    const map = new Map<string, number>();
    for (const a of filtered) {
      map.set(a.date, (map.get(a.date) || 0) + 1);
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, count]) => ({ date, count }));
  }, [filtered]);

  const handleExportCsv = () => {
    exportTableCsv(
      'doctor-appointments-analytics',
      ['Appointment ID', 'Patient', 'Date', 'Time', 'Type', 'Status'],
      filtered.map((a) => [a.appointmentCode, a.patientName, a.date, a.slotTime, a.consultationType, a.status]),
    );
  };

  const handleExportPdf = () => {
    exportReportPdf(
      'Doctor Appointment Analytics',
      `Records included: ${filtered.length}`,
      ['Appointment ID', 'Patient', 'Date', 'Time', 'Type', 'Status'],
      filtered.map((a) => [a.appointmentCode, a.patientName, a.date, a.slotTime, a.consultationType, a.status]),
      'doctor-analytics-report.pdf',
    );
  };

  return (
    <DoctorShell breadcrumb="Analytics">
      <div className="space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Doctor Analytics</h1>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              All metrics and charts are calculated strictly from your actual Firestore appointment records.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={rangeStart}
              onChange={(e) => setRangeStart(e.target.value)}
              className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              aria-label="Start date"
            />
            <span className="text-xs text-slate-400">to</span>
            <input
              type="date"
              value={rangeEnd}
              onChange={(e) => setRangeEnd(e.target.value)}
              className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              aria-label="End date"
            />
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
            <button
              type="button"
              onClick={handleExportPdf}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-teal-700 text-white hover:bg-teal-800"
            >
              <Download className="w-3.5 h-3.5" />
              <span>PDF</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          {[
            { label: 'Total Appointments', val: counts.total },
            { label: 'Pending', val: counts.pending },
            { label: 'Accepted / Queued', val: counts.accepted + counts.queued },
            { label: 'Completed Visits', val: counts.completed },
            { label: 'Cancelled', val: counts.cancelled },
          ].map((kpi) => (
            <div
              key={kpi.label}
              className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
            >
              <div className="text-xs text-slate-500 dark:text-slate-400">{kpi.label}</div>
              <div className="mt-1 text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                {kpi.val}
              </div>
            </div>
          ))}
        </div>

        {loading ? (
          <div className="text-sm text-slate-500">Loading charts...</div>
        ) : filtered.length === 0 ? (
          <div className="p-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center text-sm text-slate-600 dark:text-slate-400">
            No appointment data in the selected date range yet. Charts populate automatically once patients book appointments.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <h2 className="text-sm font-semibold mb-4">Appointments by Status</h2>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={statusChart}>
                    <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                    <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Bar dataKey="count" fill="#0d9488" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
            <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <h2 className="text-sm font-semibold mb-4">Appointment Trends by Date</h2>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={byDateChart}>
                    <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Bar dataKey="count" fill="#0369a1" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        )}
      </div>
    </DoctorShell>
  );
}
