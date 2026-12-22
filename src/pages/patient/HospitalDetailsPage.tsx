import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Calendar, Clock, ExternalLink, Mail, MapPin, Phone, ShieldCheck, X } from 'lucide-react';
import { PatientShell } from './PatientShell';
import { SafeImage } from '../../components/SafeImage';
import {
  getHospitalById,
  listAllVerifiedDoctorProfiles,
  listHospitalDoctorLinksByHospital,
  listVerifiedDoctorsByHospital,
} from '../../lib/firestoreDb';
import { formatINR } from '../../lib/exporters';
import type { DoctorProfileRecord, HospitalRecord } from '../../types';

function isSafeExternalUrl(url?: string): boolean {
  if (!url) return false;
  return /^https?:\/\//i.test(url.trim());
}

export function HospitalDetailsPage() {
  const { hospitalId = '' } = useParams();
  const [hospital, setHospital] = useState<HospitalRecord | null>(null);
  const [doctors, setDoctors] = useState<DoctorProfileRecord[]>([]);
  const [specFilter, setSpecFilter] = useState('');
  const [selectedDoctor, setSelectedDoctor] = useState<DoctorProfileRecord | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const [hosp, docs, links] = await Promise.all([
          getHospitalById(hospitalId),
          listVerifiedDoctorsByHospital(hospitalId),
          listHospitalDoctorLinksByHospital(hospitalId),
        ]);
        if (!hosp || hosp.status !== 'active') {
          setHospital(null);
          setDoctors([]);
          return;
        }
        setHospital(hosp);

        const merged = new Map<string, DoctorProfileRecord>();
        for (const d of docs) {
          if (d.verified && d.status === 'active') {
            merged.set(d.doctorId || d.id, d);
          }
        }
        const missingLinkedIds = links
          .filter((l) => l.status === 'active' && !merged.has(l.doctorId))
          .map((l) => l.doctorId);

        if (missingLinkedIds.length > 0) {
          const missingSet = new Set(missingLinkedIds);
          const allDocs = await listAllVerifiedDoctorProfiles();
          for (const d of allDocs) {
            const key = d.doctorId || d.id;
            if (d.verified && d.status === 'active' && (missingSet.has(key) || missingSet.has(d.id))) {
              merged.set(key, d);
            }
          }
        }

        setDoctors(Array.from(merged.values()));
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    })();
  }, [hospitalId]);

  const availableSpecializations = useMemo(
    () => Array.from(new Set(doctors.map((d) => d.specialization).filter(Boolean))).sort(),
    [doctors],
  );

  const filteredDoctors = useMemo(() => {
    if (!specFilter) return doctors;
    return doctors.filter((d) => d.specialization === specFilter);
  }, [doctors, specFilter]);

  if (loading) {
    return (
      <PatientShell breadcrumb="Hospital Details">
        <div className="text-sm text-slate-500">Loading hospital details...</div>
      </PatientShell>
    );
  }

  if (!hospital) {
    return (
      <PatientShell breadcrumb="Hospital Details">
        <div className="p-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <p className="text-sm text-slate-700 dark:text-slate-300">Hospital not found or currently inactive.</p>
          <Link to="/patient/find-hospital" className="mt-4 inline-flex text-sm text-sky-700 dark:text-sky-400 hover:underline">
            Back to Find a Hospital
          </Link>
        </div>
      </PatientShell>
    );
  }

  const websiteOk = isSafeExternalUrl(hospital.website);

  return (
    <PatientShell breadcrumb={hospital.name}>
      <div className="space-y-8">
        <Link
          to="/patient/find-hospital"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to search results</span>
        </Link>

        {/* Hospital Hero */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-5 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 min-h-[240px]">
            <SafeImage
              src={hospital.photoUrl}
              alt={hospital.name}
              className="w-full h-full object-cover"
              fallbackLabel={hospital.name}
            />
          </div>
          <div className="lg:col-span-7 p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col justify-center">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {hospital.isDemoData ? 'DEMO DATA · ' : hospital.verified ? 'Verified · ' : ''}
              {hospital.hospitalType || 'Multi-Speciality'} · {hospital.hospitalCode} · {hospital.district}, {hospital.state}
              {hospital.pinCode ? ` - ${hospital.pinCode}` : ''}
            </div>
            <h1 className="mt-1.5 text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
              {hospital.name}
            </h1>
            <div className="mt-4 space-y-2 text-sm text-slate-600 dark:text-slate-300">
              <div className="flex items-start gap-2">
                <MapPin className="w-4 h-4 shrink-0 mt-0.5 text-sky-700 dark:text-sky-400" />
                <span>
                  {hospital.address}
                  {hospital.pinCode && !hospital.address.includes(hospital.pinCode) ? `, PIN ${hospital.pinCode}` : ''}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 shrink-0 text-sky-700 dark:text-sky-400" />
                <span>{hospital.workingHours}</span>
              </div>
              <div className="flex flex-wrap items-center gap-5">
                <span className="flex items-center gap-2">
                  <Phone className="w-4 h-4 text-sky-700 dark:text-sky-400" />
                  {hospital.phone}
                </span>
                <span className="flex items-center gap-2">
                  <Mail className="w-4 h-4 text-sky-700 dark:text-sky-400" />
                  {hospital.email}
                </span>
              </div>
              {websiteOk && hospital.website && (
                <div>
                  <a
                    href={hospital.website}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-sm text-sky-700 dark:text-sky-400 hover:underline"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>{hospital.website}</span>
                  </a>
                </div>
              )}
            </div>

            <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <div className="font-semibold text-slate-800 dark:text-slate-200">Departments / Specialties</div>
                <p className="mt-1 text-slate-600 dark:text-slate-400">
                  {(hospital.departments?.length ? hospital.departments : hospital.specialties).join(', ')}
                </p>
              </div>
              <div>
                <div className="font-semibold text-slate-800 dark:text-slate-200">Facilities</div>
                <p className="mt-1 text-slate-600 dark:text-slate-400">
                  {(hospital.facilities || []).join(', ') || 'Standard outpatient care'}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Accepted Insurance Summary */}
        <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
            <ShieldCheck className="w-4 h-4 text-teal-600 dark:text-teal-400" />
            <span>Configured Insurance Providers</span>
          </div>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            {(hospital.acceptedInsurance || []).length > 0
              ? hospital.acceptedInsurance.join(' · ')
              : 'Contact hospital desk for accepted insurers.'}
          </p>
        </div>

        {/* Doctors Associated With This Hospital */}
        <div>
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h2 className="text-xl font-semibold text-slate-900 dark:text-white">
                Available Doctors ({filteredDoctors.length})
              </h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                Showing doctors currently assigned to {hospital.name}.
              </p>
            </div>
            {availableSpecializations.length > 0 && (
              <div className="w-full sm:w-64">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Filter by Specialization
                </label>
                <select
                  value={specFilter}
                  onChange={(e) => setSpecFilter(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                >
                  <option value="">All Specializations ({doctors.length})</option>
                  {availableSpecializations.map((sp) => (
                    <option key={sp} value={sp}>
                      {sp}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {filteredDoctors.length === 0 ? (
            <div className="mt-4 p-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm text-slate-600 dark:text-slate-400">
              {specFilter
                ? `No doctors found for ${specFilter} at this hospital.`
                : 'No doctors are currently assigned to this hospital.'}
            </div>
          ) : (
            <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-5">
              {filteredDoctors.map((doc) => (
                <div
                  key={doc.id}
                  className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex gap-4"
                >
                  <div className="w-20 h-20 rounded-xl overflow-hidden shrink-0 border border-slate-200 dark:border-slate-700">
                    <SafeImage
                      src={doc.photoUrl}
                      alt={doc.fullName}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-xs text-teal-700 dark:text-teal-400 font-medium">
                      {doc.specialization}
                      {doc.experienceYears ? ` · ${doc.experienceYears} yrs exp.` : ''}
                      {doc.isDemoData ? ' · DEMO DATA' : ''}
                    </div>
                    <h3 className="mt-0.5 text-base font-semibold text-slate-900 dark:text-white truncate">
                      {doc.fullName}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      {doc.qualification ? `${doc.qualification} · ` : ''}
                      {doc.designation}
                    </p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 truncate">
                      {doc.hospitalName || hospital.name}
                    </p>
                    <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {doc.availableDays ? `${doc.availableDays} · ` : ''}
                        {doc.consultationHours}
                      </span>
                    </p>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-white tabular-nums">
                        {doc.consultationFee ? formatINR(doc.consultationFee) : 'Fee on request'}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedDoctor(doc)}
                          className="px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                        >
                          View Profile
                        </button>
                        <Link
                          to={`/patient/book/${hospital.id}/${doc.doctorId}`}
                          className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-sky-700 text-white hover:bg-sky-800 transition-colors whitespace-nowrap"
                        >
                          Book Appointment
                        </Link>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Doctor Profile Modal */}
        {selectedDoctor && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
            <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-4">
                  <div className="w-16 h-16 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 shrink-0">
                    <SafeImage
                      src={selectedDoctor.photoUrl}
                      alt={selectedDoctor.fullName}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div>
                    <div className="text-xs font-medium text-teal-700 dark:text-teal-400">
                      {selectedDoctor.specialization}
                      {selectedDoctor.isDemoData ? ' · DEMO DATA' : ' · Verified'}
                    </div>
                    <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                      {selectedDoctor.fullName}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      {selectedDoctor.qualification || selectedDoctor.designation}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedDoctor(null)}
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                  aria-label="Close doctor profile"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs border-t border-b border-slate-100 dark:border-slate-800 py-4">
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Hospital</div>
                  <div className="mt-0.5 font-medium text-slate-900 dark:text-white">
                    {selectedDoctor.hospitalName || hospital.name}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Designation</div>
                  <div className="mt-0.5 font-medium text-slate-900 dark:text-white">
                    {selectedDoctor.designation}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Experience</div>
                  <div className="mt-0.5 font-medium text-slate-900 dark:text-white">
                    {selectedDoctor.experienceYears ?? 0} years
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Consultation Fee</div>
                  <div className="mt-0.5 font-medium text-slate-900 dark:text-white tabular-nums">
                    {selectedDoctor.consultationFee ? formatINR(selectedDoctor.consultationFee) : 'Fee on request'}
                  </div>
                </div>
                <div className="col-span-2">
                  <div className="text-slate-500 dark:text-slate-400">Availability</div>
                  <div className="mt-0.5 font-medium text-slate-900 dark:text-white">
                    {selectedDoctor.availableDays ? `${selectedDoctor.availableDays} · ` : ''}
                    {selectedDoctor.consultationHours}
                  </div>
                </div>
              </div>

              {selectedDoctor.isDemoData && (
                <p className="text-[11px] text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-lg p-3">
                  This record is clearly labeled DEMO DATA for project demonstration. It does not represent a real verified medical license or credential.
                </p>
              )}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedDoctor(null)}
                  className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                >
                  Close
                </button>
                <Link
                  to={`/patient/book/${hospital.id}/${selectedDoctor.doctorId}`}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-sky-700 text-white hover:bg-sky-800"
                >
                  Book Appointment
                </Link>
              </div>
            </div>
          </div>
        )}
      </div>
    </PatientShell>
  );
}
