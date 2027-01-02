export type VisitStatus =
  | 'registered'
  | 'waiting_card_payment'
  | 'waiting_triage'
  | 'waiting_consultation_payment'
  | 'waiting_payment'
  | 'triage'
  | 'waiting_doctor'
  | 'in_consultation'
  | 'waiting_test_payment'
  | 'waiting_test'
  | 'sample_rejected'
  | 'results_ready'
  | 'waiting_medicine_payment'
  | 'waiting_pharmacy'
  | 'pharmacy'
  | 'admitted'
  | 'referred_out'
  | 'referred_external'
  | 'completed'
  | 'left_early'
  | 'cancelled';

export type VisitEntryRoute = 'walk_in' | 'returning' | 'app_booking' | 'emergency';
export type PaymentTiming = 'pay_before_service' | 'pay_after_service' | 'pay_at_exit';
export type FlowMenuKey = 'reception' | 'cashier' | 'triage' | 'doctor';

export interface ReceptionVisitRow {
  id: string;
  visit_number: string;
  patient_id: string;
  branch_code: string;
  entry_route: VisitEntryRoute;
  card_type: 'new' | 'returning' | 'expired' | 'lost';
  is_emergency: boolean;
  status: VisitStatus;
  plain_location: string;
  card_fee_status: 'pending' | 'paid' | 'not_needed_valid' | 'exempt' | 'deferred';
  department_name: string;
  card_printed_count: number;
  version: number;
  created_at: string;
  patient?: {
    id: string;
    mrn: string;
    full_name: string;
    sex: string;
    age_years: number;
    phone: string;
    payer_type: string;
    card_issued_at?: string | null;
    card_expires_at?: string | null;
  } | null;
}

export interface CashierInvoiceRow {
  id: string;
  invoice_number: string;
  visit_id: string;
  visit_number: string;
  visit_status: string;
  visit_is_emergency: boolean;
  visit_version: number;
  is_current_stage_pending: boolean;
  patient_id: string;
  patient_name: string;
  patient_mrn: string;
  branch_code: string;
  fee_stage: string | null;
  service_code: string;
  service_name: string;
  amount_etb: number;
  subtotal_etb?: number;
  discount_etb?: number;
  waived_etb?: number;
  insurance_covered_etb?: number;
  patient_payable_etb: number | null;
  balance_etb: number | null;
  payment_method: string;
  reference_number: string | null;
  payment_entry_mode: 'manual' | 'verified' | 'exempt';
  payer_type_snapshot: string;
  status: 'unpaid' | 'paid' | 'void';
  hospital_name_snapshot?: string;
  logo_url_snapshot?: string;
  paid_at: string | null;
  created_at: string;
}

export interface OnDutyDoctor {
  user_id: string;
  staff_directory_id: string;
  full_name: string;
  specialty: string;
  department_id: string;
  room_number: string;
  duty_status: string;
  queue_count: number;
}

export interface AlertLimits {
  temp_low: number;
  temp_high: number;
  bp_sys_low: number;
  bp_sys_high: number;
  bp_dia_low: number;
  bp_dia_high: number;
  pulse_low: number;
  pulse_high: number;
  rr_low: number;
  rr_high: number;
  spo2_low: number;
  pain_high: number;
}

export interface TriageQueueRow {
  id: string;
  visit_number: string;
  patient_id: string;
  branch_code: string;
  entry_route: VisitEntryRoute;
  is_emergency: boolean;
  status: VisitStatus;
  urgency: 'red' | 'orange' | 'yellow' | 'green' | 'routine';
  chief_complaint: string;
  department_id: string | null;
  department_name: string;
  assigned_doctor_id: string | null;
  assigned_doctor_name: string;
  booked_doctor_id: string | null;
  triage_draft: Record<string, string> | null;
  version: number;
  created_at: string;
  updated_at: string;
  patient?: {
    id: string;
    mrn: string;
    full_name: string;
    sex: string;
    age_years: number;
    phone: string;
    payer_type: string;
  } | null;
}

export interface DoctorQueueRow {
  id: string;
  visit_number: string;
  patient_id: string;
  branch_code: string;
  is_emergency: boolean;
  status: VisitStatus;
  urgency: 'red' | 'orange' | 'yellow' | 'green' | 'routine';
  chief_complaint: string;
  department_name: string;
  assigned_doctor_id: string | null;
  assigned_doctor_name: string;
  called_at: string | null;
  recall_count: number;
  signed_at: string | null;
  locked: boolean;
  version: number;
  created_at: string;
  updated_at: string;
  patient?: {
    id: string;
    mrn: string;
    full_name: string;
    sex: string;
    age_years: number;
    phone: string;
  } | null;
}

export interface ConsultationNoteRow {
  id: string;
  visit_id: string;
  author_id: string;
  author_name: string;
  status: 'draft' | 'signed';
  history_text: string;
  exam_text: string;
  assessment_text: string;
  plan_text: string;
  advice_text: string;
  follow_up_date: string | null;
  version: number;
  signed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface VisitDiagnosisRow {
  id: string;
  visit_id: string;
  diagnosis_name: string;
  icd_code: string;
  certainty: 'suspected' | 'probable' | 'confirmed';
  is_primary: boolean;
  notes: string;
  author_name: string;
  created_at: string;
}

export interface ClinicalVisitRow {
  id: string;
  hospital_id: string;
  branch_code: string;
  visit_number: string;
  patient_id: string;
  appointment_id: string | null;
  entry_route: VisitEntryRoute;
  card_type?: 'new' | 'returning' | 'expired' | 'lost';
  is_emergency: boolean;
  status: VisitStatus;
  plain_location?: string;
  pending_fee_stage: string | null;
  pending_order_batch_id: string | null;
  pending_invoice_id: string | null;
  next_status_after_payment: string | null;
  deferred_balance_etb: number;
  card_fee_status: 'pending' | 'paid' | 'not_needed_valid' | 'exempt' | 'deferred';
  department_id: string | null;
  department_name: string;
  assigned_doctor_id: string | null;
  assigned_doctor_name: string;
  booked_doctor_id?: string | null;
  doctor_change_reason?: string;
  urgency: 'red' | 'orange' | 'yellow' | 'green' | 'routine';
  chief_complaint: string;
  clinical_summary: string;
  diagnosis: string;
  payer_type_snapshot: string;
  payer_number_snapshot: string;
  exemption_category: string;
  has_early_results: boolean;
  has_critical_result: boolean;
  refund_status: 'none' | 'requested' | 'approved' | 'refunded';
  outcome: string | null;
  outcome_notes: string;
  cancel_reason: string;
  card_printed_count?: number;
  locked?: boolean;
  signed_at?: string | null;
  recall_count?: number;
  version?: number;
  hospital_name_snapshot: string;
  logo_url_snapshot: string;
  created_by_name: string;
  closed_at: string | null;
  created_at: string;
  updated_at: string;
  patient?: {
    id: string;
    mrn: string;
    full_name: string;
    sex: string;
    age_years: number;
    phone: string;
    payer_type: string;
    card_expires_at?: string | null;
  } | null;
}

export interface VisitEventRow {
  id: string;
  visit_id: string;
  from_status: string | null;
  to_status: string;
  event_type: string;
  department_name: string;
  actor_name: string;
  actor_role: string;
  notes: string;
  created_at: string;
}

export interface VisitDetailPayload {
  visit: ClinicalVisitRow;
  patient: Record<string, unknown> | null;
  events: VisitEventRow[];
  invoices: CashierInvoiceRow[];
  enabledPaymentMethods?: Array<{ id: string; label?: string; enabled: boolean }>;
  vitals: Array<Record<string, unknown>>;
  triageAssessments: Array<Record<string, unknown>>;
  allergies: Array<Record<string, unknown>>;
  historyEntries?: Array<Record<string, unknown>>;
  previousVisits?: Array<Record<string, unknown>>;
  draftNote?: ConsultationNoteRow | null;
  signedNotes?: ConsultationNoteRow[];
  diagnoses?: VisitDiagnosisRow[];
  alertLimits?: AlertLimits;
  clinicalLocked: boolean;
}

/** Exact §3.1 semantic status colours — NEVER overridden by hospital brand colour. */
export const VISIT_STATUS_META: Record<VisitStatus, { label: string; color: string; bg: string; border: string }> = {
  registered: { label: 'Registered', color: '#475569', bg: '#F1F5F9', border: '#CBD5E1' },
  waiting_card_payment: { label: 'Waiting card payment', color: '#C2410C', bg: '#FFF7ED', border: '#FED7AA' },
  waiting_triage: { label: 'Waiting triage', color: '#475569', bg: '#F1F5F9', border: '#CBD5E1' },
  waiting_consultation_payment: { label: 'Waiting consultation payment', color: '#C2410C', bg: '#FFF7ED', border: '#FED7AA' },
  waiting_payment: { label: 'Waiting payment', color: '#C2410C', bg: '#FFF7ED', border: '#FED7AA' },
  triage: { label: 'Waiting triage', color: '#475569', bg: '#F1F5F9', border: '#CBD5E1' },
  waiting_doctor: { label: 'Waiting doctor', color: '#475569', bg: '#F1F5F9', border: '#CBD5E1' },
  in_consultation: { label: 'In consultation', color: '#582BE8', bg: '#EEECFE', border: '#DDD6FE' },
  waiting_test_payment: { label: 'Waiting test payment', color: '#C2410C', bg: '#FFF7ED', border: '#FED7AA' },
  waiting_test: { label: 'Waiting test', color: '#1D4ED8', bg: '#EFF6FF', border: '#BFDBFE' },
  sample_rejected: { label: 'Sample rejected', color: '#DC2626', bg: '#FEF2F2', border: '#FECACA' },
  results_ready: { label: 'Results ready', color: '#1D4ED8', bg: '#EFF6FF', border: '#BFDBFE' },
  waiting_medicine_payment: { label: 'Waiting medicine payment', color: '#C2410C', bg: '#FFF7ED', border: '#FED7AA' },
  waiting_pharmacy: { label: 'Waiting pharmacy', color: '#582BE8', bg: '#EEECFE', border: '#DDD6FE' },
  pharmacy: { label: 'Waiting pharmacy', color: '#582BE8', bg: '#EEECFE', border: '#DDD6FE' },
  admitted: { label: 'Admitted', color: '#1D4ED8', bg: '#EFF6FF', border: '#BFDBFE' },
  referred_out: { label: 'Referred out', color: '#1D4ED8', bg: '#EFF6FF', border: '#BFDBFE' },
  referred_external: { label: 'Referred out', color: '#1D4ED8', bg: '#EFF6FF', border: '#BFDBFE' },
  completed: { label: 'Completed', color: '#15803D', bg: '#F0FDF4', border: '#BBF7D0' },
  left_early: { label: 'Left early', color: '#64748B', bg: '#F1F5F9', border: '#CBD5E1' },
  cancelled: { label: 'Cancelled', color: '#DC2626', bg: '#FEF2F2', border: '#FECACA' },
};

export const FEE_STAGE_LABELS: Record<string, string> = {
  card: 'Card fee',
  card_renewal: 'Card renewal fee',
  consultation: 'Consultation fee',
  lab: 'Lab fee',
  imaging: 'Imaging fee',
  diagnostics: 'Diagnostic test batch',
  pharmacy: 'Medicine fee',
};

/** Social health insurance terminology (replaces legacy NHIF everywhere). */
export const VISIT_PAYER_LABELS: Record<string, string> = {
  self: 'Self pay',
  community: 'Community-based (CBHI)',
  social: 'Social health insurance',
  private: 'Private insurance',
  company: 'Company / Employer',
};

export const EXEMPTION_LABELS: Array<{ id: string; label: string }> = [
  { id: '', label: 'None (standard fee)' },
  { id: 'under_5', label: 'Under-5 child (exempt)' },
  { id: 'maternal_free', label: 'Maternal / ANC (exempt)' },
  { id: 'tb_hiv', label: 'TB / HIV program (exempt)' },
  { id: 'indigent', label: 'Fee waiver / indigent' },
  { id: 'staff', label: 'Hospital staff' },
];
