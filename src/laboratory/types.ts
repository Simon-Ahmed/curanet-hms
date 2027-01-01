export type LabOrderStatus =
  | 'ordered'
  | 'collected'
  | 'received'
  | 'processing'
  | 'to_verify'
  | 'verified'
  | 'released'
  | 'rejected'
  | 'referred_out';

export type LabFlag = 'normal' | 'abnormal' | 'critical';
export type LabPriority = 'Routine' | 'Urgent' | 'STAT';

export type SampleCondition =
  | 'acceptable'
  | 'hemolyzed'
  | 'clotted'
  | 'insufficient'
  | 'wrong_patient'
  | 'leaking'
  | 'unlabeled'
  | 'expired';

export interface LabTestRecord {
  id: string;
  hospital_id: string;
  branch_id: string;
  test_code: string;
  test_name: string;
  section: string;
  sample_type: string;
  unit: string;
  ref_low: number | null;
  ref_high: number | null;
  ref_text: string;
  critical_low: number | null;
  critical_high: number | null;
  target_turnaround_min: number;
  service_code: string;
  is_sensitive: boolean;
  is_active: boolean;
  approved_by_name: string | null;
  approved_at: string | null;
  approved_version: number;
}

export interface LabOrderPatientSummary {
  id: string;
  mrn: string;
  full_name: string;
  age_years: number;
  sex: string;
  phone?: string;
}

export interface LabOrderM10 {
  id: string;
  hospital_id: string;
  branch_id: string;
  patient_id: string;
  test_id: string | null;
  test_name: string;
  section: string;
  specimen_type: string;
  barcode: string;
  priority: LabPriority;
  clinical_reason: string;
  ordered_by: string | null;
  ordered_by_doctor: string;
  status: LabOrderStatus;
  is_sensitive: boolean;
  is_outside_referral: boolean;
  referral_note: string | null;
  payment_status: 'unpaid' | 'paid' | 'waived' | 'covered' | 'not_billed';
  invoice_id: string | null;
  result_text: string | null;
  result_flag: LabFlag | null;
  collected_by_name: string | null;
  collected_at: string | null;
  received_by_name: string | null;
  received_at: string | null;
  started_by_name: string | null;
  started_at: string | null;
  verified_by_name: string | null;
  verified_at: string | null;
  released_by_name: string | null;
  released_at: string | null;
  acknowledged_by_name: string | null;
  acknowledged_at: string | null;
  rejected_by_name: string | null;
  rejected_at: string | null;
  rejected_reason: string | null;
  critical_ack_by_name: string | null;
  critical_ack_at: string | null;
  target_turnaround_min: number | null;
  due_at: string | null;
  created_at: string;
  patient?: LabOrderPatientSummary;
}

export interface SampleRecord {
  id: string;
  hospital_id: string;
  branch_id: string;
  lab_order_id: string;
  patient_id: string;
  barcode: string;
  sample_type: string;
  identifiers_verified: string[];
  condition: SampleCondition;
  status: 'collected' | 'received' | 'processing' | 'rejected';
  is_incident: boolean;
  collector_name: string;
  collected_at: string;
  received_by_name: string | null;
  received_at: string | null;
  rejected_by_name: string | null;
  rejected_at: string | null;
  rejection_reason: string | null;
  rejection_note: string | null;
  new_sample_needed: boolean;
  replacement_order_id: string | null;
}

export interface LabResultRecord {
  id: string;
  hospital_id: string;
  branch_id: string;
  lab_order_id: string;
  patient_id: string;
  test_id: string | null;
  test_name_snapshot: string;
  value_numeric: number | null;
  value_text: string;
  unit_snapshot: string;
  ref_low_snapshot: number | null;
  ref_high_snapshot: number | null;
  ref_text_snapshot: string;
  critical_low_snapshot: number | null;
  critical_high_snapshot: number | null;
  method: string;
  comment: string;
  flag: LabFlag;
  status: 'draft' | 'to_verify' | 'returned' | 'verified' | 'released';
  is_sensitive: boolean;
  current_version: number;
  machine_message_id: string | null;
  entered_by: string | null;
  entered_by_name: string;
  entered_at: string;
  verified_by: string | null;
  verified_by_name: string | null;
  verified_at: string | null;
  single_person_exception: boolean;
  single_person_reason: string | null;
  returned_by_name: string | null;
  return_reason: string | null;
  released_by_name: string | null;
  released_at: string | null;
  acknowledged_by_name: string | null;
  acknowledged_at: string | null;
  counselling_confirmed: boolean;
}

export interface ResultVersionRecord {
  id: string;
  hospital_id: string;
  lab_result_id: string;
  lab_order_id: string;
  patient_id: string;
  version_number: number;
  action_kind: 'verified' | 'released' | 'amended';
  test_name_snapshot: string;
  value_numeric: number | null;
  value_text: string;
  unit_snapshot: string;
  ref_low_snapshot: number | null;
  ref_high_snapshot: number | null;
  ref_text_snapshot: string;
  critical_low_snapshot: number | null;
  critical_high_snapshot: number | null;
  method: string;
  comment: string;
  flag: LabFlag;
  reason: string;
  supersedes_version_id: string | null;
  entered_by_name: string;
  verified_by_name: string;
  single_person_exception: boolean;
  single_person_reason: string | null;
  created_at: string;
}

export interface CriticalNotificationRecord {
  id: string;
  hospital_id: string;
  lab_order_id: string;
  lab_result_id: string | null;
  patient_id: string;
  test_name_snapshot: string;
  value_summary: string;
  status: 'open' | 'escalated' | 'acknowledged';
  attempt_count: number;
  escalation_level: number;
  escalation_due_at: string;
  last_notified_at: string;
  person_informed: string | null;
  informed_at: string | null;
  repeat_back_confirmed: boolean;
  acknowledged_by_name: string | null;
  acknowledged_at: string | null;
  notes: string;
  created_at: string;
}

export interface QualityCheckRecord {
  id: string;
  hospital_id: string;
  test_id: string | null;
  section: string;
  control_material: string;
  control_level: 'low' | 'normal' | 'high';
  expected_min: number | null;
  expected_max: number | null;
  measured_value: number | null;
  unit: string;
  outcome: 'pass' | 'warn' | 'fail';
  corrective_action: string;
  recorded_by_name: string;
  checked_at: string;
}

export interface ReagentBatchRecord {
  id: string;
  hospital_id: string;
  reagent_name: string;
  section: string;
  lot_number: string;
  expiry_date: string;
  quantity: number;
  unit: string;
  reorder_level: number;
  supplier_name: string;
  status: 'active' | 'quarantined' | 'expired' | 'depleted';
  received_by_name: string;
  received_at: string;
}

export interface LabChargeRow {
  lab_order_id: string;
  patient_name: string;
  patient_mrn: string;
  barcode: string;
  test_name: string;
  section: string;
  priority: LabPriority;
  payment_status: string;
  invoice_number: string | null;
  amount_etb: number | null;
  invoice_status: string | null;
  order_status: LabOrderStatus;
  created_at: string;
}

export interface LabCapabilities {
  canView: boolean;
  canOrder: boolean;
  canCollect: boolean;
  canReceive: boolean;
  canEnter: boolean;
  canVerify: boolean;
  canRelease: boolean;
  canAckCritical: boolean;
  canManageCatalogue: boolean;
  canManageQc: boolean;
  canViewCharges: boolean;
  canSmallHospitalOverride: boolean;
  cashierOnly: boolean;
}

/** Exact Section 3 status colours — NEVER overridden by hospital brand colour! Every status also shows text. */
export const LAB_STATUS_META: Record<
  LabOrderStatus,
  { label: string; color: string; bg: string; border: string }
> = {
  ordered: { label: 'Ordered', color: '#64748B', bg: '#F1F5F9', border: '#CBD5E1' },
  referred_out: { label: 'Outside referral', color: '#64748B', bg: '#F1F5F9', border: '#CBD5E1' },
  collected: { label: 'Collected', color: '#1D4ED8', bg: '#EFF6FF', border: '#BFDBFE' },
  received: { label: 'Received', color: '#1D4ED8', bg: '#EFF6FF', border: '#BFDBFE' },
  processing: { label: 'Processing', color: '#582BE8', bg: '#EEECFE', border: '#DDD6FE' },
  to_verify: { label: 'To verify', color: '#C2410C', bg: '#FFF7ED', border: '#FED7AA' },
  verified: { label: 'Verified', color: '#15803D', bg: '#F0FDF4', border: '#BBF7D0' },
  released: { label: 'Released', color: '#15803D', bg: '#DCFCE7', border: '#86EFAC' },
  rejected: { label: 'Rejected', color: '#DC2626', bg: '#FEF2F2', border: '#FECACA' },
};

export const LAB_FLAG_META: Record<
  LabFlag,
  { label: string; color: string; bg: string; border: string }
> = {
  normal: { label: 'Normal', color: '#15803D', bg: '#F0FDF4', border: '#BBF7D0' },
  abnormal: { label: 'Abnormal', color: '#C2410C', bg: '#FFF7ED', border: '#FED7AA' },
  critical: { label: 'Critical', color: '#DC2626', bg: '#FEF2F2', border: '#FECACA' },
};

export const SAMPLE_CONDITION_OPTIONS: Array<{ value: SampleCondition; label: string; incident?: boolean }> = [
  { value: 'hemolyzed', label: 'Hemolyzed specimen' },
  { value: 'clotted', label: 'Clotted specimen' },
  { value: 'insufficient', label: 'Insufficient volume' },
  { value: 'wrong_patient', label: 'Wrong-patient sample (creates incident)', incident: true },
  { value: 'leaking', label: 'Container leaking / damaged' },
  { value: 'unlabeled', label: 'Unlabeled / illegible label' },
  { value: 'expired', label: 'Expired / delayed transport' },
];

export const PAYMENT_BADGE_META: Record<string, { label: string; color: string; bg: string; border: string }> = {
  paid: { label: 'Paid', color: '#15803D', bg: '#F0FDF4', border: '#BBF7D0' },
  covered: { label: 'Covered (repeat)', color: '#1D4ED8', bg: '#EFF6FF', border: '#BFDBFE' },
  waived: { label: 'Waived', color: '#1D4ED8', bg: '#EFF6FF', border: '#BFDBFE' },
  unpaid: { label: 'Unpaid', color: '#C2410C', bg: '#FFF7ED', border: '#FED7AA' },
  not_billed: { label: 'Not billed', color: '#64748B', bg: '#F1F5F9', border: '#CBD5E1' },
};
