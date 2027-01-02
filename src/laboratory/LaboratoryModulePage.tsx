import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  CreditCard,
  FlaskConical,
  Plus,
  Printer,
  RefreshCw,
  ScanLine,
  Search,
  ShieldAlert,
  TestTube2,
  X,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { HmsPageProps } from '../hms/HmsPages';
import { evaluatePriceOnDate } from '../settings/impactEngine';
import {
  callLaboratoryAdmin,
  escalateDueCriticals,
  loadLabCharges,
  loadLaboratoryWorkspace,
  type LabWorkspaceData,
} from './laboratoryApi';
import {
  buildDiscreetPatientNotice,
  canVerifyResult,
  computeLabFlag,
  filterResultsForHospitalRole,
  formatEffectiveRefRange,
  formatWaitDuration,
  isOrderOverdue,
  resolveLabCapabilities,
} from './labLogic';
import {
  AmendResultModal,
  CollectSampleModal,
  CriticalCallModal,
  LabConfirmModal,
  NewLabOrderModal,
  PrintLabModal,
  ReceiveReagentModal,
  RecordQcModal,
  RejectSampleModal,
  TestCatalogueModal,
} from './LabModals';
import {
  LAB_FLAG_META,
  LAB_STATUS_META,
  PAYMENT_BADGE_META,
  type CriticalNotificationRecord,
  type LabChargeRow,
  type LabFlag,
  type LabOrderM10,
  type LabOrderStatus,
  type LabResultRecord,
  type LabTestRecord,
} from './types';

type LabTab = 'worklist' | 'sample' | 'entry' | 'verification' | 'results' | 'catalogue' | 'quality' | 'charges';

function StatusChip({ status }: { status: LabOrderStatus }) {
  const m = LAB_STATUS_META[status] ?? LAB_STATUS_META.ordered;
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-bold"
      style={{ color: m.color, backgroundColor: m.bg, borderColor: m.border }}
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: m.color }} />
      {m.label}
    </span>
  );
}

function FlagChip({ flag }: { flag: LabFlag }) {
  const m = LAB_FLAG_META[flag];
  return (
    <span
      className="inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold"
      style={{ color: m.color, backgroundColor: m.bg, borderColor: m.border }}
    >
      {m.label}
    </span>
  );
}

export interface LaboratoryModulePageProps extends HmsPageProps {
  grantedPermissionIds?: Set<string> | null;
}

export default function LaboratoryModulePage({
  hospital,
  config,
  activeBranchId,
  activeRole,
  currentUserId,
  liveLogoUrl,
  liveBrandColor,
  grantedPermissionIds,
}: LaboratoryModulePageProps) {
  const roleId = (activeRole?.id ?? '').toLowerCase();
  const caps = useMemo(
    () => resolveLabCapabilities({ roleId, grantedPermissionIds }),
    [grantedPermissionIds, roleId],
  );
  const labModuleEnabled = (config.services?.selected ?? []).includes('laboratory') || roleId === 'hospital_admin';
  const sections = config.services?.details?.laboratory?.sections ?? ['General Lab', 'Haematology', 'Chemistry', 'Microbiology'];
  const hospitalName = config.identity?.officialName || hospital.hospital_name;
  const currency = config.finance?.currency ?? 'ETB';
  const brandColor = /^#[0-9a-fA-F]{6}$/.test(liveBrandColor ?? '') ? String(liveBrandColor) : '#582BE8';
  const defaultBranch = activeBranchId === 'all' ? (config.organization?.branches?.[0]?.id ?? 'main') : activeBranchId;

  const [tab, setTab] = useState<LabTab>(caps.cashierOnly ? 'charges' : 'worklist');
  const [data, setData] = useState<LabWorkspaceData | null>(null);
  const [charges, setCharges] = useState<LabChargeRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | LabOrderStatus>('all');
  const [barcodeScan, setBarcodeScan] = useState('');

  // Result Entry state
  const [entryOrderId, setEntryOrderId] = useState('');
  const [entryNumeric, setEntryNumeric] = useState('');
  const [entryText, setEntryText] = useState('');
  const [entryMethod, setEntryMethod] = useState('');
  const [entryComment, setEntryComment] = useState('');
  const [entryMachineMsgId, setEntryMachineMsgId] = useState('');
  const [entryManualFlag, setEntryManualFlag] = useState<LabFlag>('normal');

  // Verification state
  const [verifySingleReason, setVerifySingleReason] = useState('');
  const [returnReasonMap, setReturnReasonMap] = useState<Record<string, string>>({});
  const [releaseConfirmOrder, setReleaseConfirmOrder] = useState<LabOrderM10 | null>(null);
  const [counsellingChecked, setCounsellingChecked] = useState(false);

  // Modals
  const [showOrderModal, setShowOrderModal] = useState(false);
  const [collectTarget, setCollectTarget] = useState<LabOrderM10 | null>(null);
  const [rejectTarget, setRejectTarget] = useState<LabOrderM10 | null>(null);
  const [criticalTarget, setCriticalTarget] = useState<CriticalNotificationRecord | null>(null);
  const [amendTarget, setAmendTarget] = useState<LabResultRecord | null>(null);
  const [printTarget, setPrintTarget] = useState<{ mode: 'label' | 'report'; order: LabOrderM10 } | null>(null);
  const [testModal, setTestModal] = useState<{ open: boolean; editing: LabTestRecord | null }>({ open: false, editing: null });
  const [deactivateTarget, setDeactivateTarget] = useState<LabTestRecord | null>(null);
  const [showQcModal, setShowQcModal] = useState(false);
  const [showReagentModal, setShowReagentModal] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (caps.cashierOnly) {
        setCharges(await loadLabCharges(hospital.id));
        setData(null);
      } else {
        const ws = await loadLaboratoryWorkspace(hospital.id, activeBranchId);
        setData(ws);
        if (caps.canViewCharges) {
          void loadLabCharges(hospital.id).then(setCharges).catch(() => setCharges([]));
        }
        void escalateDueCriticals(hospital.id).catch(() => undefined);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load Laboratory workspace.');
    } finally {
      setLoading(false);
    }
  }, [activeBranchId, caps.canViewCharges, caps.cashierOnly, hospital.id]);

  useEffect(() => {
    void load();
  }, [load]);

  // Live waiting-time refresh tick (every 30s)
  useEffect(() => {
    const t = setInterval(() => setNowTick(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  // Supabase Realtime sync across lab tables + live hospital settings (policy/counselling changes).
  // Debounce bursts (e.g. order+sample+result writes) and always clean up channel on unmount.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const scheduleLoad = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        void load();
      }, 350);
    };
    const ch = supabase
      .channel(`m10-lab-${hospital.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'lab_orders', filter: `hospital_id=eq.${hospital.id}` }, scheduleLoad)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'samples', filter: `hospital_id=eq.${hospital.id}` }, scheduleLoad)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'lab_results', filter: `hospital_id=eq.${hospital.id}` }, scheduleLoad)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'result_versions', filter: `hospital_id=eq.${hospital.id}` }, scheduleLoad)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'critical_notifications', filter: `hospital_id=eq.${hospital.id}` }, scheduleLoad)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'lab_tests', filter: `hospital_id=eq.${hospital.id}` }, scheduleLoad)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'quality_checks', filter: `hospital_id=eq.${hospital.id}` }, scheduleLoad)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'reagent_batches', filter: `hospital_id=eq.${hospital.id}` }, scheduleLoad)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'hospital_settings', filter: `hospital_id=eq.${hospital.id}` }, scheduleLoad)
      .subscribe();
    return () => {
      if (timer) clearTimeout(timer);
      void supabase.removeChannel(ch);
    };
  }, [hospital.id, load]);

  const runAction = async (body: Record<string, unknown>, okMessage: string, after?: () => void) => {
    setBusy(true);
    setToast(null);
    try {
      const res = await callLaboratoryAdmin<Record<string, unknown>>({ hospitalId: hospital.id, branchId: defaultBranch, ...body });
      const msg = res.duplicateIgnored ? 'Duplicate request ignored (already saved).' : okMessage;
      setToast({ kind: 'ok', text: msg });
      after?.();
      await load();
    } catch (e) {
      setToast({ kind: 'err', text: e instanceof Error ? e.message : 'Action failed.' });
    } finally {
      setBusy(false);
    }
  };

  const orders = data?.orders ?? [];
  const resultsByOrder = useMemo(() => {
    const visible = filterResultsForHospitalRole(data?.results ?? [], caps);
    return new Map(visible.map((r) => [r.lab_order_id, r]));
  }, [caps, data?.results]);

  const openCriticals = useMemo(
    () => (data?.criticals ?? []).filter((c) => c.status !== 'acknowledged'),
    [data?.criticals],
  );

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      if (!q) return true;
      return (
        o.barcode.toLowerCase().includes(q) ||
        o.test_name.toLowerCase().includes(q) ||
        o.section.toLowerCase().includes(q) ||
        (o.patient?.full_name ?? '').toLowerCase().includes(q) ||
        (o.patient?.mrn ?? '').toLowerCase().includes(q)
      );
    });
  }, [orders, search, statusFilter]);

  const entryCandidates = useMemo(
    () => orders.filter((o) => ['received', 'processing', 'to_verify'].includes(o.status)),
    [orders],
  );
  const selectedEntryOrder = entryCandidates.find((o) => o.id === entryOrderId) ?? entryCandidates[0] ?? null;
  const selectedEntryTest = selectedEntryOrder?.test_id
    ? (data?.tests ?? []).find((t) => t.id === selectedEntryOrder.test_id) ?? null
    : null;
  const existingEntryResult = selectedEntryOrder ? resultsByOrder.get(selectedEntryOrder.id) ?? null : null;

  const previewFlag: LabFlag = useMemo(() => {
    const num = entryNumeric.trim() === '' ? null : Number(entryNumeric);
    return computeLabFlag({
      valueNumeric: num !== null && Number.isFinite(num) ? num : null,
      refLow: selectedEntryTest?.ref_low ?? null,
      refHigh: selectedEntryTest?.ref_high ?? null,
      critLow: selectedEntryTest?.critical_low ?? null,
      critHigh: selectedEntryTest?.critical_high ?? null,
      manualFlag: entryManualFlag,
    });
  }, [entryManualFlag, entryNumeric, selectedEntryTest]);

  const toVerifyList = useMemo(
    () => filterResultsForHospitalRole(data?.results ?? [], caps).filter((r) => r.status === 'to_verify'),
    [caps, data?.results],
  );
  const signedResultsList = useMemo(
    () => filterResultsForHospitalRole(data?.results ?? [], caps).filter((r) => r.status === 'verified' || r.status === 'released'),
    [caps, data?.results],
  );

  const visibleTabs: Array<{ id: LabTab; label: string; count?: number }> = caps.cashierOnly
    ? [{ id: 'charges', label: 'Lab Charges', count: charges.length }]
    : [
        { id: 'worklist', label: 'Worklist', count: orders.filter((o) => !['verified', 'released', 'rejected'].includes(o.status)).length },
        { id: 'sample', label: 'Sample', count: (data?.samples ?? []).length },
        ...(caps.canEnter ? [{ id: 'entry' as const, label: 'Result entry', count: entryCandidates.length }] : []),
        ...(caps.canVerify || caps.canAckCritical ? [{ id: 'verification' as const, label: 'Verification', count: toVerifyList.length }] : []),
        { id: 'results', label: 'Results', count: signedResultsList.length },
        { id: 'catalogue', label: 'Test catalogue', count: (data?.tests ?? []).filter((t) => t.is_active).length },
        ...(caps.canManageQc ? [{ id: 'quality' as const, label: 'Quality and stock' }] : []),
        ...(caps.canViewCharges ? [{ id: 'charges' as const, label: 'Charges', count: charges.length }] : []),
      ];

  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <FlaskConical className="h-6 w-6" style={{ color: brandColor }} />
            <h1 className="text-2xl font-bold tracking-tight text-[#16132b]">Laboratory</h1>
          </div>
          <p className="mt-1 text-xs text-[#6b6485]">
            {hospitalName} · {caps.cashierOnly ? 'Charges view only (results hidden for billing roles).' : 'Doctor order -> sample -> entry -> verification -> signed release.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={() => void load()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-semibold text-[#16132b] hover:bg-[#faf9fd]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
          {caps.canOrder && (
            <button
              type="button"
              onClick={() => setShowOrderModal(true)}
              style={{ backgroundColor: brandColor }}
              className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white hover:opacity-95"
            >
              <Plus className="h-3.5 w-3.5" /> {labModuleEnabled ? 'New Lab Order' : 'Outside Referral'}
            </button>
          )}
        </div>
      </div>

      {/* Overdue Critical Alert Banner */}
      {!caps.cashierOnly && openCriticals.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs text-[#DC2626]">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-5 w-5 shrink-0" />
            <span>
              <strong>{openCriticals.length} unacknowledged critical lab value(s)</strong> — escalates until callback repeat-back is recorded.
            </span>
          </div>
          {caps.canAckCritical && (
            <button
              type="button"
              onClick={() => setCriticalTarget(openCriticals[0])}
              className="rounded-xl bg-[#DC2626] px-3 py-1.5 font-semibold text-white hover:opacity-95"
            >
              Call critical result
            </button>
          )}
        </div>
      )}

      {!labModuleEnabled && !caps.cashierOnly && (
        <div className="rounded-xl border border-[#CBD5E1] bg-[#F1F5F9] px-4 py-2.5 text-xs font-medium text-[#64748B]">
          Laboratory module is switched off for this hospital. New orders automatically become outside referrals.
        </div>
      )}

      {toast && (
        <div
          className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-xs font-medium ${
            toast.kind === 'ok'
              ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]'
              : 'border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]'
          }`}
        >
          <span className="flex items-center gap-2">
            {toast.kind === 'ok' ? <CheckCircle2 className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
            {toast.text}
          </span>
          <button type="button" onClick={() => setToast(null)} aria-label="Dismiss"><X className="h-3.5 w-3.5" /></button>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs text-[#DC2626]">
          <p className="font-semibold">Could not load live Laboratory data</p>
          <p className="mt-0.5">{error}</p>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-[#ebe7f5] pb-2">
        {visibleTabs.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              style={active ? { backgroundColor: '#EEECFE', color: '#4419C6' } : undefined}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                active ? '' : 'text-[#5d5878] hover:bg-white'
              }`}
            >
              {t.label}
              {t.count !== undefined && (
                <span className="ml-1.5 rounded-full bg-black/5 px-1.5 py-0.5 text-[10px]">{t.count}</span>
              )}
            </button>
          );
        })}
      </div>

      {/* ─── TAB 1: WORKLIST ─────────────────────────────────────────────── */}
      {tab === 'worklist' && !caps.cashierOnly && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-[#8c86a8]" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search barcode, patient, MRN, or test…"
                className="w-full rounded-xl border border-[#E2E8F0] bg-white py-2 pr-3 pl-8 text-xs outline-none focus:border-[#582BE8]"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | LabOrderStatus)}
              className="rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs outline-none focus:border-[#582BE8]"
            >
              <option value="all">All statuses</option>
              {(Object.keys(LAB_STATUS_META) as LabOrderStatus[]).map((st) => (
                <option key={st} value={st}>{LAB_STATUS_META[st].label}</option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-[#e7e3f3] bg-white shadow-sm">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#ebe7f5] bg-[#faf9fd] text-[10px] uppercase tracking-wider text-[#6b6485]">
                <tr>
                  <th className="px-4 py-3">Barcode</th>
                  <th className="px-4 py-3">Patient</th>
                  <th className="px-4 py-3">Test</th>
                  <th className="px-4 py-3">Priority</th>
                  <th className="px-4 py-3">Payment</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Waiting</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f1eef8]">
                {filteredOrders.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-[#6b6485]">
                      {loading ? 'Loading worklist…' : 'No laboratory orders match your filter.'}
                    </td>
                  </tr>
                ) : (
                  filteredOrders.map((o) => {
                    const payMeta = PAYMENT_BADGE_META[o.payment_status] ?? PAYMENT_BADGE_META.not_billed;
                    const overdue = isOrderOverdue(o, nowTick);
                    const allergies = data?.allergiesByPatient[o.patient_id] ?? [];
                    return (
                      <tr key={o.id} className="hover:bg-[#faf9fd]">
                        <td className="px-4 py-3 font-mono font-bold text-[#582BE8]">{o.barcode}</td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-[#16132b]">{o.patient?.full_name ?? 'Patient'}</p>
                          <p className="text-[10px] text-[#6b6485]">
                            {o.patient?.mrn} · {o.patient?.age_years}y {o.patient?.sex}
                            {allergies.length > 0 && <span className="ml-1 font-semibold text-[#DC2626]">· Allergy: {allergies[0]}</span>}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-[#16132b]">{o.test_name}</p>
                          <p className="text-[10px] text-[#6b6485]">{o.section} · {o.specimen_type}</p>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className="rounded-full border px-2 py-0.5 text-[10px] font-bold"
                            style={
                              o.priority === 'STAT'
                                ? { color: '#DC2626', backgroundColor: '#FEF2F2', borderColor: '#FECACA' }
                                : o.priority === 'Urgent'
                                  ? { color: '#C2410C', backgroundColor: '#FFF7ED', borderColor: '#FED7AA' }
                                  : { color: '#64748B', backgroundColor: '#F1F5F9', borderColor: '#CBD5E1' }
                            }
                          >
                            {o.priority}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className="rounded-full border px-2 py-0.5 text-[10px] font-bold"
                            style={{ color: payMeta.color, backgroundColor: payMeta.bg, borderColor: payMeta.border }}
                          >
                            {payMeta.label}
                          </span>
                        </td>
                        <td className="px-4 py-3"><StatusChip status={o.status} /></td>
                        <td className="px-4 py-3">
                          <span className={overdue ? 'font-bold text-[#DC2626]' : 'text-[#5d5878]'}>
                            {formatWaitDuration(o.created_at, nowTick)}
                            {overdue ? ' (Late)' : ''}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex flex-wrap justify-end gap-1.5">
                            {caps.canCollect && o.status === 'ordered' && (
                              <button type="button" onClick={() => setCollectTarget(o)} className="rounded-lg bg-[#1D4ED8] px-2.5 py-1 text-[11px] font-semibold text-white">Collect</button>
                            )}
                            {caps.canReceive && o.status === 'collected' && (
                              <button type="button" disabled={busy} onClick={() => void runAction({ action: 'receive_sample', orderId: o.id }, `Sample ${o.barcode} received.`)} className="rounded-lg bg-[#1D4ED8] px-2.5 py-1 text-[11px] font-semibold text-white disabled:opacity-50">Receive</button>
                            )}
                            {caps.canReceive && (o.status === 'collected' || o.status === 'received') && (
                              <button type="button" disabled={busy} onClick={() => void runAction({ action: 'start_processing', orderId: o.id }, `Started processing ${o.barcode}.`)} className="rounded-lg bg-[#582BE8] px-2.5 py-1 text-[11px] font-semibold text-white disabled:opacity-50">Start</button>
                            )}
                            {caps.canReceive && ['collected', 'received', 'processing'].includes(o.status) && (
                              <button type="button" onClick={() => setRejectTarget(o)} className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-2.5 py-1 text-[11px] font-semibold text-[#DC2626]">Reject</button>
                            )}
                            {caps.canEnter && ['received', 'processing'].includes(o.status) && (
                              <button type="button" onClick={() => { setEntryOrderId(o.id); setTab('entry'); }} className="rounded-lg border border-[#ddd5fa] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#4419C6]">Enter</button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ─── TAB 2: SAMPLE ───────────────────────────────────────────────── */}
      {tab === 'sample' && !caps.cashierOnly && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#e7e3f3] bg-white p-4">
            <ScanLine className="h-4 w-4 text-[#582BE8]" />
            <input
              value={barcodeScan}
              onChange={(e) => setBarcodeScan(e.target.value)}
              placeholder="Scan or type sample barcode (e.g. LAB-…)…"
              className="min-w-[220px] flex-1 rounded-xl border border-[#E2E8F0] px-3 py-2 font-mono text-xs outline-none focus:border-[#582BE8]"
            />
            <button
              type="button"
              onClick={() => {
                const match = orders.find((o) => o.barcode.toLowerCase() === barcodeScan.trim().toLowerCase());
                if (!match) {
                  setToast({ kind: 'err', text: `No order found for barcode "${barcodeScan.trim()}".` });
                  return;
                }
                setToast({ kind: 'ok', text: `Matched ${match.barcode}: ${match.test_name} (${match.patient?.full_name ?? ''}).` });
                if (caps.canReceive && match.status === 'collected') {
                  void runAction({ action: 'receive_sample', orderId: match.id }, `Received ${match.barcode}.`);
                }
              }}
              className="rounded-xl bg-[#582BE8] px-4 py-2 text-xs font-semibold text-white"
            >
              Scan
            </button>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            {(data?.samples ?? []).length === 0 ? (
              <div className="col-span-full rounded-2xl border border-[#e7e3f3] bg-white p-8 text-center text-xs text-[#6b6485]">
                No collected samples recorded yet.
              </div>
            ) : (
              (data?.samples ?? []).map((s) => {
                const ord = orders.find((o) => o.id === s.lab_order_id);
                return (
                  <div
                    key={s.id}
                    className={`rounded-2xl border bg-white p-4 text-xs shadow-sm ${
                      s.is_incident ? 'border-[#FECACA] bg-[#FEF2F2]' : 'border-[#e7e3f3]'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-mono text-sm font-bold text-[#582BE8]">{s.barcode}</p>
                        <p className="font-semibold text-[#16132b]">{ord?.test_name ?? 'Test'} · {s.sample_type}</p>
                        <p className="text-[11px] text-[#6b6485]">
                          Collector: {s.collector_name} · Collected: {new Date(s.collected_at).toLocaleString()}
                        </p>
                        {s.received_at && (
                          <p className="text-[11px] text-[#1D4ED8]">Received by {s.received_by_name} at {new Date(s.received_at).toLocaleString()}</p>
                        )}
                        <p className="mt-1 text-[11px]">
                          Condition: <strong className={s.status === 'rejected' ? 'text-[#DC2626]' : 'text-[#15803D]'}>{s.condition.replace('_', ' ')}</strong>
                          {s.is_incident && <span className="ml-2 rounded-full bg-[#DC2626] px-2 py-0.5 text-[10px] font-bold text-white">INCIDENT</span>}
                        </p>
                        {s.rejection_reason && <p className="mt-1 text-[#DC2626]">Rejected: {s.rejection_reason} {s.rejection_note ? `— ${s.rejection_note}` : ''}</p>}
                      </div>
                      <div className="flex flex-col gap-1.5">
                        {ord && (
                          <button
                            type="button"
                            onClick={() => setPrintTarget({ mode: 'label', order: ord })}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#ddd5fa] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#4419C6]"
                          >
                            <Printer className="h-3 w-3" /> Print label
                          </button>
                        )}
                        {caps.canReceive && ord && s.status !== 'rejected' && (
                          <button
                            type="button"
                            onClick={() => setRejectTarget(ord)}
                            className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-2.5 py-1 text-[11px] font-semibold text-[#DC2626]"
                          >
                            Request new sample
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* ─── TAB 3: RESULT ENTRY ─────────────────────────────────────────── */}
      {tab === 'entry' && caps.canEnter && (
        <div className="rounded-2xl border border-[#e7e3f3] bg-white p-5 text-xs shadow-sm">
          <h2 className="text-sm font-bold text-[#16132b]">Result Entry</h2>
          <p className="mt-0.5 text-[#6b6485]">Values lock the approved reference range snapshot used today. Duplicate machine message IDs are automatically ignored.</p>
          {entryCandidates.length === 0 ? (
            <p className="py-8 text-center text-[#6b6485]">No received or processing orders awaiting result entry.</p>
          ) : (
            <div className="mt-4 space-y-4">
              <div>
                <label className="mb-1 block font-semibold">Select Order</label>
                <select
                  value={selectedEntryOrder?.id ?? ''}
                  onChange={(e) => {
                    const id = e.target.value;
                    setEntryOrderId(id);
                    const ex = resultsByOrder.get(id);
                    setEntryNumeric(ex?.value_numeric !== null && ex?.value_numeric !== undefined ? String(ex.value_numeric) : '');
                    setEntryText(ex?.value_text ?? '');
                    setEntryMethod(ex?.method ?? '');
                    setEntryComment(ex?.comment ?? '');
                  }}
                  className="w-full rounded-xl border border-[#E2E8F0] px-3 py-2 outline-none focus:border-[#582BE8]"
                >
                  {entryCandidates.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.barcode} — {o.test_name} — {o.patient?.full_name} ({o.patient?.mrn}) [{o.status}]
                    </option>
                  ))}
                </select>
              </div>

              {selectedEntryOrder && (
                <>
                  <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[#ebe7f5] bg-[#faf9fd] px-3 py-2.5">
                    <span>Reference range:{' '}<strong>{selectedEntryTest ? formatEffectiveRefRange({ refLow: selectedEntryTest.ref_low, refHigh: selectedEntryTest.ref_high, refText: selectedEntryTest.ref_text, unit: selectedEntryTest.unit }) : 'Free entry'}</strong></span>
                    <span>Unit: <strong>{selectedEntryTest?.unit || '—'}</strong></span>
                    <span>Detected flag: <FlagChip flag={previewFlag} /></span>
                    {existingEntryResult?.return_reason && (
                      <span className="text-[#C2410C]">Returned: {existingEntryResult.return_reason}</span>
                    )}
                  </div>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block font-semibold">Numeric Value</label>
                      <input type="number" step="any" value={entryNumeric} onChange={(e) => { setEntryNumeric(e.target.value); if (e.target.value) setEntryText(e.target.value); }} className="w-full rounded-xl border border-[#E2E8F0] px-3 py-2 outline-none focus:border-[#582BE8]" />
                    </div>
                    <div>
                      <label className="mb-1 block font-semibold">Text Value *</label>
                      <input value={entryText} onChange={(e) => setEntryText(e.target.value)} className="w-full rounded-xl border border-[#E2E8F0] px-3 py-2 outline-none focus:border-[#582BE8]" placeholder="e.g. 13.8 or Negative" />
                    </div>
                    <div>
                      <label className="mb-1 block font-semibold">Qualitative Flag</label>
                      <select value={entryManualFlag} onChange={(e) => setEntryManualFlag(e.target.value as LabFlag)} className="w-full rounded-xl border border-[#E2E8F0] px-3 py-2 outline-none focus:border-[#582BE8]">
                        <option value="normal">Normal</option>
                        <option value="abnormal">Abnormal</option>
                        <option value="critical">Critical</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block font-semibold">Method / Analyzer</label>
                      <input value={entryMethod} onChange={(e) => setEntryMethod(e.target.value)} className="w-full rounded-xl border border-[#E2E8F0] px-3 py-2 outline-none focus:border-[#582BE8]" />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="mb-1 block font-semibold">Analyzer Message ID (optional idempotency)</label>
                      <input value={entryMachineMsgId} onChange={(e) => setEntryMachineMsgId(e.target.value)} className="w-full rounded-xl border border-[#E2E8F0] px-3 py-2 font-mono outline-none focus:border-[#582BE8]" placeholder="Prevents duplicate analyzer imports" />
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold">Comment</label>
                    <textarea rows={2} value={entryComment} onChange={(e) => setEntryComment(e.target.value)} className="w-full rounded-xl border border-[#E2E8F0] px-3 py-2 outline-none focus:border-[#582BE8]" />
                  </div>
                  <div className="flex flex-wrap justify-end gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void runAction({
                        action: 'save_result',
                        orderId: selectedEntryOrder.id,
                        valueNumeric: entryNumeric === '' ? null : Number(entryNumeric),
                        valueText: entryText,
                        unit: selectedEntryTest?.unit ?? '',
                        method: entryMethod,
                        comment: entryComment,
                        flag: previewFlag,
                        machineMessageId: entryMachineMsgId || null,
                      }, 'Draft result saved.')}
                      className="rounded-xl border border-[#ddd5fa] bg-white px-4 py-2 font-semibold text-[#4419C6] disabled:opacity-50"
                    >
                      Save draft
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void runAction({
                        action: 'submit_result',
                        orderId: selectedEntryOrder.id,
                        valueNumeric: entryNumeric === '' ? null : Number(entryNumeric),
                        valueText: entryText,
                        unit: selectedEntryTest?.unit ?? '',
                        method: entryMethod,
                        comment: entryComment,
                        flag: previewFlag,
                        machineMessageId: entryMachineMsgId || null,
                      }, 'Result submitted for verification.', () => {
                        setEntryNumeric(''); setEntryText(''); setEntryComment(''); setEntryMachineMsgId('');
                      })}
                      className="rounded-xl bg-[#C2410C] px-4 py-2 font-semibold text-white disabled:opacity-50"
                    >
                      {busy ? 'Submitting…' : 'Submit for verification'}
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* ─── TAB 4: VERIFICATION ─────────────────────────────────────────── */}
      {tab === 'verification' && (caps.canVerify || caps.canAckCritical) && (
        <div className="space-y-4">
          {toVerifyList.length === 0 ? (
            <div className="rounded-2xl border border-[#e7e3f3] bg-white p-8 text-center text-xs text-[#6b6485]">
              No results currently waiting for verification.
            </div>
          ) : (
            toVerifyList.map((r) => {
              const ord = orders.find((o) => o.id === r.lab_order_id);
              const earlier = (data?.results ?? []).filter(
                (prev) => prev.patient_id === r.patient_id && prev.test_name_snapshot === r.test_name_snapshot && prev.id !== r.id && ['verified', 'released'].includes(prev.status),
              );
              const check = canVerifyResult({
                enteredBy: r.entered_by,
                verifierUserId: currentUserId ?? '',
                hasVerifyPermission: caps.canVerify,
                smallHospitalPolicyEnabled: Boolean(data?.singlePersonPolicyEnabled),
                hasSmallHospitalOverridePermission: caps.canSmallHospitalOverride,
                singlePersonReason: verifySingleReason,
              });
              const openCrit = openCriticals.find((c) => c.lab_order_id === r.lab_order_id);
              return (
                <div key={r.id} className="space-y-3 rounded-2xl border border-[#FED7AA] bg-white p-5 text-xs shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-bold text-[#16132b]">{r.test_name_snapshot} — {ord?.patient?.full_name} ({ord?.patient?.mrn})</p>
                      <p className="text-[#6b6485]">Entered by <strong>{r.entered_by_name}</strong> · Barcode <span className="font-mono">{ord?.barcode}</span></p>
                    </div>
                    <FlagChip flag={r.flag} />
                  </div>
                  <div className="grid gap-3 md:grid-cols-2">
                    <div className="rounded-xl border border-[#E2E8F0] bg-[#faf9fd] p-3">
                      <p className="text-[10px] font-bold uppercase text-[#6b6485]">Current Result</p>
                      <p className="mt-1 text-lg font-bold text-[#16132b]">{r.value_text} {r.unit_snapshot}</p>
                      <p className="text-[#6b6485]">Range: {formatEffectiveRefRange({ refLow: r.ref_low_snapshot, refHigh: r.ref_high_snapshot, refText: r.ref_text_snapshot, unit: r.unit_snapshot })}</p>
                      {r.comment && <p className="mt-1">Note: {r.comment}</p>}
                    </div>
                    <div className="rounded-xl border border-[#E2E8F0] bg-[#faf9fd] p-3">
                      <p className="text-[10px] font-bold uppercase text-[#6b6485]">Earlier Verified Results</p>
                      {earlier.length === 0 ? (
                        <p className="mt-1 text-[#6b6485]">No earlier results for this test.</p>
                      ) : (
                        earlier.slice(0, 3).map((e) => (
                          <p key={e.id} className="mt-1"><strong>{e.value_text} {e.unit_snapshot}</strong> · {e.flag} · {e.verified_at ? new Date(e.verified_at).toLocaleDateString() : ''}</p>
                        ))
                      )}
                    </div>
                  </div>
                  {r.entered_by === currentUserId && (
                    <div className="rounded-xl border border-[#FED7AA] bg-[#FFF7ED] p-3 text-[#C2410C]">
                      <p className="font-semibold">Same-person verification guard active.</p>
                      {data?.singlePersonPolicyEnabled && caps.canSmallHospitalOverride ? (
                        <input
                          value={verifySingleReason}
                          onChange={(e) => setVerifySingleReason(e.target.value)}
                          placeholder="Required reason for small-hospital single-person verification…"
                          className="mt-2 w-full rounded-lg border border-[#FDBA74] bg-white px-3 py-1.5 text-xs text-[#16132b]"
                        />
                      ) : (
                        <p className="mt-0.5">A different senior verifier must verify this result.</p>
                      )}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <input
                      value={returnReasonMap[r.lab_order_id] ?? ''}
                      onChange={(e) => setReturnReasonMap((m) => ({ ...m, [r.lab_order_id]: e.target.value }))}
                      placeholder="Return reason (if returning to technician)…"
                      className="min-w-[220px] flex-1 rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs outline-none"
                    />
                    <div className="flex flex-wrap gap-2">
                      {caps.canVerify && (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void runAction({ action: 'return_result', orderId: r.lab_order_id, reason: returnReasonMap[r.lab_order_id] ?? '' }, 'Returned to lab technician.')}
                            className="rounded-xl border border-[#FDBA74] bg-[#FFF7ED] px-3 py-2 font-semibold text-[#C2410C]"
                          >
                            Return
                          </button>
                          <button
                            type="button"
                            disabled={busy || !check.allowed}
                            onClick={() => void runAction({ action: 'verify_result', orderId: r.lab_order_id, singlePersonReason: verifySingleReason }, 'Result verified and returned to patient chart.', () => setVerifySingleReason(''))}
                            className="rounded-xl bg-[#15803D] px-4 py-2 font-semibold text-white disabled:opacity-45"
                          >
                            Verify
                          </button>
                        </>
                      )}
                      {openCrit && caps.canAckCritical && (
                        <button type="button" onClick={() => setCriticalTarget(openCrit)} className="rounded-xl bg-[#DC2626] px-3 py-2 font-semibold text-white">
                          Call critical result
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* ─── TAB 5: RESULTS (Signed reports) ─────────────────────────────── */}
      {tab === 'results' && !caps.cashierOnly && (
        <div className="space-y-3">
          {signedResultsList.length === 0 ? (
            <div className="rounded-2xl border border-[#e7e3f3] bg-white p-8 text-center text-xs text-[#6b6485]">
              No verified or released reports yet.
            </div>
          ) : (
            signedResultsList.map((r) => {
              const ord = orders.find((o) => o.id === r.lab_order_id);
              const openCrit = openCriticals.find((c) => c.lab_order_id === r.lab_order_id);
              return (
                <div key={r.id} className="rounded-2xl border border-[#e7e3f3] bg-white p-4 text-xs shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-bold text-[#16132b]">{r.test_name_snapshot}</p>
                        <StatusChip status={r.status === 'released' ? 'released' : 'verified'} />
                        <FlagChip flag={r.flag} />
                        <span className="rounded-full bg-[#f4f1fd] px-2 py-0.5 text-[10px] font-semibold text-[#4419C6]">v{r.current_version}</span>
                        {r.is_sensitive && <span className="rounded-full border border-[#FED7AA] bg-[#FFF7ED] px-2 py-0.5 text-[10px] font-semibold text-[#C2410C]">Sensitive</span>}
                      </div>
                      <p className="mt-1 text-[#6b6485]">
                        {ord?.patient?.full_name} ({ord?.patient?.mrn}) · Barcode <span className="font-mono">{ord?.barcode}</span>
                      </p>
                      <p className="mt-1.5 text-sm font-bold text-[#16132b]">
                        {r.value_text} {r.unit_snapshot}
                        <span className="ml-2 text-xs font-normal text-[#6b6485]">
                          (Range: {formatEffectiveRefRange({ refLow: r.ref_low_snapshot, refHigh: r.ref_high_snapshot, refText: r.ref_text_snapshot, unit: r.unit_snapshot })})
                        </span>
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#6b6485]">
                        Verified by {r.verified_by_name}
                        {r.single_person_exception ? ` (Single-person policy: ${r.single_person_reason})` : ''}
                        {r.released_at ? ` · Released by ${r.released_by_name}` : ''}
                        {r.acknowledged_at ? ` · Acknowledged by ${r.acknowledged_by_name}` : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {ord && (
                        <button type="button" onClick={() => setPrintTarget({ mode: 'report', order: ord })} className="inline-flex items-center gap-1 rounded-lg border border-[#ddd5fa] bg-white px-2.5 py-1.5 font-semibold text-[#4419C6]">
                          <Printer className="h-3.5 w-3.5" /> Print
                        </button>
                      )}
                      {caps.canRelease && !r.acknowledged_at && (
                        <button type="button" disabled={busy} onClick={() => void runAction({ action: 'acknowledge_report', orderId: r.lab_order_id }, 'Report acknowledged.')} className="rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] px-2.5 py-1.5 font-semibold text-[#15803D]">
                          Acknowledge
                        </button>
                      )}
                      {caps.canRelease && r.status === 'verified' && ord && (
                        <button type="button" onClick={() => { setCounsellingChecked(false); setReleaseConfirmOrder(ord); }} className="rounded-lg bg-[#15803D] px-2.5 py-1.5 font-semibold text-white">
                          Release
                        </button>
                      )}
                      {caps.canVerify && (
                        <button type="button" onClick={() => setAmendTarget(r)} className="rounded-lg border border-[#FDBA74] bg-[#FFF7ED] px-2.5 py-1.5 font-semibold text-[#C2410C]">
                          Amend
                        </button>
                      )}
                      {openCrit && caps.canAckCritical && (
                        <button type="button" onClick={() => setCriticalTarget(openCrit)} className="rounded-lg bg-[#DC2626] px-2.5 py-1.5 font-semibold text-white">
                          Call critical
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* ─── TAB 6: TEST CATALOGUE ───────────────────────────────────────── */}
      {tab === 'catalogue' && !caps.cashierOnly && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-xs text-[#6b6485]">Prices come live from Hospital Settings service tariffs (ETB effective-dated).</p>
            {caps.canManageCatalogue && (
              <button type="button" onClick={() => setTestModal({ open: true, editing: null })} className="inline-flex items-center gap-1.5 rounded-xl bg-[#582BE8] px-3 py-2 text-xs font-semibold text-white">
                <Plus className="h-3.5 w-3.5" /> Add test
              </button>
            )}
          </div>
          <div className="overflow-x-auto rounded-2xl border border-[#e7e3f3] bg-white shadow-sm">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#ebe7f5] bg-[#faf9fd] text-[10px] uppercase text-[#6b6485]">
                <tr>
                  <th className="px-4 py-3">Test</th>
                  <th className="px-4 py-3">Sample</th>
                  <th className="px-4 py-3">Approved Range</th>
                  <th className="px-4 py-3">Target Time</th>
                  <th className="px-4 py-3">Live Price</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f1eef8]">
                {(data?.tests ?? []).length === 0 ? (
                  <tr><td colSpan={7} className="px-4 py-8 text-center text-[#6b6485]">No laboratory tests added yet.</td></tr>
                ) : (
                  (data?.tests ?? []).map((t) => {
                    const effPrice = evaluatePriceOnDate(data?.servicePrices ?? [], t.service_code, today);
                    return (
                      <tr key={t.id}>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-[#16132b]">{t.test_name}</p>
                          <p className="font-mono text-[10px] text-[#6b6485]">{t.test_code} · {t.section}{t.is_sensitive ? ' · Sensitive' : ''}</p>
                        </td>
                        <td className="px-4 py-3">{t.sample_type}</td>
                        <td className="px-4 py-3">{formatEffectiveRefRange({ refLow: t.ref_low, refHigh: t.ref_high, refText: t.ref_text, unit: t.unit })}</td>
                        <td className="px-4 py-3">{t.target_turnaround_min} min</td>
                        <td className="px-4 py-3 font-semibold">{effPrice !== null ? `${currency} ${effPrice.toLocaleString()}` : 'Unset'}</td>
                        <td className="px-4 py-3">
                          <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${t.is_active ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]' : 'border-[#CBD5E1] bg-[#F1F5F9] text-[#64748B]'}`}>
                            {t.is_active ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          {caps.canManageCatalogue && (
                            <div className="flex justify-end gap-1.5">
                              <button type="button" onClick={() => setTestModal({ open: true, editing: t })} className="rounded-lg border border-[#ddd5fa] px-2.5 py-1 text-[11px] font-semibold text-[#4419C6]">Edit</button>
                              {t.is_active && (
                                <button type="button" onClick={() => setDeactivateTarget(t)} className="rounded-lg border border-[#FECACA] px-2.5 py-1 text-[11px] font-semibold text-[#DC2626]">Deactivate</button>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ─── TAB 7: QUALITY AND STOCK ────────────────────────────────────── */}
      {tab === 'quality' && caps.canManageQc && (
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="space-y-3 rounded-2xl border border-[#e7e3f3] bg-white p-5 text-xs shadow-sm">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2"><ClipboardCheck className="h-4 w-4 text-[#582BE8]" /><h2 className="text-sm font-bold text-[#16132b]">Control Checks (QC)</h2></div>
              <button type="button" onClick={() => setShowQcModal(true)} className="rounded-xl bg-[#582BE8] px-3 py-1.5 font-semibold text-white">Record check</button>
            </div>
            {(data?.qcChecks ?? []).length === 0 ? (
              <p className="py-6 text-center text-[#6b6485]">No QC checks recorded yet.</p>
            ) : (
              (data?.qcChecks ?? []).map((qc) => (
                <div key={qc.id} className="rounded-xl border border-[#ebe7f5] bg-[#faf9fd] p-3">
                  <div className="flex items-center justify-between">
                    <p className="font-semibold text-[#16132b]">{qc.control_material} ({qc.control_level})</p>
                    <span
                      className="rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase"
                      style={
                        qc.outcome === 'fail'
                          ? { color: '#DC2626', backgroundColor: '#FEF2F2', borderColor: '#FECACA' }
                          : qc.outcome === 'warn'
                            ? { color: '#C2410C', backgroundColor: '#FFF7ED', borderColor: '#FED7AA' }
                            : { color: '#15803D', backgroundColor: '#F0FDF4', borderColor: '#BBF7D0' }
                      }
                    >
                      {qc.outcome}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[#6b6485]">Measured: {qc.measured_value ?? '—'} {qc.unit} · {qc.section} · {qc.recorded_by_name}</p>
                  {qc.corrective_action && <p className="mt-1 text-[#C2410C]">Action: {qc.corrective_action}</p>}
                </div>
              ))
            )}
          </div>

          <div className="space-y-3 rounded-2xl border border-[#e7e3f3] bg-white p-5 text-xs shadow-sm">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2"><TestTube2 className="h-4 w-4 text-[#582BE8]" /><h2 className="text-sm font-bold text-[#16132b]">Reagent Batches</h2></div>
              <button type="button" onClick={() => setShowReagentModal(true)} className="rounded-xl bg-[#582BE8] px-3 py-1.5 font-semibold text-white">Receive reagent</button>
            </div>
            {(data?.reagents ?? []).length === 0 ? (
              <p className="py-6 text-center text-[#6b6485]">No reagent batches logged yet.</p>
            ) : (
              (data?.reagents ?? []).map((rb) => {
                const daysLeft = Math.ceil((new Date(`${rb.expiry_date}T00:00:00`).getTime() - nowTick) / 86400000);
                const low = rb.quantity <= rb.reorder_level;
                const expired = daysLeft < 0;
                return (
                  <div key={rb.id} className="rounded-xl border border-[#ebe7f5] bg-[#faf9fd] p-3">
                    <div className="flex items-center justify-between">
                      <p className="font-semibold text-[#16132b]">{rb.reagent_name}</p>
                      <span className="font-mono text-[10px] text-[#6b6485]">Lot {rb.lot_number}</span>
                    </div>
                    <p className="mt-0.5 text-[#6b6485]">
                      Qty: <strong className={low ? 'text-[#C2410C]' : ''}>{rb.quantity} {rb.unit}</strong> · Expiry:{' '}
                      <strong className={expired ? 'text-[#DC2626]' : daysLeft <= 30 ? 'text-[#C2410C]' : ''}>
                        {rb.expiry_date}{expired ? ' (Expired)' : daysLeft <= 30 ? ` (${daysLeft}d left)` : ''}
                      </strong>
                    </p>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* ─── TAB 8: CHARGES (Cashier-safe — zero results exposed!) ───────── */}
      {tab === 'charges' && caps.canViewCharges && (
        <div className="overflow-x-auto rounded-2xl border border-[#e7e3f3] bg-white shadow-sm">
          <div className="flex items-center gap-2 border-b border-[#ebe7f5] bg-[#faf9fd] px-4 py-3 text-xs font-semibold text-[#16132b]">
            <CreditCard className="h-4 w-4 text-[#582BE8]" /> Test Charges (results strictly hidden)
          </div>
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#ebe7f5] text-[10px] uppercase text-[#6b6485]">
              <tr>
                <th className="px-4 py-3">Barcode</th>
                <th className="px-4 py-3">Patient</th>
                <th className="px-4 py-3">Test</th>
                <th className="px-4 py-3">Invoice</th>
                <th className="px-4 py-3">Amount</th>
                <th className="px-4 py-3">Payment</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f1eef8]">
              {charges.length === 0 ? (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-[#6b6485]">No laboratory charges found.</td></tr>
              ) : (
                charges.map((c) => {
                  const pm = PAYMENT_BADGE_META[c.payment_status] ?? PAYMENT_BADGE_META.not_billed;
                  return (
                    <tr key={c.lab_order_id}>
                      <td className="px-4 py-3 font-mono font-bold text-[#582BE8]">{c.barcode}</td>
                      <td className="px-4 py-3">{c.patient_name} ({c.patient_mrn})</td>
                      <td className="px-4 py-3">{c.test_name}</td>
                      <td className="px-4 py-3 font-mono">{c.invoice_number ?? '—'}</td>
                      <td className="px-4 py-3 font-semibold">{c.amount_etb !== null ? `${currency} ${Number(c.amount_etb).toLocaleString()}` : '—'}</td>
                      <td className="px-4 py-3">
                        <span className="rounded-full border px-2 py-0.5 text-[10px] font-bold" style={{ color: pm.color, backgroundColor: pm.bg, borderColor: pm.border }}>
                          {pm.label}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* ─── MODALS ──────────────────────────────────────────────────────── */}
      {showOrderModal && (
        <NewLabOrderModal
          patients={data?.patients ?? []}
          tests={data?.tests ?? []}
          servicePrices={data?.servicePrices ?? []}
          allergiesByPatient={data?.allergiesByPatient ?? {}}
          outsideReferralMode={!labModuleEnabled}
          busy={busy}
          onClose={() => setShowOrderModal(false)}
          onSubmit={(p) =>
            void runAction(
              { action: 'create_order', ...p },
              labModuleEnabled ? 'Lab order created and queued.' : 'Outside referral order created.',
              () => setShowOrderModal(false),
            )
          }
        />
      )}

      {collectTarget && (
        <CollectSampleModal
          order={collectTarget}
          busy={busy}
          onClose={() => setCollectTarget(null)}
          onSubmit={(p) =>
            void runAction(
              { action: 'collect_sample', ...p },
              `Sample ${collectTarget.barcode} collected.`,
              () => setCollectTarget(null),
            )
          }
        />
      )}

      {rejectTarget && (
        <RejectSampleModal
          order={rejectTarget}
          busy={busy}
          onClose={() => setRejectTarget(null)}
          onSubmit={(p) =>
            void runAction(
              { action: 'reject_sample', ...p },
              p.condition === 'wrong_patient'
                ? 'Sample rejected and wrong-patient incident recorded.'
                : 'Sample rejected; doctor and nurse alerted.',
              () => setRejectTarget(null),
            )
          }
        />
      )}

      {criticalTarget && (
        <CriticalCallModal
          notification={criticalTarget}
          busy={busy}
          onClose={() => setCriticalTarget(null)}
          onSubmit={(p) =>
            void runAction(
              { action: 'acknowledge_critical_call', ...p },
              'Critical callback acknowledged with repeat-back.',
              () => setCriticalTarget(null),
            )
          }
        />
      )}

      {amendTarget && (
        <AmendResultModal
          result={amendTarget}
          busy={busy}
          onClose={() => setAmendTarget(null)}
          onSubmit={(p) =>
            void runAction(
              { action: 'amend_result', ...p },
              `Amended to v${amendTarget.current_version + 1}. Previous version preserved.`,
              () => setAmendTarget(null),
            )
          }
        />
      )}

      {printTarget && (
        <PrintLabModal
          mode={printTarget.mode}
          order={printTarget.order}
          result={resultsByOrder.get(printTarget.order.id) ?? null}
          versions={(data?.versions ?? []).filter((v) => v.lab_order_id === printTarget.order.id)}
          hospitalName={hospitalName}
          logoUrl={liveLogoUrl}
          brandColor={brandColor}
          onClose={() => setPrintTarget(null)}
          onPrinted={() =>
            void callLaboratoryAdmin({
              action: 'log_report_print',
              hospitalId: hospital.id,
              orderId: printTarget.order.id,
              printKind: printTarget.mode,
            }).catch(() => undefined)
          }
        />
      )}

      {releaseConfirmOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#16132b]/55 p-4 backdrop-blur-[2px]" onClick={() => !busy && setReleaseConfirmOrder(null)}>
          <div role="dialog" aria-modal="true" className="w-full max-w-md rounded-2xl border border-[#e0dbf0] bg-white p-6 text-xs shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-sm font-bold text-[#16132b]">Release Signed Report to Patient App</h3>
            <p className="mt-2 text-[#5d5878]">
              Patient notice will say only: <em>&ldquo;{buildDiscreetPatientNotice(false).message}&rdquo;</em>
            </p>
            {releaseConfirmOrder.is_sensitive && (
              <label className="mt-3 flex items-start gap-2 rounded-xl border border-[#FED7AA] bg-[#FFF7ED] p-3 text-[#16132b]">
                <input type="checkbox" checked={counsellingChecked} onChange={(e) => setCounsellingChecked(e.target.checked)} className="mt-0.5 accent-[#C2410C]" />
                <span>Sensitive result: confirm hospital counselling rule has been completed before displaying values in the patient app.</span>
              </label>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" disabled={busy} onClick={() => setReleaseConfirmOrder(null)} className="rounded-xl border border-[#e0dbf0] px-4 py-2 font-semibold text-[#5d5878]">Cancel</button>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void runAction(
                    { action: 'release_result', orderId: releaseConfirmOrder.id, counsellingConfirmed: releaseConfirmOrder.is_sensitive ? counsellingChecked : true },
                    'Report released with discreet patient notice.',
                    () => setReleaseConfirmOrder(null),
                  )
                }
                className="rounded-xl bg-[#15803D] px-4 py-2 font-semibold text-white disabled:opacity-50"
              >
                {busy ? 'Releasing…' : 'Confirm Release'}
              </button>
            </div>
          </div>
        </div>
      )}

      {testModal.open && (
        <TestCatalogueModal
          initial={testModal.editing}
          sections={sections}
          busy={busy}
          onClose={() => setTestModal({ open: false, editing: null })}
          onSubmit={(p) =>
            void runAction(
              { action: 'save_test', ...p },
              'Lab test saved and reference ranges approved.',
              () => setTestModal({ open: false, editing: null }),
            )
          }
        />
      )}

      {deactivateTarget && (
        <LabConfirmModal
          danger
          busy={busy}
          title="Deactivate Lab Test"
          message={`Deactivate "${deactivateTarget.test_name}" (${deactivateTarget.test_code})? Past orders and signed results stay intact.`}
          confirmLabel="Deactivate"
          onCancel={() => setDeactivateTarget(null)}
          onConfirm={() =>
            void runAction(
              { action: 'deactivate_test', testId: deactivateTarget.id },
              `${deactivateTarget.test_code} deactivated.`,
              () => setDeactivateTarget(null),
            )
          }
        />
      )}

      {showQcModal && (
        <RecordQcModal
          sections={sections}
          busy={busy}
          onClose={() => setShowQcModal(false)}
          onSubmit={(p) => void runAction({ action: 'record_qc', ...p }, 'Quality check recorded.', () => setShowQcModal(false))}
        />
      )}

      {showReagentModal && (
        <ReceiveReagentModal
          sections={sections}
          busy={busy}
          onClose={() => setShowReagentModal(false)}
          onSubmit={(p) => void runAction({ action: 'receive_reagent', ...p }, 'Reagent batch received.', () => setShowReagentModal(false))}
        />
      )}
    </div>
  );
}
