import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { AI_AGENT_DEFINITIONS } from '../data/agentDefinitions';
import {
  ALL_CATALOG_DOCTORS,
  ALL_CATALOG_HOSPITALS,
  SPECIALTY_CATALOG,
  TARGET_TEN_STATES,
} from '../data/indiaCatalogExpansion';
import {
  INDIAN_STATES,
  INDIAN_UNION_TERRITORIES,
  getDistrictsForRegion,
} from '../data/indianLocations';
import { SYMPTOMS_CATALOG } from '../data/symptomsCatalog';
import type {
  AgentConfigRecord,
  AgentLogRecord,
  AgentStatus,
  AnnouncementRecord,
  AppointmentRecord,
  AppointmentStatus,
  AuditLogRecord,
  DistrictRecord,
  DoctorAvailabilityRecord,
  DoctorProfileRecord,
  DoctorRecord,
  DoctorSymptomLinkRecord,
  HospitalDoctorLinkRecord,
  HospitalRecord,
  HospitalSymptomLinkRecord,
  InsuranceChoice,
  InsuranceSubmissionRecord,
  InvoiceRecord,
  NotificationRecord,
  PatientRecord,
  SpecialtyRecord,
  StateRecord,
  SymptomRecord,
  UrgencyFlag,
  UserRole,
} from '../types';

export function slugDocId(prefix: string, raw: string): string {
  const clean = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return `${prefix}-${clean || 'item'}`;
}

export function makeHospitalDoctorLinkId(hospitalId: string, doctorId: string): string {
  return `${hospitalId}_${doctorId}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
}

export function makeSymptomDoctorLinkId(symptomId: string, doctorId: string): string {
  return `${symptomId}_${doctorId}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
}

export function makeSymptomHospitalLinkId(symptomId: string, hospitalId: string): string {
  return `${symptomId}_${hospitalId}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
}

export function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  const ts = Date.now().toString(36).toUpperCase();
  return `${prefix}-${ts}-${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function makeSlotKey(doctorId: string, date: string, slotTime: string): string {
  const normalizedTime = slotTime.replace(/[^a-zA-Z0-9]/g, '');
  const normalizedDate = date.replace(/[^a-zA-Z0-9]/g, '');
  return `${doctorId}_${normalizedDate}_${normalizedTime}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
}

// ---------- Audit & Notification Helpers ----------
export async function logAudit(entry: {
  action: string;
  actorUid: string;
  actorRole: UserRole;
  targetType: string;
  targetId: string;
  details?: string;
}): Promise<void> {
  const id = makeSafeId('AUD');
  try {
    await setDoc(doc(db, 'auditLogs', id), {
      action: entry.action.slice(0, 120),
      actorUid: entry.actorUid,
      actorRole: entry.actorRole,
      targetType: entry.targetType.slice(0, 80),
      targetId: entry.targetId.slice(0, 128),
      details: (entry.details || '').slice(0, 500),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Audit log write skipped:', err);
  }
}

export async function createNotification(entry: {
  recipientId: string;
  recipientRole: UserRole;
  title: string;
  message: string;
  type: string;
  emailStatus?: 'not_configured' | 'sent' | 'failed' | 'skipped';
}): Promise<string> {
  const id = makeSafeId('NTF');
  try {
    await setDoc(doc(db, 'notifications', id), {
      recipientId: entry.recipientId,
      recipientRole: entry.recipientRole,
      title: entry.title.slice(0, 160),
      message: entry.message.slice(0, 800),
      type: entry.type.slice(0, 60),
      read: false,
      emailStatus: entry.emailStatus || 'not_configured',
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `notifications/${id}`);
  }
}

export async function listNotificationsForUser(uid: string): Promise<NotificationRecord[]> {
  try {
    const q = query(
      collection(db, 'notifications'),
      where('recipientId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(60),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<NotificationRecord, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'notifications');
  }
}

export async function listNotificationsForDoctor(
  uid: string,
  doctorDocId?: string,
): Promise<NotificationRecord[]> {
  const byUid = await listNotificationsForUser(uid);
  if (!doctorDocId || doctorDocId === uid) return byUid;
  const byDoctorId = await listNotificationsForUser(doctorDocId).catch(() => [] as NotificationRecord[]);
  const merged = new Map<string, NotificationRecord>();
  for (const item of [...byUid, ...byDoctorId]) {
    merged.set(item.id, item);
  }
  return Array.from(merged.values()).sort((a, b) => {
    const at = (a.createdAt as { seconds?: number } | undefined)?.seconds || 0;
    const bt = (b.createdAt as { seconds?: number } | undefined)?.seconds || 0;
    return bt - at;
  });
}

export async function markNotificationRead(id: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', id), { read: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `notifications/${id}`);
  }
}

// ---------- Patients ----------
export async function getPatientProfile(uid: string): Promise<PatientRecord | null> {
  try {
    const snap = await getDoc(doc(db, 'patients', uid));
    if (!snap.exists()) return null;
    return { id: snap.id, ...(snap.data() as Omit<PatientRecord, 'id'>) };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `patients/${uid}`);
  }
}

export async function savePatientProfile(
  uid: string,
  payload: Omit<PatientRecord, 'id' | 'ownerId' | 'patientCode' | 'createdAt' | 'updatedAt'>,
  existing?: PatientRecord | null,
): Promise<PatientRecord> {
  try {
    const ref = doc(db, 'patients', uid);
    const patientCode = existing?.patientCode || makeSafeId('PT');
    if (existing) {
      await updateDoc(ref, {
        fullName: payload.fullName.trim().slice(0, 120),
        dob: payload.dob,
        gender: payload.gender || '',
        mobile: payload.mobile.trim().slice(0, 24),
        state: payload.state,
        district: payload.district,
        city: (payload.city || '').trim().slice(0, 100),
        address: payload.address.trim().slice(0, 400),
        emergencyContact: payload.emergencyContact.trim().slice(0, 160),
        medicalNotes: (payload.medicalNotes || '').trim().slice(0, 1500),
        selectedSymptoms: Array.isArray(payload.selectedSymptoms) ? payload.selectedSymptoms.slice(0, 40) : (existing.selectedSymptoms || []),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        patientCode,
        fullName: payload.fullName.trim().slice(0, 120),
        dob: payload.dob,
        gender: payload.gender || '',
        mobile: payload.mobile.trim().slice(0, 24),
        email: payload.email.trim().slice(0, 200),
        state: payload.state,
        district: payload.district,
        city: (payload.city || '').trim().slice(0, 100),
        address: payload.address.trim().slice(0, 400),
        emergencyContact: payload.emergencyContact.trim().slice(0, 160),
        medicalNotes: (payload.medicalNotes || '').trim().slice(0, 1500),
        selectedSymptoms: Array.isArray(payload.selectedSymptoms) ? payload.selectedSymptoms.slice(0, 40) : [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await createNotification({
        recipientId: uid,
        recipientRole: 'patient',
        title: 'Welcome to Healora AI',
        message: `Your patient profile (${patientCode}) has been registered. You can now search for hospitals and specialists.`,
        type: 'registration',
        emailStatus: 'not_configured',
      });
      await logAudit({
        action: 'patient_registered',
        actorUid: uid,
        actorRole: 'patient',
        targetType: 'patient',
        targetId: uid,
        details: `Registered patient ${patientCode}`,
      });
    }
    const updated = await getDoc(ref);
    return { id: updated.id, ...(updated.data() as Omit<PatientRecord, 'id'>) };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `patients/${uid}`);
  }
}

export async function listAllPatients(): Promise<PatientRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'patients'), limit(200)));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PatientRecord, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'patients');
  }
}

// ---------- Reference Collections (States, Districts, Specialties, Hospital-Doctor Links) ----------
export async function listActiveStates(): Promise<StateRecord[]> {
  try {
    const q = query(collection(db, 'states'), where('status', '==', 'active'), limit(60));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<StateRecord, 'id'>) }))
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    return [];
  }
}

export async function listActiveDistrictsByState(stateName: string): Promise<DistrictRecord[]> {
  if (!stateName) return [];
  try {
    const q = query(
      collection(db, 'districts'),
      where('stateName', '==', stateName),
      where('status', '==', 'active'),
      limit(120),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<DistrictRecord, 'id'>) }))
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    return [];
  }
}

export async function listActiveSpecialties(): Promise<SpecialtyRecord[]> {
  try {
    const q = query(collection(db, 'specialties'), where('status', '==', 'active'), limit(60));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<SpecialtyRecord, 'id'>) }))
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    return [];
  }
}

export async function listActiveSymptoms(): Promise<SymptomRecord[]> {
  try {
    const q = query(collection(db, 'symptoms'), where('status', '==', 'active'), limit(300));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<SymptomRecord, 'id'>) }))
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    return [];
  }
}

export async function listAllSymptomsAdmin(): Promise<SymptomRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'symptoms'), limit(350)));
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<SymptomRecord, 'id'>) }))
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'symptoms');
  }
}

export async function adminUpsertSymptom(
  id: string | null,
  data: {
    name: string;
    category: string;
    specializations: string[];
    description?: string;
    status: 'active' | 'inactive';
  },
  actorUid: string,
): Promise<string> {
  const symptomId = id || slugDocId('sy', data.name);
  const name = data.name.trim().slice(0, 120);
  const sanitized = {
    symptomId,
    name,
    letter: name.charAt(0).toUpperCase() || 'A',
    category: data.category.trim().slice(0, 80) || 'General',
    specializations: Array.isArray(data.specializations) ? data.specializations.slice(0, 10) : [],
    description: (data.description || '').trim().slice(0, 400),
    status: data.status,
  };
  try {
    await setDoc(doc(db, 'symptoms', symptomId), {
      ...sanitized,
      updatedAt: serverTimestamp(),
    });
    await logAudit({
      action: id ? 'symptom_updated' : 'symptom_created',
      actorUid,
      actorRole: 'admin',
      targetType: 'symptom',
      targetId: symptomId,
      details: `${sanitized.name} (${sanitized.specializations.join(', ')})`,
    });
    return symptomId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `symptoms/${symptomId}`);
  }
}

export async function adminDeleteSymptom(symptomId: string, actorUid: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'symptoms', symptomId));
    await logAudit({
      action: 'symptom_deleted',
      actorUid,
      actorRole: 'admin',
      targetType: 'symptom',
      targetId: symptomId,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `symptoms/${symptomId}`);
  }
}

export async function listActiveDoctorSymptomLinks(): Promise<DoctorSymptomLinkRecord[]> {
  try {
    const q = query(collection(db, 'doctorSymptoms'), where('status', '==', 'active'), limit(1000));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DoctorSymptomLinkRecord, 'id'>) }));
  } catch {
    return [];
  }
}

export async function listActiveHospitalSymptomLinks(): Promise<HospitalSymptomLinkRecord[]> {
  try {
    const q = query(collection(db, 'hospitalSymptoms'), where('status', '==', 'active'), limit(1000));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<HospitalSymptomLinkRecord, 'id'>) }));
  } catch {
    return [];
  }
}

export async function adminSetSymptomDoctorLinks(
  symptom: { id: string; name: string },
  doctors: DoctorRecord[],
): Promise<void> {
  try {
    const existingSnap = await getDocs(
      query(collection(db, 'doctorSymptoms'), where('symptomId', '==', symptom.id), limit(200)),
    ).catch(() => null);
    const keepIds = new Set(doctors.map((d) => makeSymptomDoctorLinkId(symptom.id, d.id)));
    const batch = writeBatch(db);
    if (existingSnap) {
      for (const docSnap of existingSnap.docs) {
        if (!keepIds.has(docSnap.id)) {
          batch.delete(docSnap.ref);
        }
      }
    }
    for (const d of doctors) {
      const linkId = makeSymptomDoctorLinkId(symptom.id, d.id);
      batch.set(doc(db, 'doctorSymptoms', linkId), {
        linkId,
        symptomId: symptom.id,
        symptomName: symptom.name,
        doctorId: d.id,
        doctorName: d.fullName,
        specialization: d.specialization,
        hospitalId: d.hospitalId,
        state: d.state,
        district: d.district,
        status: d.verified && d.status === 'active' ? 'active' : 'inactive',
        isDemoData: Boolean(d.isDemoData),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'doctorSymptoms');
  }
}

export async function adminSetSymptomHospitalLinks(
  symptom: { id: string; name: string },
  hospitals: HospitalRecord[],
): Promise<void> {
  try {
    const existingSnap = await getDocs(
      query(collection(db, 'hospitalSymptoms'), where('symptomId', '==', symptom.id), limit(200)),
    ).catch(() => null);
    const keepIds = new Set(hospitals.map((h) => makeSymptomHospitalLinkId(symptom.id, h.id)));
    const batch = writeBatch(db);
    if (existingSnap) {
      for (const docSnap of existingSnap.docs) {
        if (!keepIds.has(docSnap.id)) {
          batch.delete(docSnap.ref);
        }
      }
    }
    for (const h of hospitals) {
      const linkId = makeSymptomHospitalLinkId(symptom.id, h.id);
      batch.set(doc(db, 'hospitalSymptoms', linkId), {
        linkId,
        symptomId: symptom.id,
        symptomName: symptom.name,
        hospitalId: h.id,
        hospitalName: h.name,
        state: h.state,
        district: h.district,
        specializations: (h.specialties || []).slice(0, 30),
        status: h.status === 'active' ? 'active' : 'inactive',
        isDemoData: Boolean(h.isDemoData),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'hospitalSymptoms');
  }
}

export async function listDoctorAvailability(doctorId?: string): Promise<DoctorAvailabilityRecord[]> {
  try {
    const q = doctorId
      ? query(collection(db, 'doctorAvailability'), where('doctorId', '==', doctorId), limit(10))
      : query(collection(db, 'doctorAvailability'), where('status', '==', 'available'), limit(300));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DoctorAvailabilityRecord, 'id'>) }));
  } catch {
    return [];
  }
}

export async function upsertDoctorAvailability(data: {
  doctorId: string;
  hospitalId: string;
  availableDays: string;
  consultationHours: string;
  availableSlots: string[];
  status: 'available' | 'busy' | 'unavailable';
}): Promise<void> {
  const availabilityId = `av-${data.doctorId}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
  try {
    await setDoc(doc(db, 'doctorAvailability', availabilityId), {
      availabilityId,
      doctorId: data.doctorId,
      hospitalId: data.hospitalId,
      availableDays: data.availableDays.trim().slice(0, 120) || 'Mon–Sat',
      consultationHours: data.consultationHours.trim().slice(0, 160),
      availableSlots: data.availableSlots.slice(0, 24),
      status: data.status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `doctorAvailability/${availabilityId}`);
  }
}

export async function listActiveHospitalDoctorLinks(): Promise<HospitalDoctorLinkRecord[]> {
  try {
    const q = query(collection(db, 'hospital_doctors'), where('status', '==', 'active'), limit(500));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<HospitalDoctorLinkRecord, 'id'>) }));
  } catch {
    return [];
  }
}

export async function listHospitalDoctorLinksByHospital(hospitalId: string): Promise<HospitalDoctorLinkRecord[]> {
  try {
    const q = query(
      collection(db, 'hospital_doctors'),
      where('hospitalId', '==', hospitalId),
      where('status', '==', 'active'),
      limit(120),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<HospitalDoctorLinkRecord, 'id'>) }));
  } catch {
    return [];
  }
}

// ---------- Hospitals ----------
export async function listActiveHospitals(): Promise<HospitalRecord[]> {
  try {
    const q = query(collection(db, 'hospitals'), where('status', '==', 'active'), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<HospitalRecord, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'hospitals');
  }
}

export async function listAllHospitalsAdmin(): Promise<HospitalRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'hospitals'), limit(200)));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<HospitalRecord, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'hospitals');
  }
}

export async function getHospitalById(hospitalId: string): Promise<HospitalRecord | null> {
  try {
    const snap = await getDoc(doc(db, 'hospitals', hospitalId));
    if (!snap.exists()) return null;
    return { id: snap.id, ...(snap.data() as Omit<HospitalRecord, 'id'>) };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `hospitals/${hospitalId}`);
  }
}

export async function upsertHospital(
  id: string | null,
  data: Omit<HospitalRecord, 'id' | 'createdAt' | 'updatedAt'>,
  actorUid: string,
): Promise<string> {
  const hospitalId = id || makeSafeId('HOSP');
  const ref = doc(db, 'hospitals', hospitalId);
  const sanitized = {
    hospitalCode: data.hospitalCode.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || makeSafeId('HA'),
    name: data.name.trim().slice(0, 160),
    photoUrl: (data.photoUrl || '').trim().slice(0, 500),
    address: data.address.trim().slice(0, 400),
    state: data.state,
    district: data.district,
    city: (data.city || '').trim().slice(0, 100),
    pinCode: (data.pinCode || '').trim().slice(0, 12),
    hospitalType: (data.hospitalType || 'Multi-Speciality') as 'Government' | 'Private' | 'Multi-Speciality',
    website: (data.website || '').trim().slice(0, 300),
    verified: Boolean(data.verified),
    phone: data.phone.trim().slice(0, 40),
    email: data.email.trim().slice(0, 200),
    facilities: Array.isArray(data.facilities) ? data.facilities.slice(0, 30) : [],
    departments: Array.isArray(data.departments) ? data.departments.slice(0, 30) : [],
    specialties: Array.isArray(data.specialties) ? data.specialties.slice(0, 30) : [],
    workingHours: data.workingHours.trim().slice(0, 160),
    acceptedInsurance: Array.isArray(data.acceptedInsurance) ? data.acceptedInsurance.slice(0, 25) : [],
    insurancePlans: Array.isArray(data.insurancePlans) ? data.insurancePlans.slice(0, 25) : [],
    eligibleServices: (data.eligibleServices || '').slice(0, 500),
    coverageConditions: (data.coverageConditions || '').slice(0, 600),
    requiredDocuments: Array.isArray(data.requiredDocuments) ? data.requiredDocuments.slice(0, 20) : [],
    exclusions: (data.exclusions || '').slice(0, 500),
    claimRequirements: (data.claimRequirements || '').slice(0, 500),
    status: data.status,
    description: (data.description || '').trim().slice(0, 600),
    isDemoData: Boolean(data.isDemoData),
  };
  try {
    if (id) {
      await updateDoc(ref, {
        ...sanitized,
        updatedAt: serverTimestamp(),
      });
      await logAudit({
        action: 'hospital_updated',
        actorUid,
        actorRole: 'admin',
        targetType: 'hospital',
        targetId: hospitalId,
        details: `${sanitized.name} (${sanitized.status})`,
      });
    } else {
      await setDoc(ref, {
        ...sanitized,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logAudit({
        action: 'hospital_created',
        actorUid,
        actorRole: 'admin',
        targetType: 'hospital',
        targetId: hospitalId,
        details: sanitized.name,
      });
    }
    // Automatically keep matching hospitalSymptoms links in sync
    try {
      const syms = await listActiveSymptoms();
      const specSet = new Set(sanitized.specialties.map((s) => s.toLowerCase()));
      const matched = syms.filter((sy) => sy.specializations.some((sp) => specSet.has(sp.toLowerCase())));
      if (matched.length > 0) {
        const batch = writeBatch(db);
        for (const sy of matched.slice(0, 40)) {
          const linkId = makeSymptomHospitalLinkId(sy.id, hospitalId);
          batch.set(doc(db, 'hospitalSymptoms', linkId), {
            linkId,
            symptomId: sy.id,
            symptomName: sy.name,
            hospitalId,
            hospitalName: sanitized.name,
            state: sanitized.state,
            district: sanitized.district,
            specializations: sanitized.specialties,
            status: sanitized.status === 'active' ? 'active' : 'inactive',
            isDemoData: sanitized.isDemoData,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      }
    } catch {
      // Non-blocking sync
    }
    return hospitalId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `hospitals/${hospitalId}`);
  }
}

export async function removeHospital(hospitalId: string, actorUid: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'hospitals', hospitalId));
    await logAudit({
      action: 'hospital_deleted',
      actorUid,
      actorRole: 'admin',
      targetType: 'hospital',
      targetId: hospitalId,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `hospitals/${hospitalId}`);
  }
}

// ---------- Doctors & Public Profiles ----------
export async function getDoctorRecord(doctorId: string): Promise<DoctorRecord | null> {
  try {
    const snap = await getDoc(doc(db, 'doctors', doctorId));
    if (!snap.exists()) return null;
    return { id: snap.id, ...(snap.data() as Omit<DoctorRecord, 'id'>) };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `doctors/${doctorId}`);
  }
}

export async function findAndLinkDoctorByEmail(uid: string, email: string): Promise<DoctorRecord | null> {
  const emailLower = email.trim().toLowerCase();
  if (!uid || !emailLower) return null;
  try {
    const linkRef = doc(db, 'doctorLinks', uid);
    const linkSnap = await getDoc(linkRef);
    if (linkSnap.exists()) {
      const linkedDoctorId = String((linkSnap.data() as { doctorId?: string }).doctorId || '');
      if (linkedDoctorId) {
        const linkedDoc = await getDoc(doc(db, 'doctors', linkedDoctorId));
        if (linkedDoc.exists()) {
          return { id: linkedDoc.id, ...(linkedDoc.data() as Omit<DoctorRecord, 'id'>) };
        }
      }
      return null;
    }

    const q = query(
      collection(db, 'doctors'),
      where('email', '==', emailLower),
      limit(1),
    );
    const snap = await getDocs(q);
    if (snap.empty) return null;

    const matched = snap.docs[0];
    const data = matched.data() as Omit<DoctorRecord, 'id'>;
    const isClaimablePlaceholder =
      data.ownerId === matched.id ||
      data.ownerId.startsWith('DOCUID-') ||
      data.ownerId.startsWith('demo-');

    if (data.ownerId !== uid && !isClaimablePlaceholder) {
      return null;
    }

    if (data.ownerId !== uid) {
      await updateDoc(doc(db, 'doctors', matched.id), {
        ownerId: uid,
        updatedAt: serverTimestamp(),
      });
    }

    await setDoc(linkRef, {
      ownerId: uid,
      doctorId: matched.id,
      email: emailLower,
      createdAt: serverTimestamp(),
    });

    await logAudit({
      action: 'doctor_account_linked_by_email',
      actorUid: uid,
      actorRole: 'doctor',
      targetType: 'doctor',
      targetId: matched.id,
      details: `Linked Google sign-in (${emailLower}) to doctor record ${matched.id}`,
    });

    return { id: matched.id, ...data, ownerId: uid };
  } catch (err) {
    console.warn('Doctor email auto-link skipped:', err);
    return null;
  }
}

export async function registerDoctor(
  uid: string,
  data: Omit<DoctorRecord, 'id' | 'ownerId' | 'verified' | 'status' | 'createdAt' | 'updatedAt'>,
): Promise<DoctorRecord> {
  const ref = doc(db, 'doctors', uid);
  try {
    await setDoc(ref, {
      ownerId: uid,
      fullName: data.fullName.trim().slice(0, 120),
      email: (data.email || '').trim().toLowerCase().slice(0, 200),
      mobile: data.mobile.trim().slice(0, 24),
      qualification: (data.qualification || '').trim().slice(0, 160),
      designation: (data.designation || 'Consultant Specialist').trim().slice(0, 120),
      specialization: data.specialization.trim().slice(0, 120),
      hospitalId: data.hospitalId,
      hospitalName: (data.hospitalName || '').trim().slice(0, 160),
      state: data.state,
      district: data.district,
      city: (data.city || '').trim().slice(0, 100),
      experienceYears: Number(data.experienceYears) || 0,
      availableDays: (data.availableDays || 'Mon–Sat').trim().slice(0, 120),
      consultationHours: (data.consultationHours || '09:00 AM – 05:00 PM').trim().slice(0, 160),
      consultationFee: Number(data.consultationFee ?? 0) || 0,
      availableSlots: Array.isArray(data.availableSlots) ? data.availableSlots.slice(0, 24) : [],
      registrationNumber: (data.registrationNumber || 'UNVERIFIED').trim().slice(0, 80),
      photoUrl: (data.photoUrl || '').trim().slice(0, 500),
      verified: false,
      status: 'pending',
      isDemoData: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await createNotification({
      recipientId: uid,
      recipientRole: 'doctor',
      title: 'Doctor Registration Submitted',
      message: `Your profile for ${data.hospitalName || 'selected hospital'} is pending administrator credential verification before accessing patient records.`.slice(0, 800),
      type: 'registration',
      emailStatus: 'not_configured',
    }).catch(() => null);
    await logAudit({
      action: 'doctor_registered_pending',
      actorUid: uid,
      actorRole: 'doctor',
      targetType: 'doctor',
      targetId: uid,
      details: `${data.fullName} (${data.specialization})`.slice(0, 500),
    }).catch(() => null);
    const snap = await getDoc(ref);
    return { id: snap.id, ...(snap.data() as Omit<DoctorRecord, 'id'>) };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `doctors/${uid}`);
  }
}

export async function listVerifiedDoctorsByHospital(hospitalId: string): Promise<DoctorProfileRecord[]> {
  try {
    const q = query(
      collection(db, 'doctorProfiles'),
      where('hospitalId', '==', hospitalId),
      where('verified', '==', true),
      where('status', '==', 'active'),
      limit(100),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DoctorProfileRecord, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'doctorProfiles');
  }
}

export async function listAllVerifiedDoctorProfiles(): Promise<DoctorProfileRecord[]> {
  try {
    const q = query(
      collection(db, 'doctorProfiles'),
      where('verified', '==', true),
      where('status', '==', 'active'),
      limit(200),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DoctorProfileRecord, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'doctorProfiles');
  }
}

export async function listAllDoctorsAdmin(): Promise<DoctorRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'doctors'), limit(200)));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DoctorRecord, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'doctors');
  }
}

export async function adminUpsertDoctor(
  id: string | null,
  data: Omit<DoctorRecord, 'id' | 'createdAt' | 'updatedAt'>,
  actorUid: string,
): Promise<string> {
  const doctorId = id || makeSafeId('DOC');
  const docRef = doc(db, 'doctors', doctorId);
  const pubRef = doc(db, 'doctorProfiles', doctorId);
  const linkId = makeHospitalDoctorLinkId(data.hospitalId, doctorId);
  const linkRef = doc(db, 'hospital_doctors', linkId);
  const sanitized = {
    ownerId: data.ownerId || doctorId,
    fullName: data.fullName.trim().slice(0, 120),
    email: data.email.trim().toLowerCase().slice(0, 200),
    mobile: data.mobile.trim().slice(0, 24),
    qualification: (data.qualification || '').trim().slice(0, 160),
    designation: data.designation.trim().slice(0, 120),
    specialization: data.specialization.trim().slice(0, 120),
    hospitalId: data.hospitalId,
    hospitalName: (data.hospitalName || '').trim().slice(0, 160),
    state: data.state,
    district: data.district,
    city: (data.city || '').trim().slice(0, 100),
    experienceYears: Number(data.experienceYears) || 0,
    availableDays: (data.availableDays || 'Mon–Sat').trim().slice(0, 120),
    consultationHours: data.consultationHours.trim().slice(0, 160),
    consultationFee: Number(data.consultationFee ?? 0) || 0,
    availableSlots: Array.isArray(data.availableSlots) ? data.availableSlots.slice(0, 24) : [],
    registrationNumber: (data.registrationNumber || 'UNVERIFIED').trim().slice(0, 80),
    photoUrl: (data.photoUrl || '').trim().slice(0, 500),
    verified: Boolean(data.verified),
    status: data.status,
    isDemoData: Boolean(data.isDemoData),
  };
  const isPublicActive = sanitized.verified && sanitized.status === 'active';
  try {
    const batch = writeBatch(db);
    if (id) {
      batch.update(docRef, { ...sanitized, updatedAt: serverTimestamp() });
    } else {
      batch.set(docRef, {
        ...sanitized,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(pubRef, {
      doctorId,
      fullName: sanitized.fullName,
      qualification: sanitized.qualification,
      designation: sanitized.designation,
      specialization: sanitized.specialization,
      hospitalId: sanitized.hospitalId,
      hospitalName: sanitized.hospitalName,
      experienceYears: sanitized.experienceYears,
      availableDays: sanitized.availableDays,
      consultationHours: sanitized.consultationHours,
      consultationFee: sanitized.consultationFee,
      availableSlots: sanitized.availableSlots,
      photoUrl: sanitized.photoUrl,
      verified: isPublicActive,
      status: isPublicActive ? 'active' : 'inactive',
      isDemoData: sanitized.isDemoData,
      updatedAt: serverTimestamp(),
    });
    batch.set(linkRef, {
      linkId,
      hospitalId: sanitized.hospitalId,
      doctorId,
      hospitalName: sanitized.hospitalName,
      doctorName: sanitized.fullName,
      specialization: sanitized.specialization,
      status: isPublicActive ? 'active' : 'inactive',
      isDemoData: sanitized.isDemoData,
      updatedAt: serverTimestamp(),
    });
    const availabilityId = `av-${doctorId}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
    batch.set(doc(db, 'doctorAvailability', availabilityId), {
      availabilityId,
      doctorId,
      hospitalId: sanitized.hospitalId,
      availableDays: sanitized.availableDays || 'Mon–Sat',
      consultationHours: sanitized.consultationHours,
      availableSlots: sanitized.availableSlots,
      status: isPublicActive ? 'available' : 'unavailable',
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    // Automatically sync matching doctorSymptoms links when doctor is updated/approved
    try {
      const syms = await listActiveSymptoms();
      const docSpecLower = sanitized.specialization.toLowerCase();
      const matched = syms.filter((sy) => sy.specializations.some((sp) => sp.toLowerCase() === docSpecLower));
      if (matched.length > 0) {
        const sBatch = writeBatch(db);
        for (const sy of matched.slice(0, 40)) {
          const sLinkId = makeSymptomDoctorLinkId(sy.id, doctorId);
          sBatch.set(doc(db, 'doctorSymptoms', sLinkId), {
            linkId: sLinkId,
            symptomId: sy.id,
            symptomName: sy.name,
            doctorId,
            doctorName: sanitized.fullName,
            specialization: sanitized.specialization,
            hospitalId: sanitized.hospitalId,
            state: sanitized.state,
            district: sanitized.district,
            status: isPublicActive ? 'active' : 'inactive',
            isDemoData: sanitized.isDemoData,
            updatedAt: serverTimestamp(),
          });
        }
        await sBatch.commit();
      }
    } catch {
      // Non-blocking sync
    }
    await logAudit({
      action: data.verified ? 'doctor_verified_saved' : 'doctor_updated',
      actorUid,
      actorRole: 'admin',
      targetType: 'doctor',
      targetId: doctorId,
      details: `${sanitized.fullName} — verified:${sanitized.verified}, status:${sanitized.status}`,
    });
    return doctorId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `doctors/${doctorId}`);
  }
}

export async function adminDeleteDoctor(doctorId: string, actorUid: string): Promise<void> {
  try {
    const linkSnap = await getDocs(
      query(collection(db, 'hospital_doctors'), where('doctorId', '==', doctorId), limit(20)),
    ).catch(() => null);
    const batch = writeBatch(db);
    batch.delete(doc(db, 'doctors', doctorId));
    batch.delete(doc(db, 'doctorProfiles', doctorId));
    if (linkSnap) {
      for (const l of linkSnap.docs) {
        batch.delete(l.ref);
      }
    }
    await batch.commit();
    await logAudit({
      action: 'doctor_deleted',
      actorUid,
      actorRole: 'admin',
      targetType: 'doctor',
      targetId: doctorId,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `doctors/${doctorId}`);
  }
}

// ---------- Appointments & Atomic Slot Locking ----------
export async function listBookedSlots(doctorId: string, date: string): Promise<string[]> {
  try {
    const q = query(
      collection(db, 'appointmentSlots'),
      where('doctorId', '==', doctorId),
      where('date', '==', date),
      where('status', '==', 'booked'),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => String((d.data() as { slotTime?: string }).slotTime || ''));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'appointmentSlots');
  }
}

export async function bookAppointmentAtomic(input: {
  patientId: string;
  patientCode?: string;
  patientName: string;
  hospitalId: string;
  hospitalName: string;
  doctorId: string;
  doctorName: string;
  doctorSpecialization: string;
  date: string;
  slotTime: string;
  consultationType: 'In-Person' | 'Teleconsultation';
  consultationFee: number;
  symptoms: string;
  selectedSymptoms?: string[];
  aiSummary?: string;
  aiUrgencyFlag?: UrgencyFlag;
  aiUrgencyReason?: string;
  skipPatientNotification?: boolean;
}): Promise<AppointmentRecord> {
  const appointmentId = makeSafeId('APT');
  const slotKey = makeSlotKey(input.doctorId, input.date, input.slotTime);
  const aptRef = doc(db, 'appointments', appointmentId);
  const slotRef = doc(db, 'appointmentSlots', slotKey);

  try {
    const safePatientName = (input.patientName || 'Patient').trim().slice(0, 120) || 'Patient';
    const safeDoctorName = (input.doctorName || 'Doctor').trim().slice(0, 120) || 'Doctor';
    const safeHospitalName = (input.hospitalName || '').trim().slice(0, 160);
    const safeSpecialization = (input.doctorSpecialization || '').trim().slice(0, 120);
    const safePatientCode = (input.patientCode || '').trim().slice(0, 40);
    const safeSlotTime = (input.slotTime || '').trim().slice(0, 40);

    await runTransaction(db, async (tx) => {
      const slotSnap = await tx.get(slotRef);
      if (slotSnap.exists() && slotSnap.data()?.status === 'booked') {
        throw new Error('This time slot has just been booked by another patient. Please pick another slot.');
      }

      tx.set(slotRef, {
        doctorId: input.doctorId,
        hospitalId: input.hospitalId,
        date: input.date,
        slotTime: safeSlotTime,
        appointmentId,
        patientId: input.patientId,
        status: 'booked',
        createdAt: serverTimestamp(),
      });

      tx.set(aptRef, {
        appointmentCode: appointmentId,
        patientId: input.patientId,
        patientCode: safePatientCode,
        patientName: safePatientName,
        hospitalId: input.hospitalId,
        hospitalName: safeHospitalName,
        doctorId: input.doctorId,
        doctorName: safeDoctorName,
        doctorSpecialization: safeSpecialization,
        date: input.date,
        slotTime: safeSlotTime,
        slotKey,
        consultationType: input.consultationType,
        consultationFee: Math.max(0, Math.min(1000000, Number(input.consultationFee) || 0)),
        symptoms: input.symptoms.slice(0, 1500),
        selectedSymptoms: Array.isArray(input.selectedSymptoms) ? input.selectedSymptoms.slice(0, 40) : [],
        aiSummary: (input.aiSummary || '').slice(0, 1500),
        aiUrgencyFlag: input.aiUrgencyFlag || 'unassessed',
        aiUrgencyReason: (input.aiUrgencyReason || '').slice(0, 600),
        status: 'pending',
        insuranceChoice: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    // Notify patient and doctor (non-blocking so secondary writes never fail a committed booking)
    if (!input.skipPatientNotification) {
      await createNotification({
        recipientId: input.patientId,
        recipientRole: 'patient',
        title: 'Appointment Requested',
        message: `Your appointment (${appointmentId}) with ${safeDoctorName} on ${input.date} at ${safeSlotTime} is confirmed as pending hospital review.`.slice(0, 800),
        type: 'appointment_booked',
        emailStatus: 'not_configured',
      }).catch(() => null);
    }

    await createNotification({
      recipientId: input.doctorId,
      recipientRole: 'doctor',
      title: 'New Appointment Request',
      message: `${safePatientName} requested an appointment (${appointmentId}) on ${input.date} at ${safeSlotTime}.`.slice(0, 800),
      type: 'appointment_request',
      emailStatus: 'not_configured',
    }).catch(() => null);

    await logAudit({
      action: 'appointment_booked',
      actorUid: input.patientId,
      actorRole: 'patient',
      targetType: 'appointment',
      targetId: appointmentId,
      details: `${safeDoctorName} on ${input.date} ${safeSlotTime}`.slice(0, 500),
    }).catch(() => null);

    const created = await getDoc(aptRef);
    return { id: created.id, ...(created.data() as Omit<AppointmentRecord, 'id'>) };
  } catch (error) {
    if (error instanceof Error && error.message.includes('just been booked')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `appointments/${appointmentId}`);
  }
}

export async function listPatientAppointments(patientId: string): Promise<AppointmentRecord[]> {
  try {
    const q = query(
      collection(db, 'appointments'),
      where('patientId', '==', patientId),
      orderBy('createdAt', 'desc'),
      limit(100),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AppointmentRecord, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'appointments');
  }
}

export async function listDoctorAppointments(doctorId: string): Promise<AppointmentRecord[]> {
  try {
    const q = query(
      collection(db, 'appointments'),
      where('doctorId', '==', doctorId),
      orderBy('createdAt', 'desc'),
      limit(150),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AppointmentRecord, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'appointments');
  }
}

export async function listAllAppointmentsAdmin(): Promise<AppointmentRecord[]> {
  try {
    const q = query(collection(db, 'appointments'), orderBy('createdAt', 'desc'), limit(250));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AppointmentRecord, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'appointments');
  }
}

export async function getAppointmentById(appointmentId: string): Promise<AppointmentRecord | null> {
  try {
    const snap = await getDoc(doc(db, 'appointments', appointmentId));
    if (!snap.exists()) return null;
    return { id: snap.id, ...(snap.data() as Omit<AppointmentRecord, 'id'>) };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `appointments/${appointmentId}`);
  }
}

export async function updateAppointmentStatus(
  appointment: AppointmentRecord,
  newStatus: AppointmentStatus,
  actorUid: string,
  actorRole: UserRole,
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'appointments', appointment.id), {
      status: newStatus,
      updatedAt: serverTimestamp(),
    });
    if (newStatus === 'cancelled' && appointment.slotKey) {
      batch.update(doc(db, 'appointmentSlots', appointment.slotKey), {
        status: 'released',
      });
    }
    await batch.commit();

    // Notify opposite party
    if (actorRole === 'doctor' || actorRole === 'admin') {
      await createNotification({
        recipientId: appointment.patientId,
        recipientRole: 'patient',
        title: `Appointment ${newStatus.charAt(0).toUpperCase() + newStatus.slice(1)}`,
        message: `Your appointment (${appointment.appointmentCode}) with ${appointment.doctorName} on ${appointment.date} at ${appointment.slotTime} is now ${newStatus}.`,
        type: 'appointment_status',
        emailStatus: 'not_configured',
      });
    }
    if (actorRole === 'patient') {
      await createNotification({
        recipientId: appointment.doctorId,
        recipientRole: 'doctor',
        title: 'Appointment Cancelled by Patient',
        message: `${appointment.patientName} cancelled appointment ${appointment.appointmentCode} (${appointment.date} ${appointment.slotTime}).`,
        type: 'appointment_cancelled',
        emailStatus: 'not_configured',
      });
    }
    await logAudit({
      action: `appointment_${newStatus}`,
      actorUid,
      actorRole,
      targetType: 'appointment',
      targetId: appointment.id,
      details: `${appointment.appointmentCode} -> ${newStatus}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `appointments/${appointment.id}`);
  }
}

export async function rescheduleAppointment(
  appointment: AppointmentRecord,
  newDate: string,
  newSlotTime: string,
  actorUid: string,
): Promise<void> {
  const newSlotKey = makeSlotKey(appointment.doctorId, newDate, newSlotTime);
  const oldSlotRef = doc(db, 'appointmentSlots', appointment.slotKey);
  const newSlotRef = doc(db, 'appointmentSlots', newSlotKey);
  const aptRef = doc(db, 'appointments', appointment.id);
  try {
    await runTransaction(db, async (tx) => {
      const targetSnap = await tx.get(newSlotRef);
      if (targetSnap.exists() && targetSnap.data()?.status === 'booked') {
        throw new Error('The selected new slot is already booked. Please choose another time.');
      }
      tx.set(newSlotRef, {
        doctorId: appointment.doctorId,
        hospitalId: appointment.hospitalId,
        date: newDate,
        slotTime: newSlotTime,
        appointmentId: appointment.id,
        patientId: appointment.patientId,
        status: 'booked',
        createdAt: serverTimestamp(),
      });
      if (newSlotKey !== appointment.slotKey) {
        tx.update(oldSlotRef, { status: 'released' });
      }
      tx.update(aptRef, {
        date: newDate,
        slotTime: newSlotTime,
        slotKey: newSlotKey,
        updatedAt: serverTimestamp(),
      });
    });

    await createNotification({
      recipientId: appointment.doctorId,
      recipientRole: 'doctor',
      title: 'Appointment Rescheduled',
      message: `${appointment.patientName} rescheduled ${appointment.appointmentCode} to ${newDate} at ${newSlotTime}.`,
      type: 'appointment_rescheduled',
      emailStatus: 'not_configured',
    });
    await logAudit({
      action: 'appointment_rescheduled',
      actorUid,
      actorRole: 'patient',
      targetType: 'appointment',
      targetId: appointment.id,
      details: `${newDate} ${newSlotTime}`,
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('already booked')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `appointments/${appointment.id}`);
  }
}

export async function rescheduleAppointmentByDoctor(
  appointment: AppointmentRecord,
  newDate: string,
  newSlotTime: string,
  actorUid: string,
): Promise<void> {
  const newSlotKey = makeSlotKey(appointment.doctorId, newDate, newSlotTime);
  const oldSlotRef = doc(db, 'appointmentSlots', appointment.slotKey);
  const newSlotRef = doc(db, 'appointmentSlots', newSlotKey);
  const aptRef = doc(db, 'appointments', appointment.id);
  try {
    await runTransaction(db, async (tx) => {
      const targetSnap = await tx.get(newSlotRef);
      if (targetSnap.exists() && targetSnap.data()?.status === 'booked') {
        throw new Error('The selected time slot is already booked. Please choose another time.');
      }
      tx.set(newSlotRef, {
        doctorId: appointment.doctorId,
        hospitalId: appointment.hospitalId,
        date: newDate,
        slotTime: newSlotTime,
        appointmentId: appointment.id,
        patientId: appointment.patientId,
        status: 'booked',
        createdAt: serverTimestamp(),
      });
      if (newSlotKey !== appointment.slotKey) {
        tx.update(oldSlotRef, { status: 'released' });
      }
      tx.update(aptRef, {
        date: newDate,
        slotTime: newSlotTime,
        slotKey: newSlotKey,
        updatedAt: serverTimestamp(),
      });
    });

    await createNotification({
      recipientId: appointment.patientId,
      recipientRole: 'patient',
      title: 'Appointment Rescheduled by Doctor',
      message: `${appointment.doctorName} rescheduled your appointment (${appointment.appointmentCode}) to ${newDate} at ${newSlotTime}.`,
      type: 'appointment_rescheduled',
      emailStatus: 'not_configured',
    });
    await logAudit({
      action: 'appointment_rescheduled_by_doctor',
      actorUid,
      actorRole: 'doctor',
      targetType: 'appointment',
      targetId: appointment.id,
      details: `${newDate} ${newSlotTime}`,
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('already booked')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `appointments/${appointment.id}`);
  }
}

export async function updateAppointmentInsuranceChoice(
  appointmentId: string,
  choice: InsuranceChoice,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'appointments', appointmentId), {
      insuranceChoice: choice,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `appointments/${appointmentId}`);
  }
}

// ---------- Insurance Submissions ----------
export async function submitInsuranceInfo(
  input: Omit<InsuranceSubmissionRecord, 'id' | 'reviewStatus' | 'confirmedCoverageAmount' | 'createdAt' | 'updatedAt'>,
): Promise<string> {
  const id = makeSafeId('INS');
  try {
    const safeProvider = input.provider.trim().slice(0, 140);
    await setDoc(doc(db, 'insuranceSubmissions', id), {
      ...input,
      provider: safeProvider,
      policyNumber: input.policyNumber.trim().slice(0, 80),
      policyholderName: input.policyholderName.trim().slice(0, 120),
      memberId: input.memberId.trim().slice(0, 80),
      policyDetails: (input.policyDetails || '').slice(0, 1000),
      documentName: (input.documentName || '').slice(0, 200),
      extractedSummary: (input.extractedSummary || '').slice(0, 1000),
      missingFields: input.missingFields.slice(0, 20),
      reviewStatus: 'submitted',
      confirmedCoverageAmount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await updateAppointmentInsuranceChoice(input.appointmentId, 'eligible').catch(() => null);
    await createNotification({
      recipientId: input.patientId,
      recipientRole: 'patient',
      title: 'Insurance Details Submitted',
      message: `Your insurance submission (${id}) for ${safeProvider} is awaiting hospital staff review. Coverage is not confirmed until verified by the hospital or insurer.`.slice(0, 800),
      type: 'insurance_submitted',
      emailStatus: 'not_configured',
    }).catch(() => null);
    await logAudit({
      action: 'insurance_submitted',
      actorUid: input.patientId,
      actorRole: 'patient',
      targetType: 'insuranceSubmission',
      targetId: id,
      details: safeProvider,
    }).catch(() => null);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `insuranceSubmissions/${id}`);
  }
}

export async function listInsuranceSubmissionsForPatient(uid: string): Promise<InsuranceSubmissionRecord[]> {
  try {
    const q = query(
      collection(db, 'insuranceSubmissions'),
      where('patientId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<InsuranceSubmissionRecord, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'insuranceSubmissions');
  }
}

export async function listAllInsuranceSubmissionsAdmin(): Promise<InsuranceSubmissionRecord[]> {
  try {
    const q = query(collection(db, 'insuranceSubmissions'), orderBy('createdAt', 'desc'), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<InsuranceSubmissionRecord, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'insuranceSubmissions');
  }
}

// ---------- Billing & Invoices ----------
export async function createInvoiceForAppointment(input: {
  patientId: string;
  appointmentId: string;
  hospitalId: string;
  hospitalName: string;
  totalAmount: number;
  underInsuranceReview: boolean;
  description: string;
}): Promise<string> {
  const id = makeSafeId('INV');
  const today = new Date().toISOString().slice(0, 10);
  try {
    const safeAmount = Math.max(0, Number(input.totalAmount) || 0);
    await setDoc(doc(db, 'invoices', id), {
      invoiceCode: id,
      patientId: input.patientId,
      appointmentId: input.appointmentId,
      hospitalId: input.hospitalId,
      hospitalName: (input.hospitalName || '').trim().slice(0, 160),
      issuedDate: today,
      currency: 'INR',
      totalAmount: safeAmount,
      confirmedInsuranceAmount: 0,
      paidAmount: 0,
      dueAmount: safeAmount,
      status: input.underInsuranceReview ? 'Under Insurance Review' : 'Pending',
      description: (input.description || '').slice(0, 300),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `invoices/${id}`);
  }
}

export async function listPatientInvoices(patientId: string): Promise<InvoiceRecord[]> {
  try {
    const q = query(
      collection(db, 'invoices'),
      where('patientId', '==', patientId),
      orderBy('createdAt', 'desc'),
      limit(100),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<InvoiceRecord, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'invoices');
  }
}

export async function listAllInvoicesAdmin(): Promise<InvoiceRecord[]> {
  try {
    const q = query(collection(db, 'invoices'), orderBy('createdAt', 'desc'), limit(250));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<InvoiceRecord, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'invoices');
  }
}

export async function getUserEmailById(uid: string): Promise<string> {
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return '';
    return String((snap.data() as { email?: string }).email || '').trim();
  } catch {
    return '';
  }
}

export async function listHospitalInsuranceForDoctor(hospitalId: string): Promise<InsuranceSubmissionRecord[]> {
  try {
    const q = query(
      collection(db, 'insuranceSubmissions'),
      where('hospitalId', '==', hospitalId),
      limit(150),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<InsuranceSubmissionRecord, 'id'>) }))
      .sort((a, b) => {
        const at = (a.createdAt as { seconds?: number } | undefined)?.seconds || 0;
        const bt = (b.createdAt as { seconds?: number } | undefined)?.seconds || 0;
        return bt - at;
      });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'insuranceSubmissions');
  }
}

export async function updateInsuranceReviewStatus(
  submission: InsuranceSubmissionRecord,
  nextStatus: 'submitted' | 'under_review',
  actorUid: string,
  actorRole: 'doctor' | 'admin',
): Promise<void> {
  try {
    await updateDoc(doc(db, 'insuranceSubmissions', submission.id), {
      reviewStatus: nextStatus,
      updatedAt: serverTimestamp(),
    });
    await logAudit({
      action: `insurance_status_${nextStatus}`,
      actorUid,
      actorRole,
      targetType: 'insuranceSubmission',
      targetId: submission.id,
      details: `${submission.provider} marked ${nextStatus}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `insuranceSubmissions/${submission.id}`);
  }
}

export async function listHospitalInvoicesForDoctor(hospitalId: string): Promise<InvoiceRecord[]> {
  try {
    const q = query(
      collection(db, 'invoices'),
      where('hospitalId', '==', hospitalId),
      limit(200),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<InvoiceRecord, 'id'>) }))
      .sort((a, b) => (b.issuedDate || '').localeCompare(a.issuedDate || ''));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'invoices');
  }
}

export async function updateInvoicePaymentStatus(
  invoice: InvoiceRecord,
  nextStatus: 'Pending' | 'Paid',
  actorUid: string,
  actorRole: 'doctor' | 'admin',
): Promise<{ paidAmount: number; dueAmount: number }> {
  const netBill = Math.max(0, Number(invoice.totalAmount) - Number(invoice.confirmedInsuranceAmount || 0));
  const paidAmount = nextStatus === 'Paid' ? netBill : 0;
  const dueAmount = nextStatus === 'Paid' ? 0 : netBill;
  try {
    await updateDoc(doc(db, 'invoices', invoice.id), {
      status: nextStatus,
      paidAmount,
      dueAmount,
      updatedAt: serverTimestamp(),
    });
    await logAudit({
      action: `invoice_status_${nextStatus.toLowerCase()}`,
      actorUid,
      actorRole,
      targetType: 'invoice',
      targetId: invoice.id,
      details: `Invoice ${invoice.invoiceCode} marked ${nextStatus}`,
    });
    return { paidAmount, dueAmount };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `invoices/${invoice.id}`);
  }
}

export function subscribePatientInvoices(
  patientId: string,
  onData: (rows: InvoiceRecord[]) => void,
  onError?: (err: Error) => void,
): () => void {
  const q = query(
    collection(db, 'invoices'),
    where('patientId', '==', patientId),
    limit(100),
  );
  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<InvoiceRecord, 'id'>) }))
        .sort((a, b) => {
          const at = (a.createdAt as { seconds?: number } | undefined)?.seconds || 0;
          const bt = (b.createdAt as { seconds?: number } | undefined)?.seconds || 0;
          return bt - at || (b.issuedDate || '').localeCompare(a.issuedDate || '');
        });
      onData(rows);
    },
    (err) => {
      if (onError) onError(err);
    },
  );
}

export function subscribePatientInsurance(
  patientId: string,
  onData: (rows: InsuranceSubmissionRecord[]) => void,
  onError?: (err: Error) => void,
): () => void {
  const q = query(
    collection(db, 'insuranceSubmissions'),
    where('patientId', '==', patientId),
    limit(50),
  );
  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<InsuranceSubmissionRecord, 'id'>) }))
        .sort((a, b) => {
          const at = (a.createdAt as { seconds?: number } | undefined)?.seconds || 0;
          const bt = (b.createdAt as { seconds?: number } | undefined)?.seconds || 0;
          return bt - at;
        });
      onData(rows);
    },
    (err) => {
      if (onError) onError(err);
    },
  );
}

// ---------- AI Agent Configs & Logs ----------
export async function listAgentConfigs(): Promise<AgentConfigRecord[]> {
  try {
    const q = query(
      collection(db, 'agentConfigs'),
      where('status', 'in', ['active', 'paused', 'disabled']),
      limit(30),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AgentConfigRecord, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'agentConfigs');
  }
}

export async function ensureAgentConfigsSeeded(): Promise<void> {
  try {
    const existing = await listAgentConfigs();
    const existingIds = new Set(existing.map((a) => a.agentId));
    const batch = writeBatch(db);
    let added = 0;
    for (const def of AI_AGENT_DEFINITIONS) {
      if (!existingIds.has(def.agentId)) {
        batch.set(doc(db, 'agentConfigs', def.agentId), {
          agentId: def.agentId,
          name: def.name,
          purpose: def.purpose,
          status: def.defaultStatus,
          successCount: 0,
          failureCount: 0,
          pendingCount: 0,
          lastActivityAt: '',
          lastError: '',
          updatedAt: serverTimestamp(),
        });
        added++;
      }
    }
    if (added > 0) await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'agentConfigs');
  }
}

export async function updateAgentConfigState(
  agent: AgentConfigRecord,
  status: AgentStatus,
  actorUid: string,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'agentConfigs', agent.agentId), {
      status,
      lastActivityAt: new Date().toISOString(),
      updatedAt: serverTimestamp(),
    });
    await logAudit({
      action: `agent_status_${status}`,
      actorUid,
      actorRole: 'admin',
      targetType: 'agent',
      targetId: agent.agentId,
      details: `${agent.name} set to ${status}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `agentConfigs/${agent.agentId}`);
  }
}

export async function writeAgentLog(entry: {
  agentId: string;
  agentName: string;
  action: string;
  status: 'success' | 'failed' | 'blocked';
  actorUid: string;
  summary: string;
  latencyMs: number;
  errorMessage?: string;
}): Promise<void> {
  const id = makeSafeId('ALG');
  try {
    await setDoc(doc(db, 'agentLogs', id), {
      agentId: entry.agentId,
      agentName: entry.agentName.slice(0, 120),
      action: entry.action.slice(0, 160),
      status: entry.status,
      actorUid: entry.actorUid,
      summary: entry.summary.slice(0, 600),
      latencyMs: Math.max(0, Math.round(entry.latencyMs)),
      errorMessage: (entry.errorMessage || '').slice(0, 500),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Agent log write skipped:', err);
  }
}

export async function listAgentLogsAdmin(): Promise<AgentLogRecord[]> {
  try {
    const q = query(collection(db, 'agentLogs'), orderBy('createdAt', 'desc'), limit(120));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AgentLogRecord, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'agentLogs');
  }
}

export async function listAuditLogsAdmin(): Promise<AuditLogRecord[]> {
  try {
    const q = query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(120));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLogRecord, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'auditLogs');
  }
}

// ---------- Announcements ----------
export async function listAnnouncements(): Promise<AnnouncementRecord[]> {
  try {
    const q = query(collection(db, 'announcements'), orderBy('createdAt', 'desc'), limit(30));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AnnouncementRecord, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'announcements');
  }
}

export async function createAnnouncement(
  hospitalId: string,
  title: string,
  message: string,
  actorUid: string,
): Promise<void> {
  const id = makeSafeId('ANN');
  try {
    await setDoc(doc(db, 'announcements', id), {
      hospitalId,
      title: title.slice(0, 160),
      message: message.slice(0, 800),
      createdBy: actorUid,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `announcements/${id}`);
  }
}

// ---------- Explicit Versioned India-Wide Demo Seed (Admin Only, Idempotent, Chunked) ----------
const DEMO_CATALOG_VERSION = 5;

export async function seedDemoCatalogAdmin(
  actorUid: string,
  options?: { forceCheck?: boolean },
): Promise<{
  seeded: boolean;
  count: number;
  hospitalsAdded: number;
  doctorsAdded: number;
  statesAdded: number;
  districtsAdded: number;
  specialtiesAdded: number;
  symptomsAdded: number;
  linksAdded: number;
  doctorSymptomLinksAdded: number;
  hospitalSymptomLinksAdded: number;
  availabilityAdded: number;
}> {
  try {
    const sentinel = await getDoc(doc(db, 'meta', 'seedStatus'));
    const currentVersion = Number(sentinel.data()?.demoCatalogVersion || 0);
    if (
      !options?.forceCheck &&
      sentinel.exists() &&
      sentinel.data()?.demoSeeded === true &&
      currentVersion >= DEMO_CATALOG_VERSION
    ) {
      return {
        seeded: false,
        count: 0,
        hospitalsAdded: 0,
        doctorsAdded: 0,
        statesAdded: 0,
        districtsAdded: 0,
        specialtiesAdded: 0,
        symptomsAdded: 0,
        linksAdded: 0,
        doctorSymptomLinksAdded: 0,
        hospitalSymptomLinksAdded: 0,
        availabilityAdded: 0,
      };
    }

    const [
      existingHosps,
      existingDocs,
      existingAgents,
      existingStates,
      existingDistricts,
      existingSpecialties,
      existingSymptoms,
      existingLinks,
      existingDocSyms,
      existingHospSyms,
      existingAvail,
    ] = await Promise.all([
      getDocs(query(collection(db, 'hospitals'), limit(250))),
      getDocs(query(collection(db, 'doctors'), limit(250))),
      listAgentConfigs(),
      getDocs(query(collection(db, 'states'), limit(80))).catch(() => null),
      getDocs(query(collection(db, 'districts'), limit(600))).catch(() => null),
      getDocs(query(collection(db, 'specialties'), limit(80))).catch(() => null),
      getDocs(query(collection(db, 'symptoms'), limit(300))).catch(() => null),
      getDocs(query(collection(db, 'hospital_doctors'), limit(500))).catch(() => null),
      getDocs(query(collection(db, 'doctorSymptoms'), limit(1200))).catch(() => null),
      getDocs(query(collection(db, 'hospitalSymptoms'), limit(1200))).catch(() => null),
      getDocs(query(collection(db, 'doctorAvailability'), limit(300))).catch(() => null),
    ]);

    const hospIds = new Set(existingHosps.docs.map((d) => d.id));
    const docIds = new Set(existingDocs.docs.map((d) => d.id));
    const agentIds = new Set(existingAgents.map((a) => a.agentId));
    const stateIds = new Set((existingStates?.docs || []).map((d) => d.id));
    const districtIds = new Set((existingDistricts?.docs || []).map((d) => d.id));
    const specialtyIds = new Set((existingSpecialties?.docs || []).map((d) => d.id));
    const symptomIds = new Set((existingSymptoms?.docs || []).map((d) => d.id));
    const linkIds = new Set((existingLinks?.docs || []).map((d) => d.id));
    const docSymIds = new Set((existingDocSyms?.docs || []).map((d) => d.id));
    const hospSymIds = new Set((existingHospSyms?.docs || []).map((d) => d.id));
    const availIds = new Set((existingAvail?.docs || []).map((d) => d.id));

    const ops: Array<{ ref: ReturnType<typeof doc>; data: Record<string, unknown> }> = [];
    let hospitalsAdded = 0;
    let doctorsAdded = 0;
    let statesAdded = 0;
    let districtsAdded = 0;
    let specialtiesAdded = 0;
    let symptomsAdded = 0;
    let linksAdded = 0;
    let doctorSymptomLinksAdded = 0;
    let hospitalSymptomLinksAdded = 0;
    let availabilityAdded = 0;

    // 1. Seed States & Union Territories
    const allRegions: Array<{ name: string; type: 'state' | 'union_territory' }> = [
      ...Object.keys(INDIAN_STATES).map((name) => ({ name, type: 'state' as const })),
      ...Object.keys(INDIAN_UNION_TERRITORIES).map((name) => ({ name, type: 'union_territory' as const })),
    ];
    for (const region of allRegions) {
      const sId = slugDocId('st', region.name);
      if (stateIds.has(sId)) continue;
      ops.push({
        ref: doc(db, 'states', sId),
        data: {
          stateId: sId,
          name: region.name,
          type: region.type,
          districtCount: getDistrictsForRegion(region.name).length,
          status: 'active',
          updatedAt: serverTimestamp(),
        },
      });
      statesAdded++;
    }

    // 2. Seed Districts for the 10 target states + any state present in catalog hospitals
    const statesForDistricts = new Set<string>([
      ...TARGET_TEN_STATES,
      ...ALL_CATALOG_HOSPITALS.map((h) => h.state),
    ]);
    for (const stName of statesForDistricts) {
      const sId = slugDocId('st', stName);
      const districts = TARGET_TEN_STATES.includes(stName as (typeof TARGET_TEN_STATES)[number])
        ? getDistrictsForRegion(stName)
        : Array.from(new Set(ALL_CATALOG_HOSPITALS.filter((h) => h.state === stName).map((h) => h.district)));
      for (const distName of districts) {
        const dId = slugDocId('dt', `${stName}-${distName}`);
        if (districtIds.has(dId)) continue;
        ops.push({
          ref: doc(db, 'districts', dId),
          data: {
            districtId: dId,
            stateId: sId,
            stateName: stName,
            name: distName,
            status: 'active',
            updatedAt: serverTimestamp(),
          },
        });
        districtsAdded++;
      }
    }

    // 3. Seed Specialties
    for (const sp of SPECIALTY_CATALOG) {
      const spId = slugDocId('sp', sp.name);
      if (specialtyIds.has(spId)) continue;
      ops.push({
        ref: doc(db, 'specialties', spId),
        data: {
          specialtyId: spId,
          name: sp.name,
          description: sp.description,
          status: 'active',
          updatedAt: serverTimestamp(),
        },
      });
      specialtiesAdded++;
    }

    // 3b. Seed A–Z Symptoms mapped to specializations
    for (const sym of SYMPTOMS_CATALOG) {
      const syId = slugDocId('sy', sym.id);
      if (symptomIds.has(syId)) continue;
      ops.push({
        ref: doc(db, 'symptoms', syId),
        data: {
          symptomId: syId,
          name: sym.name,
          letter: sym.letter,
          category: sym.category,
          specializations: sym.specializations,
          status: 'active',
          updatedAt: serverTimestamp(),
        },
      });
      symptomsAdded++;
    }

    // 4. Seed Hospitals (add only missing; never overwrite admin edits)
    for (const h of ALL_CATALOG_HOSPITALS) {
      if (hospIds.has(h.id)) continue;
      const { id, ...rest } = h;
      ops.push({
        ref: doc(db, 'hospitals', id),
        data: {
          ...rest,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      });
      hospitalsAdded++;
    }

    // 5. Seed Doctors, DoctorProfiles, and Hospital-Doctor relationship links
    for (const d of ALL_CATALOG_DOCTORS) {
      if (!docIds.has(d.id)) {
        const { id, ...rest } = d;
        ops.push({
          ref: doc(db, 'doctors', id),
          data: {
            ...rest,
            email: rest.email.trim().toLowerCase(),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        });
        ops.push({
          ref: doc(db, 'doctorProfiles', id),
          data: {
            doctorId: id,
            fullName: d.fullName,
            qualification: d.qualification,
            designation: d.designation,
            specialization: d.specialization,
            hospitalId: d.hospitalId,
            hospitalName: d.hospitalName,
            experienceYears: d.experienceYears,
            availableDays: d.availableDays,
            consultationHours: d.consultationHours,
            consultationFee: d.consultationFee,
            availableSlots: d.availableSlots,
            photoUrl: d.photoUrl,
            verified: true,
            status: 'active',
            isDemoData: true,
            updatedAt: serverTimestamp(),
          },
        });
        doctorsAdded++;
      }

      const lId = makeHospitalDoctorLinkId(d.hospitalId, d.id);
      if (!linkIds.has(lId)) {
        ops.push({
          ref: doc(db, 'hospital_doctors', lId),
          data: {
            linkId: lId,
            hospitalId: d.hospitalId,
            doctorId: d.id,
            hospitalName: d.hospitalName,
            doctorName: d.fullName,
            specialization: d.specialization,
            status: 'active',
            isDemoData: true,
            updatedAt: serverTimestamp(),
          },
        });
        linksAdded++;
      }

      const avId = `av-${d.id}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
      if (!availIds.has(avId)) {
        ops.push({
          ref: doc(db, 'doctorAvailability', avId),
          data: {
            availabilityId: avId,
            doctorId: d.id,
            hospitalId: d.hospitalId,
            availableDays: d.availableDays || 'Mon–Sat',
            consultationHours: d.consultationHours,
            availableSlots: d.availableSlots,
            status: 'available',
            updatedAt: serverTimestamp(),
          },
        });
        availabilityAdded++;
      }
    }

    // 5b. Seed doctorSymptoms & hospitalSymptoms relationships (idempotent, >= 3 doctors & up to 5 hospitals per symptom)
    for (const sym of SYMPTOMS_CATALOG) {
      const syId = slugDocId('sy', sym.id);
      const specSet = new Set(sym.specializations.map((sp) => sp.toLowerCase()));
      const matchingDocs = ALL_CATALOG_DOCTORS.filter((d) =>
        specSet.has(d.specialization.toLowerCase()),
      );
      for (const d of matchingDocs) {
        const dsId = makeSymptomDoctorLinkId(syId, d.id);
        if (docSymIds.has(dsId)) continue;
        ops.push({
          ref: doc(db, 'doctorSymptoms', dsId),
          data: {
            linkId: dsId,
            symptomId: syId,
            symptomName: sym.name,
            doctorId: d.id,
            doctorName: d.fullName,
            specialization: d.specialization,
            hospitalId: d.hospitalId,
            state: d.state,
            district: d.district,
            status: 'active',
            isDemoData: true,
            updatedAt: serverTimestamp(),
          },
        });
        doctorSymptomLinksAdded++;
      }

      // Select up to 5 diverse matching hospitals per symptom (different states/districts first)
      const matchingHosps = ALL_CATALOG_HOSPITALS.filter((h) =>
        h.specialties.some((sp) => specSet.has(sp.toLowerCase())),
      );
      const pickedHosps: typeof matchingHosps = [];
      const seenDistrict = new Set<string>();
      for (const h of matchingHosps) {
        if (pickedHosps.length >= 5) break;
        const distKey = `${h.state}::${h.district}`;
        if (!seenDistrict.has(distKey)) {
          pickedHosps.push(h);
          seenDistrict.add(distKey);
        }
      }
      for (const h of matchingHosps) {
        if (pickedHosps.length >= 5) break;
        if (!pickedHosps.some((p) => p.id === h.id)) pickedHosps.push(h);
      }
      for (const h of pickedHosps) {
        const hsId = makeSymptomHospitalLinkId(syId, h.id);
        if (hospSymIds.has(hsId)) continue;
        ops.push({
          ref: doc(db, 'hospitalSymptoms', hsId),
          data: {
            linkId: hsId,
            symptomId: syId,
            symptomName: sym.name,
            hospitalId: h.id,
            hospitalName: h.name,
            state: h.state,
            district: h.district,
            specializations: h.specialties,
            status: 'active',
            isDemoData: true,
            updatedAt: serverTimestamp(),
          },
        });
        hospitalSymptomLinksAdded++;
      }
    }

    // 6. Ensure AI agent configs exist
    for (const def of AI_AGENT_DEFINITIONS) {
      if (agentIds.has(def.agentId)) continue;
      ops.push({
        ref: doc(db, 'agentConfigs', def.agentId),
        data: {
          agentId: def.agentId,
          name: def.name,
          purpose: def.purpose,
          status: def.defaultStatus,
          successCount: 0,
          failureCount: 0,
          pendingCount: 0,
          lastActivityAt: '',
          lastError: '',
          updatedAt: serverTimestamp(),
        },
      });
    }

    // Commit in safe chunks (max 300 writes per batch)
    const CHUNK = 300;
    for (let i = 0; i < ops.length; i += CHUNK) {
      const batch = writeBatch(db);
      for (const op of ops.slice(i, i + CHUNK)) {
        batch.set(op.ref, op.data);
      }
      await batch.commit();
    }

    await setDoc(doc(db, 'meta', 'seedStatus'), {
      demoSeeded: true,
      demoCatalogVersion: DEMO_CATALOG_VERSION,
      seededBy: actorUid,
      seededAt: serverTimestamp(),
    });

    const totalCount =
      hospitalsAdded +
      doctorsAdded +
      statesAdded +
      districtsAdded +
      specialtiesAdded +
      symptomsAdded +
      linksAdded +
      doctorSymptomLinksAdded +
      hospitalSymptomLinksAdded +
      availabilityAdded;
    await logAudit({
      action: 'demo_catalog_seeded',
      actorUid,
      actorRole: 'admin',
      targetType: 'meta',
      targetId: 'seedStatus',
      details: `v${DEMO_CATALOG_VERSION}: +${hospitalsAdded} hospitals, +${doctorsAdded} doctors, +${symptomsAdded} symptoms, +${doctorSymptomLinksAdded} doc-sym, +${hospitalSymptomLinksAdded} hosp-sym, +${availabilityAdded} availability`,
    });

    return {
      seeded: totalCount > 0,
      count: hospitalsAdded + doctorsAdded,
      hospitalsAdded,
      doctorsAdded,
      statesAdded,
      districtsAdded,
      specialtiesAdded,
      symptomsAdded,
      linksAdded,
      doctorSymptomLinksAdded,
      hospitalSymptomLinksAdded,
      availabilityAdded,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'meta/seedStatus');
  }
}
