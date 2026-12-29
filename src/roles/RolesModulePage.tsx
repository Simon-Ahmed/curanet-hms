import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Eye,
  GitCompare,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { FALLBACK_MODULE_CATALOGUE } from '../lib/modules/catalogue';
import type { HmsPageProps } from '../hms/HmsPages';
import {
  DATA_REACH_LABELS,
  ROLE_GROUPS,
  isAssignmentActive,
  isLicenceExpired,
  type RoleRecord,
} from './types';
import { loadRolesWorkspace, type RolesWorkspaceData } from './rolesApi';
import RoleWizardModal from './RoleWizardModal';
import {
  CompareRolesModal,
  DeleteRoleModal,
  DisableRoleModal,
  ExportRolesModal,
  RoleDetailsModal,
  ViewStaffDrawer,
} from './RolesOverlays';

const ROWS_PER_PAGE = 25;

export default function RolesModulePage({
  hospital,
  config,
  catalogue,
}: HmsPageProps) {
  const cat = catalogue ?? FALLBACK_MODULE_CATALOGUE;
  const hospitalName = config.identity?.officialName || hospital.hospital_name;
  const enabledModuleIds = useMemo(() => {
    const core = cat.filter((m) => m.is_core).map((m) => m.id);
    return new Set([...core, ...(config.services?.selected ?? [])]);
  }, [cat, config.services?.selected]);

  const [data, setData] = useState<RolesWorkspaceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [tabFilter, setTabFilter] = useState<'all' | 'core' | 'custom'>('all');
  const [groupFilter, setGroupFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'disabled'>('all');
  const [page, setPage] = useState(1);

  const [selectedRowId, setSelectedRowId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Overlays
  const [wizard, setWizard] = useState<{ mode: 'create' | 'edit' | 'duplicate'; role?: RoleRecord } | null>(null);
  const [detailsRole, setDetailsRole] = useState<RoleRecord | null>(null);
  const [staffDrawerRole, setStaffDrawerRole] = useState<RoleRecord | null>(null);
  const [disableTarget, setDisableTarget] = useState<RoleRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<RoleRecord | null>(null);
  const [showCompare, setShowCompare] = useState(false);
  const [showExport, setShowExport] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const ws = await loadRolesWorkspace(hospital.id);
      setData(ws);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Couldn't load roles.");
    } finally {
      setLoading(false);
    }
  }, [hospital.id]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  const showSuccess = (text: string) => setToast({ kind: 'ok', text });

  const roles = data?.roles ?? [];
  const permissions = data?.permissions ?? [];
  const rolePermissions = data?.rolePermissions ?? [];
  const staffRoles = data?.staffRoles ?? [];
  const staff = data?.staff ?? [];
  const roleHistory = data?.roleHistory ?? [];

  const staffById = useMemo(() => new Map(staff.map((s) => [s.id, s])), [staff]);

  const { activeStaffByRole, totalStaffByRole, expiredLicByRole } = useMemo(() => {
    const activeMap = new Map<string, Set<string>>();
    const totalMap = new Map<string, Set<string>>();
    const expiredMap = new Map<string, number>();
    const roleMap = new Map(roles.map((r) => [r.id, r]));

    for (const a of staffRoles) {
      if (!totalMap.has(a.role_id)) totalMap.set(a.role_id, new Set());
      totalMap.get(a.role_id)!.add(a.staff_directory_id);
      if (isAssignmentActive(a)) {
        if (!activeMap.has(a.role_id)) activeMap.set(a.role_id, new Set());
        activeMap.get(a.role_id)!.add(a.staff_directory_id);
      }
    }

    for (const [roleId, ids] of activeMap.entries()) {
      const r = roleMap.get(roleId);
      if (!r?.licence_required) continue;
      let count = 0;
      for (const sid of ids) {
        if (isLicenceExpired(staffById.get(sid)?.licence_expiry_date)) count++;
      }
      expiredMap.set(roleId, count);
    }

    const activeCounts = new Map<string, number>();
    const totalCounts = new Map<string, number>();
    for (const [k, s] of activeMap) activeCounts.set(k, s.size);
    for (const [k, s] of totalMap) totalCounts.set(k, s.size);
    return { activeStaffByRole: activeCounts, totalStaffByRole: totalCounts, expiredLicByRole: expiredMap };
  }, [roles, staffRoles, staffById]);

  const customRolesCount = useMemo(() => roles.filter((r) => !r.is_core).length, [roles]);

  const filteredRoles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return roles.filter((r) => {
      if (tabFilter === 'core' && !r.is_core) return false;
      if (tabFilter === 'custom' && r.is_core) return false;
      if (groupFilter && r.role_group !== groupFilter) return false;
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (q) {
        const hit =
          r.name.toLowerCase().includes(q) ||
          r.description.toLowerCase().includes(q) ||
          r.role_group.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [roles, tabFilter, groupFilter, statusFilter, search]);

  const totalPages = Math.max(1, Math.ceil(filteredRoles.length / ROWS_PER_PAGE));
  const safePage = Math.min(page, totalPages);
  const pageRows = filteredRoles.slice((safePage - 1) * ROWS_PER_PAGE, safePage * ROWS_PER_PAGE);

  const permCountsByRole = useMemo(() => {
    const active = new Map<string, number>();
    const inactive = new Map<string, number>();
    for (const rp of rolePermissions) {
      if (rp.is_active) active.set(rp.role_id, (active.get(rp.role_id) ?? 0) + 1);
      else inactive.set(rp.role_id, (inactive.get(rp.role_id) ?? 0) + 1);
    }
    return { active, inactive };
  }, [rolePermissions]);

  const totalExpiredLicenceFlags = useMemo(() => {
    let sum = 0;
    for (const c of expiredLicByRole.values()) sum += c;
    return sum;
  }, [expiredLicByRole]);

  // Error State ("Couldn't load roles" with Retry)
  if (loadError && !data) {
    return (
      <div className="min-h-[60vh] rounded-[12px] bg-[#F8F9FD] p-6 font-[Inter,sans-serif]">
        <div className="mx-auto max-w-lg rounded-[12px] border border-[#fecaca] bg-white p-8 text-center shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#fef2f2] text-[#DC2626]">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-lg font-bold text-[#16132b]">Couldn’t load roles</h2>
          <p className="mt-1 text-xs text-[#64748B]">{loadError}</p>
          <button
            type="button"
            onClick={() => void refresh()}
            className="mt-5 inline-flex items-center gap-2 rounded-[10px] bg-[#582BE8] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#4419C6]"
          >
            <RotateCcw className="h-4 w-4" />
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="-m-5 min-h-[calc(100vh-61px)] bg-[#F8F9FD] p-5 font-[Inter,sans-serif] sm:-m-8 sm:p-8 lg:-mx-10 lg:px-10">
      <div className="mx-auto max-w-[1440px] space-y-5">
        {/* Toast */}
        {toast && (
          <div
            className={`flex items-center justify-between gap-3 rounded-[12px] border px-4 py-3 text-sm font-medium shadow-sm ${
              toast.kind === 'ok'
                ? 'border-[#bbf7d0] bg-[#f0fdf4] text-[#15803D]'
                : 'border-[#fecaca] bg-[#fef2f2] text-[#DC2626]'
            }`}
          >
            <div className="flex items-center gap-2">
              {toast.kind === 'ok' ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertTriangle className="h-4 w-4 shrink-0" />}
              <span>{toast.text}</span>
            </div>
            <button type="button" onClick={() => setToast(null)} className="rounded p-0.5 hover:bg-black/5">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Top Header Card */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-[12px] border border-[#e5e0f4] bg-white px-6 py-5 shadow-xs">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] bg-[#EEECFE] text-[#582BE8]">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-[#16132b]">Roles and permissions</h1>
              <p className="mt-0.5 text-xs text-[#64748B]">
                Define who can view, create, edit, approve, or export across {hospitalName}. Changes apply immediately.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={roles.length < 2}
              onClick={() => setShowCompare(true)}
              className="inline-flex items-center gap-2 rounded-[10px] border border-[#d7d2ea] bg-white px-4 py-2.5 text-sm font-semibold text-[#16132b] transition hover:bg-[#EEECFE] hover:text-[#582BE8] disabled:opacity-50"
            >
              <GitCompare className="h-4 w-4" />
              Compare roles
            </button>
            <button
              type="button"
              disabled={filteredRoles.length === 0}
              onClick={() => setShowExport(true)}
              className="inline-flex items-center gap-2 rounded-[10px] border border-[#d7d2ea] bg-white px-4 py-2.5 text-sm font-semibold text-[#16132b] transition hover:bg-[#F8F9FD] disabled:opacity-50"
            >
              <Download className="h-4 w-4" />
              Export
            </button>
            <button
              type="button"
              onClick={() => setWizard({ mode: 'create' })}
              className="inline-flex items-center gap-2 rounded-[10px] bg-[#582BE8] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#4419C6]"
            >
              <Plus className="h-4 w-4" />
              Create role
            </button>
          </div>
        </div>

        {/* Summary Strip */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-[12px] border border-[#e5e0f4] bg-white px-5 py-4">
            <p className="text-xs font-medium text-[#64748B]">Total roles</p>
            <p className="mt-1 text-2xl font-bold text-[#16132b]">{roles.length}</p>
          </div>
          <div className="rounded-[12px] border border-[#e5e0f4] bg-white px-5 py-4">
            <p className="text-xs font-medium text-[#64748B]">Core roles</p>
            <p className="mt-1 text-2xl font-bold text-[#582BE8]">{roles.filter((r) => r.is_core).length}</p>
          </div>
          <div className="rounded-[12px] border border-[#e5e0f4] bg-white px-5 py-4">
            <p className="text-xs font-medium text-[#64748B]">Custom roles</p>
            <p className="mt-1 text-2xl font-bold text-[#15803D]">{customRolesCount}</p>
          </div>
          <div className="rounded-[12px] border border-[#e5e0f4] bg-white px-5 py-4">
            <p className="text-xs font-medium text-[#64748B]">Expired licence warnings</p>
            <p className={`mt-1 text-2xl font-bold ${totalExpiredLicenceFlags > 0 ? 'text-[#C2410C]' : 'text-[#16132b]'}`}>
              {totalExpiredLicenceFlags}
            </p>
          </div>
        </div>

        {/* Filter Bar + Table Card */}
        <div className="overflow-hidden rounded-[12px] border border-[#e5e0f4] bg-white shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#ece9f6] px-5 py-4">
            <div className="flex flex-wrap items-center gap-2">
              {([
                ['all', `All (${roles.length})`],
                ['core', `Core (${roles.filter((r) => r.is_core).length})`],
                ['custom', `Custom (${customRolesCount})`],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setTabFilter(key);
                    setPage(1);
                  }}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                    tabFilter === key
                      ? 'bg-[#582BE8] text-white'
                      : 'bg-[#F8F9FD] text-[#64748B] hover:bg-[#EEECFE] hover:text-[#582BE8]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-[#64748B]" />
                <input
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search roles…"
                  className="w-52 rounded-[10px] border border-[#d7d2ea] bg-[#F8F9FD] py-2 pr-3 pl-9 text-xs outline-none focus:border-[#582BE8]"
                />
              </div>
              <select
                value={groupFilter}
                onChange={(e) => {
                  setGroupFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter by group"
                className="rounded-[10px] border border-[#d7d2ea] bg-white px-3 py-2 text-xs font-medium text-[#16132b] outline-none focus:border-[#582BE8]"
              >
                <option value="">All groups</option>
                {ROLE_GROUPS.map((g) => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </select>
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as 'all' | 'active' | 'disabled');
                  setPage(1);
                }}
                aria-label="Filter by status"
                className="rounded-[10px] border border-[#d7d2ea] bg-white px-3 py-2 text-xs font-medium text-[#16132b] outline-none focus:border-[#582BE8]"
              >
                <option value="all">All statuses</option>
                <option value="active">Active</option>
                <option value="disabled">Disabled</option>
              </select>
              <button
                type="button"
                onClick={() => void refresh()}
                title="Refresh roles"
                className="rounded-[10px] border border-[#d7d2ea] p-2 text-[#64748B] hover:bg-[#F8F9FD] hover:text-[#582BE8]"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {loading && !data ? (
            <div className="flex flex-col items-center justify-center gap-2 py-20 text-xs text-[#64748B]">
              <div className="h-7 w-7 animate-spin rounded-full border-2 border-[#582BE8] border-t-transparent" />
              Loading roles…
            </div>
          ) : tabFilter === 'custom' && customRolesCount === 0 ? (
            /* Exact Empty State for Custom Roles */
            <div className="px-6 py-16 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#EEECFE] text-[#582BE8]">
                <ShieldCheck className="h-6 w-6" />
              </div>
              <h3 className="mt-4 text-base font-bold text-[#16132b]">No custom roles yet</h3>
              <p className="mt-1 text-xs text-[#64748B]">
                Create specialized roles such as Triage Lead, Senior Lab Tech, or Records Officer.
              </p>
              <button
                type="button"
                onClick={() => setWizard({ mode: 'create' })}
                className="mt-4 inline-flex items-center gap-2 rounded-[10px] bg-[#582BE8] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#4419C6]"
              >
                <Plus className="h-4 w-4" />
                Create role
              </button>
            </div>
          ) : pageRows.length === 0 ? (
            <div className="px-6 py-14 text-center text-sm text-[#64748B]">
              No roles match your current search or filter.
            </div>
          ) : (
            <div className="max-h-[65vh] overflow-auto">
              <table className="w-full min-w-[960px] border-collapse text-left text-sm">
                <thead className="sticky top-0 z-10 border-b border-[#ece9f6] bg-[#F8F9FD] text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                  <tr>
                    <th className="px-5 py-3.5">Role</th>
                    <th className="px-4 py-3.5">Group</th>
                    <th className="px-4 py-3.5">Data reach</th>
                    <th className="px-4 py-3.5">Permissions</th>
                    <th className="px-4 py-3.5">Staff</th>
                    <th className="px-4 py-3.5">Status</th>
                    <th className="px-5 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f2effa]">
                  {pageRows.map((role) => {
                    const selected = selectedRowId === role.id;
                    const activeStaff = activeStaffByRole.get(role.id) ?? 0;
                    const totalStaff = totalStaffByRole.get(role.id) ?? 0;
                    const expiredCnt = expiredLicByRole.get(role.id) ?? 0;
                    const activePerms = permCountsByRole.active.get(role.id) ?? 0;
                    const inactivePerms = permCountsByRole.inactive.get(role.id) ?? 0;

                    return (
                      <tr
                        key={role.id}
                        onClick={() => setSelectedRowId(role.id)}
                        className={`h-[56px] cursor-pointer transition ${
                          selected ? 'bg-[#EEECFE]' : 'bg-white hover:bg-[#F8F9FD]'
                        }`}
                      >
                        <td className="px-5 py-2">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-[#16132b]">{role.name}</span>
                            {role.is_core ? (
                              <span className="rounded-full bg-[#EEECFE] px-2 py-0.5 text-[10px] font-semibold text-[#582BE8]">Core</span>
                            ) : (
                              <span className="rounded-full bg-[#f0fdf4] px-2 py-0.5 text-[10px] font-semibold text-[#15803D]">Custom</span>
                            )}
                            {role.licence_required && (
                              <span className="rounded-full bg-[#f8fafc] px-2 py-0.5 text-[10px] font-semibold text-[#64748B] ring-1 ring-[#e2e8f0]">
                                Licence
                              </span>
                            )}
                          </div>
                          <p className="max-w-xs truncate text-xs text-[#64748B]">{role.description}</p>
                        </td>
                        <td className="px-4 text-xs font-medium text-[#334155]">{role.role_group}</td>
                        <td className="px-4 text-xs font-medium text-[#334155]">{DATA_REACH_LABELS[role.data_reach]}</td>
                        <td className="px-4 text-xs">
                          <span className="font-semibold text-[#16132b]">{activePerms} active</span>
                          {inactivePerms > 0 && (
                            <span className="ml-1.5 text-[11px] font-medium text-[#C2410C]">
                              ({inactivePerms} off)
                            </span>
                          )}
                        </td>
                        <td className="px-4 text-xs">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setStaffDrawerRole(role);
                            }}
                            className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 font-semibold text-[#582BE8] hover:bg-[#EEECFE]"
                          >
                            <Users className="h-3.5 w-3.5" />
                            {activeStaff}
                          </button>
                          {expiredCnt > 0 && (
                            <span
                              title={`${expiredCnt} staff member(s) have an expired licence`}
                              className="ml-1 inline-flex items-center gap-0.5 rounded-full bg-[#fff7ed] px-1.5 py-0.5 text-[10px] font-semibold text-[#C2410C]"
                            >
                              <AlertTriangle className="h-3 w-3" /> {expiredCnt}
                            </span>
                          )}
                        </td>
                        <td className="px-4 text-xs">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                              role.status === 'active'
                                ? 'bg-[#dcfce7] text-[#15803D]'
                                : 'bg-[#f1f5f9] text-[#64748B]'
                            }`}
                          >
                            {role.status === 'active' ? 'Active' : 'Disabled'}
                          </span>
                        </td>
                        <td className="px-5">
                          <div
                            className="flex items-center justify-end gap-1"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              title="View role details"
                              onClick={() => setDetailsRole(role)}
                              className="rounded-lg p-1.5 text-[#64748B] hover:bg-[#EEECFE] hover:text-[#582BE8]"
                            >
                              <Eye className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              title="Edit role"
                              onClick={() => setWizard({ mode: 'edit', role })}
                              className="rounded-lg p-1.5 text-[#64748B] hover:bg-[#EEECFE] hover:text-[#582BE8]"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              title={`Duplicate as "Copy of ${role.name}"`}
                              onClick={() => setWizard({ mode: 'duplicate', role })}
                              className="rounded-lg p-1.5 text-[#64748B] hover:bg-[#EEECFE] hover:text-[#582BE8]"
                            >
                              <Copy className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              title="View assigned staff"
                              onClick={() => setStaffDrawerRole(role)}
                              className="rounded-lg p-1.5 text-[#64748B] hover:bg-[#EEECFE] hover:text-[#582BE8]"
                            >
                              <Users className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              title={role.status === 'active' ? 'Disable role' : 'Re-enable role'}
                              onClick={() => setDisableTarget(role)}
                              className={`rounded-lg p-1.5 ${
                                role.status === 'active'
                                  ? 'text-[#64748B] hover:bg-[#fff7ed] hover:text-[#C2410C]'
                                  : 'text-[#15803D] hover:bg-[#f0fdf4]'
                              }`}
                            >
                              {role.status === 'active' ? <Ban className="h-4 w-4" /> : <RotateCcw className="h-4 w-4" />}
                            </button>
                            <button
                              type="button"
                              title={
                                role.is_core
                                  ? 'Core roles cannot be deleted'
                                  : totalStaff > 0
                                    ? 'Only unused custom roles can be deleted'
                                    : 'Delete custom role'
                              }
                              onClick={() => setDeleteTarget(role)}
                              className="rounded-lg p-1.5 text-[#64748B] hover:bg-[#fef2f2] hover:text-[#DC2626]"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Prompt when viewing All with 0 custom roles */}
          {!loading && data && tabFilter === 'all' && customRolesCount === 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#ece9f6] bg-[#F8F9FD] px-5 py-3.5 text-xs">
              <span className="font-medium text-[#64748B]">
                No custom roles yet. The 7 core hospital roles are active above.
              </span>
              <button
                type="button"
                onClick={() => setWizard({ mode: 'create' })}
                className="inline-flex items-center gap-1.5 font-semibold text-[#582BE8] hover:text-[#4419C6]"
              >
                <Plus className="h-3.5 w-3.5" /> Create custom role
              </button>
            </div>
          )}

          {/* Pagination (25 rows per page) */}
          {filteredRoles.length > ROWS_PER_PAGE && (
            <div className="flex items-center justify-between border-t border-[#ece9f6] bg-white px-5 py-3 text-xs text-[#64748B]">
              <span>
                Showing {(safePage - 1) * ROWS_PER_PAGE + 1}–{Math.min(safePage * ROWS_PER_PAGE, filteredRoles.length)} of {filteredRoles.length} roles (25 per page)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="rounded-lg border border-[#d7d2ea] p-1.5 hover:bg-[#F8F9FD] disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="font-semibold text-[#16132b]">Page {safePage} of {totalPages}</span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="rounded-lg border border-[#d7d2ea] p-1.5 hover:bg-[#F8F9FD] disabled:opacity-40"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Overlays */}
      {wizard && (
        <RoleWizardModal
          mode={wizard.mode}
          hospitalId={hospital.id}
          sourceRole={wizard.role}
          existingRoles={roles}
          permissionsCatalog={permissions}
          allRolePermissions={rolePermissions}
          staffRoles={staffRoles}
          staff={staff}
          catalogue={cat}
          enabledModuleIds={enabledModuleIds}
          onClose={() => setWizard(null)}
          onReloadRequired={() => {
            setWizard(null);
            void refresh();
            setToast({ kind: 'ok', text: 'Reloaded latest roles. Re-open the role to make your edit.' });
          }}
          onSaved={(msg, saved) => {
            setWizard(null);
            setSelectedRowId(saved.id);
            showSuccess(msg);
            void refresh();
          }}
        />
      )}

      {detailsRole && (
        <RoleDetailsModal
          role={detailsRole}
          permissionsCatalog={permissions}
          rolePermissions={rolePermissions}
          history={roleHistory}
          staffCount={activeStaffByRole.get(detailsRole.id) ?? 0}
          expiredLicenceCount={expiredLicByRole.get(detailsRole.id) ?? 0}
          catalogue={cat}
          onClose={() => setDetailsRole(null)}
          onEdit={() => {
            const target = detailsRole;
            setDetailsRole(null);
            setWizard({ mode: 'edit', role: target });
          }}
          onViewStaff={() => {
            const target = detailsRole;
            setDetailsRole(null);
            setStaffDrawerRole(target);
          }}
        />
      )}

      {staffDrawerRole && (
        <ViewStaffDrawer
          hospitalId={hospital.id}
          role={staffDrawerRole}
          roles={roles}
          staff={staff}
          staffRoles={staffRoles}
          onClose={() => setStaffDrawerRole(null)}
          onChanged={async (msg) => {
            showSuccess(msg);
            await refresh();
          }}
        />
      )}

      {showCompare && (
        <CompareRolesModal
          roles={roles}
          permissionsCatalog={permissions}
          allRolePermissions={rolePermissions}
          catalogue={cat}
          onClose={() => setShowCompare(false)}
        />
      )}

      {disableTarget && (
        <DisableRoleModal
          hospitalId={hospital.id}
          role={disableTarget}
          activeStaffCount={activeStaffByRole.get(disableTarget.id) ?? 0}
          onClose={() => setDisableTarget(null)}
          onDone={(msg) => {
            setDisableTarget(null);
            showSuccess(msg);
            void refresh();
          }}
        />
      )}

      {deleteTarget && (
        <DeleteRoleModal
          hospitalId={hospital.id}
          role={deleteTarget}
          totalStaffCount={totalStaffByRole.get(deleteTarget.id) ?? 0}
          onClose={() => setDeleteTarget(null)}
          onDone={(msg) => {
            setDeleteTarget(null);
            showSuccess(msg);
            void refresh();
          }}
        />
      )}

      {showExport && (
        <ExportRolesModal
          hospitalId={hospital.id}
          hospitalName={hospitalName}
          roles={filteredRoles}
          allRolePermissions={rolePermissions}
          staffCountByRole={activeStaffByRole}
          onClose={() => setShowExport(false)}
          onExported={showSuccess}
        />
      )}
    </div>
  );
}
