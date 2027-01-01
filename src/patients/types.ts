export type AppLinkStatus = 'not_linked' | 'requested' | 'invited' | 'pending_accept' | 'sync_pending' | 'linked' | 'rejected';
export type PatientRecordStatus = 'active' | 'admitted' | 'discharged' | 'merged' | 'deceased' | 'deactivated';
export type RegistrationRoute = 'reception' | 'app' | 'existing_link' | 'emergency' | 'newborn';
export type PayerType = 'self' | 'community' | 'social' | 'private' | 'company';

export interface PatientRecordM6 {
  id: string;
  hospital_id: string;
  branch_id: string;
  mrn: string;
  first_name: string;
  father_name: string;
  grandfather_name: string;
  full_name: string;
  full_name_amharic: string;
  sex: 'Female' | 'Male';
  birth_date: string | null;
  birth_date_estimated: boolean;
  age_years: number;
  photo_url: string;
  phone: string;
  email?: string;
  invite_email_status?: 'none' | 'sent' | 'failed' | 'not_configured';
  invite_sms_status?: 'none' | 'sent' | 'failed' | 'not_configured';
  invite_sent_at?: string | null;
  invite_download_url?: string;
  region: string;
  subcity_zone: string;
  woreda: string;
  kebele: string;
  house_number: string;
  id_type: 'fayda_fin' | 'passport' | 'none';
  fayda_fin: string | null;
  passport_number: string | null;
  emergency_contact_name: string;
  emergency_contact_relation: string;
  emergency_contact_phone: string;
  payer_type: PayerType;
  payer_number: string;
  payer_expiry: string | null;
  payer_verified: boolean;
  preferred_language: string;
  disability_notes: string;
  needs_interpreter: boolean;
  department: string;
  registration_route: RegistrationRoute;
  is_temporary_mrn: boolean;
  is_incomplete: boolean;
  mother_patient_id: string | null;
  details_verified: boolean;
  app_status: AppLinkStatus;
  last_visit_at: string | null;
  merged_into_patient_id: string | null;
  deceased_at: string | null;
  card_printed_count: number;
  status: PatientRecordStatus;
  created_at: string;
}

export interface PatientInviteResult {
  emailStatus: 'none' | 'sent' | 'failed' | 'not_configured';
  emailMessage?: string;
  smsStatus: 'none' | 'sent' | 'failed' | 'not_configured';
  smsMessage?: string;
  amharicSmsText: string;
  downloadUrl: string;
  activationCode?: string;
  hospitalName: string;
}

export interface FinPortalLookupPrefill {
  firstName: string;
  fatherName: string;
  grandfatherName: string;
  fullName: string;
  fullNameAmharic: string;
  sex: 'Female' | 'Male' | '';
  birthDate: string;
  birthDateEstimated: boolean;
  phone: string;
  email: string;
  region: string;
  subcityZone: string;
  woreda: string;
  kebele: string;
  houseNumber: string;
  faydaFin: string;
  passportNumber: string;
  emergencyContactName: string;
  emergencyContactRelation: string;
  emergencyContactPhone: string;
  payerType: PayerType;
  payerNumber: string;
  payerExpiry: string;
  preferredLanguage: string;
  disabilityNotes: string;
  needsInterpreter: boolean;
}

export interface FinPortalLookupResult {
  found: boolean;
  source?: 'this_hospital' | 'patient_account' | 'mobile_app';
  patient?: PatientRecordM6;
  mobileAppUserId?: string | null;
  patientAccountId?: string | null;
  prefill?: FinPortalLookupPrefill;
  mobileLookupConfigured?: boolean;
  mobileLookupUnreachable?: boolean;
}

export interface LinkRequestRow {
  id: string;
  hospital_id: string;
  patient_account_id: string;
  request_kind: 'new_registration' | 'link_existing' | 'correction' | 'profile_update';
  submitted_details: Record<string, unknown>;
  status: 'waiting' | 'more_info' | 'linked' | 'rejected' | 'cancelled';
  staff_message: string;
  rejection_reason: string;
  reviewed_by_name: string | null;
  reviewed_at: string | null;
  created_at: string;
}

export interface MatchCandidate {
  id: string;
  mrn: string;
  full_name: string;
  sex: string;
  birth_date: string | null;
  age_years: number;
  phone: string;
  fayda_fin: string | null;
  passport_number: string | null;
  app_status: AppLinkStatus;
  status: string;
  matchReasons: string[];
  phoneOnly: boolean;
}

export interface PatientMergeRow {
  id: string;
  kept_mrn: string;
  merged_mrn: string;
  reason: string;
  merged_by_name: string;
  merged_at: string;
}

/** Exact Section 6 colours — NEVER overridden by hospital brand colour! */
export const MODULE6_COLORS = {
  primary: '#582BE8',
  linked: '#15803D',
  active: '#15803D',
  requested: '#1D4ED8',
  invited: '#1D4ED8',
  unverified: '#C2410C',
  syncPending: '#C2410C',
  duplicate: '#C2410C',
  rejected: '#DC2626',
  emergency: '#DC2626',
  notLinked: '#64748B',
} as const;

export const APP_STATUS_META: Record<AppLinkStatus, { label: string; color: string; bg: string; border: string }> = {
  linked: { label: 'Active', color: MODULE6_COLORS.active, bg: '#F0FDF4', border: '#BBF7D0' },
  requested: { label: 'Requested', color: MODULE6_COLORS.requested, bg: '#EFF6FF', border: '#BFDBFE' },
  invited: { label: 'Invited', color: MODULE6_COLORS.invited, bg: '#EFF6FF', border: '#BFDBFE' },
  pending_accept: { label: 'Invited', color: MODULE6_COLORS.invited, bg: '#EFF6FF', border: '#BFDBFE' },
  sync_pending: { label: 'Sync pending', color: MODULE6_COLORS.syncPending, bg: '#FFF7ED', border: '#FED7AA' },
  rejected: { label: 'Rejected', color: MODULE6_COLORS.rejected, bg: '#FEF2F2', border: '#FECACA' },
  not_linked: { label: 'No account', color: MODULE6_COLORS.notLinked, bg: '#F1F5F9', border: '#CBD5E1' },
};

export const REQUEST_STATUS_META: Record<LinkRequestRow['status'], { label: string; color: string; bg: string; border: string }> = {
  waiting: { label: 'Requested', color: MODULE6_COLORS.requested, bg: '#EFF6FF', border: '#BFDBFE' },
  more_info: { label: 'Unverified', color: MODULE6_COLORS.unverified, bg: '#FFF7ED', border: '#FED7AA' },
  linked: { label: 'Active', color: MODULE6_COLORS.active, bg: '#F0FDF4', border: '#BBF7D0' },
  rejected: { label: 'Rejected', color: MODULE6_COLORS.rejected, bg: '#FEF2F2', border: '#FECACA' },
  cancelled: { label: 'Cancelled', color: MODULE6_COLORS.notLinked, bg: '#F1F5F9', border: '#CBD5E1' },
};

export const PAYER_LABELS: Record<PayerType, string> = {
  self: 'Self pay',
  community: 'Community-based (CBHI)',
  social: 'Social health insurance',
  private: 'Private insurance',
  company: 'Company / Employer',
};

export function validateFaydaFin(fin: string): { valid: boolean; error?: string } {
  const trimmed = fin.trim();
  if (!trimmed) return { valid: true }; // optional!
  if (!/^\d{12}$/.test(trimmed)) {
    return { valid: false, error: 'Fayda FIN must be digits only, exactly 12 digits.' };
  }
  return { valid: true };
}

export function calculateAgeFromDob(birthDate: string | null | undefined, nowDate = new Date()): number {
  if (!birthDate) return 0;
  const d = new Date(birthDate);
  if (Number.isNaN(d.getTime())) return 0;
  let age = nowDate.getUTCFullYear() - d.getUTCFullYear();
  const m = nowDate.getUTCMonth() - d.getUTCMonth();
  if (m < 0 || (m === 0 && nowDate.getUTCDate() < d.getUTCDate())) age--;
  return Math.max(0, Math.min(130, age));
}

export function isAdultDependant(birthDate: string, nowDate = new Date()): boolean {
  return calculateAgeFromDob(birthDate, nowDate) >= 18;
}

/** Safety rule: NEVER link an account by phone number alone! */
export function isSafeLinkVerification(verificationMethod: string): boolean {
  const cleaned = verificationMethod.trim().toLowerCase();
  return Boolean(cleaned) && cleaned !== 'phone_only' && cleaned !== 'phone';
}

export function isPhoneOnlyMatch(reasons: string[]): boolean {
  return reasons.length === 1 && reasons[0] === 'phone';
}

/** Find possible duplicate groups in the loaded patient list (never silent auto-merge!). */
export function findPossibleDuplicatePairs(patients: PatientRecordM6[]): Array<{ a: PatientRecordM6; b: PatientRecordM6; reasons: string[]; phoneOnly: boolean }> {
  const active = patients.filter((p) => p.status !== 'merged' && p.status !== 'deactivated');
  const pairs: Array<{ a: PatientRecordM6; b: PatientRecordM6; reasons: string[]; phoneOnly: boolean }> = [];
  for (let i = 0; i < active.length; i++) {
    for (let j = i + 1; j < active.length; j++) {
      const a = active[i];
      const b = active[j];
      const reasons: string[] = [];
      if (a.fayda_fin && b.fayda_fin && a.fayda_fin === b.fayda_fin) reasons.push('fayda_fin');
      if (a.passport_number && b.passport_number && a.passport_number.toLowerCase() === b.passport_number.toLowerCase()) reasons.push('passport');
      if (a.full_name && b.full_name && a.full_name.trim().toLowerCase() === b.full_name.trim().toLowerCase()) {
        if (a.birth_date && b.birth_date && a.birth_date === b.birth_date) reasons.push('name+dob');
        else reasons.push('name');
      }
      const pA = (a.phone || '').replace(/\D/g, '').slice(-9);
      const pB = (b.phone || '').replace(/\D/g, '').slice(-9);
      if (pA.length >= 9 && pA === pB) reasons.push('phone');
      if (reasons.length > 0) {
        pairs.push({ a, b, reasons, phoneOnly: isPhoneOnlyMatch(reasons) });
      }
    }
  }
  return pairs;
}

export function canRegisterWithoutPhone(input: { firstName: string; fatherName: string; sex: string; birthDateOrAge: string; phone: string }): boolean {
  return Boolean(input.firstName.trim() && input.fatherName.trim() && (input.sex === 'Female' || input.sex === 'Male') && input.birthDateOrAge.trim());
}

export function validateOptionalEmail(email: string): { valid: boolean; error?: string } {
  const trimmed = email.trim();
  if (!trimmed) return { valid: true };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    return { valid: false, error: 'Enter a valid email address (or leave it blank).' };
  }
  return { valid: true };
}

/** Dynamic Amharic SMS invitation preview — hospital name, MRN & download URL always come live! */
export function buildAmharicInviteSmsPreview(params: {
  hospitalName: string;
  mrn?: string;
  downloadUrl?: string;
  activationCode?: string;
}): string {
  const hosp = params.hospitalName.trim() || 'CuraNet';
  const mrn = params.mrn?.trim() || 'MRN-XXXX';
  const link = params.downloadUrl?.trim() || 'https://github.com/Simon-Ahmed/patient-app/releases/latest';
  const base = `እንኳን ወደ ${hosp} በደህና መጡ! የህክምና መዝገብ ቁጥርዎ (MRN): ${mrn}። የCuraNet መተግበሪያን እዚህ ያውርዱና ይመዝገቡ: ${link}`;
  return params.activationCode?.trim() ? `${base}። ማግበሪያ ኮድ: ${params.activationCode.trim()}` : base;
}

const CLINICAL_VIEW_MODULES = [
  'medical_records', 'outpatient', 'triage', 'inpatient', 'nursing',
  'emergency', 'icu_nicu', 'surgery', 'maternity', 'pediatrics', 'dialysis', 'oncology',
] as const;

const CLINICAL_ROLE_SLUGS = new Set([
  'doctor', 'nurse', 'midwife', 'surgeon', 'anaesthetist', 'anesthetist',
  'clinical_officer', 'paediatrician', 'pediatrician', 'obstetrician', 'gynecologist', 'specialist',
]);

/**
 * Only authorized clinical staff (or custom roles granted explicit clinical view access)
 * may see patient medical information (allergies, vitals, diagnoses, notes).
 * Receptionist, Cashier, Insurance, Records Officer, Accountant, Store Keeper, HR, and
 * non-clinical Hospital Admin are LOCKED by default — matching database RLS!
 */
export function canRoleViewMedicalInfo(
  roleId: string,
  effectivePermissions?: Record<string, { view?: boolean } | undefined>,
): boolean {
  const slug = (roleId ?? '').trim().toLowerCase();
  if (effectivePermissions && Object.keys(effectivePermissions).length > 0) {
    return CLINICAL_VIEW_MODULES.some((mod) => Boolean(effectivePermissions[mod]?.view));
  }
  return CLINICAL_ROLE_SLUGS.has(slug);
}


