import type {
  ClinicalVisitRow,
  PaymentTiming,
  VisitImagingOrderRow,
  VisitLabOrderRow,
  VisitQueueTab,
} from './types';

export function isCardValid(
  cardExpiresAt: string | null | undefined,
  validityDays: number,
  todayIso = new Date().toISOString().slice(0, 10),
): boolean {
  if (validityDays === 0) return true;
  if (!cardExpiresAt) return false;
  return String(cardExpiresAt).slice(0, 10) >= todayIso;
}

export function buildChargeKey(
  kind: 'card' | 'consultation' | 'batch' | 'rx',
  id: string,
): string {
  if (kind === 'card' || kind === 'consultation') return `visit:${id}:${kind}`;
  return `${kind}:${id}`;
}

export function computeCoverage(params: {
  totalEtb: number;
  payerType: string;
  payerVerified: boolean;
  exemptionCategory?: string | null;
  freeCategories: string[];
}): { coveredEtb: number; payableEtb: number; exempt: boolean; mode: 'covered' | 'waived' | 'self' } {
  const total = Math.max(0, Number(params.totalEtb) || 0);
  const ex = String(params.exemptionCategory ?? '').trim();
  if (ex && params.freeCategories.includes(ex)) {
    return { coveredEtb: total, payableEtb: 0, exempt: true, mode: 'waived' };
  }
  const p = String(params.payerType ?? 'self').toLowerCase();
  if (params.payerVerified && ['community', 'social', 'private', 'company'].includes(p)) {
    return { coveredEtb: total, payableEtb: 0, exempt: true, mode: 'covered' };
  }
  return { coveredEtb: 0, payableEtb: total, exempt: false, mode: 'self' };
}

export function requiresPrepayment(params: {
  paymentTiming: PaymentTiming;
  stageRules?: Record<string, string>;
  stage: 'card' | 'card_renewal' | 'consultation' | 'diagnostics' | 'pharmacy';
  isEmergency: boolean;
  allowEmergencyBypass: boolean;
  isExemptOrCovered: boolean;
}): boolean {
  if (params.isExemptOrCovered) return false;
  if (params.isEmergency && params.allowEmergencyBypass) return false;
  const key = params.stage === 'card_renewal' ? 'card' : params.stage === 'diagnostics' ? 'lab' : params.stage;
  const override = String(params.stageRules?.[key] ?? 'default');
  if (override === 'pay_before_service') return true;
  if (override === 'pay_after_service' || override === 'pay_at_exit') return false;
  return params.paymentTiming === 'pay_before_service';
}

export function getEarlyAndCriticalSummary(
  labOrders: VisitLabOrderRow[],
  imagingOrders: VisitImagingOrderRow[],
): {
  hasCritical: boolean;
  hasEarlyVerified: boolean;
  verifiedNotReleasedCount: number;
  releasedToPatientCount: number;
} {
  const criticalLabs = labOrders.filter((l) => l.result_flag === 'critical').length;
  const criticalImgs = imagingOrders.filter((i) => Boolean(i.is_critical)).length;
  const verifiedOnly =
    labOrders.filter((l) => l.status === 'verified').length +
    imagingOrders.filter((i) => i.status === 'verified').length;
  const released =
    labOrders.filter((l) => l.status === 'released').length +
    imagingOrders.filter((i) => i.status === 'released').length;

  return {
    hasCritical: criticalLabs + criticalImgs > 0,
    hasEarlyVerified: verifiedOnly + released > 0,
    verifiedNotReleasedCount: verifiedOnly,
    releasedToPatientCount: released,
  };
}

export function filterVisitsByQueueTab(
  visits: ClinicalVisitRow[],
  tab: VisitQueueTab,
  departmentFilter = 'all',
  query = '',
): ClinicalVisitRow[] {
  const q = query.trim().toLowerCase();
  return visits.filter((v) => {
    if (departmentFilter !== 'all' && v.department_name !== departmentFilter && v.department_id !== departmentFilter) {
      return false;
    }
    if (q) {
      const hay = `${v.visit_number} ${v.patient?.full_name ?? ''} ${v.patient?.mrn ?? ''} ${v.patient?.phone ?? ''} ${v.department_name}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    switch (tab) {
      case 'active':
        return !['completed', 'admitted', 'referred_external', 'left_early', 'cancelled'].includes(v.status);
      case 'cashier':
        return v.status === 'waiting_payment';
      case 'triage':
        return v.status === 'triage' || v.status === 'registered';
      case 'doctor':
        return ['waiting_doctor', 'in_consultation', 'results_ready'].includes(v.status) ||
          (v.status === 'waiting_test' && (v.has_critical_result || v.has_early_results));
      case 'waiting_test':
        return v.status === 'waiting_test' || v.status === 'sample_rejected';
      case 'exceptions':
        return ['sample_rejected', 'left_early', 'cancelled'].includes(v.status);
      case 'completed':
        return ['completed', 'admitted', 'referred_external'].includes(v.status);
    }
  });
}
