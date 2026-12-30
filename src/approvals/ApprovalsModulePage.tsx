import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  Clock,
  GitBranch,
  Plus,
  RefreshCw,
  Search,
  UserCheck,
  X,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { HmsPageProps } from '../hms/HmsPages';
import {
  REQUEST_TYPE_LABELS,
  formatWaitingTime,
  isDelegationActive,
  isRequestOverdue,
  type ApprovalRequestRow,
} from './types';
import {
  callApprovalsAdmin,
  loadApprovalsWorkspace,
  type ApprovalsWorkspaceData,
} from './approvalsApi';
import {
  DelegateModal,
  NewRequestModal,
  RequestDetailModal,
  StatusBadge,
  WorkflowBuilderPanel,
} from './ApprovalsOverlays';

type TabKey = 'to_decide' | 'my_requests' | 'all' | 'history' | 'refund_tasks' | 'workflows';

export default function ApprovalsModulePage({
  hospital,
  config,
  activeBranchId,
  activeRole,
  currentUserId,
  effectivePermissions,
}: HmsPageProps) {
  const isAdmin = activeRole?.id === 'hospital_admin';
  const canCreate = isAdmin || Boolean(effectivePermissions?.workflows?.create);
  const canSeeAll = isAdmin || Boolean(effectivePermissions?.workflows?.approve);
  const hospitalName = config.identity?.officialName || hospital.hospital_name;
  const branches = config.organization?.branches ?? [];
  const departments = config.organization?.departments ?? [];

  const [tab, setTab] = useState<TabKey>('to_decide');
  const [data, setData] = useState<ApprovalsWorkspaceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [branchFilter, setBranchFilter] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');

  // Modals
  const [showNew, setShowNew] = useState(false);
  const [editingReq, setEditingReq] = useState<ApprovalRequestRow | null>(null);
  const [openReq, setOpenReq] = useState<ApprovalRequestRow | null>(null);
  const [showDelegate, setShowDelegate] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      setData(await loadApprovalsWorkspace(hospital.id));
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not load approvals.');
    } finally {
      setLoading(false);
    }
  }, [hospital.id]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Realtime sync across open tabs
  useEffect(() => {
    const ch = supabase
      .channel(`approvals-sync-${hospital.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'approval_requests', filter: `hospital_id=eq.${hospital.id}` }, () => void refresh())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'workflows', filter: `hospital_id=eq.${hospital.id}` }, () => void refresh())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'cashier_refund_tasks', filter: `hospital_id=eq.${hospital.id}` }, () => void refresh())
      .subscribe();
    return () => { void supabase.removeChannel(ch); };
  }, [hospital.id, refresh]);

  const myStaff = useMemo(
    () => (data?.staff ?? []).find((s) => s.user_id === currentUserId) ?? null,
    [data?.staff, currentUserId],
  );

  const isAssignedToMeOrDelegated = useCallback(
    (r: ApprovalRequestRow) => {
      if (!['in_review', 'pending', 'pending_approval'].includes(r.status)) return false;
      if (r.requester_user_id === currentUserId) return false; // Never own request!
      if (r.current_assignee_user_id === currentUserId) return true;
      if (myStaff && r.backup_staff_id === myStaff.id) return true;
      if (myStaff && r.current_assignee_staff_id) {
        return (data?.delegations ?? []).some(
          (d) => isDelegationActive(d) && d.delegator_staff_id === r.current_assignee_staff_id && d.delegate_staff_id === myStaff.id,
        );
      }
      return isAdmin;
    },
    [currentUserId, data?.delegations, isAdmin, myStaff],
  );

  const stats = useMemo(() => {
    const list = data?.requests ?? [];
    const today = new Date().toISOString().slice(0, 10);
    return {
      waitingForMe: list.filter(isAssignedToMeOrDelegated).length,
      overdue: list.filter((r) => isRequestOverdue(r)).length,
      approvedToday: list.filter((r) => ['approved', 'applied', 'completed'].includes(r.status) && (r.decided_at ?? '').slice(0, 10) === today).length,
      rejectedToday: list.filter((r) => r.status === 'rejected' && (r.decided_at ?? '').slice(0, 10) === today).length,
    };
  }, [data?.requests, isAssignedToMeOrDelegated]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.requests ?? []).filter((r) => {
      if (tab === 'to_decide' && !isAssignedToMeOrDelegated(r)) return false;
      if (tab === 'my_requests' && r.requester_user_id !== currentUserId) return false;
      if (tab === 'history' && !['applied', 'approved', 'rejected', 'cancelled', 'completed'].includes(r.status)) return false;
      if (typeFilter && r.request_type !== typeFilter) return false;
      if (statusFilter && r.status !== statusFilter) return false;
      if (branchFilter && r.branch_code !== branchFilter) return false;
      if (deptFilter && r.department_name !== deptFilter) return false;
      if (priorityFilter && r.priority !== priorityFilter) return false;
      if (dateFilter && r.created_at.slice(0, 10) !== dateFilter) return false;
      if (q) {
        const hit =
          (r.request_number ?? '').toLowerCase().includes(q) ||
          (r.subject || r.title).toLowerCase().includes(q) ||
          r.requested_by_name.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [data?.requests, tab, isAssignedToMeOrDelegated, currentUserId, typeFilter, statusFilter, branchFilter, deptFilter, priorityFilter, dateFilter, search]);

  const showOk = (text: string) => setToast({ kind: 'ok', text });

  return (
    <div className="-m-5 min-h-[calc(100vh-61px)] bg-[#F8F9FD] p-5 font-[Inter,sans-serif] sm:-m-8 sm:p-8 lg:-mx-10 lg:px-10">
      <div className="mx-auto max-w-[1440px] space-y-5">
        {toast && (
          <div className={`flex items-center justify-between gap-2 rounded-[12px] border px-4 py-3 text-sm font-medium ${toast.kind === 'ok' ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]' : 'border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]'}`}>
            <span className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4" />{toast.text}</span>
            <button type="button" onClick={() => setToast(null)}><X className="h-4 w-4" /></button>
          </div>
        )}

        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-[12px] border border-[#E2E8F0] bg-white px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-[12px] bg-[#EEECFE] text-[#582BE8]">
              <GitBranch className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-[#1E293B]">Approvals</h1>
              <p className="text-xs text-[#64748B]">{hospitalName} · Second-person checks &amp; decisions. Lab result verification stays inside Laboratory. Emergency care never waits.</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                try {
                  const res = await callApprovalsAdmin<{ escalated: number }>({ action: 'run_escalations', hospitalId: hospital.id });
                  showOk(`Checked overdue requests (${res.escalated} escalated to backup).`);
                  void refresh();
                } catch (e) {
                  setToast({ kind: 'err', text: e instanceof Error ? e.message : 'Escalation check failed.' });
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-semibold text-[#C2410C] hover:bg-[#FFF7ED]"
            >
              <Clock className="h-4 w-4" /> Escalate overdue
            </button>
            <button
              type="button"
              onClick={() => setShowDelegate(true)}
              className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-semibold text-[#1E293B] hover:bg-[#F8F9FD]"
            >
              <UserCheck className="h-4 w-4 text-[#582BE8]" /> Delegate
            </button>
            {canCreate && (
              <button
                type="button"
                onClick={() => { setEditingReq(null); setShowNew(true); }}
                className="inline-flex items-center gap-1.5 rounded-[10px] bg-[#582BE8] px-4 py-2 text-sm font-semibold text-white hover:bg-[#4419C6]"
              >
                <Plus className="h-4 w-4" /> New request
              </button>
            )}
          </div>
        </div>

        {/* Summary Cards */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <button type="button" onClick={() => setTab('to_decide')} className="rounded-[12px] border border-[#E2E8F0] bg-white px-5 py-4 text-left hover:border-[#582BE8]">
            <p className="text-xs font-medium text-[#64748B]">Waiting for me</p>
            <p className="mt-1 text-2xl font-bold text-[#1D4ED8]">{stats.waitingForMe}</p>
          </button>
          <div className="rounded-[12px] border border-[#E2E8F0] bg-white px-5 py-4">
            <p className="text-xs font-medium text-[#64748B]">Overdue</p>
            <p className={`mt-1 text-2xl font-bold ${stats.overdue > 0 ? 'text-[#C2410C]' : 'text-[#1E293B]'}`}>{stats.overdue}</p>
          </div>
          <div className="rounded-[12px] border border-[#E2E8F0] bg-white px-5 py-4">
            <p className="text-xs font-medium text-[#64748B]">Approved today</p>
            <p className="mt-1 text-2xl font-bold text-[#15803D]">{stats.approvedToday}</p>
          </div>
          <div className="rounded-[12px] border border-[#E2E8F0] bg-white px-5 py-4">
            <p className="text-xs font-medium text-[#64748B]">Rejected today</p>
            <p className="mt-1 text-2xl font-bold text-[#DC2626]">{stats.rejectedToday}</p>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap items-center gap-2">
          {([
            ['to_decide', 'To decide'],
            ['my_requests', 'My requests'],
            ...(canSeeAll ? [['all', 'All'] as const] : []),
            ['history', 'History'],
            ['refund_tasks', `Refund tasks (${(data?.refundTasks ?? []).filter((t) => t.status === 'awaiting_handover').length})`],
            ...(isAdmin ? [['workflows', 'Workflows'] as const] : []),
          ] as Array<readonly [TabKey, string]>).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${tab === k ? 'bg-[#582BE8] text-white' : 'bg-white text-[#64748B] ring-1 ring-[#E2E8F0] hover:bg-[#EEECFE] hover:text-[#4419C6]'}`}
            >
              {label}
            </button>
          ))}
          <button type="button" onClick={() => void refresh()} className="ml-auto rounded-lg border border-[#E2E8F0] bg-white p-2 text-[#64748B]"><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /></button>
        </div>

        {err && !data ? (
          <div className="rounded-[12px] border border-[#FECACA] bg-white p-8 text-center text-xs text-[#DC2626]">
            <AlertTriangle className="mx-auto mb-2 h-6 w-6" /> {err}
          </div>
        ) : tab === 'workflows' && data ? (
          <WorkflowBuilderPanel hospitalId={hospital.id} workspace={data} onSaved={(msg) => { showOk(msg); void refresh(); }} />
        ) : tab === 'refund_tasks' && data ? (
          <div className="overflow-hidden rounded-[12px] border border-[#E2E8F0] bg-white">
            <div className="border-b border-[#E2E8F0] px-6 py-4">
              <h2 className="flex items-center gap-2 text-sm font-bold text-[#1E293B]"><Banknote className="h-4 w-4 text-[#15803D]" /> Cashier Refund Handover Tasks</h2>
              <p className="text-xs text-[#64748B]">Money is recorded as paid out only when the cashier actually hands it over.</p>
            </div>
            {data.refundTasks.length === 0 ? (
              <p className="p-8 text-center text-xs text-[#64748B]">No refund tasks yet.</p>
            ) : (
              <div className="divide-y divide-[#F1F5F9]">
                {data.refundTasks.map((t) => (
                  <div key={t.id} className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 text-xs">
                    <div>
                      <p className="font-bold text-[#1E293B]">{t.patient_name} · {Number(t.amount_etb).toLocaleString()} ETB ({t.refund_method})</p>
                      <p className="text-[#64748B]">{t.invoice_number} · {t.reason}</p>
                    </div>
                    {t.status === 'paid_out' ? (
                      <span className="rounded-full bg-[#DCFCE7] px-3 py-1 font-semibold text-[#15803D]">Paid out by {t.handed_over_name}</span>
                    ) : (
                      <button
                        type="button"
                        onClick={async () => {
                          await callApprovalsAdmin({ action: 'complete_refund_handover', hospitalId: hospital.id, taskId: t.id });
                          showOk(`Marked ${t.amount_etb} ETB refund handed over.`);
                          void refresh();
                        }}
                        className="rounded-[10px] bg-[#15803D] px-4 py-2 font-semibold text-white"
                      >
                        Mark handed over
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="overflow-hidden rounded-[12px] border border-[#E2E8F0] bg-white">
            {/* Filter bar */}
            <div className="flex flex-wrap items-center gap-2 border-b border-[#E2E8F0] p-4 text-xs">
              <div className="relative">
                <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-[#64748B]" />
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search #, subject, requester…" className="w-56 rounded-lg border border-[#E2E8F0] bg-[#F8F9FD] py-1.5 pr-3 pl-8 outline-none focus:border-[#582BE8]" />
              </div>
              <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="rounded-lg border border-[#E2E8F0] px-2.5 py-1.5">
                <option value="">All types</option>
                {Object.entries(REQUEST_TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="rounded-lg border border-[#E2E8F0] px-2.5 py-1.5">
                <option value="">All statuses</option>
                <option value="draft">Draft</option>
                <option value="in_review">In review</option>
                <option value="pending_approval">Pending approval</option>
                <option value="returned">Returned</option>
                <option value="applied">Applied</option>
                <option value="rejected">Rejected</option>
                <option value="cancelled">Cancelled</option>
                <option value="failed_to_apply">Failed to apply</option>
              </select>
              <select value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)} className="rounded-lg border border-[#E2E8F0] px-2.5 py-1.5">
                <option value="">All branches</option>
                {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
              <select value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)} className="rounded-lg border border-[#E2E8F0] px-2.5 py-1.5">
                <option value="">All departments</option>
                {departments.map((d) => <option key={d.id} value={d.name}>{d.name}</option>)}
              </select>
              <select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)} className="rounded-lg border border-[#E2E8F0] px-2.5 py-1.5">
                <option value="">All priorities</option>
                <option value="urgent">Urgent</option>
                <option value="high">High</option>
                <option value="normal">Normal</option>
                <option value="low">Low</option>
              </select>
              <input type="date" value={dateFilter} onChange={(e) => setDateFilter(e.target.value)} className="rounded-lg border border-[#E2E8F0] px-2.5 py-1.5" />
            </div>

            {rows.length === 0 ? (
              <div className="p-12 text-center text-xs text-[#64748B]">
                No approval requests match this view.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[960px] text-left text-xs">
                  <thead className="sticky top-0 bg-[#F8F9FD] text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                    <tr>
                      <th className="px-4 py-3">Number</th>
                      <th className="px-3 py-3">Type</th>
                      <th className="px-3 py-3">Requester</th>
                      <th className="px-3 py-3">Subject</th>
                      <th className="px-3 py-3">Amount</th>
                      <th className="px-3 py-3">Current step</th>
                      <th className="px-3 py-3">Waiting</th>
                      <th className="px-3 py-3">Priority</th>
                      <th className="px-4 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {rows.map((r) => (
                      <tr key={r.id} onClick={() => setOpenReq(r)} className="h-[54px] cursor-pointer bg-white transition hover:bg-[#EEECFE]/60">
                        <td className="px-4 font-mono font-bold text-[#582BE8]">{r.request_number || '—'}</td>
                        <td className="px-3 font-medium text-[#1E293B]">{REQUEST_TYPE_LABELS[r.request_type] ?? r.request_type}</td>
                        <td className="px-3 text-[#334155]">{r.requested_by_name}</td>
                        <td className="max-w-[220px] truncate px-3 font-semibold text-[#1E293B]">{r.subject || r.title}</td>
                        <td className="px-3 font-semibold">{r.amount_etb !== null ? `${Number(r.amount_etb).toLocaleString()} ETB` : '—'}</td>
                        <td className="px-3 text-[#64748B]">{r.current_step_label}</td>
                        <td className={`px-3 font-medium ${isRequestOverdue(r) ? 'text-[#C2410C]' : 'text-[#64748B]'}`}>{formatWaitingTime(r.created_at)}</td>
                        <td className="px-3 uppercase">{r.priority}</td>
                        <td className="px-4"><StatusBadge status={r.status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {showNew && data && (
        <NewRequestModal
          hospitalId={hospital.id}
          branchCode={activeBranchId === 'all' ? (branches[0]?.id ?? 'main') : activeBranchId}
          workspace={data}
          editingRequest={editingReq}
          onClose={() => { setShowNew(false); setEditingReq(null); }}
          onDone={(msg) => { setShowNew(false); setEditingReq(null); showOk(msg); void refresh(); }}
        />
      )}

      {openReq && data && (
        <RequestDetailModal
          hospitalId={hospital.id}
          request={openReq}
          workspace={data}
          currentUserId={currentUserId ?? ''}
          isAdmin={isAdmin}
          onClose={() => setOpenReq(null)}
          onEditDraft={() => { const t = openReq; setOpenReq(null); setEditingReq(t); setShowNew(true); }}
          onChanged={(msg) => { setOpenReq(null); showOk(msg); void refresh(); }}
        />
      )}

      {showDelegate && data && (
        <DelegateModal
          hospitalId={hospital.id}
          workspace={data}
          onClose={() => setShowDelegate(false)}
          onDone={(msg) => { setShowDelegate(false); showOk(msg); void refresh(); }}
        />
      )}
    </div>
  );
}
