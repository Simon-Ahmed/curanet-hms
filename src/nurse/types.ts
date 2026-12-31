export type UrgencyLevel = 'red' | 'orange' | 'yellow' | 'green';
export type AppointmentUrgency = UrgencyLevel | 'routine';
export type AllergySeverity = 'mild' | 'moderate' | 'severe' | 'life_threatening';

export interface HospitalAlertLimits {
  hospital_id: string;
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
  updated_by_name?: string | null;
  updated_at?: string;
}

export interface NurseShift {
  id: string;
  hospital_id: string;
  branch_id: string;
  user_id: string;
  user_name: string;
  location_type: 'ward' | 'clinic';
  location_name: string;
  status: 'active' | 'ended';
  started_at: string;
  ended_at: string | null;
}

export interface ClinicalPatient {
  id: string;
  hospital_id: string;
  branch_id: string;
  mrn: string;
  full_name: string;
  age_years: number;
  sex: 'Female' | 'Male';
  phone: string;
  emergency_contact_name: string;
  emergency_contact_phone: string;
  emergency_contact_relation: string;
  department: string;
  status: 'active' | 'admitted' | 'discharged';
  assigned_nurse_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface PatientAllergy {
  id: string;
  hospital_id: string;
  branch_id: string;
  patient_id: string;
  substance: string;
  reaction: string;
  severity: AllergySeverity;
  notes: string;
  status: 'active' | 'entered_in_error';
  recorded_by_name: string;
  recorded_at: string;
}

export interface PatientHistoryEntry {
  id: string;
  patient_id: string;
  entry_type: 'visit' | 'diagnosis' | 'medication' | 'discharge';
  summary: string;
  provider_name: string;
  recorded_at: string;
}

export interface ClinicalAppointment {
  id: string;
  hospital_id: string;
  branch_id: string;
  patient_id: string;
  department: string;
  provider_name: string;
  scheduled_time: string;
  appointment_date: string;
  urgency: AppointmentUrgency;
  status: 'scheduled' | 'checked_in' | 'waiting' | 'called' | 'with_doctor' | 'completed' | 'no_show';
  checked_in_at: string | null;
  called_at: string | null;
  sent_to_doctor_at: string | null;
  updated_by_name: string | null;
  patient?: ClinicalPatient;
}

export interface ClinicalVital {
  id: string;
  patient_id: string;
  source_module: 'outpatient' | 'triage' | 'inpatient' | 'nursing';
  temp_c: number | null;
  bp_systolic: number | null;
  bp_diastolic: number | null;
  pulse_bpm: number | null;
  resp_rate: number | null;
  spo2_pct: number | null;
  weight_kg: number | null;
  height_cm: number | null;
  bmi: number | null;
  pain_score: number | null;
  abnormal_flags: string[];
  is_abnormal: boolean;
  notes: string;
  corrects_id: string | null;
  recorded_by_name: string;
  recorded_at: string;
}

export interface NursingNote {
  id: string;
  patient_id: string;
  source_module: string;
  note_type: 'nursing_note' | 'discharge_prep' | 'wound_note' | 'handover_note';
  content: string;
  corrects_id: string | null;
  signed_by_name: string;
  signed_at: string;
}

export interface TriageAssessment {
  id: string;
  patient_id: string;
  appointment_id: string | null;
  vitals_id: string | null;
  chief_complaint: string;
  urgency: UrgencyLevel;
  notes: string;
  reassessment_of_id: string | null;
  recorded_by_name: string;
  recorded_at: string;
}

export interface WardBed {
  id: string;
  hospital_id: string;
  branch_id: string;
  ward_name: string;
  bed_label: string;
  status: 'free' | 'occupied' | 'cleaning' | 'out_of_service';
  patient_id: string | null;
  updated_by_name: string | null;
  updated_at: string;
  patient?: ClinicalPatient | null;
}

export interface AdmissionOrder {
  id: string;
  patient_id: string;
  ordered_by_doctor: string;
  target_ward: string;
  reason: string;
  status: 'pending' | 'admitted' | 'cancelled';
  created_at: string;
}

export interface BedEvent {
  id: string;
  patient_id: string;
  event_type: 'admit' | 'transfer' | 'discharge_prep';
  from_ward: string | null;
  from_bed: string | null;
  to_ward: string | null;
  to_bed: string | null;
  reason: string;
  checklist: Record<string, boolean>;
  instructions: string;
  recorded_by_name: string;
  recorded_at: string;
}

export interface NursingTask {
  id: string;
  patient_id: string;
  title: string;
  category: string;
  due_at: string;
  status: 'due' | 'done' | 'skipped';
  skip_reason: string | null;
  completed_at: string | null;
  completed_by_name: string | null;
  patient?: ClinicalPatient;
}

export interface MedicationOrder {
  id: string;
  patient_id: string;
  medication_name: string;
  dose: string;
  route: string;
  frequency: string;
  scheduled_slot: string;
  prescribed_by_name: string;
  status: 'active' | 'discontinued';
}

export interface MedicationAdministration {
  id: string;
  patient_id: string;
  order_id: string;
  scheduled_slot: string;
  confirmed_patient_mrn: string;
  confirmed_dose: string;
  confirmed_route: string;
  status: 'given' | 'refused' | 'held';
  reason: string;
  allergy_warning_text: string | null;
  allergy_warning_acknowledged: boolean;
  recorded_by_name: string;
  recorded_at: string;
}

export interface CarePlan {
  id: string;
  patient_id: string;
  problem: string;
  goal: string;
  actions: string;
  review_note: string;
  review_date: string | null;
  status: 'active' | 'reviewed' | 'resolved';
  corrects_id: string | null;
  recorded_by_name: string;
  recorded_at: string;
}

export interface FluidEntry {
  id: string;
  patient_id: string;
  entry_type: 'intake' | 'output';
  category: string;
  amount_ml: number;
  notes: string;
  recorded_by_name: string;
  recorded_at: string;
}

export interface NursingAssessment {
  id: string;
  patient_id: string;
  assessment_type: 'wound' | 'fall_risk';
  score: number | null;
  risk_level: string;
  details: Record<string, string | number | boolean>;
  corrects_id: string | null;
  recorded_by_name: string;
  recorded_at: string;
}

export interface ShiftHandover {
  id: string;
  ward_or_clinic: string;
  summary: string;
  created_by_name: string;
  created_at: string;
  acknowledged_by_name: string | null;
  acknowledged_at: string | null;
}

export interface LabOrderRecord {
  id: string;
  patient_id: string;
  test_name: string;
  specimen_type: string;
  barcode: string;
  priority: 'Routine' | 'Urgent' | 'STAT';
  ordered_by_doctor: string;
  status: 'ordered' | 'collected' | 'received' | 'processing' | 'to_verify' | 'verified' | 'released' | 'rejected' | 'referred_out';
  rejected_reason?: string | null;
  result_text: string | null;
  result_flag: 'normal' | 'abnormal' | 'critical' | null;
  verified_by_name: string | null;
  verified_at: string | null;
  collected_by_name: string | null;
  collected_at: string | null;
  critical_ack_by_name: string | null;
  critical_ack_at: string | null;
  patient?: ClinicalPatient;
}

export interface PharmacyWardOrder {
  id: string;
  patient_id: string;
  medication_name: string;
  quantity: string;
  ward_name: string;
  status: 'ordered' | 'dispensed' | 'received' | 'return_requested';
  return_reason: string | null;
  confirmed_by_name: string | null;
  confirmed_at: string | null;
  patient?: ClinicalPatient;
}

export interface ClinicalActor {
  userId: string;
  userName: string;
  hospitalId: string;
  branchId: string;
}

export const URGENCY_RANK: Record<AppointmentUrgency, number> = {
  red: 1,
  orange: 2,
  yellow: 3,
  green: 4,
  routine: 5,
};

export const URGENCY_META: Record<AppointmentUrgency, { label: string; cls: string; dot: string }> = {
  red: { label: 'Red — Immediate', cls: 'bg-red-100 text-red-800 border-red-300', dot: 'bg-red-600' },
  orange: { label: 'Orange — Very Urgent', cls: 'bg-orange-100 text-orange-800 border-orange-300', dot: 'bg-orange-500' },
  yellow: { label: 'Yellow — Urgent', cls: 'bg-amber-100 text-amber-800 border-amber-300', dot: 'bg-amber-500' },
  green: { label: 'Green — Standard', cls: 'bg-emerald-100 text-emerald-800 border-emerald-300', dot: 'bg-emerald-500' },
  routine: { label: 'Routine', cls: 'bg-slate-100 text-slate-700 border-slate-200', dot: 'bg-slate-400' },
};

export const ENTERPRISE_NURSE_MODULES: Array<{ id: string; name: string; summary: string }> = [
  { id: 'emergency', name: 'Emergency', summary: 'Live board, assign bed, timed resuscitation record.' },
  { id: 'icu_nicu', name: 'ICU / NICU', summary: 'Hourly chart, ventilator & infusion logs, trend graphs.' },
  { id: 'surgery', name: 'Surgery & Theatre', summary: 'Pre-op checklist, WHO safety checklist, recovery notes.' },
  { id: 'maternity', name: 'Maternity', summary: 'Antenatal visit, labour chart, newborn linked to mother.' },
  { id: 'pediatrics_vaccination', name: 'Pediatrics', summary: 'Vaccine log with batch & next date, growth chart.' },
  { id: 'dialysis', name: 'Dialysis', summary: 'Start session, timed readings, end session.' },
  { id: 'oncology', name: 'Oncology', summary: 'Chemo administration with second-nurse double check.' },
  { id: 'infection_control', name: 'Infection Control', summary: 'Flag isolation and report hospital infections.' },
  { id: 'quality_incidents', name: 'Quality & Incidents', summary: 'Report clinical incidents and near-misses.' },
];

export const ENTERPRISE_MODULE_IDS = new Set(ENTERPRISE_NURSE_MODULES.map((m) => m.id));
