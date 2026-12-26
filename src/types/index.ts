export type UserRole = 'patient' | 'doctor' | 'admin';

export type AppointmentStatus = 'pending' | 'accepted' | 'queued' | 'completed' | 'cancelled';
export type UrgencyFlag = 'routine' | 'prompt_review' | 'potential_emergency' | 'unassessed';
export type InsuranceChoice = 'pending' | 'eligible' | 'not_eligible';
export type InvoiceStatus = 'Pending' | 'Partially Paid' | 'Paid' | 'Under Insurance Review';
export type AgentStatus = 'active' | 'paused' | 'disabled';

export interface UserRecord {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  photoUrl?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PatientRecord {
  id?: string;
  ownerId: string;
  patientCode: string;
  fullName: string;
  dob: string;
  gender?: 'Female' | 'Male' | 'Non-binary' | 'Prefer not to say' | '';
  mobile: string;
  email: string;
  state: string;
  district: string;
  city?: string;
  address: string;
  emergencyContact: string;
  medicalNotes?: string;
  selectedSymptoms?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type HospitalType = 'Government' | 'Private' | 'Multi-Speciality';

export interface StateRecord {
  id: string;
  stateId: string;
  name: string;
  type: 'state' | 'union_territory';
  districtCount: number;
  status: 'active' | 'inactive';
  updatedAt?: unknown;
}

export interface DistrictRecord {
  id: string;
  districtId: string;
  stateId: string;
  stateName: string;
  name: string;
  status: 'active' | 'inactive';
  updatedAt?: unknown;
}

export interface SpecialtyRecord {
  id: string;
  specialtyId: string;
  name: string;
  description?: string;
  status: 'active' | 'inactive';
  updatedAt?: unknown;
}

export interface HospitalDoctorLinkRecord {
  id: string;
  linkId: string;
  hospitalId: string;
  doctorId: string;
  hospitalName?: string;
  doctorName?: string;
  specialization?: string;
  status: 'active' | 'inactive';
  isDemoData?: boolean;
  updatedAt?: unknown;
}

export interface HospitalRecord {
  id: string;
  hospitalCode: string;
  name: string;
  photoUrl?: string;
  address: string;
  state: string;
  district: string;
  city?: string;
  pinCode?: string;
  hospitalType?: HospitalType;
  website?: string;
  verified?: boolean;
  phone: string;
  email: string;
  facilities: string[];
  departments: string[];
  specialties: string[];
  workingHours: string;
  acceptedInsurance: string[];
  insurancePlans: string[];
  eligibleServices?: string;
  coverageConditions?: string;
  requiredDocuments: string[];
  exclusions?: string;
  claimRequirements?: string;
  status: 'active' | 'inactive';
  description?: string;
  isDemoData?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DoctorRecord {
  id: string;
  ownerId: string;
  fullName: string;
  email: string;
  mobile: string;
  qualification?: string;
  designation: string;
  specialization: string;
  hospitalId: string;
  hospitalName?: string;
  state: string;
  district: string;
  city?: string;
  experienceYears: number;
  availableDays?: string;
  consultationHours: string;
  consultationFee?: number;
  availableSlots: string[];
  registrationNumber: string;
  photoUrl?: string;
  verified: boolean;
  status: 'pending' | 'active' | 'inactive' | 'rejected';
  isDemoData?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DoctorProfileRecord {
  id: string;
  doctorId: string;
  fullName: string;
  qualification?: string;
  designation: string;
  specialization: string;
  hospitalId: string;
  hospitalName?: string;
  experienceYears?: number;
  availableDays?: string;
  consultationHours: string;
  consultationFee?: number;
  availableSlots: string[];
  photoUrl?: string;
  verified: boolean;
  status: 'active' | 'inactive';
  isDemoData?: boolean;
  updatedAt?: unknown;
}

export interface AppointmentRecord {
  id: string;
  appointmentCode: string;
  patientId: string;
  patientCode?: string;
  patientName: string;
  hospitalId: string;
  hospitalName?: string;
  doctorId: string;
  doctorName: string;
  doctorSpecialization?: string;
  date: string;
  slotTime: string;
  slotKey: string;
  consultationType: 'In-Person' | 'Teleconsultation';
  consultationFee?: number;
  symptoms?: string;
  selectedSymptoms?: string[];
  aiSummary?: string;
  aiUrgencyFlag?: UrgencyFlag;
  aiUrgencyReason?: string;
  status: AppointmentStatus;
  insuranceChoice: InsuranceChoice;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SymptomRecord {
  id: string;
  symptomId: string;
  name: string;
  letter: string;
  category: string;
  specializations: string[];
  description?: string;
  status: 'active' | 'inactive';
  updatedAt?: unknown;
}

export interface DoctorSymptomLinkRecord {
  id: string;
  linkId: string;
  symptomId: string;
  symptomName: string;
  doctorId: string;
  doctorName: string;
  specialization: string;
  hospitalId: string;
  state: string;
  district: string;
  status: 'active' | 'inactive';
  isDemoData?: boolean;
  updatedAt?: unknown;
}

export interface HospitalSymptomLinkRecord {
  id: string;
  linkId: string;
  symptomId: string;
  symptomName: string;
  hospitalId: string;
  hospitalName: string;
  state: string;
  district: string;
  specializations: string[];
  status: 'active' | 'inactive';
  isDemoData?: boolean;
  updatedAt?: unknown;
}

export interface DoctorAvailabilityRecord {
  id: string;
  availabilityId: string;
  doctorId: string;
  hospitalId: string;
  availableDays: string;
  consultationHours: string;
  availableSlots: string[];
  status: 'available' | 'busy' | 'unavailable';
  updatedAt?: unknown;
}

export interface AppointmentSlotRecord {
  id: string;
  doctorId: string;
  hospitalId: string;
  date: string;
  slotTime: string;
  appointmentId: string;
  patientId: string;
  status: 'booked' | 'released';
  createdAt?: unknown;
}

export interface InsuranceSubmissionRecord {
  id: string;
  patientId: string;
  appointmentId: string;
  hospitalId: string;
  provider: string;
  policyNumber: string;
  policyholderName: string;
  memberId: string;
  policyDetails?: string;
  documentName?: string;
  extractedSummary?: string;
  missingFields: string[];
  reviewStatus: 'submitted' | 'under_review' | 'verified' | 'declined';
  confirmedCoverageAmount?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface InvoiceRecord {
  id: string;
  invoiceCode: string;
  patientId: string;
  appointmentId: string;
  hospitalId: string;
  hospitalName?: string;
  issuedDate: string;
  currency: string;
  totalAmount: number;
  confirmedInsuranceAmount: number;
  paidAmount: number;
  dueAmount: number;
  status: InvoiceStatus;
  description?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface NotificationRecord {
  id: string;
  recipientId: string;
  recipientRole: UserRole;
  title: string;
  message: string;
  type: string;
  read: boolean;
  emailStatus: 'not_configured' | 'sent' | 'failed' | 'skipped';
  createdAt?: unknown;
}

export interface AgentConfigRecord {
  id: string;
  agentId: string;
  name: string;
  purpose: string;
  status: AgentStatus;
  successCount: number;
  failureCount: number;
  pendingCount: number;
  lastActivityAt?: string;
  lastError?: string;
  updatedAt?: unknown;
}

export interface AgentLogRecord {
  id: string;
  agentId: string;
  agentName: string;
  action: string;
  status: 'success' | 'failed' | 'blocked';
  actorUid: string;
  summary: string;
  latencyMs: number;
  errorMessage?: string;
  createdAt?: unknown;
}

export interface AuditLogRecord {
  id: string;
  action: string;
  actorUid: string;
  actorRole: UserRole;
  targetType: string;
  targetId: string;
  details?: string;
  createdAt?: unknown;
}

export interface AnnouncementRecord {
  id: string;
  hospitalId: string;
  title: string;
  message: string;
  createdBy: string;
  createdAt?: unknown;
}

export interface SymptomAnalysisResult {
  recommendedSpecialties: string[];
  reasoning: string;
  suggestedQuestions: string[];
  urgencyLevel: UrgencyFlag;
  emergencyWarning: string | null;
  disclaimer: string;
}

export interface IntegrationHealth {
  geminiConfigured: boolean;
  geminiStatus?: 'ready' | 'cooldown' | 'unconfigured' | 'error';
  geminiCooldownSeconds?: number;
  emailConfigured: boolean;
  paymentsConfigured: boolean;
  mapsConfigured: boolean;
  emailFromConfigured: boolean;
}

export interface AgentDiagnosticsState {
  agentId: string;
  name: string;
  purpose?: string;
  status: AgentStatus;
  successCount: number;
  failureCount: number;
  pendingCount: number;
  lastActivityAt: string | null;
  lastError: string | null;
  lastExecutionMode?: 'ai' | 'fallback' | 'deterministic' | null;
}
