export type ApprovalStatus =
  | 'draft'
  | 'submitted'
  | 'in_review'
  | 'pending'
  | 'pending_approval'
  | 'returned'
  | 'approved'
  | 'applied'
  | 'rejected'
  | 'cancelled'
  | 'failed_to_apply'
  | 'completed';

export type ApprovalRequestType =
  | 'discount'
  | 'refund'
  | 'fee_waiver'
  | 'purchase'
  | 'stock_adjustment'
  | 'staff_leave'
  | 'official_detail_change';

export type ApprovalPriority = 'low' | 'normal' | 'high' | 'urgent';

export interface WorkflowRow {
  id: string;
  hospital_id: string;
  request_type: ApprovalRequestType;
  name: string;
  description: string;
  source_module: string;
  is_coming_soon: boolean;
  is_enabled: boolean;
  requester_roles: string[];
  attachment_required: boolean;
  reminder_hours: number;
  escalation_hours: number;
  version: number;
  updated_by_name: string | null;
  updated_at: string;
}

export interface WorkflowStepRow {
  id?: string;
  workflow_id?: string;
  workflow_version?: number;
  step_order: number;
  step_kind: 'review' | 'approve';
  label: string;
  min_amount_etb: number;
  max_amount_etb: number | null;
  assignee_type: 'role' | 'person' | 'department_head' | 'none';
  assignee_role_slug: string | null;
  assignee_staff_id: string | null;
  backup_role_slug: string | null;
  backup_staff_id: string | null;
  resolved_name?: string;
}

export interface ApprovalRequestRow {
  id: string;
  hospital_id: string;
  request_number: string | null;
  workflow_id: string | null;
  workflow_version: number;
  flow_snapshot: WorkflowStepRow[];
  request_type: string;
  title: string;
  subject: string;
  reason: string;
  amount_etb: number | null;
  priority: ApprovalPriority;
  department_id: string | null;
  department_name: string;
  branch_code: string;
  requester_staff_id: string | null;
  requester_user_id: string | null;
  requested_by_name: string;
  status: ApprovalStatus;
  current_step_order: number;
  current_step_label: string;
  current_assignee_staff_id: string | null;
  current_assignee_user_id: string | null;
  current_assignee_name: string;
  current_assignee_role: string | null;
  backup_staff_id: string | null;
  backup_name: string | null;
  linked_entity_type: string | null;
  linked_entity_id: string | null;
  linked_invoice_snapshot: Record<string, unknown> | null;
  payload: Record<string, unknown>;
  reminder_at: string | null;
  due_at: string | null;
  escalated_at: string | null;
  cancel_reason: string | null;
  apply_error: string | null;
  applied_at: string | null;
  decided_by_name: string | null;
  decided_at: string | null;
  version: number;
  created_at: string;
  updated_at: string;
}

export interface ApprovalActionRow {
  id: string;
  request_id: string;
  actor_name: string;
  actor_role: string;
  action: string;
  old_status: string | null;
  new_status: string | null;
  comment: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface DelegationRow {
  id: string;
  delegator_staff_id: string;
  delegator_name: string;
  delegate_staff_id: string;
  delegate_name: string;
  start_at: string;
  end_at: string;
  reason: string;
  is_active: boolean;
}

export interface ApprovalAttachmentRow {
  id: string;
  request_id: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  file_url: string;
  uploaded_by_name: string;
  created_at: string;
}

export interface ApprovalCommentRow {
  id: string;
  request_id: string;
  author_name: string;
  body: string;
  created_at: string;
}

export interface CashierRefundTaskRow {
  id: string;
  approval_request_id: string;
  invoice_id: string | null;
  invoice_number: string;
  patient_name: string;
  amount_etb: number;
  refund_method: string;
  reason: string;
  status: 'awaiting_handover' | 'paid_out' | 'cancelled';
  handed_over_name: string | null;
  handed_over_at: string | null;
  created_at: string;
}

/** Exact Section 5 status colours (NEVER overridden by custom hospital brand colour!) */
export const STATUS_STYLE: Record<
  ApprovalStatus,
  { label: string; color: string; bg: string; border: string; strike?: boolean }
> = {
  draft: { label: 'Draft', color: '#64748B', bg: '#F1F5F9', border: '#CBD5E1' },
  submitted: { label: 'Submitted', color: '#1D4ED8', bg: '#EFF6FF', border: '#BFDBFE' },
  in_review: { label: 'In review', color: '#1D4ED8', bg: '#EFF6FF', border: '#BFDBFE' },
  pending: { label: 'Pending approval', color: '#C2410C', bg: '#FFF7ED', border: '#FED7AA' },
  pending_approval: { label: 'Pending approval', color: '#C2410C', bg: '#FFF7ED', border: '#FED7AA' },
  returned: { label: 'Returned', color: '#C2410C', bg: '#FFF7ED', border: '#FDBA74' },
  approved: { label: 'Approved', color: '#15803D', bg: '#F0FDF4', border: '#BBF7D0' },
  applied: { label: 'Applied', color: '#15803D', bg: '#DCFCE7', border: '#86EFAC' },
  completed: { label: 'Applied', color: '#15803D', bg: '#DCFCE7', border: '#86EFAC' },
  rejected: { label: 'Rejected', color: '#DC2626', bg: '#FEF2F2', border: '#FECACA' },
  cancelled: { label: 'Cancelled', color: '#64748B', bg: '#F1F5F9', border: '#CBD5E1', strike: true },
  failed_to_apply: { label: 'Failed to apply', color: '#DC2626', bg: '#FEF2F2', border: '#FCA5A5' },
};

export const REQUEST_TYPE_LABELS: Record<string, string> = {
  discount: 'Discount',
  refund: 'Refund',
  fee_waiver: 'Fee waiver',
  purchase: 'Purchase',
  stock_adjustment: 'Stock adjustment',
  staff_leave: 'Staff leave',
  official_detail_change: 'Official detail change',
  general: 'General',
};

export const APPROVAL_ACTION_BUTTONS = {
  approveBg: '#582BE8',
  returnBorder: '#C2410C',
  returnText: '#C2410C',
  rejectBg: '#DC2626',
} as const;

/** Human waiting duration, e.g. "2h 15m" or "1d 4h". */
export function formatWaitingTime(createdAtIso: string, nowMs = Date.now()): string {
  const start = new Date(createdAtIso).getTime();
  if (Number.isNaN(start)) return '—';
  const mins = Math.max(0, Math.floor((nowMs - start) / 60000));
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ${mins % 60}m`;
  const days = Math.floor(hrs / 24);
  return `${days}d ${hrs % 24}h`;
}

/** Check if an open request has passed its escalation deadline. */
export function isRequestOverdue(req: Pick<ApprovalRequestRow, 'status' | 'due_at'>, nowMs = Date.now()): boolean {
  if (!['in_review', 'pending', 'pending_approval'].includes(req.status)) return false;
  if (!req.due_at) return false;
  const due = new Date(req.due_at).getTime();
  return !Number.isNaN(due) && nowMs > due;
}

/** Pure self-approval guard (used on client, Edge Function, and tests). */
export function canUserDecideRequest(params: {
  requesterUserId: string | null;
  requesterStaffId: string | null;
  actorUserId: string;
  actorStaffId: string | null;
  assigneeUserId: string | null;
  assigneeStaffId: string | null;
  backupStaffId: string | null;
  activeDelegateForAssignee: boolean;
  isAdmin: boolean;
}): { allowed: boolean; reason?: string } {
  const isSelf =
    (params.requesterUserId && params.requesterUserId === params.actorUserId) ||
    (params.requesterStaffId && params.actorStaffId && params.requesterStaffId === params.actorStaffId);
  if (isSelf) {
    return { allowed: false, reason: 'Self-approval is blocked: you cannot decide your own request.' };
  }
  const isAssignee =
    (params.assigneeUserId && params.assigneeUserId === params.actorUserId) ||
    (params.assigneeStaffId && params.actorStaffId && params.assigneeStaffId === params.actorStaffId);
  const isBackup = Boolean(params.backupStaffId && params.actorStaffId && params.backupStaffId === params.actorStaffId);
  if (isAssignee || params.activeDelegateForAssignee || isBackup || params.isAdmin) {
    return { allowed: true };
  }
  return { allowed: false, reason: 'You are not assigned to decide this request.' };
}

/** Pure delegation activity check (end > start, active flag, inside range). */
export function isDelegationActive(d: Pick<DelegationRow, 'is_active' | 'start_at' | 'end_at'>, nowMs = Date.now()): boolean {
  if (!d.is_active) return false;
  const s = new Date(d.start_at).getTime();
  const e = new Date(d.end_at).getTime();
  return !Number.isNaN(s) && !Number.isNaN(e) && nowMs >= s && nowMs < e;
}

/** Pure routing rule: if requester IS approver, move to backup; if no eligible second person, block! */
export function resolveApprovalStepRouting(params: {
  requesterId: string;
  primaryId: string | null;
  backupId: string | null;
  assigneeType: 'role' | 'person' | 'department_head' | 'none';
}): { skipped?: boolean; recipientId: string | null; blocked?: boolean; reason?: string } {
  if (params.assigneeType === 'none') {
    return { skipped: true, recipientId: null };
  }
  if (!params.primaryId || params.primaryId === params.requesterId) {
    if (params.backupId && params.backupId !== params.requesterId) {
      return { recipientId: params.backupId };
    }
    return {
      recipientId: null,
      blocked: true,
      reason: 'No eligible second person available — Admin must assign a backup.',
    };
  }
  return { recipientId: params.primaryId };
}

/** Pure concurrent decision test: only the FIRST decision matching expected version wins. */
export function applyConcurrentDecision(
  current: { status: ApprovalStatus; version: number },
  attempt: { expectedVersion: number; nextStatus: ApprovalStatus },
): { accepted: boolean; state: { status: ApprovalStatus; version: number } } {
  if (current.version !== attempt.expectedVersion || ['approved', 'applied', 'rejected', 'cancelled'].includes(current.status)) {
    return { accepted: false, state: current };
  }
  return { accepted: true, state: { status: attempt.nextStatus, version: current.version + 1 } };
}

/** Pure check: did linked invoice change while request was waiting? */
export function didInvoiceChangeWhileWaiting(
  snapshot: { amount_etb?: number; status?: string } | null,
  liveInvoice: { amount_etb?: number; status?: string } | null,
): boolean {
  if (!snapshot || !liveInvoice) return false;
  return Number(snapshot.amount_etb) !== Number(liveInvoice.amount_etb) || snapshot.status !== liveInvoice.status;
}

/** Pure escalation rule: overdue & not yet escalated -> notify backup! */
export function shouldEscalateRequest(
  req: Pick<ApprovalRequestRow, 'status' | 'due_at' | 'escalated_at'>,
  nowMs = Date.now(),
): boolean {
  return !req.escalated_at && isRequestOverdue(req, nowMs);
}
