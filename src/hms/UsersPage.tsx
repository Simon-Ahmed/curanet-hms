import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  KeyRound,
  Mail,
  RefreshCw,
  Upload,
  UserPlus,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { resolveRoleLabel } from './configEngine';
import type { HmsPageProps } from './HmsPages';

interface DirectoryRow {
  id: string;
  user_id: string | null;
  full_name: string;
  email: string | null;
  phone: string | null;
  staff_code: string | null;
  hospital_role_id: string;
  branch_id: string | null;
  department_id: string | null;
  account_mode: 'email_invite' | 'staff_id';
  status: 'invited' | 'active' | 'deactivated' | 'cancelled';
  must_change_password: boolean;
  invite_status: string;
  invite_error: string | null;
}

interface SeatQuota {
  planName: string;
  maxSeats: number | null;
  usedSeats: number;
}

interface ResultBanner {
  title: string;
  subtitle: string;
  copyText?: string;
  detailLabel?: string;
  detailValue?: string;
}

function genPassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

async function extractFnError(err: unknown): Promise<string> {
  if (err && typeof err === 'object') {
    const ctx = (err as { context?: Response }).context;
    if (ctx && typeof ctx.json === 'function') {
      try {
        const p = (await ctx.json()) as { error?: { message?: string } };
        if (p?.error?.message) return p.error.message;
      } catch {
        // ignore
      }
    }
    if ('message' in err && typeof (err as { message: unknown }).message === 'string') {
      return (err as { message: string }).message;
    }
  }
  return 'Request failed.';
}

export default function UsersPage({ hospital, config, activeRole, effectivePermissions }: HmsPageProps) {
  const roles = config.roles?.templates ?? [];
  const depts = config.organization?.departments ?? [];
  const branches = config.organization?.branches ?? [];
  const canManage =
    activeRole?.id === 'hospital_admin' ||
    Boolean(effectivePermissions?.staff_roles?.create || activeRole?.capabilities?.manageUsers);

  const [tab, setTab] = useState<'email' | 'staff_id' | 'bulk'>('email');
  const [rows, setRows] = useState<DirectoryRow[]>([]);
  const [quota, setQuota] = useState<SeatQuota | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const defaultRoleId =
    roles.find((r) => r.id === 'nurse')?.id ?? roles.find((r) => r.id !== 'hospital_admin')?.id ?? roles[0]?.id ?? 'nurse';

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [staffCode, setStaffCode] = useState('');
  const [roleId, setRoleId] = useState(defaultRoleId);
  const [departmentId, setDepartmentId] = useState(depts[0]?.name ?? '');
  const [branchId, setBranchId] = useState(branches[0]?.id ?? '');
  const [tempPassword, setTempPassword] = useState(() => genPassword());

  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [result, setResult] = useState<ResultBanner | null>(null);
  const [copied, setCopied] = useState(false);
  const [editingRow, setEditingRow] = useState<DirectoryRow | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const { data, error } = await supabase.functions.invoke('staff-admin', {
      body: { action: 'list_users', hospitalId: hospital.id },
    });
    if (error) {
      setLoadError(
        'Could not load hospital users yet. Run migration 20261229090000_hospital_users_and_staff_invites.sql and deploy staff-admin.',
      );
      setLoading(false);
      return;
    }
    const payload = data as { staff?: DirectoryRow[]; quota?: SeatQuota };
    setRows(payload.staff ?? []);
    setQuota(payload.quota ?? null);
    setLoading(false);
  }, [hospital.id]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const copy = (text: string) => {
    void navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setResult(null);
    setBusy(true);

    const { data, error } = await supabase.functions.invoke('staff-admin', {
      body: {
        action: 'create_user',
        hospitalId: hospital.id,
        mode: tab === 'staff_id' ? 'staff_id' : 'email_invite',
        fullName: fullName.trim(),
        email: tab === 'email' ? email.trim().toLowerCase() : undefined,
        staffCode: staffCode.trim() || undefined,
        phone: phone.trim() || undefined,
        roleId,
        departmentId: departmentId || null,
        branchId: branchId || null,
        tempPassword: tab === 'staff_id' ? tempPassword : undefined,
      },
    });
    setBusy(false);

    if (error) {
      setFormError(await extractFnError(error));
      return;
    }

    if (tab === 'staff_id') {
      const res = data as { staffCode: string; tempPassword: string; loginUrl: string };
      setResult({
        title: `Staff ID account created for ${fullName.trim()}`,
        subtitle: 'Hand these details directly to the staff member. They will be forced to create their own password at first login.',
        detailLabel: 'Staff ID / Temporary password',
        detailValue: `${res.staffCode} / ${res.tempPassword}`,
        copyText: `CuraNet Login: ${res.loginUrl}\nStaff ID: ${res.staffCode}\nTemporary password: ${res.tempPassword}`,
      });
      setTempPassword(genPassword());
    } else {
      const res = data as { inviteLink: string; delivery: { status: string; message?: string } };
      setResult({
        title: `7-day private invite created for ${email.trim().toLowerCase()}`,
        subtitle:
          res.delivery.status === 'sent'
            ? 'Invitation email sent! The link works once and expires in 7 days.'
            : `Account record created, but email could not be delivered (${res.delivery.message ?? 'email sandbox'}). Copy the private link below to test or share.`,
        detailLabel: 'Private single-use invite link',
        detailValue: res.inviteLink,
        copyText: res.inviteLink,
      });
    }

    setFullName('');
    setEmail('');
    setPhone('');
    setStaffCode('');
    await loadUsers();
  };

  const downloadTemplate = () => {
    const csv = [
      'full_name,email,phone,role,department,branch,staff_id',
      `Sister Sara,sara@hospital.et,+251911000111,${roles.find((r) => r.id === 'nurse')?.name ?? 'Nurse'},${depts[0]?.name ?? 'Nursing'},${branches[0]?.id ?? 'main'},NUR-001`,
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'curanet-staff-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCsvUpload = async (file: File | null) => {
    if (!file) return;
    setFormError(null);
    setResult(null);
    const text = await file.text();
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length < 2) {
      setFormError('CSV file must include a header row and at least one staff row.');
      return;
    }
    const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
    const parsedRows = lines.slice(1).map((line) => {
      const cols = line.split(',').map((c) => c.trim());
      const get = (k: string) => cols[headers.indexOf(k)] ?? '';
      const mail = get('email');
      return {
        mode: mail ? 'email_invite' : 'staff_id',
        fullName: get('full_name'),
        email: mail || undefined,
        phone: get('phone') || undefined,
        roleId: get('role') || defaultRoleId,
        departmentId: get('department') || null,
        branchId: get('branch') || branches[0]?.id || null,
        staffCode: get('staff_id') || undefined,
      };
    });

    setBusy(true);
    const { data, error } = await supabase.functions.invoke('staff-admin', {
      body: { action: 'bulk_create', hospitalId: hospital.id, rows: parsedRows },
    });
    setBusy(false);
    if (error) {
      setFormError(await extractFnError(error));
      return;
    }
    const res = data as { created: number; failed: number };
    setResult({
      title: `Bulk upload complete: ${res.created} created, ${res.failed} failed`,
      subtitle: 'Invited staff received single-use 7-day links; staff without email received Staff ID accounts.',
    });
    await loadUsers();
  };

  const rowAction = async (body: Record<string, unknown>, successMsg?: string) => {
    setFormError(null);
    const { data, error } = await supabase.functions.invoke('staff-admin', {
      body: { ...body, hospitalId: hospital.id },
    });
    if (error) {
      setFormError(await extractFnError(error));
      return;
    }
    if (body.action === 'resend_invite') {
      const res = data as { inviteLink: string; delivery: { status: string; message?: string } };
      setResult({
        title: 'Fresh 7-day invite link issued',
        subtitle:
          res.delivery.status === 'sent'
            ? 'Previous link was cancelled and the new email was sent.'
            : `Previous link cancelled (${res.delivery.message ?? 'email not delivered'}). Copy the new link below.`,
        detailLabel: 'New private link',
        detailValue: res.inviteLink,
        copyText: res.inviteLink,
      });
    } else if (successMsg) {
      setResult({ title: successMsg, subtitle: 'Changes took effect immediately.' });
    }
    setEditingRow(null);
    await loadUsers();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-[#16132b]">Users</h2>
          <p className="text-xs text-[#6b6485]">
            Hospital admins create every staff account. Staff never sign themselves up.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {quota && (
            <span className="rounded-full border border-[#ddd5fa] bg-[#f4f1fd] px-3 py-1.5 text-xs font-semibold text-[#4620c4]">
              Seats: {quota.usedSeats} / {quota.maxSeats === null ? 'Unlimited' : quota.maxSeats} ({quota.planName})
            </span>
          )}
          <button
            type="button"
            onClick={() => void loadUsers()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#e0dbf0] bg-white px-3 py-1.5 text-xs font-medium text-[#4b4663] hover:bg-[#faf9fd]"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        </div>
      </div>

      {loadError && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{loadError}</span>
        </div>
      )}

      {result && (
        <div className="rounded-2xl border border-[#ddd5fa] bg-[#f4f1fd] p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-sm font-bold text-[#16132b]">{result.title}</p>
              <p className="mt-0.5 text-xs text-[#4b4663]">{result.subtitle}</p>
            </div>
            {result.copyText && (
              <button
                type="button"
                onClick={() => copy(result.copyText!)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#582BE8] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4620C4]"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            )}
          </div>
          {result.detailValue && (
            <div className="mt-3 rounded-xl bg-white px-3.5 py-2.5 text-xs">
              <span className="block text-[10px] font-semibold uppercase tracking-wide text-[#7c7696]">
                {result.detailLabel}
              </span>
              <span className="mt-0.5 block break-all font-mono font-medium text-[#582BE8]">
                {result.detailValue}
              </span>
            </div>
          )}
        </div>
      )}

      {formError && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
          {formError}
        </div>
      )}

      {canManage && (
        <section className="rounded-2xl border border-[#e7e3f3] bg-white p-5 shadow-sm">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <UserPlus className="h-4 w-4 text-[#582BE8]" />
              <h3 className="text-sm font-semibold text-[#16132b]">Add Staff Account</h3>
            </div>
            <div className="flex rounded-xl border border-[#e5e0f4] bg-[#faf9fd] p-1 text-xs font-medium">
              {[
                { id: 'email', label: 'Invite by Email' },
                { id: 'staff_id', label: 'No Email (Staff ID)' },
                { id: 'bulk', label: 'CSV Upload' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id as 'email' | 'staff_id' | 'bulk')}
                  className={`rounded-lg px-3 py-1 transition ${
                    tab === t.id ? 'bg-[#582BE8] text-white' : 'text-[#5d5878] hover:text-[#16132b]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {tab === 'bulk' ? (
            <div className="space-y-4 rounded-xl border border-dashed border-[#c9bff2] bg-[#faf9fd] p-6 text-center">
              <Upload className="mx-auto h-7 w-7 text-[#582BE8]" />
              <div>
                <p className="text-sm font-semibold text-[#16132b]">Upload Staff Spreadsheet (CSV)</p>
                <p className="mt-1 text-xs text-[#6b6485]">
                  Columns: <code>full_name,email,phone,role,department,branch,staff_id</code>. Rows without email get Staff ID accounts.
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={downloadTemplate}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#ddd5fa] bg-white px-4 py-2 text-xs font-semibold text-[#4620c4]"
                >
                  <Download className="h-3.5 w-3.5" /> Download CSV template
                </button>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#582BE8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4620C4]">
                  <Upload className="h-3.5 w-3.5" /> {busy ? 'Uploading…' : 'Choose CSV file'}
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    className="hidden"
                    disabled={busy}
                    onChange={(e) => void handleCsvUpload(e.target.files?.[0] ?? null)}
                  />
                </label>
              </div>
            </div>
          ) : (
            <form onSubmit={handleCreate} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#5d5878]">Full name *</label>
                <input required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="e.g. Sister Sara" className="w-full rounded-xl border border-[#ddd5fa] px-3 py-2 text-sm outline-none focus:border-[#582BE8]" />
              </div>

              {tab === 'email' ? (
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[#5d5878]">Email address *</label>
                  <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="nurse@hospital.et" className="w-full rounded-xl border border-[#ddd5fa] px-3 py-2 text-sm outline-none focus:border-[#582BE8]" />
                </div>
              ) : (
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[#5d5878]">Staff ID *</label>
                  <input required value={staffCode} onChange={(e) => setStaffCode(e.target.value)} placeholder="e.g. NUR-014" className="w-full rounded-xl border border-[#ddd5fa] px-3 py-2 font-mono text-sm outline-none focus:border-[#582BE8]" />
                </div>
              )}

              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#5d5878]">Phone</label>
                <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+251 9..." className="w-full rounded-xl border border-[#ddd5fa] px-3 py-2 text-sm outline-none focus:border-[#582BE8]" />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#5d5878]">Role *</label>
                <select value={roleId} onChange={(e) => setRoleId(e.target.value)} className="w-full rounded-xl border border-[#ddd5fa] px-3 py-2 text-sm outline-none focus:border-[#582BE8]">
                  {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#5d5878]">Department</label>
                <select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} className="w-full rounded-xl border border-[#ddd5fa] px-3 py-2 text-sm outline-none focus:border-[#582BE8]">
                  <option value="">Unassigned</option>
                  {depts.map((d) => <option key={d.id} value={d.name}>{d.name}</option>)}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#5d5878]">Branch</label>
                <select value={branchId} onChange={(e) => setBranchId(e.target.value)} className="w-full rounded-xl border border-[#ddd5fa] px-3 py-2 text-sm outline-none focus:border-[#582BE8]">
                  {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </div>

              {tab === 'staff_id' && (
                <div className="sm:col-span-2 lg:col-span-2">
                  <label className="mb-1 block text-[11px] font-medium text-[#5d5878]">Temporary password (forced change at first login)</label>
                  <div className="flex gap-2">
                    <input required minLength={8} value={tempPassword} onChange={(e) => setTempPassword(e.target.value)} className="min-w-0 flex-1 rounded-xl border border-[#ddd5fa] px-3 py-2 font-mono text-sm outline-none focus:border-[#582BE8]" />
                    <button type="button" onClick={() => setTempPassword(genPassword())} className="rounded-xl border border-[#ddd5fa] bg-[#faf9fd] px-3 py-2 text-[#4620c4]" title="Generate">
                      <KeyRound className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              )}

              <div className="flex items-end sm:col-span-2 lg:col-span-3">
                <button type="submit" disabled={busy} className="inline-flex items-center gap-2 rounded-xl bg-[#582BE8] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#4620C4] disabled:opacity-60">
                  <Mail className="h-4 w-4" />
                  {busy
                    ? 'Creating…'
                    : tab === 'email'
                      ? 'Send 7-day private invite link'
                      : 'Create Staff ID & temp password'}
                </button>
              </div>
            </form>
          )}
        </section>
      )}

      {editingRow && (
        <section className="rounded-2xl border border-[#582BE8]/30 bg-[#f8f6ff] p-5">
          <h4 className="text-sm font-bold text-[#16132b]">Edit {editingRow.full_name}</h4>
          <div className="mt-3 grid gap-3 sm:grid-cols-4">
            <select
              value={editingRow.hospital_role_id}
              onChange={(e) => setEditingRow({ ...editingRow, hospital_role_id: e.target.value })}
              className="rounded-xl border border-[#ddd5fa] bg-white px-3 py-2 text-sm"
            >
              {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
            <select
              value={editingRow.department_id ?? ''}
              onChange={(e) => setEditingRow({ ...editingRow, department_id: e.target.value })}
              className="rounded-xl border border-[#ddd5fa] bg-white px-3 py-2 text-sm"
            >
              <option value="">Unassigned</option>
              {depts.map((d) => <option key={d.id} value={d.name}>{d.name}</option>)}
            </select>
            <button
              type="button"
              onClick={() =>
                void rowAction(
                  {
                    action: 'update_member',
                    directoryId: editingRow.id,
                    roleId: editingRow.hospital_role_id,
                    departmentId: editingRow.department_id || null,
                  },
                  `Updated ${editingRow.full_name}`,
                )
              }
              className="rounded-xl bg-[#582BE8] px-4 py-2 text-xs font-semibold text-white"
            >
              Save changes
            </button>
            <button
              type="button"
              onClick={() => setEditingRow(null)}
              className="rounded-xl border border-[#ddd5fa] bg-white px-4 py-2 text-xs font-semibold text-[#5d5878]"
            >
              Cancel
            </button>
          </div>
        </section>
      )}

      <section className="rounded-2xl border border-[#e7e3f3] bg-white p-5 shadow-sm">
        <h3 className="mb-3 text-sm font-semibold text-[#16132b]">Staff Directory ({rows.length})</h3>
        {loading ? (
          <p className="py-6 text-center text-xs text-[#6b6485]">Loading users…</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#efecf7] text-[10px] uppercase tracking-[0.08em] text-[#7c7696]">
                  <th className="py-2.5 pr-3">Name</th>
                  <th className="py-2.5 pr-3">Email / Staff ID</th>
                  <th className="py-2.5 pr-3">Role</th>
                  <th className="py-2.5 pr-3">Dept</th>
                  <th className="py-2.5 pr-3">Status</th>
                  <th className="py-2.5">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className="border-b border-[#f5f2fb]">
                    <td className="py-3 pr-3 font-semibold text-[#16132b]">{row.full_name}</td>
                    <td className="py-3 pr-3 text-[#6b6485]">
                      {row.email || <span className="font-mono">{row.staff_code}</span>}
                    </td>
                    <td className="py-3 pr-3">
                      <span className="rounded-full border border-[#ddd5fa] bg-[#f4f1fd] px-2.5 py-0.5 text-[11px] font-medium text-[#4620c4]">
                        {resolveRoleLabel(row.hospital_role_id, config)}
                      </span>
                    </td>
                    <td className="py-3 pr-3 text-[#6b6485]">{row.department_id || '—'}</td>
                    <td className="py-3 pr-3">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                          row.status === 'active'
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                            : row.status === 'invited'
                              ? 'border-amber-200 bg-amber-50 text-amber-700'
                              : 'border-slate-200 bg-slate-100 text-slate-600'
                        }`}
                      >
                        {row.status}
                        {row.status === 'invited' && row.account_mode === 'email_invite' && row.invite_status === 'failed'
                          ? ' (email failed)'
                          : ''}
                      </span>
                    </td>
                    <td className="py-3">
                      {canManage && (
                        <div className="flex flex-wrap gap-1.5">
                          <button type="button" onClick={() => setEditingRow(row)} className="rounded-lg border border-[#ddd5fa] px-2 py-1 text-[11px] font-medium text-[#4620c4] hover:bg-[#f4f1fd]">
                            Edit
                          </button>
                          {row.status === 'invited' && row.account_mode === 'email_invite' && (
                            <>
                              <button type="button" onClick={() => void rowAction({ action: 'resend_invite', directoryId: row.id })} className="rounded-lg border border-[#ddd5fa] px-2 py-1 text-[11px] font-medium text-[#4620c4] hover:bg-[#f4f1fd]">
                                Resend
                              </button>
                              <button type="button" onClick={() => void rowAction({ action: 'cancel_invite', directoryId: row.id }, 'Invite cancelled')} className="rounded-lg border border-red-200 px-2 py-1 text-[11px] font-medium text-red-600 hover:bg-red-50">
                                Cancel
                              </button>
                            </>
                          )}
                          {row.status !== 'deactivated' && row.status !== 'cancelled' && (
                            <button type="button" onClick={() => void rowAction({ action: 'deactivate_member', directoryId: row.id }, `${row.full_name} deactivated (records preserved)`)} className="rounded-lg border border-red-200 px-2 py-1 text-[11px] font-medium text-red-600 hover:bg-red-50">
                              Deactivate
                            </button>
                          )}
                          {row.status === 'deactivated' && (
                            <button type="button" onClick={() => void rowAction({ action: 'reactivate_member', directoryId: row.id }, `${row.full_name} reactivated`)} className="rounded-lg border border-emerald-200 px-2 py-1 text-[11px] font-medium text-emerald-700 hover:bg-emerald-50">
                              Reactivate
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
