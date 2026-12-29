import assert from 'node:assert/strict';
import {
  IMPACT_SPECS,
  SETTINGS_COLORS,
  buildImpactSummaryLine,
  canChargeAppointment,
  canDeactivateBranch,
  canMarkBedOutOfService,
  evaluateLabOrderCritical,
  evaluatePriceOnDate,
  evaluateVitalFlags,
  formatGeneratedId,
  isBookingOutsideHours,
  isHolidayBlocked,
  isReadableBrandColor,
  renderTemplatePreview,
  reroutePendingApprovals,
  type SettingsChangeKey,
} from './impactEngine.ts';

// Verify all 18 change impact rules exist with non-empty metadata
const expectedKeys: SettingsChangeKey[] = [
  'hospital_name', 'logo', 'brand_color', 'add_branch', 'deactivate_branch',
  'rename_department', 'change_department_head', 'remove_department_head',
  'add_beds', 'bed_out_of_service', 'working_hours', 'add_holiday',
  'change_price', 'payment_methods', 'id_formats', 'vital_limits',
  'lab_critical', 'template',
];
assert.equal(expectedKeys.length, 18);
for (const k of expectedKeys) {
  assert.ok(IMPACT_SPECS[k].whatUpdates.length > 0, `${k} must define whatUpdates`);
  assert.ok(IMPACT_SPECS[k].whatStaysSame.length > 0, `${k} must define whatStaysSame`);
  assert.ok(IMPACT_SPECS[k].whoIsTold.length > 0, `${k} must define whoIsTold`);
}

// Verify exact Section 3 screen palette
assert.equal(SETTINGS_COLORS.pageBg, '#F8F9FD');
assert.equal(SETTINGS_COLORS.menuSelectedBg, '#EEECFE');
assert.equal(SETTINGS_COLORS.menuSelectedText, '#4419C6');
assert.equal(SETTINGS_COLORS.impactText, '#1D4ED8');
assert.equal(SETTINGS_COLORS.impactBg, '#EFF6FF');
assert.equal(SETTINGS_COLORS.dangerText, '#DC2626');
assert.equal(SETTINGS_COLORS.dangerBg, '#FEF2F2');
assert.equal(SETTINGS_COLORS.unsavedText, '#C2410C');
assert.equal(SETTINGS_COLORS.unsavedBg, '#FFF7ED');

// Rule 1 & Impact summary wording
assert.equal(
  buildImpactSummaryLine({ staff: 12, appointments: 34 }),
  'Affects 12 staff and 34 appointments',
);

// Rule 2: Logo notifies Admin; printed cards unchanged
assert.equal(IMPACT_SPECS.logo.whoIsTold, 'Admin');
assert.equal(IMPACT_SPECS.logo.whatStaysSame, 'Printed cards');

// Rule 3: Brand colour contrast refusal (WCAG >= 4.5:1 against white text!)
assert.equal(isReadableBrandColor('#582BE8').valid, true, 'Default CuraNet purple must pass contrast');
assert.equal(isReadableBrandColor('#FFFF00').valid, false, 'Bright yellow must be refused');
assert.equal(isReadableBrandColor('#93C5FD').valid, false, 'Light sky blue must be refused');
assert.equal(isReadableBrandColor('not-a-color').valid, false, 'Invalid hex must be refused');
assert.equal(IMPACT_SPECS.brand_color.whatStaysSame, 'Status and danger colours');
assert.equal(IMPACT_SPECS.brand_color.whoIsTold, 'Nobody');

// Rule 4 & 5: Add & Deactivate branch guard
assert.equal(canDeactivateBranch({ isMain: true, staffCount: 0, upcomingBookings: 0 }).allowed, false);
assert.equal(canDeactivateBranch({ isMain: false, staffCount: 3, upcomingBookings: 2 }).allowed, false);
assert.equal(
  canDeactivateBranch({ isMain: false, staffCount: 3, upcomingBookings: 2, transferToBranchCode: 'main' }).allowed,
  true,
);

// Rule 6: Rename department leaves signed docs untouched
assert.equal(IMPACT_SPECS.rename_department.whatStaysSame, 'Signed documents');

// Rule 7 & 8: Change / Remove department head moves pending approvals only
const approvals = [
  { id: 'a1', department_id: 'd1', status: 'pending', reviewer_staff_id: 'old', reviewer_name: 'Dr Old', reviewer_status: 'assigned' },
  { id: 'a2', department_id: 'd1', status: 'approved', reviewer_staff_id: 'old', reviewer_name: 'Dr Old', reviewer_status: 'assigned' },
];
const moved = reroutePendingApprovals(approvals, 'd1', { id: 'new', name: 'Dr New' });
assert.equal(moved[0].reviewer_name, 'Dr New', 'Pending approval moves to new head');
assert.equal(moved[1].reviewer_name, 'Dr Old', 'Past decision stays untouched');

const removed = reroutePendingApprovals(approvals, 'd1', null);
assert.equal(removed[0].reviewer_name, 'No reviewer', 'Pending approval shows No reviewer when head removed');
assert.equal(removed[0].reviewer_status, 'no_reviewer');
assert.equal(removed[1].reviewer_name, 'Dr Old', 'Completed request stays untouched');

// Rule 9 & 10: Bed out of service blocked when occupied
assert.equal(canMarkBedOutOfService('occupied', true).allowed, false);
assert.equal(canMarkBedOutOfService('free', true).allowed, true);
assert.equal(canMarkBedOutOfService('out_of_service', false).allowed, true);

// Rule 11: Working hours flag existing bookings outside new window
const hours = {
  monday: { open: '08:00', close: '17:00', closed: false },
  sunday: { open: '08:00', close: '12:00', closed: true },
};
assert.equal(isBookingOutsideHours('2026-12-28', '09:00', hours), false, 'Monday 09:00 inside hours');
assert.equal(isBookingOutsideHours('2026-12-28', '18:30', hours), true, 'Monday 18:30 flagged outside hours');
assert.equal(isBookingOutsideHours('2026-12-27', '10:00', hours), true, 'Sunday flagged closed');

// Rule 12: Holiday blocks routine bookings, keeps emergency open!
const holidays = [{ holiday_date: '2026-01-07', name: 'Genna', blocks_routine: true }];
assert.equal(isHolidayBlocked('2026-01-07', 'routine', holidays).blocked, true);
assert.equal(isHolidayBlocked('2026-01-07', 'red', holidays).blocked, false, 'Emergency care never blocked on holiday');
assert.equal(isHolidayBlocked('2026-01-08', 'routine', holidays).blocked, false);

// Rule 13: Exact Section 4 example — 300 ETB Dec 31, 400 ETB Jan 1, paid never charged again!
const prices = [
  { service_code: 'OPD_CONSULT', amount_etb: 300, effective_from: '2025-01-01', created_at: '2025-01-01T00:00:00Z' },
  { service_code: 'OPD_CONSULT', amount_etb: 400, effective_from: '2026-01-01', created_at: '2025-12-20T00:00:00Z' },
];
assert.equal(evaluatePriceOnDate(prices, 'OPD_CONSULT', '2025-12-31'), 300, 'Dec 31 invoice stays 300 ETB');
assert.equal(evaluatePriceOnDate(prices, 'OPD_CONSULT', '2026-01-01'), 400, 'Jan 1 charge is 400 ETB');
assert.equal(canChargeAppointment([{ appointment_id: 'appt-1', status: 'paid' }], 'appt-1').allowed, false, 'Paid appointment never charged again');
assert.equal(canChargeAppointment([{ appointment_id: 'appt-1', status: 'paid' }], 'appt-2').allowed, true);

// Rule 14: Turn off payment method metadata check
assert.equal(IMPACT_SPECS.payment_methods.whatStaysSame, 'Past receipts');
assert.equal(IMPACT_SPECS.payment_methods.whoIsTold, 'Cashiers');

// Rule 15: MRN / Staff ID format generates new numbers only
assert.equal(formatGeneratedId('MRN-{YYYY}-{SEQ:5}', { seq: 42, year: 2026 }), 'MRN-2026-00042');
assert.equal(formatGeneratedId('{PREFIX}-{ROLE}-{SEQ:4}', { seq: 7, prefix: 'CNH', role: 'NUR' }), 'CNH-NUR-0007');

// Rule 16: Vital limits evaluate NEW readings dynamically
assert.deepEqual(
  evaluateVitalFlags(
    { temp_c: 39.1, bp_systolic: 120, pulse_bpm: 112, spo2_pct: 91 },
    { temp_low: 35.5, temp_high: 38.0, bp_sys_low: 90, bp_sys_high: 140, pulse_low: 55, pulse_high: 105, spo2_low: 94 },
  ),
  ['temp', 'pulse', 'spo2'],
);

// Rule 17: Critical lab values recheck PENDING orders only; VERIFIED results stay untouched!
assert.deepEqual(
  evaluateLabOrderCritical({ status: 'verified', numericValue: 7.2, lowCritical: 2.5, highCritical: 6.0 }),
  { changed: false, flag: null },
);
assert.deepEqual(
  evaluateLabOrderCritical({ status: 'collected', numericValue: 6.4, lowCritical: 2.5, highCritical: 6.0 }),
  { changed: true, flag: 'critical_recheck' },
);
assert.deepEqual(
  evaluateLabOrderCritical({ status: 'collected', numericValue: 4.1, lowCritical: 2.5, highCritical: 6.0 }),
  { changed: true, flag: 'normal_recheck' },
);

// Rule 18: Templates render live preview for new prints
assert.equal(
  renderTemplatePreview('Receipt from {{hospital_name}}: {{amount_etb}} ETB', { hospital_name: 'Selam Hospital', amount_etb: '400' }),
  'Receipt from Selam Hospital: 400 ETB',
);

console.log('ALL_18_MODULE3_IMPACT_TESTS_PASSED');
