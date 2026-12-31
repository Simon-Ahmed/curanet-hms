import assert from 'node:assert/strict';
import {
  APP_STATUS_META,
  buildAmharicInviteSmsPreview,
  calculateAgeFromDob,
  canRegisterWithoutPhone,
  canRoleViewMedicalInfo,
  findPossibleDuplicatePairs,
  isAdultDependant,
  isPhoneOnlyMatch,
  isSafeLinkVerification,
  MODULE6_COLORS,
  validateFaydaFin,
  validateOptionalEmail,
  type PatientRecordM6,
} from './types.ts';

// 1. Exact Section 6 colours
assert.equal(MODULE6_COLORS.primary, '#582BE8');
assert.equal(MODULE6_COLORS.active, '#15803D');
assert.equal(MODULE6_COLORS.requested, '#1D4ED8');
assert.equal(MODULE6_COLORS.invited, '#1D4ED8');
assert.equal(MODULE6_COLORS.unverified, '#C2410C');
assert.equal(MODULE6_COLORS.syncPending, '#C2410C');
assert.equal(MODULE6_COLORS.rejected, '#DC2626');
assert.equal(MODULE6_COLORS.emergency, '#DC2626');
assert.equal(MODULE6_COLORS.notLinked, '#64748B');
assert.equal(APP_STATUS_META.linked.label, 'Active');
assert.equal(APP_STATUS_META.linked.color, '#15803D');
assert.equal(APP_STATUS_META.invited.label, 'Invited');
assert.equal(APP_STATUS_META.invited.color, '#1D4ED8');
assert.equal(APP_STATUS_META.requested.label, 'Requested');
assert.equal(APP_STATUS_META.sync_pending.label, 'Sync pending');
assert.equal(APP_STATUS_META.sync_pending.color, '#C2410C');
assert.equal(APP_STATUS_META.rejected.label, 'Rejected');
assert.equal(APP_STATUS_META.not_linked.label, 'No account');
assert.equal(APP_STATUS_META.not_linked.color, '#64748B');

// 2. Fayda FIN (12 digits optional)
assert.equal(validateFaydaFin('').valid, true);
assert.equal(validateFaydaFin('123456789012').valid, true);
assert.equal(validateFaydaFin('12345').valid, false);
assert.equal(validateFaydaFin('12345678901a').valid, false);

// 3. No phone / smartphone NEVER blocks registration
assert.equal(
  canRegisterWithoutPhone({ firstName: 'Selam', fatherName: 'Bekele', sex: 'Female', birthDateOrAge: '1995-03-10', phone: '' }),
  true,
);
assert.equal(
  canRegisterWithoutPhone({ firstName: '', fatherName: 'Bekele', sex: 'Female', birthDateOrAge: '1995-03-10', phone: '0911223344' }),
  false,
);

// 4. Phone-only linking is blocked!
assert.equal(isPhoneOnlyMatch(['phone']), true);
assert.equal(isPhoneOnlyMatch(['phone', 'fayda_fin']), false);
assert.equal(isSafeLinkVerification('phone_only'), false);
assert.equal(isSafeLinkVerification('phone'), false);
assert.equal(isSafeLinkVerification('fayda_fin'), true);
assert.equal(isSafeLinkVerification('in_person_id'), true);

// 5. Child reaching adulthood triggers guardian review flag
const refDate = new Date('2026-12-30T00:00:00Z');
assert.equal(calculateAgeFromDob('2008-12-30', refDate), 18);
assert.equal(isAdultDependant('2008-12-30', refDate), true);
assert.equal(isAdultDependant('2010-06-15', refDate), false);

// 6. Duplicate detection flags Fayda FIN, name+DOB, and phone-only warning accurately
const basePt: PatientRecordM6 = {
  id: '1', hospital_id: 'h1', branch_id: 'main', mrn: 'MRN-001',
  first_name: 'Hanna', father_name: 'Alemu', grandfather_name: '', full_name: 'Hanna Alemu', full_name_amharic: '',
  sex: 'Female', birth_date: '1994-05-01', birth_date_estimated: false, age_years: 32,
  photo_url: '', phone: '+251911223344', region: '', subcity_zone: '', woreda: '', kebele: '', house_number: '',
  id_type: 'fayda_fin', fayda_fin: '111122223333', passport_number: null,
  emergency_contact_name: '', emergency_contact_relation: '', emergency_contact_phone: '',
  payer_type: 'self', payer_number: '', payer_expiry: null, payer_verified: false,
  preferred_language: 'en', disability_notes: '', needs_interpreter: false,
  department: 'Outpatient', registration_route: 'reception', is_temporary_mrn: false, is_incomplete: false,
  mother_patient_id: null, details_verified: true, app_status: 'not_linked', last_visit_at: null,
  merged_into_patient_id: null, deceased_at: null, card_printed_count: 0, status: 'active', created_at: '2026-12-30T00:00:00Z',
};

const dupPairs = findPossibleDuplicatePairs([
  basePt,
  { ...basePt, id: '2', mrn: 'MRN-002', fayda_fin: '999988887777', full_name: 'Other Person', birth_date: '2001-01-01', phone: '0911223344' },
  { ...basePt, id: '3', mrn: 'MRN-003', phone: '' },
]);
assert.equal(dupPairs.length, 2);
assert.equal(dupPairs[0].phoneOnly, true); // Only shared family phone!
assert.equal(dupPairs[1].reasons.includes('fayda_fin'), true);
assert.equal(dupPairs[1].phoneOnly, false);

// 7. Optional email validation & dynamic Amharic SMS preview (no hardcoded hospital name!)
assert.equal(validateOptionalEmail('').valid, true);
assert.equal(validateOptionalEmail('patient@example.com').valid, true);
assert.equal(validateOptionalEmail('bad-email').valid, false);
const sms = buildAmharicInviteSmsPreview({
  hospitalName: 'St. Paul Demo',
  mrn: 'MRN-2026-0099',
  downloadUrl: 'https://curanet.example/app',
  activationCode: 'CN-AB12CD',
});
assert.equal(sms.includes('St. Paul Demo'), true);
assert.equal(sms.includes('MRN-2026-0099'), true);
assert.equal(sms.includes('https://curanet.example/app'), true);
assert.equal(sms.includes('CN-AB12CD'), true);
assert.equal(sms.includes('እንኳን ወደ'), true);

// 8. Medical information locking (clinical roles only; non-clinical & default admin LOCKED!)
assert.equal(canRoleViewMedicalInfo('doctor'), true);
assert.equal(canRoleViewMedicalInfo('nurse'), true);
assert.equal(canRoleViewMedicalInfo('midwife'), true);
assert.equal(canRoleViewMedicalInfo('receptionist'), false);
assert.equal(canRoleViewMedicalInfo('cashier'), false);
assert.equal(canRoleViewMedicalInfo('insurance_officer'), false);
assert.equal(canRoleViewMedicalInfo('records_officer'), false);
assert.equal(canRoleViewMedicalInfo('hospital_admin'), false);
assert.equal(canRoleViewMedicalInfo('custom_role', { patient_registration: { view: true } }), false);
assert.equal(canRoleViewMedicalInfo('custom_role', { patient_registration: { view: true }, nursing: { view: true } }), true);
assert.equal(canRoleViewMedicalInfo('hospital_admin', { patient_registration: { view: true }, billing: { view: true } }), false);

console.log('ALL_MODULE6_PATIENT_REGISTRATION_TESTS_PASSED');
