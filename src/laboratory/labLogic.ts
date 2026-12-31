import type {
  LabCapabilities,
  LabFlag,
  LabOrderM10,
  LabResultRecord,
  SampleCondition,
} from './types';

export function computeLabFlag(params: {
  valueNumeric: number | null;
  refLow: number | null;
  refHigh: number | null;
  critLow: number | null;
  critHigh: number | null;
  manualFlag?: LabFlag | null;
}): LabFlag {
  const { valueNumeric, refLow, refHigh, critLow, critHigh, manualFlag } = params;
  if (valueNumeric !== null && Number.isFinite(valueNumeric)) {
    if (critLow !== null && valueNumeric <= critLow) return 'critical';
    if (critHigh !== null && valueNumeric >= critHigh) return 'critical';
    if (refLow !== null && valueNumeric < refLow) return 'abnormal';
    if (refHigh !== null && valueNumeric > refHigh) return 'abnormal';
    return 'normal';
  }
  return manualFlag ?? 'normal';
}

export function formatEffectiveRefRange(params: {
  refLow: number | null;
  refHigh: number | null;
  refText: string;
  unit: string;
}): string {
  if (params.refText.trim()) return params.refText.trim();
  if (params.refLow !== null && params.refHigh !== null) {
    return `${params.refLow} – ${params.refHigh}${params.unit ? ` ${params.unit}` : ''}`;
  }
  if (params.refLow !== null) return `>= ${params.refLow}${params.unit ? ` ${params.unit}` : ''}`;
  if (params.refHigh !== null) return `<= ${params.refHigh}${params.unit ? ` ${params.unit}` : ''}`;
  return 'Not specified';
}

export function validateCollectionForm(params: {
  identifiersVerified: string[];
  sampleType: string;
}): { valid: boolean; error?: string } {
  const uniqueIds = Array.from(new Set(params.identifiersVerified.map((s) => s.trim()).filter(Boolean)));
  if (uniqueIds.length < 2) {
    return { valid: false, error: 'Confirm at least two patient identifiers (e.g., Full name and MRN) before collecting.' };
  }
  if (!params.sampleType.trim()) {
    return { valid: false, error: 'Specify the sample type collected.' };
  }
  return { valid: true };
}

export function validateRejectionForm(params: {
  condition: SampleCondition | string;
  reason: string;
}): { valid: boolean; isIncident: boolean; error?: string } {
  const reason = params.reason.trim();
  if (reason.length < 3) {
    return { valid: false, isIncident: false, error: 'Enter a clear rejection reason.' };
  }
  const isIncident = params.condition === 'wrong_patient' || /wrong[_\s-]*patient/i.test(reason);
  return { valid: true, isIncident };
}

export function validateCriticalCallForm(params: {
  personInformed: string;
  informedAt: string;
  repeatBackConfirmed: boolean;
}): { valid: boolean; error?: string } {
  if (params.personInformed.trim().length < 2) {
    return { valid: false, error: 'Enter the name of the clinician or person informed.' };
  }
  if (!params.informedAt.trim()) {
    return { valid: false, error: 'Enter the date and time the call was made.' };
  }
  if (!params.repeatBackConfirmed) {
    return { valid: false, error: 'Confirm that the informed person repeated the critical value back.' };
  }
  return { valid: true };
}

export function canVerifyResult(params: {
  enteredBy: string | null;
  verifierUserId: string;
  hasVerifyPermission: boolean;
  smallHospitalPolicyEnabled: boolean;
  hasSmallHospitalOverridePermission: boolean;
  singlePersonReason: string;
}): { allowed: boolean; isException: boolean; error?: string } {
  if (!params.hasVerifyPermission) {
    return { allowed: false, isException: false, error: 'You do not have permission to verify laboratory results.' };
  }
  const samePerson = Boolean(params.enteredBy && params.enteredBy === params.verifierUserId);
  if (!samePerson) return { allowed: true, isException: false };

  if (!params.smallHospitalPolicyEnabled || !params.hasSmallHospitalOverridePermission) {
    return {
      allowed: false,
      isException: false,
      error: 'Entry and verification must be performed by two different people unless the hospital enables the small-hospital exception policy.',
    };
  }
  if (params.singlePersonReason.trim().length < 5) {
    return {
      allowed: false,
      isException: true,
      error: 'Record a reason (at least 5 characters) explaining why one person both entered and verified this result.',
    };
  }
  return { allowed: true, isException: true };
}

export function validateAmendmentForm(params: {
  currentStatus: string;
  valueText: string;
  reason: string;
}): { valid: boolean; error?: string } {
  if (!['verified', 'released'].includes(params.currentStatus)) {
    return { valid: false, error: 'Only verified or released results can be amended.' };
  }
  if (!params.valueText.trim()) {
    return { valid: false, error: 'Enter the corrected result value.' };
  }
  if (params.reason.trim().length < 5) {
    return { valid: false, error: 'Enter an amendment reason (at least 5 characters).' };
  }
  return { valid: true };
}

export function isDuplicateMachineMessage(
  existingMachineMessageIds: Set<string>,
  incomingId: string | null | undefined,
): boolean {
  const cleaned = (incomingId ?? '').trim();
  if (!cleaned) return false;
  return existingMachineMessageIds.has(cleaned);
}

export function filterResultsForHospitalRole(
  results: LabResultRecord[],
  caps: Pick<LabCapabilities, 'canEnter' | 'canVerify' | 'canManageQc' | 'cashierOnly'>,
): LabResultRecord[] {
  if (caps.cashierOnly) return [];
  if (caps.canEnter || caps.canVerify || caps.canManageQc) return results;
  // Ordinary clinical view (doctors, nurses): verified & released ONLY!
  return results.filter((r) => r.status === 'verified' || r.status === 'released');
}

export function filterReleasedResultsForPatient(
  results: Array<Pick<LabResultRecord, 'id' | 'hospital_id' | 'test_name_snapshot' | 'status' | 'is_sensitive' | 'counselling_confirmed' | 'value_text' | 'flag'>>,
  targetHospitalId: string,
  counsellingRequired: boolean,
) {
  return results
    .filter((r) => r.hospital_id === targetHospitalId && r.status === 'released')
    .map((r) => {
      const masked = r.is_sensitive && counsellingRequired && !r.counselling_confirmed;
      return {
        id: r.id,
        testName: r.test_name_snapshot,
        valueText: masked ? 'Speak with your clinician before viewing this result.' : r.value_text,
        flag: masked ? null : r.flag,
        counsellingRequired: masked,
      };
    });
}

/** Discreet patient app notice — NEVER includes test name, value, diagnosis, or flag! */
export function buildDiscreetPatientNotice(isAmendment = false): { title: string; message: string } {
  return isAmendment
    ? { title: 'Lab update available', message: 'A corrected update is available in your CuraNet patient app.' }
    : { title: 'Lab update available', message: 'A new update is available in your CuraNet patient app.' };
}

export function resolveOrderRoute(laboratoryModuleEnabled: boolean): 'internal' | 'outside_referral' {
  return laboratoryModuleEnabled ? 'internal' : 'outside_referral';
}

export function filterOrdersByHospital<T extends { hospital_id: string }>(rows: T[], hospitalId: string): T[] {
  return rows.filter((r) => r.hospital_id === hospitalId);
}

export function formatWaitDuration(createdAtIso: string, nowMs = Date.now()): string {
  const start = new Date(createdAtIso).getTime();
  if (Number.isNaN(start)) return '—';
  const mins = Math.max(0, Math.floor((nowMs - start) / 60000));
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ${mins % 60}m`;
  return `${Math.floor(hrs / 24)}d ${hrs % 24}h`;
}

export function isOrderOverdue(order: Pick<LabOrderM10, 'status' | 'due_at'>, nowMs = Date.now()): boolean {
  if (['verified', 'released', 'rejected', 'referred_out'].includes(order.status)) return false;
  if (!order.due_at) return false;
  return nowMs > new Date(order.due_at).getTime();
}

export function resolveLabCapabilities(params: {
  roleId: string;
  grantedPermissionIds?: Set<string> | null;
  legacyCaps?: Record<string, boolean> | null;
}): LabCapabilities {
  const slug = params.roleId.trim().toLowerCase();
  const perms = params.grantedPermissionIds;

  if (perms && perms.size > 0) {
    const has = (id: string) => perms.has(id);
    const canView = has('laboratory.view');
    const canViewCharges = has('laboratory.view_charges') || has('billing.view');
    return {
      canView,
      canOrder: has('laboratory.order_test'),
      canCollect: has('laboratory.collect_sample'),
      canReceive: has('laboratory.receive_sample'),
      canEnter: has('laboratory.enter_result'),
      canVerify: has('laboratory.verify_result'),
      canRelease: has('laboratory.release_result'),
      canAckCritical: has('laboratory.acknowledge_critical'),
      canManageCatalogue: has('laboratory.manage_catalogue'),
      canManageQc: has('laboratory.manage_qc'),
      canViewCharges,
      canSmallHospitalOverride: has('laboratory.small_hospital_override'),
      cashierOnly: !canView && canViewCharges,
    };
  }

  // Fallback mapping aligned strictly with PDF Section 1 People table when granular DB rows aren't present yet
  const isAdmin = slug === 'hospital_admin';
  const isDoc = slug === 'doctor' || slug.includes('physician') || slug === 'surgeon';
  const isNurse = slug === 'nurse' || slug.includes('nurse') || slug === 'midwife';
  const isTech = slug === 'lab_technologist' || slug === 'lab_technician';
  const isVerifier = slug === 'senior_lab_verifier';
  const isManager = slug === 'lab_manager';
  const isCashier = slug === 'cashier' || slug === 'finance_officer' || slug === 'accountant';

  return {
    canView: isAdmin || isDoc || isNurse || isTech || isVerifier || isManager,
    canOrder: isDoc || isManager,
    canCollect: isNurse || isTech || isManager,
    canReceive: isTech || isVerifier || isManager,
    canEnter: isTech || isManager,
    canVerify: isVerifier || isManager,
    canRelease: isDoc || isVerifier || isManager,
    canAckCritical: isDoc || isNurse || isVerifier || isManager,
    canManageCatalogue: isAdmin || isManager,
    canManageQc: isAdmin || isTech || isManager,
    canViewCharges: isAdmin || isCashier || isManager,
    canSmallHospitalOverride: isManager,
    cashierOnly: isCashier && !isAdmin && !isDoc && !isNurse && !isTech && !isVerifier && !isManager,
  };
}
