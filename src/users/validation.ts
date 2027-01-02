// Single source of truth for CuraNet Module 1 (Users) form validation,
// searchable nationality list, role-filtered job titles, and qualifications.

export const NAME_REGEX = /^[A-Za-z\u1200-\u137F\s'-]+$/;
export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const FAYDA_REGEX = /^\d{12}$/;
export const PASSPORT_REGEX = /^[A-Za-z0-9]{5,20}$/;
export const E164_REGEX = /^\+[1-9]\d{6,14}$/;

export const NATIONALITIES: string[] = [
  'Ethiopian',
  'Kenyan', 'Sudanese', 'South Sudanese', 'Eritrean', 'Djiboutian', 'Somali', 'Ugandan', 'Tanzanian', 'Rwandan', 'Egyptian', 'Nigerian', 'Ghanaian', 'South African',
  'American', 'British', 'Canadian', 'Australian', 'German', 'French', 'Italian', 'Spanish', 'Dutch', 'Swedish', 'Norwegian', 'Swiss', 'Cuban', 'Indian', 'Chinese', 'Japanese', 'South Korean', 'Pakistani', 'Filipino', 'Turkish', 'Saudi', 'Emirati', 'Israeli', 'Jordanian', 'Lebanese', 'Brazilian', 'Russian', 'Ukrainian', 'Polish', 'Belgian', 'Austrian', 'Irish', 'Portuguese', 'Greek', 'Danish', 'Finnish', 'New Zealander', 'Singaporean', 'Malaysian', 'Indonesian', 'Thai', 'Vietnamese', 'Nepalese', 'Bangladeshi', 'Sri Lankan', 'Moroccan', 'Tunisian', 'Algerian', 'Zambian', 'Zimbabwean', 'Malawian', 'Cameroonian', 'Senegalese', 'Congolese', 'Angolan', 'Mozambican', 'Namibian', 'Botswanan', 'Other',
];

export const QUALIFICATIONS = [
  'Certificate',
  'Level III',
  'Level IV',
  'Diploma',
  "Bachelor's",
  'Doctor of Medicine',
  'Specialty',
  "Master's",
  'PhD',
  'Other',
] as const;

export const JOB_TITLES_BY_ROLE: Record<string, string[]> = {
  hospital_admin: ['Hospital Administrator', 'System Administrator', 'Operations Manager', 'Chief Executive Officer', 'Medical Director'],
  nurse: ['Registered Nurse', 'Staff Nurse', 'Senior Ward Nurse', 'Head Nurse', 'Triage Nurse', 'ICU / NICU Nurse', 'Theatre Nurse', 'ER Nurse', 'Outpatient Nurse', 'Nurse Intern'],
  doctor: ['General Practitioner', 'Internist', 'Pediatrician', 'OB/GYN Physician', 'Emergency Physician', 'Senior Physician', 'Medical Intern', 'Resident Physician', 'Medical Director'],
  receptionist: ['Front Desk Officer', 'Patient Registration Clerk', 'Appointment Coordinator', 'Ward Clerk', 'Reception Supervisor'],
  lab_technologist: ['Laboratory Technologist', 'Senior Lab Technologist', 'Laboratory Lead', 'Phlebotomist', 'Microbiology Technician', 'Lab Intern'],
  laboratory: ['Laboratory Technologist', 'Lab Technician', 'Phlebotomist'],
  pharmacist: ['Pharmacist', 'Senior Pharmacist', 'Pharmacy Lead', 'Clinical Pharmacist', 'Pharmacy Technician', 'Dispensary Officer', 'Pharmacy Intern'],
  cashier: ['Cashier', 'Billing Clerk', 'Senior Cashier', 'Revenue Officer', 'Cashier Supervisor'],
  finance_officer: ['Cashier', 'Billing Clerk', 'Finance Officer', 'Accountant', 'Finance Manager'],
  midwife: ['Midwife', 'Senior Midwife', 'Labour Ward Midwife', 'Antenatal Nurse / Midwife'],
  radiologist: ['Radiologist', 'Senior Radiologist', 'Imaging Department Lead'],
  radiographer: ['Radiographer', 'X-Ray Technician', 'CT / MRI Technologist', 'Sonographer'],
  surgeon: ['General Surgeon', 'Orthopedic Surgeon', 'Neurosurgeon', 'ENT Surgeon', 'Theatre Lead'],
  anaesthetist: ['Anaesthetist', 'Senior Anaesthetist', 'Nurse Anaesthetist'],
  hr_officer: ['HR Officer', 'HR Manager', 'Payroll Officer', 'Recruitment Officer'],
  store_keeper: ['Store Keeper', 'Senior Store Keeper', 'Supply Clerk', 'Central Store Supervisor'],
  insurance_officer: ['Insurance Officer', 'Claims Specialist', 'Social Health Insurance / CBHI Liaison Officer'],
  accountant: ['Accountant', 'Senior Accountant', 'Billing & Reconciliation Officer'],
  records_officer: ['Health Information Officer', 'Medical Records Officer', 'HMIS / DHIS2 Officer', 'Archive Clerk'],
  department_head: ['Department Head', 'Clinical Unit Lead', 'Matron / Chief Nursing Officer'],
};

export function getJobTitlesForRole(roleId: string): string[] {
  const key = roleId.toLowerCase();
  if (JOB_TITLES_BY_ROLE[key]) return JOB_TITLES_BY_ROLE[key];
  if (key.includes('nurse')) return JOB_TITLES_BY_ROLE.nurse;
  if (key.includes('doc') || key.includes('phys')) return JOB_TITLES_BY_ROLE.doctor;
  if (key.includes('lab')) return JOB_TITLES_BY_ROLE.lab_technologist;
  if (key.includes('pharm')) return JOB_TITLES_BY_ROLE.pharmacist;
  if (key.includes('cash') || key.includes('fin') || key.includes('bill')) return JOB_TITLES_BY_ROLE.cashier;
  if (key.includes('hr')) return JOB_TITLES_BY_ROLE.hr_officer;
  if (key.includes('store') || key.includes('inv')) return JOB_TITLES_BY_ROLE.store_keeper;
  if (key.includes('midw')) return JOB_TITLES_BY_ROLE.midwife;
  return ['Staff Member', 'Officer', 'Coordinator', 'Supervisor', 'Specialist', 'Assistant', 'Intern'];
}

export function normalizePhone(raw: string, isEthiopian: boolean): { value: string | null; error?: string } {
  const cleaned = String(raw ?? '').trim().replace(/[\s\-().]/g, '');
  if (!cleaned) return { value: null };
  if (/[A-Za-z]/.test(cleaned)) return { value: null, error: 'Phone number cannot contain letters.' };
  if (/^0[97]\d{8}$/.test(cleaned)) return { value: `+251${cleaned.slice(1)}` };
  if (/^\+251[97]\d{8}$/.test(cleaned)) return { value: cleaned };
  if (/^251[97]\d{8}$/.test(cleaned)) return { value: `+${cleaned}` };
  if (cleaned.startsWith('+') && E164_REGEX.test(cleaned)) {
    if (cleaned.startsWith('+251') && !/^\+251[97]\d{8}$/.test(cleaned)) {
      return { value: null, error: 'Ethiopian mobile must be 09/07XXXXXXXX or +2519/+2517XXXXXXXX.' };
    }
    return { value: cleaned };
  }
  if (isEthiopian) {
    return { value: null, error: 'Use 09XXXXXXXX, 07XXXXXXXX, +2519XXXXXXXX, or +2517XXXXXXXX.' };
  }
  return { value: null, error: 'Foreign phone numbers must include a country code (e.g. +2547...).' };
}

export function ageFromDob(dob: string): number {
  const d = new Date(`${dob}T00:00:00`);
  const today = new Date();
  let age = today.getFullYear() - d.getFullYear();
  const m = today.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < d.getDate())) age -= 1;
  return age;
}

export interface StaffStepInput {
  firstName: string;
  fatherName: string;
  grandfatherName: string;
  amharicName: string;
  sex: string;
  dob: string;
  nationality: string;
  nationalId: string;
  phone: string;
  email: string;
  homeAddress: string;
  emName: string;
  emRel: string;
  emPhone: string;
  jobTitle: string;
  roleId: string;
  departmentId: string;
  branchId: string;
  empType: string;
  startDate: string;
  contractEnd: string;
  roleChanged: boolean;
  roleChangeReason: string;
  showProfessional: boolean;
  profession: string;
  licenceNo: string;
  licenceIssue: string;
  licenceExpiry: string;
  qualification: string;
  qualificationOther: string;
  gradYear: string;
  yearsExp: string;
  accessMode: 'email_invite' | 'staff_id';
}

export function validateStaffStep(step: number, v: StaffStepInput): Record<string, string> {
  const errs: Record<string, string> = {};
  const isEthiopian = v.nationality.toLowerCase() === 'ethiopian';
  const today = new Date().toISOString().slice(0, 10);
  const currentYear = new Date().getFullYear();

  if (step === 0) {
    if (!v.firstName.trim()) errs.firstName = 'First name is required.';
    else if (!NAME_REGEX.test(v.firstName.trim())) errs.firstName = 'Letters (English/Amharic), spaces, apostrophes, and hyphens only.';

    if (!v.fatherName.trim()) errs.fatherName = "Father's name is required.";
    else if (!NAME_REGEX.test(v.fatherName.trim())) errs.fatherName = 'Letters (English/Amharic), spaces, apostrophes, and hyphens only.';

    if (!v.grandfatherName.trim()) errs.grandfatherName = "Grandfather's name is required.";
    else if (!NAME_REGEX.test(v.grandfatherName.trim())) errs.grandfatherName = 'Letters (English/Amharic), spaces, apostrophes, and hyphens only.';

    if (v.amharicName.trim() && !NAME_REGEX.test(v.amharicName.trim())) {
      errs.amharicName = 'Letters (English/Amharic), spaces, apostrophes, and hyphens only.';
    }

    if (!v.sex) errs.sex = 'Select sex.';

    if (!v.dob) errs.dob = 'Date of birth is required.';
    else if (v.dob >= today) errs.dob = 'Date of birth cannot be today or in the future.';
    else if (ageFromDob(v.dob) < 18) errs.dob = 'Staff must be at least 18 years old (interns included).';

    if (!NATIONALITIES.includes(v.nationality)) errs.nationality = 'Choose a nationality from the dropdown.';

    const natId = v.nationalId.trim();
    if (!natId) errs.nationalId = isEthiopian ? 'Fayda FIN (12 digits) is required.' : 'Passport number is required.';
    else if (isEthiopian && !FAYDA_REGEX.test(natId)) errs.nationalId = 'Fayda FIN must be digits only, exactly 12 digits.';
    else if (!isEthiopian && !PASSPORT_REGEX.test(natId)) errs.nationalId = 'Passport number must be 5–20 letters and numbers only.';

    const phoneCheck = normalizePhone(v.phone, isEthiopian);
    if (!v.phone.trim()) errs.phone = 'Phone number is required.';
    else if (phoneCheck.error) errs.phone = phoneCheck.error;

    if (v.email.trim() && !EMAIL_REGEX.test(v.email.trim())) errs.email = 'Enter a valid email address.';

    if (!v.homeAddress.trim()) errs.homeAddress = 'Home address is required.';

    if (!v.emName.trim()) errs.emName = 'Emergency contact name is required.';
    else if (!NAME_REGEX.test(v.emName.trim())) errs.emName = 'Letters, spaces, apostrophes, and hyphens only.';

    if (!v.emRel.trim()) errs.emRel = 'Relationship is required.';

    const emPhoneCheck = normalizePhone(v.emPhone, isEthiopian);
    if (!v.emPhone.trim()) errs.emPhone = 'Emergency phone is required.';
    else if (emPhoneCheck.error) errs.emPhone = emPhoneCheck.error;
  }

  if (step === 1) {
    if (!v.roleId) errs.roleId = 'Select a role.';
    if (!v.jobTitle.trim()) errs.jobTitle = 'Select a job title for this role.';
    if (!v.departmentId) errs.departmentId = 'Select a department.';
    if (!v.branchId) errs.branchId = 'Select a branch.';
    if (!v.startDate) errs.startDate = 'Start date is required.';
    if (v.empType === 'contract') {
      if (!v.contractEnd) errs.contractEnd = 'Contract end date is required.';
      else if (v.startDate && v.contractEnd <= v.startDate) errs.contractEnd = 'Contract end date must be after start date.';
    }
    if (v.roleChanged && !v.roleChangeReason.trim()) errs.roleChangeReason = 'A reason is required when changing role.';
  }

  if (step === 2 && v.showProfessional) {
    if (!v.profession.trim()) errs.profession = 'Profession is required for clinical roles.';
    if (!v.licenceNo.trim()) errs.licenceNo = 'Licence number is required.';
    if (!v.licenceExpiry) errs.licenceExpiry = 'Licence expiry date is required.';
    else if (v.licenceIssue && v.licenceExpiry <= v.licenceIssue) errs.licenceExpiry = 'Licence expiry must be after issue date.';
    if (!v.qualification) errs.qualification = 'Select highest qualification.';
    if (v.qualification === 'Other' && !v.qualificationOther.trim()) errs.qualificationOther = 'Specify your qualification.';

    if (v.gradYear.trim()) {
      const gy = Number(v.gradYear);
      if (!Number.isInteger(gy) || gy < 1950 || gy > currentYear) {
        errs.gradYear = `Enter a valid year between 1950 and ${currentYear}.`;
      }
    }
    if (v.yearsExp.trim()) {
      const ex = Number(v.yearsExp);
      if (!Number.isInteger(ex) || ex < 0 || ex > 60) {
        errs.yearsExp = 'Experience must be between 0 and 60 years.';
      } else if (v.dob && ageFromDob(v.dob) >= 18 && ex > ageFromDob(v.dob) - 16) {
        errs.yearsExp = 'Experience cannot exceed age minus 16 years.';
      }
    }
  }

  if (step === 4) {
    if (v.accessMode === 'email_invite') {
      if (!v.email.trim()) errs.email = 'Login email is required (or switch to Temporary password).';
      else if (!EMAIL_REGEX.test(v.email.trim())) errs.email = 'Enter a valid email address.';
    }
  }

  return errs;
}
