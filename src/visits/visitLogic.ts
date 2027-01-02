import type { AlertLimits, ClinicalVisitRow, FlowMenuKey } from './types';

export const DEFAULT_ALERT_LIMITS: AlertLimits = {
  temp_low: 35.5,
  temp_high: 38.0,
  bp_sys_low: 90,
  bp_sys_high: 140,
  bp_dia_low: 60,
  bp_dia_high: 90,
  pulse_low: 55,
  pulse_high: 105,
  rr_low: 12,
  rr_high: 22,
  spo2_low: 94,
  pain_high: 7,
};

/**
 * Pure §17 permission-based flow menu resolver.
 * ZERO role-name checks! Only granted permission IDs & active hospital modules decide menus.
 * Example: a custom role with Triage + Billing ONLY gets ['triage', 'cashier'].
 */
export function resolveFlowMenus(params: {
  allowedPermissionIds: Set<string>;
  enabledModuleIds: Set<string>;
  isAdminAccount?: boolean;
}): FlowMenuKey[] {
  const { allowedPermissionIds, enabledModuleIds, isAdminAccount = false } = params;
  const has = (perm: string) => isAdminAccount || allowedPermissionIds.has(perm);
  const modOn = (mod: string) => enabledModuleIds.has(mod);

  const menus: FlowMenuKey[] = [];
  if (
    (modOn('patient_registration') && (has('patient_registration.view') || has('patient_registration.create'))) ||
    (modOn('appointments') && (has('appointments.view') || has('appointments.check_in') || has('appointments.manage_queue')))
  ) {
    menus.push('reception');
  }
  if (modOn('billing') && (has('billing.take_payment') || has('billing.view'))) {
    menus.push('cashier');
  }
  if (modOn('triage') && (has('triage.create') || has('triage.view') || has('triage.edit'))) {
    menus.push('triage');
  }
  if (
    modOn('outpatient') &&
    (has('outpatient.consult') || has('medical_records.diagnose'))
  ) {
    menus.push('doctor');
  }
  return menus;
}

export function isCardValid(
  cardExpiresAt: string | null | undefined,
  validityDays: number,
  todayIso = new Date().toISOString().slice(0, 10),
): boolean {
  if (validityDays === 0) return true;
  if (!cardExpiresAt) return false;
  return String(cardExpiresAt).slice(0, 10) >= todayIso;
}

export function proposeCardType(
  cardIssuedAt: string | null | undefined,
  cardExpiresAt: string | null | undefined,
  validityDays: number,
  todayIso = new Date().toISOString().slice(0, 10),
): 'new' | 'returning' | 'expired' {
  if (!cardIssuedAt) return 'new';
  return isCardValid(cardExpiresAt, validityDays, todayIso) ? 'returning' : 'expired';
}

export function buildChargeKey(kind: 'card' | 'consultation' | 'batch' | 'rx', id: string): string {
  return `${kind === 'card' || kind === 'consultation' ? 'visit' : kind}:${id}${
    kind === 'card' || kind === 'consultation' ? `:${kind}` : ''
  }`;
}

export function isNonCashMethod(method: string): boolean {
  return !['cash', 'insurance', 'waived'].includes(method.trim().toLowerCase());
}

export function calculateBmi(weightKg: number | null, heightCm: number | null): number | null {
  if (!weightKg || !heightCm || weightKg <= 0 || heightCm <= 0) return null;
  const m = heightCm / 100;
  return Math.round((weightKg / (m * m)) * 10) / 10;
}

export function validateVitalsImpossible(v: {
  tempC?: number | null;
  bpSystolic?: number | null;
  bpDiastolic?: number | null;
  pulseBpm?: number | null;
  respRate?: number | null;
  spo2Pct?: number | null;
  weightKg?: number | null;
  heightCm?: number | null;
  painScore?: number | null;
}): string[] {
  const errs: string[] = [];
  if (v.tempC != null && (v.tempC < 25 || v.tempC > 46)) errs.push('Temperature must be 25–46°C.');
  if (v.bpSystolic != null && (v.bpSystolic < 40 || v.bpSystolic > 300)) errs.push('Systolic BP must be 40–300.');
  if (v.bpDiastolic != null && (v.bpDiastolic < 20 || v.bpDiastolic > 200)) errs.push('Diastolic BP must be 20–200.');
  if (v.bpSystolic != null && v.bpDiastolic != null && v.bpDiastolic >= v.bpSystolic) errs.push('Diastolic BP must be below systolic BP.');
  if (v.pulseBpm != null && (v.pulseBpm < 20 || v.pulseBpm > 280)) errs.push('Pulse must be 20–280 bpm.');
  if (v.respRate != null && (v.respRate < 4 || v.respRate > 80)) errs.push('Breathing rate must be 4–80 /min.');
  if (v.spo2Pct != null && (v.spo2Pct < 30 || v.spo2Pct > 100)) errs.push('SpO2 must be 30–100%.');
  if (v.weightKg != null && (v.weightKg < 0.3 || v.weightKg > 400)) errs.push('Weight must be 0.3–400 kg.');
  if (v.heightCm != null && (v.heightCm < 25 || v.heightCm > 260)) errs.push('Height must be 25–260 cm.');
  if (v.painScore != null && (v.painScore < 0 || v.painScore > 10)) errs.push('Pain score must be 0–10.');
  return errs;
}

export function checkVitalAlerts(
  v: {
    tempC?: number | null;
    bpSystolic?: number | null;
    bpDiastolic?: number | null;
    pulseBpm?: number | null;
    respRate?: number | null;
    spo2Pct?: number | null;
    painScore?: number | null;
  },
  limits: AlertLimits,
): string[] {
  const warnings: string[] = [];
  if (v.tempC != null && (v.tempC < limits.temp_low || v.tempC > limits.temp_high)) warnings.push(`Temp ${v.tempC}°C outside ${limits.temp_low}–${limits.temp_high}°C`);
  if (v.bpSystolic != null && (v.bpSystolic < limits.bp_sys_low || v.bpSystolic > limits.bp_sys_high)) warnings.push(`Systolic BP ${v.bpSystolic} outside ${limits.bp_sys_low}–${limits.bp_sys_high}`);
  if (v.bpDiastolic != null && (v.bpDiastolic < limits.bp_dia_low || v.bpDiastolic > limits.bp_dia_high)) warnings.push(`Diastolic BP ${v.bpDiastolic} outside ${limits.bp_dia_low}–${limits.bp_dia_high}`);
  if (v.pulseBpm != null && (v.pulseBpm < limits.pulse_low || v.pulseBpm > limits.pulse_high)) warnings.push(`Pulse ${v.pulseBpm} outside ${limits.pulse_low}–${limits.pulse_high}`);
  if (v.respRate != null && (v.respRate < limits.rr_low || v.respRate > limits.rr_high)) warnings.push(`Resp rate ${v.respRate} outside ${limits.rr_low}–${limits.rr_high}`);
  if (v.spo2Pct != null && v.spo2Pct < limits.spo2_low) warnings.push(`SpO2 ${v.spo2Pct}% below ${limits.spo2_low}%`);
  if (v.painScore != null && v.painScore >= limits.pain_high) warnings.push(`High pain (${v.painScore}/10)`);
  return warnings;
}

export function getPlainLocationForReception(status: string): string {
  switch (status) {
    case 'registered':
      return 'At reception';
    case 'waiting_card_payment':
    case 'waiting_consultation_payment':
    case 'waiting_test_payment':
    case 'waiting_medicine_payment':
    case 'waiting_payment':
      return 'At cashier';
    case 'waiting_triage':
    case 'triage':
      return 'At triage';
    case 'waiting_doctor':
    case 'in_consultation':
    case 'results_ready':
      return 'With doctor';
    case 'waiting_test':
    case 'sample_rejected':
      return 'At laboratory';
    case 'waiting_pharmacy':
    case 'pharmacy':
      return 'At pharmacy';
    case 'admitted':
      return 'Admitted';
    case 'referred_out':
    case 'referred_external':
      return 'Referred out';
    case 'completed':
      return 'Completed';
    case 'left_early':
      return 'Left early';
    case 'cancelled':
      return 'Cancelled';
    default:
      return 'In progress';
  }
}

export function validatePatientBasicFields(input: {
  name?: string;
  phone?: string;
  dob?: string;
  todayIso?: string;
}): string[] {
  const errs: string[] = [];
  if (input.name && /\d/.test(input.name)) errs.push('Names cannot contain numbers.');
  if (input.phone && /[a-zA-Z]/.test(input.phone)) errs.push('Phone number cannot contain letters.');
  const today = input.todayIso || new Date().toISOString().slice(0, 10);
  if (input.dob && input.dob.slice(0, 10) > today) errs.push('Birth date cannot be in the future.');
  return errs;
}

export function formatWaitingTime(createdAtIso: string, nowMs = Date.now()): string {
  const diffMin = Math.max(0, Math.floor((nowMs - new Date(createdAtIso).getTime()) / 60000));
  if (diffMin < 60) return `${diffMin} min`;
  const hrs = Math.floor(diffMin / 60);
  const rem = diffMin % 60;
  return `${hrs}h ${rem}m`;
}

export function getEarlyAndCriticalSummary(visit: Pick<ClinicalVisitRow, 'has_early_results' | 'has_critical_result'>) {
  return {
    showCriticalBanner: Boolean(visit.has_critical_result),
    showEarlyBadge: Boolean(visit.has_early_results) && !visit.has_critical_result,
  };
}
