import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CalendarDays } from 'lucide-react';
import { PatientShell } from './PatientShell';
import { useAuth } from '../../contexts/AuthContext';
import { DEFAULT_TIME_SLOTS } from '../../config/brand';
import {
  bookAppointmentAtomic,
  createNotification,
  getHospitalById,
  listBookedSlots,
  listVerifiedDoctorsByHospital,
} from '../../lib/firestoreDb';
import { callAgentOrchestrator, sendAppointmentEmail } from '../../lib/api';
import { formatINR } from '../../lib/exporters';
import type { DoctorProfileRecord, HospitalRecord, UrgencyFlag } from '../../types';

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function formatBookingError(err: unknown): string {
  const fallback = 'Unable to complete your appointment booking. Please try again.';
  if (!(err instanceof Error) || !err.message) return fallback;
  let message = err.message;
  try {
    const parsed = JSON.parse(err.message) as { error?: string };
    if (typeof parsed.error === 'string' && parsed.error.trim()) {
      message = parsed.error.trim();
    }
  } catch {
    // Plain error message
  }
  if (/just been booked/i.test(message)) return message;
  if (/permission|insufficient/i.test(message)) {
    return 'Unable to reserve this time slot right now. Please refresh the page or pick another available slot.';
  }
  return message;
}

export function BookAppointmentPage() {
  const { hospitalId = '', doctorId = '' } = useParams();
  const { firebaseUser, patientProfile } = useAuth();
  const navigate = useNavigate();

  const [hospital, setHospital] = useState<HospitalRecord | null>(null);
  const [doctor, setDoctor] = useState<DoctorProfileRecord | null>(null);
  const [date, setDate] = useState(getTodayIso());
  const [bookedSlots, setBookedSlots] = useState<string[]>([]);
  const [selectedSlot, setSelectedSlot] = useState('');
  const [consultationType, setConsultationType] = useState<'In-Person' | 'Teleconsultation'>('In-Person');
  const [visitNotes, setVisitNotes] = useState('');

  const [loading, setLoading] = useState(true);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const [hosp, docs] = await Promise.all([
          getHospitalById(hospitalId),
          listVerifiedDoctorsByHospital(hospitalId),
        ]);
        setHospital(hosp);
        setDoctor(docs.find((d) => d.doctorId === doctorId || d.id === doctorId) || null);
      } catch (err) {
        setError(formatBookingError(err));
      } finally {
        setLoading(false);
      }
    })();
  }, [hospitalId, doctorId]);

  useEffect(() => {
    if (!doctor || !date) return;
    (async () => {
      setLoadingSlots(true);
      setSelectedSlot('');
      try {
        const occupied = await listBookedSlots(doctor.doctorId, date);
        setBookedSlots(occupied);
      } catch {
        setBookedSlots([]);
      } finally {
        setLoadingSlots(false);
      }
    })();
  }, [doctor, date]);

  const handleConfirm = async (e: FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !hospital || !doctor) return;
    if (!selectedSlot) {
      setError('Please choose an available time slot.');
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const cleanNotes = visitNotes.trim();

      // Optional AI decision-support summary for the doctor
      let aiSummary = '';
      let aiUrgencyFlag: UrgencyFlag = 'unassessed';
      let aiUrgencyReason = '';
      if (cleanNotes) {
        const res = await callAgentOrchestrator<{
          summary: string;
          urgencyFlag: UrgencyFlag;
          reason: string;
        }>('appointment-management-agent', 'prepare_appointment_summary', {
          patientName: patientProfile?.fullName || firebaseUser.displayName || 'Patient',
          doctorSpecialization: doctor.specialization,
          symptoms: cleanNotes,
        }).catch(() => null);
        if (res?.ok && res.data) {
          aiSummary = res.data.summary;
          aiUrgencyFlag = res.data.urgencyFlag;
          aiUrgencyReason = res.data.reason;
        }
      }

      const appointment = await bookAppointmentAtomic({
        patientId: firebaseUser.uid,
        patientCode: patientProfile?.patientCode,
        patientName: patientProfile?.fullName || firebaseUser.displayName || 'Patient',
        hospitalId: hospital.id,
        hospitalName: hospital.name,
        doctorId: doctor.doctorId,
        doctorName: doctor.fullName,
        doctorSpecialization: doctor.specialization,
        date,
        slotTime: selectedSlot,
        consultationType,
        consultationFee: doctor.consultationFee || 0,
        symptoms: cleanNotes,
        selectedSymptoms: [],
        aiSummary,
        aiUrgencyFlag,
        aiUrgencyReason,
        skipPatientNotification: true,
      });

      const recipientEmail = (firebaseUser.email || patientProfile?.email || '').trim();
      const emailRes = recipientEmail
        ? await sendAppointmentEmail({
            to: recipientEmail,
            subject: `Appointment Confirmation (${appointment.appointmentCode}) — ${hospital.name}`,
            body: [
              `Hello ${appointment.patientName},`,
              '',
              'Your appointment request has been received and is pending hospital confirmation.',
              '',
              `Appointment ID: ${appointment.appointmentCode}`,
              `Hospital: ${hospital.name}`,
              `Doctor: ${doctor.fullName} (${doctor.specialization})`,
              `Date: ${date}`,
              `Time Slot: ${selectedSlot}`,
              `Consultation Type: ${consultationType}`,
              doctor.consultationFee ? `Consultation Fee: ${formatINR(doctor.consultationFee)}` : '',
              cleanNotes ? `Notes: ${cleanNotes}` : '',
              '',
              '— Healora AI',
            ]
              .filter(Boolean)
              .join('\n'),
          }).catch(() => ({
            ok: false,
            sent: false,
            emailStatus: 'failed' as const,
            message: '',
          }))
        : {
            ok: false,
            sent: false,
            emailStatus: 'not_configured' as const,
            message: '',
          };

      await createNotification({
        recipientId: firebaseUser.uid,
        recipientRole: 'patient',
        title: 'Appointment Requested',
        message: `Your appointment (${appointment.appointmentCode}) with ${doctor.fullName} on ${date} at ${selectedSlot} is confirmed as pending hospital review.`.slice(0, 800),
        type: 'appointment_booked',
        emailStatus: emailRes.emailStatus,
      }).catch((notifErr) => console.warn('Notification create warning:', notifErr));

      navigate(`/patient/insurance/${appointment.id}`, {
        state: { emailNotice: emailRes },
      });
    } catch (err) {
      setError(formatBookingError(err));
      // Refresh occupied slots after conflict
      if (doctor) {
        const occupied = await listBookedSlots(doctor.doctorId, date).catch(() => []);
        setBookedSlots(occupied);
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <PatientShell breadcrumb="Book Appointment">
        <div className="text-sm text-slate-500">Loading doctor schedule...</div>
      </PatientShell>
    );
  }

  if (!hospital || !doctor) {
    return (
      <PatientShell breadcrumb="Book Appointment">
        <div className="p-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <p className="text-sm text-slate-700 dark:text-slate-300">Hospital or verified doctor not found.</p>
          <Link to="/patient/find-hospital" className="mt-4 inline-flex text-sm text-sky-700 dark:text-sky-400 hover:underline">
            Return to Find a Hospital
          </Link>
        </div>
      </PatientShell>
    );
  }

  const slotList = doctor.availableSlots?.length ? doctor.availableSlots : [...DEFAULT_TIME_SLOTS];

  return (
    <PatientShell breadcrumb="Book Appointment">
      <div className="max-w-3xl space-y-6">
        <Link
          to={`/patient/hospital/${hospital.id}`}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to {hospital.name}</span>
        </Link>

        <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-teal-700 dark:text-teal-400 font-medium">{doctor.specialization}</div>
          <h1 className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
            Book with {doctor.fullName}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {hospital.name} · {doctor.consultationHours} ·{' '}
            <span className="font-medium tabular-nums">
              {doctor.consultationFee ? formatINR(doctor.consultationFee) : 'Fee configured at desk'}
            </span>
          </p>
        </div>

        {error && (
          <div className="p-4 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 text-sm text-rose-800 dark:text-rose-200">
            {error}
          </div>
        )}

        <form
          onSubmit={handleConfirm}
          className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-6"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Appointment Date <span className="text-rose-600">*</span>
              </label>
              <input
                type="date"
                required
                min={getTodayIso()}
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-600"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Consultation Type
              </label>
              <select
                value={consultationType}
                onChange={(e) => setConsultationType(e.target.value as 'In-Person' | 'Teleconsultation')}
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-600"
              >
                <option value="In-Person">In-Person Visit</option>
                <option value="Teleconsultation">Teleconsultation</option>
              </select>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-sm font-medium text-slate-700 dark:text-slate-300">
                Available Time Slots ({loadingSlots ? 'checking database...' : 'live from database'})
              </label>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Booked slots are locked automatically
              </span>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
              {slotList.map((slot) => {
                const isBooked = bookedSlots.includes(slot);
                const active = selectedSlot === slot;
                return (
                  <button
                    key={slot}
                    type="button"
                    disabled={isBooked || loadingSlots}
                    onClick={() => setSelectedSlot(slot)}
                    className={`px-3 py-2.5 text-xs font-medium rounded-lg border transition-colors tabular-nums whitespace-nowrap ${
                      isBooked
                        ? 'border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800/50 text-slate-400 line-through cursor-not-allowed'
                        : active
                        ? 'border-sky-700 bg-sky-700 text-white'
                        : 'border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:border-sky-600'
                    }`}
                  >
                    {slot}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Reason for Visit / Notes (Optional)
            </label>
            <textarea
              rows={3}
              maxLength={1500}
              value={visitNotes}
              onChange={(e) => setVisitNotes(e.target.value)}
              placeholder="Optional administrative or visit details for your doctor."
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-600"
            />
          </div>

          <button
            type="submit"
            disabled={submitting || !selectedSlot}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold rounded-lg bg-sky-700 text-white hover:bg-sky-800 disabled:opacity-60 transition-colors"
          >
            <CalendarDays className="w-4 h-4" />
            <span>{submitting ? 'Confirming slot...' : 'Confirm Appointment'}</span>
          </button>
        </form>
      </div>
    </PatientShell>
  );
}
