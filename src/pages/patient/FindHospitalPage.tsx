import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Clock, ExternalLink, MapPin, Phone, Search, Stethoscope } from 'lucide-react';
import { PatientShell } from './PatientShell';
import { SafeImage } from '../../components/SafeImage';
import { APP_CONFIG, MEDICAL_SPECIALTIES } from '../../config/brand';
import { HOSPITAL_TYPES } from '../../data/indiaCatalogExpansion';
import { STATE_NAMES, UT_NAMES, getDistrictsForRegion } from '../../data/indianLocations';
import {
  listActiveDistrictsByState,
  listActiveHospitalDoctorLinks,
  listActiveHospitals,
  listActiveSpecialties,
  listActiveStates,
  listAllVerifiedDoctorProfiles,
} from '../../lib/firestoreDb';
import { callAgentOrchestrator } from '../../lib/api';
import type {
  DistrictRecord,
  DoctorProfileRecord,
  HospitalDoctorLinkRecord,
  HospitalRecord,
  HospitalType,
  SpecialtyRecord,
  StateRecord,
} from '../../types';

function isSafeExternalUrl(url?: string): boolean {
  if (!url) return false;
  return /^https?:\/\//i.test(url.trim());
}

const HOSPITAL_FALLBACK_IMAGES = [
  APP_CONFIG.assets.hospitalAtrium,
  APP_CONFIG.assets.hospitalCardiac,
  APP_CONFIG.assets.hospitalDiagnostic,
  APP_CONFIG.assets.hospitalDental,
  APP_CONFIG.assets.hospitalSkinEye,
];

function getHospitalFallbackImage(hospital: HospitalRecord): string {
  const lower = `${hospital.name} ${(hospital.specialties || []).join(' ')}`.toLowerCase();
  if (/dental|smile|oral/.test(lower)) return APP_CONFIG.assets.hospitalDental;
  if (/eye|cornea|skin|derma|ophthalm/.test(lower)) return APP_CONFIG.assets.hospitalSkinEye;
  if (/cardiac|heart/.test(lower)) return APP_CONFIG.assets.hospitalCardiac;
  if (/diagnostic|lab|imaging/.test(lower)) return APP_CONFIG.assets.hospitalDiagnostic;
  let hash = 0;
  for (let i = 0; i < hospital.id.length; i++) {
    hash = (hash + hospital.id.charCodeAt(i)) % HOSPITAL_FALLBACK_IMAGES.length;
  }
  return HOSPITAL_FALLBACK_IMAGES[hash];
}

export function FindHospitalPage() {
  const [state, setState] = useState('');
  const [district, setDistrict] = useState('');
  const [city, setCity] = useState('');
  const [hospitalType, setHospitalType] = useState<HospitalType | ''>('');
  const [specialization, setSpecialization] = useState('');

  const [allHospitals, setAllHospitals] = useState<HospitalRecord[]>([]);
  const [doctors, setDoctors] = useState<DoctorProfileRecord[]>([]);
  const [dbStates, setDbStates] = useState<StateRecord[]>([]);
  const [dbDistricts, setDbDistricts] = useState<DistrictRecord[]>([]);
  const [loadingDistricts, setLoadingDistricts] = useState(false);
  const [dbSpecialties, setDbSpecialties] = useState<SpecialtyRecord[]>([]);
  const [hospitalLinks, setHospitalLinks] = useState<HospitalDoctorLinkRecord[]>([]);

  const [rankNotes, setRankNotes] = useState<Record<string, string[]>>({});
  const [searchError, setSearchError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);

  const [loadingData, setLoadingData] = useState(true);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    (async () => {
      setLoadingData(true);
      try {
        const [hosps, docs, stRows, spRows, links] = await Promise.all([
          listActiveHospitals(),
          listAllVerifiedDoctorProfiles(),
          listActiveStates(),
          listActiveSpecialties(),
          listActiveHospitalDoctorLinks(),
        ]);
        setAllHospitals(hosps);
        setDoctors(docs);
        setDbStates(stRows);
        setDbSpecialties(spRows);
        setHospitalLinks(links);
      } catch (err) {
        console.error(err);
      } finally {
        setLoadingData(false);
      }
    })();
  }, []);

  useEffect(() => {
    if (!state) {
      setDbDistricts([]);
      return;
    }
    let cancelled = false;
    setLoadingDistricts(true);
    (async () => {
      try {
        const rows = await listActiveDistrictsByState(state);
        if (!cancelled) setDbDistricts(rows);
      } catch {
        if (!cancelled) setDbDistricts([]);
      } finally {
        if (!cancelled) setLoadingDistricts(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [state]);

  const stateOptions = useMemo(() => {
    if (dbStates.length > 0) {
      return {
        states: dbStates.filter((s) => s.type === 'state').map((s) => s.name),
        uts: dbStates.filter((s) => s.type === 'union_territory').map((s) => s.name),
      };
    }
    return { states: STATE_NAMES, uts: UT_NAMES };
  }, [dbStates]);

  const districtOptions = useMemo(() => {
    if (!state) return [];
    if (dbDistricts.length > 0) {
      return dbDistricts.map((d) => d.name);
    }
    return getDistrictsForRegion(state);
  }, [state, dbDistricts]);

  const specialtyOptions = useMemo(() => {
    if (dbSpecialties.length > 0) {
      return dbSpecialties.map((s) => s.name);
    }
    return [...MEDICAL_SPECIALTIES];
  }, [dbSpecialties]);

  const hospitalById = useMemo(() => {
    const map = new Map<string, HospitalRecord>();
    for (const h of allHospitals) map.set(h.id, h);
    return map;
  }, [allHospitals]);

  const hospitalDoctorStats = useMemo(() => {
    const activeDocMap = new Map<string, DoctorProfileRecord>();
    for (const d of doctors) {
      if (d.verified && d.status === 'active') {
        activeDocMap.set(d.doctorId || d.id, d);
        activeDocMap.set(d.id, d);
      }
    }
    const map = new Map<string, { docIds: Set<string>; specs: Set<string> }>();
    const ensure = (hid: string) => {
      let entry = map.get(hid);
      if (!entry) {
        entry = { docIds: new Set(), specs: new Set() };
        map.set(hid, entry);
      }
      return entry;
    };
    for (const d of doctors) {
      if (!d.verified || d.status !== 'active') continue;
      const entry = ensure(d.hospitalId);
      entry.docIds.add(d.doctorId || d.id);
      if (d.specialization) entry.specs.add(d.specialization.toLowerCase());
    }
    for (const l of hospitalLinks) {
      if (l.status !== 'active') continue;
      const docRec = activeDocMap.get(l.doctorId);
      if (!docRec) continue;
      const entry = ensure(l.hospitalId);
      entry.docIds.add(docRec.doctorId || docRec.id);
      if (l.specialization) entry.specs.add(l.specialization.toLowerCase());
      if (docRec.specialization) entry.specs.add(docRec.specialization.toLowerCase());
    }
    return map;
  }, [doctors, hospitalLinks]);

  const hasAnySearchCriteria =
    hasSearched || Boolean(state || district || city.trim() || specialization || hospitalType);

  const matchedHospitals = useMemo(() => {
    if (!hasAnySearchCriteria) return [];
    const targetSpecLower = specialization.trim().toLowerCase();
    const list = allHospitals.filter((h) => {
      if (h.status !== 'active') return false;
      if (state && h.state !== state) return false;
      if (district && h.district !== district) return false;
      if (city.trim()) {
        const q = city.trim().toLowerCase();
        const cityMatch = (h.city || '').toLowerCase().includes(q);
        const addrMatch = (h.address || '').toLowerCase().includes(q);
        const distMatch = (h.district || '').toLowerCase().includes(q);
        if (!cityMatch && !addrMatch && !distMatch) return false;
      }
      if (hospitalType && (h.hospitalType || 'Multi-Speciality') !== hospitalType) return false;

      if (targetSpecLower) {
        const hospHasSpec = (h.specialties || []).some((s) => s.toLowerCase() === targetSpecLower);
        const docStats = hospitalDoctorStats.get(h.id);
        const docHasSpec = docStats ? docStats.specs.has(targetSpecLower) : false;
        if (!hospHasSpec && !docHasSpec) return false;
      }
      return true;
    });

    return list.slice().sort((a, b) => {
      const ra = (rankNotes[a.id] || []).length;
      const rb = (rankNotes[b.id] || []).length;
      if (rb !== ra) return rb - ra;
      const ca = hospitalDoctorStats.get(a.id)?.docIds.size ?? 0;
      const cb = hospitalDoctorStats.get(b.id)?.docIds.size ?? 0;
      return cb - ca || a.name.localeCompare(b.name);
    });
  }, [
    allHospitals,
    hasAnySearchCriteria,
    state,
    district,
    city,
    hospitalType,
    specialization,
    hospitalDoctorStats,
    rankNotes,
  ]);

  const matchedDoctors = useMemo(() => {
    if (!hasAnySearchCriteria) return [];
    const targetSpecLower = specialization.trim().toLowerCase();
    return doctors
      .filter((d) => {
        if (!d.verified || d.status !== 'active') return false;
        const hosp = hospitalById.get(d.hospitalId);
        if (!hosp || hosp.status !== 'active') return false;
        if (state && hosp.state !== state) return false;
        if (district && hosp.district !== district) return false;
        if (city.trim()) {
          const q = city.trim().toLowerCase();
          const cityMatch = (hosp.city || '').toLowerCase().includes(q);
          const addrMatch = (hosp.address || '').toLowerCase().includes(q);
          const distMatch = (hosp.district || '').toLowerCase().includes(q);
          if (!cityMatch && !addrMatch && !distMatch) return false;
        }
        if (hospitalType && (hosp.hospitalType || 'Multi-Speciality') !== hospitalType) return false;
        if (targetSpecLower && (d.specialization || '').toLowerCase() !== targetSpecLower) return false;
        return true;
      })
      .sort((a, b) => (b.experienceYears || 0) - (a.experienceYears || 0) || a.fullName.localeCompare(b.fullName));
  }, [
    doctors,
    hospitalById,
    hasAnySearchCriteria,
    state,
    district,
    city,
    hospitalType,
    specialization,
  ]);

  const handleSearch = async (e: FormEvent) => {
    e.preventDefault();
    setHasSearched(true);
    setSearching(true);
    setSearchError(null);
    setRankNotes({});

    try {
      const targetSpecs = specialization ? [specialization] : [];
      const currentHospitals = allHospitals.filter((h) => {
        if (h.status !== 'active') return false;
        if (state && h.state !== state) return false;
        if (district && h.district !== district) return false;
        if (hospitalType && (h.hospitalType || 'Multi-Speciality') !== hospitalType) return false;
        return true;
      });

      if (currentHospitals.length > 0 && (state || district || targetSpecs.length > 0)) {
        const discoveryRes = await callAgentOrchestrator<{
          ranked: Array<{ hospitalId: string; score: number; reasons: string[] }>;
        }>('hospital-discovery-agent', 'rank_hospitals', {
          state,
          district,
          specialties: targetSpecs,
          hospitals: currentHospitals.map((h) => ({
            id: h.id,
            state: h.state,
            district: h.district,
            specialties: h.specialties,
          })),
        }).catch(() => null);

        if (discoveryRes?.ok && discoveryRes.data?.ranked) {
          const noteMap: Record<string, string[]> = {};
          for (const r of discoveryRes.data.ranked) {
            noteMap[r.hospitalId] = r.reasons;
          }
          setRankNotes(noteMap);
        }
      }
    } catch (err) {
      setSearchError(
        err instanceof Error ? err.message : 'Unable to rank results. Showing matching hospitals.',
      );
    } finally {
      setSearching(false);
    }
  };

  const clearAllFilters = () => {
    setState('');
    setDistrict('');
    setCity('');
    setHospitalType('');
    setSpecialization('');
    setHasSearched(false);
    setSearchError(null);
    setRankNotes({});
  };

  return (
    <PatientShell breadcrumb="Find a Hospital">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Find Hospitals
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Search by state, district, type, or specialization.
        </p>

        <form
          onSubmit={handleSearch}
          className="mt-6 p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Select State
              </label>
              <select
                value={state}
                onChange={(e) => {
                  setState(e.target.value);
                  setDistrict('');
                }}
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-600"
              >
                <option value="">All states / union territories</option>
                <optgroup label={`Indian States (${stateOptions.states.length})`}>
                  {stateOptions.states.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </optgroup>
                <optgroup label={`Union Territories (${stateOptions.uts.length})`}>
                  {stateOptions.uts.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Select District
              </label>
              <select
                value={district}
                disabled={!state || loadingDistricts}
                onChange={(e) => setDistrict(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:bg-slate-100 dark:disabled:bg-slate-800/60 disabled:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-600"
              >
                <option value="">
                  {!state
                    ? 'Select a state first'
                    : loadingDistricts
                      ? 'Loading districts...'
                      : 'All districts in selected state'}
                </option>
                {districtOptions.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Select Hospital Type (Optional)
              </label>
              <select
                value={hospitalType}
                onChange={(e) => setHospitalType(e.target.value as HospitalType | '')}
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-600"
              >
                <option value="">All Hospital Types</option>
                {HOSPITAL_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Select Specialization (Optional)
              </label>
              <select
                value={specialization}
                onChange={(e) => setSpecialization(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-600"
              >
                <option value="">All Specializations</option>
                {specialtyOptions.map((sp) => (
                  <option key={sp} value={sp}>
                    {sp}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                City or Locality (Optional)
              </label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="e.g., Tirupati, Madhapur, Indiranagar"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-600"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            {hasAnySearchCriteria && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="px-4 py-2.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Clear Filters
              </button>
            )}
            <button
              type="submit"
              disabled={searching}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-sky-700 text-white hover:bg-sky-800 disabled:opacity-60 transition-colors whitespace-nowrap"
            >
              <Search className="w-4 h-4" />
              <span>{searching ? 'Searching...' : 'Search Hospitals'}</span>
            </button>
          </div>
        </form>

        {searchError && (
          <div className="mt-5 p-4 rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 text-sm text-amber-900 dark:text-amber-200">
            {searchError}
          </div>
        )}

        {loadingData ? (
          <div className="mt-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-72 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse"
              />
            ))}
          </div>
        ) : !hasAnySearchCriteria ? (
          <div className="mt-8 p-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center">
            <p className="text-sm font-medium text-slate-900 dark:text-white">
              Choose your State / District or click &ldquo;Search Hospitals&rdquo; to browse available hospitals and doctors.
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              All hospital images, locations, specializations, and doctors are loaded directly from the live database.
            </p>
          </div>
        ) : matchedHospitals.length === 0 && matchedDoctors.length === 0 ? (
          <div className="mt-8 p-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center">
            <p className="text-sm font-medium text-slate-900 dark:text-white">
              No matching doctors or hospitals are currently available in your selected location.
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Try selecting another district, broadening to the entire state, or clearing optional filters.
            </p>
          </div>
        ) : (
          <div className="mt-8 space-y-10">
            {/* AVAILABLE HOSPITALS (with building images) */}
            <section>
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                  Available Hospitals ({matchedHospitals.length})
                </h2>
              </div>

              {matchedHospitals.length === 0 ? (
                <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm text-slate-600 dark:text-slate-400">
                  No matching hospitals are currently available in your selected location.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {matchedHospitals.map((hospital) => {
                    const docCount = hospitalDoctorStats.get(hospital.id)?.docIds.size ?? 0;
                    const reasons = rankNotes[hospital.id] || [];
                    const websiteOk = isSafeExternalUrl(hospital.website);
                    return (
                      <article
                        key={hospital.id}
                        className="flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
                      >
                        <div className="aspect-[4/3] overflow-hidden bg-slate-100 dark:bg-slate-800">
                          <SafeImage
                            src={hospital.photoUrl}
                            fallbackSrc={getHospitalFallbackImage(hospital)}
                            alt={hospital.name}
                            className="w-full h-full object-cover"
                            fallbackLabel={hospital.name}
                          />
                        </div>
                        <div className="flex-1 p-5 flex flex-col">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                            <span>
                              {hospital.hospitalType || 'Multi-Speciality'}
                              {hospital.isDemoData ? ' · DEMO DATA' : hospital.verified ? ' · Verified' : ''}
                            </span>
                            <span className="font-mono text-[11px]">{hospital.hospitalCode}</span>
                          </div>
                          <h3 className="mt-1 text-base font-semibold text-slate-900 dark:text-white">
                            {hospital.name}
                          </h3>
                          <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 flex items-start gap-1.5">
                            <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            <span>
                              {hospital.city ? `${hospital.city}, ` : ''}
                              {hospital.district}, {hospital.state}
                              {hospital.pinCode ? ` - ${hospital.pinCode}` : ''}
                            </span>
                          </p>
                          <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 flex items-start gap-1.5">
                            <Clock className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            <span>{hospital.workingHours}</span>
                          </p>
                          <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
                            <Phone className="w-3.5 h-3.5 shrink-0" />
                            <span>{hospital.phone}</span>
                          </p>
                          {websiteOk && hospital.website && (
                            <a
                              href={hospital.website}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="mt-1.5 text-xs text-sky-700 dark:text-sky-400 inline-flex items-center gap-1 hover:underline truncate"
                            >
                              <ExternalLink className="w-3 h-3 shrink-0" />
                              <span className="truncate">{hospital.website.replace(/^https?:\/\//i, '')}</span>
                            </a>
                          )}

                          <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400">
                            <span className="font-medium text-slate-800 dark:text-slate-200">Specializations: </span>
                            {hospital.specialties.slice(0, 4).join(', ')}
                            {hospital.specialties.length > 4 ? ` +${hospital.specialties.length - 4}` : ''}
                          </div>

                          <div className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
                            <span className="font-medium text-slate-800 dark:text-slate-200">Available Doctors: </span>
                            <span className="tabular-nums">{docCount}</span>
                          </div>

                          {reasons.length > 0 && (
                            <div className="mt-2 text-xs text-teal-700 dark:text-teal-400">
                              {reasons.join(' · ')}
                            </div>
                          )}

                          <div className="mt-auto pt-4 flex items-center gap-2">
                            <Link
                              to={`/patient/hospital/${hospital.id}`}
                              className="flex-1 text-center px-3 py-2 text-xs font-semibold rounded-lg bg-sky-700 text-white hover:bg-sky-800 transition-colors whitespace-nowrap"
                            >
                              View Hospital
                            </Link>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            {/* AVAILABLE DOCTORS */}
            <section>
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <Stethoscope className="w-5 h-5 text-teal-700 dark:text-teal-400" />
                  <span>Available Doctors ({matchedDoctors.length})</span>
                </h2>
              </div>

              {matchedDoctors.length === 0 ? (
                <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm text-slate-600 dark:text-slate-400">
                  No matching doctors are currently available in your selected location.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {matchedDoctors.map((doc) => {
                    const hosp = hospitalById.get(doc.hospitalId);
                    const locationText = hosp
                      ? `${hosp.city ? `${hosp.city}, ` : ''}${hosp.district}, ${hosp.state}`
                      : 'Location available at hospital';
                    return (
                      <article
                        key={doc.id}
                        className="flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
                      >
                        <div className="p-5 flex gap-4">
                          <div className="w-20 h-24 rounded-lg overflow-hidden shrink-0 bg-slate-100 dark:bg-slate-800">
                            <SafeImage
                              src={doc.photoUrl}
                              fallbackSrc={APP_CONFIG.assets.doctorMale}
                              alt={doc.fullName}
                              className="w-full h-full object-cover object-top"
                              fallbackLabel={doc.fullName}
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <h3 className="text-base font-semibold text-slate-900 dark:text-white truncate">
                              {doc.fullName}
                            </h3>
                            <p className="text-xs font-medium text-teal-700 dark:text-teal-400 mt-0.5">
                              {doc.specialization}
                            </p>
                            {doc.qualification && (
                              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                                {doc.qualification}
                              </p>
                            )}
                            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5">
                              {doc.experienceYears ?? 0} Years Experience
                              {typeof doc.consultationFee === 'number' && doc.consultationFee > 0
                                ? ` · ₹${doc.consultationFee}`
                                : ''}
                            </p>
                          </div>
                        </div>
                        <div className="px-5 pb-4 space-y-1.5 text-xs text-slate-600 dark:text-slate-400 flex-1">
                          <p className="font-medium text-slate-800 dark:text-slate-200 truncate">
                            {doc.hospitalName || hosp?.name || 'Hospital'}
                          </p>
                          <p className="flex items-start gap-1.5">
                            <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            <span>{locationText}</span>
                          </p>
                          <p className="flex items-start gap-1.5">
                            <Clock className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            <span>
                              {doc.availableDays ? `${doc.availableDays} · ` : ''}
                              {doc.consultationHours}
                            </span>
                          </p>
                          {doc.isDemoData && (
                            <p className="text-[11px] text-amber-700 dark:text-amber-400">
                              DEMO DATA · Placeholder profile image
                            </p>
                          )}
                        </div>
                        <div className="px-5 pb-5 mt-auto">
                          <Link
                            to={`/patient/book/${doc.hospitalId}/${doc.doctorId || doc.id}`}
                            className="block w-full text-center px-3 py-2 text-xs font-semibold rounded-lg bg-teal-700 text-white hover:bg-teal-800 transition-colors"
                          >
                            Book Appointment
                          </Link>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </PatientShell>
  );
}
