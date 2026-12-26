import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { FileUp, MailCheck, ShieldCheck } from 'lucide-react';
import { PatientShell } from './PatientShell';
import { useAuth } from '../../contexts/AuthContext';
import {
  createInvoiceForAppointment,
  getAppointmentById,
  getHospitalById,
  submitInsuranceInfo,
  updateAppointmentInsuranceChoice,
} from '../../lib/firestoreDb';
import { callAgentOrchestrator, type EmailSendResult } from '../../lib/api';
import type { AppointmentRecord, HospitalRecord } from '../../types';

function formatFriendlyError(err: unknown, fallback: string): string {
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
  if (/permission|insufficient/i.test(message)) {
    return 'Unable to save these details right now. Please sign in again and retry.';
  }
  return message;
}

export function InsuranceEligibilityPage() {
  const { appointmentId = '' } = useParams();
  const { firebaseUser } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const emailNotice = (location.state as { emailNotice?: EmailSendResult } | null)?.emailNotice;

  const [appointment, setAppointment] = useState<AppointmentRecord | null>(null);
  const [hospital, setHospital] = useState<HospitalRecord | null>(null);
  const [choice, setChoice] = useState<'none' | 'yes' | 'no'>('none');

  const [provider, setProvider] = useState('');
  const [policyNumber, setPolicyNumber] = useState('');
  const [policyholderName, setPolicyholderName] = useState('');
  const [memberId, setMemberId] = useState('');
  const [policyDetails, setPolicyDetails] = useState('');
  const [documentName, setDocumentName] = useState('');
  const [extractedSummary, setExtractedSummary] = useState('');
  const [missingFields, setMissingFields] = useState<string[]>([]);

  const [extracting, setExtracting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const apt = await getAppointmentById(appointmentId);
        setAppointment(apt);
        if (apt) {
          const hosp = await getHospitalById(apt.hospitalId);
          setHospital(hosp);
          if (hosp?.acceptedInsurance?.[0]) {
            setProvider(hosp.acceptedInsurance[0]);
          }
        }
      } catch (err) {
        setError(formatFriendlyError(err, 'Unable to load appointment insurance rules.'));
      } finally {
        setLoading(false);
      }
    })();
  }, [appointmentId]);

  const handleDocumentUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setDocumentName(file.name);
    setError(null);
    setExtracting(true);

    try {
      let imageBase64 = '';
      let imageMimeType = file.type || 'image/jpeg';
      let documentText = `Filename: ${file.name}`;

      if (file.type.startsWith('image/')) {
        imageBase64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('Could not read uploaded image.'));
          reader.readAsDataURL(file);
        });
      } else if (file.type.startsWith('text/')) {
        documentText = await file.text();
      } else {
        documentText = `Uploaded document metadata: ${file.name} (${Math.round(file.size / 1024)} KB, ${file.type || 'document'}). Note: please verify policy details manually below.`;
      }

      const res = await callAgentOrchestrator<{
        provider: string;
        policyNumber: string;
        policyholderName: string;
        memberId: string;
        policyDetails: string;
        missingFields: string[];
        extractedSummary: string;
      }>('document-intelligence-agent', 'extract_insurance_fields', {
        imageBase64,
        imageMimeType,
        documentText,
      });

      if (res.ok && res.data) {
        if (res.data.provider) setProvider(res.data.provider);
        if (res.data.policyNumber) setPolicyNumber(res.data.policyNumber);
        if (res.data.policyholderName) setPolicyholderName(res.data.policyholderName);
        if (res.data.memberId) setMemberId(res.data.memberId);
        if (res.data.policyDetails) setPolicyDetails(res.data.policyDetails);
        setExtractedSummary(res.data.extractedSummary || '');
        setMissingFields(res.data.missingFields || []);
      } else {
        setError(res.error || 'Document extraction could not run. You can fill in the fields manually.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Document processing failed.');
    } finally {
      setExtracting(false);
    }
  };

  const handleContinueWithoutInsurance = async () => {
    if (!firebaseUser || !appointment) return;
    setSubmitting(true);
    setError(null);
    try {
      await updateAppointmentInsuranceChoice(appointment.id, 'not_eligible');
      await createInvoiceForAppointment({
        patientId: firebaseUser.uid,
        appointmentId: appointment.id,
        hospitalId: appointment.hospitalId,
        hospitalName: appointment.hospitalName || hospital?.name || '',
        totalAmount: appointment.consultationFee || 0,
        underInsuranceReview: false,
        description: `Consultation with ${appointment.doctorName} (${appointment.date})`,
      });
      navigate('/patient/billing');
    } catch (err) {
      setError(formatFriendlyError(err, 'Unable to continue to billing.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitInsurance = async (e: FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !appointment) return;
    setSubmitting(true);
    setError(null);
    try {
      const detectedMissing: string[] = [];
      if (!provider.trim()) detectedMissing.push('provider');
      if (!policyNumber.trim()) detectedMissing.push('policyNumber');
      if (!policyholderName.trim()) detectedMissing.push('policyholderName');
      if (!memberId.trim()) detectedMissing.push('memberId');

      await submitInsuranceInfo({
        patientId: firebaseUser.uid,
        appointmentId: appointment.id,
        hospitalId: appointment.hospitalId,
        provider: provider.trim(),
        policyNumber: policyNumber.trim(),
        policyholderName: policyholderName.trim(),
        memberId: memberId.trim(),
        policyDetails: policyDetails.trim(),
        documentName,
        extractedSummary,
        missingFields: Array.from(new Set([...missingFields, ...detectedMissing])),
      });

      await createInvoiceForAppointment({
        patientId: firebaseUser.uid,
        appointmentId: appointment.id,
        hospitalId: appointment.hospitalId,
        hospitalName: appointment.hospitalName || hospital?.name || '',
        totalAmount: appointment.consultationFee || 0,
        underInsuranceReview: true,
        description: `Consultation with ${appointment.doctorName} (${appointment.date})`,
      });

      // Run insurance review readiness checklist agent (non-blocking)
      void callAgentOrchestrator('insurance-processing-agent', 'review_readiness', {
        submission: {
          provider: provider.trim(),
          policyNumber: policyNumber.trim(),
          policyholderName: policyholderName.trim(),
          memberId: memberId.trim(),
          policyDetails: policyDetails.trim(),
        },
        hospitalRules: {
          acceptedInsurance: hospital?.acceptedInsurance || [],
          insurancePlans: hospital?.insurancePlans || [],
          requiredDocuments: hospital?.requiredDocuments || [],
        },
      }).catch(() => null);

      navigate('/patient/billing');
    } catch (err) {
      setError(formatFriendlyError(err, 'Could not submit insurance information.'));
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <PatientShell breadcrumb="Insurance Eligibility">
        <div className="text-sm text-slate-500">Loading hospital insurance configuration...</div>
      </PatientShell>
    );
  }

  return (
    <PatientShell breadcrumb="Insurance Eligibility">
      <div className="max-w-3xl space-y-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            Explore Your Hospital&apos;s Insurance Coverage
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            {appointment ? `Appointment ${appointment.appointmentCode} · ${appointment.hospitalName}` : 'Review hospital coverage rules before billing.'}
          </p>
        </div>

        {emailNotice && (
          <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 text-sm text-emerald-900 dark:text-emerald-200 flex items-start gap-2.5">
            <MailCheck className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              <strong className="font-semibold">Appointment booked and saved in your portal.</strong>{' '}
              {emailNotice.sent
                ? 'A confirmation email has been sent to your address.'
                : 'Your appointment details are saved under My Appointments.'}
            </span>
          </div>
        )}

        {/* Hospital Insurance Information */}
        {hospital && (
          <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4 text-sm">
            <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
              <ShieldCheck className="w-4 h-4 text-teal-600 dark:text-teal-400" />
              <span>{hospital.name} — Configured Insurance Rules</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div>
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">Accepted Providers</div>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  {(hospital.acceptedInsurance || []).join(', ') || 'Verify directly with hospital desk'}
                </p>
              </div>
              <div>
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">Supported Plans</div>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  {(hospital.insurancePlans || []).join(', ') || 'Standard individual & corporate plans'}
                </p>
              </div>
              <div>
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">Eligible Services</div>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  {hospital.eligibleServices || 'Subject to insurer policy terms and pre-authorization.'}
                </p>
              </div>
              <div>
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">Coverage Conditions</div>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  {hospital.coverageConditions || 'Final eligibility requires hospital/insurer verification.'}
                </p>
              </div>
              <div>
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">Required Documents</div>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  {(hospital.requiredDocuments || []).join(', ') || 'Photo ID, Insurance E-Card, Prescription'}
                </p>
              </div>
              <div>
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">Important Exclusions</div>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  {hospital.exclusions || 'Non-medical consumables and cosmetic procedures.'}
                </p>
              </div>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
              {hospital.claimRequirements || 'Submission starts hospital review. AI cannot guarantee insurance approval.'}
            </p>
          </div>
        )}

        {/* Eligibility Question */}
        <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Are you eligible for any of the insurance options accepted by this hospital?
          </h2>
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => setChoice('yes')}
              className={`px-5 py-2.5 text-sm font-medium rounded-lg border transition-colors ${
                choice === 'yes'
                  ? 'border-sky-700 bg-sky-700 text-white'
                  : 'border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:border-sky-600'
              }`}
            >
              Yes, I am eligible
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => {
                setChoice('no');
                void handleContinueWithoutInsurance();
              }}
              className="px-5 py-2.5 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              No, I am not eligible (Continue to Billing)
            </button>
          </div>
        </div>

        {error && (
          <div className="p-4 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 text-sm text-rose-800 dark:text-rose-200">
            {error}
          </div>
        )}

        {/* Insurance Submission Form */}
        {choice === 'yes' && (
          <form
            onSubmit={handleSubmitInsurance}
            className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-5"
          >
            <div className="p-4 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60">
              <label className="flex items-center gap-3 cursor-pointer">
                <FileUp className="w-5 h-5 text-sky-700 dark:text-sky-400 shrink-0" />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-slate-900 dark:text-white">
                    {extracting ? 'Extracting details with AI...' : 'Upload insurance card or policy document'}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {documentName || 'Supports images (PNG/JPG) or text documents for AI field extraction'}
                  </div>
                </div>
                <input
                  type="file"
                  accept="image/*,.txt,.pdf"
                  onChange={handleDocumentUpload}
                  className="sr-only"
                />
              </label>
            </div>

            {extractedSummary && (
              <div className="p-4 rounded-lg bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-900 text-xs text-slate-700 dark:text-slate-300">
                <div className="font-semibold text-sky-900 dark:text-sky-200">AI Document Review Summary</div>
                <p className="mt-1">{extractedSummary}</p>
                {missingFields.length > 0 && (
                  <p className="mt-1.5 text-amber-800 dark:text-amber-300">
                    Missing / verify manually: {missingFields.join(', ')}
                  </p>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium mb-1">Insurance Provider *</label>
                <input
                  type="text"
                  required
                  value={provider}
                  onChange={(e) => setProvider(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Policy Number *</label>
                <input
                  type="text"
                  required
                  value={policyNumber}
                  onChange={(e) => setPolicyNumber(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Policyholder Name *</label>
                <input
                  type="text"
                  required
                  value={policyholderName}
                  onChange={(e) => setPolicyholderName(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Member ID *</label>
                <input
                  type="text"
                  required
                  value={memberId}
                  onChange={(e) => setMemberId(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium mb-1">Additional Policy Details</label>
              <textarea
                rows={3}
                maxLength={1000}
                value={policyDetails}
                onChange={(e) => setPolicyDetails(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400">
              Submitting these details initiates hospital staff review. AI does not independently approve claims or guarantee insurance coverage.
            </p>

            <button
              type="submit"
              disabled={submitting}
              className="px-6 py-2.5 text-sm font-semibold rounded-lg bg-sky-700 text-white hover:bg-sky-800 disabled:opacity-60 transition-colors"
            >
              {submitting ? 'Submitting for review...' : 'Submit for Staff Review & Go to Billing'}
            </button>
          </form>
        )}
      </div>
    </PatientShell>
  );
}
