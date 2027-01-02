import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CreditCard,
  FlaskConical,
  Plus,
  RefreshCw,
  Search,
  Siren,
  Stethoscope,
  X,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { HmsPageProps } from '../hms/HmsPages';
import {
  EXEMPTION_LABELS,
  FEE_STAGE_LABELS,
  VISIT_PAYER_LABELS,
  VISIT_STATUS_META,
  type ClinicalVisitRow,
  type VisitEntryRoute,
  type VisitQueueTab,
} from './types';
import { filterVisitsByQueueTab } from './visitLogic';
import { loadHospitalVisits, startOutpatientVisit } from './visitsApi';

interface QuickPatientOption {
  id: string;
  mrn: string;
  full_name: string;
  phone: string;
  fayda_fin: string | null;
  payer_type: string;
  card_expires_at: string | null;
}

export default function VisitQueueBoard({
  hospital,
  config,
  activeBranchId,
  activeRole,
  liveBrandColor,
  onOpenVisit,
}: HmsPageProps & { onOpenVisit: (visitId: string) => void }) {
  const accent = /^#[0-9a-fA-F]{6}$/.test(liveBrandColor ?? '') ? String(liveBrandColor) : '#582BE8';
  const roleId = (activeRole?.id ?? '').toLowerCase();
  const departments = config.organization?.departments ?? [];

  const defaultTab: VisitQueueTab =
    roleId === 'cashier'
      ? 'cashier'
      : ['nurse', 'triage_nurse', 'registered_nurse', 'staff_nurse', 'midwife'].includes(roleId)
        ? 'triage'
        : ['doctor', 'physician', 'specialist', 'surgeon'].includes(roleId)
          ? 'doctor'
          : 'active';

  const [tab, setTab] = useState<VisitQueueTab>(defaultTab);
  const [deptFilter, setDeptFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [visits, setVisits] = useState<ClinicalVisitRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Start Visit Modal (walk-in, returning, app booking, emergency)
  const [showStart, setShowStart] = useState(false);
  const [ptSearch, setPtSearch] = useState('');
  const [ptOptions, setPtOptions] = useState<QuickPatientOption[]>([]);
  const [selectedPt, setSelectedPt] = useState<QuickPatientOption | null>(null);
  const [entryRoute, setEntryRoute] = useState<VisitEntryRoute>('returning');
  const [exemption, setExemption] = useState('');
  const [complaint, setComplaint] = useState('');
  const [starting, setStarting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const rows = await loadHospitalVisits(hospital.id, activeBranchId);
      setVisits(rows);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load visit queues.");
    } finally {
      setLoading(false);
    }
  }, [activeBranchId, hospital.id]);

  useEffect(() => {
    void load();
  }, [load]);

  // Realtime sync across Reception, Cashier, Triage, Doctor & Waiting Test!
  useEffect(() => {
    const ch = supabase
      .channel(`visits-board-${hospital.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'clinical_visits', filter: `hospital_id=eq.${hospital.id}` }, () => { void load(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'lab_orders', filter: `hospital_id=eq.${hospital.id}` }, () => { void load(); })
      .subscribe();
    return () => { void supabase.removeChannel(ch); };
  }, [hospital.id, load]);

  useEffect(() => {
    if (!showStart) return;
    const t = setTimeout(async () => {
      const safe = ptSearch.trim().replace(/[,()]/g, '');
      let q = supabase
        .from('clinical_patients')
        .select('id, mrn, full_name, phone, fayda_fin, payer_type, card_expires_at')
        .eq('hospital_id', hospital.id)
        .neq('status', 'merged')
        .neq('status', 'deactivated')
        .order('created_at', { ascending: false })
        .limit(12);
      if (safe) {
        q = q.or(`full_name.ilike.%${safe}%,mrn.ilike.%${safe}%,phone.ilike.%${safe}%,fayda_fin.ilike.%${safe}%`);
      }
      const { data } = await q;
      setPtOptions((data ?? []) as QuickPatientOption[]);
    }, 180);
    return () => clearTimeout(t);
  }, [hospital.id, ptSearch, showStart]);

  const counts = useMemo(() => {
    const c = (t: VisitQueueTab) => filterVisitsByQueueTab(visits, t).length;
    return {
      active: c('active'),
      cashier: c('cashier'),
      triage: c('triage'),
      doctor: c('doctor'),
      waiting_test: c('waiting_test'),
      exceptions: c('exceptions'),
      completed: c('completed'),
    };
  }, [visits]);

  const visible = useMemo(
    () => filterVisitsByQueueTab(visits, tab, deptFilter, query),
    [deptFilter, query, tab, visits],
  );

  const handleStartVisit = async (forceEmergency = false) => {
    if (!selectedPt) {
      setToast({ kind: 'err', text: 'Select a patient first (search by FIN, MRN, name, or phone).' });
      return;
    }
    setStarting(true);
    try {
      const res = await startOutpatientVisit({
        hospitalId: hospital.id,
        branchCode: activeBranchId === 'all' ? 'main' : activeBranchId,
        patientId: selectedPt.id,
        entryRoute: forceEmergency ? 'emergency' : entryRoute,
        isEmergency: forceEmergency || entryRoute === 'emergency',
        exemptionCategory: exemption,
        chiefComplaint: complaint,
      });
      setShowStart(false);
      setSelectedPt(null);
      setComplaint('');
      setExemption('');
      setToast({ kind: 'ok', text: `Visit ${res.visit.visit_number} started (${VISIT_STATUS_META[res.visit.status]?.label ?? res.visit.status}).` });
      await load();
      onOpenVisit(res.visit.id);
    } catch (e) {
      setToast({ kind: 'err', text: e instanceof Error ? e.message : 'Could not start visit.' });
    } finally {
      setStarting(false);
    }
  };

  const tabs: Array<{ id: VisitQueueTab; label: string; count: number; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'active', label: 'All active', count: counts.active, icon: Activity },
    { id: 'cashier', label: 'Cashier', count: counts.cashier, icon: CreditCard },
    { id: 'triage', label: 'Triage', count: counts.triage, icon: Activity },
    { id: 'doctor', label: 'Doctor', count: counts.doctor, icon: Stethoscope },
    { id: 'waiting_test', label: 'Waiting test', count: counts.waiting_test, icon: FlaskConical },
    { id: 'exceptions', label: 'Exceptions', count: counts.exceptions, icon: AlertTriangle },
    { id: 'completed', label: 'Closed', count: counts.completed, icon: Activity },
  ];

  return (
    <div className="space-y-4" style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
        <div>
          <h1 className="text-lg font-bold text-[#16132b]">Outpatient Visit Flow</h1>
          <p className="text-xs text-[#64748B]">
            {hospital.hospital_name} · One live visit record moving across Reception, Cashier, Triage, Doctor, and Waiting test (Phase 1).
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-semibold text-[#1E293B]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
          <button
            type="button"
            onClick={() => {
              setEntryRoute('emergency');
              setShowStart(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#DC2626] px-4 py-2 text-xs font-semibold text-white"
          >
            <Siren className="h-3.5 w-3.5" /> Emergency Visit
          </button>
          <button
            type="button"
            onClick={() => {
              setEntryRoute('returning');
              setShowStart(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white"
            style={{ backgroundColor: accent }}
          >
            <Plus className="h-3.5 w-3.5" /> Start Visit
          </button>
        </div>
      </div>

      {toast && (
        <div
          className={`flex items-center justify-between rounded-xl border px-4 py-2.5 text-xs font-medium ${
            toast.kind === 'ok'
              ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]'
              : 'border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]'
          }`}
        >
          <span>{toast.text}</span>
          <button type="button" onClick={() => setToast(null)}><X className="h-3.5 w-3.5" /></button>
        </div>
      )}

      {/* Queue Tabs */}
      <div className="flex flex-wrap gap-2">
        {tabs.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                active ? 'border-transparent text-white' : 'border-[#E2E8F0] bg-white text-[#334155]'
              }`}
              style={active ? { backgroundColor: accent } : undefined}
            >
              {t.label}
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                  active ? 'bg-white/25 text-white' : 'bg-[#F1F5F9] text-[#475569]'
                }`}
              >
                {t.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search visit #, patient name, MRN, or phone…"
            className="w-full rounded-xl border border-[#E2E8F0] bg-white py-2 pl-9 pr-3 text-xs focus:border-[#582BE8] focus:outline-none"
          />
        </div>
        <select
          value={deptFilter}
          onChange={(e) => setDeptFilter(e.target.value)}
          className="rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-[#1E293B]"
        >
          <option value="all">All departments</option>
          {departments.map((d) => (
            <option key={d.id} value={d.name}>{d.name}</option>
          ))}
        </select>
      </div>

      {/* Queue Table */}
      <div className="overflow-x-auto rounded-2xl border border-[#E2E8F0] bg-white shadow-sm">
        {error ? (
          <div className="p-6 text-center text-xs text-[#DC2626]">
            {error}{' '}
            <button type="button" onClick={() => void load()} className="underline font-semibold">Retry</button>
          </div>
        ) : loading ? (
          <div className="p-8 text-center text-xs text-[#64748B]">Loading live visit queues…</div>
        ) : visible.length === 0 ? (
          <div className="p-10 text-center text-xs text-[#64748B]">
            No visits in this queue right now.
          </div>
        ) : (
          <table className="w-full min-w-[780px] text-left text-xs">
            <thead className="bg-[#F8F9FD] text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
              <tr>
                <th className="px-4 py-3">Visit #</th>
                <th className="px-4 py-3">Patient</th>
                <th className="px-4 py-3">Department</th>
                <th className="px-4 py-3">Stage / Queue</th>
                <th className="px-4 py-3">Payer</th>
                <th className="px-4 py-3">Alerts</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {visible.map((v) => {
                const st = VISIT_STATUS_META[v.status] ?? VISIT_STATUS_META.registered;
                return (
                  <tr
                    key={v.id}
                    className={`h-14 cursor-pointer hover:bg-[#F8F9FD] ${v.is_emergency ? 'bg-[#FEF2F2]/40' : ''}`}
                    onClick={() => onOpenVisit(v.id)}
                  >
                    <td className="px-4 py-2 font-mono font-bold" style={{ color: accent }}>
                      {v.visit_number}
                      {v.is_emergency && (
                        <span className="ml-1.5 rounded bg-[#DC2626] px-1.5 py-0.5 font-sans text-[10px] font-bold text-white">
                          ER
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2">
                      <p className="font-semibold text-[#16132b]">{v.patient?.full_name ?? 'Patient'}</p>
                      <p className="text-[11px] text-[#64748B]">{v.patient?.mrn ?? ''}{v.patient?.phone ? ` · ${v.patient.phone}` : ''}</p>
                    </td>
                    <td className="px-4 py-2 text-[#334155]">
                      {v.department_name || <span className="text-[#94A3B8]">Pending triage</span>}
                    </td>
                    <td className="px-4 py-2">
                      <span
                        className="inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold"
                        style={{ color: st.color, backgroundColor: st.bg, borderColor: st.border }}
                      >
                        {st.label}
                      </span>
                      {v.status === 'waiting_payment' && v.pending_fee_stage && (
                        <p className="mt-0.5 text-[10px] font-medium text-[#C2410C]">
                          {FEE_STAGE_LABELS[v.pending_fee_stage] ?? v.pending_fee_stage}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-2 text-[#475569]">
                      {VISIT_PAYER_LABELS[v.payer_type_snapshot] ?? v.payer_type_snapshot}
                      {v.exemption_category && <span className="block text-[10px] text-[#15803D]">Exempt: {v.exemption_category}</span>}
                    </td>
                    <td className="px-4 py-2">
                      {v.has_critical_result && (
                        <span className="rounded bg-[#FEF2F2] border border-[#FECACA] px-2 py-0.5 text-[10px] font-bold text-[#DC2626]">
                          Critical result
                        </span>
                      )}
                      {!v.has_critical_result && v.has_early_results && v.status === 'waiting_test' && (
                        <span className="rounded bg-[#EFF6FF] border border-[#BFDBFE] px-2 py-0.5 text-[10px] font-bold text-[#1D4ED8]">
                          Early result ready
                        </span>
                      )}
                      {v.refund_status === 'requested' && (
                        <span className="rounded bg-[#FFF7ED] border border-[#FED7AA] px-2 py-0.5 text-[10px] font-bold text-[#C2410C]">
                          Refund pending
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenVisit(v.id);
                        }}
                        className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#1E293B]"
                      >
                        Open
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Start Visit Modal */}
      {showStart && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-lg space-y-4 rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#16132b]">
                {entryRoute === 'emergency' ? 'Start Emergency Visit (Bypass Payment)' : 'Start Outpatient Visit'}
              </h2>
              <button type="button" onClick={() => setShowStart(false)}><X className="h-4 w-4 text-[#64748B]" /></button>
            </div>

            <div className="grid grid-cols-3 gap-2 text-xs">
              {([
                { id: 'returning', label: 'Returning' },
                { id: 'walk_in', label: 'New Walk-in' },
                { id: 'emergency', label: 'Emergency' },
              ] as const).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setEntryRoute(r.id)}
                  className={`rounded-xl border px-3 py-2 font-semibold ${
                    entryRoute === r.id ? 'border-transparent text-white' : 'border-[#E2E8F0] bg-[#F8F9FD] text-[#334155]'
                  }`}
                  style={entryRoute === r.id ? { backgroundColor: r.id === 'emergency' ? '#DC2626' : accent } : undefined}
                >
                  {r.label}
                </button>
              ))}
            </div>

            <div className="space-y-2">
              <label className="text-xs font-semibold text-[#1E293B]">Find patient (FIN, MRN, name, or phone)</label>
              <input
                value={ptSearch}
                onChange={(e) => {
                  setPtSearch(e.target.value);
                  setSelectedPt(null);
                }}
                placeholder="Search existing patient…"
                className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2 text-xs focus:border-[#582BE8] focus:outline-none"
              />
              <div className="max-h-40 space-y-1 overflow-y-auto">
                {ptOptions.map((pt) => (
                  <button
                    key={pt.id}
                    type="button"
                    onClick={() => setSelectedPt(pt)}
                    className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left text-xs ${
                      selectedPt?.id === pt.id ? 'border-[#582BE8] bg-[#EEECFE]' : 'border-[#E2E8F0] bg-white'
                    }`}
                  >
                    <div>
                      <p className="font-semibold text-[#16132b]">{pt.full_name}</p>
                      <p className="text-[11px] text-[#64748B]">{pt.mrn}{pt.fayda_fin ? ` · FIN ••••${pt.fayda_fin.slice(-4)}` : ''}</p>
                    </div>
                    <span className="text-[10px] font-medium text-[#475569]">
                      {VISIT_PAYER_LABELS[pt.payer_type] ?? pt.payer_type}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {entryRoute !== 'emergency' && (
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#1E293B]">Free / exemption category</label>
                <select
                  value={exemption}
                  onChange={(e) => setExemption(e.target.value)}
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2 text-xs"
                >
                  {EXEMPTION_LABELS.map((e) => (
                    <option key={e.id} value={e.id}>{e.label}</option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#1E293B]">Initial reason / symptoms (optional)</label>
              <input
                value={complaint}
                onChange={(e) => setComplaint(e.target.value)}
                placeholder="e.g. Fever and headache for 2 days"
                className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2 text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowStart(false)}
                className="rounded-xl border border-[#E2E8F0] px-4 py-2 text-xs font-semibold text-[#1E293B]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={starting || !selectedPt}
                onClick={() => void handleStartVisit(entryRoute === 'emergency')}
                className="rounded-xl px-5 py-2 text-xs font-semibold text-white disabled:opacity-50"
                style={{ backgroundColor: entryRoute === 'emergency' ? '#DC2626' : accent }}
              >
                {starting ? 'Starting…' : entryRoute === 'emergency' ? 'Start Emergency Visit' : 'Start Visit'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
