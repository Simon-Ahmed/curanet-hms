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

async function callStaffAdmin<T>(body: Record<string, unknown>, timeoutMs = 15000): Promise<T> {
  const timer = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error('Server request timed out. Click Retry to try again.')), timeoutMs),
  );
  const req = supabase.functions.invoke('staff-admin', { body }).then(async ({ data, error }) => {
    if (error) throw new Error(await extractError(error));
    return data as T;
  });
  return Promise.race([req, timer]);
}

function normalizePlan(plan: string | null | undefined): string {
  const s = String(plan ?? 'essential').trim().toLowerCase();
  if (s === 'starter' || s === 'basic') return 'essential';
  if (s === 'pro') return 'professional';
  return s || 'essential';
}

export async function listStaff(hospitalId: string, opts?: { canSeeSensitive?: boolean; userId?: string; hospitalPlan?: string }) {
  // Fast path: direct RLS-protected PostgreSQL read (~200ms vs multi-hop Edge Function!)
  const [dirRes, hospRes] = await Promise.all([
    supabase
      .from('hospital_staff_directory')
      .select('*')
      .eq('hospital_id', hospitalId)
      .order('created_at', { ascending: false }),
    supabase
      .from('hospitals')
      .select('plan')
      .eq('id', hospitalId)
      .maybeSingle(),
  ]);

  if (dirRes.error) {
    throw new Error(dirRes.error.message);
  }

  const rawRows = (dirRes.data ?? []) as StaffProfile[];
  const planSlug = normalizePlan(hospRes.data?.plan ?? opts?.hospitalPlan);
  const { data: planRow } = await supabase
    .from('pricing_plans')
    .select('name, max_staff_accounts')
    .eq('slug', planSlug)
    .limit(1)
    .maybeSingle();

  const canSeeSensitive = Boolean(opts?.canSeeSensitive);
  const photoPaths = rawRows.map((r) => r.photo_path).filter((p): p is string => Boolean(p));
  const signedMap = new Map<string, string>();

  if (photoPaths.length > 0) {
    const { data: signed } = await supabase.storage.from('staff-files').createSignedUrls(photoPaths, 3600);
    for (const s of signed ?? []) {
      if (s.path && s.signedUrl) signedMap.set(s.path, s.signedUrl);
    }
  }

  const staff: StaffProfile[] = rawRows.map((r) => ({
    ...r,
    national_id: canSeeSensitive || (opts?.userId && r.user_id === opts.userId) ? r.national_id : null,
    home_address: canSeeSensitive || (opts?.userId && r.user_id === opts.userId) ? r.home_address : null,
    photo_url: r.photo_path ? (signedMap.get(r.photo_path) ?? null) : null,
  }));

  const nowMs = Date.now();
  const d90 = 90 * 24 * 60 * 60 * 1000;
  const d30 = 30 * 24 * 60 * 60 * 1000;
  let expiringLicences = 0;
  let endingContracts = 0;
  let pendingInvites = 0;
  let usedSeats = 0;

  for (const r of staff) {
    if (r.status === 'invited' || r.status === 'active') usedSeats += 1;
    if (r.licence_expiry_date) {
      if (new Date(`${r.licence_expiry_date}T00:00:00`).getTime() - nowMs <= d90) expiringLicences += 1;
    }
    if (r.contract_end_date && r.employment_type === 'contract') {
      if (new Date(`${r.contract_end_date}T00:00:00`).getTime() - nowMs <= d30) endingContracts += 1;
    }
    if (r.status === 'invited') pendingInvites += 1;
  }

  const maxSeats =
    planRow?.max_staff_accounts === null || planRow?.max_staff_accounts === undefined
      ? null
      : Number(planRow.max_staff_accounts);

  return {
    staff,
    quota: {
      planName: planRow?.name ?? planSlug,
      maxSeats,
      usedSeats,
    } as SeatQuota,
    alerts: { expiringLicences, endingContracts, pendingInvites },
  };
}

export async function getStaffProfile(hospitalId: string, directoryId: string, opts?: { canSeeSensitive?: boolean; userId?: string }) {
  // Fast direct RLS-protected load across all 7 tabs in parallel!
  const { data: row, error: rowErr } = await supabase
    .from('hospital_staff_directory')
    .select('*')
    .eq('hospital_id', hospitalId)
    .eq('id', directoryId)
    .maybeSingle();

  if (rowErr) throw new Error(rowErr.message);
  if (!row) throw new Error('Staff member not found.');

  const staffRow = row as StaffProfile;
  const canSeeSensitive = Boolean(opts?.canSeeSensitive) || Boolean(opts?.userId && staffRow.user_id === opts.userId);

  const [histRes, docsRes, cardsRes, reqsRes, photoRes] = await Promise.all([
    supabase.from('staff_employment_history').select('*').eq('directory_id', staffRow.id).order('created_at', { ascending: false }),
    canSeeSensitive
      ? supabase.from('staff_documents').select('*').eq('directory_id', staffRow.id).order('created_at', { ascending: false })
      : Promise.resolve({ data: [] as StaffDocumentRecord[] }),
    supabase.from('staff_id_cards').select('*').eq('directory_id', staffRow.id).order('issued_at', { ascending: false }),
    supabase.from('staff_change_requests').select('*').eq('directory_id', staffRow.id).order('created_at', { ascending: false }),
    staffRow.photo_path
      ? supabase.storage.from('staff-files').createSignedUrl(staffRow.photo_path, 3600)
      : Promise.resolve({ data: null }),
  ]);

  const rawDocs = (docsRes.data ?? []) as StaffDocumentRecord[];
  const docPaths = rawDocs.map((d) => d.storage_path).filter(Boolean);
  const docSignedMap = new Map<string, string>();
  if (docPaths.length > 0) {
    const { data: signed } = await supabase.storage.from('staff-files').createSignedUrls(docPaths, 3600);
    for (const s of signed ?? []) {
      if (s.path && s.signedUrl) docSignedMap.set(s.path, s.signedUrl);
    }
  }

  return {
    staff: {
      ...staffRow,
      national_id: canSeeSensitive ? staffRow.national_id : null,
      home_address: canSeeSensitive ? staffRow.home_address : null,
      photo_url: photoRes.data?.signedUrl ?? null,
    },
    history: (histRes.data ?? []) as StaffEmploymentHistory[],
    documents: rawDocs.map((d) => ({ ...d, signed_url: docSignedMap.get(d.storage_path) ?? null })),
    idCards: (cardsRes.data ?? []) as StaffIdCard[],
    changeRequests: (reqsRes.data ?? []) as StaffChangeRequest[],
    canSeeSensitive,
  };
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
    hospital_logo_url?: string;
    hospital_brand_color?: string;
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
