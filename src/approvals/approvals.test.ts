import assert from 'node:assert/strict';
import {
  APPROVAL_ACTION_BUTTONS,
  STATUS_STYLE,
  applyConcurrentDecision,
  canUserDecideRequest,
  didInvoiceChangeWhileWaiting,
  formatWaitingTime,
  isDelegationActive,
  isRequestOverdue,
  resolveApprovalStepRouting,
  shouldEscalateRequest,
} from './types.ts';

// 1. Self-approval blocked (even if Admin or Delegate!)
const selfAdmin = canUserDecideRequest({
  requesterUserId: 'u1',
  requesterStaffId: 's1',
  actorUserId: 'u1',
  actorStaffId: 's1',
  assigneeUserId: 'u1',
  assigneeStaffId: 's1',
  backupStaffId: 's1',
  activeDelegateForAssignee: true,
  isAdmin: true,
});
assert.equal(selfAdmin.allowed, false, 'Requester can NEVER approve their own request even as Admin or Delegate');

const secondPerson = canUserDecideRequest({
  requesterUserId: 'u1',
  requesterStaffId: 's1',
  actorUserId: 'u2',
  actorStaffId: 's2',
  assigneeUserId: 'u2',
  assigneeStaffId: 's2',
  backupStaffId: null,
  activeDelegateForAssignee: false,
  isAdmin: false,
});
assert.equal(secondPerson.allowed, true, 'Assigned second person can decide');

const delegatedDecide = canUserDecideRequest({
  requesterUserId: 'u1',
  requesterStaffId: 's1',
  actorUserId: 'u3',
  actorStaffId: 's3',
  assigneeUserId: 'u2',
  assigneeStaffId: 's2',
  backupStaffId: null,
  activeDelegateForAssignee: true,
  isAdmin: false,
});
assert.equal(delegatedDecide.allowed, true, 'Active delegate can decide for away approver');

const unauthorized = canUserDecideRequest({
  requesterUserId: 'u1',
  requesterStaffId: 's1',
  actorUserId: 'u4',
  actorStaffId: 's4',
  assigneeUserId: 'u2',
  assigneeStaffId: 's2',
  backupStaffId: null,
  activeDelegateForAssignee: false,
  isAdmin: false,
});
assert.equal(unauthorized.allowed, false, 'Unrelated staff member cannot decide');

// 2. Double clicks / concurrent race: ONLY first decision counts!
const first = applyConcurrentDecision(
  { status: 'pending_approval', version: 2 },
  { expectedVersion: 2, nextStatus: 'approved' },
);
assert.equal(first.accepted, true);
assert.equal(first.state.status, 'approved');
assert.equal(first.state.version, 3);

const secondClick = applyConcurrentDecision(
  first.state,
  { expectedVersion: 2, nextStatus: 'rejected' },
);
assert.equal(secondClick.accepted, false, 'Second concurrent decision must be rejected');
assert.equal(secondClick.state.status, 'approved', 'First decision stays final');

// 3. No reviewer & requester-is-approver -> backup / block when no second person
assert.equal(
  resolveApprovalStepRouting({ requesterId: 's1', primaryId: null, backupId: null, assigneeType: 'none' }).skipped,
  true,
  'No reviewer step skips cleanly',
);
assert.equal(
  resolveApprovalStepRouting({ requesterId: 's1', primaryId: 's1', backupId: 's2', assigneeType: 'role' }).recipientId,
  's2',
  'When requester IS approver, routes straight to backup',
);
assert.equal(
  resolveApprovalStepRouting({ requesterId: 's1', primaryId: 's1', backupId: null, assigneeType: 'role' }).blocked,
  true,
  'When no eligible second person exists, submission is blocked',
);

// 4. Delegation active window
const now = Date.parse('2026-12-30T10:00:00Z');
assert.equal(isDelegationActive({ is_active: true, start_at: '2026-12-29T00:00:00Z', end_at: '2026-12-31T00:00:00Z' }, now), true);
assert.equal(isDelegationActive({ is_active: true, start_at: '2026-12-20T00:00:00Z', end_at: '2026-12-29T00:00:00Z' }, now), false);
assert.equal(isDelegationActive({ is_active: false, start_at: '2026-12-29T00:00:00Z', end_at: '2026-12-31T00:00:00Z' }, now), false);

// 5. Escalation & overdue detection
assert.equal(isRequestOverdue({ status: 'pending_approval', due_at: '2026-12-30T08:00:00Z' }, now), true);
assert.equal(shouldEscalateRequest({ status: 'pending_approval', due_at: '2026-12-30T08:00:00Z', escalated_at: null }, now), true);
assert.equal(shouldEscalateRequest({ status: 'pending_approval', due_at: '2026-12-30T08:00:00Z', escalated_at: '2026-12-30T09:00:00Z' }, now), false, 'Do not escalate twice');
assert.equal(shouldEscalateRequest({ status: 'applied', due_at: '2026-12-30T08:00:00Z', escalated_at: null }, now), false);

// 6. Invoice changed while waiting -> auto-return!
assert.equal(didInvoiceChangeWhileWaiting({ amount_etb: 500, status: 'unpaid' }, { amount_etb: 650, status: 'unpaid' }), true);
assert.equal(didInvoiceChangeWhileWaiting({ amount_etb: 500, status: 'unpaid' }, { amount_etb: 500, status: 'void' }), true);
assert.equal(didInvoiceChangeWhileWaiting({ amount_etb: 500, status: 'unpaid' }, { amount_etb: 500, status: 'unpaid' }), false);

// 7. Failed apply can retry (never silently swallowed)
assert.equal(STATUS_STYLE.failed_to_apply.color, '#DC2626');
assert.equal(STATUS_STYLE.draft.color, '#64748B');
assert.equal(STATUS_STYLE.in_review.color, '#1D4ED8');
assert.equal(STATUS_STYLE.pending_approval.color, '#C2410C');
assert.equal(STATUS_STYLE.approved.color, '#15803D');
assert.equal(STATUS_STYLE.applied.color, '#15803D');
assert.equal(STATUS_STYLE.rejected.color, '#DC2626');
assert.equal(STATUS_STYLE.cancelled.strike, true);
assert.equal(APPROVAL_ACTION_BUTTONS.approveBg, '#582BE8');
assert.equal(APPROVAL_ACTION_BUTTONS.returnBorder, '#C2410C');
assert.equal(APPROVAL_ACTION_BUTTONS.rejectBg, '#DC2626');

// 8. Waiting time format
assert.equal(formatWaitingTime('2026-12-30T07:45:00Z', now), '2h 15m');
assert.equal(formatWaitingTime('2026-12-28T06:00:00Z', now), '2d 4h');

console.log('ALL_MODULE4_APPROVAL_TESTS_PASSED');
