import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Database,
  Megaphone,
  Pencil,
  Plus,
  Power,
  Search,
  Trash2,
  XCircle,
} from 'lucide-react';
import { AdminShell } from './AdminShell';
import { LocationSelect } from '../../components/LocationSelect';
import { useAuth } from '../../contexts/AuthContext';
import { APP_CONFIG, DEFAULT_TIME_SLOTS, MEDICAL_SPECIALTIES } from '../../config/brand';
import { HOSPITAL_TYPES } from '../../data/indiaCatalogExpansion';
import {
  adminDeleteDoctor,
  adminUpsertDoctor,
  createAnnouncement,
  listAllDoctorsAdmin,
  listAllHospitalsAdmin,
  makeSafeId,
  removeHospital,
  seedDemoCatalogAdmin,
  upsertHospital,
} from '../../lib/firestoreDb';
import type { DoctorRecord, HospitalRecord, HospitalType } from '../../types';

export function AdminHospitalsPage() {
  const { firebaseUser } = useAuth();
  const [hospitals, setHospitals] = useState<HospitalRecord[]>([]);
  const [doctors, setDoctors] = useState<DoctorRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [stateFilter, setStateFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  // Add / Edit Hospital Form State
  const [showHospitalForm, setShowHospitalForm] = useState(false);
  const [editingHospitalId, setEditingHospitalId] = useState<string | null>(null);
  const [hName, setHName] = useState('');
  const [hCode, setHCode] = useState('');
  const [hState, setHState] = useState('');
  const [hDistrict, setHDistrict] = useState('');
  const [hCity, setHCity] = useState('');
  const [hPinCode, setHPinCode] = useState('');
  const [hType, setHType] = useState<HospitalType>('Multi-Speciality');
  const [hAddress, setHAddress] = useState('');
  const [hPhone, setHPhone] = useState('');
  const [hEmail, setHEmail] = useState('');
  const [hWebsite, setHWebsite] = useState('');
  const [hPhotoUrl, setHPhotoUrl] = useState<string>(APP_CONFIG.assets.hospitalAtrium);
  const [hHours, setHHours] = useState('Mon–Sat: 08:00 AM – 08:00 PM');
  const [hSpecialties, setHSpecialties] = useState('Cardiology, Orthopedics, General Medicine');
  const [hFacilities, setHFacilities] = useState('Emergency Unit, Diagnostics Lab, Pharmacy');
  const [hInsurance, setHInsurance] = useState('Star Health, HDFC ERGO, ICICI Lombard');
  const [hVerified, setHVerified] = useState(false);
  const [hStatus, setHStatus] = useState<'active' | 'inactive'>('active');
  const [hIsDemo, setHIsDemo] = useState(false);

  // Add / Edit Doctor Form State
  const [showDoctorForm, setShowDoctorForm] = useState(false);
  const [editingDoctorId, setEditingDoctorId] = useState<string | null>(null);
  const [dOwnerId, setDOwnerId] = useState('');
  const [dName, setDName] = useState('');
  const [dEmail, setDEmail] = useState('');
  const [dMobile, setDMobile] = useState('');
  const [dQualification, setDQualification] = useState('MBBS, MD');
  const [dDesignation, setDDesignation] = useState('Consultant Specialist');
  const [dSpec, setDSpec] = useState<string>(MEDICAL_SPECIALTIES[0]);
  const [dHospitalId, setDHospitalId] = useState('');
  const [dRegNo, setDRegNo] = useState('');
  const [dExp, setDExp] = useState(8);
  const [dFee, setDFee] = useState(900);
  const [dDays, setDDays] = useState('Mon–Sat');
  const [dHours, setDHours] = useState('09:00 AM – 04:00 PM');
  const [dPhotoUrl, setDPhotoUrl] = useState<string>(APP_CONFIG.assets.doctorMale);
  const [dVerified, setDVerified] = useState(true);
  const [dStatus, setDStatus] = useState<'pending' | 'active' | 'inactive' | 'rejected'>('active');
  const [dIsDemo, setDIsDemo] = useState(false);
  const [dSlots, setDSlots] = useState<string[]>([...DEFAULT_TIME_SLOTS.slice(0, 8)]);

  // Announcement state
  const [annHospitalId, setAnnHospitalId] = useState('');
  const [annTitle, setAnnTitle] = useState('');
  const [annMsg, setAnnMsg] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const [h, d] = await Promise.all([listAllHospitalsAdmin(), listAllDoctorsAdmin()]);
      h.sort((a, b) => a.state.localeCompare(b.state) || a.district.localeCompare(b.district) || a.name.localeCompare(b.name));
      d.sort((a, b) => a.fullName.localeCompare(b.fullName));
      setHospitals(h);
      setDoctors(d);
      if (h.length > 0 && !dHospitalId) setDHospitalId(h[0].id);
      if (h.length > 0 && !annHospitalId) setAnnHospitalId(h[0].id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Load failed.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const availableStates = useMemo(
    () => Array.from(new Set(hospitals.map((h) => h.state).filter(Boolean))).sort(),
    [hospitals],
  );

  const filteredHospitals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return hospitals.filter((h) => {
      if (stateFilter && h.state !== stateFilter) return false;
      if (statusFilter !== 'all' && h.status !== statusFilter) return false;
      if (!q) return true;
      return (
        h.name.toLowerCase().includes(q) ||
        h.hospitalCode.toLowerCase().includes(q) ||
        h.district.toLowerCase().includes(q) ||
        h.state.toLowerCase().includes(q) ||
        (h.city || '').toLowerCase().includes(q) ||
        (h.hospitalType || '').toLowerCase().includes(q) ||
        h.specialties.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [hospitals, searchQuery, stateFilter, statusFilter]);

  const filteredDoctors = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return doctors.filter((d) => {
      if (stateFilter && d.state !== stateFilter) return false;
      if (statusFilter === 'active' && d.status !== 'active') return false;
      if (statusFilter === 'inactive' && d.status === 'active') return false;
      if (!q) return true;
      return (
        d.fullName.toLowerCase().includes(q) ||
        d.email.toLowerCase().includes(q) ||
        d.specialization.toLowerCase().includes(q) ||
        (d.hospitalName || '').toLowerCase().includes(q) ||
        (d.district || '').toLowerCase().includes(q) ||
        (d.state || '').toLowerCase().includes(q)
      );
    });
  }, [doctors, searchQuery, stateFilter, statusFilter]);

  const resetHospitalForm = () => {
    setEditingHospitalId(null);
    setHName('');
    setHCode('');
    setHState('');
    setHDistrict('');
    setHCity('');
    setHPinCode('');
    setHType('Multi-Speciality');
    setHAddress('');
    setHPhone('');
    setHEmail('');
    setHWebsite('');
    setHPhotoUrl(APP_CONFIG.assets.hospitalAtrium);
    setHHours('Mon–Sat: 08:00 AM – 08:00 PM');
    setHSpecialties('Cardiology, Orthopedics, General Medicine');
    setHFacilities('Emergency Unit, Diagnostics Lab, Pharmacy');
    setHInsurance('Star Health, HDFC ERGO, ICICI Lombard');
    setHVerified(false);
    setHStatus('active');
    setHIsDemo(false);
  };

  const openEditHospital = (hosp: HospitalRecord) => {
    setEditingHospitalId(hosp.id);
    setHName(hosp.name || '');
    setHCode(hosp.hospitalCode || '');
    setHState(hosp.state || '');
    setHDistrict(hosp.district || '');
    setHCity(hosp.city || '');
    setHPinCode(hosp.pinCode || '');
    setHType(hosp.hospitalType || 'Multi-Speciality');
    setHAddress(hosp.address || '');
    setHPhone(hosp.phone || '');
    setHEmail(hosp.email || '');
    setHWebsite(hosp.website || '');
    setHPhotoUrl(hosp.photoUrl || APP_CONFIG.assets.hospitalAtrium);
    setHHours(hosp.workingHours || 'Mon–Sat: 08:00 AM – 08:00 PM');
    setHSpecialties((hosp.specialties || []).join(', '));
    setHFacilities((hosp.facilities || []).join(', '));
    setHInsurance((hosp.acceptedInsurance || []).join(', '));
    setHVerified(Boolean(hosp.verified));
    setHStatus(hosp.status || 'active');
    setHIsDemo(Boolean(hosp.isDemoData));
    setShowHospitalForm(true);
    setShowDoctorForm(false);
  };

  const resetDoctorForm = () => {
    setEditingDoctorId(null);
    setDOwnerId('');
    setDName('');
    setDEmail('');
    setDMobile('');
    setDQualification('MBBS, MD');
    setDDesignation('Consultant Specialist');
    setDSpec(MEDICAL_SPECIALTIES[0]);
    setDHospitalId(hospitals[0]?.id || '');
    setDRegNo('');
    setDExp(8);
    setDFee(900);
    setDDays('Mon–Sat');
    setDHours('09:00 AM – 04:00 PM');
    setDPhotoUrl(APP_CONFIG.assets.doctorMale);
    setDVerified(true);
    setDStatus('active');
    setDIsDemo(false);
    setDSlots([...DEFAULT_TIME_SLOTS.slice(0, 8)]);
  };

  const openEditDoctor = (docRec: DoctorRecord) => {
    setEditingDoctorId(docRec.id);
    setDOwnerId(docRec.ownerId || docRec.id);
    setDName(docRec.fullName || '');
    setDEmail(docRec.email || '');
    setDMobile(docRec.mobile || '');
    setDQualification(docRec.qualification || '');
    setDDesignation(docRec.designation || 'Consultant Specialist');
    setDSpec(docRec.specialization || MEDICAL_SPECIALTIES[0]);
    setDHospitalId(docRec.hospitalId || hospitals[0]?.id || '');
    setDRegNo(docRec.registrationNumber || '');
    setDExp(Number(docRec.experienceYears) || 0);
    setDFee(Number(docRec.consultationFee) || 0);
    setDDays(docRec.availableDays || 'Mon–Sat');
    setDHours(docRec.consultationHours || '09:00 AM – 04:00 PM');
    setDPhotoUrl(docRec.photoUrl || APP_CONFIG.assets.doctorMale);
    setDVerified(Boolean(docRec.verified));
    setDStatus(docRec.status || 'active');
    setDIsDemo(Boolean(docRec.isDemoData));
    setDSlots(docRec.availableSlots?.length ? [...docRec.availableSlots] : [...DEFAULT_TIME_SLOTS.slice(0, 8)]);
    setShowDoctorForm(true);
    setShowHospitalForm(false);
  };

  const handleSyncCatalog = async () => {
    if (!firebaseUser) return;
    setSyncing(true);
    setNotice(null);
    setError(null);
    try {
      const res = await seedDemoCatalogAdmin(firebaseUser.uid, { forceCheck: true });
      if (res.seeded) {
        setNotice(
          `Synced catalog: +${res.hospitalsAdded} hospitals, +${res.doctorsAdded} doctors, +${res.statesAdded} states, +${res.districtsAdded} districts, +${res.specialtiesAdded} specialties, +${res.linksAdded} links (demo records are labeled DEMO DATA).`,
        );
      } else {
        setNotice('All 10-state India-wide catalog records are already present in Firestore. Existing edits were preserved.');
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Catalog sync failed.');
    } finally {
      setSyncing(false);
    }
  };

  const handleSaveHospital = async (e: FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setError(null);
    setNotice(null);
    try {
      const code = hCode.trim() || makeSafeId('HL');
      const specArr = hSpecialties.split(',').map((s) => s.trim()).filter(Boolean);
      const existing = editingHospitalId ? hospitals.find((x) => x.id === editingHospitalId) : undefined;
      await upsertHospital(
        editingHospitalId,
        {
          hospitalCode: code.replace(/[^a-zA-Z0-9_-]/g, ''),
          name: hName.trim(),
          photoUrl: hPhotoUrl.trim() || APP_CONFIG.assets.hospitalAtrium,
          address: hAddress.trim(),
          state: hState,
          district: hDistrict,
          city: hCity.trim(),
          pinCode: hPinCode.trim(),
          hospitalType: hType,
          website: hWebsite.trim(),
          verified: hVerified,
          phone: hPhone.trim(),
          email: hEmail.trim(),
          facilities: hFacilities.split(',').map((s) => s.trim()).filter(Boolean),
          departments: specArr,
          specialties: specArr,
          workingHours: hHours.trim(),
          acceptedInsurance: hInsurance.split(',').map((s) => s.trim()).filter(Boolean),
          insurancePlans: existing?.insurancePlans || ['Individual Plan', 'Family Floater'],
          eligibleServices: existing?.eligibleServices || '',
          coverageConditions: existing?.coverageConditions || '',
          requiredDocuments: existing?.requiredDocuments || ['Photo ID', 'Insurance Card'],
          exclusions: existing?.exclusions || '',
          claimRequirements: existing?.claimRequirements || '',
          status: hStatus,
          isDemoData: hIsDemo,
        },
        firebaseUser.uid,
      );
      setShowHospitalForm(false);
      setNotice(editingHospitalId ? `Updated hospital "${hName.trim()}".` : `Added hospital "${hName.trim()}".`);
      resetHospitalForm();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save hospital.');
    }
  };

  const handleToggleHospitalStatus = async (hosp: HospitalRecord) => {
    if (!firebaseUser) return;
    setError(null);
    setNotice(null);
    const nextStatus = hosp.status === 'active' ? 'inactive' : 'active';
    try {
      await upsertHospital(
        hosp.id,
        {
          ...hosp,
          status: nextStatus,
        },
        firebaseUser.uid,
      );
      setNotice(
        `${hosp.name} is now ${nextStatus === 'active' ? 'Active (visible in Patient Portal)' : 'Inactive (hidden from Patient Portal)'}.`,
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status update failed.');
    }
  };

  const handleToggleHospitalVerified = async (hosp: HospitalRecord) => {
    if (!firebaseUser) return;
    setError(null);
    setNotice(null);
    const nextVerified = !hosp.verified;
    try {
      await upsertHospital(
        hosp.id,
        {
          ...hosp,
          verified: nextVerified,
        },
        firebaseUser.uid,
      );
      setNotice(`${hosp.name} marked as ${nextVerified ? 'Verified' : 'Unverified'}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification update failed.');
    }
  };

  const handleDeleteHospital = async (hosp: HospitalRecord) => {
    if (!firebaseUser) return;
    if (!confirm(`Remove hospital "${hosp.name}"? This cannot be undone.`)) return;
    try {
      await removeHospital(hosp.id, firebaseUser.uid);
      setNotice(`Removed hospital ${hosp.name}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const handleSaveDoctor = async (e: FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setError(null);
    setNotice(null);
    const hosp = hospitals.find((h) => h.id === dHospitalId);
    if (!hosp) {
      setError('Select a valid hospital first.');
      return;
    }
    try {
      await adminUpsertDoctor(
        editingDoctorId,
        {
          ownerId: editingDoctorId ? (dOwnerId || editingDoctorId) : makeSafeId('DOCUID'),
          fullName: dName.trim(),
          email: dEmail.trim().toLowerCase(),
          mobile: dMobile.trim(),
          qualification: dQualification.trim(),
          designation: dDesignation.trim(),
          specialization: dSpec,
          hospitalId: hosp.id,
          hospitalName: hosp.name,
          state: hosp.state,
          district: hosp.district,
          city: hosp.city || '',
          experienceYears: Number(dExp) || 0,
          availableDays: dDays.trim() || 'Mon–Sat',
          consultationHours: dHours.trim(),
          consultationFee: Number(dFee) || 0,
          availableSlots: dSlots.length ? dSlots : [...DEFAULT_TIME_SLOTS.slice(0, 8)],
          registrationNumber: dRegNo.trim() || 'UNVERIFIED',
          photoUrl: dPhotoUrl.trim() || APP_CONFIG.assets.doctorMale,
          verified: dVerified,
          status: dStatus,
          isDemoData: dIsDemo,
        },
        firebaseUser.uid,
      );
      setShowDoctorForm(false);
      setNotice(
        editingDoctorId
          ? `Updated doctor "${dName.trim()}".`
          : `Added doctor "${dName.trim()}" and linked to ${hosp.name}.`,
      );
      resetDoctorForm();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save doctor.');
    }
  };

  const handleToggleVerifyDoctor = async (docRec: DoctorRecord) => {
    if (!firebaseUser) return;
    try {
      const nextVerified = !docRec.verified;
      await adminUpsertDoctor(
        docRec.id,
        {
          ownerId: docRec.ownerId,
          fullName: docRec.fullName,
          email: docRec.email,
          mobile: docRec.mobile,
          qualification: docRec.qualification || '',
          designation: docRec.designation,
          specialization: docRec.specialization,
          hospitalId: docRec.hospitalId,
          hospitalName: docRec.hospitalName || '',
          state: docRec.state,
          district: docRec.district,
          city: docRec.city || '',
          experienceYears: docRec.experienceYears,
          availableDays: docRec.availableDays || 'Mon–Sat',
          consultationHours: docRec.consultationHours,
          consultationFee: docRec.consultationFee ?? 0,
          availableSlots: docRec.availableSlots || [],
          registrationNumber: docRec.registrationNumber || 'UNVERIFIED',
          photoUrl: docRec.photoUrl || '',
          verified: nextVerified,
          status: nextVerified ? 'active' : 'pending',
          isDemoData: Boolean(docRec.isDemoData),
        },
        firebaseUser.uid,
      );
      setNotice(`${docRec.fullName} is now ${nextVerified ? 'verified and visible to patients' : 'unverified (hidden)'}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification update failed.');
    }
  };

  const handleApproveDoctor = async (docRec: DoctorRecord) => {
    if (!firebaseUser) return;
    setError(null);
    setNotice(null);
    try {
      await adminUpsertDoctor(
        docRec.id,
        {
          ownerId: docRec.ownerId,
          fullName: docRec.fullName,
          email: docRec.email,
          mobile: docRec.mobile,
          qualification: docRec.qualification || '',
          designation: docRec.designation,
          specialization: docRec.specialization,
          hospitalId: docRec.hospitalId,
          hospitalName: docRec.hospitalName || '',
          state: docRec.state,
          district: docRec.district,
          city: docRec.city || '',
          experienceYears: docRec.experienceYears,
          availableDays: docRec.availableDays || 'Mon–Sat',
          consultationHours: docRec.consultationHours,
          consultationFee: docRec.consultationFee ?? 0,
          availableSlots: docRec.availableSlots || [],
          registrationNumber: docRec.registrationNumber || 'UNVERIFIED',
          photoUrl: docRec.photoUrl || '',
          verified: true,
          status: 'active',
          isDemoData: Boolean(docRec.isDemoData),
        },
        firebaseUser.uid,
      );
      setNotice(`Approved ${docRec.fullName}. They can now access the Doctor Dashboard and appear in patient search.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Approval failed.');
    }
  };

  const handleRejectDoctor = async (docRec: DoctorRecord) => {
    if (!firebaseUser) return;
    if (!confirm(`Reject registration for "${docRec.fullName}"? They will not be able to access the Doctor Dashboard.`)) return;
    setError(null);
    setNotice(null);
    try {
      await adminUpsertDoctor(
        docRec.id,
        {
          ownerId: docRec.ownerId,
          fullName: docRec.fullName,
          email: docRec.email,
          mobile: docRec.mobile,
          qualification: docRec.qualification || '',
          designation: docRec.designation,
          specialization: docRec.specialization,
          hospitalId: docRec.hospitalId,
          hospitalName: docRec.hospitalName || '',
          state: docRec.state,
          district: docRec.district,
          city: docRec.city || '',
          experienceYears: docRec.experienceYears,
          availableDays: docRec.availableDays || 'Mon–Sat',
          consultationHours: docRec.consultationHours,
          consultationFee: docRec.consultationFee ?? 0,
          availableSlots: docRec.availableSlots || [],
          registrationNumber: docRec.registrationNumber || 'UNVERIFIED',
          photoUrl: docRec.photoUrl || '',
          verified: false,
          status: 'rejected',
          isDemoData: Boolean(docRec.isDemoData),
        },
        firebaseUser.uid,
      );
      setNotice(`Rejected ${docRec.fullName}. Their access to the Doctor Dashboard is blocked.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Rejection failed.');
    }
  };

  const handleToggleDoctorStatus = async (docRec: DoctorRecord) => {
    if (!firebaseUser) return;
    const nextStatus = docRec.status === 'active' ? 'inactive' : 'active';
    try {
      await adminUpsertDoctor(
        docRec.id,
        {
          ownerId: docRec.ownerId,
          fullName: docRec.fullName,
          email: docRec.email,
          mobile: docRec.mobile,
          qualification: docRec.qualification || '',
          designation: docRec.designation,
          specialization: docRec.specialization,
          hospitalId: docRec.hospitalId,
          hospitalName: docRec.hospitalName || '',
          state: docRec.state,
          district: docRec.district,
          city: docRec.city || '',
          experienceYears: docRec.experienceYears,
          availableDays: docRec.availableDays || 'Mon–Sat',
          consultationHours: docRec.consultationHours,
          consultationFee: docRec.consultationFee ?? 0,
          availableSlots: docRec.availableSlots || [],
          registrationNumber: docRec.registrationNumber || 'UNVERIFIED',
          photoUrl: docRec.photoUrl || '',
          verified: docRec.verified,
          status: nextStatus,
          isDemoData: Boolean(docRec.isDemoData),
        },
        firebaseUser.uid,
      );
      setNotice(`${docRec.fullName} is now ${nextStatus === 'active' ? 'Active' : 'Inactive (hidden from patients)'}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Doctor status update failed.');
    }
  };

  const handleDeleteDoctor = async (docRec: DoctorRecord) => {
    if (!firebaseUser) return;
    if (!confirm(`Remove doctor "${docRec.fullName}"?`)) return;
    try {
      await adminDeleteDoctor(docRec.id, firebaseUser.uid);
      setNotice(`Removed ${docRec.fullName}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const handleAnnouncement = async (e: FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !annHospitalId || !annTitle.trim()) return;
    try {
      await createAnnouncement(annHospitalId, annTitle.trim(), annMsg.trim(), firebaseUser.uid);
      setAnnTitle('');
      setAnnMsg('');
      setNotice('Hospital announcement published.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Announcement failed.');
    }
  };

  return (
    <AdminShell breadcrumb="Hospital Management">
      <div className="space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
              Hospital &amp; Doctor Management
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Manage hospitals, specialists, verification status, and active visibility across India.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={syncing}
              onClick={handleSyncCatalog}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60"
            >
              <Database className="w-3.5 h-3.5" />
              <span>{syncing ? 'Syncing...' : 'Sync India-Wide Catalog'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (showHospitalForm && !editingHospitalId) {
                  setShowHospitalForm(false);
                } else {
                  resetHospitalForm();
                  setShowHospitalForm(true);
                  setShowDoctorForm(false);
                }
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-700 text-white hover:bg-sky-800"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Hospital</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (showDoctorForm && !editingDoctorId) {
                  setShowDoctorForm(false);
                } else {
                  resetDoctorForm();
                  setShowDoctorForm(true);
                  setShowHospitalForm(false);
                }
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-teal-700 text-white hover:bg-teal-800"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Doctor</span>
            </button>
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

        {/* Add / Edit Hospital Form */}
        {showHospitalForm && (
          <form
            onSubmit={handleSaveHospital}
            className="p-6 rounded-xl border border-sky-200 dark:border-sky-900 bg-white dark:bg-slate-900 space-y-4"
          >
            <h2 className="text-base font-semibold">
              {editingHospitalId ? 'Edit Hospital' : 'Add New Hospital'}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <input required placeholder="Hospital Name *" value={hName} onChange={(e) => setHName(e.target.value)} className="sm:col-span-2 px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              <input placeholder="Hospital Code (optional)" value={hCode} onChange={(e) => setHCode(e.target.value)} className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
            <LocationSelect state={hState} district={hDistrict} onStateChange={setHState} onDistrictChange={setHDistrict} required />
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
              <input placeholder="City" value={hCity} onChange={(e) => setHCity(e.target.value)} className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              <input placeholder="PIN Code" value={hPinCode} onChange={(e) => setHPinCode(e.target.value)} className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              <select value={hType} onChange={(e) => setHType(e.target.value as HospitalType)} className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                {HOSPITAL_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
              <select value={hStatus} onChange={(e) => setHStatus(e.target.value as 'active' | 'inactive')} className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <input required placeholder="Phone *" value={hPhone} onChange={(e) => setHPhone(e.target.value)} className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              <input required type="email" placeholder="Email *" value={hEmail} onChange={(e) => setHEmail(e.target.value)} className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              <input placeholder="Official Website (https://...)" value={hWebsite} onChange={(e) => setHWebsite(e.target.value)} className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
            <input required placeholder="Full Address *" value={hAddress} onChange={(e) => setHAddress(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <input required placeholder="Working Hours *" value={hHours} onChange={(e) => setHHours(e.target.value)} className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              <input placeholder="Hospital Image / Logo URL" value={hPhotoUrl} onChange={(e) => setHPhotoUrl(e.target.value)} className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
            <input placeholder="Specialties (comma-separated)" value={hSpecialties} onChange={(e) => setHSpecialties(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <input placeholder="Facilities (comma-separated)" value={hFacilities} onChange={(e) => setHFacilities(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <input placeholder="Accepted Insurance Providers (comma-separated)" value={hInsurance} onChange={(e) => setHInsurance(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <div className="flex flex-wrap items-center gap-6 text-xs text-slate-700 dark:text-slate-300">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={hVerified} onChange={(e) => setHVerified(e.target.checked)} />
                <span>Mark hospital as Verified</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={hIsDemo} onChange={(e) => setHIsDemo(e.target.checked)} />
                <span>Label as DEMO DATA</span>
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowHospitalForm(false);
                  resetHospitalForm();
                }}
                className="px-4 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700"
              >
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 text-xs font-semibold rounded-lg bg-sky-700 text-white">
                {editingHospitalId ? 'Update Hospital' : 'Save Hospital'}
              </button>
            </div>
          </form>
        )}

        {/* Add / Edit Doctor Form */}
        {showDoctorForm && (
          <form
            onSubmit={handleSaveDoctor}
            className="p-6 rounded-xl border border-teal-200 dark:border-teal-900 bg-white dark:bg-slate-900 space-y-4"
          >
            <h2 className="text-base font-semibold">
              {editingDoctorId ? 'Edit Doctor' : 'Add & Link Doctor'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Self-registered doctors sign in with their own Email &amp; Password from Doctor Sign-In. For admin-added doctors, enter their email to link their account. Leave registration number blank if not yet verified.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <input required placeholder="Doctor Full Name *" value={dName} onChange={(e) => setDName(e.target.value)} className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              <input required type="email" placeholder="Doctor Google Email *" value={dEmail} onChange={(e) => setDEmail(e.target.value)} className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              <input required placeholder="Mobile *" value={dMobile} onChange={(e) => setDMobile(e.target.value)} className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              <input placeholder="Qualification (e.g., MBBS, MD)" value={dQualification} onChange={(e) => setDQualification(e.target.value)} className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              <input required placeholder="Designation *" value={dDesignation} onChange={(e) => setDDesignation(e.target.value)} className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              <select value={dSpec} onChange={(e) => setDSpec(e.target.value)} className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                {MEDICAL_SPECIALTIES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <select required value={dHospitalId} onChange={(e) => setDHospitalId(e.target.value)} className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                <option value="">Assign Hospital</option>
                {hospitals.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name} ({h.district}, {h.state})
                  </option>
                ))}
              </select>
              <input placeholder="Reg. No. (leave blank if unverified)" value={dRegNo} onChange={(e) => setDRegNo(e.target.value)} className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              <input placeholder="Available Days (e.g., Mon–Sat)" value={dDays} onChange={(e) => setDDays(e.target.value)} className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              <input required placeholder="Available Timings *" value={dHours} onChange={(e) => setDHours(e.target.value)} className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              <input type="number" min={0} placeholder="Experience Years" value={dExp} onChange={(e) => setDExp(Number(e.target.value))} className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              <input type="number" min={0} placeholder="Consultation Fee (INR)" value={dFee} onChange={(e) => setDFee(Number(e.target.value))} className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <input placeholder="Profile Photo URL" value={dPhotoUrl} onChange={(e) => setDPhotoUrl(e.target.value)} className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              <select value={dStatus} onChange={(e) => setDStatus(e.target.value as 'pending' | 'active' | 'inactive' | 'rejected')} className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                <option value="active">Active (Approved)</option>
                <option value="pending">Pending Review</option>
                <option value="inactive">Inactive</option>
                <option value="rejected">Rejected</option>
              </select>
            </div>
            <div className="flex flex-wrap items-center gap-6 text-xs text-slate-700 dark:text-slate-300">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={dVerified} onChange={(e) => setDVerified(e.target.checked)} />
                <span>Verified &amp; published for patient booking</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={dIsDemo} onChange={(e) => setDIsDemo(e.target.checked)} />
                <span>Label as DEMO DATA</span>
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowDoctorForm(false);
                  resetDoctorForm();
                }}
                className="px-4 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700"
              >
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 text-xs font-semibold rounded-lg bg-teal-700 text-white">
                {editingDoctorId ? 'Update Doctor' : 'Save Doctor'}
              </button>
            </div>
          </form>
        )}

        {/* Search & Filter Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="sm:col-span-2 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search hospitals, doctors, districts, specialties..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <select
            value={stateFilter}
            onChange={(e) => setStateFilter(e.target.value)}
            className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            <option value="">All States / UTs ({availableStates.length})</option>
            {availableStates.map((st) => (
              <option key={st} value={st}>{st}</option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')}
            className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active Only</option>
            <option value="inactive">Inactive / Pending</option>
          </select>
        </div>

        {/* Hospitals Table */}
        <div>
          <h2 className="text-lg font-semibold mb-3">
            Registered Hospitals ({filteredHospitals.length} / {hospitals.length})
          </h2>
          {loading ? (
            <div className="text-sm text-slate-500">Loading hospitals...</div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <table className="w-full text-sm text-left">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                  <tr>
                    <th className="py-3 px-4">Code</th>
                    <th className="py-3 px-4">Hospital Name</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4">Location</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {filteredHospitals.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 px-4 text-center text-slate-500">
                        No hospitals match the current filter.
                      </td>
                    </tr>
                  ) : (
                    filteredHospitals.map((h) => (
                      <tr key={h.id}>
                        <td className="py-3 px-4 font-mono whitespace-nowrap">{h.hospitalCode}</td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900 dark:text-white">{h.name}</div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {h.isDemoData ? 'DEMO DATA · ' : ''}
                            {h.specialties.slice(0, 3).join(', ')}
                            {h.specialties.length > 3 ? ` +${h.specialties.length - 3}` : ''}
                          </div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">{h.hospitalType || 'Multi-Speciality'}</td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          {h.city ? `${h.city}, ` : ''}{h.district}, {h.state}
                          {h.pinCode ? ` (${h.pinCode})` : ''}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className={`font-semibold ${h.status === 'active' ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'}`}>
                            {h.status === 'active' ? 'Active' : 'Inactive'}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {h.verified ? 'Verified' : 'Unverified'}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditHospital(h)}
                              className="p-1.5 rounded text-sky-700 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/30"
                              title="Edit Hospital"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleHospitalVerified(h)}
                              className="px-2 py-1 rounded border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
                              title={h.verified ? 'Unverify Hospital' : 'Verify Hospital'}
                            >
                              {h.verified ? 'Unverify' : 'Verify'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleHospitalStatus(h)}
                              className="p-1.5 rounded text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/30"
                              title={h.status === 'active' ? 'Deactivate Hospital' : 'Activate Hospital'}
                            >
                              <Power className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteHospital(h)}
                              className="p-1.5 rounded text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                              title="Delete Hospital"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Doctors Table */}
        <div>
          <h2 className="text-lg font-semibold mb-3">
            Doctor Verification &amp; Assignments ({filteredDoctors.length} / {doctors.length})
          </h2>
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <table className="w-full text-sm text-left">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                <tr>
                  <th className="py-3 px-4">Doctor</th>
                  <th className="py-3 px-4">Specialization</th>
                  <th className="py-3 px-4">Hospital</th>
                  <th className="py-3 px-4">Reg. No.</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {filteredDoctors.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-6 px-4 text-center text-slate-500">
                      No doctors match the current filter.
                    </td>
                  </tr>
                ) : (
                  filteredDoctors.map((d) => {
                    const isLinked =
                      Boolean(d.ownerId) &&
                      d.ownerId !== d.id &&
                      !d.ownerId.startsWith('DOCUID-') &&
                      !d.ownerId.startsWith('demo-');
                    const selfRegistered = d.ownerId === d.id && !d.isDemoData && !d.id.startsWith('DOC-');
                    const accountLinked = isLinked || selfRegistered;
                    return (
                      <tr key={d.id}>
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900 dark:text-white">{d.fullName}</div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {d.qualification ? `${d.qualification} · ` : ''}
                            {d.email}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div>{d.specialization}</div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {d.experienceYears} yrs · ₹{d.consultationFee ?? 0}
                          </div>
                        </td>
                        <td className="py-3 px-4 max-w-[200px]">
                          <div className="truncate">{d.hospitalName || d.hospitalId}</div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {d.district}, {d.state}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono whitespace-nowrap">
                          {d.registrationNumber || 'UNVERIFIED'}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div
                            className={`font-semibold ${
                              d.status === 'rejected'
                                ? 'text-rose-700 dark:text-rose-400'
                                : d.verified && d.status === 'active'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : d.status === 'inactive'
                                    ? 'text-slate-500 dark:text-slate-400'
                                    : 'text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            {d.status === 'rejected'
                              ? 'Rejected'
                              : d.verified && d.status === 'active'
                                ? 'Approved'
                                : d.status === 'inactive'
                                  ? 'Inactive'
                                  : 'Pending Review'}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {d.isDemoData ? 'DEMO DATA · ' : ''}
                            {accountLinked ? 'Account active' : 'Awaiting login'}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditDoctor(d)}
                              className="p-1.5 rounded text-sky-700 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/30"
                              title="Edit Doctor"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            {d.status === 'pending' ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleApproveDoctor(d)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
                                >
                                  <CheckCircle2 className="w-3 h-3" />
                                  <span>Approve</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRejectDoctor(d)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                                >
                                  <XCircle className="w-3 h-3" />
                                  <span>Reject</span>
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleToggleVerifyDoctor(d)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
                                >
                                  <CheckCircle2 className="w-3 h-3" />
                                  <span>{d.verified ? 'Revoke' : 'Approve'}</span>
                                </button>
                                {d.status !== 'rejected' && (
                                  <button
                                    type="button"
                                    onClick={() => handleRejectDoctor(d)}
                                    className="p-1.5 rounded text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                                    title="Reject Doctor"
                                  >
                                    <XCircle className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => handleToggleDoctorStatus(d)}
                              className="p-1.5 rounded text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/30"
                              title={d.status === 'active' ? 'Deactivate Doctor' : 'Activate Doctor'}
                            >
                              <Power className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteDoctor(d)}
                              className="p-1.5 rounded text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                              title="Delete Doctor"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Publish Announcement */}
        <form
          onSubmit={handleAnnouncement}
          className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3"
        >
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Megaphone className="w-4 h-4 text-sky-700 dark:text-sky-400" />
            <span>Publish Hospital Announcement</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select value={annHospitalId} onChange={(e) => setAnnHospitalId(e.target.value)} className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
              {hospitals.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
            </select>
            <input required placeholder="Announcement title" value={annTitle} onChange={(e) => setAnnTitle(e.target.value)} className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          </div>
          <textarea required rows={2} placeholder="Announcement message..." value={annMsg} onChange={(e) => setAnnMsg(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          <button type="submit" className="px-4 py-2 text-xs font-semibold rounded-lg bg-sky-700 text-white hover:bg-sky-800">
            Publish
          </button>
        </form>
      </div>
    </AdminShell>
  );
}
