export type DataReach = 'own_patients' | 'own_department' | 'own_branch' | 'whole_hospital';

export interface RoleRecord {
  id: string;
  hospital_id: string;
  slug: string;
  name: string;
  description: string;
  role_group: string;
  is_core: boolean;
  licence_required: boolean;
  data_reach: DataReach;
  status: 'active' | 'disabled';
  version: number;
  disable_reason: string | null;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface PermissionRecord {
  id: string;
  module_id: string;
  action: string;
  label: string;
  description: string;
  is_sensitive: boolean;
  is_blocked: boolean;
  sort_order: number;
}

export interface RolePermissionRecord {
  id: string;
  hospital_id: string;
  role_id: string;
  permission_id: string;
  data_reach: DataReach;
  reason: string | null;
  is_active: boolean;
  granted_by: string | null;
  granted_at: string;
}

export interface StaffRoleAssignment {
  id: string;
  hospital_id: string;
  staff_directory_id: string;
  user_id: string | null;
  role_id: string;
  assigned_by: string | null;
  assigned_by_name: string;
  start_at: string;
  end_at: string | null;
  reason: string | null;
  created_at: string;
}

export interface RoleHistoryRecord {
  id: string;
  hospital_id: string;
  role_id: string | null;
  actor_id: string | null;
  actor_name: string;
  event_type: string;
  old_value: Record<string, unknown> | null;
  new_value: Record<string, unknown> | null;
  reason: string | null;
  created_at: string;
}

export interface RoleStaffSummary {
  id: string;
  user_id: string | null;
  full_name: string;
  staff_code: string | null;
  department_id: string | null;
  branch_id: string | null;
  job_title: string | null;
  hospital_role_id: string;
  status: string;
  licence_expiry_date: string | null;
}

export interface SelectedPermission {
  permissionId: string;
  reason: string;
}

export interface RoleWizardDraft {
  name: string;
  description: string;
  roleGroup: string;
  licenceRequired: boolean;
  dataReach: DataReach;
  selectedModules: string[];
  permissions: SelectedPermission[];
  changeReason: string;
}

export const ROLE_PALETTE = {
  bg: '#F8F9FD',
  card: '#FFFFFF',
  primary: '#582BE8',
  primaryHover: '#4419C6',
  selectedRow: '#EEECFE',
  active: '#15803D',
  warning: '#C2410C',
  danger: '#DC2626',
  disabled: '#64748B',
} as const;

export const ROLE_GROUPS = [
  'Core',
  'Clinical',
  'Diagnostics',
  'Pharmacy & Supply',
  'Finance',
  'Leadership',
  'Operations',
  'Quality',
  'Digital',
  'Custom',
] as const;

export const DATA_REACH_OPTIONS: Array<{
  value: DataReach;
  label: string;
  example: string;
}> = [
  {
    value: 'own_patients',
    label: 'Own patients',
    example: 'A doctor sees patients assigned to them',
  },
  {
    value: 'own_department',
    label: 'Own department',
    example: 'A head sees their department’s work',
  },
  {
    value: 'own_branch',
    label: 'Own branch',
    example: 'A receptionist sees one branch’s queue',
  },
  {
    value: 'whole_hospital',
    label: 'Whole hospital',
    example: 'A records officer searches all records',
  },
];

export const DATA_REACH_LABELS: Record<DataReach, string> = {
  own_patients: 'Own patients',
  own_department: 'Own department',
  own_branch: 'Own branch',
  whole_hospital: 'Whole hospital',
};

/** Recommended defaults per module/role slug matching Section 5 exactly. */
export const CORE_ROLE_DEFAULT_MATRIX: Record<string, string[]> = {
  hospital_admin: [
    'overview.view',
    'staff_roles.view',
    'staff_roles.manage_users',
    'staff_roles.edit',
    'roles_permissions.view',
    'roles_permissions.manage',
    'settings.view',
    'settings.manage',
    'workflows.view',
    'workflows.approve',
    'audit_log.view',
    'reports.view',
  ],
  receptionist: [
    'overview.view',
    'patient_registration.view',
    'patient_registration.create',
    'patient_registration.edit',
    'appointments.view',
    'appointments.create',
    'appointments.manage_queue',
  ],
  nurse: [
    'overview.view',
    'patient_registration.view',
    'medical_records.view',
    'appointments.view',
    'appointments.manage_queue',
    'outpatient.view',
    'outpatient.record_vitals',
    'outpatient.edit',
    'triage.view',
    'triage.create',
    'triage.edit',
    'inpatient.view',
    'inpatient.create',
    'inpatient.edit',
    'nursing.view',
    'nursing.create',
    'nursing.edit',
    'laboratory.view',
    'pharmacy.view',
  ],
  doctor: [
    'overview.view',
    'patient_registration.view',
    'medical_records.view',
    'medical_records.diagnose',
    'medical_records.prescribe',
    'appointments.view',
    'appointments.manage_queue',
    'outpatient.view',
    'outpatient.record_vitals',
    'laboratory.view',
    'laboratory.order_test',
    'pharmacy.view',
    'inpatient.view',
    'inpatient.approve',
  ],
  lab_technologist: [
    'overview.view',
    'patient_registration.view',
    'laboratory.view',
    'laboratory.enter_result',
  ],
  pharmacist: [
    'overview.view',
    'patient_registration.view',
    'pharmacy.view',
    'pharmacy.dispense',
    'pharmacy.edit',
    'inventory.view',
  ],
  cashier: [
    'overview.view',
    'patient_registration.view',
    'billing.view',
    'billing.take_payment',
  ],
};

/** Safe non-sensitive defaults used by "Select recommended" per module. */
export function getRecommendedPermissionsForModule(
  moduleId: string,
  allPermissions: PermissionRecord[],
  roleSlug?: string,
): string[] {
  if (roleSlug && CORE_ROLE_DEFAULT_MATRIX[roleSlug]) {
    const allowedSet = new Set(CORE_ROLE_DEFAULT_MATRIX[roleSlug]);
    const fromRole = allPermissions
      .filter((p) => p.module_id === moduleId && !p.is_blocked && allowedSet.has(p.id))
      .map((p) => p.id);
    if (fromRole.length > 0) return fromRole;
  }
  return allPermissions
    .filter((p) => p.module_id === moduleId && !p.is_blocked && !p.is_sensitive)
    .map((p) => p.id);
}

/** Check if an assignment is currently active (temporary access ends automatically at end_at). */
export function isAssignmentActive(a: Pick<StaffRoleAssignment, 'start_at' | 'end_at'>, nowMs = Date.now()): boolean {
  const startMs = new Date(a.start_at).getTime();
  if (Number.isNaN(startMs) || startMs > nowMs) return false;
  if (!a.end_at) return true;
  const endMs = new Date(a.end_at).getTime();
  return !Number.isNaN(endMs) && endMs > nowMs;
}

/** Check whether a staff member's professional licence is expired. */
export function isLicenceExpired(expiryDate: string | null | undefined, todayIso = new Date().toISOString().slice(0, 10)): boolean {
  if (!expiryDate) return false;
  return expiryDate.slice(0, 10) < todayIso;
}

/** Combine active role assignments (union) while always blocking `is_blocked` permissions. */
export function computeEffectiveGranularPermissions(params: {
  assignments: StaffRoleAssignment[];
  roles: RoleRecord[];
  rolePermissions: RolePermissionRecord[];
  permissionsCatalog: PermissionRecord[];
  nowMs?: number;
}): { allowedPermissionIds: Set<string>; highestReach: DataReach } {
  const { assignments, roles, rolePermissions, permissionsCatalog, nowMs = Date.now() } = params;
  const blockedIds = new Set(permissionsCatalog.filter((p) => p.is_blocked).map((p) => p.id));
  const roleById = new Map(roles.map((r) => [r.id, r]));
  const reachRank: Record<DataReach, number> = {
    own_patients: 1,
    own_department: 2,
    own_branch: 3,
    whole_hospital: 4,
  };
  let bestReach: DataReach = 'own_patients';
  const allowed = new Set<string>();

  for (const a of assignments) {
    if (!isAssignmentActive(a, nowMs)) continue;
    const role = roleById.get(a.role_id);
    if (!role || role.status !== 'active') continue;
    if (reachRank[role.data_reach] > reachRank[bestReach]) {
      bestReach = role.data_reach;
    }
    for (const rp of rolePermissions) {
      if (rp.role_id !== role.id) continue;
      if (!rp.is_active) continue;
      if (blockedIds.has(rp.permission_id)) continue;
      allowed.add(rp.permission_id);
    }
  }
  return { allowedPermissionIds: allowed, highestReach: bestReach };
}

/** Auto-tick "view" when any non-view permission in the same module is toggled on. */
export function togglePermissionWithViewRule(params: {
  current: SelectedPermission[];
  permission: PermissionRecord;
  allPermissions: PermissionRecord[];
  checked: boolean;
  reason?: string;
}): { next: SelectedPermission[]; note: string | null } {
  const { current, permission, allPermissions, checked, reason = '' } = params;
  if (permission.is_blocked) {
    return { next: current, note: 'This permission is permanently blocked and cannot be granted.' };
  }

  if (!checked) {
    if (permission.action === 'view') {
      // Removing view drops all actions in the module to preserve the rule "at least view"
      const modIds = new Set(
        allPermissions.filter((p) => p.module_id === permission.module_id).map((p) => p.id),
      );
      const removedOthers = current.filter((c) => modIds.has(c.permissionId) && c.permissionId !== permission.id).length;
      return {
        next: current.filter((c) => !modIds.has(c.permissionId)),
        note: removedOthers > 0 ? 'Other actions in this module were cleared because they require View.' : null,
      };
    }
    return { next: current.filter((c) => c.permissionId !== permission.id), note: null };
  }

  const next = current.some((c) => c.permissionId === permission.id)
    ? current.map((c) => (c.permissionId === permission.id ? { ...c, reason } : c))
    : [...current, { permissionId: permission.id, reason }];

  if (permission.action !== 'view') {
    const viewPerm = allPermissions.find(
      (p) => p.module_id === permission.module_id && p.action === 'view' && !p.is_blocked,
    );
    if (viewPerm && !next.some((c) => c.permissionId === viewPerm.id)) {
      next.push({ permissionId: viewPerm.id, reason: '' });
      return {
        next,
        note: `"${viewPerm.label}" was ticked automatically because "${permission.label}" requires View.`,
      };
    }
  }
  return { next, note: null };
}

/** Validate a step or full 5-step role form (shared with unit tests). */
export function validateRoleWizardStep(params: {
  step: 1 | 2 | 3 | 4 | 5;
  draft: RoleWizardDraft;
  existingRoles: Array<{ id: string; name: string }>;
  editingRoleId?: string | null;
  allPermissions: PermissionRecord[];
}): Record<string, string> {
  const { step, draft, existingRoles, editingRoleId, allPermissions } = params;
  const errors: Record<string, string> = {};
  const permById = new Map(allPermissions.map((p) => [p.id, p]));

  if (step === 1 || step === 5) {
    const name = draft.name.trim();
    if (name.length < 3 || name.length > 40) {
      errors.name = 'Role name must be 3 to 40 characters.';
    } else {
      const clash = existingRoles.find(
        (r) => r.id !== editingRoleId && r.name.trim().toLowerCase() === name.toLowerCase(),
      );
      if (clash) {
        errors.name = `A role named "${name}" already exists in this hospital.`;
      }
    }
    const desc = draft.description.trim();
    if (desc.length < 10 || desc.length > 200) {
      errors.description = 'Description must be 10 to 200 characters.';
    }
    if (!draft.roleGroup.trim()) {
      errors.roleGroup = 'Choose a role group.';
    }
    if (!DATA_REACH_OPTIONS.some((o) => o.value === draft.dataReach)) {
      errors.dataReach = 'Choose one data reach level.';
    }
  }

  if (step === 2 || step === 5) {
    if (draft.selectedModules.length === 0) {
      errors.modules = 'Select at least one module for this role.';
    }
  }

  if (step === 3 || step === 5) {
    if (draft.permissions.length === 0) {
      errors.permissions = 'Select at least one permission.';
    }
    const chosenSet = new Set(draft.selectedModules);
    const activePerms = draft.permissions.filter((sp) => {
      const meta = permById.get(sp.permissionId);
      return meta && (chosenSet.size === 0 || chosenSet.has(meta.module_id));
    });
    const modulesToCheck = draft.selectedModules.length > 0
      ? draft.selectedModules
      : Array.from(new Set(activePerms.map((sp) => permById.get(sp.permissionId)?.module_id).filter(Boolean) as string[]));

    for (const modId of modulesToCheck) {
      const modPerms = activePerms.filter((sp) => permById.get(sp.permissionId)?.module_id === modId);
      const hasView = modPerms.some((sp) => permById.get(sp.permissionId)?.action === 'view');
      if (!hasView) {
        errors.permissions = `Module "${modId.replace(/_/g, ' ')}" must include at least "View".`;
        break;
      }
    }

    for (const sp of activePerms) {
      const meta = permById.get(sp.permissionId);
      if (!meta) continue;
      if (meta.is_blocked) {
        errors.permissions = `"${meta.label}" is permanently blocked and cannot be assigned.`;
        break;
      }
      if (meta.is_sensitive && !sp.reason.trim()) {
        errors.permissions = `Sensitive permission "${meta.label}" requires a reason.`;
        break;
      }
    }
  }

  return errors;
}

/** Generate a safe default duplicate name such as "Copy of Nurse" (or "Copy of Nurse 2" if taken). */
export function buildDuplicateRoleName(sourceName: string, existingNames: string[]): string {
  const taken = new Set(existingNames.map((n) => n.trim().toLowerCase()));
  const base = `Copy of ${sourceName}`.slice(0, 40).trim();
  if (!taken.has(base.toLowerCase())) return base;
  for (let i = 2; i < 99; i++) {
    const suffix = ` ${i}`;
    const candidate = `${base.slice(0, 40 - suffix.length).trim()}${suffix}`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
  return base;
}

/** Format friendly sensitive warning copy per Section 4. */
export function sensitiveWarningQuestion(permission: PermissionRecord): string {
  const labelLower = permission.label.toLowerCase();
  if (labelLower.includes('export patient')) {
    return 'This lets the role export patient data. Why is it needed?';
  }
  return `This lets the role ${labelLower}. Why is it needed?`;
}

export function formatRoleEventLabel(eventType: string): string {
  const map: Record<string, string> = {
    role_created: 'Created role',
    role_updated: 'Updated role',
    role_duplicated: 'Duplicated role',
    role_disabled: 'Disabled role',
    role_enabled: 'Re-enabled role',
    role_deleted: 'Deleted role',
    staff_assigned: 'Assigned staff member',
    staff_role_changed: 'Changed staff role',
    staff_unassigned: 'Removed role assignment',
    roles_exported: 'Exported roles list',
  };
  return map[eventType] ?? eventType.replace(/_/g, ' ');
}

/** Convert DB `roles` + `role_permissions` into a PermissionSet map for HmsApp navigation & guards. */
export function granularIdsToModulePermissionMap(
  allowedPermissionIds: Set<string>,
  permissionsCatalog: PermissionRecord[],
): Record<string, { view: boolean; create: boolean; edit: boolean; approve: boolean; export: boolean }> {
  const map: Record<string, { view: boolean; create: boolean; edit: boolean; approve: boolean; export: boolean }> = {};
  for (const perm of permissionsCatalog) {
    if (!allowedPermissionIds.has(perm.id) || perm.is_blocked) continue;
    if (!map[perm.module_id]) {
      map[perm.module_id] = { view: false, create: false, edit: false, approve: false, export: false };
    }
    const action = perm.action as 'view' | 'create' | 'edit' | 'approve' | 'export';
    if (action in map[perm.module_id]) {
      map[perm.module_id][action] = true;
    }
  }
  return map;
}
