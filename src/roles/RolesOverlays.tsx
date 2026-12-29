import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  Check,
  Clock,
  Download,
  FileSpreadsheet,
  History,
  Lock,
  Printer,
  ShieldAlert,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import type { ModuleCatalogItem } from '../lib/modules/catalogue';
import {
  DATA_REACH_LABELS,
  formatRoleEventLabel,
  isAssignmentActive,
  isLicenceExpired,
  type PermissionRecord,
  type RoleHistoryRecord,
  type RolePermissionRecord,
  type RoleRecord,
  type RoleStaffSummary,
  type StaffRoleAssignment,
} from './types';
import {
  assignStaffRole,
  deleteRole,
  disableRole,
  enableRole,
  logRolesExport,
  removeStaffRole,
} from './rolesApi';

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/* ───────────────────── 1. ROLE DETAILS (Eye — Read-only) ───────────────────── */
export function RoleDetailsModal({
  role,
  permissionsCatalog,
  rolePermissions,
  history,
  staffCount,
  expiredLicenceCount,
  catalogue,
  onClose,
  onEdit,
  onViewStaff,
}: {
  role: RoleRecord;
  permissionsCatalog: PermissionRecord[];
  rolePermissions: RolePermissionRecord[];
  history: RoleHistoryRecord[];
  staffCount: number;
  expiredLicenceCount: number;
  catalogue: ModuleCatalogItem[];
  onClose: () => void;
  onEdit: () => void;
  onViewStaff: () => void;
}) {
  const catById = useMemo(() => new Map(catalogue.map((m) => [m.id, m])), [catalogue]);
  const permById = useMemo(() => new Map(permissionsCatalog.map((p) => [p.id, p])), [permissionsCatalog]);

  const grouped = useMemo(() => {
    const map = new Map<string, Array<{ perm: PermissionRecord; rp: RolePermissionRecord }>>();
    for (const rp of rolePermissions.filter((x) => x.role_id === role.id)) {
      const perm = permById.get(rp.permission_id);
      if (!perm) continue;
      if (!map.has(perm.module_id)) map.set(perm.module_id, []);
      map.get(perm.module_id)!.push({ perm, rp });
    }
    return Array.from(map.entries());
  }, [role.id, rolePermissions, permById]);

  const roleHist = useMemo(
    () => history.filter((h) => h.role_id === role.id),
    [history, role.id],
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#16132b]/55 p-4 backdrop-blur-[2px]" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-[12px] border border-[#e5e0f4] bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#ece9f6] px-6 py-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold text-[#16132b]">{role.name}</h2>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  role.status === 'active'
                    ? 'bg-[#dcfce7] text-[#15803D]'
                    : 'bg-[#f1f5f9] text-[#64748B]'
                }`}
              >
                {role.status === 'active' ? 'Active' : 'Disabled'}
              </span>
              {role.is_core && (
                <span className="rounded-full bg-[#EEECFE] px-2.5 py-0.5 text-[11px] font-semibold text-[#582BE8]">
                  Core role
                </span>
              )}
              <span className="text-xs text-[#64748B]">v{role.version}</span>
            </div>
            <p className="mt-1 text-sm text-[#64748B]">{role.description}</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-2 text-[#64748B] hover:bg-[#F8F9FD]">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto bg-[#F8F9FD] p-6">
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="rounded-[12px] border border-[#e5e0f4] bg-white p-3.5">
              <p className="text-[11px] font-semibold uppercase text-[#64748B]">Group</p>
              <p className="mt-1 text-sm font-bold text-[#16132b]">{role.role_group}</p>
            </div>
            <div className="rounded-[12px] border border-[#e5e0f4] bg-white p-3.5">
              <p className="text-[11px] font-semibold uppercase text-[#64748B]">Data reach</p>
              <p className="mt-1 text-sm font-bold text-[#16132b]">{DATA_REACH_LABELS[role.data_reach]}</p>
            </div>
            <div className="rounded-[12px] border border-[#e5e0f4] bg-white p-3.5">
              <p className="text-[11px] font-semibold uppercase text-[#64748B]">Licence required</p>
              <p className="mt-1 text-sm font-bold text-[#16132b]">{role.licence_required ? 'Yes' : 'No'}</p>
            </div>
            <button
              type="button"
              onClick={onViewStaff}
              className="rounded-[12px] border border-[#e5e0f4] bg-white p-3.5 text-left transition hover:border-[#582BE8]"
            >
              <p className="text-[11px] font-semibold uppercase text-[#64748B]">Assigned staff</p>
              <p className="mt-1 text-sm font-bold text-[#582BE8]">{staffCount} active →</p>
            </button>
          </div>

          {expiredLicenceCount > 0 && (
            <div className="flex items-start gap-2.5 rounded-[12px] border border-[#fed7aa] bg-[#fff7ed] p-3.5 text-xs text-[#C2410C]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                <strong>{expiredLicenceCount}</strong> active staff member(s) in this role have an expired licence.
                CuraNet warns admins without blocking emergency patient care.
              </span>
            </div>
          )}

          {role.status === 'disabled' && role.disable_reason && (
            <div className="rounded-[12px] border border-[#cbd5e1] bg-[#f8fafc] p-3.5 text-xs text-[#475569]">
              <strong>Disabled reason:</strong> {role.disable_reason}
            </div>
          )}

          <div className="rounded-[12px] border border-[#e5e0f4] bg-white p-5">
            <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-[#64748B]">
              Permissions by module (read-only)
            </h3>
            {grouped.length === 0 ? (
              <p className="text-xs text-[#64748B]">No permissions assigned.</p>
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {grouped.map(([modId, items]) => {
                  const modName = catById.get(modId)?.name ?? modId.replace(/_/g, ' ');
                  const anyInactive = items.some((x) => !x.rp.is_active);
                  return (
                    <div key={modId} className="rounded-[12px] border border-[#ece9f6] bg-[#F8F9FD] p-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-bold text-[#16132b]">{modName}</p>
                        {anyInactive && (
                          <span className="rounded-full bg-[#fff7ed] px-2 py-0.5 text-[10px] font-semibold text-[#C2410C]">
                            Inactive (module off)
                          </span>
                        )}
                      </div>
                      <ul className="mt-2 space-y-1.5 text-xs">
                        {items.map(({ perm, rp }) => (
                          <li key={perm.id} className="flex flex-col gap-0.5">
                            <span className={`inline-flex items-center gap-1.5 font-medium ${rp.is_active ? 'text-[#16132b]' : 'text-[#64748B] line-through'}`}>
                              {perm.is_sensitive && <ShieldAlert className="h-3.5 w-3.5 text-[#DC2626]" />}
                              {perm.label}
                            </span>
                            {rp.reason && (
                              <span className="pl-5 text-[11px] text-[#64748B]">Reason: {rp.reason}</span>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="rounded-[12px] border border-[#e5e0f4] bg-white p-5">
            <h3 className="mb-3 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#64748B]">
              <History className="h-4 w-4" /> Change history (immutable)
            </h3>
            {roleHist.length === 0 ? (
              <p className="text-xs text-[#64748B]">No change events logged for this role yet.</p>
            ) : (
              <div className="divide-y divide-[#f2effa]">
                {roleHist.slice(0, 20).map((h) => (
                  <div key={h.id} className="flex flex-wrap items-start justify-between gap-2 py-2.5 text-xs">
                    <div>
                      <p className="font-semibold text-[#16132b]">{formatRoleEventLabel(h.event_type)}</p>
                      <p className="text-[#64748B]">
                        By {h.actor_name} {h.reason ? `· "${h.reason}"` : ''}
                      </p>
                    </div>
                    <span className="text-[11px] text-[#64748B]">{formatDateTime(h.created_at)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-[#ece9f6] bg-white px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-[10px] border border-[#d7d2ea] px-4 py-2 text-sm font-semibold text-[#64748B] hover:bg-[#F8F9FD]"
          >
            Close
          </button>
          <button
            type="button"
            onClick={onEdit}
            className="rounded-[10px] bg-[#582BE8] px-5 py-2 text-sm font-semibold text-white hover:bg-[#4419C6]"
          >
            Edit role
          </button>
        </div>
      </div>
    </div>
  );
}

/* ───────────────────── 2. COMPARE ROLES (2 or 3 side-by-side) ───────────────────── */
export function CompareRolesModal({
  roles,
  permissionsCatalog,
  allRolePermissions,
  catalogue,
  initialSelectedIds,
  onClose,
}: {
  roles: RoleRecord[];
  permissionsCatalog: PermissionRecord[];
  allRolePermissions: RolePermissionRecord[];
  catalogue: ModuleCatalogItem[];
  initialSelectedIds?: string[];
  onClose: () => void;
}) {
  const [selectedIds, setSelectedIds] = useState<string[]>(() => {
    if (initialSelectedIds && initialSelectedIds.length >= 2) return initialSelectedIds.slice(0, 3);
    return roles.slice(0, Math.min(3, roles.length)).map((r) => r.id);
  });
  const [diffsOnly, setDiffsOnly] = useState(false);

  const catById = useMemo(() => new Map(catalogue.map((m) => [m.id, m])), [catalogue]);
  const selectedRoles = useMemo(
    () => selectedIds.map((id) => roles.find((r) => r.id === id)).filter((r): r is RoleRecord => Boolean(r)),
    [roles, selectedIds],
  );

  const permLookup = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const rp of allRolePermissions) {
      if (!rp.is_active) continue;
      if (!map.has(rp.role_id)) map.set(rp.role_id, new Set());
      map.get(rp.role_id)!.add(rp.permission_id);
    }
    return map;
  }, [allRolePermissions]);

  const toggleRole = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 3) return [...prev.slice(1), id];
      return [...prev, id];
    });
  };

  const rows = useMemo(() => {
    return permissionsCatalog
      .filter((p) => !p.is_blocked)
      .map((perm) => {
        const flags = selectedRoles.map((r) => Boolean(permLookup.get(r.id)?.has(perm.id)));
        const differs = selectedRoles.length >= 2 && new Set(flags).size > 1;
        return { perm, flags, differs };
      })
      .filter((row) => (diffsOnly ? row.differs : true));
  }, [permissionsCatalog, selectedRoles, permLookup, diffsOnly]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#16132b]/55 p-4 backdrop-blur-[2px]" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-[12px] border border-[#e5e0f4] bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#ece9f6] px-6 py-4">
          <div>
            <h2 className="text-lg font-bold text-[#16132b]">Compare roles</h2>
            <p className="text-xs text-[#64748B]">Choose 2 or 3 roles to compare permissions side by side. Differences are highlighted.</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-2 text-[#64748B] hover:bg-[#F8F9FD]">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#ece9f6] bg-[#F8F9FD] px-6 py-3">
          <div className="flex flex-wrap gap-2">
            {roles.map((r) => {
              const active = selectedIds.includes(r.id);
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => toggleRole(r.id)}
                  className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                    active
                      ? 'border-[#582BE8] bg-[#582BE8] text-white'
                      : 'border-[#d7d2ea] bg-white text-[#64748B] hover:border-[#582BE8]'
                  }`}
                >
                  {r.name}
                </button>
              );
            })}
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#16132b]">
            <input
              type="checkbox"
              checked={diffsOnly}
              onChange={(e) => setDiffsOnly(e.target.checked)}
              className="h-4 w-4 accent-[#582BE8]"
            />
            Differences only
          </label>
        </div>

        <div className="flex-1 overflow-auto p-5">
          {selectedRoles.length < 2 ? (
            <div className="rounded-[12px] border border-dashed border-[#c9bff2] bg-[#F8F9FD] p-10 text-center text-sm text-[#64748B]">
              Select at least 2 roles above to see the side-by-side comparison.
            </div>
          ) : (
            <div className="overflow-hidden rounded-[12px] border border-[#e5e0f4]">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 z-10 bg-white">
                  <tr className="border-b border-[#ece9f6]">
                    <th className="p-3.5 font-bold text-[#64748B]">Module / Action</th>
                    {selectedRoles.map((r) => (
                      <th key={r.id} className="p-3.5 text-center font-bold text-[#16132b]">
                        <p>{r.name}</p>
                        <p className="mt-0.5 text-[10px] font-normal text-[#64748B]">
                          {DATA_REACH_LABELS[r.data_reach]}
                        </p>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f2effa]">
                  {/* Metadata comparison */}
                  <tr className={new Set(selectedRoles.map((r) => r.licence_required)).size > 1 ? 'bg-[#EEECFE]' : 'bg-white'}>
                    <td className="p-3 font-semibold text-[#16132b]">Licence required</td>
                    {selectedRoles.map((r) => (
                      <td key={r.id} className="p-3 text-center font-medium">
                        {r.licence_required ? 'Yes' : 'No'}
                      </td>
                    ))}
                  </tr>
                  <tr className={new Set(selectedRoles.map((r) => r.data_reach)).size > 1 ? 'bg-[#EEECFE]' : 'bg-white'}>
                    <td className="p-3 font-semibold text-[#16132b]">Data reach</td>
                    {selectedRoles.map((r) => (
                      <td key={r.id} className="p-3 text-center font-medium">
                        {DATA_REACH_LABELS[r.data_reach]}
                      </td>
                    ))}
                  </tr>
                  {rows.map(({ perm, flags, differs }) => (
                    <tr key={perm.id} className={differs ? 'bg-[#EEECFE]' : 'bg-white'}>
                      <td className="p-3">
                        <div className="flex items-center gap-1.5">
                          {perm.is_sensitive && <ShieldAlert className="h-3.5 w-3.5 text-[#DC2626]" />}
                          <span className="font-semibold text-[#16132b]">{perm.label}</span>
                        </div>
                        <p className="text-[11px] text-[#64748B]">
                          {catById.get(perm.module_id)?.name ?? perm.module_id}
                        </p>
                      </td>
                      {flags.map((on, i) => (
                        <td key={selectedRoles[i].id} className="p-3 text-center">
                          {on ? (
                            <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#dcfce7] text-[#15803D]">
                              <Check className="h-3.5 w-3.5" />
                            </span>
                          ) : (
                            <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#f1f5f9] text-[#64748B]">
                              <X className="h-3.5 w-3.5" />
                            </span>
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="flex justify-end border-t border-[#ece9f6] px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-[10px] bg-[#582BE8] px-5 py-2 text-sm font-semibold text-white hover:bg-[#4419C6]"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

/* ───────────────────── 3. VIEW STAFF SIDE PANEL (with Assign / Change role / Temporary access) ───────────────────── */
export function ViewStaffDrawer({
  hospitalId,
  role,
  roles,
  staff,
  staffRoles,
  onClose,
  onChanged,
}: {
  hospitalId: string;
  role: RoleRecord;
  roles: RoleRecord[];
  staff: RoleStaffSummary[];
  staffRoles: StaffRoleAssignment[];
  onClose: () => void;
  onChanged: (msg: string) => Promise<void>;
}) {
  const [showAssignForm, setShowAssignForm] = useState(false);
  const [pickStaffId, setPickStaffId] = useState('');
  const [temporary, setTemporary] = useState(false);
  const [startAt, setStartAt] = useState(new Date().toISOString().slice(0, 16));
  const [endAt, setEndAt] = useState('');
  const [reason, setReason] = useState('');

  const [changeTarget, setChangeTarget] = useState<{
    assignment: StaffRoleAssignment;
    member: RoleStaffSummary;
    newRoleId: string;
    changeReason: string;
  } | null>(null);
  const [removeTarget, setRemoveTarget] = useState<{
    assignment: StaffRoleAssignment;
    member: RoleStaffSummary;
  } | null>(null);

  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const activeRolesList = useMemo(
    () => roles.filter((r) => r.status === 'active'),
    [roles],
  );

  const staffById = useMemo(() => new Map(staff.map((s) => [s.id, s])), [staff]);

  const roleAssignments = useMemo(
    () =>
      staffRoles
        .filter((a) => a.role_id === role.id)
        .map((a) => ({
          assignment: a,
          member: staffById.get(a.staff_directory_id),
          active: isAssignmentActive(a),
        }))
        .filter((x): x is { assignment: StaffRoleAssignment; member: RoleStaffSummary; active: boolean } => Boolean(x.member)),
    [staffRoles, role.id, staffById],
  );

  const activeAssignments = roleAssignments.filter((x) => x.active);
  const expiredAssignments = roleAssignments.filter((x) => !x.active);

  const handleAssign = async () => {
    setErr(null);
    if (!pickStaffId) {
      setErr('Choose a staff member to assign.');
      return;
    }
    if (temporary && !endAt) {
      setErr('Set an end date and time for temporary access.');
      return;
    }
    setBusy(true);
    try {
      await assignStaffRole({
        hospitalId,
        staffDirectoryId: pickStaffId,
        roleId: role.id,
        startAt: new Date(startAt).toISOString(),
        endAt: temporary && endAt ? new Date(endAt).toISOString() : null,
        reason: reason.trim() || (temporary ? 'Temporary role access' : 'Assigned role'),
      });
      setShowAssignForm(false);
      setPickStaffId('');
      setTemporary(false);
      setEndAt('');
      setReason('');
      await onChanged(`Assigned staff member to "${role.name}".`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to assign staff.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmChange = async () => {
    if (!changeTarget) return;
    setErr(null);
    if (!changeTarget.newRoleId || changeTarget.newRoleId === role.id) {
      setErr('Choose a different role to switch to.');
      return;
    }
    setBusy(true);
    try {
      await assignStaffRole({
        hospitalId,
        staffDirectoryId: changeTarget.member.id,
        roleId: changeTarget.newRoleId,
        oldAssignmentId: changeTarget.assignment.id,
        reason: changeTarget.changeReason.trim() || `Changed role from ${role.name}`,
      });
      const targetRoleName = roles.find((r) => r.id === changeTarget.newRoleId)?.name ?? 'new role';
      setChangeTarget(null);
      await onChanged(`Changed ${changeTarget.member.full_name} to "${targetRoleName}".`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to change role.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmRemove = async () => {
    if (!removeTarget) return;
    setErr(null);
    setBusy(true);
    try {
      await removeStaffRole(hospitalId, removeTarget.assignment.id, `Removed from ${role.name}`);
      setRemoveTarget(null);
      await onChanged(`Removed "${role.name}" from ${removeTarget.member.full_name}.`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to remove role.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[#16132b]/50 backdrop-blur-[1px]" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        className="flex h-full w-full max-w-lg flex-col bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between border-b border-[#ece9f6] px-6 py-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#582BE8]">Assigned staff</p>
            <h2 className="text-lg font-bold text-[#16132b]">{role.name}</h2>
            <p className="text-xs text-[#64748B]">{activeAssignments.length} active · {expiredAssignments.length} expired/scheduled</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-2 text-[#64748B] hover:bg-[#F8F9FD]">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto bg-[#F8F9FD] p-5">
          {err && (
            <div className="rounded-[12px] border border-[#fecaca] bg-[#fef2f2] px-4 py-2.5 text-xs font-medium text-[#DC2626]">
              {err}
            </div>
          )}

          {role.status === 'active' && (
            <div className="rounded-[12px] border border-[#e5e0f4] bg-white p-4">
              {!showAssignForm ? (
                <button
                  type="button"
                  onClick={() => setShowAssignForm(true)}
                  className="flex w-full items-center justify-center gap-2 rounded-[10px] bg-[#582BE8] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#4419C6]"
                >
                  <UserPlus className="h-4 w-4" />
                  Assign staff or temporary access
                </button>
              ) : (
                <div className="space-y-3 text-xs">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-bold text-[#16132b]">Assign to {role.name}</p>
                    <button type="button" onClick={() => setShowAssignForm(false)} className="text-[#64748B] hover:text-[#16132b]">Cancel</button>
                  </div>
                  <select
                    value={pickStaffId}
                    onChange={(e) => setPickStaffId(e.target.value)}
                    className="w-full rounded-[10px] border border-[#d7d2ea] px-3 py-2 text-sm outline-none focus:border-[#582BE8]"
                  >
                    <option value="">Select staff member…</option>
                    {staff.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.full_name} ({s.department_id ?? 'No dept'} · {s.staff_code ?? 'no ID'})
                      </option>
                    ))}
                  </select>
                  <label className="flex cursor-pointer items-center gap-2 font-semibold text-[#16132b]">
                    <input
                      type="checkbox"
                      checked={temporary}
                      onChange={(e) => setTemporary(e.target.checked)}
                      className="h-4 w-4 accent-[#582BE8]"
                    />
                    Temporary access (ends automatically without anyone acting)
                  </label>
                  {temporary && (
                    <div className="grid gap-2 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block font-semibold text-[#64748B]">Starts</label>
                        <input
                          type="datetime-local"
                          value={startAt}
                          onChange={(e) => setStartAt(e.target.value)}
                          className="w-full rounded-lg border border-[#d7d2ea] px-2.5 py-2"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block font-semibold text-[#64748B]">Ends *</label>
                        <input
                          type="datetime-local"
                          value={endAt}
                          onChange={(e) => setEndAt(e.target.value)}
                          className="w-full rounded-lg border border-[#d7d2ea] px-2.5 py-2"
                        />
                      </div>
                    </div>
                  )}
                  <input
                    type="text"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Reason (e.g. Weekend ward cover)"
                    className="w-full rounded-lg border border-[#d7d2ea] px-3 py-2"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleAssign()}
                    className="w-full rounded-[10px] bg-[#582BE8] py-2 text-sm font-semibold text-white hover:bg-[#4419C6] disabled:opacity-60"
                  >
                    {busy ? 'Assigning…' : 'Confirm assignment'}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Active members */}
          <div className="space-y-2.5">
            {activeAssignments.length === 0 ? (
              <div className="rounded-[12px] border border-[#e5e0f4] bg-white p-6 text-center text-xs text-[#64748B]">
                No staff members currently hold this role.
              </div>
            ) : (
              activeAssignments.map(({ assignment, member }) => {
                const expiredLic = role.licence_required && isLicenceExpired(member.licence_expiry_date);
                return (
                  <div key={assignment.id} className="rounded-[12px] border border-[#e5e0f4] bg-white p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-[#16132b]">{member.full_name}</p>
                        <p className="text-xs text-[#64748B]">
                          {member.department_id ?? 'No department'}
                          {member.branch_id ? ` · ${member.branch_id}` : ''}
                          {member.staff_code ? ` · ${member.staff_code}` : ''}
                        </p>
                      </div>
                      {assignment.end_at && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#EEECFE] px-2 py-0.5 text-[10px] font-semibold text-[#582BE8]">
                          <Clock className="h-3 w-3" />
                          Ends {formatDateTime(assignment.end_at)}
                        </span>
                      )}
                    </div>

                    {expiredLic && (
                      <div className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-[#fff7ed] px-2.5 py-1 text-[11px] font-semibold text-[#C2410C] ring-1 ring-[#fed7aa]">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        Licence expired ({member.licence_expiry_date?.slice(0, 10)})
                      </div>
                    )}

                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setChangeTarget({
                            assignment,
                            member,
                            newRoleId: activeRolesList.find((r) => r.id !== role.id)?.id ?? '',
                            changeReason: '',
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#d7d2ea] bg-white px-3 py-1.5 text-xs font-semibold text-[#582BE8] hover:bg-[#EEECFE]"
                      >
                        <ArrowRightLeft className="h-3.5 w-3.5" />
                        Change role
                      </button>
                      <button
                        type="button"
                        onClick={() => setRemoveTarget({ assignment, member })}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#fecaca] bg-white px-3 py-1.5 text-xs font-semibold text-[#DC2626] hover:bg-[#fef2f2]"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {expiredAssignments.length > 0 && (
            <div className="space-y-2 pt-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                Expired / future temporary access
              </p>
              {expiredAssignments.map(({ assignment, member }) => (
                <div key={assignment.id} className="flex items-center justify-between rounded-[12px] border border-[#e2e8f0] bg-white/70 px-4 py-3 text-xs text-[#64748B]">
                  <div>
                    <p className="font-semibold text-[#475569]">{member.full_name}</p>
                    <p>Ended: {formatDateTime(assignment.end_at)}</p>
                  </div>
                  <span className="rounded-full bg-[#f1f5f9] px-2 py-0.5 text-[10px] font-semibold">Inactive</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Inline sub-modal: Change role */}
        {changeTarget && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#16132b]/60 p-4" onClick={() => setChangeTarget(null)}>
            <div className="w-full max-w-md rounded-[12px] border border-[#e5e0f4] bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
              <h3 className="text-base font-bold text-[#16132b]">Change role · {changeTarget.member.full_name}</h3>
              <p className="mt-1 text-xs text-[#64748B]">Move this staff member from {role.name} to another active role.</p>
              <select
                value={changeTarget.newRoleId}
                onChange={(e) => setChangeTarget((t) => (t ? { ...t, newRoleId: e.target.value } : null))}
                className="mt-4 w-full rounded-[10px] border border-[#d7d2ea] px-3 py-2.5 text-sm outline-none focus:border-[#582BE8]"
              >
                <option value="">Choose new role…</option>
                {activeRolesList
                  .filter((r) => r.id !== role.id)
                  .map((r) => (
                    <option key={r.id} value={r.id}>{r.name}</option>
                  ))}
              </select>
              <input
                type="text"
                value={changeTarget.changeReason}
                onChange={(e) => setChangeTarget((t) => (t ? { ...t, changeReason: e.target.value } : null))}
                placeholder="Reason for role change"
                className="mt-3 w-full rounded-[10px] border border-[#d7d2ea] px-3 py-2 text-sm outline-none focus:border-[#582BE8]"
              />
              <div className="mt-5 flex justify-end gap-2">
                <button type="button" onClick={() => setChangeTarget(null)} className="rounded-[10px] border border-[#d7d2ea] px-4 py-2 text-sm font-semibold text-[#64748B]">Cancel</button>
                <button type="button" disabled={busy} onClick={() => void handleConfirmChange()} className="rounded-[10px] bg-[#582BE8] px-4 py-2 text-sm font-semibold text-white hover:bg-[#4419C6]">
                  {busy ? 'Saving…' : 'Confirm change'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Inline sub-modal: Remove assignment */}
        {removeTarget && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#16132b]/60 p-4" onClick={() => setRemoveTarget(null)}>
            <div className="w-full max-w-md rounded-[12px] border border-[#fecaca] bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
              <h3 className="text-base font-bold text-[#16132b]">Remove {role.name}?</h3>
              <p className="mt-2 text-xs text-[#64748B]">
                Remove <strong>{role.name}</strong> from <strong>{removeTarget.member.full_name}</strong>? Their other assigned roles stay active.
              </p>
              <div className="mt-5 flex justify-end gap-2">
                <button type="button" onClick={() => setRemoveTarget(null)} className="rounded-[10px] border border-[#d7d2ea] px-4 py-2 text-sm font-semibold text-[#64748B]">Cancel</button>
                <button type="button" disabled={busy} onClick={() => void handleConfirmRemove()} className="rounded-[10px] bg-[#DC2626] px-4 py-2 text-sm font-semibold text-white hover:bg-[#b91c1c]">
                  {busy ? 'Removing…' : 'Remove role'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ───────────────────── 4. DISABLE / ENABLE ROLE MODAL ───────────────────── */
export function DisableRoleModal({
  hospitalId,
  role,
  activeStaffCount,
  onClose,
  onDone,
}: {
  hospitalId: string;
  role: RoleRecord;
  activeStaffCount: number;
  onClose: () => void;
  onDone: (msg: string) => void;
}) {
  const disabling = role.status === 'active';
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const blocked = disabling && (role.is_core || activeStaffCount > 0);

  const submit = async () => {
    setErr(null);
    if (disabling && reason.trim().length < 5) {
      setErr('Please enter a short reason (at least 5 characters).');
      return;
    }
    setBusy(true);
    try {
      if (disabling) {
        await disableRole(hospitalId, role.id, reason.trim());
        onDone(`Role "${role.name}" disabled.`);
      } else {
        await enableRole(hospitalId, role.id, reason.trim() || 'Re-enabled role');
        onDone(`Role "${role.name}" is active again.`);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Action failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#16132b]/55 p-4 backdrop-blur-[2px]" onClick={onClose}>
      <div className="w-full max-w-md rounded-[12px] border border-[#e5e0f4] bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-3">
          <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${blocked ? 'bg-[#fff7ed] text-[#C2410C]' : 'bg-[#EEECFE] text-[#582BE8]'}`}>
            {blocked ? <Lock className="h-5 w-5" /> : <AlertTriangle className="h-5 w-5" />}
          </div>
          <div>
            <h3 className="text-base font-bold text-[#16132b]">
              {disabling ? `Disable "${role.name}"?` : `Re-enable "${role.name}"?`}
            </h3>
            <p className="mt-1 text-xs text-[#64748B]">
              {role.is_core && disabling
                ? 'Core roles cannot be disabled.'
                : activeStaffCount > 0 && disabling
                  ? `Blocked: ${activeStaffCount} active staff member(s) still hold this role. Reassign them in View staff first.`
                  : disabling
                    ? 'A disabled role stays in history but cannot be assigned to new staff.'
                    : 'Re-enabling makes this role available to assign again.'}
            </p>
          </div>
        </div>

        {!blocked && (
          <textarea
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={disabling ? 'Why is this role being disabled? (required)' : 'Note for re-enabling (optional)'}
            className="mt-4 w-full rounded-[10px] border border-[#d7d2ea] px-3.5 py-2.5 text-sm outline-none focus:border-[#582BE8]"
          />
        )}
        {err && <p className="mt-2 text-xs font-medium text-[#DC2626]">{err}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-[10px] border border-[#d7d2ea] px-4 py-2 text-sm font-semibold text-[#64748B]">
            Cancel
          </button>
          {!blocked && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void submit()}
              className={`rounded-[10px] px-4 py-2 text-sm font-semibold text-white ${
                disabling ? 'bg-[#C2410C] hover:bg-[#9a3412]' : 'bg-[#15803D] hover:bg-[#166534]'
              }`}
            >
              {busy ? 'Saving…' : disabling ? 'Disable role' : 'Re-enable role'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/* ───────────────────── 5. DELETE ROLE MODAL (Type exact role name) ───────────────────── */
export function DeleteRoleModal({
  hospitalId,
  role,
  totalStaffCount,
  onClose,
  onDone,
}: {
  hospitalId: string;
  role: RoleRecord;
  totalStaffCount: number;
  onClose: () => void;
  onDone: (msg: string) => void;
}) {
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const blocked = role.is_core || totalStaffCount > 0;
  const matches = typed.trim() === role.name;

  const submit = async () => {
    if (!matches || blocked) return;
    setBusy(true);
    setErr(null);
    try {
      await deleteRole(hospitalId, role.id, typed.trim());
      onDone(`Custom role "${role.name}" deleted.`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Delete failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#16132b]/55 p-4 backdrop-blur-[2px]" onClick={onClose}>
      <div className="w-full max-w-md rounded-[12px] border border-[#fecaca] bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#fef2f2] text-[#DC2626]">
            <Trash2 className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-[#16132b]">Delete "{role.name}"?</h3>
            <p className="mt-1 text-xs text-[#64748B]">
              {role.is_core
                ? 'Core roles cannot be deleted.'
                : totalStaffCount > 0
                  ? `Only unused custom roles can be deleted. This role has ${totalStaffCount} historical or active assignment(s) — disable it instead.`
                  : `This permanently deletes the unused custom role. Type "${role.name}" below to confirm.`}
            </p>
          </div>
        </div>

        {!blocked && (
          <input
            type="text"
            autoFocus
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder={`Type ${role.name}`}
            className="mt-4 w-full rounded-[10px] border border-[#d7d2ea] px-3.5 py-2.5 text-sm outline-none focus:border-[#DC2626]"
          />
        )}
        {err && <p className="mt-2 text-xs font-medium text-[#DC2626]">{err}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-[10px] border border-[#d7d2ea] px-4 py-2 text-sm font-semibold text-[#64748B]">
            Cancel
          </button>
          {!blocked && (
            <button
              type="button"
              disabled={!matches || busy}
              onClick={() => void submit()}
              className="rounded-[10px] bg-[#DC2626] px-4 py-2 text-sm font-semibold text-white hover:bg-[#b91c1c] disabled:opacity-45"
            >
              {busy ? 'Deleting…' : 'Delete role'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/* ───────────────────── 6. EXPORT ROLES MODAL (Excel/CSV or PDF — audited!) ───────────────────── */
export function ExportRolesModal({
  hospitalId,
  hospitalName,
  roles,
  allRolePermissions,
  staffCountByRole,
  onClose,
  onExported,
}: {
  hospitalId: string;
  hospitalName: string;
  roles: RoleRecord[];
  allRolePermissions: RolePermissionRecord[];
  staffCountByRole: Map<string, number>;
  onClose: () => void;
  onExported: (msg: string) => void;
}) {
  const [format, setFormat] = useState<'excel_csv' | 'pdf'>('excel_csv');
  const [busy, setBusy] = useState(false);

  const runExport = async () => {
    setBusy(true);
    try {
      await logRolesExport(hospitalId, format, roles.length);

      if (format === 'excel_csv') {
        const headers = ['Role Name', 'Type', 'Group', 'Status', 'Data Reach', 'Licence Required', 'Active Staff', 'Permissions Count', 'Version', 'Description'];
        const csvRows = roles.map((r) => {
          const permCount = allRolePermissions.filter((rp) => rp.role_id === r.id && rp.is_active).length;
          return [
            r.name,
            r.is_core ? 'Core' : 'Custom',
            r.role_group,
            r.status,
            DATA_REACH_LABELS[r.data_reach],
            r.licence_required ? 'Yes' : 'No',
            String(staffCountByRole.get(r.id) ?? 0),
            String(permCount),
            String(r.version),
            r.description,
          ]
            .map((v) => `"${String(v).replace(/"/g, '""')}"`)
            .join(',');
        });
        // UTF-8 BOM so Microsoft Excel renders correctly
        const blob = new Blob([`\uFEFF${headers.join(',')}\n${csvRows.join('\n')}`], {
          type: 'text/csv;charset=utf-8;',
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `curanet-roles-${new Date().toISOString().slice(0, 10)}.csv`;
        a.click();
        URL.revokeObjectURL(url);
      } else {
        const win = window.open('', '_blank', 'width=960,height=700');
        if (win) {
          const htmlRows = roles
            .map((r) => {
              const permCount = allRolePermissions.filter((rp) => rp.role_id === r.id && rp.is_active).length;
              return `<tr>
                <td><strong>${r.name}</strong></td>
                <td>${r.is_core ? 'Core' : 'Custom'}</td>
                <td>${r.role_group}</td>
                <td>${r.status}</td>
                <td>${DATA_REACH_LABELS[r.data_reach]}</td>
                <td>${r.licence_required ? 'Yes' : 'No'}</td>
                <td>${staffCountByRole.get(r.id) ?? 0}</td>
                <td>${permCount}</td>
              </tr>`;
            })
            .join('');
          win.document.write(`<!doctype html><html><head><title>Roles Report — ${hospitalName}</title>
            <style>body{font-family:Inter,system-ui,sans-serif;padding:28px;color:#16132b}
            h1{font-size:20px;margin:0}p{font-size:12px;color:#64748B;margin:4px 0 18px}
            table{width:100%;border-collapse:collapse;font-size:12px}
            th,td{border:1px solid #e2e8f0;padding:8px 10px;text-align:left}
            th{background:#F8F9FD;font-weight:700}</style></head><body>
            <h1>${hospitalName} — Roles &amp; Permissions</h1>
            <p>Exported ${new Date().toLocaleString()} · ${roles.length} roles · Recorded in CuraNet Audit Log</p>
            <table><thead><tr><th>Role</th><th>Type</th><th>Group</th><th>Status</th><th>Data Reach</th><th>Licence</th><th>Staff</th><th>Permissions</th></tr></thead>
            <tbody>${htmlRows}</tbody></table></body></html>`);
          win.document.close();
          win.focus();
          win.print();
        } else {
          window.print();
        }
      }

      onExported(`Exported ${roles.length} roles (${format === 'excel_csv' ? 'Excel' : 'PDF'}). Recorded in the audit log.`);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#16132b]/55 p-4 backdrop-blur-[2px]" onClick={onClose}>
      <div className="w-full max-w-md rounded-[12px] border border-[#e5e0f4] bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-[#16132b]">Export roles ({roles.length})</h3>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-[#64748B] hover:bg-[#F8F9FD]">
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="mt-1 text-xs text-[#64748B]">Every export is recorded permanently in the CuraNet audit log.</p>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setFormat('excel_csv')}
            className={`flex flex-col items-center gap-2 rounded-[12px] border p-4 text-xs font-semibold transition ${
              format === 'excel_csv'
                ? 'border-[#582BE8] bg-[#EEECFE] text-[#582BE8]'
                : 'border-[#d7d2ea] text-[#64748B] hover:bg-[#F8F9FD]'
            }`}
          >
            <FileSpreadsheet className="h-5 w-5" />
            Excel (CSV)
          </button>
          <button
            type="button"
            onClick={() => setFormat('pdf')}
            className={`flex flex-col items-center gap-2 rounded-[12px] border p-4 text-xs font-semibold transition ${
              format === 'pdf'
                ? 'border-[#582BE8] bg-[#EEECFE] text-[#582BE8]'
                : 'border-[#d7d2ea] text-[#64748B] hover:bg-[#F8F9FD]'
            }`}
          >
            <Printer className="h-5 w-5" />
            PDF (Print)
          </button>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-[10px] border border-[#d7d2ea] px-4 py-2 text-sm font-semibold text-[#64748B]">Cancel</button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void runExport()}
            className="inline-flex items-center gap-2 rounded-[10px] bg-[#582BE8] px-4 py-2 text-sm font-semibold text-white hover:bg-[#4419C6] disabled:opacity-60"
          >
            <Download className="h-4 w-4" />
            {busy ? 'Exporting…' : 'Export'}
          </button>
        </div>
      </div>
    </div>
  );
}
