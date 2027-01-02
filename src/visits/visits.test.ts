import assert from 'node:assert/strict';
import {
  buildChargeKey,
  calculateBmi,
  checkVitalAlerts,
  DEFAULT_ALERT_LIMITS,
  formatWaitingTime,
  getPlainLocationForReception,
  isCardValid,
  isNonCashMethod,
  proposeCardType,
  resolveFlowMenus,
  validatePatientBasicFields,
  validateVitalsImpossible,
} from './visitLogic.ts';

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

test('Custom Triage + Billing role sees ONLY triage and cashier menus (§17)', () => {
  const menus = resolveFlowMenus({
    allowedPermissionIds: new Set(['triage.view', 'triage.create', 'billing.view', 'billing.take_payment']),
    enabledModuleIds: new Set(['patient_registration', 'appointments', 'billing', 'triage', 'outpatient']),
    isAdminAccount: false,
  });
  assert.deepEqual(menus, ['cashier', 'triage']);
});

test('Switched-off module hides its flow queue even with permission (§2.1)', () => {
  const menus = resolveFlowMenus({
    allowedPermissionIds: new Set(['triage.create', 'billing.take_payment', 'outpatient.consult']),
    enabledModuleIds: new Set(['billing']), // triage & outpatient off
  });
  assert.deepEqual(menus, ['cashier']);
});

test('Card validity: 0 = never expires; expired/valid/new proposed cleanly', () => {
  assert.equal(isCardValid('2020-01-01', 0, '2027-01-02'), true);
  assert.equal(isCardValid('2027-01-05', 90, '2027-01-02'), true);
  assert.equal(isCardValid('2026-12-30', 90, '2027-01-02'), false);
  assert.equal(proposeCardType(null, null, 90, '2027-01-02'), 'new');
  assert.equal(proposeCardType('2026-11-01', '2027-02-01', 90, '2027-01-02'), 'returning');
  assert.equal(proposeCardType('2026-01-01', '2026-04-01', 90, '2027-01-02'), 'expired');
});

test('Charge keys keep card, consultation, diagnostic batch, and rx distinct', () => {
  assert.equal(buildChargeKey('card', 'v1'), 'visit:v1:card');
  assert.equal(buildChargeKey('consultation', 'v1'), 'visit:v1:consultation');
  assert.equal(buildChargeKey('batch', 'b1'), 'batch:b1');
  assert.equal(buildChargeKey('rx', 'r1'), 'rx:r1');
});

test('Non-cash payment check requires reference for Telebirr/CBE Birr/bank/card', () => {
  assert.equal(isNonCashMethod('cash'), false);
  assert.equal(isNonCashMethod('insurance'), false);
  assert.equal(isNonCashMethod('telebirr'), true);
  assert.equal(isNonCashMethod('cbe_birr'), true);
  assert.equal(isNonCashMethod('bank_transfer'), true);
});

test('BMI calculation & impossible vitals rejected', () => {
  assert.equal(calculateBmi(70, 175), 22.9);
  assert.equal(calculateBmi(70, 0), null);
  const bad = validateVitalsImpossible({ tempC: 60, bpSystolic: 100, bpDiastolic: 120, spo2Pct: 120, painScore: 15 });
  assert.ok(bad.length >= 4);
  const ok = validateVitalsImpossible({ tempC: 37.2, bpSystolic: 120, bpDiastolic: 80, pulseBpm: 76, respRate: 16, spo2Pct: 98, weightKg: 70, heightCm: 175, painScore: 2 });
  assert.deepEqual(ok, []);
});

test('Out-of-range vitals trigger warnings from hospital_alert_limits', () => {
  const warnings = checkVitalAlerts({ tempC: 39.2, spo2Pct: 89, painScore: 8 }, DEFAULT_ALERT_LIMITS);
  assert.equal(warnings.length, 3);
});

test('Reception plain location hides all clinical details (§4)', () => {
  assert.equal(getPlainLocationForReception('waiting_card_payment'), 'At cashier');
  assert.equal(getPlainLocationForReception('waiting_consultation_payment'), 'At cashier');
  assert.equal(getPlainLocationForReception('waiting_triage'), 'At triage');
  assert.equal(getPlainLocationForReception('in_consultation'), 'With doctor');
  assert.equal(getPlainLocationForReception('completed'), 'Completed');
});

test('Patient basic validation rejects future DOB, letters in phone, digits in name', () => {
  const errs = validatePatientBasicFields({
    name: 'Abebe 123',
    phone: '0911abc',
    dob: '2030-01-01',
    todayIso: '2027-01-02',
  });
  assert.equal(errs.length, 3);
});

test('Waiting time formatting', () => {
  const base = Date.parse('2027-01-02T10:00:00Z');
  assert.equal(formatWaitingTime('2027-01-02T09:42:00Z', base), '18 min');
  assert.equal(formatWaitingTime('2027-01-02T08:15:00Z', base), '1h 45m');
});

console.log(`\nALL ${passed} PHASE 1A UNIT TESTS PASSED.`);
