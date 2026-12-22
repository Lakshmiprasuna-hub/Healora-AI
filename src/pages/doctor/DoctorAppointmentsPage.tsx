import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CalendarClock, X } from 'lucide-react';
import { DoctorShell } from './DoctorShell';
import { useAuth } from '../../contexts/AuthContext';
import { DEFAULT_TIME_SLOTS } from '../../config/brand';
import {
  listBookedSlots,
  listDoctorAppointments,
  rescheduleAppointmentByDoctor,
  updateAppointmentStatus,
} from '../../lib/firestoreDb';
import type { AppointmentRecord, AppointmentStatus, UrgencyFlag } from '../../types';

const URGENCY_LABELS: Record<UrgencyFlag, string> = {
  routine: 'Routine review',
  prompt_review: 'Needs prompt clinical review',
  potential_emergency: 'Potential emergency – follow emergency protocol',
  unassessed: 'Pending review',
};

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function DoctorAppointmentsPage() {
  const { firebaseUser, doctorRecord, isAdmin } = useAuth();
  const [appointments, setAppointments] = useState<AppointmentRecord[]>([]);
  const [filter, setFilter] = useState<'all' | 'pending' | 'accepted' | 'queued' | 'history'>('all');
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Reschedule modal state
  const [reschedulingApt, setReschedulingApt] = useState<AppointmentRecord | null>(null);
  const [newDate, setNewDate] = useState(getTodayIso());
  const [newSlot, setNewSlot] = useState('');
  const [bookedSlots, setBookedSlots] = useState<string[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [reschedulingSaving, setReschedulingSaving] = useState(false);

  const isApprovedDoctor = Boolean(doctorRecord?.verified && doctorRecord?.status === 'active');
  const canViewPatients = Boolean(isAdmin || isApprovedDoctor);
  const activeDoctorId = doctorRecord?.id || firebaseUser?.uid || '';

  const load = async () => {
    if (!firebaseUser || !canViewPatients || !activeDoctorId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const list = await listDoctorAppointments(activeDoctorId);
      setAppointments(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load appointments.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [firebaseUser, canViewPatients, activeDoctorId]);

  useEffect(() => {
    if (!reschedulingApt || !newDate) return;
    let cancelled = false;
    setLoadingSlots(true);
    setNewSlot('');
    (async () => {
      try {
        const occupied = await listBookedSlots(reschedulingApt.doctorId, newDate);
        if (!cancelled) setBookedSlots(occupied);
      } catch {
        if (!cancelled) setBookedSlots([]);
      } finally {
        if (!cancelled) setLoadingSlots(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [reschedulingApt, newDate]);

  const handleAction = async (apt: AppointmentRecord, status: AppointmentStatus) => {
    if (!firebaseUser) return;
    setError(null);
    setNotice(null);
    try {
      await updateAppointmentStatus(apt, status, firebaseUser.uid, 'doctor');
      setNotice(`Appointment ${apt.appointmentCode} updated to ${status}. Patient notified.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed.');
    }
  };

  const openReschedule = (apt: AppointmentRecord) => {
    setReschedulingApt(apt);
    setNewDate(apt.date >= getTodayIso() ? apt.date : getTodayIso());
    setNewSlot('');
    setError(null);
    setNotice(null);
  };

  const handleConfirmReschedule = async () => {
    if (!firebaseUser || !reschedulingApt || !newDate || !newSlot) return;
    setReschedulingSaving(true);
    setError(null);
    try {
      await rescheduleAppointmentByDoctor(reschedulingApt, newDate, newSlot, firebaseUser.uid);
      setNotice(
        `Rescheduled ${reschedulingApt.patientName}'s appointment (${reschedulingApt.appointmentCode}) to ${newDate} at ${newSlot}. Patient notified.`,
      );
      setReschedulingApt(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reschedule failed.');
    } finally {
      setReschedulingSaving(false);
    }
  };

  if (!canViewPatients) {
    const isRejected = doctorRecord?.status === 'rejected';
    return (
      <DoctorShell breadcrumb="My Appointments">
        <div
          className={`max-w-xl p-8 rounded-xl border space-y-3 ${
            isRejected
              ? 'border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30'
              : 'border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30'
          }`}
        >
          <h1
            className={`text-xl font-semibold ${
              isRejected
                ? 'text-rose-900 dark:text-rose-200'
                : 'text-amber-900 dark:text-amber-200'
            }`}
          >
            {isRejected
              ? 'Doctor Registration Rejected'
              : 'Approval Required to Access Patient Appointments'}
          </h1>
          <p
            className={`text-sm ${
              isRejected
                ? 'text-rose-800 dark:text-rose-300'
                : 'text-amber-800 dark:text-amber-300'
            }`}
          >
            {isRejected
              ? 'Your registration was rejected by an administrator. Contact your platform administrator for assistance.'
              : 'Only approved and active doctor accounts can access patient bookings. Once an administrator approves your credentials in Hospital Management, your appointments will appear here.'}
          </p>
          <Link
            to="/doctor/register"
            className={`inline-flex px-4 py-2 text-xs font-semibold rounded-lg text-white ${
              isRejected
                ? 'bg-rose-700 hover:bg-rose-800'
                : 'bg-amber-700 hover:bg-amber-800'
            }`}
          >
            View Registration Status
          </Link>
        </div>
      </DoctorShell>
    );
  }

  const shown = appointments.filter((a) => {
    if (filter === 'all') return true;
    if (filter === 'history') return a.status === 'completed' || a.status === 'cancelled';
    return a.status === filter;
  });

  const rescheduleSlots = doctorRecord?.availableSlots?.length
    ? doctorRecord.availableSlots
    : [...DEFAULT_TIME_SLOTS];

  return (
    <DoctorShell breadcrumb="My Appointments">
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">My Appointments</h1>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Showing bookings assigned exclusively to{' '}
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                {doctorRecord?.fullName || 'your account'}
              </span>
              . AI urgency flags are administrative decision support only.
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 overflow-x-auto">
            {([
              { id: 'all', label: 'All' },
              { id: 'pending', label: 'Pending' },
              { id: 'accepted', label: 'Accepted' },
              { id: 'queued', label: 'Queued' },
              { id: 'history', label: 'History' },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                  filter === tab.id
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {notice && (
          <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-sm text-emerald-800 dark:text-emerald-200">
            {notice}
          </div>
        )}
        {error && (
          <div className="p-4 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 text-sm text-rose-800 dark:text-rose-200">
            {error}
          </div>
        )}

        {loading ? (
          <div className="text-sm text-slate-500">Loading your appointments...</div>
        ) : shown.length === 0 ? (
          <div className="p-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center text-sm text-slate-600 dark:text-slate-400">
            No appointments found for this filter yet.
          </div>
        ) : (
          <>
            {/* Compact MY APPOINTMENTS Summary Table */}
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <table className="w-full text-sm text-left">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 bg-slate-50 dark:bg-slate-950/50">
                  <tr>
                    <th className="py-3 px-4">Patient Name</th>
                    <th className="py-3 px-4">Symptom(s)</th>
                    <th className="py-3 px-4">Hospital</th>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Time</th>
                    <th className="py-3 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {shown.map((apt) => (
                    <tr key={`row-${apt.id}`}>
                      <td className="py-3 px-4 font-medium text-slate-900 dark:text-white whitespace-nowrap">
                        {apt.patientName}
                      </td>
                      <td className="py-3 px-4 max-w-[220px] truncate text-slate-600 dark:text-slate-300">
                        {apt.selectedSymptoms?.length
                          ? apt.selectedSymptoms.join(', ')
                          : apt.symptoms || 'Not specified'}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-slate-600 dark:text-slate-300">
                        {apt.hospitalName}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap tabular-nums">{apt.date}</td>
                      <td className="py-3 px-4 whitespace-nowrap tabular-nums">{apt.slotTime}</td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`font-semibold uppercase text-[11px] ${
                            apt.status === 'completed'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : apt.status === 'cancelled'
                                ? 'text-rose-700 dark:text-rose-400'
                                : apt.status === 'accepted' || apt.status === 'queued'
                                  ? 'text-sky-700 dark:text-sky-400'
                                  : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {apt.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Detailed Action Cards */}
            <div className="space-y-4">
              {shown.map((apt) => {
                const urgency = apt.aiUrgencyFlag || 'unassessed';
                const isHighUrgency = urgency === 'potential_emergency' || urgency === 'prompt_review';
                return (
                  <div
                    key={apt.id}
                    className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4"
                  >
                    <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                      <div className="space-y-1">
                        <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                          {apt.appointmentCode} · Patient {apt.patientCode || apt.patientId.slice(0, 8)} · {apt.status.toUpperCase()}
                        </div>
                        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                          {apt.patientName}
                        </h2>
                        <div className="text-sm text-slate-600 dark:text-slate-300">
                          {apt.date} at {apt.slotTime} · {apt.consultationType} · {apt.hospitalName}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {apt.status === 'pending' && (
                          <button
                            type="button"
                            onClick={() => handleAction(apt, 'accepted')}
                            className="px-3 py-2 text-xs font-semibold rounded-lg bg-sky-700 text-white hover:bg-sky-800"
                          >
                            Accept
                          </button>
                        )}
                        {(apt.status === 'pending' || apt.status === 'accepted') && (
                          <button
                            type="button"
                            onClick={() => handleAction(apt, 'queued')}
                            className="px-3 py-2 text-xs font-semibold rounded-lg bg-teal-700 text-white hover:bg-teal-800"
                          >
                            Add to Queue
                          </button>
                        )}
                        {(apt.status === 'accepted' || apt.status === 'queued') && (
                          <button
                            type="button"
                            onClick={() => handleAction(apt, 'completed')}
                            className="px-3 py-2 text-xs font-medium rounded-lg border border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                          >
                            Mark Completed
                          </button>
                        )}
                        {apt.status !== 'cancelled' && apt.status !== 'completed' && (
                          <>
                            <button
                              type="button"
                              onClick={() => openReschedule(apt)}
                              className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                            >
                              <CalendarClock className="w-3.5 h-3.5" />
                              <span>Reschedule</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleAction(apt, 'cancelled')}
                              className="px-3 py-2 text-xs font-medium rounded-lg border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                            >
                              {apt.status === 'pending' ? 'Reject' : 'Cancel'}
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Patient Concerns & AI Decision Support */}
                    <div className="pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 lg:grid-cols-2 gap-4 text-sm">
                      <div className="space-y-1.5">
                        <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                          Patient-Reported Symptoms
                        </div>
                        {apt.selectedSymptoms && apt.selectedSymptoms.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {apt.selectedSymptoms.map((sym) => (
                              <span
                                key={sym}
                                className="px-2 py-0.5 text-[11px] font-medium rounded bg-sky-50 dark:bg-sky-950/50 text-sky-800 dark:text-sky-200 border border-sky-200 dark:border-sky-800"
                              >
                                {sym}
                              </span>
                            ))}
                          </div>
                        )}
                        <p className="text-slate-600 dark:text-slate-400">
                          {apt.symptoms || 'No specific symptoms entered.'}
                        </p>
                      </div>
                      <div
                        className={`p-3.5 rounded-lg border text-xs ${
                          urgency === 'potential_emergency'
                            ? 'border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200'
                            : isHighUrgency
                            ? 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200'
                            : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 font-semibold">
                          {isHighUrgency && <AlertTriangle className="w-3.5 h-3.5 shrink-0" />}
                          <span>Decision Support Flag: {URGENCY_LABELS[urgency]}</span>
                        </div>
                        {apt.aiSummary && <p className="mt-1.5">{apt.aiSummary}</p>}
                        {apt.aiUrgencyReason && (
                          <p className="mt-1 opacity-85">Reason: {apt.aiUrgencyReason}</p>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {/* Reschedule Modal */}
        {reschedulingApt && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
            <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                    Reschedule Appointment
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {reschedulingApt.patientName} · {reschedulingApt.appointmentCode}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setReschedulingApt(null)}
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                  aria-label="Close reschedule modal"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  New Date
                </label>
                <input
                  type="date"
                  min={getTodayIso()}
                  value={newDate}
                  onChange={(e) => setNewDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  New Time Slot ({loadingSlots ? 'checking...' : 'live availability'})
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {rescheduleSlots.map((slot) => {
                    const occupied =
                      bookedSlots.includes(slot) &&
                      !(reschedulingApt.date === newDate && reschedulingApt.slotTime === slot);
                    const active = newSlot === slot;
                    return (
                      <button
                        key={slot}
                        type="button"
                        disabled={occupied || loadingSlots}
                        onClick={() => setNewSlot(slot)}
                        className={`px-2 py-2 text-xs font-medium rounded-lg border tabular-nums ${
                          occupied
                            ? 'border-slate-200 dark:border-slate-800 text-slate-400 line-through cursor-not-allowed'
                            : active
                              ? 'border-teal-700 bg-teal-700 text-white'
                              : 'border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:border-teal-600'
                        }`}
                      >
                        {slot}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setReschedulingApt(null)}
                  className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!newSlot || reschedulingSaving}
                  onClick={handleConfirmReschedule}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-60"
                >
                  {reschedulingSaving ? 'Saving...' : 'Confirm Reschedule'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </DoctorShell>
  );
}
