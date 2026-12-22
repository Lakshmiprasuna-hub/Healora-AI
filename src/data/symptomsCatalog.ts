export interface SymptomCatalogItem {
  id: string;
  name: string;
  letter: string;
  category: string;
  specializations: string[];
}

function makeSymptomId(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

// Every specialization listed below is verified to exist with active doctors in ALL_CATALOG_DOCTORS:
// Cardiology, Dentistry, Dermatology, ENT, Endocrinology, Gastroenterology,
// General Medicine, Gynecology, Neurology, Oncology, Ophthalmology,
// Orthopedics, Pediatrics, Psychiatry, Pulmonology, Urology
const RAW_SYMPTOMS: Array<[string, string, string[]]> = [
  // A
  ['Abdominal Pain', 'Gastroenterology', ['Gastroenterology', 'General Medicine']],
  ['Acidity', 'Gastroenterology', ['Gastroenterology', 'General Medicine']],
  ['Acne', 'Dermatology', ['Dermatology']],
  ['Allergy', 'General', ['Dermatology', 'General Medicine', 'ENT']],
  ['Anxiety', 'Mental Health', ['Psychiatry']],
  ['Appetite Loss', 'General', ['General Medicine', 'Gastroenterology']],
  ['Arm Pain', 'Orthopedics', ['Orthopedics', 'Cardiology']],
  ['Asthma Symptoms', 'Respiratory', ['Pulmonology']],

  // B
  ['Back Pain', 'Orthopedics', ['Orthopedics']],
  ['Bad Breath', 'Dental', ['Dentistry']],
  ['Bleeding Gums', 'Dental', ['Dentistry']],
  ['Blisters', 'Dermatology', ['Dermatology']],
  ['Bloating', 'Gastroenterology', ['Gastroenterology']],
  ['Blurred Vision', 'Ophthalmology', ['Ophthalmology']],
  ['Body Pain', 'General', ['General Medicine']],
  ['Breast Lump', 'Oncology', ['Oncology', 'Gynecology']],
  ['Breathing Difficulty', 'Respiratory', ['Pulmonology', 'Cardiology']],
  ['Broken Tooth', 'Dental', ['Dentistry']],

  // C
  ['Cavity / Tooth Decay', 'Dental', ['Dentistry']],
  ['Chest Pain', 'Cardiology', ['Cardiology', 'Pulmonology']],
  ['Chest Tightness', 'Cardiology', ['Cardiology', 'Pulmonology']],
  ['Child Fever', 'Pediatrics', ['Pediatrics']],
  ['Chills', 'General', ['General Medicine']],
  ['Cold', 'ENT', ['ENT', 'General Medicine']],
  ['Constipation', 'Gastroenterology', ['Gastroenterology']],
  ['Cough', 'Respiratory', ['Pulmonology', 'General Medicine']],

  // D
  ['Dandruff', 'Dermatology', ['Dermatology']],
  ['Depression', 'Mental Health', ['Psychiatry']],
  ['Diabetes Follow-up', 'Endocrinology', ['Endocrinology', 'General Medicine']],
  ['Diarrhea', 'Gastroenterology', ['Gastroenterology', 'General Medicine']],
  ['Dizziness', 'Neurology', ['Neurology', 'General Medicine']],
  ['Dry Eyes', 'Ophthalmology', ['Ophthalmology']],
  ['Dry Skin', 'Dermatology', ['Dermatology']],

  // E
  ['Ear Discharge', 'ENT', ['ENT']],
  ['Ear Pain', 'ENT', ['ENT']],
  ['Eczema', 'Dermatology', ['Dermatology']],
  ['Excessive Thirst', 'Endocrinology', ['Endocrinology', 'General Medicine']],
  ['Eye Pain', 'Ophthalmology', ['Ophthalmology']],
  ['Eye Redness', 'Ophthalmology', ['Ophthalmology']],
  ['Eye Strain', 'Ophthalmology', ['Ophthalmology']],

  // F
  ['Fatigue', 'General', ['General Medicine', 'Endocrinology']],
  ['Fever', 'General', ['General Medicine', 'Pediatrics']],
  ['Frequent Urination', 'Urology', ['Urology', 'Endocrinology']],
  ['Fungal Infection', 'Dermatology', ['Dermatology']],

  // G
  ['Gas & Acidity', 'Gastroenterology', ['Gastroenterology']],
  ['Gum Pain', 'Dental', ['Dentistry', 'General Medicine']],
  ['Gum Swelling', 'Dental', ['Dentistry']],

  // H
  ['Hair Loss', 'Dermatology', ['Dermatology', 'Endocrinology']],
  ['Headache', 'Neurology', ['Neurology', 'General Medicine']],
  ['Hearing Loss', 'ENT', ['ENT']],
  ['Heartburn', 'Gastroenterology', ['Gastroenterology']],
  ['High Blood Pressure', 'Cardiology', ['Cardiology', 'General Medicine']],
  ['Hoarse Voice', 'ENT', ['ENT']],

  // I
  ['Indigestion', 'Gastroenterology', ['Gastroenterology']],
  ['Insomnia', 'Mental Health', ['Psychiatry', 'Neurology']],
  ['Irregular Heartbeat', 'Cardiology', ['Cardiology']],
  ['Irregular Periods', 'Gynecology', ['Gynecology']],
  ['Itchy Eyes', 'Ophthalmology', ['Ophthalmology', 'Dermatology']],
  ['Itchy Skin', 'Dermatology', ['Dermatology']],

  // J
  ['Jaundice', 'Gastroenterology', ['Gastroenterology', 'General Medicine']],
  ['Jaw Pain', 'Dental', ['Dentistry', 'ENT']],
  ['Joint Pain', 'Orthopedics', ['Orthopedics']],
  ['Joint Swelling', 'Orthopedics', ['Orthopedics']],

  // K
  ['Knee Pain', 'Orthopedics', ['Orthopedics']],
  ['Kidney Stone Pain', 'Urology', ['Urology']],

  // L
  ['Leg Swelling', 'Cardiology', ['Cardiology', 'General Medicine']],
  ['Loss of Smell', 'ENT', ['ENT']],
  ['Low Mood', 'Mental Health', ['Psychiatry']],
  ['Lower Back Pain', 'Orthopedics', ['Orthopedics']],
  ['Lump or Swelling', 'Oncology', ['Oncology', 'General Medicine']],

  // M
  ['Memory Loss', 'Neurology', ['Neurology']],
  ['Menstrual Pain', 'Gynecology', ['Gynecology']],
  ['Migraine', 'Neurology', ['Neurology']],
  ['Mood Swings', 'Mental Health', ['Psychiatry']],
  ['Mouth Ulcers', 'Dental', ['Dentistry', 'General Medicine']],
  ['Muscle Cramps', 'Orthopedics', ['Orthopedics', 'General Medicine']],

  // N
  ['Nasal Congestion', 'ENT', ['ENT']],
  ['Nausea', 'Gastroenterology', ['Gastroenterology', 'General Medicine']],
  ['Neck Pain', 'Orthopedics', ['Orthopedics', 'Neurology']],
  ['Night Sweats', 'General', ['General Medicine', 'Pulmonology']],
  ['Numbness / Tingling', 'Neurology', ['Neurology']],

  // O
  ['Obesity / Weight Gain', 'Endocrinology', ['Endocrinology', 'General Medicine']],
  ['Overactive Thyroid Symptoms', 'Endocrinology', ['Endocrinology']],

  // P
  ['Palpitations', 'Cardiology', ['Cardiology']],
  ['Panic Attacks', 'Mental Health', ['Psychiatry']],
  ['PCOS / Hormonal Symptoms', 'Gynecology', ['Gynecology', 'Endocrinology']],
  ['Pelvic Pain', 'Gynecology', ['Gynecology', 'Urology']],
  ['Persistent Cough', 'Respiratory', ['Pulmonology', 'Oncology']],
  ['Pregnancy Care', 'Gynecology', ['Gynecology']],

  // Q
  ['Quick Heart Rate', 'Cardiology', ['Cardiology']],

  // R
  ['Red Eyes', 'Ophthalmology', ['Ophthalmology']],
  ['Ringing in Ears', 'ENT', ['ENT']],
  ['Runny Nose', 'ENT', ['ENT', 'General Medicine']],

  // S
  ['Seizures', 'Neurology', ['Neurology']],
  ['Shortness of Breath', 'Respiratory', ['Pulmonology', 'Cardiology']],
  ['Shoulder Pain', 'Orthopedics', ['Orthopedics']],
  ['Sinus Pain', 'ENT', ['ENT']],
  ['Skin Allergy', 'Dermatology', ['Dermatology', 'General Medicine']],
  ['Skin Rash', 'Dermatology', ['Dermatology']],
  ['Sneezing', 'ENT', ['ENT', 'General Medicine']],
  ['Snoring / Sleep Apnea', 'ENT', ['ENT', 'Pulmonology']],
  ['Sore Throat', 'ENT', ['ENT', 'General Medicine']],
  ['Stiff Neck', 'Orthopedics', ['Orthopedics', 'Neurology']],
  ['Stomach Pain', 'Gastroenterology', ['Gastroenterology', 'General Medicine']],
  ['Stress', 'Mental Health', ['Psychiatry']],
  ['Swollen Feet', 'Cardiology', ['Cardiology', 'General Medicine']],

  // T
  ['Throat Pain', 'ENT', ['ENT']],
  ['Thyroid Swelling', 'Endocrinology', ['Endocrinology']],
  ['Tiredness', 'General', ['General Medicine', 'Endocrinology']],
  ['Tonsillitis', 'ENT', ['ENT']],
  ['Tooth Sensitivity', 'Dental', ['Dentistry']],
  ['Tooth Swelling', 'Dental', ['Dentistry']],
  ['Toothache', 'Dental', ['Dentistry', 'General Medicine']],
  ['Tremors', 'Neurology', ['Neurology']],

  // U
  ['Unexplained Weight Loss', 'Oncology', ['Oncology', 'Endocrinology', 'General Medicine']],
  ['Urinary Burning', 'Urology', ['Urology']],
  ['Urine Infection Symptoms', 'Urology', ['Urology', 'General Medicine']],

  // V
  ['Vertigo', 'Neurology', ['Neurology', 'ENT']],
  ['Vision Changes', 'Ophthalmology', ['Ophthalmology']],
  ['Vomiting', 'Gastroenterology', ['Gastroenterology', 'General Medicine']],

  // W
  ['Watery Eyes', 'Ophthalmology', ['Ophthalmology']],
  ['Weakness', 'General', ['General Medicine', 'Neurology']],
  ['Wheezing', 'Respiratory', ['Pulmonology']],
  ['Wisdom Tooth Pain', 'Dental', ['Dentistry']],
  ['Wrist Pain', 'Orthopedics', ['Orthopedics']],

  // X
  ['Xerostomia (Dry Mouth)', 'Dental', ['Dentistry', 'Endocrinology']],

  // Y
  ['Yellowing of Eyes', 'Gastroenterology', ['Gastroenterology', 'General Medicine']],

  // Z
  ['Zoster / Shingles Rash', 'Dermatology', ['Dermatology', 'Neurology']],
];

export const SYMPTOMS_CATALOG: SymptomCatalogItem[] = RAW_SYMPTOMS.map(
  ([name, category, specializations]) => ({
    id: makeSymptomId(name),
    name,
    letter: name.charAt(0).toUpperCase(),
    category,
    specializations,
  }),
).sort((a, b) => a.name.localeCompare(b.name));

export const SYMPTOM_LETTERS: string[] = Array.from(
  new Set(SYMPTOMS_CATALOG.map((s) => s.letter)),
).sort();

export function getSpecializationsForSymptoms(
  selectedNames: string[],
  catalog: SymptomCatalogItem[] = SYMPTOMS_CATALOG,
): string[] {
  const byName = new Map(catalog.map((s) => [s.name.toLowerCase(), s.specializations]));
  const counts = new Map<string, number>();
  for (const raw of selectedNames) {
    const specs = byName.get(raw.trim().toLowerCase());
    if (!specs) continue;
    for (const sp of specs) {
      counts.set(sp, (counts.get(sp) || 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([name]) => name);
}
