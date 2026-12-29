import assert from 'node:assert/strict';
import {
  CORE_ROLE_DEFAULT_MATRIX,
  buildDuplicateRoleName,
  computeEffectiveGranularPermissions,
  granularIdsToModulePermissionMap,
  isAssignmentActive,
  isLicenceExpired,
  sensitiveWarningQuestion,
  togglePermissionWithViewRule,
  validateRoleWizardStep,
  type PermissionRecord,
  type RolePermissionRecord,
  type RoleRecord,
  type StaffRoleAssignment,
} from './types.ts';

const PERMS: PermissionRecord[] = [
  { id: 'overview.view', module_id: 'overview', action: 'view', label: 'View dashboard', description: 'Open dashboard', is_sensitive: false, is_blocked: false, sort_order: 1 },
  { id: 'patient_registration.view', module_id: 'patient_registration', action: 'view', label: 'View patients', description: 'View', is_sensitive: false, is_blocked: false, sort_order: 2 },
  { id: 'patient_registration.create', module_id: 'patient_registration', action: 'create', label: 'Register patient', description: 'Create', is_sensitive: false, is_blocked: false, sort_order: 3 },
  { id: 'patient_registration.edit', module_id: 'patient_registration', action: 'edit', label: 'Edit contacts', description: 'Edit', is_sensitive: false, is_blocked: false, sort_order: 4 },
  { id: 'patient_registration.export', module_id: 'patient_registration', action: 'export', label: 'Export patient data', description: 'Export', is_sensitive: true, is_blocked: false, sort_order: 5 },
  { id: 'medical_records.view', module_id: 'medical_records', action: 'view', label: 'View EMR', description: 'View', is_sensitive: false, is_blocked: false, sort_order: 6 },
  { id: 'medical_records.diagnose', module_id: 'medical_records', action: 'create', label: 'Diagnose', description: 'Diagnose', is_sensitive: true, is_blocked: false, sort_order: 7 },
  { id: 'medical_records.prescribe', module_id: 'medical_records', action: 'edit', label: 'Prescribe', description: 'Prescribe', is_sensitive: true, is_blocked: false, sort_order: 8 },
  { id: 'outpatient.view', module_id: 'outpatient', action: 'view', label: 'View outpatient', description: 'View', is_sensitive: false, is_blocked: false, sort_order: 9 },
  { id: 'outpatient.record_vitals', module_id: 'outpatient', action: 'create', label: 'Record vitals', description: 'Vitals', is_sensitive: false, is_blocked: false, sort_order: 10 },
  { id: 'audit_log.view', module_id: 'audit_log', action: 'view', label: 'View audit log', description: 'View', is_sensitive: false, is_blocked: false, sort_order: 11 },
  { id: 'audit_log.edit', module_id: 'audit_log', action: 'edit', label: 'Modify audit log', description: 'Blocked', is_sensitive: true, is_blocked: true, sort_order: 12 },
];

// 1. Form validation checks
const badStep1 = validateRoleWizardStep({
  step: 1,
  draft: {
    name: 'No',
    description: 'Too short',
    roleGroup: '',
    licenceRequired: false,
    dataReach: 'own_department',
    selectedModules: [],
    permissions: [],
    changeReason: '',
  },
  existingRoles: [{ id: '1', name: 'Nurse' }],
  allPermissions: PERMS,
});
assert.ok(badStep1.name, 'Name < 3 chars must fail');
assert.ok(badStep1.description, 'Desc < 10 chars must fail');
assert.ok(badStep1.roleGroup, 'Missing group must fail');

const dupName = validateRoleWizardStep({
  step: 1,
  draft: {
    name: 'nurse',
    description: 'Valid custom role description here.',
    roleGroup: 'Clinical',
    licenceRequired: true,
    dataReach: 'own_department',
    selectedModules: ['overview'],
    permissions: [{ permissionId: 'overview.view', reason: '' }],
    changeReason: '',
  },
  existingRoles: [{ id: 'r1', name: 'Nurse' }],
  allPermissions: PERMS,
});
assert.match(dupName.name, /already exists/i, 'Duplicate name (case-insensitive) must fail');

// 2. Module & View requirement + sensitive reason requirement
const missingMod = validateRoleWizardStep({
  step: 2,
  draft: {
    name: 'Clerk',
    description: 'Front desk clerk handling records.',
    roleGroup: 'Core',
    licenceRequired: false,
    dataReach: 'own_branch',
    selectedModules: [],
    permissions: [],
    changeReason: '',
  },
  existingRoles: [],
  allPermissions: PERMS,
});
assert.ok(missingMod.modules, 'At least one module required');

const missingView = validateRoleWizardStep({
  step: 3,
  draft: {
    name: 'Clerk',
    description: 'Front desk clerk handling records.',
    roleGroup: 'Core',
    licenceRequired: false,
    dataReach: 'own_branch',
    selectedModules: ['patient_registration'],
    permissions: [{ permissionId: 'patient_registration.edit', reason: '' }],
    changeReason: '',
  },
  existingRoles: [],
  allPermissions: PERMS,
});
assert.match(missingView.permissions, /View/i, 'Module must include View');

const missingSensReason = validateRoleWizardStep({
  step: 3,
  draft: {
    name: 'Records Officer',
    description: 'Manages patient records and authorized exports.',
    roleGroup: 'Core',
    licenceRequired: false,
    dataReach: 'whole_hospital',
    selectedModules: ['patient_registration'],
    permissions: [
      { permissionId: 'patient_registration.view', reason: '' },
      { permissionId: 'patient_registration.export', reason: '   ' },
    ],
    changeReason: '',
  },
  existingRoles: [],
  allPermissions: PERMS,
});
assert.match(missingSensReason.permissions, /reason/i, 'Sensitive permission requires reason');

// 3. Auto-tick View when ticking Edit; blocked audit_log.edit refused; removing View drops siblings
const autoView = togglePermissionWithViewRule({
  current: [],
  permission: PERMS.find((p) => p.id === 'patient_registration.edit')!,
  allPermissions: PERMS,
  checked: true,
});
assert.ok(autoView.next.some((x) => x.permissionId === 'patient_registration.view'), 'Edit must auto-tick View');
assert.ok(autoView.note, 'Auto-tick View must return explanatory note');

const blockedRes = togglePermissionWithViewRule({
  current: [],
  permission: PERMS.find((p) => p.id === 'audit_log.edit')!,
  allPermissions: PERMS,
  checked: true,
});
assert.equal(blockedRes.next.length, 0, 'Blocked audit_log.edit must never be granted');

const dropView = togglePermissionWithViewRule({
  current: autoView.next,
  permission: PERMS.find((p) => p.id === 'patient_registration.view')!,
  allPermissions: PERMS,
  checked: false,
});
assert.equal(dropView.next.length, 0, 'Unchecking View must clear dependent actions in module');

// 4. Section 5 Default Core Matrix verification
assert.ok(CORE_ROLE_DEFAULT_MATRIX.receptionist.includes('patient_registration.create'));
assert.ok(CORE_ROLE_DEFAULT_MATRIX.receptionist.includes('appointments.manage_queue'));
assert.ok(!CORE_ROLE_DEFAULT_MATRIX.receptionist.includes('outpatient.record_vitals'));

assert.ok(CORE_ROLE_DEFAULT_MATRIX.nurse.includes('appointments.manage_queue'));
assert.ok(CORE_ROLE_DEFAULT_MATRIX.nurse.includes('outpatient.record_vitals'));
assert.ok(!CORE_ROLE_DEFAULT_MATRIX.nurse.includes('patient_registration.create'));
assert.ok(!CORE_ROLE_DEFAULT_MATRIX.nurse.includes('medical_records.diagnose'));
assert.ok(!CORE_ROLE_DEFAULT_MATRIX.nurse.includes('medical_records.prescribe'));
assert.ok(!CORE_ROLE_DEFAULT_MATRIX.nurse.includes('laboratory.order_test'));
assert.ok(!CORE_ROLE_DEFAULT_MATRIX.nurse.includes('laboratory.enter_result'));
assert.ok(!CORE_ROLE_DEFAULT_MATRIX.nurse.includes('pharmacy.dispense'));
assert.ok(!CORE_ROLE_DEFAULT_MATRIX.nurse.includes('billing.take_payment'));

assert.ok(CORE_ROLE_DEFAULT_MATRIX.doctor.includes('medical_records.diagnose'));
assert.ok(CORE_ROLE_DEFAULT_MATRIX.doctor.includes('medical_records.prescribe'));
assert.ok(CORE_ROLE_DEFAULT_MATRIX.doctor.includes('laboratory.order_test'));
assert.ok(!CORE_ROLE_DEFAULT_MATRIX.doctor.includes('laboratory.enter_result'));
assert.ok(!CORE_ROLE_DEFAULT_MATRIX.doctor.includes('pharmacy.dispense'));
assert.ok(!CORE_ROLE_DEFAULT_MATRIX.doctor.includes('billing.take_payment'));

assert.ok(CORE_ROLE_DEFAULT_MATRIX.lab_technologist.includes('laboratory.enter_result'));
assert.ok(!CORE_ROLE_DEFAULT_MATRIX.lab_technologist.includes('laboratory.verify_result'), 'Verify belongs to designated senior lab tech');

assert.ok(CORE_ROLE_DEFAULT_MATRIX.pharmacist.includes('pharmacy.dispense'));
assert.ok(CORE_ROLE_DEFAULT_MATRIX.cashier.includes('billing.take_payment'));

// Hospital Admin has NO clinical access by default
const adminPerms = CORE_ROLE_DEFAULT_MATRIX.hospital_admin;
for (const clinicalPrefix of ['patient_registration.', 'medical_records.', 'outpatient.', 'inpatient.', 'nursing.', 'laboratory.', 'pharmacy.', 'billing.']) {
  assert.ok(!adminPerms.some((p) => p.startsWith(clinicalPrefix)), `Hospital Admin must not have ${clinicalPrefix}* by default`);
}

// 5. Duplicate naming
assert.equal(buildDuplicateRoleName('Nurse', ['Nurse']), 'Copy of Nurse');
assert.equal(buildDuplicateRoleName('Nurse', ['Nurse', 'Copy of Nurse']), 'Copy of Nurse 2');
assert.ok(buildDuplicateRoleName('A'.repeat(40), ['A'.repeat(40)]).length <= 40);

// 6. Multi-role union, blocked rule, switched-off module, and temporary access expiry
const now = Date.parse('2026-12-29T12:00:00Z');
const rNurse: RoleRecord = {
  id: 'r-nurse', hospital_id: 'h1', slug: 'nurse', name: 'Nurse', description: 'Nurse role desc',
  role_group: 'Clinical', is_core: true, licence_required: true, data_reach: 'own_department',
  status: 'active', version: 1, disable_reason: null, created_by: null, updated_by: null, created_at: '', updated_at: '',
};
const rTempLead: RoleRecord = {
  ...rNurse, id: 'r-temp', slug: 'temp_lead', name: 'Temp Lead', is_core: false, data_reach: 'whole_hospital',
};
const assignments: StaffRoleAssignment[] = [
  { id: 'a1', hospital_id: 'h1', staff_directory_id: 's1', user_id: 'u1', role_id: 'r-nurse', assigned_by: null, assigned_by_name: 'Admin', start_at: '2026-12-01T00:00:00Z', end_at: null, reason: null, created_at: '' },
  { id: 'a2', hospital_id: 'h1', staff_directory_id: 's1', user_id: 'u1', role_id: 'r-temp', assigned_by: null, assigned_by_name: 'Admin', start_at: '2026-12-29T00:00:00Z', end_at: '2026-12-29T14:00:00Z', reason: 'Shift cover', created_at: '' },
];
const rolePerms: RolePermissionRecord[] = [
  { id: 'rp1', hospital_id: 'h1', role_id: 'r-nurse', permission_id: 'outpatient.view', data_reach: 'own_department', reason: null, is_active: true, granted_by: null, granted_at: '' },
  { id: 'rp2', hospital_id: 'h1', role_id: 'r-nurse', permission_id: 'audit_log.edit', data_reach: 'own_department', reason: 'sneak', is_active: true, granted_by: null, granted_at: '' },
  { id: 'rp3', hospital_id: 'h1', role_id: 'r-temp', permission_id: 'patient_registration.view', data_reach: 'whole_hospital', reason: null, is_active: true, granted_by: null, granted_at: '' },
  { id: 'rp4', hospital_id: 'h1', role_id: 'r-temp', permission_id: 'medical_records.view', data_reach: 'whole_hospital', reason: null, is_active: false, granted_by: null, granted_at: '' },
];

const duringTemp = computeEffectiveGranularPermissions({ assignments, roles: [rNurse, rTempLead], rolePermissions: rolePerms, permissionsCatalog: PERMS, nowMs: now });
assert.ok(duringTemp.allowedPermissionIds.has('outpatient.view'));
assert.ok(duringTemp.allowedPermissionIds.has('patient_registration.view'), 'Second role adds permissions');
assert.ok(!duringTemp.allowedPermissionIds.has('medical_records.view'), 'Switched-off module permissions stay inactive');
assert.ok(!duringTemp.allowedPermissionIds.has('audit_log.edit'), 'Blocked rules still apply across multiple roles');
assert.equal(duringTemp.highestReach, 'whole_hospital');

const afterExpiry = computeEffectiveGranularPermissions({ assignments, roles: [rNurse, rTempLead], rolePermissions: rolePerms, permissionsCatalog: PERMS, nowMs: Date.parse('2026-12-29T15:00:00Z') });
assert.ok(!afterExpiry.allowedPermissionIds.has('patient_registration.view'), 'Temporary access disappears automatically when expired');
assert.equal(afterExpiry.highestReach, 'own_department');
assert.equal(isAssignmentActive(assignments[1], Date.parse('2026-12-29T14:00:00Z')), false);

// Map helper
const modMap = granularIdsToModulePermissionMap(duringTemp.allowedPermissionIds, PERMS);
assert.equal(modMap.outpatient?.view, true);
assert.equal(modMap.audit_log?.edit, undefined);

// 7. Licence expiry + sensitive warning copy
assert.equal(isLicenceExpired('2025-01-01', '2026-12-29'), true);
assert.equal(isLicenceExpired('2026-12-29', '2026-12-29'), false);
assert.equal(isLicenceExpired(null, '2026-12-29'), false);
assert.equal(
  sensitiveWarningQuestion(PERMS.find((p) => p.id === 'patient_registration.export')!),
  'This lets the role export patient data. Why is it needed?',
);

console.log('ALL_MODULE2_ROLE_TESTS_PASSED');
