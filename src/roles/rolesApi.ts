import { supabase } from '../lib/supabase';
import type {
  DataReach,
  PermissionRecord,
  RoleHistoryRecord,
  RolePermissionRecord,
  RoleRecord,
  RoleStaffSummary,
  StaffRoleAssignment,
} from './types';

async function extractError(err: unknown): Promise<string> {
  if (err && typeof err === 'object') {
    const ctx = (err as { context?: Response }).context;
    if (ctx && typeof ctx.json === 'function') {
      try {
        const body = (await ctx.json()) as { error?: { message?: string; code?: string } };
        if (body?.error?.message) return body.error.message;
      } catch {
        // ignore JSON parse failure
      }
    }
    if ('message' in err && typeof (err as { message: unknown }).message === 'string') {
      return (err as { message: string }).message;
    }
  }
  return 'Server request failed.';
}

async function callRolesAdmin<T>(body: Record<string, unknown>, timeoutMs = 15000): Promise<T> {
  const timer = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error('Server request timed out. Please try again.')), timeoutMs),
  );
  const req = supabase.functions.invoke('roles-admin', { body }).then(async ({ data, error }) => {
    if (error) {
      const msg = await extractError(error);
      const errObj = new Error(msg) as Error & { status?: number };
      const ctx = (error as { context?: Response }).context;
      if (ctx?.status) errObj.status = ctx.status;
      throw errObj;
    }
    return data as T;
  });
  return Promise.race([req, timer]);
}

export interface RolesWorkspaceData {
  roles: RoleRecord[];
  permissions: PermissionRecord[];
  rolePermissions: RolePermissionRecord[];
  staffRoles: StaffRoleAssignment[];
  roleHistory: RoleHistoryRecord[];
  staff: RoleStaffSummary[];
}

/** Fast direct-RLS read (~200ms). Auto-seeds the 7 default core roles if hospital has 0 roles yet. */
export async function loadRolesWorkspace(hospitalId: string): Promise<RolesWorkspaceData> {
  let rolesRes = await supabase
    .from('roles')
    .select('*')
    .eq('hospital_id', hospitalId)
    .order('is_core', { ascending: false })
    .order('created_at', { ascending: false });

  if (rolesRes.error) {
    throw new Error(rolesRes.error.message);
  }

  if (!rolesRes.data || rolesRes.data.length === 0) {
    const seedRes = await supabase.rpc('seed_hospital_default_roles', { p_hospital_id: hospitalId });
    if (seedRes.error) {
      throw new Error(seedRes.error.message);
    }
    rolesRes = await supabase
      .from('roles')
      .select('*')
      .eq('hospital_id', hospitalId)
      .order('is_core', { ascending: false })
      .order('created_at', { ascending: false });
    if (rolesRes.error) throw new Error(rolesRes.error.message);
  }

  const [permsRes, rpRes, srRes, histRes, staffRes] = await Promise.all([
    supabase.from('permissions').select('*').order('sort_order', { ascending: true }),
    supabase.from('role_permissions').select('*').eq('hospital_id', hospitalId),
    supabase.from('staff_roles').select('*').eq('hospital_id', hospitalId).order('created_at', { ascending: false }),
    supabase
      .from('role_history')
      .select('*')
      .eq('hospital_id', hospitalId)
      .order('created_at', { ascending: false })
      .limit(200),
    supabase
      .from('hospital_staff_directory')
      .select('id, user_id, full_name, staff_code, department_id, branch_id, job_title, hospital_role_id, status, licence_expiry_date')
      .eq('hospital_id', hospitalId)
      .order('full_name', { ascending: true }),
  ]);

  if (permsRes.error) throw new Error(permsRes.error.message);
  if (rpRes.error) throw new Error(rpRes.error.message);
  if (srRes.error) throw new Error(srRes.error.message);
  if (histRes.error) throw new Error(histRes.error.message);

  // Order newly created custom roles at the top, core roles neatly below or sorted by creation date
  const allRoles = (rolesRes.data ?? []) as RoleRecord[];
  allRoles.sort((a, b) => {
    if (!a.is_core && b.is_core) return -1;
    if (a.is_core && !b.is_core) return 1;
    if (!a.is_core && !b.is_core) {
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    }
    const order = ['hospital_admin', 'receptionist', 'nurse', 'doctor', 'lab_technologist', 'pharmacist', 'cashier'];
    return order.indexOf(a.slug) - order.indexOf(b.slug);
  });

  return {
    roles: allRoles,
    permissions: (permsRes.data ?? []) as PermissionRecord[],
    rolePermissions: (rpRes.data ?? []) as RolePermissionRecord[],
    staffRoles: (srRes.data ?? []) as StaffRoleAssignment[],
    roleHistory: (histRes.data ?? []) as RoleHistoryRecord[],
    staff: (staffRes.data ?? []) as RoleStaffSummary[],
  };
}

/** Lightweight read for HmsApp real-time RBAC enforcement (returns null gracefully if Module 2 SQL isn't run yet). */
export async function loadMyGranularPermissions(hospitalId: string, userId: string): Promise<{
  roles: RoleRecord[];
  permissions: PermissionRecord[];
  rolePermissions: RolePermissionRecord[];
  assignments: StaffRoleAssignment[];
} | null> {
  const rolesRes = await supabase
    .from('roles')
    .select('*')
    .eq('hospital_id', hospitalId);

  if (rolesRes.error || !rolesRes.data || rolesRes.data.length === 0) {
    return null;
  }

  const [permsRes, rpRes, dirRes] = await Promise.all([
    supabase.from('permissions').select('*').order('sort_order', { ascending: true }),
    supabase.from('role_permissions').select('*').eq('hospital_id', hospitalId),
    supabase.from('hospital_staff_directory').select('id').eq('hospital_id', hospitalId).eq('user_id', userId).maybeSingle(),
  ]);

  if (permsRes.error || rpRes.error) return null;

  let srQuery = supabase.from('staff_roles').select('*').eq('hospital_id', hospitalId);
  if (dirRes.data?.id) {
    srQuery = srQuery.or(`user_id.eq.${userId},staff_directory_id.eq.${dirRes.data.id}`);
  } else {
    srQuery = srQuery.eq('user_id', userId);
  }
  const srRes = await srQuery;
  if (srRes.error || !srRes.data || srRes.data.length === 0) {
    return null;
  }

  return {
    roles: rolesRes.data as RoleRecord[],
    permissions: (permsRes.data ?? []) as PermissionRecord[],
    rolePermissions: (rpRes.data ?? []) as RolePermissionRecord[],
    assignments: srRes.data as StaffRoleAssignment[],
  };
}

export async function createRole(input: {
  hospitalId: string;
  name: string;
  description: string;
  roleGroup: string;
  licenceRequired: boolean;
  dataReach: DataReach;
  permissions: Array<{ permissionId: string; reason?: string | null }>;
  reason?: string;
}): Promise<{ role: RoleRecord }> {
  return callRolesAdmin({ action: 'create_role', ...input });
}

export async function updateRole(input: {
  hospitalId: string;
  roleId: string;
  expectedVersion: number;
  name: string;
  description: string;
  roleGroup: string;
  licenceRequired: boolean;
  dataReach: DataReach;
  permissions: Array<{ permissionId: string; reason?: string | null }>;
  reason?: string;
}): Promise<{ role: RoleRecord }> {
  return callRolesAdmin({ action: 'update_role', ...input });
}

export async function disableRole(hospitalId: string, roleId: string, reason: string): Promise<{ role: RoleRecord }> {
  return callRolesAdmin({ action: 'disable_role', hospitalId, roleId, reason });
}

export async function enableRole(hospitalId: string, roleId: string, reason: string): Promise<{ role: RoleRecord }> {
  return callRolesAdmin({ action: 'enable_role', hospitalId, roleId, reason });
}

export async function deleteRole(hospitalId: string, roleId: string, confirmName: string): Promise<{ deleted: boolean }> {
  return callRolesAdmin({ action: 'delete_role', hospitalId, roleId, confirmName });
}

export async function assignStaffRole(input: {
  hospitalId: string;
  staffDirectoryId: string;
  roleId: string;
  oldAssignmentId?: string;
  startAt?: string;
  endAt?: string | null;
  reason?: string;
}): Promise<{ assignment: StaffRoleAssignment }> {
  return callRolesAdmin({ action: 'assign_staff_role', ...input });
}

export async function removeStaffRole(hospitalId: string, assignmentId: string, reason?: string): Promise<{ removed: boolean }> {
  return callRolesAdmin({ action: 'remove_staff_role', hospitalId, assignmentId, reason });
}

export async function logRolesExport(hospitalId: string, format: 'excel_csv' | 'pdf', rowCount: number): Promise<void> {
  await callRolesAdmin({ action: 'log_export', hospitalId, format, rowCount });
}

export async function checkMyPermission(hospitalId: string, permissionId: string): Promise<{ allowed: boolean; permissionId: string }> {
  return callRolesAdmin({ action: 'check_my_permission', hospitalId, permissionId });
}
