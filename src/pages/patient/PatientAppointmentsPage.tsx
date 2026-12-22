import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PatientShell } from './PatientShell';
import { useAuth } from '../../contexts/AuthContext';
import { DEFAULT_TIME_SLOTS } from '../../config/brand';
import {
  listPatientAppointments,
  rescheduleAppointment,
  updateAppointmentStatus,
} from '../../lib/firestoreDb';
import type { AppointmentRecord } from '../../types';

export function PatientAppointmentsPage() {
  const { firebaseUser } = useAuth();
  const [appointments, setAppointments] = useState<AppointmentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rescheduleTarget, setRescheduleTarget] = useState<AppointmentRecord | null>(null);
  const [newDate, setNewDate] = useState('');
  const [newSlot, setNewSlot] = useState('');

  const load = async () => {
    if (!firebaseUser) return;
    setLoading(true);
    try {
      const list = await listPatientAppointments(firebaseUser.uid);
      setAppointments(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load appointments.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [firebaseUser]);

  const handleCancel = async (apt: AppointmentRecord) => {
    if (!firebaseUser) return;
    setError(null);
    setMessage(null);
    try {
      await updateAppointmentStatus(apt, 'cancelled', firebaseUser.uid, 'patient');
      setMessage(`Appointment ${apt.appointmentCode} cancelled and slot released.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cancel failed.');
    }
  };

  const handleReschedule = async () => {
    if (!firebaseUser || !rescheduleTarget || !newDate || !newSlot) return;
    setError(null);
    setMessage(null);
    try {
      await rescheduleAppointment(rescheduleTarget, newDate, newSlot, firebaseUser.uid);
      setMessage(`Appointment ${rescheduleTarget.appointmentCode} rescheduled to ${newDate} at ${newSlot}.`);
      setRescheduleTarget(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reschedule failed.');
    }
  };

  return (
    <PatientShell breadcrumb="My Appointments">
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">My Appointments</h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Track confirmation status, reschedule, cancel, or proceed to insurance eligibility.
            </p>
          </div>
          <Link
            to="/patient/find-hospital"
            className="px-4 py-2 text-sm font-semibold rounded-lg bg-sky-700 text-white hover:bg-sky-800 transition-colors whitespace-nowrap"
          >
            Book New Appointment
          </Link>
        </div>

        {message && (
          <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-sm text-emerald-800 dark:text-emerald-200">
            {message}
          </div>
        )}
        {error && (
          <div className="p-4 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 text-sm text-rose-800 dark:text-rose-200">
            {error}
          </div>
        )}

        {loading ? (
          <div className="text-sm text-slate-500">Loading appointments...</div>
        ) : appointments.length === 0 ? (
          <div className="p-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center">
            <p className="text-sm font-medium text-slate-900 dark:text-white">No appointments booked yet.</p>
            <Link
              to="/patient/find-hospital"
              className="mt-4 inline-flex px-4 py-2 text-xs font-semibold rounded-lg bg-sky-700 text-white hover:bg-sky-800"
            >
              Find a Hospital
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            {appointments.map((apt) => (
              <div
                key={apt.id}
                className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                    {apt.appointmentCode} · {apt.status.toUpperCase()} · {apt.consultationType}
                  </div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    {apt.doctorName} — {apt.doctorSpecialization || 'Specialist'}
                  </h2>
                  <div className="text-sm text-slate-600 dark:text-slate-300">
                    {apt.hospitalName} · {apt.date} at {apt.slotTime}
                  </div>
                  {apt.symptoms && (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Notes: {apt.symptoms}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {apt.insuranceChoice === 'pending' && apt.status !== 'cancelled' && (
                    <Link
                      to={`/patient/insurance/${apt.id}`}
                      className="px-3 py-2 text-xs font-semibold rounded-lg bg-teal-700 text-white hover:bg-teal-800 whitespace-nowrap"
                    >
                      Insurance Review
                    </Link>
                  )}
                  {apt.status !== 'cancelled' && apt.status !== 'completed' && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setRescheduleTarget(apt);
                          setNewDate(apt.date);
                          setNewSlot(apt.slotTime);
                        }}
                        className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                      >
                        Reschedule
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCancel(apt)}
                        className="px-3 py-2 text-xs font-medium rounded-lg border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 whitespace-nowrap"
                      >
                        Cancel
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Reschedule Modal */}
        {rescheduleTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
            <div className="max-w-md w-full p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
              <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
                Reschedule {rescheduleTarget.appointmentCode}
              </h3>
              <div>
                <label className="block text-sm font-medium mb-1">New Date</label>
                <input
                  type="date"
                  min={new Date().toISOString().slice(0, 10)}
                  value={newDate}
                  onChange={(e) => setNewDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">New Time Slot</label>
                <select
                  value={newSlot}
                  onChange={(e) => setNewSlot(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {DEFAULT_TIME_SLOTS.map((slot) => (
                    <option key={slot} value={slot}>
                      {slot}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRescheduleTarget(null)}
                  className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={handleReschedule}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-sky-700 text-white hover:bg-sky-800"
                >
                  Save New Slot
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </PatientShell>
  );
}
