import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Baby,
  CalendarPlus,
  CheckCircle2,
  Eye,
  GitMerge,
  Link2,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  ShieldAlert,
  Siren,
  Unlink,
  UserPlus,
  X,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { HmsPageProps } from '../hms/HmsPages';
import PatientDetailDrawer from './PatientDetailDrawer';
import RegisterPatientPage from './RegisterPatientPage';
import {
  applyProfileUpdateRequest,
  approveNewPatientFromApp,
  linkExistingPatientAccount,
  loadPatientsWorkspace,
  logPatientCardPrint,
  lookupPatientQrToken,
  markPatientDeceased,
  mergeDuplicatePatients,
  rejectAppRequest,
  sendRequestMoreInfo,
  unlinkPatientAccount,
  verifyAppRequest,
} from './patientsApi';
import {
  APP_STATUS_META,
  canRoleViewMedicalInfo,
  findPossibleDuplicatePairs,
  isSafeLinkVerification,
  MODULE6_COLORS,
  PAYER_LABELS,
  REQUEST_STATUS_META,
  type LinkRequestRow,
  type MatchCandidate,
  type PatientMergeRow,
  type PatientRecordM6,
  type RegistrationRoute,
} from './types';

function escapeHtml(v: unknown): string {
  return String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

type Tab = 'all' | 'requests' | 'incomplete' | 'duplicates';

export default function PatientsModulePage({
  hospital,
  config,
  activeBranchId,
  activeRole,
  effectivePermissions,
  onSelectModule,
  liveLogoUrl,
  liveBrandColor,
}: HmsPageProps) {
  const roleId = (activeRole?.id ?? '').toLowerCase();
  const isAdmin = roleId === 'hospital_admin';
  const isRecords = isAdmin || roleId === 'records_officer';
  const canRegister = isAdmin || isRecords || roleId === 'receptionist' || Boolean(effectivePermissions?.patient_registration?.create);
  const canEmergency = canRegister || ['nurse', 'doctor', 'midwife', 'surgeon'].includes(roleId);
  const canVerifyApp = isAdmin || isRecords || roleId === 'receptionist';
  const canMerge = isRecords;
  const canMarkDeceased = isRecords;
  const canViewMedicalInfo = canRoleViewMedicalInfo(roleId, effectivePermissions);

  const defaultBranch = activeBranchId === 'all' ? (config.organization?.branches?.[0]?.id ?? 'main') : activeBranchId;

  const [tab, setTab] = useState<Tab>('all');
  const [query, setQuery] = useState('');
  const [patients, setPatients] = useState<PatientRecordM6[]>([]);
  const [requests, setRequests] = useState<LinkRequestRow[]>([]);
  const [merges, setMerges] = useState<PatientMergeRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Modals (zero browser popups!)
  const [regModal, setRegModal] = useState<{ mode: RegistrationRoute; mother?: PatientRecordM6 | null } | null>(null);
  const [verifyState, setVerifyState] = useState<{ request: LinkRequestRow; candidates: MatchCandidate[] } | null>(null);
  const [verifyMethod, setVerifyMethod] = useState('in_person_id');
  const [infoText, setInfoText] = useState('');
  const [rejectReason, setRejectReason] = useState('');
  const [unlinkTarget, setUnlinkTarget] = useState<PatientRecordM6 | null>(null);
  const [unlinkReason, setUnlinkReason] = useState('');
  const [mergePair, setMergePair] = useState<{ a: PatientRecordM6; b: PatientRecordM6 } | null>(null);
  const [keepId, setKeepId] = useState('');
  const [mergeReason, setMergeReason] = useState('');
  const [qrOpen, setQrOpen] = useState(false);
  const [qrCodeInput, setQrCodeInput] = useState('');
  const [deceasedTarget, setDeceasedTarget] = useState<PatientRecordM6 | null>(null);
  const [deceasedReason, setDeceasedReason] = useState('');
  const [detailPatient, setDetailPatient] = useState<PatientRecordM6 | null>(null);
  const [syncPending, setSyncPending] = useState<{ message: string; retry: () => void } | null>(null);

  const showNotice = useCallback((kind: 'ok' | 'err', text: string) => {
    setToast({ kind, text });
    setTimeout(() => setToast((p) => (p?.text === text ? null : p)), 6000);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await loadPatientsWorkspace(hospital.id, activeBranchId, query);
      setPatients(data.patients);
      setRequests(data.requests);
      setMerges(data.merges);
      setSyncPending(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn\'t load patient records.');
    } finally {
      setLoading(false);
    }
  }, [activeBranchId, hospital.id, query]);

  useEffect(() => {
    const t = setTimeout(() => { void load(); }, 150);
    return () => clearTimeout(t);
  }, [load]);

  useEffect(() => {
    const ch = supabase
      .channel(`m6-patients-${hospital.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'clinical_patients', filter: `hospital_id=eq.${hospital.id}` }, () => { void load(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'link_requests', filter: `hospital_id=eq.${hospital.id}` }, () => { void load(); })
      .subscribe();
    return () => { void supabase.removeChannel(ch); };
  }, [hospital.id, load]);

  const incompletePatients = useMemo(
    () => patients.filter((p) => (p.is_incomplete || p.is_temporary_mrn) && p.status !== 'merged'),
    [patients],
  );
  const duplicatePairs = useMemo(() => findPossibleDuplicatePairs(patients), [patients]);
  const openRequestsCount = requests.filter((r) => ['waiting', 'more_info'].includes(r.status)).length;

  const visiblePatients = tab === 'incomplete' ? incompletePatients : patients;

  const handlePrint = async (pt: PatientRecordM6, printType: 'card' | 'wristband') => {
    try {
      const res = await logPatientCardPrint(hospital.id, pt.id, printType);
      const win = window.open('', '_blank', 'width=520,height=380');
      if (win) {
        win.document.write(`<!doctype html><html><head><title>${escapeHtml(pt.mrn)} — ${printType}</title>
          <style>body{font-family:Inter,Arial,sans-serif;padding:20px;color:#16132b}.card{border:2px solid #582BE8;border-radius:14px;padding:16px}
          .wrist{border:2px dashed #1E293B;padding:12px;border-radius:8px}</style></head><body>
          <div class="${printType === 'card' ? 'card' : 'wrist'}">
            <div style="display:flex;align-items:center;gap:10px">
              ${liveLogoUrl ? `<img src="${escapeHtml(liveLogoUrl)}" style="height:32px;width:32px;object-fit:contain"/>` : ''}
              <div><strong>${escapeHtml(hospital.hospital_name)}</strong> · ${printType === 'card' ? 'Patient Card' : 'Wristband'}</div>
            </div>
            <h2 style="margin:10px 0 4px">${escapeHtml(pt.full_name)}</h2>
            <p style="margin:0;font-family:monospace;font-size:15px;color:#582BE8"><strong>${escapeHtml(pt.mrn)}</strong></p>
            <p style="margin:6px 0 0;font-size:12px">${escapeHtml(pt.sex)} · ${escapeHtml(pt.age_years)}y · ${escapeHtml(PAYER_LABELS[pt.payer_type] ?? pt.payer_type)} · Print #${res.printCount}</p>
          </div></body></html>`);
        win.document.close();
        win.focus();
        setTimeout(() => win.print(), 200);
      }
      showNotice('ok', `${printType === 'card' ? 'Patient card' : 'Wristband'} print #${res.printCount} logged in audit log.`);
      await load();
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Print log failed.');
    }
  };

  const openVerify = async (req: LinkRequestRow) => {
    setBusy(true);
    try {
      const res = await verifyAppRequest(hospital.id, req.id);
      setVerifyState(res);
      setVerifyMethod('in_person_id');
      setInfoText('');
      setRejectReason('');
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Could not verify request.');
    } finally {
      setBusy(false);
    }
  };

  if (regModal) {
    return (
      <RegisterPatientPage
        hospitalId={hospital.id}
        hospitalName={hospital.hospital_name}
        liveLogoUrl={liveLogoUrl}
        brandColor={liveBrandColor}
        defaultBranchId={defaultBranch}
        config={config}
        mode={regModal.mode}
        motherPatient={regModal.mother}
        existingPatients={patients}
        onBack={() => setRegModal(null)}
        onPrintCard={(pt) => void handlePrint(pt, 'card')}
        onSaved={(pt) => {
          showNotice('ok', `Registered ${pt.full_name} with MRN ${pt.mrn}.`);
          void load();
        }}
      />
    );
  }

  return (
    <div className="space-y-5" style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
        <div>
          <h1 className="text-xl font-bold text-[#16132b]">Patient Registration</h1>
          <p className="mt-0.5 text-xs text-[#64748B]">
            One person, one CuraNet app account, one MRN at {hospital.hospital_name}. Shared live with Nursing, Appointments, and Billing.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setQrOpen(true)} className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-semibold text-[#1E293B]">
            <QrCode className="h-3.5 w-3.5" /> Scan QR
          </button>
          <button type="button" onClick={() => void load()} disabled={loading} className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-semibold text-[#1E293B]">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
          {canEmergency && (
            <button
              type="button"
              onClick={() => setRegModal({ mode: 'emergency' })}
              className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white"
              style={{ backgroundColor: MODULE6_COLORS.emergency }}
            >
              <Siren className="h-3.5 w-3.5" /> Emergency registration
            </button>
          )}
          {canRegister && (
            <button
              type="button"
              onClick={() => setRegModal({ mode: 'reception' })}
              className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white"
              style={{ backgroundColor: MODULE6_COLORS.primary }}
            >
              <UserPlus className="h-3.5 w-3.5" /> + Register patient
            </button>
          )}
        </div>
      </div>

      {toast && (
        <div className={`flex items-center justify-between rounded-xl border px-4 py-2.5 text-xs font-medium ${toast.kind === 'ok' ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]' : 'border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]'}`}>
          <span>{toast.text}</span>
          <button type="button" onClick={() => setToast(null)}><X className="h-3.5 w-3.5" /></button>
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs text-[#DC2626]">
          Couldn&apos;t load patients: {error}
        </div>
      )}
      {syncPending && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#FED7AA] bg-[#FFF7ED] px-4 py-3 text-xs font-semibold text-[#C2410C]">
          <span>Sync pending — {syncPending.message}</span>
          <button
            type="button"
            onClick={() => { setSyncPending(null); syncPending.retry(); }}
            className="inline-flex items-center gap-1 rounded-lg bg-[#C2410C] px-3 py-1 text-white"
          >
            <RefreshCw className="h-3 w-3" /> Retry
          </button>
        </div>
      )}

      {/* Tabs + Search */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2E8F0] bg-white p-2 shadow-sm">
        <div className="flex flex-wrap gap-1 text-xs font-semibold">
          {[
            { id: 'all', label: `All patients (${patients.length})` },
            { id: 'requests', label: `App requests (${openRequestsCount})` },
            { id: 'incomplete', label: `Incomplete (${incompletePatients.length})` },
            { id: 'duplicates', label: `Possible duplicates (${duplicatePairs.length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as Tab)}
              className={`rounded-xl px-3.5 py-2 transition ${tab === t.id ? 'bg-[#582BE8] text-white' : 'text-[#64748B] hover:bg-[#F8F9FD]'}`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="relative pr-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Name, MRN, phone, or Fayda FIN…"
            className="w-64 rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] py-1.5 pl-8 pr-3 text-xs focus:border-[#582BE8] focus:outline-none"
          />
        </div>
      </div>

      {/* ALL PATIENTS & INCOMPLETE TABLE */}
      {(tab === 'all' || tab === 'incomplete') && (
        <div className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-sm">
          {loading ? (
            <p className="py-12 text-center text-xs text-[#64748B]">Loading patients…</p>
          ) : visiblePatients.length === 0 ? (
            <p className="py-12 text-center text-xs text-[#64748B]">
              {tab === 'incomplete' ? 'No incomplete or temporary records.' : 'No patients registered yet.'}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] border-collapse text-left text-xs">
                <thead className="border-b border-[#E2E8F0] bg-[#F8F9FD] text-[10px] font-semibold uppercase tracking-wide text-[#64748B]">
                  <tr>
                    <th className="px-3.5 py-3">Photo</th>
                    <th className="px-3.5 py-3">MRN</th>
                    <th className="px-3.5 py-3">Name</th>
                    <th className="px-3.5 py-3">Sex</th>
                    <th className="px-3.5 py-3">Age</th>
                    <th className="px-3.5 py-3">Phone</th>
                    <th className="px-3.5 py-3">App status</th>
                    <th className="px-3.5 py-3">Last visit</th>
                    <th className="px-3.5 py-3">Status</th>
                    <th className="px-3.5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {visiblePatients.map((p) => {
                    const appMeta = APP_STATUS_META[p.app_status] ?? APP_STATUS_META.not_linked;
                    return (
                      <tr key={p.id} className="hover:bg-[#F8F9FD]">
                        <td className="px-3.5 py-2.5">
                          <div className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-full bg-[#EEECFE] text-[10px] font-bold text-[#582BE8]">
                            {p.photo_url ? <img src={p.photo_url} alt={p.full_name} className="h-full w-full object-cover" /> : p.full_name.slice(0, 2).toUpperCase()}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-3.5 py-2.5 font-mono font-semibold" style={{ color: p.is_temporary_mrn ? MODULE6_COLORS.emergency : MODULE6_COLORS.primary }}>
                          {p.mrn}
                        </td>
                        <td className="px-3.5 py-2.5">
                          <p className="font-semibold text-[#16132b]">{p.full_name}</p>
                          <p className="text-[10px] text-[#64748B]">
                            {PAYER_LABELS[p.payer_type] ?? p.payer_type}
                            {!p.details_verified && <span className="ml-1 font-semibold text-[#C2410C]">· Unverified</span>}
                            {p.registration_route === 'newborn' && <span className="ml-1 font-semibold text-[#1D4ED8]">· Newborn</span>}
                          </p>
                        </td>
                        <td className="px-3.5 py-2.5 text-[#334155]">{p.sex}</td>
                        <td className="px-3.5 py-2.5 text-[#334155]">{p.age_years}y</td>
                        <td className="px-3.5 py-2.5 text-[#64748B]">
                          <div>{p.phone || '—'}</div>
                          {p.email && <div className="text-[10px] text-[#582BE8]">{p.email}</div>}
                        </td>
                        <td className="px-3.5 py-2.5">
                          <span className="inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold" style={{ color: appMeta.color, backgroundColor: appMeta.bg, borderColor: appMeta.border }}>
                            {appMeta.label}
                          </span>
                        </td>
                        <td className="px-3.5 py-2.5 text-[#64748B]">{p.last_visit_at ? new Date(p.last_visit_at).toLocaleDateString() : '—'}</td>
                        <td className="px-3.5 py-2.5">
                          <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ${
                            p.status === 'deceased' || p.status === 'merged'
                              ? 'bg-[#FEF2F2] text-[#DC2626]'
                              : p.status === 'active'
                                ? 'bg-[#F0FDF4] text-[#15803D]'
                                : 'bg-[#F1F5F9] text-[#64748B]'
                          }`}>
                            {p.status}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-3.5 py-2.5 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button type="button" onClick={() => setDetailPatient(p)} title="View / Edit patient" className="rounded-lg border border-[#E2E8F0] bg-white px-2 py-1 text-[11px] font-medium text-[#1E293B]">
                              <Eye className="h-3.5 w-3.5" />
                            </button>
                            {p.status !== 'deceased' && p.status !== 'merged' && (
                              <button type="button" onClick={() => onSelectModule('appointments')} title="New visit" className="rounded-lg border border-[#E2E8F0] bg-white px-2 py-1 text-[11px] font-medium text-[#582BE8]">
                                <CalendarPlus className="h-3.5 w-3.5" />
                              </button>
                            )}
                            <button type="button" onClick={() => void handlePrint(p, 'card')} title="Print card" className="rounded-lg border border-[#E2E8F0] bg-white px-2 py-1 text-[11px] font-medium text-[#1E293B]">
                              <Printer className="h-3.5 w-3.5" />
                            </button>
                            {canRegister && p.sex === 'Female' && p.status !== 'merged' && p.status !== 'deceased' && (
                              <button type="button" onClick={() => setRegModal({ mode: 'newborn', mother: p })} title="Register newborn" className="rounded-lg border border-[#E2E8F0] bg-white px-2 py-1 text-[11px] font-medium text-[#1D4ED8]">
                                <Baby className="h-3.5 w-3.5" />
                              </button>
                            )}
                            {canVerifyApp && p.app_status === 'linked' && (
                              <button type="button" onClick={() => { setUnlinkTarget(p); setUnlinkReason(''); }} title="Unlink account" className="rounded-lg border border-[#FED7AA] bg-white px-2 py-1 text-[11px] font-medium text-[#C2410C]">
                                <Unlink className="h-3.5 w-3.5" />
                              </button>
                            )}
                            {canMarkDeceased && p.status !== 'deceased' && p.status !== 'merged' && (
                              <button type="button" onClick={() => { setDeceasedTarget(p); setDeceasedReason(''); }} title="Mark deceased" className="rounded-lg border border-[#FECACA] bg-white px-2 py-1 text-[11px] font-medium text-[#DC2626]">
                                <ShieldAlert className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* APP REQUESTS TAB */}
      {tab === 'requests' && (
        <div className="space-y-3">
          {requests.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#E2E8F0] bg-white py-12 text-center text-xs text-[#64748B]">
              No mobile app requests waiting.
            </div>
          ) : (
            requests.map((r) => {
              const meta = REQUEST_STATUS_META[r.status] ?? REQUEST_STATUS_META.waiting;
              const d = r.submitted_details ?? {};
              return (
                <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2E8F0] bg-white p-4 text-xs shadow-sm">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-[#16132b]">{String(d.full_name || 'App User')}</span>
                      <span className="inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold" style={{ color: meta.color, backgroundColor: meta.bg, borderColor: meta.border }}>
                        {meta.label}
                      </span>
                      <span className="rounded bg-[#FFF7ED] px-1.5 py-0.5 text-[10px] font-semibold text-[#C2410C]">Unverified</span>
                    </div>
                    <p className="mt-1 text-[#64748B]">
                      {r.request_kind.replace(/_/g, ' ')} · {String(d.sex || '—')} · DOB {String(d.birth_date || '—')} · Phone {String(d.phone || '—')}
                      {d.fayda_fin ? ` · FIN ${String(d.fayda_fin)}` : ''}
                    </p>
                    {r.staff_message && <p className="mt-1 text-[#C2410C]">Message sent: {r.staff_message}</p>}
                    {r.rejection_reason && <p className="mt-1 text-[#DC2626]">Rejected: {r.rejection_reason}</p>}
                  </div>
                  {canVerifyApp && ['waiting', 'more_info'].includes(r.status) && (
                    <div className="flex flex-wrap gap-2">
                      {r.request_kind === 'profile_update' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true);
                            try {
                              await applyProfileUpdateRequest(hospital.id, r.id);
                              showNotice('ok', 'Accepted patient contact update and synced app card.');
                              await load();
                            } catch (err) {
                              const msg = err instanceof Error ? err.message : 'Update failed.';
                              setSyncPending({ message: msg, retry: () => void load() });
                              showNotice('err', msg);
                            } finally { setBusy(false); }
                          }}
                          className="rounded-xl bg-[#15803D] px-4 py-2 font-semibold text-white"
                        >
                          Accept update
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void openVerify(r)}
                        className="rounded-xl bg-[#582BE8] px-4 py-2 font-semibold text-white hover:bg-[#4419C6]"
                      >
                        Verify request
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* POSSIBLE DUPLICATES TAB */}
      {tab === 'duplicates' && (
        <div className="space-y-4">
          {duplicatePairs.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#E2E8F0] bg-white py-12 text-center text-xs text-[#64748B]">
              No possible duplicate patients detected.
            </div>
          ) : (
            duplicatePairs.map((pair) => (
              <div key={`${pair.a.id}-${pair.b.id}`} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#FED7AA] bg-[#FFF7ED] p-4 text-xs">
                <div>
                  <p className="font-bold text-[#C2410C]">
                    <AlertTriangle className="mr-1 inline h-4 w-4" />
                    Matched on: {pair.reasons.join(', ')}
                    {pair.phoneOnly && ' — PHONE ONLY (families often share phones!)'}
                  </p>
                  <p className="mt-1 text-[#16132b]">
                    <strong>{pair.a.full_name}</strong> ({pair.a.mrn}) &nbsp;↔&nbsp; <strong>{pair.b.full_name}</strong> ({pair.b.mrn})
                  </p>
                </div>
                {canMerge ? (
                  <button
                    type="button"
                    onClick={() => { setMergePair({ a: pair.a, b: pair.b }); setKeepId(pair.a.id); setMergeReason(''); }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#C2410C] px-4 py-2 font-semibold text-white"
                  >
                    <GitMerge className="h-3.5 w-3.5" /> Merge duplicates
                  </button>
                ) : (
                  <span className="text-[11px] font-medium text-[#64748B]">Records Officer / Admin only</span>
                )}
              </div>
            ))
          )}
          {merges.length > 0 && (
            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4 text-xs">
              <h3 className="mb-2 font-bold text-[#16132b]">Merge history (permanent)</h3>
              {merges.map((m) => (
                <p key={m.id} className="border-t border-[#F1F5F9] py-2 text-[#334155]">
                  Merged <span className="font-mono">{m.merged_mrn}</span> → <span className="font-mono font-bold text-[#582BE8]">{m.kept_mrn}</span> · Reason: {m.reason} · By {m.merged_by_name}
                </p>
              ))}
            </div>
          )}
        </div>
      )}

      {/* VERIFY APP REQUEST MODAL */}
      {verifyState && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] px-6 py-4">
              <h3 className="text-base font-bold text-[#16132b]">Verify App Request</h3>
              <button type="button" onClick={() => setVerifyState(null)}><X className="h-4 w-4 text-[#64748B]" /></button>
            </div>
            <div className="flex-1 space-y-4 overflow-y-auto p-6 text-xs">
              <div className="rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] p-4">
                <p className="font-bold text-[#1D4ED8]">Submitted by app (Unverified until you check!)</p>
                <p className="mt-1 text-[#1E293B]">
                  <strong>{String(verifyState.request.submitted_details.full_name ?? '—')}</strong> · {String(verifyState.request.submitted_details.sex ?? '—')} · DOB {String(verifyState.request.submitted_details.birth_date ?? '—')} · Phone {String(verifyState.request.submitted_details.phone ?? '—')} · FIN {String(verifyState.request.submitted_details.fayda_fin ?? 'None')}
                </p>
              </div>

              <div>
                <label className="mb-1 block font-semibold text-[#16132b]">How was identity verified?</label>
                <select value={verifyMethod} onChange={(e) => setVerifyMethod(e.target.value)} className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2">
                  <option value="in_person_id">In-person ID check</option>
                  <option value="fayda_fin">Matched Fayda FIN (12 digits)</option>
                  <option value="passport">Matched Passport</option>
                  <option value="staff_interview">In-person verification interview</option>
                </select>
              </div>

              <div className="space-y-2">
                <p className="font-bold text-[#16132b]">Matching hospital records ({verifyState.candidates.length})</p>
                {verifyState.candidates.length === 0 ? (
                  <p className="text-[#64748B]">No existing matches found — approve to issue a new MRN.</p>
                ) : (
                  verifyState.candidates.map((c) => (
                    <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#FED7AA] bg-[#FFF7ED] p-3">
                      <div>
                        <p className="font-bold text-[#16132b]">{c.full_name} ({c.mrn})</p>
                        <p className="text-[#9A3412]">
                          Matched: {c.matchReasons.join(', ')}
                          {c.phoneOnly && ' — NEVER link by phone alone!'}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={busy || !isSafeLinkVerification(verifyMethod)}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            await linkExistingPatientAccount(hospital.id, verifyState.request.id, c.id, verifyMethod);
                            setVerifyState(null);
                            showNotice('ok', `Linked app account to existing MRN ${c.mrn}.`);
                            await load();
                          } catch (err) {
                            showNotice('err', err instanceof Error ? err.message : 'Link failed.');
                          } finally { setBusy(false); }
                        }}
                        className="inline-flex items-center gap-1 rounded-xl bg-[#15803D] px-3 py-1.5 font-semibold text-white"
                      >
                        <Link2 className="h-3.5 w-3.5" /> Link account
                      </button>
                    </div>
                  ))
                )}
              </div>

              <div className="flex flex-wrap gap-2 border-t border-[#E2E8F0] pt-3">
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      const res = await approveNewPatientFromApp(hospital.id, verifyState.request.id, verifyMethod);
                      setVerifyState(null);
                      showNotice('ok', `Approved & issued new MRN ${res.patient.mrn}.`);
                      await load();
                    } catch (err) {
                      showNotice('err', err instanceof Error ? err.message : 'Approval failed.');
                    } finally { setBusy(false); }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#15803D] px-4 py-2 font-semibold text-white"
                >
                  <CheckCircle2 className="h-4 w-4" /> Approve &amp; Issue New MRN
                </button>
              </div>

              <div className="grid gap-3 border-t border-[#E2E8F0] pt-3 sm:grid-cols-2">
                <div className="space-y-2">
                  <textarea rows={2} value={infoText} onChange={(e) => setInfoText(e.target.value)} placeholder="Ask patient for missing details…" className="w-full rounded-xl border border-[#E2E8F0] p-2" />
                  <button
                    type="button"
                    disabled={busy || infoText.trim().length < 5}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await sendRequestMoreInfo(hospital.id, verifyState.request.id, infoText.trim());
                        setVerifyState(null);
                        showNotice('ok', 'Message sent to patient app.');
                        await load();
                      } catch (err) { showNotice('err', err instanceof Error ? err.message : 'Failed.'); } finally { setBusy(false); }
                    }}
                    className="rounded-xl border border-[#FED7AA] bg-[#FFF7ED] px-3 py-1.5 font-semibold text-[#C2410C]"
                  >
                    Request more information
                  </button>
                </div>
                <div className="space-y-2">
                  <textarea rows={2} value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} placeholder="Rejection reason (required)…" className="w-full rounded-xl border border-[#FECACA] p-2" />
                  <button
                    type="button"
                    disabled={busy || rejectReason.trim().length < 5}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await rejectAppRequest(hospital.id, verifyState.request.id, rejectReason.trim());
                        setVerifyState(null);
                        showNotice('ok', 'Request rejected; patient notified.');
                        await load();
                      } catch (err) { showNotice('err', err instanceof Error ? err.message : 'Failed.'); } finally { setBusy(false); }
                    }}
                    className="rounded-xl bg-[#DC2626] px-3 py-1.5 font-semibold text-white"
                  >
                    Reject
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SIDE-BY-SIDE MERGE MODAL */}
      {mergePair && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-white p-6 text-xs shadow-2xl">
            <h3 className="text-base font-bold text-[#16132b]">Merge Duplicate Patients (Side-by-Side)</h3>
            <p className="mt-1 text-[#64748B]">All visits, invoices, vitals, allergies, and mobile app links move to the kept MRN. Nothing is deleted.</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {[mergePair.a, mergePair.b].map((pt) => (
                <label key={pt.id} className={`cursor-pointer rounded-xl border-2 p-4 ${keepId === pt.id ? 'border-[#582BE8] bg-[#EEECFE]/50' : 'border-[#E2E8F0]'}`}>
                  <div className="flex items-center gap-2 font-bold">
                    <input type="radio" checked={keepId === pt.id} onChange={() => setKeepId(pt.id)} />
                    Keep {pt.mrn}
                  </div>
                  <p className="mt-2 font-semibold">{pt.full_name}</p>
                  <p className="text-[#64748B]">{pt.sex} · {pt.age_years}y · {pt.phone || 'No phone'}</p>
                  <p className="text-[#64748B]">FIN: {pt.fayda_fin || '—'}</p>
                </label>
              ))}
            </div>
            <textarea rows={2} value={mergeReason} onChange={(e) => setMergeReason(e.target.value)} placeholder="Written reason required (min 5 characters)…" className="mt-4 w-full rounded-xl border border-[#E2E8F0] p-2.5" />
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setMergePair(null)} className="rounded-xl border border-[#E2E8F0] px-4 py-2 font-semibold">Cancel</button>
              <button
                type="button"
                disabled={busy || mergeReason.trim().length < 5}
                onClick={async () => {
                  const mergedId = keepId === mergePair.a.id ? mergePair.b.id : mergePair.a.id;
                  setBusy(true);
                  try {
                    const res = await mergeDuplicatePatients(hospital.id, keepId, mergedId, mergeReason.trim());
                    setMergePair(null);
                    showNotice('ok', `Merged ${res.merge.merged_mrn} into ${res.merge.kept_mrn}.`);
                    await load();
                  } catch (err) { showNotice('err', err instanceof Error ? err.message : 'Merge failed.'); } finally { setBusy(false); }
                }}
                className="rounded-xl bg-[#C2410C] px-4 py-2 font-semibold text-white"
              >
                Confirm merge
              </button>
            </div>
          </div>
        </div>
      )}

      {/* UNLINK MODAL */}
      {unlinkTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 text-xs shadow-2xl">
            <h3 className="text-base font-bold text-[#16132b]">Unlink Mobile App Account</h3>
            <p className="mt-1 text-[#64748B]">App access stops immediately and this hospital&apos;s data disappears from the phone. {unlinkTarget.full_name}&apos;s medical record stays safe.</p>
            <textarea rows={2} value={unlinkReason} onChange={(e) => setUnlinkReason(e.target.value)} placeholder="Reason required (min 5 chars)…" className="mt-3 w-full rounded-xl border border-[#E2E8F0] p-2.5" />
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setUnlinkTarget(null)} className="rounded-xl border border-[#E2E8F0] px-4 py-2 font-semibold">Cancel</button>
              <button
                type="button"
                disabled={busy || unlinkReason.trim().length < 5}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await unlinkPatientAccount(hospital.id, unlinkTarget.id, unlinkReason.trim());
                    setUnlinkTarget(null);
                    showNotice('ok', 'Account unlinked. Hospital record preserved.');
                    await load();
                  } catch (err) { showNotice('err', err instanceof Error ? err.message : 'Unlink failed.'); } finally { setBusy(false); }
                }}
                className="rounded-xl bg-[#C2410C] px-4 py-2 font-semibold text-white"
              >
                Unlink account
              </button>
            </div>
          </div>
        </div>
      )}

      {/* QR LOOKUP MODAL */}
      {qrOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 text-xs shadow-2xl">
            <h3 className="text-base font-bold text-[#16132b]">Scan Patient QR Code</h3>
            <p className="mt-1 text-[#64748B]">Enter the temporary code from the patient&apos;s CuraNet mobile card (expires after 15 min).</p>
            <input value={qrCodeInput} onChange={(e) => setQrCodeInput(e.target.value.toUpperCase())} placeholder="CNQ-..." className="mt-3 w-full rounded-xl border border-[#E2E8F0] px-3 py-2 font-mono" />
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setQrOpen(false)} className="rounded-xl border border-[#E2E8F0] px-4 py-2 font-semibold">Cancel</button>
              <button
                type="button"
                disabled={busy || !qrCodeInput.trim()}
                onClick={async () => {
                  setBusy(true);
                  try {
                    const res = await lookupPatientQrToken(hospital.id, qrCodeInput.trim());
                    setQrOpen(false);
                    setQrCodeInput('');
                    setQuery(res.patient.mrn);
                    showNotice('ok', `Found ${res.patient.full_name} (${res.patient.mrn}).`);
                  } catch (err) { showNotice('err', err instanceof Error ? err.message : 'QR lookup failed.'); } finally { setBusy(false); }
                }}
                className="rounded-xl bg-[#582BE8] px-4 py-2 font-semibold text-white"
              >
                Find patient
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MARK DECEASED MODAL */}
      {deceasedTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 text-xs shadow-2xl">
            <h3 className="text-base font-bold text-[#DC2626]">Mark Patient Deceased</h3>
            <p className="mt-1 text-[#64748B]">All future bookings and mobile reminders will stop immediately for <strong>{deceasedTarget.full_name} ({deceasedTarget.mrn})</strong>.</p>
            <textarea rows={2} value={deceasedReason} onChange={(e) => setDeceasedReason(e.target.value)} placeholder="Confirmation details required…" className="mt-3 w-full rounded-xl border border-[#FECACA] p-2.5" />
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setDeceasedTarget(null)} className="rounded-xl border border-[#E2E8F0] px-4 py-2 font-semibold">Cancel</button>
              <button
                type="button"
                disabled={busy || deceasedReason.trim().length < 5}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await markPatientDeceased(hospital.id, deceasedTarget.id, deceasedReason.trim());
                    setDeceasedTarget(null);
                    showNotice('ok', 'Patient marked deceased. Bookings & reminders stopped.');
                    await load();
                  } catch (err) { showNotice('err', err instanceof Error ? err.message : 'Failed.'); } finally { setBusy(false); }
                }}
                className="rounded-xl bg-[#DC2626] px-4 py-2 font-semibold text-white"
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}
      {detailPatient && (
        <PatientDetailDrawer
          hospitalId={hospital.id}
          patient={detailPatient}
          canEdit={canRegister}
          canVerifyApp={canVerifyApp}
          canDeactivate={canMarkDeceased}
          canViewMedicalInfo={canViewMedicalInfo}
          onOpenClinical={canViewMedicalInfo ? () => { setDetailPatient(null); onSelectModule('nursing'); } : undefined}
          onClose={() => setDetailPatient(null)}
          onPrintCard={(pt) => void handlePrint(pt, 'card')}
          onRequestUnlink={(pt) => { setUnlinkTarget(pt); setUnlinkReason(''); }}
          onRequestDeceased={(pt) => { setDeceasedTarget(pt); setDeceasedReason(''); }}
          onRegisterNewborn={(pt) => { setDetailPatient(null); setRegModal({ mode: 'newborn', mother: pt }); }}
          onUpdated={(msg) => { showNotice('ok', msg); void load(); }}
          onSyncError={(msg, retryFn) => { setSyncPending({ message: msg, retry: retryFn }); showNotice('err', `Sync pending: ${msg}`); }}
        />
      )}
    </div>
  );
}
