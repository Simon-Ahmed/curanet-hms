import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookmarkPlus,
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  Filter,
  Flag,
  Link2,
  Printer,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { ModuleCatalogItem, ModulePermissionSet, ModulePlanInfo } from '../lib/modules/catalogue';
import type { OnboardingConfiguration, OnboardingHospital, RoleTemplate } from '../lib/onboarding/types';
import {
  callAuditAdmin,
  deleteAuditView,
  flushOfflineAuditQueue,
  loadAuditWorkspace,
  saveAuditView,
} from './auditApi';
import { MySignInHistoryPanel } from './MySignInHistoryCard';
import {
  computeDiffRows,
  DIFF_COLORS,
  EMPTY_AUDIT_FILTERS,
  formatLocalAuditTime,
  SEVERITY_STYLE,
  shouldTriggerLargeExportAlert,
  validateAuditExportReason,
  type AuditAlertRow,
  type AuditAlertRulesRow,
  type AuditEventRow,
  type AuditFilterState,
  type AuditReviewRow,
  type AuditSavedViewRow,
  type AuditSeverity,
} from './types';

function csvCell(val: unknown): string {
  const s = val === null || val === undefined ? '' : String(val);
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

function escapeHtml(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function matchesFilters(
  ev: AuditEventRow,
  filters: AuditFilterState,
  related: { kind: 'user' | 'record' | 'session'; value: string } | null,
): boolean {
  if (related) {
    if (related.kind === 'user' && ev.user_id !== related.value && ev.actor_name !== related.value) return false;
    if (related.kind === 'record' && `${ev.record_type}:${ev.record_id ?? ''}` !== related.value) return false;
    if (related.kind === 'session' && (ev.session_id ?? '') !== related.value) return false;
  }
  if (filters.dateFrom) {
    const t = new Date(filters.dateFrom).getTime();
    if (!Number.isNaN(t) && new Date(ev.created_at).getTime() < t) return false;
  }
  if (filters.dateTo) {
    const t = new Date(filters.dateTo).getTime();
    if (!Number.isNaN(t) && new Date(ev.created_at).getTime() > t) return false;
  }
  if (filters.user && !ev.actor_name.toLowerCase().includes(filters.user.toLowerCase())) return false;
  if (filters.role && ev.actor_role.toLowerCase() !== filters.role.toLowerCase()) return false;
  if (filters.department && ev.department_name.toLowerCase() !== filters.department.toLowerCase()) return false;
  if (filters.branch && ev.branch_code.toLowerCase() !== filters.branch.toLowerCase()) return false;
  if (filters.module && ev.module_id.toLowerCase() !== filters.module.toLowerCase()) return false;
  if (filters.action && !ev.action.toLowerCase().includes(filters.action.toLowerCase())) return false;
  if (filters.patientMrn && !(ev.patient_mrn ?? '').toLowerCase().includes(filters.patientMrn.toLowerCase())) return false;
  if (filters.severity && ev.severity !== filters.severity) return false;
  if (filters.result && ev.result !== filters.result) return false;
  return true;
}

type AuditTab = 'events' | 'alerts' | 'my_signins';

export default function AuditLogModulePage({
  hospital,
  config,
  activeRole,
  effectivePermissions,
  catalogue,
  currentUserId,
  liveLogoUrl,
}: {
  hospital: OnboardingHospital;
  config: OnboardingConfiguration;
  activeBranchId?: string;
  activeRole: RoleTemplate;
  effectivePermissions: Record<string, ModulePermissionSet>;
  plan: ModulePlanInfo;
  catalogue: ModuleCatalogItem[];
  currentUserId: string;
  currentUserName: string;
  liveLogoUrl?: string;
  liveBrandColor?: string;
}) {
  const roleId = activeRole.id.toLowerCase();
  const isAdmin = roleId === 'hospital_admin';
  const isAuditor = isAdmin || roleId === 'quality_officer' || roleId === 'auditor';
  const canViewFull = isAuditor || Boolean(effectivePermissions.audit_log?.view);
  const canExport = isAuditor || Boolean(effectivePermissions.audit_log?.export);
  const canViewSensitive = isAdmin || roleId === 'auditor';

  const [tab, setTab] = useState<AuditTab>(canViewFull ? 'events' : 'my_signins');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [syncedOfflineCount, setSyncedOfflineCount] = useState(0);

  const [events, setEvents] = useState<AuditEventRow[]>([]);
  const [reviews, setReviews] = useState<AuditReviewRow[]>([]);
  const [savedViews, setSavedViews] = useState<AuditSavedViewRow[]>([]);
  const [rules, setRules] = useState<AuditAlertRulesRow>({
    hospital_id: hospital.id,
    failed_login_threshold: 5,
    failed_login_window_min: 15,
    patient_view_threshold: 30,
    patient_view_window_min: 10,
    large_export_threshold: 250,
    outside_shift_alert: true,
    new_admin_alert: true,
    break_glass_alert: true,
    retention_days: 1825,
    updated_by_name: null,
  });
  const [alerts, setAlerts] = useState<AuditAlertRow[]>([]);

  const [draftFilters, setDraftFilters] = useState<AuditFilterState>(EMPTY_AUDIT_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState<AuditFilterState>(EMPTY_AUDIT_FILTERS);
  const [relatedFilter, setRelatedFilter] = useState<{ kind: 'user' | 'record' | 'session'; value: string; label: string } | null>(null);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [waitingOnly, setWaitingOnly] = useState(false);

  // In-app modal states (zero browser popups!)
  const [showSaveViewModal, setShowSaveViewModal] = useState(false);
  const [viewName, setViewName] = useState('');
  const [showExportModal, setShowExportModal] = useState(false);
  const [exportFormat, setExportFormat] = useState<'excel_csv' | 'pdf'>('excel_csv');
  const [exportReason, setExportReason] = useState('');
  const [exportBusy, setExportBusy] = useState(false);
  const [flagOpen, setFlagOpen] = useState(false);
  const [flagNote, setFlagNote] = useState('');
  const [reviewNote, setReviewNote] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [ruleDraft, setRuleDraft] = useState<AuditAlertRulesRow>(rules);
  const [savingRules, setSavingRules] = useState(false);

  const showNotice = useCallback((kind: 'ok' | 'err', text: string) => {
    setToast({ kind, text });
    setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 5000);
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await loadAuditWorkspace(hospital.id);
      setEvents(res.events);
      setReviews(res.reviews);
      setSavedViews(res.savedViews);
      setRules(res.alertRules);
      setRuleDraft(res.alertRules);
      setAlerts(res.alerts);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Couldn\'t load audit log.');
    } finally {
      setLoading(false);
    }
  }, [hospital.id]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Flush offline emergency queue on mount & whenever browser comes back online
  useEffect(() => {
    const syncQueue = () => {
      void flushOfflineAuditQueue(hospital.id).then((count) => {
        if (count > 0) {
          setSyncedOfflineCount((prev) => prev + count);
          showNotice('ok', `Synced ${count} queued offline emergency audit event(s).`);
          void loadData();
        }
      });
    };
    syncQueue();
    window.addEventListener('online', syncQueue);
    return () => window.removeEventListener('online', syncQueue);
  }, [hospital.id, loadData, showNotice]);

  // Realtime updates for audit_events, audit_reviews, audit_alerts
  useEffect(() => {
    const ch = supabase
      .channel(`audit-sync-${hospital.id}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'audit_events', filter: `hospital_id=eq.${hospital.id}` },
        () => { void loadData(); },
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'audit_reviews', filter: `hospital_id=eq.${hospital.id}` },
        () => { void loadData(); },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'audit_alerts', filter: `hospital_id=eq.${hospital.id}` },
        () => { void loadData(); },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(ch);
    };
  }, [hospital.id, loadData]);

  // Map latest review status per event
  const reviewsByEvent = useMemo(() => {
    const map = new Map<string, AuditReviewRow[]>();
    for (const r of reviews) {
      const list = map.get(r.event_id) ?? [];
      list.push(r);
      map.set(r.event_id, list);
    }
    return map;
  }, [reviews]);

  const latestStatus = useCallback(
    (eventId: string): 'flagged' | 'reviewed' | null => {
      const list = reviewsByEvent.get(eventId);
      if (!list || list.length === 0) return null;
      return list[0].status;
    },
    [reviewsByEvent],
  );

  // KPI cards
  const metrics = useMemo(() => {
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayMs = todayStart.getTime();
    let eventsToday = 0;
    let failedSignIns = 0;
    let sensitiveActions = 0;
    let blockedAttempts = 0;
    let waitingReview = 0;

    for (const ev of events) {
      if (new Date(ev.created_at).getTime() >= todayMs) eventsToday++;
      if (ev.result === 'failed' && (ev.module_id === 'auth' || ev.action.includes('SIGN_IN'))) failedSignIns++;
      if (ev.severity === 'sensitive' || ev.severity === 'critical') sensitiveActions++;
      if (ev.result === 'blocked' || ev.action.includes('BLOCKED')) blockedAttempts++;
      if (latestStatus(ev.id) === 'flagged') waitingReview++;
    }
    return { eventsToday, failedSignIns, sensitiveActions, blockedAttempts, waitingReview };
  }, [events, latestStatus]);

  const filteredEvents = useMemo(() => {
    return events.filter((ev) => {
      if (waitingOnly && latestStatus(ev.id) !== 'flagged') return false;
      return matchesFilters(ev, appliedFilters, relatedFilter);
    });
  }, [appliedFilters, events, latestStatus, relatedFilter, waitingOnly]);

  const selectedEvent = useMemo(
    () => events.find((e) => e.id === selectedEventId) ?? null,
    [events, selectedEventId],
  );

  const branchOptions = config.organization?.branches ?? [];
  const deptOptions = config.organization?.departments ?? [];
  const roleOptions = useMemo(() => {
    const set = new Set<string>(config.roles?.templates?.map((r) => r.id) ?? []);
    events.forEach((e) => {
      if (e.actor_role) set.add(e.actor_role);
    });
    return Array.from(set).sort();
  }, [config.roles?.templates, events]);

  const moduleOptions = useMemo(() => {
    const map = new Map<string, string>();
    map.set('auth', 'Sign-in & Authentication');
    map.set('system', 'System');
    for (const m of catalogue) map.set(m.id, m.name);
    for (const e of events) {
      if (e.module_id && !map.has(e.module_id)) map.set(e.module_id, e.module_id.replace(/_/g, ' '));
    }
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [catalogue, events]);

  const handleApplyFilters = () => {
    setAppliedFilters({ ...draftFilters });
  };

  const handleClearFilters = () => {
    setDraftFilters(EMPTY_AUDIT_FILTERS);
    setAppliedFilters(EMPTY_AUDIT_FILTERS);
    setRelatedFilter(null);
    setWaitingOnly(false);
  };

  const handleSaveView = async () => {
    if (viewName.trim().length < 2) {
      showNotice('err', 'Enter a saved view name (at least 2 characters).');
      return;
    }
    try {
      await saveAuditView(hospital.id, currentUserId, viewName.trim(), draftFilters);
      setViewName('');
      setShowSaveViewModal(false);
      showNotice('ok', 'Filter view saved.');
      await loadData();
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Failed to save view.');
    }
  };

  const handleFlagOrReview = async (kind: 'flag_event' | 'mark_reviewed') => {
    if (!selectedEvent) return;
    if (kind === 'flag_event' && !flagNote.trim()) {
      showNotice('err', 'Please add a note explaining why this event is flagged.');
      return;
    }
    setActionBusy(true);
    try {
      await callAuditAdmin({
        action: kind,
        hospitalId: hospital.id,
        eventId: selectedEvent.id,
        note: kind === 'flag_event' ? flagNote.trim() : reviewNote.trim(),
      });
      setFlagOpen(false);
      setFlagNote('');
      setReviewNote('');
      showNotice('ok', kind === 'flag_event' ? 'Event flagged for review.' : 'Event marked as reviewed.');
      await loadData();
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleMarkAlertChecked = async (alertId: string) => {
    setActionBusy(true);
    try {
      await callAuditAdmin({
        action: 'mark_alert_checked',
        hospitalId: hospital.id,
        alertId,
      });
      showNotice('ok', 'Alert marked as checked.');
      await loadData();
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Failed to update alert.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleSaveRules = async () => {
    setSavingRules(true);
    try {
      await callAuditAdmin({
        action: 'save_alert_rules',
        hospitalId: hospital.id,
        failedLoginThreshold: ruleDraft.failed_login_threshold,
        failedLoginWindowMin: ruleDraft.failed_login_window_min,
        patientViewThreshold: ruleDraft.patient_view_threshold,
        patientViewWindowMin: ruleDraft.patient_view_window_min,
        largeExportThreshold: ruleDraft.large_export_threshold,
        outsideShiftAlert: ruleDraft.outside_shift_alert,
        newAdminAlert: ruleDraft.new_admin_alert,
        breakGlassAlert: ruleDraft.break_glass_alert,
        retentionDays: ruleDraft.retention_days,
      });
      showNotice('ok', 'Audit alert thresholds and retention policy saved.');
      await loadData();
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Failed to save rules.');
    } finally {
      setSavingRules(false);
    }
  };

  const handleExport = async () => {
    const check = validateAuditExportReason(exportReason);
    if (!check.valid) {
      showNotice('err', check.error ?? 'Reason required.');
      return;
    }
    setExportBusy(true);
    try {
      // STRICT: Always log export on the server BEFORE generating download!
      await callAuditAdmin({
        action: 'log_export',
        hospitalId: hospital.id,
        reason: exportReason.trim(),
        format: exportFormat,
        rowCount: filteredEvents.length,
      });

      if (exportFormat === 'excel_csv') {
        const header = [
          'Time (Local)',
          'Time (UTC ISO)',
          'User',
          'Role',
          'Branch',
          'Department',
          'Action',
          'Module',
          'Record Type',
          'Record ID',
          'Patient MRN',
          'Result',
          'Severity',
          'Reason',
          'IP Address',
          'Device',
        ];
        const lines = [
          header.map(csvCell).join(','),
          ...filteredEvents.map((ev) =>
            [
              formatLocalAuditTime(ev.created_at),
              ev.created_at,
              ev.actor_name,
              ev.actor_role,
              ev.branch_code,
              ev.department_name,
              ev.action,
              ev.module_id,
              ev.record_type,
              ev.record_id ?? '',
              ev.patient_mrn ?? '',
              ev.result,
              ev.severity,
              ev.reason,
              ev.ip_address ?? '',
              ev.device_info ?? '',
            ]
              .map(csvCell)
              .join(','),
          ),
        ];
        const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `audit-log-${new Date().toISOString().slice(0, 10)}.csv`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      } else {
        const win = window.open('', '_blank', 'width=1100,height=800');
        if (win) {
          const rowsHtml = filteredEvents
            .slice(0, 500)
            .map((ev) => {
              const sev = SEVERITY_STYLE[ev.severity] ?? SEVERITY_STYLE.info;
              return `<tr>
                <td>${escapeHtml(formatLocalAuditTime(ev.created_at))}</td>
                <td>${escapeHtml(ev.actor_name)}</td>
                <td>${escapeHtml(ev.actor_role)}</td>
                <td>${escapeHtml(ev.action)}</td>
                <td>${escapeHtml(ev.module_id)}</td>
                <td>${escapeHtml(`${ev.record_type}${ev.record_id ? ` #${ev.record_id}` : ''}`)}</td>
                <td>${escapeHtml(ev.result)}</td>
                <td style="color:${sev.color};font-weight:600">${escapeHtml(sev.label)}</td>
              </tr>`;
            })
            .join('');
          win.document.write(`<!doctype html><html><head><title>${escapeHtml(hospital.hospital_name)} — Audit Log</title>
            <style>body{font-family:Inter,Arial,sans-serif;padding:24px;color:#16132b;font-size:11px}
            table{width:100%;border-collapse:collapse;margin-top:16px}th,td{border:1px solid #e2e8f0;padding:6px 8px;text-align:left}
            th{background:#f8f9fd;font-size:10px;text-transform:uppercase}</style></head><body>
            <div style="display:flex;align-items:center;gap:12px">
              ${liveLogoUrl ? `<img src="${escapeHtml(liveLogoUrl)}" style="height:40px;width:40px;object-fit:contain"/>` : ''}
              <div><h1 style="margin:0;font-size:18px">${escapeHtml(hospital.hospital_name)} — Audit Log Report</h1>
              <p style="margin:2px 0 0;color:#64748B">Reason: ${escapeHtml(exportReason.trim())} · Events: ${filteredEvents.length} · Printed: ${escapeHtml(new Date().toLocaleString())}</p></div>
            </div>
            <table><thead><tr><th>Time</th><th>User</th><th>Role</th><th>Action</th><th>Module</th><th>Record</th><th>Result</th><th>Severity</th></tr></thead>
            <tbody>${rowsHtml}</tbody></table></body></html>`);
          win.document.close();
          win.focus();
          setTimeout(() => win.print(), 250);
        }
      }

      setShowExportModal(false);
      setExportReason('');
      showNotice('ok', `Export logged and generated (${filteredEvents.length} event(s)).`);
      await loadData();
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Export aborted because audit logging failed.');
    } finally {
      setExportBusy(false);
    }
  };

  if (!canViewFull) {
    return (
      <div className="space-y-5">
        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-sm">
          <h1 className="text-xl font-bold text-[#16132b]">My sign-in history</h1>
          <p className="mt-1 text-xs text-[#64748B]">
            Full hospital audit log access is restricted to Hospital Admin, Quality Officer, Auditor, or permitted Department Heads. Below is your own sign-in activity.
          </p>
          <div className="mt-5">
            <MySignInHistoryPanel hospitalId={hospital.id} userId={currentUserId} />
          </div>
        </div>
      </div>
    );
  }

  const openAlertsCount = alerts.filter((a) => a.status === 'open').length;

  return (
    <div className="space-y-5" style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold text-[#16132b]">Audit log</h1>
            <span className="inline-flex items-center gap-1 rounded-full border border-[#BFDBFE] bg-[#EFF6FF] px-2.5 py-0.5 text-[11px] font-semibold text-[#1D4ED8]">
              <ShieldCheck className="h-3 w-3" /> Permanent · Append-only
            </span>
            {syncedOfflineCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full border border-[#FED7AA] bg-[#FFF7ED] px-2.5 py-0.5 text-[11px] font-semibold text-[#C2410C]">
                <WifiOff className="h-3 w-3" /> {syncedOfflineCount} offline synced
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-[#64748B]">
            {hospital.hospital_name} · Every recorded action is permanent — no entry can be edited or deleted. Times stored in UTC and displayed in local time.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-semibold text-[#1E293B] hover:bg-[#F8F9FD] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          {canExport && (
            <button
              type="button"
              onClick={() => setShowExportModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#582BE8] px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#4419C6]"
            >
              <Download className="h-3.5 w-3.5" />
              Export
            </button>
          )}
        </div>
      </div>

      {/* Inline Toast */}
      {toast && (
        <div
          className={`flex items-center justify-between rounded-xl border px-4 py-2.5 text-xs font-medium ${
            toast.kind === 'ok'
              ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]'
              : 'border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]'
          }`}
        >
          <span>{toast.text}</span>
          <button type="button" onClick={() => setToast(null)} aria-label="Dismiss">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {error && (
        <div className="flex items-center justify-between rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs text-[#DC2626]">
          <span>Couldn&apos;t load audit log: {error}</span>
          <button
            type="button"
            onClick={() => void loadData()}
            className="rounded-lg border border-[#FECACA] bg-white px-3 py-1 font-semibold text-[#DC2626]"
          >
            Retry
          </button>
        </div>
      )}

      {/* Top 5 KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <button
          type="button"
          onClick={() => {
            setTab('events');
            handleClearFilters();
          }}
          className="rounded-xl border border-[#E2E8F0] bg-white p-4 text-left shadow-sm transition hover:border-[#582BE8]"
        >
          <p className="text-[11px] font-medium text-[#64748B]">Events today</p>
          <p className="mt-1 text-2xl font-bold text-[#1D4ED8]">{metrics.eventsToday}</p>
        </button>
        <button
          type="button"
          onClick={() => {
            setTab('events');
            setWaitingOnly(false);
            setDraftFilters({ ...EMPTY_AUDIT_FILTERS, result: 'failed', module: 'auth' });
            setAppliedFilters({ ...EMPTY_AUDIT_FILTERS, result: 'failed', module: 'auth' });
          }}
          className="rounded-xl border border-[#E2E8F0] bg-white p-4 text-left shadow-sm transition hover:border-[#DC2626]"
        >
          <p className="text-[11px] font-medium text-[#64748B]">Failed sign-ins</p>
          <p className="mt-1 text-2xl font-bold text-[#DC2626]">{metrics.failedSignIns}</p>
        </button>
        <button
          type="button"
          onClick={() => {
            setTab('events');
            setWaitingOnly(false);
            setDraftFilters({ ...EMPTY_AUDIT_FILTERS, severity: 'sensitive' });
            setAppliedFilters({ ...EMPTY_AUDIT_FILTERS, severity: 'sensitive' });
          }}
          className="rounded-xl border border-[#E2E8F0] bg-white p-4 text-left shadow-sm transition hover:border-[#C2410C]"
        >
          <p className="text-[11px] font-medium text-[#64748B]">Sensitive actions</p>
          <p className="mt-1 text-2xl font-bold text-[#C2410C]">{metrics.sensitiveActions}</p>
        </button>
        <button
          type="button"
          onClick={() => {
            setTab('events');
            setWaitingOnly(false);
            setDraftFilters({ ...EMPTY_AUDIT_FILTERS, result: 'blocked' });
            setAppliedFilters({ ...EMPTY_AUDIT_FILTERS, result: 'blocked' });
          }}
          className="rounded-xl border border-[#E2E8F0] bg-white p-4 text-left shadow-sm transition hover:border-[#DC2626]"
        >
          <p className="text-[11px] font-medium text-[#64748B]">Blocked attempts</p>
          <p className="mt-1 text-2xl font-bold text-[#DC2626]">{metrics.blockedAttempts}</p>
        </button>
        <button
          type="button"
          onClick={() => {
            setTab('events');
            setWaitingOnly(true);
            setAppliedFilters(EMPTY_AUDIT_FILTERS);
            setDraftFilters(EMPTY_AUDIT_FILTERS);
          }}
          className="rounded-xl border border-[#E2E8F0] bg-white p-4 text-left shadow-sm transition hover:border-[#582BE8]"
        >
          <p className="text-[11px] font-medium text-[#64748B]">Waiting for review</p>
          <p className="mt-1 text-2xl font-bold text-[#582BE8]">{metrics.waitingReview}</p>
        </button>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1 rounded-2xl border border-[#E2E8F0] bg-white p-1.5 text-xs font-semibold shadow-sm">
        <button
          type="button"
          onClick={() => setTab('events')}
          className={`rounded-xl px-4 py-2 transition ${tab === 'events' ? 'bg-[#582BE8] text-white' : 'text-[#64748B] hover:bg-[#F8F9FD]'}`}
        >
          Events ({filteredEvents.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('alerts')}
          className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 transition ${tab === 'alerts' ? 'bg-[#582BE8] text-white' : 'text-[#64748B] hover:bg-[#F8F9FD]'}`}
        >
          Alerts &amp; policy
          {openAlertsCount > 0 && (
            <span className="rounded-full bg-[#DC2626] px-1.5 py-0.5 text-[10px] font-bold text-white">
              {openAlertsCount}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setTab('my_signins')}
          className={`rounded-xl px-4 py-2 transition ${tab === 'my_signins' ? 'bg-[#582BE8] text-white' : 'text-[#64748B] hover:bg-[#F8F9FD]'}`}
        >
          My sign-in history
        </button>
      </div>

      {tab === 'my_signins' && (
        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-sm">
          <MySignInHistoryPanel hospitalId={hospital.id} userId={currentUserId} />
        </div>
      )}

      {tab === 'alerts' && (
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="space-y-3 rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
            <div>
              <h2 className="text-sm font-bold text-[#16132b]">Triggered alerts</h2>
              <p className="text-[11px] text-[#64748B]">
                An alert means someone should check — it is not proof of wrongdoing.
              </p>
            </div>
            {alerts.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#E2E8F0] bg-[#F8F9FD] px-4 py-8 text-center text-xs text-[#64748B]">
                No alerts triggered yet.
              </div>
            ) : (
              <div className="space-y-2.5">
                {alerts.map((al) => {
                  const sev = SEVERITY_STYLE[al.severity];
                  return (
                    <div
                      key={al.id}
                      className="rounded-xl border p-3.5 text-xs"
                      style={{ borderColor: sev.border, backgroundColor: al.status === 'checked' ? '#F8F9FD' : sev.bg }}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold text-white"
                              style={{ backgroundColor: sev.color }}
                            >
                              <AlertTriangle className="h-3 w-3" /> {sev.label}
                            </span>
                            <span className="font-bold text-[#16132b]">{al.title}</span>
                          </div>
                          <p className="text-[#334155]">{al.message}</p>
                          <p className="text-[10px] font-medium text-[#64748B]">
                            Check needed — not proof of wrongdoing · {formatLocalAuditTime(al.created_at)}
                          </p>
                        </div>
                        {al.status === 'checked' ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-[#BBF7D0] bg-[#F0FDF4] px-2.5 py-0.5 text-[10px] font-semibold text-[#15803D]">
                            <CheckCircle2 className="h-3 w-3" /> Checked
                          </span>
                        ) : (
                          isAuditor && (
                            <button
                              type="button"
                              disabled={actionBusy}
                              onClick={() => void handleMarkAlertChecked(al.id)}
                              className="rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1E293B] hover:bg-[#F8F9FD]"
                            >
                              Mark checked
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="space-y-4 rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
            <div>
              <h2 className="text-sm font-bold text-[#16132b]">Hospital alert limits &amp; retention</h2>
              <p className="text-[11px] text-[#64748B]">
                Configured per hospital from live settings — never hardcoded. {rules.updated_by_name ? `Last updated by ${rules.updated_by_name}.` : ''}
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs">
                <span className="font-medium text-[#334155]">Failed sign-ins limit</span>
                <input
                  type="number"
                  min={2}
                  disabled={!isAdmin}
                  value={ruleDraft.failed_login_threshold}
                  onChange={(e) => setRuleDraft((d) => ({ ...d, failed_login_threshold: Number(e.target.value) }))}
                  className="mt-1 w-full rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs disabled:bg-[#F1F5F9]"
                />
              </label>
              <label className="text-xs">
                <span className="font-medium text-[#334155]">Failed sign-ins window (min)</span>
                <input
                  type="number"
                  min={1}
                  disabled={!isAdmin}
                  value={ruleDraft.failed_login_window_min}
                  onChange={(e) => setRuleDraft((d) => ({ ...d, failed_login_window_min: Number(e.target.value) }))}
                  className="mt-1 w-full rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs disabled:bg-[#F1F5F9]"
                />
              </label>
              <label className="text-xs">
                <span className="font-medium text-[#334155]">Patient views limit</span>
                <input
                  type="number"
                  min={5}
                  disabled={!isAdmin}
                  value={ruleDraft.patient_view_threshold}
                  onChange={(e) => setRuleDraft((d) => ({ ...d, patient_view_threshold: Number(e.target.value) }))}
                  className="mt-1 w-full rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs disabled:bg-[#F1F5F9]"
                />
              </label>
              <label className="text-xs">
                <span className="font-medium text-[#334155]">Patient views window (min)</span>
                <input
                  type="number"
                  min={1}
                  disabled={!isAdmin}
                  value={ruleDraft.patient_view_window_min}
                  onChange={(e) => setRuleDraft((d) => ({ ...d, patient_view_window_min: Number(e.target.value) }))}
                  className="mt-1 w-full rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs disabled:bg-[#F1F5F9]"
                />
              </label>
              <label className="text-xs">
                <span className="font-medium text-[#334155]">Large export alert (rows)</span>
                <input
                  type="number"
                  min={10}
                  disabled={!isAdmin}
                  value={ruleDraft.large_export_threshold}
                  onChange={(e) => setRuleDraft((d) => ({ ...d, large_export_threshold: Number(e.target.value) }))}
                  className="mt-1 w-full rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs disabled:bg-[#F1F5F9]"
                />
              </label>
              <label className="text-xs">
                <span className="font-medium text-[#334155]">Retention period (days, min 365)</span>
                <input
                  type="number"
                  min={365}
                  disabled={!isAdmin}
                  value={ruleDraft.retention_days}
                  onChange={(e) => setRuleDraft((d) => ({ ...d, retention_days: Number(e.target.value) }))}
                  className="mt-1 w-full rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs disabled:bg-[#F1F5F9]"
                />
              </label>
            </div>
            <div className="space-y-2 border-t border-[#F1F5F9] pt-3 text-xs">
              <label className="flex items-center gap-2 text-[#334155]">
                <input
                  type="checkbox"
                  disabled={!isAdmin}
                  checked={ruleDraft.outside_shift_alert}
                  onChange={(e) => setRuleDraft((d) => ({ ...d, outside_shift_alert: e.target.checked }))}
                />
                Alert on access outside a person&apos;s scheduled shift
              </label>
              <label className="flex items-center gap-2 text-[#334155]">
                <input
                  type="checkbox"
                  disabled={!isAdmin}
                  checked={ruleDraft.new_admin_alert}
                  onChange={(e) => setRuleDraft((d) => ({ ...d, new_admin_alert: e.target.checked }))}
                />
                Alert when a new hospital administrator is created
              </label>
              <label className="flex items-center gap-2 text-[#334155]">
                <input
                  type="checkbox"
                  disabled={!isAdmin}
                  checked={ruleDraft.break_glass_alert}
                  onChange={(e) => setRuleDraft((d) => ({ ...d, break_glass_alert: e.target.checked }))}
                />
                Alert immediately on emergency break-glass access
              </label>
            </div>
            {isAdmin && (
              <button
                type="button"
                disabled={savingRules}
                onClick={() => void handleSaveRules()}
                className="rounded-xl bg-[#582BE8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4419C6] disabled:opacity-50"
              >
                {savingRules ? 'Saving…' : 'Save alert policy'}
              </button>
            )}
          </div>
        </div>
      )}

      {tab === 'events' && (
        <div className="space-y-4">
          {/* Filter Card */}
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4 shadow-sm">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-[#16132b]">
                <Filter className="h-4 w-4 text-[#582BE8]" />
                Filters
                {waitingOnly && (
                  <span className="rounded-full bg-[#EEECFE] px-2.5 py-0.5 text-[10px] font-semibold text-[#582BE8]">
                    Flagged / waiting for review
                  </span>
                )}
                {relatedFilter && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#EFF6FF] px-2.5 py-0.5 text-[10px] font-semibold text-[#1D4ED8]">
                    <Link2 className="h-3 w-3" /> Related: {relatedFilter.label}
                    <button type="button" onClick={() => setRelatedFilter(null)} aria-label="Clear related filter">
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                )}
              </div>

              {savedViews.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-[#64748B]">Saved views:</span>
                  {savedViews.map((sv) => (
                    <span
                      key={sv.id}
                      className="inline-flex items-center gap-1 rounded-full border border-[#DDD6FE] bg-[#EEECFE] px-2.5 py-0.5 text-[11px] font-medium text-[#4419C6]"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setDraftFilters(sv.filters);
                          setAppliedFilters(sv.filters);
                        }}
                      >
                        {sv.name}
                      </button>
                      <button
                        type="button"
                        title="Remove saved filter preset"
                        onClick={() => void deleteAuditView(sv.id).then(loadData)}
                        className="text-[#64748B] hover:text-[#DC2626]"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
              <input
                type="datetime-local"
                aria-label="Date and time from"
                value={draftFilters.dateFrom}
                onChange={(e) => setDraftFilters((f) => ({ ...f, dateFrom: e.target.value }))}
                className="rounded-xl border border-[#E2E8F0] px-3 py-1.5 text-xs focus:border-[#582BE8] focus:outline-none"
              />
              <input
                type="datetime-local"
                aria-label="Date and time to"
                value={draftFilters.dateTo}
                onChange={(e) => setDraftFilters((f) => ({ ...f, dateTo: e.target.value }))}
                className="rounded-xl border border-[#E2E8F0] px-3 py-1.5 text-xs focus:border-[#582BE8] focus:outline-none"
              />
              <input
                type="text"
                placeholder="User name or email"
                value={draftFilters.user}
                onChange={(e) => setDraftFilters((f) => ({ ...f, user: e.target.value }))}
                className="rounded-xl border border-[#E2E8F0] px-3 py-1.5 text-xs focus:border-[#582BE8] focus:outline-none"
              />
              <select
                value={draftFilters.role}
                onChange={(e) => setDraftFilters((f) => ({ ...f, role: e.target.value }))}
                aria-label="Filter by role"
                className="rounded-xl border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs focus:border-[#582BE8] focus:outline-none"
              >
                <option value="">All roles</option>
                {roleOptions.map((r) => (
                  <option key={r} value={r}>{r.replace(/_/g, ' ')}</option>
                ))}
              </select>
              <select
                value={draftFilters.department}
                onChange={(e) => setDraftFilters((f) => ({ ...f, department: e.target.value }))}
                aria-label="Filter by department"
                className="rounded-xl border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs focus:border-[#582BE8] focus:outline-none"
              >
                <option value="">All departments</option>
                {deptOptions.map((d) => (
                  <option key={d.id} value={d.name}>{d.name}</option>
                ))}
              </select>
              <select
                value={draftFilters.branch}
                onChange={(e) => setDraftFilters((f) => ({ ...f, branch: e.target.value }))}
                aria-label="Filter by branch"
                className="rounded-xl border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs focus:border-[#582BE8] focus:outline-none"
              >
                <option value="">All branches</option>
                {branchOptions.map((b) => (
                  <option key={b.id} value={b.code ?? b.id}>{b.name}</option>
                ))}
              </select>
              <select
                value={draftFilters.module}
                onChange={(e) => setDraftFilters((f) => ({ ...f, module: e.target.value }))}
                aria-label="Filter by module"
                className="rounded-xl border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs focus:border-[#582BE8] focus:outline-none"
              >
                <option value="">All modules</option>
                {moduleOptions.map(([id, label]) => (
                  <option key={id} value={id}>{label}</option>
                ))}
              </select>
              <input
                type="text"
                placeholder="Action (e.g. ROLE, EXPORT)"
                value={draftFilters.action}
                onChange={(e) => setDraftFilters((f) => ({ ...f, action: e.target.value }))}
                className="rounded-xl border border-[#E2E8F0] px-3 py-1.5 text-xs focus:border-[#582BE8] focus:outline-none"
              />
              <input
                type="text"
                placeholder="Patient MRN"
                value={draftFilters.patientMrn}
                onChange={(e) => setDraftFilters((f) => ({ ...f, patientMrn: e.target.value }))}
                className="rounded-xl border border-[#E2E8F0] px-3 py-1.5 text-xs focus:border-[#582BE8] focus:outline-none"
              />
              <select
                value={draftFilters.severity}
                onChange={(e) => setDraftFilters((f) => ({ ...f, severity: e.target.value }))}
                aria-label="Filter by severity"
                className="rounded-xl border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs focus:border-[#582BE8] focus:outline-none"
              >
                <option value="">All severities</option>
                {(Object.keys(SEVERITY_STYLE) as AuditSeverity[]).map((k) => (
                  <option key={k} value={k}>{SEVERITY_STYLE[k].label}</option>
                ))}
              </select>
              <select
                value={draftFilters.result}
                onChange={(e) => setDraftFilters((f) => ({ ...f, result: e.target.value }))}
                aria-label="Filter by result"
                className="rounded-xl border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs focus:border-[#582BE8] focus:outline-none"
              >
                <option value="">All results</option>
                <option value="success">Success</option>
                <option value="failed">Failed</option>
                <option value="blocked">Blocked</option>
              </select>

              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={handleApplyFilters}
                  className="flex-1 rounded-xl bg-[#582BE8] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4419C6]"
                >
                  Apply
                </button>
                <button
                  type="button"
                  onClick={handleClearFilters}
                  className="rounded-xl border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#1E293B] hover:bg-[#F8F9FD]"
                  title="Clear filters"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowSaveViewModal(true)}
                  className="rounded-xl border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#582BE8] hover:bg-[#EEECFE]"
                  title="Save view"
                >
                  <BookmarkPlus className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Events Table (NO Edit or Delete buttons anywhere!) */}
          <div className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-sm">
            {loading ? (
              <div className="py-12 text-center text-xs text-[#64748B]">Loading immutable audit events…</div>
            ) : filteredEvents.length === 0 ? (
              <div className="py-12 text-center text-xs text-[#64748B]">
                No audit events match your current filters.
              </div>
            ) : (
              <div className="max-h-[62vh] overflow-auto">
                <table className="w-full min-w-[1020px] border-collapse text-left text-xs">
                  <thead className="sticky top-0 z-10 border-b border-[#E2E8F0] bg-[#F8F9FD] text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
                    <tr>
                      <th className="px-3.5 py-3">Time</th>
                      <th className="px-3.5 py-3">User</th>
                      <th className="px-3.5 py-3">Role</th>
                      <th className="px-3.5 py-3">Action</th>
                      <th className="px-3.5 py-3">Module</th>
                      <th className="px-3.5 py-3">Record</th>
                      <th className="px-3.5 py-3">Result</th>
                      <th className="px-3.5 py-3">Severity</th>
                      <th className="px-3.5 py-3">Device</th>
                      <th className="px-3.5 py-3 text-right">Inspect</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {filteredEvents.map((ev) => {
                      const sev = SEVERITY_STYLE[ev.severity] ?? SEVERITY_STYLE.info;
                      const rStatus = latestStatus(ev.id);
                      const isSel = selectedEventId === ev.id;
                      return (
                        <tr
                          key={ev.id}
                          onClick={() => setSelectedEventId(ev.id)}
                          className={`cursor-pointer transition ${isSel ? 'bg-[#EEECFE]' : 'hover:bg-[#F8F9FD]'}`}
                        >
                          <td className="whitespace-nowrap px-3.5 py-3 text-[#1E293B]" title={`UTC: ${ev.created_at}`}>
                            {formatLocalAuditTime(ev.created_at)}
                            {ev.is_offline_sync && (
                              <span className="ml-1 rounded bg-[#FFF7ED] px-1 py-0.5 text-[9px] font-bold text-[#C2410C]">
                                Offline
                              </span>
                            )}
                          </td>
                          <td className="px-3.5 py-3 font-semibold text-[#16132b]">{ev.actor_name}</td>
                          <td className="px-3.5 py-3 capitalize text-[#64748B]">{ev.actor_role.replace(/_/g, ' ')}</td>
                          <td className="px-3.5 py-3 font-medium text-[#16132b]">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span>{ev.action.replace(/_/g, ' ')}</span>
                              {rStatus === 'flagged' && (
                                <span className="inline-flex items-center gap-0.5 rounded-full bg-[#FFF7ED] px-1.5 py-0.5 text-[9px] font-bold text-[#C2410C]">
                                  <Flag className="h-2.5 w-2.5" /> Flagged
                                </span>
                              )}
                              {rStatus === 'reviewed' && (
                                <span className="inline-flex items-center gap-0.5 rounded-full bg-[#F0FDF4] px-1.5 py-0.5 text-[9px] font-bold text-[#15803D]">
                                  <CheckCircle2 className="h-2.5 w-2.5" /> Reviewed
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-3.5 py-3 capitalize text-[#334155]">{ev.module_id.replace(/_/g, ' ')}</td>
                          <td className="px-3.5 py-3 text-[#334155]">
                            {ev.patient_mrn ? (
                              <span className="font-mono text-[11px] font-semibold text-[#1D4ED8]">MRN {ev.patient_mrn}</span>
                            ) : (
                              <span>
                                {ev.record_type || '—'}
                                {ev.record_id ? ` · ${ev.record_id.slice(0, 10)}` : ''}
                              </span>
                            )}
                          </td>
                          <td className="px-3.5 py-3 capitalize">
                            <span
                              className={
                                ev.result === 'success'
                                  ? 'font-semibold text-[#15803D]'
                                  : ev.result === 'blocked'
                                    ? 'font-semibold text-[#C2410C]'
                                    : 'font-semibold text-[#DC2626]'
                              }
                            >
                              {ev.result}
                            </span>
                          </td>
                          <td className="px-3.5 py-3">
                            <span
                              className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold"
                              style={{ color: sev.color, backgroundColor: sev.bg, borderColor: sev.border }}
                            >
                              {ev.severity === 'critical' && <ShieldAlert className="h-3 w-3" />}
                              {sev.label}
                            </span>
                          </td>
                          <td className="max-w-[140px] truncate px-3.5 py-3 text-[11px] text-[#64748B]" title={ev.device_info ?? ''}>
                            {ev.device_info || 'Server'}
                          </td>
                          <td className="whitespace-nowrap px-3.5 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setSelectedEventId(ev.id)}
                                className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#582BE8] hover:bg-[#EEECFE]"
                              >
                                <Eye className="h-3 w-3" /> View
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setRelatedFilter({
                                    kind: ev.user_id ? 'user' : 'record',
                                    value: ev.user_id ?? `${ev.record_type}:${ev.record_id ?? ''}`,
                                    label: ev.user_id ? ev.actor_name : ev.record_type || ev.action,
                                  })
                                }
                                title="Show related"
                                className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2 py-1 text-[11px] font-medium text-[#334155] hover:bg-[#F8F9FD]"
                              >
                                <Link2 className="h-3 w-3" />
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
          </div>
        </div>
      )}

      {/* Right-side Detail Panel (NO Edit or Delete buttons!) */}
      {selectedEvent && (
        <div className="fixed inset-0 z-40 flex justify-end bg-black/40" onClick={() => setSelectedEventId(null)}>
          <div
            className="flex h-full w-full max-w-xl flex-col bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between border-b border-[#E2E8F0] px-6 py-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className="inline-flex rounded-full border px-2.5 py-0.5 text-[10px] font-bold"
                    style={{
                      color: (SEVERITY_STYLE[selectedEvent.severity] ?? SEVERITY_STYLE.info).color,
                      backgroundColor: (SEVERITY_STYLE[selectedEvent.severity] ?? SEVERITY_STYLE.info).bg,
                      borderColor: (SEVERITY_STYLE[selectedEvent.severity] ?? SEVERITY_STYLE.info).border,
                    }}
                  >
                    {(SEVERITY_STYLE[selectedEvent.severity] ?? SEVERITY_STYLE.info).label}
                  </span>
                  <span className="text-[11px] font-semibold uppercase text-[#64748B]">
                    Result: {selectedEvent.result}
                  </span>
                </div>
                <h2 className="mt-1.5 text-base font-bold text-[#16132b]">
                  {selectedEvent.action.replace(/_/g, ' ')}
                </h2>
                <p className="text-[11px] text-[#64748B]">
                  {formatLocalAuditTime(selectedEvent.created_at)} (UTC: {selectedEvent.created_at})
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedEventId(null);
                  setFlagOpen(false);
                }}
                className="rounded-lg p-1.5 text-[#64748B] hover:bg-[#F8F9FD]"
                aria-label="Close detail panel"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5 text-xs">
              {/* Related shortcuts */}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setRelatedFilter({
                      kind: 'user',
                      value: selectedEvent.user_id ?? selectedEvent.actor_name,
                      label: `User: ${selectedEvent.actor_name}`,
                    });
                    setSelectedEventId(null);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-[#F8F9FD] px-2.5 py-1 text-[11px] font-semibold text-[#1D4ED8] hover:bg-[#EFF6FF]"
                >
                  <Link2 className="h-3 w-3" /> Same user
                </button>
                {selectedEvent.record_type && (
                  <button
                    type="button"
                    onClick={() => {
                      setRelatedFilter({
                        kind: 'record',
                        value: `${selectedEvent.record_type}:${selectedEvent.record_id ?? ''}`,
                        label: `Record: ${selectedEvent.record_type}`,
                      });
                      setSelectedEventId(null);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-[#F8F9FD] px-2.5 py-1 text-[11px] font-semibold text-[#1D4ED8] hover:bg-[#EFF6FF]"
                  >
                    <Link2 className="h-3 w-3" /> Same record
                  </button>
                )}
                {selectedEvent.session_id && (
                  <button
                    type="button"
                    onClick={() => {
                      setRelatedFilter({
                        kind: 'session',
                        value: selectedEvent.session_id!,
                        label: `Session ${selectedEvent.session_id!.slice(0, 8)}`,
                      });
                      setSelectedEventId(null);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-[#F8F9FD] px-2.5 py-1 text-[11px] font-semibold text-[#1D4ED8] hover:bg-[#EFF6FF]"
                  >
                    <Link2 className="h-3 w-3" /> Same session
                  </button>
                )}
              </div>

              {/* Event metadata (preserves actor name & role AT THAT TIME!) */}
              <dl className="grid grid-cols-2 gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] p-4">
                <div>
                  <dt className="text-[10px] font-semibold uppercase text-[#64748B]">User (at that time)</dt>
                  <dd className="font-semibold text-[#16132b]">{selectedEvent.actor_name}</dd>
                </div>
                <div>
                  <dt className="text-[10px] font-semibold uppercase text-[#64748B]">Role (at that time)</dt>
                  <dd className="capitalize font-semibold text-[#16132b]">{selectedEvent.actor_role.replace(/_/g, ' ')}</dd>
                </div>
                <div>
                  <dt className="text-[10px] font-semibold uppercase text-[#64748B]">Branch</dt>
                  <dd className="text-[#1E293B]">{selectedEvent.branch_code || 'main'}</dd>
                </div>
                <div>
                  <dt className="text-[10px] font-semibold uppercase text-[#64748B]">Department</dt>
                  <dd className="text-[#1E293B]">{selectedEvent.department_name || '—'}</dd>
                </div>
                <div>
                  <dt className="text-[10px] font-semibold uppercase text-[#64748B]">Module</dt>
                  <dd className="capitalize text-[#1E293B]">{selectedEvent.module_id.replace(/_/g, ' ')}</dd>
                </div>
                <div>
                  <dt className="text-[10px] font-semibold uppercase text-[#64748B]">Patient MRN</dt>
                  <dd className="font-mono text-[#1D4ED8]">{selectedEvent.patient_mrn || '—'}</dd>
                </div>
                <div>
                  <dt className="text-[10px] font-semibold uppercase text-[#64748B]">IP address</dt>
                  <dd className="font-mono text-[#1E293B]">{selectedEvent.ip_address || '—'}</dd>
                </div>
                <div>
                  <dt className="text-[10px] font-semibold uppercase text-[#64748B]">Device</dt>
                  <dd className="break-words text-[#1E293B]">{selectedEvent.device_info || 'Server'}</dd>
                </div>
                {selectedEvent.reason && (
                  <div className="col-span-2">
                    <dt className="text-[10px] font-semibold uppercase text-[#64748B]">Reason</dt>
                    <dd className="font-medium text-[#16132b]">{selectedEvent.reason}</dd>
                  </div>
                )}
              </dl>

              {/* Side-by-side Old value (#FEF2F2) vs New value (#F0FDF4) WITH EXPLICIT LABELS */}
              <div>
                <h3 className="mb-2 text-xs font-bold text-[#16132b]">Old vs New values</h3>
                {(() => {
                  const diffs = computeDiffRows(selectedEvent.old_value, selectedEvent.new_value, canViewSensitive);
                  if (diffs.length === 0) {
                    return <p className="rounded-xl bg-[#F8F9FD] px-3.5 py-3 text-[#64748B]">No field snapshot recorded for this event.</p>;
                  }
                  return (
                    <div className="overflow-hidden rounded-xl border border-[#E2E8F0]">
                      <table className="w-full border-collapse text-left text-[11px]">
                        <thead className="border-b border-[#E2E8F0] bg-[#F8F9FD] text-[10px] font-bold uppercase text-[#64748B]">
                          <tr>
                            <th className="px-3 py-2">Field</th>
                            <th className="px-3 py-2" style={{ backgroundColor: DIFF_COLORS.oldBg, color: '#991B1B' }}>
                              Old value
                            </th>
                            <th className="px-3 py-2" style={{ backgroundColor: DIFF_COLORS.newBg, color: '#166534' }}>
                              New value
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#F1F5F9]">
                          {diffs.map((d) => (
                            <tr key={d.field}>
                              <td className="px-3 py-2 font-semibold text-[#334155]">{d.field}</td>
                              <td
                                className="break-all px-3 py-2 font-mono text-[#7F1D1D]"
                                style={{ backgroundColor: d.changed ? DIFF_COLORS.oldBg : '#FFFFFF' }}
                              >
                                <span className="sr-only">Old value: </span>
                                {d.oldText}
                              </td>
                              <td
                                className="break-all px-3 py-2 font-mono text-[#14532D]"
                                style={{ backgroundColor: d.changed ? DIFF_COLORS.newBg : '#FFFFFF' }}
                              >
                                <span className="sr-only">New value: </span>
                                {d.newText}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  );
                })()}
                {!canViewSensitive && (
                  <p className="mt-1.5 text-[10px] text-[#64748B]">
                    Sensitive personal fields are shown as &quot;changed&quot; based on your role permissions. Secrets/passwords are never stored.
                  </p>
                )}
              </div>

              {/* Reviews Timeline (append-only!) */}
              <div>
                <h3 className="mb-2 text-xs font-bold text-[#16132b]">Review notes</h3>
                {(reviewsByEvent.get(selectedEvent.id) ?? []).length === 0 ? (
                  <p className="text-[#64748B]">No flags or review notes yet.</p>
                ) : (
                  <div className="space-y-2">
                    {(reviewsByEvent.get(selectedEvent.id) ?? []).map((r) => (
                      <div key={r.id} className="rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] p-3">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              r.status === 'flagged' ? 'bg-[#FFF7ED] text-[#C2410C]' : 'bg-[#F0FDF4] text-[#15803D]'
                            }`}
                          >
                            {r.status === 'flagged' ? <Flag className="h-3 w-3" /> : <CheckCircle2 className="h-3 w-3" />}
                            {r.status === 'flagged' ? 'Flagged for review' : 'Marked reviewed'}
                          </span>
                          <span className="text-[10px] text-[#64748B]">{formatLocalAuditTime(r.created_at)}</span>
                        </div>
                        <p className="mt-1 text-[#1E293B]">{r.note}</p>
                        <p className="mt-0.5 text-[10px] text-[#64748B]">By {r.reviewer_name}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Flag / Mark reviewed controls (Admin, Quality Officer, Auditor ONLY) */}
              {isAuditor && (
                <div className="space-y-3 border-t border-[#E2E8F0] pt-4">
                  {flagOpen ? (
                    <div className="space-y-2 rounded-xl border border-[#FED7AA] bg-[#FFF7ED] p-3">
                      <label className="block text-[11px] font-semibold text-[#C2410C]">
                        Why are you flagging this event? (required)
                      </label>
                      <textarea
                        rows={2}
                        value={flagNote}
                        onChange={(e) => setFlagNote(e.target.value)}
                        placeholder="Describe what needs checking…"
                        className="w-full rounded-lg border border-[#FED7AA] bg-white p-2 text-xs focus:outline-none"
                      />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={actionBusy || !flagNote.trim()}
                          onClick={() => void handleFlagOrReview('flag_event')}
                          className="rounded-lg bg-[#C2410C] px-3 py-1.5 font-semibold text-white disabled:opacity-50"
                        >
                          Submit flag
                        </button>
                        <button
                          type="button"
                          onClick={() => setFlagOpen(false)}
                          className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 font-medium text-[#1E293B]"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <input
                        type="text"
                        placeholder="Optional review note…"
                        value={reviewNote}
                        onChange={(e) => setReviewNote(e.target.value)}
                        className="w-full rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs focus:border-[#582BE8] focus:outline-none"
                      />
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => setFlagOpen(true)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[#FED7AA] bg-[#FFF7ED] px-3.5 py-2 font-semibold text-[#C2410C] hover:bg-[#FFEDD5]"
                        >
                          <Flag className="h-3.5 w-3.5" /> Flag for review
                        </button>
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => void handleFlagOrReview('mark_reviewed')}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#15803D] px-3.5 py-2 font-semibold text-white hover:bg-[#166534] disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" /> Mark reviewed
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Save Filter View Modal */}
      {showSaveViewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-2xl">
            <h3 className="text-sm font-bold text-[#16132b]">Save filter view</h3>
            <p className="mt-1 text-xs text-[#64748B]">Save your current filters so you can reopen them in one click.</p>
            <input
              type="text"
              value={viewName}
              onChange={(e) => setViewName(e.target.value)}
              placeholder="e.g. Failed sign-ins this week"
              className="mt-3 w-full rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs focus:border-[#582BE8] focus:outline-none"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowSaveViewModal(false)}
                className="rounded-xl border border-[#E2E8F0] px-3.5 py-1.5 text-xs font-semibold text-[#1E293B]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleSaveView()}
                className="rounded-xl bg-[#582BE8] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#4419C6]"
              >
                Save view
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Export Modal (Reason Required + Logged Server-Side!) */}
      {showExportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-[#16132b]">Export audit log</h3>
                <p className="mt-0.5 text-xs text-[#64748B]">
                  {filteredEvents.length} filtered event(s). Every export is permanently recorded in the audit log.
                </p>
              </div>
              <button type="button" onClick={() => setShowExportModal(false)} className="text-[#64748B]" aria-label="Close">
                <X className="h-4 w-4" />
              </button>
            </div>

            {shouldTriggerLargeExportAlert(filteredEvents.length, rules.large_export_threshold) && (
              <div className="mt-3 flex items-start gap-2 rounded-xl border border-[#FED7AA] bg-[#FFF7ED] px-3 py-2 text-xs text-[#C2410C]">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  This export exceeds your hospital&apos;s large export threshold ({rules.large_export_threshold} rows) and will create a review alert.
                </span>
              </div>
            )}

            <div className="mt-4 grid grid-cols-2 gap-2 text-xs">
              <button
                type="button"
                onClick={() => setExportFormat('excel_csv')}
                className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 font-semibold ${
                  exportFormat === 'excel_csv'
                    ? 'border-[#582BE8] bg-[#EEECFE] text-[#4419C6]'
                    : 'border-[#E2E8F0] text-[#334155]'
                }`}
              >
                <FileSpreadsheet className="h-4 w-4" /> Excel (CSV)
              </button>
              <button
                type="button"
                onClick={() => setExportFormat('pdf')}
                className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 font-semibold ${
                  exportFormat === 'pdf'
                    ? 'border-[#582BE8] bg-[#EEECFE] text-[#4419C6]'
                    : 'border-[#E2E8F0] text-[#334155]'
                }`}
              >
                <Printer className="h-4 w-4" /> PDF (Print)
              </button>
            </div>

            <div className="mt-4">
              <label className="mb-1 block text-xs font-semibold text-[#1E293B]">
                Reason for export <span className="text-[#DC2626]">*</span>
              </label>
              <textarea
                rows={3}
                value={exportReason}
                onChange={(e) => setExportReason(e.target.value)}
                placeholder="e.g. Monthly quality committee inspection"
                className="w-full rounded-xl border border-[#E2E8F0] p-2.5 text-xs focus:border-[#582BE8] focus:outline-none"
              />
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowExportModal(false)}
                className="rounded-xl border border-[#E2E8F0] px-4 py-2 text-xs font-semibold text-[#1E293B]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={exportBusy || exportReason.trim().length < 5}
                onClick={() => void handleExport()}
                className="rounded-xl bg-[#582BE8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4419C6] disabled:opacity-50"
              >
                {exportBusy ? 'Logging & exporting…' : 'Confirm & export'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
