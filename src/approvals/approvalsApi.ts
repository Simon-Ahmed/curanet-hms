import { supabase } from '../lib/supabase';
import type {
  ApprovalActionRow,
  ApprovalCommentRow,
  ApprovalAttachmentRow,
  ApprovalRequestRow,
  CashierRefundTaskRow,
  DelegationRow,
  WorkflowRow,
  WorkflowStepRow,
} from './types';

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
  return 'Approval action failed.';
}

export async function callApprovalsAdmin<T = { request: ApprovalRequestRow }>(
  body: Record<string, unknown>,
  timeoutMs = 15000,
): Promise<T> {
  const timer = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error('Request timed out. Please try again.')), timeoutMs),
  );
  const req = supabase.functions.invoke('approvals-admin', { body }).then(async ({ data, error }) => {
    if (error) {
      const msg = await extractError(error);
      const e = new Error(msg) as Error & { status?: number };
      const ctx = (error as { context?: Response }).context;
      if (ctx?.status) e.status = ctx.status;
      throw e;
    }
    return data as T;
  });
  return Promise.race([req, timer]);
}

export interface ApprovalsWorkspaceData {
  workflows: WorkflowRow[];
  workflowSteps: WorkflowStepRow[];
  requests: ApprovalRequestRow[];
  delegations: DelegationRow[];
  refundTasks: CashierRefundTaskRow[];
  staff: Array<{ id: string; user_id: string | null; full_name: string; hospital_role_id: string; department_id: string | null; status: string }>;
  departments: Array<{ id: string; name: string; head_name: string | null }>;
  invoices: Array<{ id: string; invoice_number: string; patient_name: string; amount_etb: number; balance_etb: number | null; status: string }>;
}

/** Fast direct-RLS read (~200ms). Auto-seeds 7 default workflows if hospital has 0 yet. */
export async function loadApprovalsWorkspace(hospitalId: string): Promise<ApprovalsWorkspaceData> {
  let wfRes = await supabase
    .from('workflows')
    .select('*')
    .eq('hospital_id', hospitalId)
    .order('is_coming_soon', { ascending: true })
    .order('name', { ascending: true });

  if (wfRes.error) {
    throw new Error(wfRes.error.message);
  }

  if (!wfRes.data || wfRes.data.length === 0) {
    const seed = await supabase.rpc('seed_hospital_workflows', { p_hospital_id: hospitalId });
    if (seed.error) throw new Error(seed.error.message);
    wfRes = await supabase
      .from('workflows')
      .select('*')
      .eq('hospital_id', hospitalId)
      .order('is_coming_soon', { ascending: true })
      .order('name', { ascending: true });
    if (wfRes.error) throw new Error(wfRes.error.message);
  }

  const [stepsRes, reqRes, delRes, refRes, staffRes, deptRes, invRes] = await Promise.all([
    supabase.from('workflow_steps').select('*').eq('hospital_id', hospitalId).order('step_order', { ascending: true }),
    supabase.from('approval_requests').select('*').eq('hospital_id', hospitalId).order('created_at', { ascending: false }).limit(200),
    supabase.from('delegations').select('*').eq('hospital_id', hospitalId).order('created_at', { ascending: false }).limit(50),
    supabase.from('cashier_refund_tasks').select('*').eq('hospital_id', hospitalId).order('created_at', { ascending: false }).limit(50),
    supabase.from('hospital_staff_directory').select('id, user_id, full_name, hospital_role_id, department_id, status').eq('hospital_id', hospitalId).order('full_name'),
    supabase.from('hospital_departments').select('id, name, head_name').eq('hospital_id', hospitalId).order('name'),
    supabase.from('billing_invoices').select('id, invoice_number, patient_name, amount_etb, balance_etb, status').eq('hospital_id', hospitalId).order('created_at', { ascending: false }).limit(50),
  ]);

  if (reqRes.error) throw new Error(reqRes.error.message);

  return {
    workflows: (wfRes.data ?? []) as WorkflowRow[],
    workflowSteps: (stepsRes.data ?? []) as WorkflowStepRow[],
    requests: (reqRes.data ?? []) as ApprovalRequestRow[],
    delegations: (delRes.data ?? []) as DelegationRow[],
    refundTasks: (refRes.data ?? []) as CashierRefundTaskRow[],
    staff: (staffRes.data ?? []) as ApprovalsWorkspaceData['staff'],
    departments: (deptRes.data ?? []) as ApprovalsWorkspaceData['departments'],
    invoices: (invRes.data ?? []) as ApprovalsWorkspaceData['invoices'],
  };
}

export async function loadRequestDetails(requestId: string): Promise<{
  actions: ApprovalActionRow[];
  comments: ApprovalCommentRow[];
  attachments: ApprovalAttachmentRow[];
}> {
  const [aRes, cRes, attRes] = await Promise.all([
    supabase.from('approval_actions').select('*').eq('request_id', requestId).order('created_at', { ascending: true }),
    supabase.from('approval_comments').select('*').eq('request_id', requestId).order('created_at', { ascending: true }),
    supabase.from('approval_attachments').select('*').eq('request_id', requestId).order('created_at', { ascending: true }),
  ]);
  return {
    actions: (aRes.data ?? []) as ApprovalActionRow[],
    comments: (cRes.data ?? []) as ApprovalCommentRow[],
    attachments: (attRes.data ?? []) as ApprovalAttachmentRow[],
  };
}
