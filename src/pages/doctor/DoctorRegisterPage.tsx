import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Stethoscope } from 'lucide-react';
import { DoctorShell } from './DoctorShell';
import { LocationSelect } from '../../components/LocationSelect';
import { useAuth } from '../../contexts/AuthContext';
import { APP_CONFIG, DEFAULT_TIME_SLOTS, MEDICAL_SPECIALTIES } from '../../config/brand';
import { listActiveHospitals, registerDoctor } from '../../lib/firestoreDb';
import { extractFriendlyErrorMessage } from '../../lib/logger';
import type { HospitalRecord } from '../../types';

export function DoctorRegisterPage() {
  const { firebaseUser, doctorRecord, refreshProfiles, registerDoctorWithEmail } = useAuth();
  const navigate = useNavigate();
  const [hospitals, setHospitals] = useState<HospitalRecord[]>([]);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [mobile, setMobile] = useState('');
  const [qualification, setQualification] = useState('');
  const [designation, setDesignation] = useState('Consultant Specialist');
  const [specialization, setSpecialization] = useState<string>(MEDICAL_SPECIALTIES[0]);
  const [hospitalId, setHospitalId] = useState('');
  const [state, setState] = useState('');
  const [district, setDistrict] = useState('');
  const [city, setCity] = useState('');
  const [experienceYears, setExperienceYears] = useState(5);
  const [availableDays, setAvailableDays] = useState('Mon–Sat');
  const [consultationHours, setConsultationHours] = useState('09:30 AM – 05:00 PM');
  const [consultationFee, setConsultationFee] = useState(800);
  const [registrationNumber, setRegistrationNumber] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const list = await listActiveHospitals();
        list.sort((a, b) => a.name.localeCompare(b.name));
        setHospitals(list);
        if (list.length > 0 && !hospitalId) {
          setHospitalId(list[0].id);
        }
      } catch {
        // Hospitals list can fail if unauthenticated and rules require auth — handled gracefully
      }
    })();
  }, []);

  useEffect(() => {
    if (doctorRecord) {
      setFullName(doctorRecord.fullName);
      setEmail(doctorRecord.email);
      setMobile(doctorRecord.mobile);
      setQualification(doctorRecord.qualification || '');
      setDesignation(doctorRecord.designation);
      setSpecialization(doctorRecord.specialization);
      setHospitalId(doctorRecord.hospitalId);
      setState(doctorRecord.state);
      setDistrict(doctorRecord.district);
      setCity(doctorRecord.city || '');
      setExperienceYears(doctorRecord.experienceYears);
      setAvailableDays(doctorRecord.availableDays || 'Mon–Sat');
      setConsultationHours(doctorRecord.consultationHours);
      setConsultationFee(doctorRecord.consultationFee || 800);
      setRegistrationNumber(doctorRecord.registrationNumber);
      setPhotoUrl(doctorRecord.photoUrl || '');
    } else if (firebaseUser) {
      setFullName(firebaseUser.displayName || '');
      setEmail(firebaseUser.email || '');
      setPhotoUrl(firebaseUser.photoURL || '');
    }
  }, [doctorRecord, firebaseUser]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (doctorRecord || saving) return;
    setError(null);
    setSuccess(null);

    if (!hospitalId) {
      setError('Please select a hospital to associate with.');
      return;
    }
    if (!state || !district) {
      setError('Please select state and district.');
      return;
    }
    if (!qualification.trim()) {
      setError('Please enter your medical qualifications (e.g., MBBS, MD).');
      return;
    }
    if (!firebaseUser) {
      if (password.length < 6) {
        setError('Password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    const chosenHospital = hospitals.find((h) => h.id === hospitalId);

    setSaving(true);
    try {
      const payload = {
        fullName: fullName.trim(),
        mobile: mobile.trim(),
        qualification: qualification.trim(),
        designation: designation.trim() || 'Consultant Specialist',
        specialization,
        hospitalId,
        hospitalName: chosenHospital?.name || '',
        state,
        district,
        city: city.trim(),
        experienceYears: Number(experienceYears) || 0,
        availableDays: availableDays.trim() || 'Mon–Sat',
        consultationHours: consultationHours.trim(),
        consultationFee: Number(consultationFee) || 0,
        availableSlots: [...DEFAULT_TIME_SLOTS.slice(0, 8)],
        registrationNumber: registrationNumber.trim(),
        photoUrl: photoUrl.trim(),
      };

      if (!firebaseUser) {
        const res = await registerDoctorWithEmail(email, password, payload);
        if (!res.ok) {
          setError(res.error || 'Registration failed.');
          return;
        }
        setSuccess(
          'Doctor account created and submitted for approval. An administrator must verify your credentials before you can access the Doctor Dashboard. A verification email has also been sent if configured.',
        );
      } else {
        await registerDoctor(firebaseUser.uid, {
          ...payload,
          email: email.trim().toLowerCase() || firebaseUser.email || '',
        });
        await refreshProfiles();
        setSuccess(
          'Doctor registration submitted. Your account is pending administrator approval.',
        );
      }
    } catch (err) {
      setError(extractFriendlyErrorMessage(err, 'Registration failed. Please check your details and try again.'));
    } finally {
      setSaving(false);
    }
  };

  const formContent = (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
          {doctorRecord ? 'Doctor Account Status' : 'Doctor Registration'}
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Create your individual doctor account. Hospital association and credentials must be approved by an administrator before accessing patient appointments.
        </p>
      </div>

      {doctorRecord && (
        <div
          className={`p-5 rounded-xl border text-sm ${
            doctorRecord.status === 'rejected'
              ? 'border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 text-rose-900 dark:text-rose-200'
              : doctorRecord.verified && doctorRecord.status === 'active'
                ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
                : 'border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200'
          }`}
        >
          <div className="font-semibold">
            Verification Status:{' '}
            {doctorRecord.status === 'rejected'
              ? 'Registration Rejected'
              : doctorRecord.verified && doctorRecord.status === 'active'
                ? 'Approved & Active'
                : 'Pending Administrator Approval'}
          </div>
          <p className="mt-1">
            {doctorRecord.status === 'rejected'
              ? 'Your registration was rejected by an administrator. Contact platform administration if you need to resubmit corrected credentials.'
              : doctorRecord.verified && doctorRecord.status === 'active'
                ? `Associated with ${doctorRecord.hospitalName}. Patients can now book appointments with you.`
                : 'An authorized administrator must approve your credentials in Hospital Management before patient appointments become accessible.'}
          </p>
          {doctorRecord.verified && doctorRecord.status === 'active' && (
            <button
              type="button"
              onClick={() => navigate('/doctor/appointments')}
              className="mt-3 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-700 text-white hover:bg-emerald-800"
            >
              Open My Appointments
            </button>
          )}
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 text-sm text-rose-800 dark:text-rose-200">
          {error}
        </div>
      )}
      {success && (
        <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-sm text-emerald-800 dark:text-emerald-200">
          {success}
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="p-6 sm:p-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-5"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium mb-1">Full Name *</label>
            <input
              type="text"
              required
              disabled={Boolean(doctorRecord)}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Dr. Full Name"
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:bg-slate-100 dark:disabled:bg-slate-800"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Email Address *</label>
            <input
              type="email"
              required
              autoComplete="email"
              disabled={Boolean(doctorRecord || firebaseUser)}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="doctor@hospital.com"
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:bg-slate-100 dark:disabled:bg-slate-800"
            />
          </div>

          {!firebaseUser && !doctorRecord && (
            <>
              <div>
                <label className="block text-sm font-medium mb-1">Password *</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Confirm Password *</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </>
          )}

          <div>
            <label className="block text-sm font-medium mb-1">Phone Number *</label>
            <input
              type="tel"
              required
              disabled={Boolean(doctorRecord)}
              value={mobile}
              onChange={(e) => setMobile(e.target.value)}
              placeholder="+91 98765 43210"
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:bg-slate-100 dark:disabled:bg-slate-800"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Medical Registration Number *</label>
            <input
              type="text"
              required
              disabled={Boolean(doctorRecord)}
              value={registrationNumber}
              onChange={(e) => setRegistrationNumber(e.target.value)}
              placeholder="e.g., NMC-123456"
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:bg-slate-100 dark:disabled:bg-slate-800"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Qualifications *</label>
            <input
              type="text"
              required
              disabled={Boolean(doctorRecord)}
              value={qualification}
              onChange={(e) => setQualification(e.target.value)}
              placeholder="e.g., MBBS, MD (Cardiology)"
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:bg-slate-100 dark:disabled:bg-slate-800"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Specialization *</label>
            <select
              disabled={Boolean(doctorRecord)}
              value={specialization}
              onChange={(e) => setSpecialization(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:bg-slate-100 dark:disabled:bg-slate-800"
            >
              {MEDICAL_SPECIALTIES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium mb-1">Hospital Name *</label>
          <select
            required
            disabled={Boolean(doctorRecord)}
            value={hospitalId}
            onChange={(e) => setHospitalId(e.target.value)}
            className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:bg-slate-100 dark:disabled:bg-slate-800"
          >
            <option value="">Select hospital</option>
            {hospitals.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name} ({h.district}, {h.state})
              </option>
            ))}
          </select>
        </div>

        <LocationSelect
          state={state}
          district={district}
          onStateChange={setState}
          onDistrictChange={setDistrict}
          required
        />

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-sm font-medium mb-1">Years of Experience *</label>
            <input
              type="number"
              min={0}
              max={80}
              required
              disabled={Boolean(doctorRecord)}
              value={experienceYears}
              onChange={(e) => setExperienceYears(Number(e.target.value))}
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:bg-slate-100 dark:disabled:bg-slate-800"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Designation</label>
            <input
              type="text"
              disabled={Boolean(doctorRecord)}
              value={designation}
              onChange={(e) => setDesignation(e.target.value)}
              placeholder="Consultant Specialist"
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:bg-slate-100 dark:disabled:bg-slate-800"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Consultation Fee (INR)</label>
            <input
              type="number"
              min={0}
              disabled={Boolean(doctorRecord)}
              value={consultationFee}
              onChange={(e) => setConsultationFee(Number(e.target.value))}
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:bg-slate-100 dark:disabled:bg-slate-800"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-sm font-medium mb-1">City</label>
            <input
              type="text"
              disabled={Boolean(doctorRecord)}
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:bg-slate-100 dark:disabled:bg-slate-800"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Available Days</label>
            <input
              type="text"
              disabled={Boolean(doctorRecord)}
              value={availableDays}
              onChange={(e) => setAvailableDays(e.target.value)}
              placeholder="Mon–Sat"
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:bg-slate-100 dark:disabled:bg-slate-800"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Consultation Timings *</label>
            <input
              type="text"
              required
              disabled={Boolean(doctorRecord)}
              value={consultationHours}
              onChange={(e) => setConsultationHours(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:bg-slate-100 dark:disabled:bg-slate-800"
            />
          </div>
        </div>

        {!doctorRecord && (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="px-6 py-2.5 text-sm font-semibold rounded-lg bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-60"
            >
              {saving ? 'Submitting...' : 'Register Doctor Account'}
            </button>
            {!firebaseUser && (
              <Link to="/doctor/login" className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline">
                Already registered? Sign In
              </Link>
            )}
          </div>
        )}
      </form>
    </div>
  );

  // If signed in, render inside DoctorShell; otherwise render clean public registration layout
  if (firebaseUser) {
    return <DoctorShell breadcrumb="Doctor Registration">{formContent}</DoctorShell>;
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="h-16 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="max-w-5xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4">
          <Link to="/" className="inline-flex items-center gap-2 text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
            <Stethoscope className="w-5 h-5 text-teal-700 dark:text-teal-400" />
            <span>{APP_CONFIG.name}</span>
          </Link>
          <Link
            to="/doctor/login"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Doctor Sign In</span>
          </Link>
        </div>
      </header>
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-10 flex justify-center">
        {formContent}
      </main>
    </div>
  );
}
