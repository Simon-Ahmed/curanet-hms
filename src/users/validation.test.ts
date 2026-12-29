import assert from 'node:assert/strict';
import {
  getJobTitlesForRole,
  normalizePhone,
  validateStaffStep,
  type StaffStepInput,
} from './validation.ts';

function baseInput(overrides: Partial<StaffStepInput> = {}): StaffStepInput {
  return {
    firstName: 'Sara',
    fatherName: 'Bekele',
    grandfatherName: 'Tadesse',
    amharicName: 'ሳራ በቀለ',
    sex: 'Female',
    dob: '1995-04-12',
    nationality: 'Ethiopian',
    nationalId: '123456789012',
    phone: '0911223344',
    email: 'sara@hospital.et',
    homeAddress: 'Bole, Addis Ababa',
    emName: 'Dawit Bekele',
    emRel: 'Brother',
    emPhone: '0711223344',
    jobTitle: 'Registered Nurse',
    roleId: 'nurse',
    departmentId: 'Nursing',
    branchId: 'main',
    empType: 'contract',
    startDate: '2026-01-01',
    contractEnd: '2027-01-01',
    roleChanged: false,
    roleChangeReason: '',
    showProfessional: true,
    profession: 'Registered Nurse',
    licenceNo: 'EHPC-2024-99',
    licenceIssue: '2023-05-01',
    licenceExpiry: '2028-05-01',
    qualification: "Bachelor's",
    qualificationOther: '',
    gradYear: '2019',
    yearsExp: '5',
    accessMode: 'email_invite',
    ...overrides,
  };
}

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`  PASS: ${name}`);
}

console.log('Running Users validation tests...');

test('Valid baseline passes steps 0, 1, 2, 4', () => {
  assert.deepEqual(validateStaffStep(0, baseInput()), {});
  assert.deepEqual(validateStaffStep(1, baseInput()), {});
  assert.deepEqual(validateStaffStep(2, baseInput()), {});
  assert.deepEqual(validateStaffStep(4, baseInput()), {});
});

test('Phone normalization: 09/07/+2519/+2517 -> canonical +251', () => {
  assert.equal(normalizePhone('0911 22-33-44', true).value, '+251911223344');
  assert.equal(normalizePhone('0712345678', true).value, '+251712345678');
  assert.equal(normalizePhone('+251911223344', true).value, '+251911223344');
  assert.equal(normalizePhone('+251712345678', true).value, '+251712345678');
  assert.ok(normalizePhone('0911abc344', true).error);
  assert.ok(normalizePhone('0811223344', true).error);
  assert.equal(normalizePhone('+254712345678', false).value, '+254712345678');
  assert.ok(normalizePhone('712345678', false).error);
});

test('Fayda FIN (12 digits) vs Foreign Passport', () => {
  assert.ok(validateStaffStep(0, baseInput({ nationalId: '12345' })).nationalId);
  assert.ok(validateStaffStep(0, baseInput({ nationalId: '12345678901A' })).nationalId);
  assert.equal(validateStaffStep(0, baseInput({ nationalId: '123456789012' })).nationalId, undefined);
  assert.equal(validateStaffStep(0, baseInput({ nationality: 'Kenyan', nationalId: 'EP9876543', phone: '+254712345678', emPhone: '+254712345679' })).nationalId, undefined);
  assert.ok(validateStaffStep(0, baseInput({ nationality: 'Kenyan', nationalId: 'A1$' })).nationalId);
});

test('Names allow English + Amharic + spaces/apostrophes/hyphens; reject digits/symbols', () => {
  assert.equal(validateStaffStep(0, baseInput({ firstName: "O'Connor-Lee", amharicName: 'ሳራ በቀለ-ታደሰ' })).firstName, undefined);
  assert.ok(validateStaffStep(0, baseInput({ firstName: 'Sara2' })).firstName);
  assert.ok(validateStaffStep(0, baseInput({ fatherName: 'Bekele@' })).fatherName);
  assert.ok(validateStaffStep(0, baseInput({ emName: 'Dawit 123' })).emName);
});

test('Email validation rejects malformed addresses', () => {
  assert.ok(validateStaffStep(0, baseInput({ email: 'not-an-email' })).email);
  assert.ok(validateStaffStep(4, baseInput({ email: 'sara@bad' })).email);
  assert.ok(validateStaffStep(4, baseInput({ email: '', accessMode: 'email_invite' })).email);
  assert.equal(validateStaffStep(4, baseInput({ email: '', accessMode: 'staff_id' })).email, undefined);
});

test('DOB rejects today, future, and under-18 (even interns)', () => {
  const today = new Date().toISOString().slice(0, 10);
  const under18 = `${new Date().getFullYear() - 17}-06-01`;
  assert.ok(validateStaffStep(0, baseInput({ dob: today })).dob);
  assert.ok(validateStaffStep(0, baseInput({ dob: '2035-01-01' })).dob);
  assert.ok(validateStaffStep(0, baseInput({ dob: under18, empType: 'intern' })).dob);
});

test('Date ordering: contract end > start date & licence expiry > issue date', () => {
  assert.ok(validateStaffStep(1, baseInput({ startDate: '2026-06-01', contractEnd: '2026-05-01' })).contractEnd);
  assert.ok(validateStaffStep(1, baseInput({ startDate: '2026-06-01', contractEnd: '2026-06-01' })).contractEnd);
  assert.ok(validateStaffStep(2, baseInput({ licenceIssue: '2026-06-01', licenceExpiry: '2026-05-01' })).licenceExpiry);
  assert.ok(validateStaffStep(2, baseInput({ licenceIssue: '2026-06-01', licenceExpiry: '2026-06-01' })).licenceExpiry);
});

test('Graduation year & experience bounds', () => {
  const nextYear = String(new Date().getFullYear() + 1);
  assert.ok(validateStaffStep(2, baseInput({ gradYear: nextYear })).gradYear);
  assert.ok(validateStaffStep(2, baseInput({ gradYear: '1940' })).gradYear);
  assert.ok(validateStaffStep(2, baseInput({ yearsExp: '-2' })).yearsExp);
  assert.ok(validateStaffStep(2, baseInput({ yearsExp: '40', dob: '2000-01-01' })).yearsExp);
});

test('Qualification Other requires text box; Job titles filtered by role', () => {
  assert.ok(validateStaffStep(2, baseInput({ qualification: 'Other', qualificationOther: '' })).qualificationOther);
  assert.equal(validateStaffStep(2, baseInput({ qualification: 'Other', qualificationOther: 'Fellowship' })).qualificationOther, undefined);
  assert.ok(getJobTitlesForRole('nurse').includes('Registered Nurse'));
  assert.ok(!getJobTitlesForRole('cashier').includes('Registered Nurse'));
});

test('Nationality rejects non-list free text', () => {
  assert.ok(validateStaffStep(0, baseInput({ nationality: 'Marsian' })).nationality);
});

console.log(`\nALL ${passed} VALIDATION TEST GROUPS PASSED!`);
