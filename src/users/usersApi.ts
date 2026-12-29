import { supabase } from '../lib/supabase';
import type {
  DocType,
  SeatQuota,
  StaffChangeRequest,
  StaffDocumentRecord,
  StaffEmploymentHistory,
  StaffIdCard,
  StaffProfile,
} from './types';

async function extractError(err: unknown): Promise<string> {
  if (err && typeof err === 'object') {
    const ctx = (err as { context?: Response }).context;
    if (ctx && typeof ctx.json === 'function') {
      try {
        const body = (await ctx.json()) as { error?: { message?: string } };
        if (body?.error?.message) return body.error.message;
      } catch {
        // fall through
      }
    }
    if ('message' in err && typeof (err as { message: unknown }).message === 'string') {
      return (err as { message: string }).message;
    }
  }
  return 'Request failed.';
}

async function callStaffAdmin<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('staff-admin', { body });
  if (error) throw new Error(await extractError(error));
  return data as T;
}

export async function listStaff(hospitalId: string) {
  return callStaffAdmin<{ staff: StaffProfile[]; quota: SeatQuota; alerts: { expiringLicences: number; endingContracts: number; pendingInvites: number } }>({
    action: 'list_staff',
    hospitalId,
  });
}

export async function getStaffProfile(hospitalId: string, directoryId: string) {
  return callStaffAdmin<{
    staff: StaffProfile;
    history: StaffEmploymentHistory[];
    documents: StaffDocumentRecord[];
    idCards: StaffIdCard[];
    changeRequests: StaffChangeRequest[];
    canSeeSensitive: boolean;
  }>({
    action: 'get_staff_profile',
    hospitalId,
    directoryId,
  });
}

export async function saveStaffDraft(hospitalId: string, payload: Partial<StaffProfile> & { directoryId?: string }) {
  return callStaffAdmin<{ staff: StaffProfile }>({
    action: 'save_draft',
    hospitalId,
    payload,
  });
}

export async function upsertStaffFull(
  hospitalId: string,
  payload: Partial<StaffProfile> & { directoryId?: string; mode?: 'email_invite' | 'staff_id'; tempPassword?: string; sendInviteNow?: boolean; roleChangeReason?: string },
) {
  return callStaffAdmin<{
    staff: StaffProfile;
    inviteLink?: string;
    delivery?: { status: string; message?: string };
    tempPassword?: string;
    staffCode?: string;
    loginUrl?: string;
    changeRequestCreated?: boolean;
  }>({
    action: 'upsert_staff_full',
    hospitalId,
    payload,
  });
}

export async function deleteDraftStaff(hospitalId: string, directoryId: string) {
  return callStaffAdmin<{ deleted: boolean }>({
    action: 'delete_draft',
    hospitalId,
    directoryId,
  });
}

export async function sendOrResendInvite(hospitalId: string, directoryId: string) {
  return callStaffAdmin<{ inviteLink: string; delivery: { status: string; message?: string } }>({
    action: 'resend_invite',
    hospitalId,
    directoryId,
  });
}

export async function cancelInvite(hospitalId: string, directoryId: string) {
  return callStaffAdmin<{ cancelled: boolean }>({
    action: 'cancel_invite',
    hospitalId,
    directoryId,
  });
}

export async function sendPasswordReset(hospitalId: string, directoryId: string) {
  return callStaffAdmin<{ sent: boolean; message: string }>({
    action: 'reset_password',
    hospitalId,
    directoryId,
  });
}

export async function suspendMember(hospitalId: string, directoryId: string, reason: string, suspendUntil: string) {
  return callStaffAdmin<{ status: string }>({
    action: 'suspend_member',
    hospitalId,
    directoryId,
    reason,
    suspendUntil,
  });
}

export async function deactivateMemberV2(hospitalId: string, directoryId: string, reason: string, lastWorkingDay: string) {
  return callStaffAdmin<{ status: string }>({
    action: 'deactivate_member',
    hospitalId,
    directoryId,
    reason,
    lastWorkingDay,
  });
}

export async function reactivateMember(hospitalId: string, directoryId: string, reason: string) {
  return callStaffAdmin<{ status: string }>({
    action: 'reactivate_member',
    hospitalId,
    directoryId,
    reason,
  });
}

export async function signOutEverywhere(hospitalId: string, directoryId: string) {
  return callStaffAdmin<{ signedOut: boolean }>({
    action: 'sign_out_everywhere',
    hospitalId,
    directoryId,
  });
}

export async function updateSelfProfile(hospitalId: string, input: { phone?: string; photoPath?: string }) {
  return callStaffAdmin<{ updated: boolean }>({
    action: 'update_self_profile',
    hospitalId,
    ...input,
  });
}

export async function uploadPrivateStaffFile(hospitalId: string, folder: 'photos' | 'docs', file: File): Promise<string> {
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('File must be 5 MB or smaller.');
  }
  const safeName = file.name.replace(/[^A-Za-z0-9._-]/g, '_');
  const path = `${hospitalId}/${folder}/${crypto.randomUUID()}_${safeName}`;
  const { error } = await supabase.storage.from('staff-files').upload(path, file, {
    contentType: file.type,
    upsert: false,
  });
  if (error) throw new Error(error.message);
  return path;
}

export async function recordStaffDocument(
  hospitalId: string,
  directoryId: string,
  doc: { docType: DocType; fileName: string; mimeType: string; sizeBytes: number; storagePath: string },
) {
  return callStaffAdmin<{ document: StaffDocumentRecord }>({
    action: 'record_document',
    hospitalId,
    directoryId,
    ...doc,
  });
}

export async function reviewStaffDocument(
  hospitalId: string,
  documentId: string,
  decision: 'verified' | 'rejected',
  reason?: string,
) {
  return callStaffAdmin<{ document: StaffDocumentRecord }>({
    action: decision === 'verified' ? 'verify_document' : 'reject_document',
    hospitalId,
    documentId,
    reason,
  });
}

export async function issueStaffIdCard(hospitalId: string, directoryId: string, expiresAt?: string) {
  return callStaffAdmin<{ card: StaffIdCard }>({
    action: 'issue_id_card',
    hospitalId,
    directoryId,
    expiresAt,
  });
}

export async function staffIdCardAction(
  hospitalId: string,
  cardId: string,
  cardAction: 'print' | 'mark_lost' | 'reissue' | 'revoke',
  reason?: string,
) {
  return callStaffAdmin<{ card: StaffIdCard }>({
    action: 'card_action',
    hospitalId,
    cardId,
    cardAction,
    reason,
  });
}

export async function bulkStaffAction(
  hospitalId: string,
  directoryIds: string[],
  bulkType: 'resend_invites' | 'change_department' | 'deactivate',
  extra?: { departmentId?: string; reason?: string; lastWorkingDay?: string },
) {
  return callStaffAdmin<{ processed: number; failed: number; errors: string[] }>({
    action: 'bulk_action',
    hospitalId,
    directoryIds,
    bulkType,
    ...extra,
  });
}

export async function bulkImportDrafts(hospitalId: string, rows: Array<Record<string, string>>) {
  return callStaffAdmin<{ created: number; failed: number; results: Array<{ fullName: string; error?: string }> }>({
    action: 'bulk_import_drafts',
    hospitalId,
    rows,
  });
}

export async function logStaffExport(hospitalId: string, format: 'excel_csv' | 'pdf', columns: string[], rowCount: number) {
  return callStaffAdmin<{ logged: boolean }>({
    action: 'log_export',
    hospitalId,
    format,
    columns,
    rowCount,
  });
}

export async function verifyPublicStaffCard(qrToken: string) {
  const { data, error } = await supabase.rpc('verify_staff_id_card', { p_qr_token: qrToken });
  if (error) throw new Error(error.message);
  return data as {
    found: boolean;
    valid: boolean;
    reason?: string | null;
    hospital_name?: string;
    full_name?: string;
    full_name_amharic?: string | null;
    job_title?: string | null;
    department?: string | null;
    staff_code?: string | null;
    role_name?: string;
    card_number?: string;
    card_status?: string;
    expires_at?: string;
  };
}
