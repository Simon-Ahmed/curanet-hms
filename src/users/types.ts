export type StaffStatus = 'draft' | 'invited' | 'active' | 'suspended' | 'deactivated' | 'cancelled';
export type EmploymentType = 'permanent' | 'contract' | 'part_time' | 'visiting' | 'intern';
export type DocType =
  | 'national_id'
  | 'degree'
  | 'licence'
  | 'contract'
  | 'cv'
  | 'training'
  | 'medical_fitness'
  | 'other';

export interface StaffProfile {
  id: string;
  hospital_id: string;
  user_id: string | null;
  full_name: string;
  first_name: string | null;
  father_name: string | null;
  grandfather_name: string | null;
  full_name_amharic: string | null;
  photo_path: string | null;
  photo_url?: string | null;
  sex: 'Female' | 'Male' | null;
  date_of_birth: string | null;
  nationality: string | null;
  national_id: string | null;
  phone: string | null;
  email: string | null;
  home_address: string | null;
  emergency_contact_name: string | null;
  emergency_contact_relation: string | null;
  emergency_contact_phone: string | null;
  staff_code: string | null;
  login_identifier: string;
  job_title: string | null;
  hospital_role_id: string;
  branch_id: string | null;
  department_id: string | null;
  employment_type: EmploymentType | null;
  start_date: string | null;
  contract_end_date: string | null;
  supervisor_name: string | null;
  profession: string | null;
  specialty: string | null;
  licence_number: string | null;
  licence_authority: string | null;
  licence_issue_date: string | null;
  licence_expiry_date: string | null;
  highest_qualification: string | null;
  qualification_other?: string | null;
  institution: string | null;
  graduation_year: number | null;
  years_experience: number | null;
  account_mode: 'email_invite' | 'staff_id';
  status: StaffStatus;
  suspend_reason: string | null;
  suspend_until: string | null;
  deactivate_reason: string | null;
  last_working_day: string | null;
  must_change_password: boolean;
  invite_status: string;
  invite_error: string | null;
  invite_sent_at: string | null;
  last_login_at: string | null;
  ever_logged_in: boolean;
  verified_snapshot: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

export interface StaffDocumentRecord {
  id: string;
  doc_type: DocType;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  storage_path: string;
  signed_url?: string | null;
  version: number;
  is_current: boolean;
  status: 'pending' | 'verified' | 'rejected';
  reject_reason: string | null;
  uploaded_by_name: string;
  verified_by_name: string | null;
  verified_at: string | null;
  created_at: string;
}

export interface StaffEmploymentHistory {
  id: string;
  event_type: string;
  summary: string;
  reason: string | null;
  actor_name: string;
  created_at: string;
}

export interface StaffIdCard {
  id: string;
  card_number: string;
  qr_token: string;
  status: 'active' | 'lost' | 'reissued' | 'revoked';
  status_reason: string | null;
  expires_at: string;
  print_count: number;
  last_printed_at: string | null;
  issued_by_name: string;
  issued_at: string;
}

export interface StaffChangeRequest {
  id: string;
  field_group: 'official_name' | 'licence' | 'photo';
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  requested_name: string;
  created_at: string;
}

export interface SeatQuota {
  planName: string;
  maxSeats: number | null;
  usedSeats: number;
}

export const STATUS_META: Record<StaffStatus, { label: string; cls: string; dot: string }> = {
  active: { label: 'Active', cls: 'border-emerald-200 bg-emerald-50 text-emerald-700', dot: 'bg-emerald-500' },
  invited: { label: 'Invited', cls: 'border-blue-200 bg-blue-50 text-blue-700', dot: 'bg-blue-500' },
  draft: { label: 'Draft', cls: 'border-slate-200 bg-slate-100 text-slate-600', dot: 'bg-slate-400' },
  suspended: { label: 'Suspended', cls: 'border-orange-200 bg-orange-50 text-orange-700', dot: 'bg-orange-500' },
  deactivated: { label: 'Deactivated', cls: 'border-red-200 bg-red-50 text-red-700', dot: 'bg-red-500' },
  cancelled: { label: 'Cancelled', cls: 'border-slate-200 bg-slate-100 text-slate-500', dot: 'bg-slate-400' },
};

export const DOC_TYPE_LABELS: Array<{ type: DocType; label: string; neededFor: string; requiredForAll?: boolean }> = [
  { type: 'national_id', label: 'National ID (Fayda) or Passport', neededFor: 'Everyone', requiredForAll: true },
  { type: 'contract', label: 'Employment Contract', neededFor: 'Everyone', requiredForAll: true },
  { type: 'degree', label: 'Degree or Diploma', neededFor: 'Professional roles' },
  { type: 'licence', label: 'Professional Licence', neededFor: 'Licensed roles' },
  { type: 'cv', label: 'CV / Resume', neededFor: 'Optional' },
  { type: 'training', label: 'Training Certificates', neededFor: 'Optional' },
  { type: 'medical_fitness', label: 'Medical Fitness Certificate', neededFor: 'Optional' },
];

export const EMPLOYMENT_TYPE_LABELS: Record<EmploymentType, string> = {
  permanent: 'Permanent',
  contract: 'Contract',
  part_time: 'Part-time',
  visiting: 'Visiting',
  intern: 'Intern',
};

export function isClinicalOrLicensedRole(roleId: string): boolean {
  const rid = roleId.toLowerCase();
  return [
    'doctor', 'physician', 'nurse', 'midwife', 'surgeon', 'anaesthetist',
    'radiologist', 'radiographer', 'lab_technologist', 'lab_technician',
    'pharmacist', 'dentist', 'ophthalmologist', 'dialysis', 'physiotherapist',
  ].some((k) => rid.includes(k));
}

export function generateStaffCode(hospitalName: string, roleId: string, sequence: number): string {
  const hospPrefix = (hospitalName.replace(/[^A-Za-z]/g, '').slice(0, 3) || 'CUR').toUpperCase();
  const rolePrefix = (roleId.replace(/[^A-Za-z]/g, '').slice(0, 3) || 'STF').toUpperCase();
  return `${hospPrefix}-${rolePrefix}-${String(sequence).padStart(4, '0')}`;
}

export type LicenceHealth = 'none' | 'valid' | 'expiring_90' | 'expiring_30' | 'expiring_7' | 'expired';

export function getLicenceHealth(expiryDate: string | null | undefined): { state: LicenceHealth; daysLeft: number | null; label: string } {
  if (!expiryDate) return { state: 'none', daysLeft: null, label: '—' };
  const diffMs = new Date(`${expiryDate}T00:00:00`).getTime() - new Date().setHours(0, 0, 0, 0);
  const days = Math.ceil(diffMs / (24 * 60 * 60 * 1000));
  if (days < 0) return { state: 'expired', daysLeft: days, label: `Expired (${Math.abs(days)}d ago)` };
  if (days <= 7) return { state: 'expiring_7', daysLeft: days, label: `Expiring in ${days}d` };
  if (days <= 30) return { state: 'expiring_30', daysLeft: days, label: `Expiring in ${days}d` };
  if (days <= 90) return { state: 'expiring_90', daysLeft: days, label: `${days}d left` };
  return { state: 'valid', daysLeft: days, label: expiryDate };
}
