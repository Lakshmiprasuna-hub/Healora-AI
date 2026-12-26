import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { PatientShell } from './PatientShell';
import { LocationSelect } from '../../components/LocationSelect';
import { useAuth } from '../../contexts/AuthContext';
import { savePatientProfile } from '../../lib/firestoreDb';
import { callAgentOrchestrator } from '../../lib/api';
import { extractFriendlyErrorMessage } from '../../lib/logger';

export function PatientRegisterPage() {
  const { firebaseUser, patientProfile, refreshProfiles, resendVerificationEmail, reloadFirebaseUser } = useAuth();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState('');
  const [dob, setDob] = useState('');
  const [gender, setGender] = useState<'Female' | 'Male' | 'Non-binary' | 'Prefer not to say' | ''>('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [state, setState] = useState('');
  const [district, setDistrict] = useState('');
  const [city, setCity] = useState('');
  const [address, setAddress] = useState('');
  const [emergencyContact, setEmergencyContact] = useState('');
  const [medicalNotes, setMedicalNotes] = useState('');

  const [saving, setSaving] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (patientProfile) {
      setFullName(patientProfile.fullName || '');
      setDob(patientProfile.dob || '');
      setGender(patientProfile.gender || '');
      setMobile(patientProfile.mobile || '');
      setEmail(patientProfile.email || '');
      setState(patientProfile.state || '');
      setDistrict(patientProfile.district || '');
      setCity(patientProfile.city || '');
      setAddress(patientProfile.address || '');
      setEmergencyContact(patientProfile.emergencyContact || '');
      setMedicalNotes(patientProfile.medicalNotes || '');
    } else if (firebaseUser) {
      setFullName(firebaseUser.displayName || '');
      setEmail(firebaseUser.email || '');
    }
  }, [patientProfile, firebaseUser]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setError(null);
    setSuccessMsg(null);

    if (mobile.trim().length < 7) {
      setError('Please enter a valid mobile number.');
      return;
    }
    if (!state || !district) {
      setError('Please select both your state / union territory and district.');
      return;
    }

    setSaving(true);
    try {
      const saved = await savePatientProfile(
        firebaseUser.uid,
        {
          fullName,
          dob,
          gender,
          mobile,
          email: email || firebaseUser.email || '',
          state,
          district,
          city,
          address,
          emergencyContact,
          medicalNotes,
          selectedSymptoms: [],
        },
        patientProfile,
      );
      await refreshProfiles();

      // Trigger Patient Registration Agent non-blocking
      const agentRes = await callAgentOrchestrator<{ welcomeMessage?: string }>(
        'patient-registration-agent',
        patientProfile ? 'profile_updated' : 'patient_registered',
        {
          patient: {
            patientCode: saved.patientCode,
            state: saved.state,
            district: saved.district,
          },
        },
      ).catch(() => null);

      const note = agentRes?.ok && agentRes.data?.welcomeMessage
        ? agentRes.data.welcomeMessage
        : 'Profile saved securely. Redirecting to Find a Hospital...';
      setSuccessMsg(note);

      if (!patientProfile) {
        setTimeout(() => navigate('/patient/find-hospital'), 900);
      }
    } catch (err) {
      setError(extractFriendlyErrorMessage(err, 'Could not save registration details.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <PatientShell breadcrumb="Patient Registration">
      <div className="max-w-3xl">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
          {patientProfile ? 'Update Patient Profile' : 'Patient Registration'}
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          {patientProfile
            ? `Registered Patient ID: ${patientProfile.patientCode}. Keep your contact and emergency details current.`
            : 'Complete your patient profile to search hospitals, receive specialist navigation, and book appointments.'}
        </p>

        {firebaseUser && !firebaseUser.emailVerified && (
          <div className="mt-5 p-4 rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 text-sm text-amber-900 dark:text-amber-200 space-y-2">
            <p>
              Please verify your email address ({firebaseUser.email}) using the link we sent you before saving your patient profile or booking appointments.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={verifying}
                onClick={async () => {
                  setVerifying(true);
                  setError(null);
                  const res = await resendVerificationEmail();
                  if (res.ok) setSuccessMsg(res.message);
                  else setError(res.message);
                  setVerifying(false);
                }}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-amber-300 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-amber-900/40"
              >
                Resend Verification Email
              </button>
              <button
                type="button"
                disabled={verifying}
                onClick={async () => {
                  setVerifying(true);
                  const verified = await reloadFirebaseUser();
                  if (verified) setSuccessMsg('Email verified. You can now save your profile.');
                  else setError('Your email is not verified yet. Please click the link in your inbox and try again.');
                  setVerifying(false);
                }}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-amber-700 text-white hover:bg-amber-800"
              >
                I&apos;ve Verified — Refresh
              </button>
            </div>
          </div>
        )}

        {error && (
          <div className="mt-5 p-4 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 text-sm text-rose-800 dark:text-rose-200">
            {error}
          </div>
        )}
        {successMsg && (
          <div className="mt-5 p-4 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-sm text-emerald-800 dark:text-emerald-200">
            {successMsg}
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          className="mt-6 p-6 sm:p-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-5"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Full Name <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-600"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Date of Birth <span className="text-rose-600">*</span>
              </label>
              <input
                type="date"
                required
                value={dob}
                onChange={(e) => setDob(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Gender (optional)
              </label>
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value as typeof gender)}
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-600"
              >
                <option value="">Prefer not to specify</option>
                <option value="Female">Female</option>
                <option value="Male">Male</option>
                <option value="Non-binary">Non-binary</option>
                <option value="Prefer not to say">Prefer not to say</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Mobile Number <span className="text-rose-600">*</span>
              </label>
              <input
                type="tel"
                required
                maxLength={24}
                placeholder="+91 98765 43210"
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-600"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Email Address <span className="text-rose-600">*</span>
              </label>
              <input
                type="email"
                required
                disabled={Boolean(patientProfile)}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:bg-slate-100 dark:disabled:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-600"
              />
            </div>
          </div>

          <LocationSelect
            state={state}
            district={district}
            onStateChange={setState}
            onDistrictChange={setDistrict}
            required
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                City or Locality
              </label>
              <input
                type="text"
                maxLength={100}
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-600"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Emergency Contact <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                required
                maxLength={160}
                placeholder="Name and phone number"
                value={emergencyContact}
                onChange={(e) => setEmergencyContact(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Full Address <span className="text-rose-600">*</span>
            </label>
            <textarea
              required
              rows={2}
              maxLength={400}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-600"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Optional Relevant Medical Information
            </label>
            <textarea
              rows={3}
              maxLength={1500}
              placeholder="Known allergies, ongoing medications, or accessibility needs (do not enter emergency details here)."
              value={medicalNotes}
              onChange={(e) => setMedicalNotes(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-600"
            />
          </div>

          <div className="pt-2 flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={saving}
              className="px-6 py-2.5 text-sm font-semibold rounded-lg bg-sky-700 text-white hover:bg-sky-800 disabled:opacity-60 transition-colors"
            >
              {saving ? 'Saving...' : patientProfile ? 'Save Profile Changes' : 'Complete Registration & Find Care'}
            </button>
            {patientProfile && (
              <button
                type="button"
                onClick={() => navigate('/patient/find-hospital')}
                className="px-5 py-2.5 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                Go to Find a Hospital
              </button>
            )}
          </div>
        </form>
      </div>
    </PatientShell>
  );
}
