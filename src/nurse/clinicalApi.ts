import { supabase } from '../lib/supabase';
import type {
  AdmissionOrder,
  AllergySeverity,
  BedEvent,
  CarePlan,
  ClinicalActor,
  ClinicalAppointment,
  ClinicalPatient,
  ClinicalVital,
  FluidEntry,
  HospitalAlertLimits,
  LabOrderRecord,
  MedicationAdministration,
  MedicationOrder,
  NurseShift,
  NursingAssessment,
  NursingNote,
  NursingTask,
  PatientAllergy,
  PatientHistoryEntry,
  PharmacyWardOrder,
  ShiftHandover,
  TriageAssessment,
  UrgencyLevel,
  WardBed,
} from './types';

function throwFriendly(error: { message: string } | null, fallback = 'Database request failed.'): void {
  if (!error) return;
  throw new Error(error.message || fallback);
}

export function calculateBmi(weightKg: number | null, heightCm: number | null): number | null {
  if (!weightKg || !heightCm || weightKg <= 0 || heightCm <= 0) return null;
  const h = heightCm / 100;
  return Math.round((weightKg / (h * h)) * 10) / 10;
}

export interface VitalsInput {
  temp_c: number | null;
  bp_systolic: number | null;
  bp_diastolic: number | null;
  pulse_bpm: number | null;
  resp_rate: number | null;
  spo2_pct: number | null;
  weight_kg: number | null;
  height_cm: number | null;
  pain_score: number | null;
  notes?: string;
  corrects_id?: string | null;
}

/** Evaluates vital readings strictly against hospital-configured limits from DB (never fixed in code). */
export function evaluateVitalsAgainstLimits(
  input: VitalsInput,
  limits: HospitalAlertLimits | null,
): string[] {
  if (!limits) return [];
  const flags: string[] = [];
  if (input.temp_c !== null) {
    if (input.temp_c < limits.temp_low) flags.push(`Low Temp (${input.temp_c}°C < ${limits.temp_low})`);
    if (input.temp_c > limits.temp_high) flags.push(`High Temp (${input.temp_c}°C > ${limits.temp_high})`);
  }
  if (input.bp_systolic !== null) {
    if (input.bp_systolic < limits.bp_sys_low) flags.push(`Low BP Sys (${input.bp_systolic} < ${limits.bp_sys_low})`);
    if (input.bp_systolic > limits.bp_sys_high) flags.push(`High BP Sys (${input.bp_systolic} > ${limits.bp_sys_high})`);
  }
  if (input.bp_diastolic !== null) {
    if (input.bp_diastolic < limits.bp_dia_low) flags.push(`Low BP Dia (${input.bp_diastolic} < ${limits.bp_dia_low})`);
    if (input.bp_diastolic > limits.bp_dia_high) flags.push(`High BP Dia (${input.bp_diastolic} > ${limits.bp_dia_high})`);
  }
  if (input.pulse_bpm !== null) {
    if (input.pulse_bpm < limits.pulse_low) flags.push(`Low Pulse (${input.pulse_bpm} < ${limits.pulse_low})`);
    if (input.pulse_bpm > limits.pulse_high) flags.push(`High Pulse (${input.pulse_bpm} > ${limits.pulse_high})`);
  }
  if (input.resp_rate !== null) {
    if (input.resp_rate < limits.rr_low) flags.push(`Low RR (${input.resp_rate} < ${limits.rr_low})`);
    if (input.resp_rate > limits.rr_high) flags.push(`High RR (${input.resp_rate} > ${limits.rr_high})`);
  }
  if (input.spo2_pct !== null && input.spo2_pct < limits.spo2_low) {
    flags.push(`Low SpO₂ (${input.spo2_pct}% < ${limits.spo2_low}%)`);
  }
  if (input.pain_score !== null && input.pain_score >= limits.pain_high) {
    flags.push(`High Pain (${input.pain_score}/10 ≥ ${limits.pain_high})`);
  }
  return flags;
}

/** Simple cross-sensitivity check (e.g., Penicillin allergy ↔ Amoxicillin / Ampicillin). */
export function detectAllergyConflict(medicationName: string, allergies: PatientAllergy[]): PatientAllergy | null {
  const med = medicationName.toLowerCase();
  const active = allergies.filter((a) => a.status === 'active');
  for (const a of active) {
    const sub = a.substance.toLowerCase();
    if (med.includes(sub) || sub.includes(med.split(' ')[0])) return a;
    if (sub.includes('penicillin') && /amox|ampic|piperac|fluclox|augmentin|co-amox/.test(med)) return a;
    if (sub.includes('sulfa') && /sulf|co-trim|bactrim|septra/.test(med)) return a;
    if (sub.includes('nsaid') && /ibuprofen|diclofenac|naproxen|aspirin/.test(med)) return a;
  }
  return null;
}

export async function ensureStarterData(hospitalId: string, _branchId: string): Promise<void> {
  // Sample patients/appointments are no longer auto-seeded. Only ensure default alert limits exist.
  await supabase
    .from('hospital_alert_limits')
    .upsert({ hospital_id: hospitalId, updated_by_name: 'Hospital Default' }, { onConflict: 'hospital_id', ignoreDuplicates: true });
}

export async function fetchAlertLimits(hospitalId: string): Promise<HospitalAlertLimits | null> {
  const { data, error } = await supabase
    .from('hospital_alert_limits')
    .select('*')
    .eq('hospital_id', hospitalId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data as HospitalAlertLimits | null;
}

export async function saveAlertLimits(
  actor: ClinicalActor,
  limits: Omit<HospitalAlertLimits, 'hospital_id' | 'updated_by_name' | 'updated_at'>,
): Promise<HospitalAlertLimits> {
  const { data, error } = await supabase
    .from('hospital_alert_limits')
    .upsert({
      hospital_id: actor.hospitalId,
      ...limits,
      updated_by: actor.userId,
      updated_by_name: actor.userName,
      updated_at: new Date().toISOString(),
    })
    .select('*')
    .single();
  throwFriendly(error);
  return data as HospitalAlertLimits;
}

export async function fetchActiveShift(hospitalId: string, userId: string): Promise<NurseShift | null> {
  const { data, error } = await supabase
    .from('nurse_shifts')
    .select('*')
    .eq('hospital_id', hospitalId)
    .eq('user_id', userId)
    .eq('status', 'active')
    .order('started_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data as NurseShift | null;
}

export async function startShift(
  actor: ClinicalActor,
  locationType: 'ward' | 'clinic',
  locationName: string,
): Promise<NurseShift> {
  // End any previous active shift for this user in this hospital
  await supabase
    .from('nurse_shifts')
    .update({ status: 'ended', ended_at: new Date().toISOString() })
    .eq('hospital_id', actor.hospitalId)
    .eq('user_id', actor.userId)
    .eq('status', 'active');

  const { data, error } = await supabase
    .from('nurse_shifts')
    .insert({
      hospital_id: actor.hospitalId,
      branch_id: actor.branchId,
      user_id: actor.userId,
      user_name: actor.userName,
      location_type: locationType,
      location_name: locationName.trim(),
      status: 'active',
    })
    .select('*')
    .single();
  throwFriendly(error);
  return data as NurseShift;
}

export async function endShift(shiftId: string): Promise<void> {
  const { error } = await supabase
    .from('nurse_shifts')
    .update({ status: 'ended', ended_at: new Date().toISOString() })
    .eq('id', shiftId);
  throwFriendly(error);
}

export async function fetchPatients(hospitalId: string, query = ''): Promise<ClinicalPatient[]> {
  let q = supabase
    .from('clinical_patients')
    .select('*')
    .eq('hospital_id', hospitalId)
    .order('full_name', { ascending: true });
  const trimmed = query.trim();
  if (trimmed) {
    const safe = trimmed.replace(/[,()]/g, '');
    q = q.or(`full_name.ilike.%${safe}%,mrn.ilike.%${safe}%,phone.ilike.%${safe}%`);
  }
  const { data, error } = await q;
  throwFriendly(error);
  return (data ?? []) as ClinicalPatient[];
}

export async function fetchPatientById(hospitalId: string, patientId: string): Promise<ClinicalPatient | null> {
  const { data, error } = await supabase
    .from('clinical_patients')
    .select('*')
    .eq('hospital_id', hospitalId)
    .eq('id', patientId)
    .maybeSingle();
  throwFriendly(error);
  return data as ClinicalPatient | null;
}

export async function fetchPatientAllergies(hospitalId: string, patientId?: string): Promise<PatientAllergy[]> {
  let q = supabase
    .from('patient_allergies')
    .select('*')
    .eq('hospital_id', hospitalId)
    .order('recorded_at', { ascending: false });
  if (patientId) q = q.eq('patient_id', patientId);
  const { data, error } = await q;
  throwFriendly(error);
  return (data ?? []) as PatientAllergy[];
}

export async function addAllergy(
  actor: ClinicalActor,
  patientId: string,
  input: { substance: string; reaction: string; severity: AllergySeverity; notes?: string },
): Promise<PatientAllergy> {
  const { data, error } = await supabase
    .from('patient_allergies')
    .insert({
      hospital_id: actor.hospitalId,
      branch_id: actor.branchId,
      patient_id: patientId,
      substance: input.substance.trim(),
      reaction: input.reaction.trim(),
      severity: input.severity,
      notes: input.notes?.trim() ?? '',
      recorded_by: actor.userId,
      recorded_by_name: actor.userName,
    })
    .select('*')
    .single();
  throwFriendly(error);
  return data as PatientAllergy;
}

export async function updatePatientContacts(
  actor: ClinicalActor,
  patient: ClinicalPatient,
  input: {
    phone: string;
    emergency_contact_name: string;
    emergency_contact_phone: string;
    emergency_contact_relation: string;
  },
): Promise<ClinicalPatient> {
  // Record immutable before/after audit first
  const { error: auditErr } = await supabase.from('clinical_contact_updates').insert({
    hospital_id: actor.hospitalId,
    branch_id: actor.branchId,
    patient_id: patient.id,
    previous_values: {
      phone: patient.phone,
      emergency_contact_name: patient.emergency_contact_name,
      emergency_contact_phone: patient.emergency_contact_phone,
      emergency_contact_relation: patient.emergency_contact_relation,
    },
    new_values: input,
    recorded_by: actor.userId,
    recorded_by_name: actor.userName,
  });
  throwFriendly(auditErr);

  const { data, error } = await supabase
    .from('clinical_patients')
    .update({
      phone: input.phone.trim(),
      emergency_contact_name: input.emergency_contact_name.trim(),
      emergency_contact_phone: input.emergency_contact_phone.trim(),
      emergency_contact_relation: input.emergency_contact_relation.trim(),
      updated_by: actor.userId,
      updated_by_name: actor.userName,
      updated_at: new Date().toISOString(),
    })
    .eq('id', patient.id)
    .select('*')
    .single();
  throwFriendly(error);
  return data as ClinicalPatient;
}

export async function fetchPatientHistory(hospitalId: string, patientId: string): Promise<PatientHistoryEntry[]> {
  const { data, error } = await supabase
    .from('patient_history_entries')
    .select('*')
    .eq('hospital_id', hospitalId)
    .eq('patient_id', patientId)
    .order('recorded_at', { ascending: false });
  throwFriendly(error);
  return (data ?? []) as PatientHistoryEntry[];
}

export async function fetchTodayQueue(hospitalId: string): Promise<ClinicalAppointment[]> {
  const { data, error } = await supabase
    .from('clinical_appointments')
    .select('*, patient:clinical_patients(*)')
    .eq('hospital_id', hospitalId)
    .order('scheduled_time', { ascending: true });
  throwFriendly(error);
  return (data ?? []) as ClinicalAppointment[];
}

export async function updateAppointmentStatus(
  actor: ClinicalActor,
  appointmentId: string,
  status: ClinicalAppointment['status'],
  extra?: { urgency?: ClinicalAppointment['urgency'] },
): Promise<void> {
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = {
    status,
    updated_by: actor.userId,
    updated_by_name: actor.userName,
    updated_at: now,
  };
  if (status === 'checked_in' || status === 'waiting') patch.checked_in_at = now;
  if (status === 'called') patch.called_at = now;
  if (status === 'with_doctor') patch.sent_to_doctor_at = now;
  if (extra?.urgency) patch.urgency = extra.urgency;

  const { error } = await supabase
    .from('clinical_appointments')
    .update(patch)
    .eq('id', appointmentId);
  throwFriendly(error);
}

export async function sendPatientToDoctor(actor: ClinicalActor, patientId: string): Promise<void> {
  const { data: existing } = await supabase
    .from('clinical_appointments')
    .select('id')
    .eq('hospital_id', actor.hospitalId)
    .eq('patient_id', patientId)
    .in('status', ['scheduled', 'checked_in', 'waiting', 'called'])
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (existing?.id) {
    await updateAppointmentStatus(actor, existing.id, 'with_doctor');
  } else {
    const { error } = await supabase.from('clinical_appointments').insert({
      hospital_id: actor.hospitalId,
      branch_id: actor.branchId,
      patient_id: patientId,
      department: 'Outpatient',
      provider_name: 'On-duty Physician',
      scheduled_time: new Date().toTimeString().slice(0, 5),
      urgency: 'routine',
      status: 'with_doctor',
      sent_to_doctor_at: new Date().toISOString(),
      updated_by: actor.userId,
      updated_by_name: actor.userName,
    });
    throwFriendly(error);
  }
}

export async function fetchVitals(hospitalId: string, patientId?: string): Promise<ClinicalVital[]> {
  let q = supabase
    .from('clinical_vitals')
    .select('*')
    .eq('hospital_id', hospitalId)
    .order('recorded_at', { ascending: false });
  if (patientId) q = q.eq('patient_id', patientId);
  const { data, error } = await q;
  throwFriendly(error);
  return (data ?? []) as ClinicalVital[];
}

export async function recordVitals(
  actor: ClinicalActor,
  patientId: string,
  sourceModule: ClinicalVital['source_module'],
  input: VitalsInput,
  limits: HospitalAlertLimits | null,
): Promise<ClinicalVital> {
  const bmi = calculateBmi(input.weight_kg, input.height_cm);
  const abnormalFlags = evaluateVitalsAgainstLimits(input, limits);
  const { data, error } = await supabase
    .from('clinical_vitals')
    .insert({
      hospital_id: actor.hospitalId,
      branch_id: actor.branchId,
      patient_id: patientId,
      source_module: sourceModule,
      temp_c: input.temp_c,
      bp_systolic: input.bp_systolic,
      bp_diastolic: input.bp_diastolic,
      pulse_bpm: input.pulse_bpm,
      resp_rate: input.resp_rate,
      spo2_pct: input.spo2_pct,
      weight_kg: input.weight_kg,
      height_cm: input.height_cm,
      bmi,
      pain_score: input.pain_score,
      abnormal_flags: abnormalFlags,
      is_abnormal: abnormalFlags.length > 0,
      notes: input.notes?.trim() ?? '',
      corrects_id: input.corrects_id ?? null,
      recorded_by: actor.userId,
      recorded_by_name: actor.userName,
    })
    .select('*')
    .single();
  throwFriendly(error);
  return data as ClinicalVital;
}

export async function fetchNursingNotes(hospitalId: string, patientId: string): Promise<NursingNote[]> {
  const { data, error } = await supabase
    .from('nursing_notes')
    .select('*')
    .eq('hospital_id', hospitalId)
    .eq('patient_id', patientId)
    .order('signed_at', { ascending: false });
  throwFriendly(error);
  return (data ?? []) as NursingNote[];
}

export async function createNursingNote(
  actor: ClinicalActor,
  patientId: string,
  sourceModule: string,
  noteType: NursingNote['note_type'],
  content: string,
  correctsId?: string | null,
): Promise<NursingNote> {
  const { data, error } = await supabase
    .from('nursing_notes')
    .insert({
      hospital_id: actor.hospitalId,
      branch_id: actor.branchId,
      patient_id: patientId,
      source_module: sourceModule,
      note_type: noteType,
      content: content.trim(),
      corrects_id: correctsId ?? null,
      signed_by: actor.userId,
      signed_by_name: actor.userName,
    })
    .select('*')
    .single();
  throwFriendly(error);
  return data as NursingNote;
}

// ─── PROFESSIONAL API ────────────────────────────────────────────────────────
export async function fetchTriageHistory(hospitalId: string, patientId?: string): Promise<TriageAssessment[]> {
  let q = supabase
    .from('triage_assessments')
    .select('*')
    .eq('hospital_id', hospitalId)
    .order('recorded_at', { ascending: false });
  if (patientId) q = q.eq('patient_id', patientId);
  const { data, error } = await q;
  throwFriendly(error);
  return (data ?? []) as TriageAssessment[];
}

export async function saveTriage(
  actor: ClinicalActor,
  patientId: string,
  input: {
    chief_complaint: string;
    urgency: UrgencyLevel;
    notes?: string;
    vitals_id?: string | null;
    appointment_id?: string | null;
    reassessment_of_id?: string | null;
  },
): Promise<TriageAssessment> {
  const { data, error } = await supabase
    .from('triage_assessments')
    .insert({
      hospital_id: actor.hospitalId,
      branch_id: actor.branchId,
      patient_id: patientId,
      appointment_id: input.appointment_id ?? null,
      vitals_id: input.vitals_id ?? null,
      chief_complaint: input.chief_complaint.trim(),
      urgency: input.urgency,
      notes: input.notes?.trim() ?? '',
      reassessment_of_id: input.reassessment_of_id ?? null,
      recorded_by: actor.userId,
      recorded_by_name: actor.userName,
    })
    .select('*')
    .single();
  throwFriendly(error);

  // Also update today's queue urgency so queue automatically re-orders!
  const { data: apt } = await supabase
    .from('clinical_appointments')
    .select('id')
    .eq('hospital_id', actor.hospitalId)
    .eq('patient_id', patientId)
    .in('status', ['scheduled', 'checked_in', 'waiting', 'called'])
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (apt?.id) {
    await updateAppointmentStatus(actor, apt.id, 'waiting', { urgency: input.urgency });
  }
  return data as TriageAssessment;
}

export async function fetchWardBeds(hospitalId: string): Promise<WardBed[]> {
  const { data, error } = await supabase
    .from('ward_beds')
    .select('*, patient:clinical_patients(*)')
    .eq('hospital_id', hospitalId)
    .order('ward_name', { ascending: true })
    .order('bed_label', { ascending: true });
  throwFriendly(error);
  return (data ?? []) as WardBed[];
}

export async function setBedStatus(actor: ClinicalActor, bedId: string, status: WardBed['status']): Promise<void> {
  const { error } = await supabase
    .from('ward_beds')
    .update({
      status,
      patient_id: status === 'occupied' ? undefined : null,
      updated_by: actor.userId,
      updated_by_name: actor.userName,
      updated_at: new Date().toISOString(),
    })
    .eq('id', bedId);
  throwFriendly(error);
}

export async function fetchAdmissionOrders(hospitalId: string, patientId?: string): Promise<AdmissionOrder[]> {
  let q = supabase
    .from('admission_orders')
    .select('*')
    .eq('hospital_id', hospitalId)
    .order('created_at', { ascending: false });
  if (patientId) q = q.eq('patient_id', patientId);
  const { data, error } = await q;
  throwFriendly(error);
  return (data ?? []) as AdmissionOrder[];
}

export async function fetchBedEvents(hospitalId: string, patientId: string): Promise<BedEvent[]> {
  const { data, error } = await supabase
    .from('bed_events')
    .select('*')
    .eq('hospital_id', hospitalId)
    .eq('patient_id', patientId)
    .order('recorded_at', { ascending: false });
  throwFriendly(error);
  return (data ?? []) as BedEvent[];
}

export async function admitPatientToBed(
  actor: ClinicalActor,
  params: { patientId: string; orderId: string; bed: WardBed; reason: string },
): Promise<void> {
  const { error: evErr } = await supabase.from('bed_events').insert({
    hospital_id: actor.hospitalId,
    branch_id: actor.branchId,
    patient_id: params.patientId,
    event_type: 'admit',
    admission_order_id: params.orderId,
    to_ward: params.bed.ward_name,
    to_bed: params.bed.bed_label,
    reason: params.reason.trim(),
    recorded_by: actor.userId,
    recorded_by_name: actor.userName,
  });
  throwFriendly(evErr);

  await supabase.from('ward_beds').update({
    status: 'occupied',
    patient_id: params.patientId,
    updated_by: actor.userId,
    updated_by_name: actor.userName,
    updated_at: new Date().toISOString(),
  }).eq('id', params.bed.id);

  await supabase.from('admission_orders').update({ status: 'admitted' }).eq('id', params.orderId);
  await supabase.from('clinical_patients').update({
    status: 'admitted',
    department: params.bed.ward_name,
    updated_by: actor.userId,
    updated_by_name: actor.userName,
    updated_at: new Date().toISOString(),
  }).eq('id', params.patientId);
}

export async function transferPatientBed(
  actor: ClinicalActor,
  params: { patientId: string; fromBed: WardBed; toBed: WardBed; reason: string },
): Promise<void> {
  const { error: evErr } = await supabase.from('bed_events').insert({
    hospital_id: actor.hospitalId,
    branch_id: actor.branchId,
    patient_id: params.patientId,
    event_type: 'transfer',
    from_ward: params.fromBed.ward_name,
    from_bed: params.fromBed.bed_label,
    to_ward: params.toBed.ward_name,
    to_bed: params.toBed.bed_label,
    reason: params.reason.trim(),
    recorded_by: actor.userId,
    recorded_by_name: actor.userName,
  });
  throwFriendly(evErr);

  await supabase.from('ward_beds').update({
    status: 'cleaning',
    patient_id: null,
    updated_by: actor.userId,
    updated_by_name: actor.userName,
    updated_at: new Date().toISOString(),
  }).eq('id', params.fromBed.id);

  await supabase.from('ward_beds').update({
    status: 'occupied',
    patient_id: params.patientId,
    updated_by: actor.userId,
    updated_by_name: actor.userName,
    updated_at: new Date().toISOString(),
  }).eq('id', params.toBed.id);

  await supabase.from('clinical_patients').update({
    department: params.toBed.ward_name,
    updated_by: actor.userId,
    updated_by_name: actor.userName,
    updated_at: new Date().toISOString(),
  }).eq('id', params.patientId);
}

export async function prepareDischarge(
  actor: ClinicalActor,
  params: { patientId: string; checklist: Record<string, boolean>; instructions: string },
): Promise<void> {
  const { error } = await supabase.from('bed_events').insert({
    hospital_id: actor.hospitalId,
    branch_id: actor.branchId,
    patient_id: params.patientId,
    event_type: 'discharge_prep',
    checklist: params.checklist,
    instructions: params.instructions.trim(),
    reason: 'Prepared for doctor discharge approval',
    recorded_by: actor.userId,
    recorded_by_name: actor.userName,
  });
  throwFriendly(error);
}

export async function fetchNursingTasks(hospitalId: string, patientId?: string): Promise<NursingTask[]> {
  let q = supabase
    .from('nursing_tasks')
    .select('*, patient:clinical_patients(*)')
    .eq('hospital_id', hospitalId)
    .order('due_at', { ascending: true });
  if (patientId) q = q.eq('patient_id', patientId);
  const { data, error } = await q;
  throwFriendly(error);
  return (data ?? []) as NursingTask[];
}

export async function createNursingTask(
  actor: ClinicalActor,
  patientId: string,
  input: { title: string; category: string; due_at: string },
): Promise<NursingTask> {
  const { data, error } = await supabase
    .from('nursing_tasks')
    .insert({
      hospital_id: actor.hospitalId,
      branch_id: actor.branchId,
      patient_id: patientId,
      assigned_user_id: actor.userId,
      title: input.title.trim(),
      category: input.category,
      due_at: input.due_at,
      status: 'due',
    })
    .select('*')
    .single();
  throwFriendly(error);
  return data as NursingTask;
}

export async function completeOrSkipTask(
  actor: ClinicalActor,
  taskId: string,
  status: 'done' | 'skipped',
  skipReason?: string,
): Promise<void> {
  const { error } = await supabase
    .from('nursing_tasks')
    .update({
      status,
      skip_reason: status === 'skipped' ? skipReason?.trim() ?? '' : null,
      completed_at: new Date().toISOString(),
      completed_by: actor.userId,
      completed_by_name: actor.userName,
    })
    .eq('id', taskId);
  throwFriendly(error);
}

export async function fetchMedicationOrders(hospitalId: string, patientId: string): Promise<MedicationOrder[]> {
  const { data, error } = await supabase
    .from('medication_orders')
    .select('*')
    .eq('hospital_id', hospitalId)
    .eq('patient_id', patientId)
    .order('scheduled_slot', { ascending: true });
  throwFriendly(error);
  return (data ?? []) as MedicationOrder[];
}

export async function fetchMedicationAdministrations(
  hospitalId: string,
  patientId: string,
): Promise<MedicationAdministration[]> {
  const { data, error } = await supabase
    .from('medication_administrations')
    .select('*')
    .eq('hospital_id', hospitalId)
    .eq('patient_id', patientId)
    .order('recorded_at', { ascending: false });
  throwFriendly(error);
  return (data ?? []) as MedicationAdministration[];
}

export async function recordMedicationAdmin(
  actor: ClinicalActor,
  input: {
    patientId: string;
    orderId: string;
    scheduledSlot: string;
    confirmedMrn: string;
    confirmedDose: string;
    confirmedRoute: string;
    status: 'given' | 'refused' | 'held';
    reason: string;
    allergyWarningText?: string | null;
    allergyWarningAcknowledged?: boolean;
  },
): Promise<MedicationAdministration> {
  const { data, error } = await supabase
    .from('medication_administrations')
    .insert({
      hospital_id: actor.hospitalId,
      branch_id: actor.branchId,
      patient_id: input.patientId,
      order_id: input.orderId,
      scheduled_slot: input.scheduledSlot,
      confirmed_patient_mrn: input.confirmedMrn.trim(),
      confirmed_dose: input.confirmedDose.trim(),
      confirmed_route: input.confirmedRoute.trim(),
      status: input.status,
      reason: input.reason.trim(),
      allergy_warning_text: input.allergyWarningText ?? null,
      allergy_warning_acknowledged: Boolean(input.allergyWarningAcknowledged),
      recorded_by: actor.userId,
      recorded_by_name: actor.userName,
    })
    .select('*')
    .single();
  if (error) {
    if (error.message.includes('med_admin_no_double_given_idx') || error.message.toLowerCase().includes('duplicate')) {
      throw new Error('This medication dose has already been recorded as Given. Double recording is blocked.');
    }
    throw new Error(error.message);
  }
  return data as MedicationAdministration;
}

export async function fetchCarePlans(hospitalId: string, patientId: string): Promise<CarePlan[]> {
  const { data, error } = await supabase
    .from('care_plans')
    .select('*')
    .eq('hospital_id', hospitalId)
    .eq('patient_id', patientId)
    .order('recorded_at', { ascending: false });
  throwFriendly(error);
  return (data ?? []) as CarePlan[];
}

export async function saveCarePlan(
  actor: ClinicalActor,
  patientId: string,
  input: { problem: string; goal: string; actions: string; review_note?: string; review_date?: string | null; status?: CarePlan['status']; corrects_id?: string | null },
): Promise<CarePlan> {
  const { data, error } = await supabase
    .from('care_plans')
    .insert({
      hospital_id: actor.hospitalId,
      branch_id: actor.branchId,
      patient_id: patientId,
      problem: input.problem.trim(),
      goal: input.goal.trim(),
      actions: input.actions.trim(),
      review_note: input.review_note?.trim() ?? '',
      review_date: input.review_date || null,
      status: input.status ?? 'active',
      corrects_id: input.corrects_id ?? null,
      recorded_by: actor.userId,
      recorded_by_name: actor.userName,
    })
    .select('*')
    .single();
  throwFriendly(error);
  return data as CarePlan;
}

export async function fetchFluidEntries(hospitalId: string, patientId: string): Promise<FluidEntry[]> {
  const { data, error } = await supabase
    .from('fluid_balance_entries')
    .select('*')
    .eq('hospital_id', hospitalId)
    .eq('patient_id', patientId)
    .order('recorded_at', { ascending: false });
  throwFriendly(error);
  return (data ?? []) as FluidEntry[];
}

export async function addFluidEntry(
  actor: ClinicalActor,
  patientId: string,
  input: { entry_type: 'intake' | 'output'; category: string; amount_ml: number; notes?: string },
): Promise<FluidEntry> {
  const { data, error } = await supabase
    .from('fluid_balance_entries')
    .insert({
      hospital_id: actor.hospitalId,
      branch_id: actor.branchId,
      patient_id: patientId,
      entry_type: input.entry_type,
      category: input.category.trim(),
      amount_ml: input.amount_ml,
      notes: input.notes?.trim() ?? '',
      recorded_by: actor.userId,
      recorded_by_name: actor.userName,
    })
    .select('*')
    .single();
  throwFriendly(error);
  return data as FluidEntry;
}

export async function fetchNursingAssessments(hospitalId: string, patientId: string): Promise<NursingAssessment[]> {
  const { data, error } = await supabase
    .from('nursing_assessments')
    .select('*')
    .eq('hospital_id', hospitalId)
    .eq('patient_id', patientId)
    .order('recorded_at', { ascending: false });
  throwFriendly(error);
  return (data ?? []) as NursingAssessment[];
}

export async function saveNursingAssessment(
  actor: ClinicalActor,
  patientId: string,
  input: { assessment_type: 'wound' | 'fall_risk'; score: number | null; risk_level: string; details: Record<string, string | number | boolean> },
): Promise<NursingAssessment> {
  const { data, error } = await supabase
    .from('nursing_assessments')
    .insert({
      hospital_id: actor.hospitalId,
      branch_id: actor.branchId,
      patient_id: patientId,
      assessment_type: input.assessment_type,
      score: input.score,
      risk_level: input.risk_level,
      details: input.details,
      recorded_by: actor.userId,
      recorded_by_name: actor.userName,
    })
    .select('*')
    .single();
  throwFriendly(error);
  return data as NursingAssessment;
}

export async function fetchShiftHandovers(hospitalId: string): Promise<ShiftHandover[]> {
  const { data, error } = await supabase
    .from('shift_handovers')
    .select('*')
    .eq('hospital_id', hospitalId)
    .order('created_at', { ascending: false });
  throwFriendly(error);
  return (data ?? []) as ShiftHandover[];
}

export async function createShiftHandover(
  actor: ClinicalActor,
  input: { shiftId?: string | null; wardOrClinic: string; summary: string },
): Promise<ShiftHandover> {
  const { data, error } = await supabase
    .from('shift_handovers')
    .insert({
      hospital_id: actor.hospitalId,
      branch_id: actor.branchId,
      shift_id: input.shiftId ?? null,
      ward_or_clinic: input.wardOrClinic.trim(),
      summary: input.summary.trim(),
      created_by: actor.userId,
      created_by_name: actor.userName,
    })
    .select('*')
    .single();
  throwFriendly(error);
  return data as ShiftHandover;
}

export async function acknowledgeHandover(actor: ClinicalActor, handoverId: string): Promise<void> {
  const { error } = await supabase
    .from('shift_handovers')
    .update({
      acknowledged_by: actor.userId,
      acknowledged_by_name: actor.userName,
      acknowledged_at: new Date().toISOString(),
    })
    .eq('id', handoverId);
  throwFriendly(error);
}

export async function fetchLabOrders(hospitalId: string, patientId?: string): Promise<LabOrderRecord[]> {
  let q = supabase
    .from('lab_orders')
    .select('*, patient:clinical_patients(*)')
    .eq('hospital_id', hospitalId)
    .order('created_at', { ascending: false });
  if (patientId) q = q.eq('patient_id', patientId);
  const { data, error } = await q;
  throwFriendly(error);
  return (data ?? []) as LabOrderRecord[];
}

export async function collectLabSample(actor: ClinicalActor, orderId: string): Promise<void> {
  const { error } = await supabase
    .from('lab_orders')
    .update({
      status: 'collected',
      collected_by: actor.userId,
      collected_by_name: actor.userName,
      collected_at: new Date().toISOString(),
    })
    .eq('id', orderId);
  throwFriendly(error);
}

export async function acknowledgeCriticalLab(actor: ClinicalActor, orderId: string): Promise<void> {
  const { error } = await supabase
    .from('lab_orders')
    .update({
      critical_ack_by: actor.userId,
      critical_ack_by_name: actor.userName,
      critical_ack_at: new Date().toISOString(),
    })
    .eq('id', orderId);
  throwFriendly(error);
}

export async function fetchPharmacyWardOrders(hospitalId: string, patientId?: string): Promise<PharmacyWardOrder[]> {
  let q = supabase
    .from('pharmacy_ward_orders')
    .select('*, patient:clinical_patients(*)')
    .eq('hospital_id', hospitalId)
    .order('created_at', { ascending: false });
  if (patientId) q = q.eq('patient_id', patientId);
  const { data, error } = await q;
  throwFriendly(error);
  return (data ?? []) as PharmacyWardOrder[];
}

export async function confirmWardMedReceived(actor: ClinicalActor, orderId: string): Promise<void> {
  const { error } = await supabase
    .from('pharmacy_ward_orders')
    .update({
      status: 'received',
      confirmed_by: actor.userId,
      confirmed_by_name: actor.userName,
      confirmed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq('id', orderId);
  throwFriendly(error);
}

export async function requestWardMedReturn(actor: ClinicalActor, orderId: string, reason: string): Promise<void> {
  const { error } = await supabase
    .from('pharmacy_ward_orders')
    .update({
      status: 'return_requested',
      return_reason: reason.trim(),
      confirmed_by: actor.userId,
      confirmed_by_name: actor.userName,
      confirmed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq('id', orderId);
  throwFriendly(error);
}
