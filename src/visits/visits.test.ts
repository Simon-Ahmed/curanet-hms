import assert from 'node:assert/strict';
import {
  buildChargeKey,
  computeCoverage,
  filterVisitsByQueueTab,
  getEarlyAndCriticalSummary,
  isCardValid,
  requiresPrepayment,
} from './visitLogic.ts';
import type { ClinicalVisitRow, VisitImagingOrderRow, VisitLabOrderRow } from './types.ts';

function makeVisit(overrides: Partial<ClinicalVisitRow>): ClinicalVisitRow {
  return {
    id: 'v-1',
    hospital_id: 'h-1',
    branch_code: 'main',
    visit_number: 'VIS-2027-0001',
    patient_id: 'p-1',
    appointment_id: null,
    entry_route: 'walk_in',
    is_emergency: false,
    status: 'registered',
    pending_fee_stage: null,
    pending_order_batch_id: null,
    pending_invoice_id: null,
    next_status_after_payment: null,
    deferred_balance_etb: 0,
    card_fee_status: 'pending',
    department_id: null,
    department_name: 'Neurology',
    assigned_doctor_id: null,
    assigned_doctor_name: '',
    urgency: 'routine',
    chief_complaint: 'Headache',
    clinical_summary: '',
    diagnosis: '',
    payer_type_snapshot: 'self',
    payer_number_snapshot: '',
    exemption_category: '',
    has_early_results: false,
    has_critical_result: false,
    refund_status: 'none',
    outcome: null,
    outcome_notes: '',
    cancel_reason: '',
    hospital_name_snapshot: 'Test Hospital',
    logo_url_snapshot: '',
    created_by_name: 'Reception',
    closed_at: null,
    created_at: '2027-01-02T06:00:00Z',
    updated_at: '2027-01-02T06:00:00Z',
    patient: {
      id: 'p-1',
      mrn: 'MRN-001',
      full_name: 'Abebe Bikila',
      sex: 'Male',
      age_years: 30,
      phone: '0911',
      payer_type: 'self',
    },
    ...overrides,
  };
}

// 1. Card validity expiry & never-expire (0 days)
assert.equal(isCardValid('2027-02-01', 90, '2027-01-02'), true);
assert.equal(isCardValid('2026-12-31', 90, '2027-01-02'), false);
assert.equal(isCardValid(null, 90, '2027-01-02'), false);
assert.equal(isCardValid(null, 0, '2027-01-02'), true);

// 2. Per-charge / per-batch uniqueness keys
assert.equal(buildChargeKey('card', 'v1'), 'visit:v1:card');
assert.equal(buildChargeKey('consultation', 'v1'), 'visit:v1:consultation');
assert.notEqual(buildChargeKey('batch', 'b1'), buildChargeKey('batch', 'b2'));
assert.equal(buildChargeKey('rx', 'r1'), 'rx:r1');

// 3. Social health insurance, CBHI, and exemptions
const social = computeCoverage({ totalEtb: 300, payerType: 'social', payerVerified: true, freeCategories: ['under_5'] });
assert.equal(social.exempt, true);
assert.equal(social.payableEtb, 0);
assert.equal(social.mode, 'covered');

const child = computeCoverage({ totalEtb: 150, payerType: 'self', payerVerified: false, exemptionCategory: 'under_5', freeCategories: ['under_5'] });
assert.equal(child.exempt, true);
assert.equal(child.mode, 'waived');

const unverified = computeCoverage({ totalEtb: 300, payerType: 'social', payerVerified: false, freeCategories: [] });
assert.equal(unverified.exempt, false);
assert.equal(unverified.payableEtb, 300);

// 4. Prepayment gate with emergency & exemption bypass
assert.equal(
  requiresPrepayment({ paymentTiming: 'pay_before_service', stage: 'consultation', isEmergency: false, allowEmergencyBypass: true, isExemptOrCovered: false }),
  true,
);
assert.equal(
  requiresPrepayment({ paymentTiming: 'pay_before_service', stage: 'consultation', isEmergency: true, allowEmergencyBypass: true, isExemptOrCovered: false }),
  false,
);
assert.equal(
  requiresPrepayment({ paymentTiming: 'pay_before_service', stage: 'diagnostics', isEmergency: false, allowEmergencyBypass: true, isExemptOrCovered: true }),
  false,
);
assert.equal(
  requiresPrepayment({ paymentTiming: 'pay_after_service', stage: 'consultation', isEmergency: false, allowEmergencyBypass: true, isExemptOrCovered: false }),
  false,
);

// 5. Verified vs patient-released separation + critical early result alerts
const labs: VisitLabOrderRow[] = [
  { id: 'l1', test_name: 'K+', specimen_type: 'Blood', barcode: 'B1', priority: 'STAT', status: 'verified', result_text: '6.8', result_flag: 'critical', verified_by_name: 'Senior Lab', verified_at: '2027-01-02T07:00:00Z', created_at: '2027-01-02T06:00:00Z' },
  { id: 'l2', test_name: 'CBC', specimen_type: 'Blood', barcode: 'B2', priority: 'Routine', status: 'released', result_text: 'Normal', result_flag: 'normal', verified_by_name: 'Senior Lab', verified_at: '2027-01-02T07:05:00Z', created_at: '2027-01-02T06:00:00Z' },
];
const imgs: VisitImagingOrderRow[] = [];
const summary = getEarlyAndCriticalSummary(labs, imgs);
assert.equal(summary.hasCritical, true);
assert.equal(summary.hasEarlyVerified, true);
assert.equal(summary.verifiedNotReleasedCount, 1);
assert.equal(summary.releasedToPatientCount, 1);

// 6. Early / critical waiting_test visits surface inside the Doctor queue
const vWaitNormal = makeVisit({ id: '1', status: 'waiting_test', has_critical_result: false, has_early_results: false });
const vWaitCrit = makeVisit({ id: '2', status: 'waiting_test', has_critical_result: true, has_early_results: true });
const vConsult = makeVisit({ id: '3', status: 'in_consultation' });
const doctorQueue = filterVisitsByQueueTab([vWaitNormal, vWaitCrit, vConsult], 'doctor');
assert.deepEqual(doctorQueue.map((v) => v.id), ['2', '3']);

// 7. Exceptions queue surfaces sample_rejected, left_early, cancelled
const exc = filterVisitsByQueueTab(
  [
    makeVisit({ id: 'a', status: 'sample_rejected' }),
    makeVisit({ id: 'b', status: 'left_early' }),
    makeVisit({ id: 'c', status: 'cancelled' }),
    makeVisit({ id: 'd', status: 'completed' }),
  ],
  'exceptions',
);
assert.deepEqual(exc.map((v) => v.id), ['a', 'b', 'c']);

console.log('PASS: Outpatient Visit Flow Phase 1 unit tests (7/7 groups)');
