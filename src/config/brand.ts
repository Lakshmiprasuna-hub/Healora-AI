import heroCampusImg from '../assets/images/hero_healthcare_campus_1797873458427.jpg';
import hospitalAtriumImg from '../assets/images/hospital_multispecialty_1_1797873458376.jpg';
import hospitalCardiacImg from '../assets/images/hospital_cardiac_center_1797873457838.jpg';
import hospitalDiagnosticImg from '../assets/images/hospital_diagnostic_wing_1797873456964.jpg';
import hospitalDentalImg from '../assets/images/hospital_dental_clinic_1797929251744.jpg';
import hospitalSkinEyeImg from '../assets/images/hospital_skin_eye_center_1797929251325.jpg';
import doctorMeeraImg from '../assets/images/doctor_portrait_1_1797873459883.jpg';
import doctorMaleImg from '../assets/images/doctor_portrait_2_1797873459054.jpg';
import doctorMaleSeniorImg from '../assets/images/doctor_portrait_3_male_1797929251508.jpg';
import doctorFemaleYoungImg from '../assets/images/doctor_portrait_4_female_1797929249895.jpg';
import doctorMaleMidImg from '../assets/images/doctor_portrait_5_male_1797929249217.jpg';
import doctorFemaleSeniorImg from '../assets/images/doctor_portrait_6_female_1797929249814.jpg';
import portalPatientImg from '../assets/images/portal_patient_card_1797949685463.jpg';
import portalDoctorImg from '../assets/images/portal_doctor_card_1797949687670.jpg';
import portalAdminImg from '../assets/images/portal_admin_card_1797949687997.jpg';

const ASSET_BY_FILENAME: Record<string, string> = {
  'hero_healthcare_campus_1797873458427.jpg': heroCampusImg,
  'hospital_multispecialty_1_1797873458376.jpg': hospitalAtriumImg,
  'hospital_cardiac_center_1797873457838.jpg': hospitalCardiacImg,
  'hospital_diagnostic_wing_1797873456964.jpg': hospitalDiagnosticImg,
  'hospital_dental_clinic_1797929251744.jpg': hospitalDentalImg,
  'hospital_skin_eye_center_1797929251325.jpg': hospitalSkinEyeImg,
  'doctor_portrait_1_1797873459883.jpg': doctorMeeraImg,
  'doctor_portrait_2_1797873459054.jpg': doctorMaleImg,
  'doctor_portrait_3_male_1797929251508.jpg': doctorMaleSeniorImg,
  'doctor_portrait_4_female_1797929249895.jpg': doctorFemaleYoungImg,
  'doctor_portrait_5_male_1797929249217.jpg': doctorMaleMidImg,
  'doctor_portrait_6_female_1797929249814.jpg': doctorFemaleSeniorImg,
  'portal_patient_card_1797949685463.jpg': portalPatientImg,
  'portal_doctor_card_1797949687670.jpg': portalDoctorImg,
  'portal_admin_card_1797949687997.jpg': portalAdminImg,
};

/**
 * Resolves legacy "/src/assets/images/..." string paths stored in Firestore
 * into real Vite-bundled image URLs so images render in both dev and production.
 */
export function resolveBundledAssetUrl(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (/^data:image\//i.test(trimmed) || /^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  const filename = trimmed.split('/').pop()?.split('?')[0] || '';
  if (filename && ASSET_BY_FILENAME[filename]) {
    return ASSET_BY_FILENAME[filename];
  }
  return trimmed;
}

export const APP_CONFIG = {
  name: 'Healora AI',
  tagline: 'Smarter Healthcare. Better Connections. Seamless Care.',
  shortDescription:
    'Connect patients, doctors, and hospital administrators through specialized AI agents.',
  supportEmail: 'support@healora.example',
  currency: 'INR',
  currencySymbol: '₹',
  // Vite-bundled image assets stored in /src/assets/images/
  assets: {
    heroCampus: heroCampusImg,
    hospitalAtrium: hospitalAtriumImg,
    hospitalCardiac: hospitalCardiacImg,
    hospitalDiagnostic: hospitalDiagnosticImg,
    hospitalDental: hospitalDentalImg,
    hospitalSkinEye: hospitalSkinEyeImg,
    doctorMeera: doctorMeeraImg,
    doctorMale: doctorMaleImg,
    doctorMaleSenior: doctorMaleSeniorImg,
    doctorFemaleYoung: doctorFemaleYoungImg,
    doctorMaleMid: doctorMaleMidImg,
    doctorFemaleSenior: doctorFemaleSeniorImg,
    portalPatient: portalPatientImg,
    portalDoctor: portalDoctorImg,
    portalAdmin: portalAdminImg,
  },
  bootstrappedAdminEmail: 'lakshmiprasunakosimala@gmail.com',
} as const;

export const MEDICAL_SPECIALTIES = [
  'Cardiology',
  'Dermatology',
  'Ophthalmology',
  'Dentistry',
  'Orthopedics',
  'ENT',
  'Gastroenterology',
  'General Medicine',
  'Neurology',
  'Pediatrics',
  'Gynecology',
  'Pulmonology',
  'Nephrology',
  'Urology',
  'Oncology',
  'Psychiatry',
  'Endocrinology',
  'Emergency Medicine',
] as const;

export const DEFAULT_TIME_SLOTS = [
  '09:00 AM',
  '09:30 AM',
  '10:00 AM',
  '10:30 AM',
  '11:00 AM',
  '11:30 AM',
  '02:00 PM',
  '02:30 PM',
  '03:00 PM',
  '03:30 PM',
  '04:00 PM',
  '04:30 PM',
] as const;

export const SUPPORTED_LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'hi', label: 'हिन्दी (Hindi)' },
  { code: 'te', label: 'తెలుగు (Telugu)' },
  { code: 'ta', label: 'தமிழ் (Tamil)' },
  { code: 'kn', label: 'ಕನ್ನಡ (Kannada)' },
  { code: 'ml', label: 'മലയാളം (Malayalam)' },
  { code: 'mr', label: 'मराठी (Marathi)' },
  { code: 'bn', label: 'বাংলা (Bengali)' },
  { code: 'gu', label: 'ગુજરાતી (Gujarati)' },
] as const;
