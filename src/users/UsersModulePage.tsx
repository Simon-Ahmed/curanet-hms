import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  Eye,
  LayoutGrid,
  List,
  MoreVertical,
  Pencil,
  RefreshCw,
  Search,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import { FALLBACK_MODULE_CATALOGUE } from '../lib/modules/catalogue';
import { resolveRoleLabel } from '../hms/configEngine';
import type { HmsPageProps } from '../hms/HmsPages';
import { ConfirmDialog } from '../nurse/ClinicalUi';
import AddStaffWizard from './AddStaffWizard';
import { ExportStaffModal, ImportStaffModal } from './ImportExportModals';
import StaffProfilePage from './StaffProfilePage';
import {
  getLicenceHealth,
  STATUS_META,
  type SeatQuota,
  type StaffProfile,
} from './types';
import {
  bulkStaffAction,
  cancelInvite,
  deactivateMemberV2,
  deleteDraftStaff,
  listStaff,
  reactivateMember,
  sendOrResendInvite,
  sendPasswordReset,
  suspendMember,
} from './usersApi';

export default function UsersModulePage({
  hospital,
  config,
  activeRole,
  catalogue,
  effectivePermissions,
  currentUserId,
  liveLogoUrl,
  liveBrandColor,
}: HmsPageProps) {
  const roles = config.roles?.templates ?? [];
  const depts = config.organization?.departments ?? [];
  const branches = config.organization?.branches ?? [];
  const cat = catalogue ?? FALLBACK_MODULE_CATALOGUE;
  const hospitalName = config.identity?.officialName || hospital.hospital_name;
  const hospitalPhone = config.identity?.mainPhone || hospital.hospital_phone;
  const hospitalAddress = config.identity?.address || `${hospital.city}, ${hospital.region}`;

  const isAdmin = activeRole?.id === 'hospital_admin' || Boolean(effectivePermissions?.staff_roles?.create);
  const isHr = Boolean(activeRole?.id?.toLowerCase().includes('hr'));
  const canManage = isAdmin || isHr;

  const [staff, setStaff] = useState<StaffProfile[]>([]);
  const [quota, setQuota] = useState<SeatQuota | null>(null);
  const [alerts, setAlerts] = useState({ expiringLicences: 0, endingContracts: 0, pendingInvites: 0 });
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');
  const [search, setSearch] = useState('');
  const [cardFilter, setCardFilter] = useState<'all' | 'active' | 'invited' | 'suspended' | 'expiring'>('all');
  const [roleFilter, setRoleFilter] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [branchFilter, setBranchFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [empFilter, setEmpFilter] = useState('');
  const [licFilter, setLicFilter] = useState('');

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [profileId, setProfileId] = useState<string | null>(null);
  const [wizardTarget, setWizardTarget] = useState<'new' | StaffProfile | null>(null);
  const [showImport, setShowImport] = useState(false);
  const [showExport, setShowExport] = useState(false);

  // Reason modals (Suspend / Deactivate)
  const [actionModal, setActionModal] = useState<{ kind: 'suspend' | 'deactivate'; row: StaffProfile } | null>(null);
  const [actionReason, setActionReason] = useState('');
  const [actionDate, setActionDate] = useState(new Date().toISOString().slice(0, 10));
  const [bulkDept, setBulkDept] = useState(depts[0]?.name ?? '');
  const [confirmDialog, setConfirmDialog] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    danger?: boolean;
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string; copyText?: string; detailLabel?: string; detailValue?: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadErr(null);
    try {
      const res = await listStaff(hospital.id, {
        canSeeSensitive: canManage,
        userId: currentUserId,
        hospitalPlan: hospital.plan,
      });
      setStaff(res.staff ?? []);
      setQuota(res.quota ?? null);
      setAlerts(res.alerts ?? { expiringLicences: 0, endingContracts: 0, pendingInvites: 0 });
    } catch (e) {
      setLoadErr(
        e instanceof Error
          ? e.message
          : 'Failed to load staff.',
      );
    } finally {
      setLoading(false);
    }
  }, [hospital.id, hospital.plan, canManage, currentUserId]);

  useEffect(() => { void load(); }, [load]);

  const counts = useMemo(() => ({
    total: staff.length,
    active: staff.filter((s) => s.status === 'active').length,
    invited: staff.filter((s) => s.status === 'invited').length,
    suspended: staff.filter((s) => s.status === 'suspended').length,
    expiring: staff.filter((s) => ['expiring_90', 'expiring_30', 'expiring_7', 'expired'].includes(getLicenceHealth(s.licence_expiry_date).state)).length,
  }), [staff]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return staff.filter((s) => {
      if (cardFilter === 'active' && s.status !== 'active') return false;
      if (cardFilter === 'invited' && s.status !== 'invited') return false;
      if (cardFilter === 'suspended' && s.status !== 'suspended') return false;
      if (cardFilter === 'expiring' && !['expiring_90', 'expiring_30', 'expiring_7', 'expired'].includes(getLicenceHealth(s.licence_expiry_date).state)) return false;
      if (roleFilter && s.hospital_role_id !== roleFilter) return false;
      if (deptFilter && s.department_id !== deptFilter) return false;
      if (branchFilter && s.branch_id !== branchFilter) return false;
      if (statusFilter && s.status !== statusFilter) return false;
      if (empFilter && s.employment_type !== empFilter) return false;
      if (licFilter) {
        const lh = getLicenceHealth(s.licence_expiry_date).state;
        if (licFilter === 'expiring' && !['expiring_90', 'expiring_30', 'expiring_7'].includes(lh)) return false;
        if (licFilter === 'expired' && lh !== 'expired') return false;
        if (licFilter === 'valid' && lh !== 'valid') return false;
      }
      if (q) {
        const hay = `${s.full_name} ${s.staff_code ?? ''} ${s.phone ?? ''} ${s.email ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [staff, search, cardFilter, roleFilter, deptFilter, branchFilter, statusFilter, empFilter, licFilter]);

  const clearFilters = () => {
    setSearch('');
    setCardFilter('all');
    setRoleFilter('');
    setDeptFilter('');
    setBranchFilter('');
    setStatusFilter('');
    setEmpFilter('');
    setLicFilter('');
  };

  if (profileId) {
    return (
      <StaffProfilePage
        hospitalId={hospital.id}
        hospitalName={hospitalName}
        hospitalPhone={hospitalPhone}
        hospitalAddress={hospitalAddress}
        liveLogoUrl={liveLogoUrl}
        liveBrandColor={liveBrandColor}
        directoryId={profileId}
        config={config}
        catalogue={cat}
        canManage={canManage}
        onBack={() => { setProfileId(null); void load(); }}
        onEdit={(s) => setWizardTarget(s)}
      />
    );
  }

  const branchName = (id: string | null) => branches.find((b) => b.id === id)?.name ?? id ?? '—';
  const toggleAll = (checked: boolean) => setSelectedIds(checked ? filtered.map((s) => s.id) : []);
  const toggleOne = (id: string) => setSelectedIds((prev) => prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]);

  const copy = (txt: string) => {
    void navigator.clipboard.writeText(txt);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="space-y-5">
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-2xl font-bold text-[#16132b]">Staff</h2>
            <span className="rounded-full bg-[#f4f1fd] px-2.5 py-0.5 text-xs font-bold text-[#4620c4]">{counts.total}</span>
            {quota && (
              <span className="rounded-full border border-[#ddd5fa] bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#5d5878]">
                Seats: {quota.usedSeats} / {quota.maxSeats === null ? 'Unlimited' : quota.maxSeats}
              </span>
            )}
          </div>
          <p className="text-xs text-[#6b6485]">Register staff, manage access, documents, and hospital ID cards. Patients are not managed here.</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => void load()} className="inline-flex items-center gap-1.5 rounded-xl border border-[#e0dbf0] bg-white px-3 py-2 text-xs font-medium text-[#4b4663]"><RefreshCw className="h-3.5 w-3.5" /></button>
          {canManage && (
            <>
              <button type="button" onClick={() => setShowImport(true)} className="inline-flex items-center gap-1.5 rounded-xl border border-[#ddd5fa] bg-white px-3.5 py-2 text-xs font-semibold text-[#4620c4]"><Upload className="h-3.5 w-3.5" /> Import</button>
              <button type="button" onClick={() => setShowExport(true)} className="inline-flex items-center gap-1.5 rounded-xl border border-[#ddd5fa] bg-white px-3.5 py-2 text-xs font-semibold text-[#4620c4]"><Download className="h-3.5 w-3.5" /> Export</button>
              <button type="button" onClick={() => setWizardTarget('new')} className="inline-flex items-center gap-1.5 rounded-xl bg-[#582BE8] px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#4620C4]"><UserPlus className="h-3.5 w-3.5" /> + Add staff</button>
            </>
          )}
        </div>
      </div>

      {/* Alerts Bar (90/30/7d licence, ending contracts, pending invites) */}
      {(alerts.expiringLicences > 0 || alerts.endingContracts > 0 || alerts.pendingInvites > 0) && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
          {alerts.expiringLicences > 0 && <span><strong>{alerts.expiringLicences}</strong> licence(s) expiring within 90 days / expired</span>}
          {alerts.endingContracts > 0 && <span>· <strong>{alerts.endingContracts}</strong> contract(s) ending within 30 days</span>}
          {alerts.pendingInvites > 0 && <span>· <strong>{alerts.pendingInvites}</strong> invite(s) pending</span>}
        </div>
      )}

      {toast && (
        <div className={`rounded-2xl border p-4 text-xs ${toast.kind === 'ok' ? 'border-[#ddd5fa] bg-[#f4f1fd] text-[#16132b]' : 'border-red-200 bg-red-50 text-red-700'}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold">{toast.text}</span>
            <div className="flex items-center gap-2">
              {toast.copyText && (
                <button type="button" onClick={() => copy(toast.copyText!)} className="inline-flex items-center gap-1 rounded-lg bg-[#582BE8] px-3 py-1 font-semibold text-white">
                  {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />} {copied ? 'Copied' : 'Copy'}
                </button>
              )}
              <button type="button" onClick={() => setToast(null)}><X className="h-4 w-4" /></button>
            </div>
          </div>
          {toast.detailValue && (
            <div className="mt-2 rounded-xl bg-white px-3 py-2 font-mono text-[11px] text-[#582BE8] break-all">
              <span className="block text-[9px] font-sans font-semibold uppercase text-[#7c7696]">{toast.detailLabel}</span>
              {toast.detailValue}
            </div>
          )}
        </div>
      )}

      {loadErr && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          <span>{loadErr}</span>
          <button type="button" onClick={() => void load()} className="rounded-lg bg-red-600 px-3 py-1 font-semibold text-white">Retry</button>
        </div>
      )}

      {/* 5 Clickable Summary Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {[
          { id: 'all' as const, label: 'Total', value: counts.total, tone: 'text-[#16132b]' },
          { id: 'active' as const, label: 'Active', value: counts.active, tone: 'text-emerald-700' },
          { id: 'invited' as const, label: 'Invited', value: counts.invited, tone: 'text-blue-700' },
          { id: 'suspended' as const, label: 'Suspended', value: counts.suspended, tone: 'text-orange-700' },
          { id: 'expiring' as const, label: 'Licences expiring', value: counts.expiring, tone: 'text-red-700' },
        ].map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setCardFilter(cardFilter === c.id ? 'all' : c.id)}
            className={`rounded-2xl border bg-white p-4 text-left shadow-sm transition hover:border-[#582BE8] ${
              cardFilter === c.id ? 'border-[#582BE8] ring-2 ring-[#582BE8]/15' : 'border-[#e7e3f3]'
            }`}
          >
            <p className="text-[11px] font-medium uppercase tracking-wide text-[#7c7696]">{c.label}</p>
            <p className={`mt-1 text-2xl font-bold ${c.tone}`}>{loading ? '…' : c.value}</p>
          </button>
        ))}
      </div>

      {/* Search, Filters & View Toggle */}
      <div className="rounded-2xl border border-[#e7e3f3] bg-white p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[240px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8c86a8]" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name, staff ID, phone or email…" className="w-full rounded-xl border border-[#ddd5fa] py-2 pl-9 pr-3 text-xs outline-none focus:border-[#582BE8]" />
          </div>
          <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} className="rounded-xl border border-[#e0dbf0] px-2.5 py-2 text-xs">
            <option value="">All roles</option>{roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
          <select value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)} className="rounded-xl border border-[#e0dbf0] px-2.5 py-2 text-xs">
            <option value="">All departments</option>{depts.map((d) => <option key={d.id} value={d.name}>{d.name}</option>)}
          </select>
          <select value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)} className="rounded-xl border border-[#e0dbf0] px-2.5 py-2 text-xs">
            <option value="">All branches</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="rounded-xl border border-[#e0dbf0] px-2.5 py-2 text-xs">
            <option value="">All statuses</option>{Object.entries(STATUS_META).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
          <select value={empFilter} onChange={(e) => setEmpFilter(e.target.value)} className="rounded-xl border border-[#e0dbf0] px-2.5 py-2 text-xs">
            <option value="">All types</option><option value="permanent">Permanent</option><option value="contract">Contract</option><option value="part_time">Part-time</option><option value="visiting">Visiting</option><option value="intern">Intern</option>
          </select>
          <select value={licFilter} onChange={(e) => setLicFilter(e.target.value)} className="rounded-xl border border-[#e0dbf0] px-2.5 py-2 text-xs">
            <option value="">Licence status</option><option value="valid">Valid</option><option value="expiring">Expiring (≤90d)</option><option value="expired">Expired</option>
          </select>
          <button type="button" onClick={clearFilters} className="text-xs font-semibold text-[#582BE8] hover:underline">Clear filters</button>
          <div className="ml-auto flex rounded-xl border border-[#e0dbf0] p-0.5">
            <button type="button" onClick={() => setViewMode('table')} className={`rounded-lg p-1.5 ${viewMode === 'table' ? 'bg-[#582BE8] text-white' : 'text-[#6b6485]'}`}><List className="h-3.5 w-3.5" /></button>
            <button type="button" onClick={() => setViewMode('cards')} className={`rounded-lg p-1.5 ${viewMode === 'cards' ? 'bg-[#582BE8] text-white' : 'text-[#6b6485]'}`}><LayoutGrid className="h-3.5 w-3.5" /></button>
          </div>
        </div>

        {/* Bulk Actions Bar */}
        {selectedIds.length > 0 && canManage && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#ddd5fa] bg-[#f4f1fd] px-3.5 py-2 text-xs">
            <span className="font-bold text-[#4620c4]">{selectedIds.length} selected</span>
            <button type="button" onClick={async () => { const r = await bulkStaffAction(hospital.id, selectedIds, 'resend_invites'); setToast({ kind: 'ok', text: `Resent ${r.processed} invite(s).` }); setSelectedIds([]); await load(); }} className="rounded-lg bg-white px-2.5 py-1 font-semibold text-[#4620c4]">Resend invites</button>
            <select value={bulkDept} onChange={(e) => setBulkDept(e.target.value)} className="rounded-lg border border-[#ddd5fa] bg-white px-2 py-1 text-xs">{depts.map((d) => <option key={d.id} value={d.name}>{d.name}</option>)}</select>
            <button type="button" onClick={async () => { const r = await bulkStaffAction(hospital.id, selectedIds, 'change_department', { departmentId: bulkDept }); setToast({ kind: 'ok', text: `Moved ${r.processed} staff to ${bulkDept}.` }); setSelectedIds([]); await load(); }} className="rounded-lg bg-white px-2.5 py-1 font-semibold text-[#4620c4]">Change dept</button>
            <button type="button" onClick={() => setShowExport(true)} className="rounded-lg bg-white px-2.5 py-1 font-semibold text-[#4620c4]">Export</button>
            <button type="button" onClick={async () => { const r = await bulkStaffAction(hospital.id, selectedIds, 'deactivate', { reason: 'Bulk deactivation' }); setToast({ kind: r.failed ? 'err' : 'ok', text: `Deactivated ${r.processed}${r.errors.length ? ` (${r.errors.join('; ')})` : ''}` }); setSelectedIds([]); await load(); }} className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 font-semibold text-red-700">Deactivate</button>
          </div>
        )}
      </div>

      {/* Main List States */}
      {loading ? (
        <div className="rounded-2xl border border-[#e7e3f3] bg-white py-14 text-center text-xs text-[#6b6485]">Loading staff directory…</div>
      ) : staff.length === 0 ? (
        <div className="rounded-2xl border border-[#e7e3f3] bg-white py-14 text-center">
          <UserPlus className="mx-auto h-10 w-10 text-[#b4a8e8]" />
          <p className="mt-2 text-sm font-bold text-[#16132b]">No staff yet</p>
          <p className="mt-1 text-xs text-[#6b6485]">Register your first staff member to issue logins, documents, and ID cards.</p>
          {canManage && <button type="button" onClick={() => setWizardTarget('new')} className="mt-4 rounded-xl bg-[#582BE8] px-4 py-2 text-xs font-semibold text-white">+ Add staff</button>}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-[#e7e3f3] bg-white py-12 text-center text-xs">
          <p className="font-semibold text-[#16132b]">No results match your filters</p>
          <button type="button" onClick={clearFilters} className="mt-2 font-semibold text-[#582BE8] hover:underline">Clear filters</button>
        </div>
      ) : viewMode === 'cards' ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((s) => {
            const sm = STATUS_META[s.status] ?? STATUS_META.draft;
            return (
              <div key={s.id} className="rounded-2xl border border-[#e7e3f3] bg-white p-4 shadow-sm">
                <div className="flex items-start gap-3">
                  <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-[#f4f1fd]">
                    {s.photo_url ? <img src={s.photo_url} alt={s.full_name} className="h-full w-full object-cover" /> : <div className="flex h-full items-center justify-center text-sm font-bold text-[#582BE8]">{s.full_name.slice(0, 2).toUpperCase()}</div>}
                  </div>
                  <div className="min-w-0 flex-1">
                    <button type="button" onClick={() => setProfileId(s.id)} className="truncate text-sm font-bold text-[#16132b] hover:text-[#582BE8]">{s.full_name}</button>
                    <p className="font-mono text-[11px] text-[#6b6485]">{s.staff_code || 'No ID'}</p>
                    <p className="text-xs text-[#4b4663]">{resolveRoleLabel(s.hospital_role_id, config)} · {s.department_id || '—'}</p>
                  </div>
                  <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${sm.cls}`}><span className={`h-1.5 w-1.5 rounded-full ${sm.dot}`} />{sm.label}</span>
                </div>
                <div className="mt-3 flex justify-end gap-2 border-t border-[#f5f2fb] pt-2.5 text-[11px]">
                  <button type="button" onClick={() => setProfileId(s.id)} className="font-semibold text-[#582BE8]">View profile</button>
                  {canManage && <button type="button" onClick={() => setWizardTarget(s)} className="font-semibold text-[#4b4663]">Edit</button>}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[#e7e3f3] bg-white shadow-sm">
          <table className="w-full min-w-[1050px] border-collapse text-left text-xs">
            <thead className="bg-[#faf9fd] text-[10px] uppercase tracking-[0.06em] text-[#7c7696]">
              <tr className="border-b border-[#efecf7]">
                <th className="p-3"><input type="checkbox" checked={selectedIds.length === filtered.length && filtered.length > 0} onChange={(e) => toggleAll(e.target.checked)} className="accent-[#582BE8]" /></th>
                <th className="p-3">Staff</th><th className="p-3">Staff ID</th><th className="p-3">Role</th><th className="p-3">Dept</th><th className="p-3">Branch</th><th className="p-3">Phone</th><th className="p-3">Status</th><th className="p-3">Licence</th><th className="p-3">Last login</th><th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((row) => {
                const sm = STATUS_META[row.status] ?? STATUS_META.draft;
                const lic = getLicenceHealth(row.licence_expiry_date);
                const menuOpen = openMenuId === row.id;
                return (
                  <tr key={row.id} className="border-b border-[#f5f2fb] hover:bg-[#fcfbff]">
                    <td className="p-3"><input type="checkbox" checked={selectedIds.includes(row.id)} onChange={() => toggleOne(row.id)} className="accent-[#582BE8]" /></td>
                    <td className="p-3">
                      <button type="button" onClick={() => setProfileId(row.id)} className="flex items-center gap-2.5 text-left">
                        <div className="h-8 w-8 shrink-0 overflow-hidden rounded-lg bg-[#f4f1fd]">
                          {row.photo_url ? <img src={row.photo_url} alt="" className="h-full w-full object-cover" /> : <div className="flex h-full items-center justify-center text-[10px] font-bold text-[#582BE8]">{row.full_name.slice(0, 2).toUpperCase()}</div>}
                        </div>
                        <div>
                          <p className="font-semibold text-[#16132b] hover:text-[#582BE8]">{row.full_name}</p>
                          <p className="text-[10px] text-[#7c7696]">{row.email || 'No email'}</p>
                        </div>
                      </button>
                    </td>
                    <td className="p-3 font-mono text-[11px]">{row.staff_code || '—'}</td>
                    <td className="p-3">{resolveRoleLabel(row.hospital_role_id, config)}</td>
                    <td className="p-3 text-[#5d5878]">{row.department_id || '—'}</td>
                    <td className="p-3 text-[#5d5878]">{branchName(row.branch_id)}</td>
                    <td className="p-3 text-[#5d5878]">{row.phone || '—'}</td>
                    <td className="p-3"><span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${sm.cls}`}><span className={`h-1.5 w-1.5 rounded-full ${sm.dot}`} />{sm.label}</span></td>
                    <td className={`p-3 ${lic.state === 'expired' || lic.state === 'expiring_7' ? 'font-semibold text-red-600' : lic.state === 'expiring_30' ? 'font-semibold text-amber-700' : 'text-[#5d5878]'}`}>{lic.label}</td>
                    <td className="p-3 text-[#6b6485]">{row.last_login_at ? new Date(row.last_login_at).toLocaleDateString() : 'Never'}</td>
                    <td className="relative p-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button type="button" onClick={() => setProfileId(row.id)} className="rounded-lg p-1.5 text-[#5d5878] hover:bg-[#f4f1fd] hover:text-[#582BE8]" title="View profile"><Eye className="h-3.5 w-3.5" /></button>
                        {canManage && <button type="button" onClick={() => setWizardTarget(row)} className="rounded-lg p-1.5 text-[#5d5878] hover:bg-[#f4f1fd] hover:text-[#582BE8]" title="Edit"><Pencil className="h-3.5 w-3.5" /></button>}
                        <button type="button" onClick={() => setOpenMenuId(menuOpen ? null : row.id)} className="rounded-lg p-1.5 text-[#5d5878] hover:bg-[#f4f1fd]"><MoreVertical className="h-3.5 w-3.5" /></button>
                      </div>
                      {menuOpen && (
                        <div className="absolute right-3 top-11 z-20 w-44 rounded-xl border border-[#e0dbf0] bg-white py-1 text-left text-xs shadow-xl">
                          <button type="button" onClick={() => { setOpenMenuId(null); setProfileId(row.id); }} className="block w-full px-3 py-1.5 hover:bg-[#f4f1fd]">View profile</button>
                          {canManage && <button type="button" onClick={() => { setOpenMenuId(null); setWizardTarget(row); }} className="block w-full px-3 py-1.5 hover:bg-[#f4f1fd]">Edit</button>}
                          <button type="button" onClick={() => { setOpenMenuId(null); setProfileId(row.id); }} className="block w-full px-3 py-1.5 hover:bg-[#f4f1fd]">Print ID card</button>
                          {isAdmin && (row.status === 'invited' || row.status === 'draft') && row.email && (
                            <button type="button" onClick={async () => { setOpenMenuId(null); const r = await sendOrResendInvite(hospital.id, row.id); setToast({ kind: 'ok', text: r.delivery.status === 'sent' ? 'Invite sent!' : 'New private invite link issued (copy below).', detailLabel: 'Private 7-day link', detailValue: r.inviteLink, copyText: r.inviteLink }); await load(); }} className="block w-full px-3 py-1.5 hover:bg-[#f4f1fd]">Resend invite</button>
                          )}
                          {isAdmin && row.status === 'invited' && (
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuId(null);
                                setConfirmDialog({
                                  title: 'Cancel invitation link',
                                  message: `Disable the active invite link for ${row.full_name}? They will no longer be able to activate with this link.`,
                                  confirmLabel: 'Cancel invite',
                                  danger: true,
                                  onConfirm: async () => {
                                    await cancelInvite(hospital.id, row.id);
                                    setToast({ kind: 'ok', text: 'Invite cancelled.' });
                                    await load();
                                  },
                                });
                              }}
                              className="block w-full px-3 py-1.5 text-red-600 hover:bg-red-50"
                            >
                              Cancel invite
                            </button>
                          )}
                          {isAdmin && row.email && row.status === 'active' && (
                            <button type="button" onClick={async () => { setOpenMenuId(null); const r = await sendPasswordReset(hospital.id, row.id); setToast({ kind: 'ok', text: r.message }); }} className="block w-full px-3 py-1.5 hover:bg-[#f4f1fd]">Reset password</button>
                          )}
                          {isAdmin && row.status === 'active' && (
                            <button type="button" onClick={() => { setOpenMenuId(null); setActionModal({ kind: 'suspend', row }); }} className="block w-full px-3 py-1.5 text-orange-700 hover:bg-orange-50">Suspend</button>
                          )}
                          {isAdmin && (row.status === 'active' || row.status === 'suspended') && (
                            <button type="button" onClick={() => { setOpenMenuId(null); setActionModal({ kind: 'deactivate', row }); }} className="block w-full px-3 py-1.5 text-red-600 hover:bg-red-50">Deactivate</button>
                          )}
                          {isAdmin && (row.status === 'suspended' || row.status === 'deactivated') && (
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuId(null);
                                setConfirmDialog({
                                  title: `Reactivate ${row.full_name}`,
                                  message: `Restore login access and hospital role permissions for ${row.full_name}?`,
                                  confirmLabel: 'Reactivate',
                                  onConfirm: async () => {
                                    await reactivateMember(hospital.id, row.id, 'Reactivated by admin');
                                    setToast({ kind: 'ok', text: `${row.full_name} reactivated.` });
                                    await load();
                                  },
                                });
                              }}
                              className="block w-full px-3 py-1.5 text-emerald-700 hover:bg-emerald-50"
                            >
                              Reactivate
                            </button>
                          )}
                          {isAdmin && row.status === 'draft' && !row.ever_logged_in && !row.user_id && (
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuId(null);
                                setConfirmDialog({
                                  title: 'Remove unused draft',
                                  message: `Permanently delete the unused draft record for ${row.full_name}? Their Staff ID number will never be reused.`,
                                  confirmLabel: 'Remove draft',
                                  danger: true,
                                  onConfirm: async () => {
                                    await deleteDraftStaff(hospital.id, row.id);
                                    setToast({ kind: 'ok', text: 'Draft deleted.' });
                                    await load();
                                  },
                                });
                              }}
                              className="block w-full px-3 py-1.5 text-red-600 hover:bg-red-50"
                            >
                              Remove draft
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Modals */}
      {wizardTarget && (
        <AddStaffWizard
          hospitalId={hospital.id}
          hospitalName={hospitalName}
          config={config}
          catalogue={cat}
          existingStaff={staff}
          editing={wizardTarget === 'new' ? null : wizardTarget}
          onClose={() => setWizardTarget(null)}
          onSaved={(msg, extras) => {
            setToast({
              kind: 'ok',
              text: msg,
              detailLabel: extras?.inviteLink ? 'Private 7-day link' : extras?.tempPassword ? 'Staff ID / Temporary password' : undefined,
              detailValue: extras?.inviteLink || (extras?.tempPassword ? `${extras.staffCode} / ${extras.tempPassword}` : undefined),
              copyText: extras?.inviteLink || (extras?.tempPassword ? `Login: ${extras.loginUrl}\nStaff ID: ${extras.staffCode}\nTemporary password: ${extras.tempPassword}` : undefined),
            });
            void load();
          }}
        />
      )}

      {showImport && <ImportStaffModal hospitalId={hospital.id} onClose={() => setShowImport(false)} onImported={(m) => { setToast({ kind: 'ok', text: m }); void load(); }} />}
      {showExport && <ExportStaffModal hospitalId={hospital.id} rows={filtered} onClose={() => setShowExport(false)} onExported={(m) => setToast({ kind: 'ok', text: m })} />}

      {actionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#16132b]/55 p-4 backdrop-blur-[2px]" onClick={() => setActionModal(null)}>
          <div className="w-full max-w-md space-y-3 rounded-2xl border border-[#e0dbf0] bg-white p-6 text-xs shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-base font-bold text-[#16132b]">
              {actionModal.kind === 'suspend' ? `Suspend ${actionModal.row.full_name}` : `Deactivate ${actionModal.row.full_name}`}
            </h3>
            <p className="text-[#6b6485]">
              {actionModal.kind === 'suspend'
                ? 'Blocks login and marks ID card invalid until the end date.'
                : 'Ends access and keeps all historical records intact.'}
            </p>
            <input required value={actionReason} onChange={(e) => setActionReason(e.target.value)} placeholder="Reason (required & logged)" className="w-full rounded-xl border border-[#ddd5fa] px-3 py-2 outline-none focus:border-[#582BE8]" />
            <div>
              <label className="mb-1 block font-medium text-[#5d5878]">{actionModal.kind === 'suspend' ? 'Suspend until *' : 'Last working day *'}</label>
              <input type="date" value={actionDate} onChange={(e) => setActionDate(e.target.value)} className="w-full rounded-xl border border-[#ddd5fa] px-3 py-2" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setActionModal(null)} className="rounded-xl border border-[#e0dbf0] px-4 py-2 font-semibold text-[#5d5878]">Cancel</button>
              <button
                type="button"
                disabled={!actionReason.trim()}
                onClick={async () => {
                  try {
                    if (actionModal.kind === 'suspend') {
                      await suspendMember(hospital.id, actionModal.row.id, actionReason, actionDate);
                      setToast({ kind: 'ok', text: `${actionModal.row.full_name} suspended until ${actionDate}.` });
                    } else {
                      await deactivateMemberV2(hospital.id, actionModal.row.id, actionReason, actionDate);
                      setToast({ kind: 'ok', text: `${actionModal.row.full_name} deactivated (records preserved).` });
                    }
                    setActionModal(null);
                    setActionReason('');
                    await load();
                  } catch (e) {
                    setToast({ kind: 'err', text: e instanceof Error ? e.message : 'Action failed.' });
                  }
                }}
                className="rounded-xl bg-red-600 px-4 py-2 font-semibold text-white disabled:opacity-50"
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmDialog && (
        <ConfirmDialog
          title={confirmDialog.title}
          message={confirmDialog.message}
          confirmLabel={confirmDialog.confirmLabel}
          danger={confirmDialog.danger}
          busy={confirmBusy}
          onCancel={() => setConfirmDialog(null)}
          onConfirm={async () => {
            setConfirmBusy(true);
            try {
              await confirmDialog.onConfirm();
              setConfirmDialog(null);
            } catch (e) {
              setConfirmDialog(null);
              setToast({ kind: 'err', text: e instanceof Error ? e.message : 'Action failed.' });
            } finally {
              setConfirmBusy(false);
            }
          }}
        />
      )}
    </div>
  );
}
