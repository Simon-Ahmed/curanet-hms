export type AuditSeverity = 'info' | 'change' | 'sensitive' | 'critical';
export type AuditResult = 'success' | 'failed' | 'blocked';

export interface AuditEventRow {
  id: string;
  hospital_id: string | null;
  branch_code: string;
  department_name: string;
  user_id: string | null;
  actor_name: string;
  actor_role: string;
  session_id: string | null;
  action: string;
  module_id: string;
  record_type: string;
  record_id: string | null;
  patient_mrn: string | null;
  old_value: Record<string, unknown> | null;
  new_value: Record<string, unknown> | null;
  reason: string;
  result: AuditResult;
  severity: AuditSeverity;
  ip_address: string | null;
  device_info: string | null;
  is_platform_event: boolean;
  is_offline_sync: boolean;
  created_at: string;
}

export interface AuditReviewRow {
  id: string;
  event_id: string;
  reviewer_name: string;
  status: 'flagged' | 'reviewed';
  note: string;
  created_at: string;
}

export interface AuditSavedViewRow {
  id: string;
  name: string;
  filters: AuditFilterState;
  created_at: string;
}

export interface AuditAlertRulesRow {
  hospital_id: string;
  failed_login_threshold: number;
  failed_login_window_min: number;
  patient_view_threshold: number;
  patient_view_window_min: number;
  large_export_threshold: number;
  outside_shift_alert: boolean;
  new_admin_alert: boolean;
  break_glass_alert: boolean;
  retention_days: number;
  updated_by_name: string | null;
}

export interface AuditAlertRow {
  id: string;
  event_id: string | null;
  alert_type: string;
  severity: 'sensitive' | 'critical';
  title: string;
  message: string;
  status: 'open' | 'checked';
  created_at: string;
}

export interface AuditFilterState {
  dateFrom: string;
  dateTo: string;
  user: string;
  role: string;
  department: string;
  branch: string;
  module: string;
  action: string;
  patientMrn: string;
  severity: string;
  result: string;
}

export const EMPTY_AUDIT_FILTERS: AuditFilterState = {
  dateFrom: '',
  dateTo: '',
  user: '',
  role: '',
  department: '',
  branch: '',
  module: '',
  action: '',
  patientMrn: '',
  severity: '',
  result: '',
};

/** Exact Section 5 severity & diff palette (NEVER overridden by custom hospital brand colour!) */
export const SEVERITY_STYLE: Record<
  AuditSeverity,
  { label: string; color: string; bg: string; border: string }
> = {
  info: { label: 'Information', color: '#1D4ED8', bg: '#EFF6FF', border: '#BFDBFE' },
  change: { label: 'Change', color: '#582BE8', bg: '#EEECFE', border: '#DDD6FE' },
  sensitive: { label: 'Sensitive', color: '#C2410C', bg: '#FFF7ED', border: '#FED7AA' },
  critical: { label: 'Critical', color: '#DC2626', bg: '#FEF2F2', border: '#FECACA' },
};

export const DIFF_COLORS = {
  oldBg: '#FEF2F2',
  newBg: '#F0FDF4',
} as const;

const SECRET_KEY_RE = /(password|temp_pass|secret|token|reset_link|api_key|service_role|authorization|cookie|private_key)/i;
const SECRET_VAL_RE = /(sbp_[a-z0-9]{12,}|re_[a-z0-9_]{12,}|eyJhbGciOi|token=[0-9a-f]{24,}|bearer\s+)/i;
const SENSITIVE_VIEW_KEYS = /(national_id|fayda|passport|phone|emergency_contact_phone|home_address|salary|bank_account|diagnosis)/i;

/** Scrub passwords, reset links, secret keys, and tokens recursively before storing/exporting. */
export function scrubAuditSecrets(val: unknown): unknown {
  if (val === null || val === undefined) return null;
  if (typeof val === 'string') {
    return SECRET_VAL_RE.test(val) ? '[REDACTED]' : val;
  }
  if (Array.isArray(val)) return val.map(scrubAuditSecrets);
  if (typeof val === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      out[k] = SECRET_KEY_RE.test(k) ? '[REDACTED]' : scrubAuditSecrets(v);
    }
    return out;
  }
  return val;
}

/** Show sensitive values as "changed" unless the viewer is allowed to inspect them! */
export function maskSensitiveForViewer(
  val: Record<string, unknown> | null,
  canViewSensitive: boolean,
): Record<string, unknown> | null {
  if (!val) return null;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(val)) {
    if (SECRET_KEY_RE.test(k)) {
      out[k] = '[REDACTED]';
    } else if (!canViewSensitive && SENSITIVE_VIEW_KEYS.test(k)) {
      out[k] = 'changed';
    } else {
      out[k] = v;
    }
  }
  return out;
}

/** Build side-by-side Old value vs New value diff rows. */
export function computeDiffRows(
  oldVal: Record<string, unknown> | null,
  newVal: Record<string, unknown> | null,
  canViewSensitive: boolean,
): Array<{ field: string; oldText: string; newText: string; changed: boolean }> {
  const safeOld = maskSensitiveForViewer(oldVal, canViewSensitive) ?? {};
  const safeNew = maskSensitiveForViewer(newVal, canViewSensitive) ?? {};
  const keys = Array.from(new Set([...Object.keys(safeOld), ...Object.keys(safeNew)]));
  return keys.map((k) => {
    const o = safeOld[k] === undefined ? '—' : typeof safeOld[k] === 'object' ? JSON.stringify(safeOld[k]) : String(safeOld[k]);
    const n = safeNew[k] === undefined ? '—' : typeof safeNew[k] === 'object' ? JSON.stringify(safeNew[k]) : String(safeNew[k]);
    return { field: k, oldText: o, newText: n, changed: o !== n };
  });
}

/** Stored in UTC ISO; rendered in viewer's local time! */
export function formatLocalAuditTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function shouldTriggerLargeExportAlert(rowCount: number, threshold: number): boolean {
  return rowCount >= threshold;
}

export function validateAuditExportReason(reason: string): { valid: boolean; error?: string } {
  if (reason.trim().length < 5) {
    return { valid: false, error: 'Enter a reason (at least 5 characters) before exporting.' };
  }
  return { valid: true };
}
