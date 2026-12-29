import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CreditCard,
  Download,
  FileText,
  LogOut,
  Pencil,
  Printer,
  ShieldAlert,
  Upload,
  X,
} from 'lucide-react';
import type { ModuleCatalogItem } from '../lib/modules/catalogue';
import type { OnboardingConfiguration } from '../lib/onboarding/types';
import { IdCardPreview } from './IdCardView';
import {
  DOC_TYPE_LABELS,
  getLicenceHealth,
  STATUS_META,
  type DocType,
  type StaffChangeRequest,
  type StaffDocumentRecord,
  type StaffEmploymentHistory,
  type StaffIdCard,
  type StaffProfile,
} from './types';
import {
  getStaffProfile,
  issueStaffIdCard,
  recordStaffDocument,
  reviewStaffDocument,
  signOutEverywhere,
  staffIdCardAction,
  uploadPrivateStaffFile,
} from './usersApi';

type Tab = 'overview' | 'employment' | 'professional' | 'documents' | 'access' | 'id_card' | 'activity';

export default function StaffProfilePage({
  hospitalId,
  hospitalName,
  hospitalPhone,
  hospitalAddress,
  liveLogoUrl,
  liveBrandColor,
  directoryId,
  config,
  catalogue,
  canManage,
  onBack,
  onEdit,
}: {
  hospitalId: string;
  hospitalName: string;
  hospitalPhone: string;
  hospitalAddress: string;
  liveLogoUrl?: string;
  liveBrandColor?: string;
  directoryId: string;
  config: OnboardingConfiguration;
  catalogue: ModuleCatalogItem[];
  canManage: boolean;
  onBack: () => void;
  onEdit: (staff: StaffProfile) => void;
}) {
  const [tab, setTab] = useState<Tab>('overview');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [staff, setStaff] = useState<StaffProfile | null>(null);
  const [history, setHistory] = useState<StaffEmploymentHistory[]>([]);
  const [docs, setDocs] = useState<StaffDocumentRecord[]>([]);
  const [cards, setCards] = useState<StaffIdCard[]>([]);
  const [reqs, setReqs] = useState<StaffChangeRequest[]>([]);
  const [canSensitive, setCanSensitive] = useState(false);
  const [rejectId, setRejectId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getStaffProfile(hospitalId, directoryId, { canSeeSensitive: canManage });
      setStaff(res.staff);
      setHistory(res.history);
      setDocs(res.documents);
      setCards(res.idCards);
      setReqs(res.changeRequests);
      setCanSensitive(res.canSeeSensitive);
    } catch (e) {
      setMsg({ kind: 'err', text: e instanceof Error ? e.message : 'Failed to load profile.' });
    } finally {
      setLoading(false);
    }
  }, [hospitalId, directoryId, canManage]);

  useEffect(() => { void load(); }, [load]);

  if (loading) return <p className="py-12 text-center text-xs text-[#6b6485]">Loading staff profile…</p>;
  if (!staff) return <p className="py-12 text-center text-xs text-red-600">Staff record not found.</p>;

  const role = config.roles?.templates?.find((r) => r.id === staff.hospital_role_id);
  const roleName = role?.name ?? staff.hospital_role_id;
  const statusMeta = STATUS_META[staff.status] ?? STATUS_META.draft;
  const lic = getLicenceHealth(staff.licence_expiry_date);
  const activeCard = cards[0] ?? null;
  const inheritedModules = catalogue.filter((m) => role?.assignedModules?.includes(m.id) || role?.modulePermissions?.[m.id]?.view || (staff.hospital_role_id === 'hospital_admin' && m.is_core));

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="rounded-2xl border border-[#e7e3f3] bg-white p-5 shadow-sm">
        <button type="button" onClick={onBack} className="mb-3 inline-flex items-center gap-1 text-xs font-medium text-[#5d5878] hover:text-[#582BE8]">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Staff
        </button>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="h-16 w-16 shrink-0 overflow-hidden rounded-2xl border border-[#ddd5fa] bg-[#f4f1fd]">
              {staff.photo_url ? (
                <img src={staff.photo_url} alt={staff.full_name} className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full items-center justify-center text-lg font-bold text-[#582BE8]">{staff.full_name.slice(0, 2).toUpperCase()}</div>
              )}
            </div>
            <div>
              <h2 className="text-xl font-bold text-[#16132b]">{staff.full_name}</h2>
              {staff.full_name_amharic && <p className="text-xs font-medium text-[#582BE8]">{staff.full_name_amharic}</p>}
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#6b6485]">
                <span className="font-mono font-semibold text-[#16132b]">{staff.staff_code || 'No ID'}</span>
                <span>· {roleName}</span>
                <span>· {staff.department_id || 'Unassigned'}</span>
                <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${statusMeta.cls}`}>
                  <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dot}`} /> {statusMeta.label}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {canManage && (
              <button type="button" onClick={() => onEdit(staff)} className="inline-flex items-center gap-1.5 rounded-xl border border-[#ddd5fa] bg-white px-3.5 py-2 text-xs font-semibold text-[#4620c4]">
                <Pencil className="h-3.5 w-3.5" /> Edit
              </button>
            )}
            <button type="button" onClick={() => setTab('id_card')} className="inline-flex items-center gap-1.5 rounded-xl bg-[#582BE8] px-3.5 py-2 text-xs font-semibold text-white">
              <Printer className="h-3.5 w-3.5" /> Print ID Card
            </button>
          </div>
        </div>
      </div>

      {msg && (
        <div className={`flex items-center justify-between rounded-xl border px-4 py-2.5 text-xs ${msg.kind === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-700'}`}>
          <span>{msg.text}</span>
          <button type="button" onClick={() => setMsg(null)}><X className="h-3.5 w-3.5" /></button>
        </div>
      )}

      {/* 7 Tabs */}
      <div className="flex flex-wrap gap-1 rounded-2xl border border-[#e7e3f3] bg-white p-1.5 text-xs font-semibold shadow-sm">
        {[
          { id: 'overview', label: 'Overview' },
          { id: 'employment', label: 'Employment' },
          { id: 'professional', label: 'Professional' },
          { id: 'documents', label: 'Documents' },
          { id: 'access', label: 'Access' },
          { id: 'id_card', label: 'ID Card' },
          { id: 'activity', label: 'Activity' },
        ].map((t) => (
          <button key={t.id} type="button" onClick={() => setTab(t.id as Tab)} className={`rounded-xl px-3.5 py-2 transition ${tab === t.id ? 'bg-[#582BE8] text-white' : 'text-[#5d5878] hover:bg-[#f4f1fd]'}`}>
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div className="rounded-2xl border border-[#e7e3f3] bg-white p-5 text-xs shadow-sm">
        {tab === 'overview' && (
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div><dt className="text-[#6b6485]">Full Name</dt><dd className="font-semibold text-[#16132b]">{staff.full_name}</dd></div>
            <div><dt className="text-[#6b6485]">Amharic Name</dt><dd className="font-semibold text-[#16132b]">{staff.full_name_amharic || '—'}</dd></div>
            <div><dt className="text-[#6b6485]">Sex / DOB</dt><dd className="font-semibold text-[#16132b]">{staff.sex || '—'} · {staff.date_of_birth || '—'}</dd></div>
            <div><dt className="text-[#6b6485]">Phone</dt><dd className="font-semibold text-[#16132b]">{staff.phone || '—'}</dd></div>
            <div><dt className="text-[#6b6485]">Email</dt><dd className="font-semibold text-[#16132b]">{staff.email || '—'}</dd></div>
            <div><dt className="text-[#6b6485]">Emergency Contact</dt><dd className="font-semibold text-[#16132b]">{staff.emergency_contact_name || '—'} {staff.emergency_contact_relation ? `(${staff.emergency_contact_relation})` : ''} · {staff.emergency_contact_phone || '—'}</dd></div>
            {canSensitive ? (
              <>
                <div><dt className="text-[#6b6485]">National ID (Fayda) / Passport</dt><dd className="font-mono font-semibold text-[#16132b]">{staff.national_id || '—'}</dd></div>
                <div className="sm:col-span-2"><dt className="text-[#6b6485]">Home Address</dt><dd className="font-semibold text-[#16132b]">{staff.home_address || '—'}</dd></div>
              </>
            ) : (
              <div className="sm:col-span-3 rounded-xl bg-slate-50 px-3 py-2 text-[#6b6485]">
                Sensitive details (National ID, home address, documents) are hidden — visible only to Hospital Admin or HR.
              </div>
            )}
          </dl>
        )}

        {tab === 'employment' && (
          <div className="space-y-4">
            <dl className="grid gap-3 sm:grid-cols-3">
              <div><dt className="text-[#6b6485]">Job Title</dt><dd className="font-semibold text-[#16132b]">{staff.job_title || roleName}</dd></div>
              <div><dt className="text-[#6b6485]">Department</dt><dd className="font-semibold text-[#16132b]">{staff.department_id || '—'}</dd></div>
              <div><dt className="text-[#6b6485]">Employment Type</dt><dd className="font-semibold capitalize text-[#16132b]">{staff.employment_type?.replace('_', ' ') || 'Permanent'}</dd></div>
              <div><dt className="text-[#6b6485]">Start Date</dt><dd className="font-semibold text-[#16132b]">{staff.start_date || '—'}</dd></div>
              <div><dt className="text-[#6b6485]">Contract End</dt><dd className="font-semibold text-[#16132b]">{staff.contract_end_date || '—'}</dd></div>
              <div><dt className="text-[#6b6485]">Supervisor</dt><dd className="font-semibold text-[#16132b]">{staff.supervisor_name || '—'}</dd></div>
            </dl>
            <div className="border-t border-[#efecf7] pt-3">
              <p className="mb-2 font-semibold text-[#16132b]">Role & Department History</p>
              {history.map((h) => (
                <div key={h.id} className="mb-1.5 rounded-lg bg-[#faf9fd] px-3 py-2">
                  <p className="font-semibold text-[#16132b]">{h.summary}</p>
                  {h.reason && <p className="text-[#5d5878]">Reason: {h.reason}</p>}
                  <p className="text-[10px] text-[#7c7696]">{h.actor_name} · {new Date(h.created_at).toLocaleString()}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'professional' && (
          <dl className="grid gap-4 sm:grid-cols-3">
            <div><dt className="text-[#6b6485]">Profession</dt><dd className="font-semibold text-[#16132b]">{staff.profession || '—'}</dd></div>
            <div><dt className="text-[#6b6485]">Specialty</dt><dd className="font-semibold text-[#16132b]">{staff.specialty || '—'}</dd></div>
            <div><dt className="text-[#6b6485]">Licence Number</dt><dd className="font-mono font-semibold text-[#16132b]">{staff.licence_number || '—'}</dd></div>
            <div><dt className="text-[#6b6485]">Issuing Authority</dt><dd className="font-semibold text-[#16132b]">{staff.licence_authority || '—'}</dd></div>
            <div><dt className="text-[#6b6485]">Licence Expiry</dt><dd className={`font-semibold ${lic.state === 'expired' || lic.state === 'expiring_7' ? 'text-red-600' : 'text-[#16132b]'}`}>{lic.label}</dd></div>
            <div><dt className="text-[#6b6485]">Qualification</dt><dd className="font-semibold text-[#16132b]">{staff.highest_qualification || '—'} ({staff.institution || '—'})</dd></div>
          </dl>
        )}

        {tab === 'documents' && (
          !canSensitive ? (
            <p className="text-[#6b6485]">Documents are restricted to Hospital Admin and HR.</p>
          ) : (
            <div className="space-y-3">
              {canManage && (
                <div className="flex flex-wrap gap-2">
                  {DOC_TYPE_LABELS.map((dt) => (
                    <label key={dt.type} className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#ddd5fa] bg-[#faf9fd] px-2.5 py-1.5 text-[11px] font-semibold text-[#4620c4]">
                      <Upload className="h-3 w-3" /> {dt.label}
                      <input
                        type="file"
                        accept=".pdf,image/jpeg,image/png"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          try {
                            const path = await uploadPrivateStaffFile(hospitalId, 'docs', file);
                            await recordStaffDocument(hospitalId, staff.id, { docType: dt.type as DocType, fileName: file.name, mimeType: file.type, sizeBytes: file.size, storagePath: path });
                            setMsg({ kind: 'ok', text: `Uploaded ${dt.label} (previous version preserved).` });
                            await load();
                          } catch (err) {
                            setMsg({ kind: 'err', text: err instanceof Error ? err.message : 'Upload failed.' });
                          }
                        }}
                      />
                    </label>
                  ))}
                </div>
              )}
              {docs.length === 0 ? <p className="text-[#6b6485]">No documents uploaded yet.</p> : docs.map((d) => (
                <div key={d.id} className="rounded-xl border border-[#e7e3f3] bg-[#faf9fd] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <FileText className="h-4 w-4 text-[#582BE8]" />
                      <div>
                        <p className="font-semibold text-[#16132b]">{d.file_name} <span className="text-[10px] text-[#7c7696]">({d.doc_type} · v{d.version}{d.is_current ? '' : ' — replaced'})</span></p>
                        <p className="text-[10px] text-[#6b6485]">Status: <strong className="uppercase">{d.status}</strong>{d.reject_reason ? ` — ${d.reject_reason}` : ''}</p>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {d.signed_url && <a href={d.signed_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-[#ddd5fa] bg-white px-2.5 py-1 text-[11px] font-medium text-[#4620c4]"><Download className="h-3 w-3" /> View</a>}
                      {canManage && d.is_current && d.status !== 'verified' && (
                        <>
                          <button type="button" onClick={async () => { await reviewStaffDocument(hospitalId, d.id, 'verified'); setMsg({ kind: 'ok', text: 'Document verified.' }); await load(); }} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white"><Check className="h-3 w-3" /> Verify</button>
                          <button type="button" onClick={() => setRejectId(d.id)} className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700">Reject</button>
                        </>
                      )}
                    </div>
                  </div>
                  {rejectId === d.id && (
                    <div className="mt-2 flex gap-2">
                      <input value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} placeholder="Rejection reason required" className="flex-1 rounded-lg border border-red-200 bg-white px-2.5 py-1" />
                      <button type="button" disabled={!rejectReason.trim()} onClick={async () => { await reviewStaffDocument(hospitalId, d.id, 'rejected', rejectReason); setRejectId(null); setRejectReason(''); await load(); }} className="rounded-lg bg-red-600 px-3 py-1 font-semibold text-white">Submit</button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )
        )}

        {tab === 'access' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#ddd5fa] bg-[#f4f1fd] p-4">
              <div>
                <p className="font-semibold text-[#4620c4]">Role: {roleName}</p>
                <p className="mt-1 text-[11px] text-[#3b3556]">Last login: {staff.last_login_at ? new Date(staff.last_login_at).toLocaleString() : 'Never logged in'}</p>
              </div>
              {canManage && staff.user_id && (
                <button
                  type="button"
                  onClick={async () => {
                    await signOutEverywhere(hospitalId, staff.id);
                    setMsg({ kind: 'ok', text: 'Active sessions signed out everywhere.' });
                    await load();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3 py-1.5 font-semibold text-red-700"
                >
                  <LogOut className="h-3.5 w-3.5" /> Sign Out Everywhere
                </button>
              )}
            </div>
            <div>
              <p className="mb-2 font-semibold text-[#16132b]">Modules inherited from role</p>
              <div className="flex flex-wrap gap-1.5">
                {inheritedModules.map((m) => <span key={m.id} className="rounded-full border border-[#ddd5fa] bg-[#faf9fd] px-2.5 py-1 text-[11px] font-medium text-[#4620c4]">{m.name}</span>)}
              </div>
            </div>
            {reqs.length > 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
                <p className="font-semibold text-amber-900 flex items-center gap-1.5"><ShieldAlert className="h-4 w-4" /> Pending verification change requests</p>
                {reqs.map((r) => <p key={r.id} className="mt-1 text-amber-800">{r.field_group}: {r.reason} ({r.status})</p>)}
              </div>
            )}
          </div>
        )}

        {tab === 'id_card' && (
          <div className="space-y-4">
            {!activeCard ? (
              <div className="py-8 text-center">
                <CreditCard className="mx-auto h-10 w-10 text-[#b4a8e8]" />
                <p className="mt-2 font-semibold text-[#16132b]">No hospital ID card issued yet</p>
                {canManage && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await issueStaffIdCard(hospitalId, staff.id);
                        setMsg({ kind: 'ok', text: 'Hospital ID card issued with QR verification.' });
                        await load();
                      } catch (err) {
                        setMsg({ kind: 'err', text: err instanceof Error ? err.message : 'Failed to issue card.' });
                      } finally { setBusy(false); }
                    }}
                    className="mt-3 rounded-xl bg-[#582BE8] px-4 py-2 font-semibold text-white"
                  >
                    Issue Hospital ID Card
                  </button>
                )}
              </div>
            ) : (
              <IdCardPreview
                staff={staff}
                card={activeCard}
                hospitalName={hospitalName}
                hospitalPhone={hospitalPhone}
                hospitalAddress={hospitalAddress}
                roleName={roleName}
                logoUrl={liveLogoUrl}
                brandColor={liveBrandColor}
                busy={busy}
                onAction={canManage ? async (cardAct, reason) => {
                  setBusy(true);
                  try {
                    await staffIdCardAction(hospitalId, activeCard.id, cardAct, reason);
                    setMsg({ kind: 'ok', text: `ID card action (${cardAct}) completed.` });
                    await load();
                  } catch (err) {
                    setMsg({ kind: 'err', text: err instanceof Error ? err.message : 'Action failed.' });
                  } finally { setBusy(false); }
                } : undefined}
              />
            )}
          </div>
        )}

        {tab === 'activity' && (
          <div className="space-y-2">
            {history.map((h) => (
              <div key={h.id} className="rounded-xl bg-[#faf9fd] px-4 py-2.5">
                <p className="font-semibold text-[#16132b]">{h.summary}</p>
                {h.reason && <p className="text-[#5d5878]">Reason: {h.reason}</p>}
                <p className="text-[10px] text-[#7c7696]">{h.event_type} · {h.actor_name} · {new Date(h.created_at).toLocaleString()}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
