import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Ban,
  Check,
  CheckCircle2,
  CornerUpLeft,
  Loader2,
  Paperclip,
  Play,
  Plus,
  RotateCcw,
  Send,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import {
  REQUEST_TYPE_LABELS,
  STATUS_STYLE,
  canUserDecideRequest,
  formatWaitingTime,
  isDelegationActive,
  type ApprovalActionRow,
  type ApprovalAttachmentRow,
  type ApprovalCommentRow,
  type ApprovalPriority,
  type ApprovalRequestRow,
  type ApprovalStatus,
  type WorkflowStepRow,
} from './types';
import {
  callApprovalsAdmin,
  loadRequestDetails,
  type ApprovalsWorkspaceData,
} from './approvalsApi';

export function StatusBadge({ status }: { status: ApprovalStatus }) {
  const s = STATUS_STYLE[status] ?? STATUS_STYLE.pending;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${s.strike ? 'line-through' : ''}`}
      style={{ color: s.color, backgroundColor: s.bg, borderColor: s.border }}
    >
      {status === 'applied' || status === 'completed' ? <Check className="h-3 w-3" /> : null}
      {status === 'returned' ? <CornerUpLeft className="h-3 w-3" /> : null}
      {status === 'failed_to_apply' ? <AlertTriangle className="h-3 w-3" /> : null}
      {s.label}
    </span>
  );
}

/* ───────────────────── 1. NEW / EDIT REQUEST MODAL ───────────────────── */
export function NewRequestModal({
  hospitalId,
  branchCode,
  workspace,
  editingRequest,
  onClose,
  onDone,
}: {
  hospitalId: string;
  branchCode: string;
  workspace: ApprovalsWorkspaceData;
  editingRequest?: ApprovalRequestRow | null;
  onClose: () => void;
  onDone: (msg: string) => void;
}) {
  const readyWorkflows = workspace.workflows.filter((w) => !w.is_coming_soon && w.is_enabled);
  const [reqType, setReqType] = useState<string>(editingRequest?.request_type ?? readyWorkflows[0]?.request_type ?? 'discount');
  const [subject, setSubject] = useState(editingRequest?.subject ?? '');
  const [reason, setReason] = useState(editingRequest?.reason ?? '');
  const [amountEtb, setAmountEtb] = useState(editingRequest?.amount_etb !== null && editingRequest?.amount_etb !== undefined ? String(editingRequest.amount_etb) : '');
  const [priority, setPriority] = useState<ApprovalPriority>(editingRequest?.priority ?? 'normal');
  const [departmentId, setDepartmentId] = useState(editingRequest?.department_id ?? workspace.departments[0]?.id ?? '');
  const [invoiceId, setInvoiceId] = useState(String(editingRequest?.payload?.invoiceId ?? workspace.invoices[0]?.id ?? ''));
  const [refundMethod, setRefundMethod] = useState(String(editingRequest?.payload?.refundMethod ?? 'cash'));
  const [targetScope, setTargetScope] = useState(String(editingRequest?.payload?.targetScope ?? 'staff'));
  const [fieldName, setFieldName] = useState(String(editingRequest?.payload?.fieldName ?? 'full_name'));
  const [newValue, setNewValue] = useState(String(editingRequest?.payload?.newValue ?? ''));
  const [attachmentName, setAttachmentName] = useState('');
  const [attachmentUrl, setAttachmentUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const inFlight = useRef(false);

  const selectedWf = workspace.workflows.find((w) => w.request_type === reqType);
  const needsInvoice = ['discount', 'refund', 'fee_waiver'].includes(reqType);

  const submit = async (submitNow: boolean) => {
    if (inFlight.current) return;
    setErr(null);
    if (!subject.trim()) { setErr('Enter a short subject.'); return; }
    if (needsInvoice && !amountEtb) { setErr('Enter the ETB amount.'); return; }
    inFlight.current = true;
    setBusy(true);
    try {
      const selectedInv = workspace.invoices.find((i) => i.id === invoiceId);
      const payload: Record<string, unknown> = needsInvoice
        ? { invoiceId, invoiceNumber: selectedInv?.invoice_number ?? '', patientName: selectedInv?.patient_name ?? '', refundMethod }
        : { targetScope, fieldName, newValue };
      const attachments = attachmentName && attachmentUrl
        ? [{ fileName: attachmentName, fileUrl: attachmentUrl, mimeType: 'application/octet-stream', sizeBytes: attachmentUrl.length }]
        : [];
      await callApprovalsAdmin({
        action: editingRequest ? 'update_draft' : 'create_request',
        hospitalId,
        requestId: editingRequest?.id,
        requestType: reqType,
        subject: subject.trim(),
        reason: reason.trim(),
        amountEtb: amountEtb === '' ? null : Number(amountEtb),
        priority,
        departmentId: departmentId || null,
        branchCode,
        payload,
        attachments,
        submitNow,
      });
      onDone(submitNow ? 'Request submitted and routed to the next person.' : 'Draft saved. Nobody was notified.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not save request.');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#16132b]/55 p-4 backdrop-blur-[2px]" onClick={onClose}>
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-[12px] border border-[#E2E8F0] bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-[#E2E8F0] px-6 py-4">
          <div>
            <h2 className="text-lg font-bold text-[#1E293B]">{editingRequest ? `Edit ${editingRequest.request_number}` : 'New approval request'}</h2>
            <p className="text-xs text-[#64748B]">Emergency care never waits for an approval. Lab result verification stays inside Laboratory.</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-[#64748B] hover:bg-[#F8F9FD]"><X className="h-5 w-5" /></button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-6 text-xs">
          {err && (
            <div className="flex items-start gap-2 rounded-[10px] border border-[#FECACA] bg-[#FEF2F2] p-3 text-[#DC2626]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="font-medium">{err}</span>
            </div>
          )}

          {/* Type chooser */}
          <div>
            <label className="mb-1.5 block font-bold text-[#1E293B]">Request type</label>
            <div className="grid gap-2 sm:grid-cols-2">
              {workspace.workflows.map((wf) => {
                const disabled = wf.is_coming_soon || !wf.is_enabled || Boolean(editingRequest);
                const active = reqType === wf.request_type;
                return (
                  <button
                    key={wf.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => setReqType(wf.request_type)}
                    className={`rounded-[10px] border p-3 text-left transition ${
                      wf.is_coming_soon
                        ? 'cursor-not-allowed border-[#E2E8F0] bg-[#F8FAFC] opacity-65'
                        : active
                          ? 'border-[#582BE8] bg-[#EEECFE] text-[#4419C6]'
                          : 'border-[#E2E8F0] bg-white hover:border-[#582BE8]/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#1E293B]">{wf.name}</span>
                      {wf.is_coming_soon ? (
                        <span className="rounded-full bg-[#F1F5F9] px-2 py-0.5 text-[10px] font-semibold text-[#64748B]">Coming soon</span>
                      ) : !wf.is_enabled ? (
                        <span className="rounded-full bg-[#FEF2F2] px-2 py-0.5 text-[10px] font-semibold text-[#DC2626]">Disabled</span>
                      ) : null}
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#64748B]">{wf.source_module}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-semibold text-[#1E293B]">Subject *</label>
              <input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="e.g. 15% discount on OPD invoice" className="w-full rounded-[10px] border border-[#E2E8F0] px-3 py-2 text-sm outline-none focus:border-[#582BE8]" />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-[#1E293B]">Priority</label>
              <select value={priority} onChange={(e) => setPriority(e.target.value as ApprovalPriority)} className="w-full rounded-[10px] border border-[#E2E8F0] px-3 py-2 text-sm outline-none focus:border-[#582BE8]">
                <option value="low">Low</option>
                <option value="normal">Normal</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-semibold text-[#1E293B]">Department</label>
              <select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} className="w-full rounded-[10px] border border-[#E2E8F0] px-3 py-2 text-sm outline-none focus:border-[#582BE8]">
                <option value="">Hospital-wide</option>
                {workspace.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </div>
            {needsInvoice && (
              <div>
                <label className="mb-1 block font-semibold text-[#1E293B]">Amount (ETB) *</label>
                <input type="number" min={1} value={amountEtb} onChange={(e) => setAmountEtb(e.target.value)} placeholder="e.g. 300" className="w-full rounded-[10px] border border-[#E2E8F0] px-3 py-2 text-sm outline-none focus:border-[#582BE8]" />
              </div>
            )}
          </div>

          {needsInvoice && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-semibold text-[#1E293B]">Linked invoice</label>
                <select value={invoiceId} onChange={(e) => setInvoiceId(e.target.value)} className="w-full rounded-[10px] border border-[#E2E8F0] px-3 py-2 text-sm outline-none focus:border-[#582BE8]">
                  <option value="">Select invoice…</option>
                  {workspace.invoices.map((i) => (
                    <option key={i.id} value={i.id}>{i.invoice_number} — {i.patient_name} ({i.balance_etb ?? i.amount_etb} ETB)</option>
                  ))}
                </select>
              </div>
              {reqType === 'refund' && (
                <div>
                  <label className="mb-1 block font-semibold text-[#1E293B]">Refund method</label>
                  <select value={refundMethod} onChange={(e) => setRefundMethod(e.target.value)} className="w-full rounded-[10px] border border-[#E2E8F0] px-3 py-2 text-sm outline-none focus:border-[#582BE8]">
                    <option value="cash">Cash handover</option>
                    <option value="telebirr">Telebirr</option>
                    <option value="cbe_birr">CBE Birr</option>
                    <option value="bank_transfer">Bank transfer</option>
                  </select>
                </div>
              )}
            </div>
          )}

          {reqType === 'official_detail_change' && (
            <div className="grid gap-3 sm:grid-cols-3">
              <select value={targetScope} onChange={(e) => setTargetScope(e.target.value)} className="rounded-[10px] border border-[#E2E8F0] px-3 py-2 text-sm">
                <option value="staff">Staff profile</option>
                <option value="hospital">Hospital setting</option>
              </select>
              <select value={fieldName} onChange={(e) => setFieldName(e.target.value)} className="rounded-[10px] border border-[#E2E8F0] px-3 py-2 text-sm">
                {targetScope === 'hospital' ? (
                  <option value="hospital_name">Hospital name</option>
                ) : (
                  <>
                    <option value="full_name">Full name</option>
                    <option value="job_title">Job title</option>
                    <option value="licence_number">Licence number</option>
                  </>
                )}
              </select>
              <input value={newValue} onChange={(e) => setNewValue(e.target.value)} placeholder="New official value *" className="rounded-[10px] border border-[#E2E8F0] px-3 py-2 text-sm" />
            </div>
          )}

          <div>
            <label className="mb-1 block font-semibold text-[#1E293B]">Reason</label>
            <textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Explain why this request is needed…" className="w-full rounded-[10px] border border-[#E2E8F0] px-3 py-2 text-sm outline-none focus:border-[#582BE8]" />
          </div>

          <div className="rounded-[10px] border border-dashed border-[#CBD5E1] bg-[#F8F9FD] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#1E293B]">
                <Paperclip className="h-3.5 w-3.5" /> Supporting document {selectedWf?.attachment_required ? <span className="text-[#DC2626]">(required)</span> : '(optional)'}
              </span>
              <label className="cursor-pointer font-semibold text-[#582BE8] hover:underline">
                Choose file
                <input
                  type="file"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    setAttachmentName(f.name);
                    const reader = new FileReader();
                    reader.onload = () => setAttachmentUrl(String(reader.result ?? ''));
                    reader.readAsDataURL(f);
                  }}
                />
              </label>
            </div>
            {attachmentName && <p className="mt-1 text-[11px] text-[#15803D]">Attached: {attachmentName}</p>}
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-[#E2E8F0] bg-white px-6 py-4">
          <button type="button" onClick={onClose} className="rounded-[10px] border border-[#E2E8F0] px-4 py-2 text-sm font-semibold text-[#1E293B]">Cancel</button>
          <button type="button" disabled={busy} onClick={() => void submit(false)} className="rounded-[10px] border border-[#E2E8F0] bg-[#F8F9FD] px-4 py-2 text-sm font-semibold text-[#1E293B] disabled:opacity-50">Save draft</button>
          <button type="button" disabled={busy} onClick={() => void submit(true)} className="inline-flex items-center gap-1.5 rounded-[10px] bg-[#582BE8] px-5 py-2 text-sm font-semibold text-white hover:bg-[#4419C6] disabled:opacity-60">
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            Submit
          </button>
        </div>
      </div>
    </div>
  );
}

/* ───────────────────── 2. REQUEST DETAIL MODAL (Left Summary, Right Timeline) ───────────────────── */
export function RequestDetailModal({
  hospitalId,
  request,
  workspace,
  currentUserId,
  isAdmin,
  onClose,
  onEditDraft,
  onChanged,
}: {
  hospitalId: string;
  request: ApprovalRequestRow;
  workspace: ApprovalsWorkspaceData;
  currentUserId: string;
  isAdmin: boolean;
  onClose: () => void;
  onEditDraft: () => void;
  onChanged: (msg: string) => void;
}) {
  const [actions, setActions] = useState<ApprovalActionRow[]>([]);
  const [comments, setComments] = useState<ApprovalCommentRow[]>([]);
  const [attachments, setAttachments] = useState<ApprovalAttachmentRow[]>([]);
  const [commentText, setCommentText] = useState('');
  const [dialog, setDialog] = useState<'approve' | 'return' | 'reject' | 'cancel' | 'reassign' | null>(null);
  const [dialogNote, setDialogNote] = useState('');
  const [reassignStaffId, setReassignStaffId] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const inFlight = useRef(false);

  const loadExtras = async () => {
    const res = await loadRequestDetails(request.id);
    setActions(res.actions);
    setComments(res.comments);
    setAttachments(res.attachments);
  };

  useEffect(() => { void loadExtras(); }, [request.id]);

  const myStaff = workspace.staff.find((s) => s.user_id === currentUserId) ?? null;
  const activeDelegate = Boolean(
    myStaff &&
      request.current_assignee_staff_id &&
      workspace.delegations.some(
        (d) =>
          isDelegationActive(d) &&
          d.delegator_staff_id === request.current_assignee_staff_id &&
          d.delegate_staff_id === myStaff.id,
      ),
  );
  const decideCheck = canUserDecideRequest({
    requesterUserId: request.requester_user_id,
    requesterStaffId: request.requester_staff_id,
    actorUserId: currentUserId,
    actorStaffId: myStaff?.id ?? null,
    assigneeUserId: request.current_assignee_user_id,
    assigneeStaffId: request.current_assignee_staff_id,
    backupStaffId: request.backup_staff_id,
    activeDelegateForAssignee: activeDelegate,
    isAdmin,
  });

  const isRequester = request.requester_user_id === currentUserId;
  const isOpen = ['in_review', 'pending', 'pending_approval'].includes(request.status);
  const isDraftOrReturned = ['draft', 'returned'].includes(request.status);

  const runAction = async (payload: Record<string, unknown>, okMsg: string) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setErr(null);
    try {
      await callApprovalsAdmin({ hospitalId, requestId: request.id, expectedVersion: request.version, ...payload });
      setDialog(null);
      setDialogNote('');
      onChanged(okMsg);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Action failed.');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const addComment = async () => {
    if (!commentText.trim()) return;
    setBusy(true);
    try {
      await callApprovalsAdmin({ action: 'add_comment', hospitalId, requestId: request.id, body: commentText.trim() });
      setCommentText('');
      await loadExtras();
    } finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#16132b]/55 p-3 backdrop-blur-[2px] sm:p-5" onClick={onClose}>
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-[12px] border border-[#E2E8F0] bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] px-6 py-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="font-mono text-sm font-bold text-[#582BE8]">{request.request_number || 'APR'}</span>
            <StatusBadge status={request.status} />
            <span className="text-xs text-[#64748B]">{REQUEST_TYPE_LABELS[request.request_type] ?? request.request_type} · Waiting {formatWaitingTime(request.created_at)}</span>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-[#64748B] hover:bg-[#F8F9FD]"><X className="h-5 w-5" /></button>
        </div>

        <div className="flex-1 overflow-y-auto bg-[#F8F9FD] p-5 sm:p-6">
          {err && (
            <div className="mb-4 flex items-center gap-2 rounded-[10px] border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-xs font-medium text-[#DC2626]">
              <AlertTriangle className="h-4 w-4 shrink-0" /> {err}
            </div>
          )}

          {/* Main 2-column layout: Summary LEFT, Timeline RIGHT */}
          <div className="grid gap-5 lg:grid-cols-[1.25fr_1fr]">
            <div className="space-y-4">
              <div className="rounded-[12px] border border-[#E2E8F0] bg-white p-5">
                <h2 className="text-lg font-bold text-[#1E293B]">{request.subject || request.title}</h2>
                <p className="mt-1 text-xs text-[#64748B]">{request.reason || 'No reason provided.'}</p>
                <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-[#F1F5F9] pt-4 text-xs">
                  <div><dt className="text-[#64748B]">Requester</dt><dd className="font-semibold text-[#1E293B]">{request.requested_by_name}</dd></div>
                  <div><dt className="text-[#64748B]">Amount</dt><dd className="font-bold text-[#1E293B]">{request.amount_etb !== null ? `${Number(request.amount_etb).toLocaleString()} ETB` : '—'}</dd></div>
                  <div><dt className="text-[#64748B]">Current step</dt><dd className="font-semibold text-[#1E293B]">{request.current_step_label}</dd></div>
                  <div><dt className="text-[#64748B]">Assigned to</dt><dd className="font-semibold text-[#1E293B]">{request.current_assignee_name}{request.backup_name ? ` (backup: ${request.backup_name})` : ''}</dd></div>
                  <div><dt className="text-[#64748B]">Department / Branch</dt><dd className="font-semibold text-[#1E293B]">{request.department_name || 'All'} · {request.branch_code}</dd></div>
                  <div><dt className="text-[#64748B]">Workflow version</dt><dd className="font-mono text-[#64748B]">v{request.workflow_version} (frozen)</dd></div>
                </dl>

                {request.status === 'failed_to_apply' && (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[#FCA5A5] bg-[#FEF2F2] p-3 text-xs text-[#DC2626]">
                    <span><strong>Apply failed:</strong> {request.apply_error}</span>
                    <button type="button" disabled={busy} onClick={() => void runAction({ action: 'retry_apply' }, 'Retried applying approved action.')} className="inline-flex items-center gap-1 rounded-lg bg-[#DC2626] px-3 py-1 font-semibold text-white">
                      <RotateCcw className="h-3.5 w-3.5" /> Retry
                    </button>
                  </div>
                )}

                {request.linked_entity_id && (
                  <div className="mt-4 rounded-[10px] bg-[#EFF6FF] p-3 text-xs text-[#1D4ED8]">
                    <strong>Linked record:</strong> {request.linked_entity_type} · {String(request.payload?.invoiceNumber || request.linked_entity_id)}
                  </div>
                )}
              </div>

              {/* Attachments */}
              <div className="rounded-[12px] border border-[#E2E8F0] bg-white p-4 text-xs">
                <h3 className="mb-2 font-bold text-[#1E293B]">Attachments ({attachments.length})</h3>
                {attachments.length === 0 ? <p className="text-[#64748B]">No files attached.</p> : (
                  <div className="space-y-1.5">
                    {attachments.map((att) => (
                      <a key={att.id} href={att.file_url} target="_blank" rel="noreferrer" className="flex items-center gap-2 rounded-lg bg-[#F8F9FD] px-3 py-2 font-medium text-[#582BE8] hover:underline">
                        <Paperclip className="h-3.5 w-3.5" /> {att.file_name}
                      </a>
                    ))}
                  </div>
                )}
              </div>

              {/* Comments */}
              <div className="rounded-[12px] border border-[#E2E8F0] bg-white p-4 text-xs">
                <h3 className="mb-2 font-bold text-[#1E293B]">Comments ({comments.length})</h3>
                <div className="mb-3 max-h-40 space-y-2 overflow-y-auto">
                  {comments.map((c) => (
                    <div key={c.id} className="rounded-lg bg-[#F8F9FD] p-2.5">
                      <p className="font-semibold text-[#1E293B]">{c.author_name} <span className="font-normal text-[#64748B]">· {new Date(c.created_at).toLocaleString()}</span></p>
                      <p className="mt-0.5 text-[#334155]">{c.body}</p>
                    </div>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input value={commentText} onChange={(e) => setCommentText(e.target.value)} placeholder="Add a comment…" className="flex-1 rounded-lg border border-[#E2E8F0] px-3 py-2 text-xs outline-none focus:border-[#582BE8]" />
                  <button type="button" disabled={busy || !commentText.trim()} onClick={() => void addComment()} className="rounded-lg bg-[#582BE8] px-3 py-2 text-white disabled:opacity-50"><Send className="h-3.5 w-3.5" /></button>
                </div>
              </div>
            </div>

            {/* Right: Progress Timeline */}
            <div className="rounded-[12px] border border-[#E2E8F0] bg-white p-5">
              <h3 className="mb-4 text-sm font-bold text-[#1E293B]">Progress timeline (immutable)</h3>
              <div className="space-y-4">
                {actions.map((a) => (
                  <div key={a.id} className="relative border-l-2 border-[#EEECFE] pl-4 text-xs">
                    <span className="absolute top-1 -left-[5px] h-2 w-2 rounded-full bg-[#582BE8]" />
                    <p className="font-bold capitalize text-[#1E293B]">{a.action.replace(/_/g, ' ')}</p>
                    <p className="text-[#64748B]">
                      {a.actor_name} · {new Date(a.created_at).toLocaleString()}
                      {a.old_status && a.new_status && a.old_status !== a.new_status ? ` · ${a.old_status} → ${a.new_status}` : ''}
                    </p>
                    {a.comment && <p className="mt-1 rounded bg-[#F8F9FD] px-2 py-1 text-[#334155]">{a.comment}</p>}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Action Buttons Footer — exact Section 5 colours! */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] bg-white px-6 py-4">
          <div className="flex flex-wrap gap-2">
            {isRequester && isDraftOrReturned && (
              <>
                <button type="button" onClick={onEditDraft} className="rounded-[10px] border border-[#E2E8F0] px-4 py-2 text-xs font-semibold text-[#1E293B]">Edit</button>
                <button type="button" disabled={busy} onClick={() => void runAction({ action: 'submit_request' }, 'Request submitted.')} className="rounded-[10px] bg-[#582BE8] px-4 py-2 text-xs font-semibold text-white">Submit</button>
              </>
            )}
            {(isRequester || isAdmin) && !['approved', 'applied', 'rejected', 'cancelled'].includes(request.status) && (
              <button type="button" onClick={() => setDialog('cancel')} className="rounded-[10px] border border-[#E2E8F0] px-3 py-2 text-xs font-semibold text-[#64748B]">Cancel request</button>
            )}
            {isAdmin && isOpen && (
              <button type="button" onClick={() => setDialog('reassign')} className="rounded-[10px] border border-[#E2E8F0] px-3 py-2 text-xs font-semibold text-[#1E293B]">Reassign</button>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            {isOpen && decideCheck.allowed && request.status === 'in_review' && (
              <button type="button" disabled={busy} onClick={() => void runAction({ action: 'pass_to_approver' }, 'Passed to approver.')} className="inline-flex items-center gap-1 rounded-[10px] bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white">
                Pass to approver <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
            {isOpen && decideCheck.allowed && (
              <>
                <button type="button" onClick={() => setDialog('return')} className="rounded-[10px] border border-[#C2410C] bg-white px-4 py-2 text-xs font-semibold text-[#C2410C] hover:bg-[#FFF7ED]">Return</button>
                <button type="button" onClick={() => setDialog('reject')} className="rounded-[10px] bg-[#DC2626] px-4 py-2 text-xs font-semibold text-white hover:bg-[#b91c1c]">Reject</button>
                {request.status !== 'in_review' && (
                  <button type="button" onClick={() => setDialog('approve')} className="rounded-[10px] bg-[#582BE8] px-5 py-2 text-xs font-semibold text-white hover:bg-[#4419C6]">Approve</button>
                )}
              </>
            )}
            {isOpen && !decideCheck.allowed && (
              <span className="text-xs font-medium text-[#64748B]">{decideCheck.reason}</span>
            )}
          </div>
        </div>
      </div>

      {/* Confirmation sub-dialog (never window.confirm!) */}
      {dialog && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#16132b]/60 p-4" onClick={() => setDialog(null)}>
          <div className="w-full max-w-md space-y-3 rounded-[12px] border border-[#E2E8F0] bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-base font-bold capitalize text-[#1E293B]">{dialog} {request.request_number}</h3>
            {dialog === 'reassign' && (
              <select value={reassignStaffId} onChange={(e) => setReassignStaffId(e.target.value)} className="w-full rounded-[10px] border border-[#E2E8F0] px-3 py-2 text-sm">
                <option value="">Choose new reviewer/approver…</option>
                {workspace.staff.filter((s) => s.id !== request.requester_staff_id && s.status === 'active').map((s) => (
                  <option key={s.id} value={s.id}>{s.full_name} ({s.hospital_role_id})</option>
                ))}
              </select>
            )}
            <textarea
              rows={3}
              value={dialogNote}
              onChange={(e) => setDialogNote(e.target.value)}
              placeholder={dialog === 'approve' ? 'Optional approval note…' : 'Required reason / comment…'}
              className="w-full rounded-[10px] border border-[#E2E8F0] px-3 py-2 text-sm outline-none focus:border-[#582BE8]"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDialog(null)} className="rounded-[10px] border border-[#E2E8F0] px-4 py-2 text-xs font-semibold">Cancel</button>
              <button
                type="button"
                disabled={busy || (dialog !== 'approve' && !dialogNote.trim()) || (dialog === 'reassign' && !reassignStaffId)}
                onClick={() => {
                  if (dialog === 'approve') void runAction({ action: 'approve_request', comment: dialogNote }, 'Approved and applied.');
                  if (dialog === 'return') void runAction({ action: 'return_request', comment: dialogNote }, 'Returned to requester.');
                  if (dialog === 'reject') void runAction({ action: 'reject_request', reason: dialogNote }, 'Request rejected.');
                  if (dialog === 'cancel') void runAction({ action: 'cancel_request', reason: dialogNote }, 'Request cancelled.');
                  if (dialog === 'reassign') void runAction({ action: 'reassign_request', newStaffId: reassignStaffId, reason: dialogNote }, 'Request reassigned.');
                }}
                className={`rounded-[10px] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 ${dialog === 'reject' ? 'bg-[#DC2626]' : dialog === 'return' ? 'bg-[#C2410C]' : 'bg-[#582BE8]'}`}
              >
                {busy ? 'Working…' : 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ───────────────────── 3. DELEGATE MODAL ───────────────────── */
export function DelegateModal({
  hospitalId,
  workspace,
  onClose,
  onDone,
}: {
  hospitalId: string;
  workspace: ApprovalsWorkspaceData;
  onClose: () => void;
  onDone: (msg: string) => void;
}) {
  const [delegateStaffId, setDelegateStaffId] = useState('');
  const [startAt, setStartAt] = useState(new Date().toISOString().slice(0, 16));
  const [endAt, setEndAt] = useState(new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 16));
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const save = async () => {
    setBusy(true); setErr(null);
    try {
      await callApprovalsAdmin({ action: 'create_delegation', hospitalId, delegateStaffId, startAt, endAt, reason });
      onDone('Delegation created. Delegate still cannot decide their own requests.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to create delegation.');
    } finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#16132b]/55 p-4" onClick={onClose}>
      <div className="w-full max-w-md space-y-4 rounded-[12px] border border-[#E2E8F0] bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-base font-bold text-[#1E293B]"><UserCheck className="h-5 w-5 text-[#582BE8]" /> Delegate approvals</h3>
          <button type="button" onClick={onClose}><X className="h-4 w-4 text-[#64748B]" /></button>
        </div>
        {err && <p className="rounded-lg bg-[#FEF2F2] p-2 text-xs text-[#DC2626]">{err}</p>}
        <select value={delegateStaffId} onChange={(e) => setDelegateStaffId(e.target.value)} className="w-full rounded-[10px] border border-[#E2E8F0] px-3 py-2 text-sm">
          <option value="">Choose staff member…</option>
          {workspace.staff.filter((s) => ['active', 'invited'].includes(s.status)).map((s) => <option key={s.id} value={s.id}>{s.full_name} ({s.hospital_role_id})</option>)}
        </select>
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div><label className="mb-1 block font-semibold">From</label><input type="datetime-local" value={startAt} onChange={(e) => setStartAt(e.target.value)} className="w-full rounded-lg border border-[#E2E8F0] px-2 py-1.5" /></div>
          <div><label className="mb-1 block font-semibold">Until</label><input type="datetime-local" value={endAt} onChange={(e) => setEndAt(e.target.value)} className="w-full rounded-lg border border-[#E2E8F0] px-2 py-1.5" /></div>
        </div>
        <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (e.g. Annual leave)" className="w-full rounded-[10px] border border-[#E2E8F0] px-3 py-2 text-sm" />
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-[10px] border border-[#E2E8F0] px-4 py-2 text-xs font-semibold">Cancel</button>
          <button type="button" disabled={busy || !delegateStaffId} onClick={() => void save()} className="rounded-[10px] bg-[#582BE8] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">{busy ? 'Saving…' : 'Save delegation'}</button>
        </div>
      </div>
    </div>
  );
}

/* ───────────────────── 4. WORKFLOW BUILDER PANEL (Admin) ───────────────────── */
export function WorkflowBuilderPanel({
  hospitalId,
  workspace,
  onSaved,
}: {
  hospitalId: string;
  workspace: ApprovalsWorkspaceData;
  onSaved: (msg: string) => void;
}) {
  const [selectedWfId, setSelectedWfId] = useState(workspace.workflows[0]?.id ?? '');
  const wf = workspace.workflows.find((w) => w.id === selectedWfId) ?? workspace.workflows[0];
  const currentSteps = useMemo(
    () => workspace.workflowSteps.filter((s) => wf && s.workflow_id === wf.id && s.workflow_version === wf.version),
    [workspace.workflowSteps, wf],
  );
  const [steps, setSteps] = useState<WorkflowStepRow[]>(currentSteps);
  const [attachmentRequired, setAttachmentRequired] = useState(Boolean(wf?.attachment_required));
  const [reminderHours, setReminderHours] = useState(wf?.reminder_hours ?? 4);
  const [escalationHours, setEscalationHours] = useState(wf?.escalation_hours ?? 24);
  const [sampleAmount, setSampleAmount] = useState('1000');
  const [testResult, setTestResult] = useState<Array<{ stepOrder: number; label: string; recipient: string; backup: string | null; blocked: boolean }> | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!wf) return;
    setSteps(workspace.workflowSteps.filter((s) => s.workflow_id === wf.id && s.workflow_version === wf.version));
    setAttachmentRequired(wf.attachment_required);
    setReminderHours(wf.reminder_hours);
    setEscalationHours(wf.escalation_hours);
    setTestResult(null);
  }, [wf?.id, wf?.version, workspace.workflowSteps]);

  if (!wf) return null;

  return (
    <div className="grid gap-5 lg:grid-cols-[260px_1fr]">
      <div className="space-y-1.5 rounded-[12px] border border-[#E2E8F0] bg-white p-3">
        {workspace.workflows.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setSelectedWfId(item.id)}
            className={`flex w-full items-center justify-between rounded-[10px] px-3 py-2.5 text-left text-xs font-semibold ${
              wf.id === item.id ? 'bg-[#EEECFE] text-[#4419C6]' : 'text-[#1E293B] hover:bg-[#F8F9FD]'
            }`}
          >
            <span>{item.name}</span>
            {item.is_coming_soon ? (
              <span className="text-[10px] text-[#64748B]">Soon</span>
            ) : !item.is_enabled ? (
              <span className="text-[10px] text-[#DC2626]">Off</span>
            ) : (
              <span className="text-[10px] text-[#15803D]">v{item.version}</span>
            )}
          </button>
        ))}
      </div>

      <div className="space-y-4 rounded-[12px] border border-[#E2E8F0] bg-white p-6 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-[#1E293B]">{wf.name} Workflow (v{wf.version})</h3>
            <p className="text-[#64748B]">Editing creates a new version. Open requests keep their old flow.</p>
          </div>
          {!wf.is_coming_soon && (
            <button
              type="button"
              onClick={async () => {
                setBusy(true);
                try {
                  await callApprovalsAdmin({ action: 'toggle_workflow', hospitalId, workflowId: wf.id, isEnabled: !wf.is_enabled });
                  onSaved(`${wf.name} ${wf.is_enabled ? 'disabled' : 'enabled'}.`);
                } finally { setBusy(false); }
              }}
              className={`inline-flex items-center gap-1 rounded-[10px] px-3 py-1.5 font-semibold ${wf.is_enabled ? 'border border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]' : 'bg-[#15803D] text-white'}`}
            >
              <Ban className="h-3.5 w-3.5" /> {wf.is_enabled ? 'Disable' : 'Enable'}
            </button>
          )}
        </div>

        {wf.is_coming_soon ? (
          <div className="rounded-[10px] bg-[#F1F5F9] p-6 text-center text-[#64748B]">
            <strong>{wf.name}</strong> connects to <strong>{wf.source_module}</strong>, which is marked <strong>Coming soon</strong>.
          </div>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="flex items-center gap-2 rounded-[10px] border border-[#E2E8F0] p-3 font-semibold">
                <input type="checkbox" checked={attachmentRequired} onChange={(e) => setAttachmentRequired(e.target.checked)} className="accent-[#582BE8]" />
                Attachment required
              </label>
              <div><label className="mb-1 block font-semibold">Reminder (hours)</label><input type="number" min={1} value={reminderHours} onChange={(e) => setReminderHours(Number(e.target.value))} className="w-full rounded-lg border border-[#E2E8F0] px-3 py-1.5" /></div>
              <div><label className="mb-1 block font-semibold">Escalation (hours)</label><input type="number" min={1} value={escalationHours} onChange={(e) => setEscalationHours(Number(e.target.value))} className="w-full rounded-lg border border-[#E2E8F0] px-3 py-1.5" /></div>
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-[#1E293B]">Approval levels ({steps.length})</h4>
                <button
                  type="button"
                  onClick={() => setSteps((s) => [...s, { step_order: s.length + 1, step_kind: 'approve', label: `Level ${s.length + 1} Approval`, min_amount_etb: 0, max_amount_etb: null, assignee_type: 'role', assignee_role_slug: 'hospital_admin', assignee_staff_id: null, backup_role_slug: 'hospital_admin', backup_staff_id: null }])}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#EEECFE] px-2.5 py-1 font-semibold text-[#4419C6]"
                >
                  <Plus className="h-3.5 w-3.5" /> Add level
                </button>
              </div>
              {steps.map((s, idx) => (
                <div key={idx} className="grid items-center gap-2 rounded-[10px] border border-[#E2E8F0] bg-[#F8F9FD] p-3 sm:grid-cols-6">
                  <select value={s.step_kind} onChange={(e) => setSteps((arr) => arr.map((x, i) => (i === idx ? { ...x, step_kind: e.target.value as 'review' | 'approve' } : x)))} className="rounded border border-[#E2E8F0] bg-white px-2 py-1.5">
                    <option value="review">Reviewer</option>
                    <option value="approve">Approver</option>
                  </select>
                  <input value={s.label} onChange={(e) => setSteps((arr) => arr.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x)))} className="rounded border border-[#E2E8F0] bg-white px-2 py-1.5" placeholder="Step label" />
                  <select value={s.assignee_type} onChange={(e) => setSteps((arr) => arr.map((x, i) => (i === idx ? { ...x, assignee_type: e.target.value as WorkflowStepRow['assignee_type'] } : x)))} className="rounded border border-[#E2E8F0] bg-white px-2 py-1.5">
                    <option value="role">Role</option>
                    <option value="department_head">Dept head</option>
                    <option value="person">Person</option>
                    <option value="none">No reviewer</option>
                  </select>
                  <input type="number" value={s.min_amount_etb} onChange={(e) => setSteps((arr) => arr.map((x, i) => (i === idx ? { ...x, min_amount_etb: Number(e.target.value) } : x)))} className="rounded border border-[#E2E8F0] bg-white px-2 py-1.5" placeholder="Min ETB" />
                  <input type="number" value={s.max_amount_etb ?? ''} onChange={(e) => setSteps((arr) => arr.map((x, i) => (i === idx ? { ...x, max_amount_etb: e.target.value === '' ? null : Number(e.target.value) } : x)))} className="rounded border border-[#E2E8F0] bg-white px-2 py-1.5" placeholder="Max (blank=any)" />
                  <button type="button" onClick={() => setSteps((arr) => arr.filter((_, i) => i !== idx))} className="inline-flex items-center justify-center rounded border border-[#FECACA] bg-white p-1.5 text-[#DC2626]"><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#F1F5F9] pt-4">
              <div className="flex items-center gap-2">
                <input type="number" value={sampleAmount} onChange={(e) => setSampleAmount(e.target.value)} className="w-28 rounded-lg border border-[#E2E8F0] px-2.5 py-1.5" placeholder="Sample ETB" />
                <button
                  type="button"
                  onClick={async () => {
                    const res = await callApprovalsAdmin<{ route: typeof testResult }>({ action: 'test_workflow', hospitalId, workflowId: wf.id, sampleAmount: Number(sampleAmount) });
                    setTestResult(res.route);
                  }}
                  className="inline-flex items-center gap-1 rounded-[10px] border border-[#E2E8F0] bg-white px-3 py-1.5 font-semibold text-[#1E293B]"
                >
                  <Play className="h-3.5 w-3.5 text-[#582BE8]" /> Test workflow
                </button>
              </div>
              <button
                type="button"
                disabled={busy || steps.length === 0}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await callApprovalsAdmin({ action: 'save_workflow', hospitalId, workflowId: wf.id, attachmentRequired, reminderHours, escalationHours, steps });
                    onSaved(`${wf.name} workflow saved as v${wf.version + 1}. Open requests keep their old flow.`);
                  } finally { setBusy(false); }
                }}
                className="inline-flex items-center gap-1.5 rounded-[10px] bg-[#582BE8] px-5 py-2 font-semibold text-white hover:bg-[#4419C6] disabled:opacity-50"
              >
                <CheckCircle2 className="h-4 w-4" /> Save workflow
              </button>
            </div>

            {testResult && (
              <div className="rounded-[10px] border border-[#BFDBFE] bg-[#EFF6FF] p-3 text-[#1D4ED8]">
                <p className="font-bold">Sample route for {sampleAmount} ETB:</p>
                <ul className="mt-1 space-y-1">
                  {testResult.map((r) => (
                    <li key={r.stepOrder}>
                      Step {r.stepOrder} ({r.label}): <strong>{r.recipient}</strong>
                      {r.backup ? ` · Backup: ${r.backup}` : ''}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
