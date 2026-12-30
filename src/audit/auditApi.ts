import { supabase } from '../lib/supabase';
import {
  scrubAuditSecrets,
  type AuditAlertRow,
  type AuditAlertRulesRow,
  type AuditEventRow,
  type AuditFilterState,
  type AuditReviewRow,
  type AuditSavedViewRow,
} from './types';

const OFFLINE_QUEUE_KEY = 'curanet_offline_audit_queue_v1';

async function extractError(err: unknown): Promise<string> {
  if (err && typeof err === 'object') {
    const ctx = (err as { context?: Response }).context;
    if (ctx && typeof ctx.json === 'function') {
      try {
        const body = (await ctx.json()) as { error?: { message?: string } };
        if (body?.error?.message) return body.error.message;
      } catch {
        // ignore
      }
    }
    if ('message' in err && typeof (err as { message: unknown }).message === 'string') {
      return (err as { message: string }).message;
    }
  }
  return 'Audit request failed.';
}

export async function callAuditAdmin<T = Record<string, unknown>>(
  body: Record<string, unknown>,
  timeoutMs = 15000,
): Promise<T> {
  const timer = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error('Request timed out.')), timeoutMs),
  );
  const req = supabase.functions.invoke('audit-admin', { body }).then(async ({ data, error }) => {
    if (error) throw new Error(await extractError(error));
    return data as T;
  });
  return Promise.race([req, timer]);
}

export interface AuditWorkspaceData {
  events: AuditEventRow[];
  reviews: AuditReviewRow[];
  savedViews: AuditSavedViewRow[];
  alertRules: AuditAlertRulesRow;
  alerts: AuditAlertRow[];
}

export async function loadAuditWorkspace(hospitalId: string): Promise<AuditWorkspaceData> {
  const [evRes, revRes, viewsRes, rulesRes, alertsRes] = await Promise.all([
    supabase
      .from('audit_events')
      .select('*')
      .eq('hospital_id', hospitalId)
      .order('created_at', { ascending: false })
      .limit(400),
    supabase.from('audit_reviews').select('*').eq('hospital_id', hospitalId).order('created_at', { ascending: false }).limit(400),
    supabase.from('audit_saved_views').select('*').eq('hospital_id', hospitalId).order('created_at', { ascending: false }),
    supabase.from('audit_alert_rules').select('*').eq('hospital_id', hospitalId).maybeSingle(),
    supabase.from('audit_alerts').select('*').eq('hospital_id', hospitalId).order('created_at', { ascending: false }).limit(100),
  ]);

  if (evRes.error) throw new Error(evRes.error.message);

  const defaultRules: AuditAlertRulesRow = {
    hospital_id: hospitalId,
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
  };

  return {
    events: (evRes.data ?? []) as AuditEventRow[],
    reviews: (revRes.data ?? []) as AuditReviewRow[],
    savedViews: (viewsRes.data ?? []) as AuditSavedViewRow[],
    alertRules: (rulesRes.data as AuditAlertRulesRow | null) ?? defaultRules,
    alerts: (alertsRes.data ?? []) as AuditAlertRow[],
  };
}

export async function saveAuditView(hospitalId: string, userId: string, name: string, filters: AuditFilterState): Promise<void> {
  const { error } = await supabase.from('audit_saved_views').insert({
    hospital_id: hospitalId,
    user_id: userId,
    name: name.trim(),
    filters,
  });
  if (error) throw new Error(error.message);
}

export async function deleteAuditView(id: string): Promise<void> {
  await supabase.from('audit_saved_views').delete().eq('id', id);
}

/** Local emergency queue during network outages — syncs cleanly once back online (deduped by client_event_id)! */
export function queueOfflineAuditEvent(event: Record<string, unknown>): void {
  try {
    const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
    const list = raw ? (JSON.parse(raw) as Array<Record<string, unknown>>) : [];
    list.push({
      ...event,
      oldValue: scrubAuditSecrets(event.oldValue),
      newValue: scrubAuditSecrets(event.newValue),
      clientEventId: event.clientEventId || `offline_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      isOfflineSync: true,
    });
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(list.slice(-200)));
  } catch {
    // ignore storage quota errors
  }
}

export async function flushOfflineAuditQueue(hospitalId: string): Promise<number> {
  try {
    const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
    const list = raw ? (JSON.parse(raw) as Array<Record<string, unknown>>) : [];
    if (list.length === 0) return 0;
    const remaining: Array<Record<string, unknown>> = [];
    let synced = 0;
    for (const item of list) {
      try {
        await callAuditAdmin({ action: 'log_client_event', hospitalId, ...item });
        synced++;
      } catch {
        remaining.push(item);
      }
    }
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(remaining));
    return synced;
  } catch {
    return 0;
  }
}
