import assert from 'node:assert/strict';
import {
  buildDiscreetPatientNotice,
  canVerifyResult,
  computeLabFlag,
  filterOrdersByHospital,
  filterReleasedResultsForPatient,
  filterResultsForHospitalRole,
  formatEffectiveRefRange,
  isDuplicateMachineMessage,
  isOrderOverdue,
  resolveLabCapabilities,
  resolveOrderRoute,
  validateAmendmentForm,
  validateCollectionForm,
  validateCriticalCallForm,
  validateRejectionForm,
} from './labLogic.ts';

// 1. Flag calculation against snapshot reference & critical rules
assert.equal(computeLabFlag({ valueNumeric: 14, refLow: 12, refHigh: 16, critLow: 7, critHigh: 20 }), 'normal');
assert.equal(computeLabFlag({ valueNumeric: 10.5, refLow: 12, refHigh: 16, critLow: 7, critHigh: 20 }), 'abnormal');
assert.equal(computeLabFlag({ valueNumeric: 6.2, refLow: 12, refHigh: 16, critLow: 7, critHigh: 20 }), 'critical');
assert.equal(computeLabFlag({ valueNumeric: 21, refLow: 12, refHigh: 16, critLow: 7, critHigh: 20 }), 'critical');

// 2. Collection requires >= 2 patient identifiers
assert.equal(validateCollectionForm({ identifiersVerified: ['mrn'], sampleType: 'Blood' }).valid, false);
assert.equal(validateCollectionForm({ identifiersVerified: ['full_name', 'mrn'], sampleType: 'Blood' }).valid, true);

// 3. Rejection & wrong-patient incident flagging
const normalRej = validateRejectionForm({ condition: 'hemolyzed', reason: 'Hemolyzed sample' });
assert.equal(normalRej.valid, true);
assert.equal(normalRej.isIncident, false);

const wrongPat = validateRejectionForm({ condition: 'wrong_patient', reason: 'Wrong-patient sample' });
assert.equal(wrongPat.valid, true);
assert.equal(wrongPat.isIncident, true);

// 4. Critical acknowledgement requires repeat-back confirmation
assert.equal(
  validateCriticalCallForm({ personInformed: 'Dr. Dawit', informedAt: '2026-12-31T22:00', repeatBackConfirmed: false }).valid,
  false,
);
assert.equal(
  validateCriticalCallForm({ personInformed: 'Dr. Dawit', informedAt: '2026-12-31T22:00', repeatBackConfirmed: true }).valid,
  true,
);

// 5. One-person small-hospital policy enforcement
assert.equal(
  canVerifyResult({
    enteredBy: 'u1',
    verifierUserId: 'u1',
    hasVerifyPermission: true,
    smallHospitalPolicyEnabled: false,
    hasSmallHospitalOverridePermission: false,
    singlePersonReason: 'Only tech on night duty',
  }).allowed,
  false,
);
assert.equal(
  canVerifyResult({
    enteredBy: 'u1',
    verifierUserId: 'u1',
    hasVerifyPermission: true,
    smallHospitalPolicyEnabled: true,
    hasSmallHospitalOverridePermission: true,
    singlePersonReason: '',
  }).allowed,
  false,
);
const okOverride = canVerifyResult({
  enteredBy: 'u1',
  verifierUserId: 'u1',
  hasVerifyPermission: true,
  smallHospitalPolicyEnabled: true,
  hasSmallHospitalOverridePermission: true,
  singlePersonReason: 'Solo verifier during night shift',
});
assert.equal(okOverride.allowed, true);
assert.equal(okOverride.isException, true);

// 6. Amendment guards (preserves immutable range snapshot; only verified/released amendable)
assert.equal(validateAmendmentForm({ currentStatus: 'draft', valueText: '5.0', reason: 'Typo fix' }).valid, false);
assert.equal(validateAmendmentForm({ currentStatus: 'released', valueText: '5.0', reason: 'no' }).valid, false);
assert.equal(validateAmendmentForm({ currentStatus: 'released', valueText: '5.0', reason: 'Corrected dilution error' }).valid, true);

// 7. Duplicate machine message detection
const seenMsgs = new Set(['ANALYZER-101', 'ANALYZER-102']);
assert.equal(isDuplicateMachineMessage(seenMsgs, 'ANALYZER-101'), true);
assert.equal(isDuplicateMachineMessage(seenMsgs, 'ANALYZER-103'), false);
assert.equal(isDuplicateMachineMessage(seenMsgs, ''), false);

// 8. Hospital separation + role visibility (Cashier sees ZERO results; Clinical sees verified/released only)
const sampleResults = [
  { id: '1', hospital_id: 'hA', test_name_snapshot: 'HIV', status: 'draft' as const, is_sensitive: true, counselling_confirmed: false, value_text: 'Reactive', flag: 'critical' as const },
  { id: '2', hospital_id: 'hA', test_name_snapshot: 'CBC', status: 'verified' as const, is_sensitive: false, counselling_confirmed: false, value_text: '13.5', flag: 'normal' as const },
  { id: '3', hospital_id: 'hA', test_name_snapshot: 'HIV', status: 'released' as const, is_sensitive: true, counselling_confirmed: false, value_text: 'Reactive', flag: 'critical' as const },
  { id: '4', hospital_id: 'hB', test_name_snapshot: 'FBS', status: 'released' as const, is_sensitive: false, counselling_confirmed: true, value_text: '92', flag: 'normal' as const },
];
assert.equal(filterOrdersByHospital(sampleResults, 'hA').length, 3);
assert.equal(filterOrdersByHospital(sampleResults, 'hB').length, 1);

const docResults = filterResultsForHospitalRole(sampleResults as never, { canEnter: false, canVerify: false, canManageQc: false, cashierOnly: false });
assert.equal(docResults.length, 3); // draft hidden from doctor!
assert.equal(
  filterResultsForHospitalRole(sampleResults as never, { canEnter: false, canVerify: false, canManageQc: false, cashierOnly: true }).length,
  0,
);

// 9. Patient app sees ONLY released results & counselling masks sensitive values + discreet notice
const patView = filterReleasedResultsForPatient(sampleResults, 'hA', true);
assert.equal(patView.length, 1);
assert.equal(patView[0].counsellingRequired, true);
assert.equal(patView[0].flag, null);
assert.ok(!patView[0].valueText.includes('Reactive'));

const notice = buildDiscreetPatientNotice(false);
assert.ok(!/hiv|reactive|glucose|cbc/i.test(notice.message));

// 10. Module OFF -> outside referral, role capability matrix, ref range formatting, SLA overdue
assert.equal(resolveOrderRoute(false), 'outside_referral');
assert.equal(resolveOrderRoute(true), 'internal');
const cashierCaps = resolveLabCapabilities({ roleId: 'cashier' });
assert.equal(cashierCaps.cashierOnly, true);
assert.equal(cashierCaps.canView, false);
assert.equal(cashierCaps.canViewCharges, true);
const docCaps = resolveLabCapabilities({ roleId: 'doctor' });
assert.equal(docCaps.canOrder, true);
assert.equal(docCaps.canEnter, false);
assert.equal(docCaps.canRelease, true);
const nurseCaps = resolveLabCapabilities({ roleId: 'nurse' });
assert.equal(nurseCaps.canCollect, true);
assert.equal(nurseCaps.canVerify, false);
const verifierCaps = resolveLabCapabilities({ roleId: 'senior_lab_verifier' });
assert.equal(verifierCaps.canVerify, true);
assert.equal(verifierCaps.canOrder, false);

assert.equal(formatEffectiveRefRange({ refLow: 12, refHigh: 16, refText: '', unit: 'g/dL' }), '12 – 16 g/dL');
assert.equal(isOrderOverdue({ status: 'processing', due_at: '2026-12-31T00:00:00Z' }, Date.parse('2026-12-31T01:00:00Z')), true);
assert.equal(isOrderOverdue({ status: 'verified', due_at: '2026-12-31T00:00:00Z' }, Date.parse('2026-12-31T01:00:00Z')), false);

console.log('Module 10 Laboratory unit tests passed (all assertions green).');
