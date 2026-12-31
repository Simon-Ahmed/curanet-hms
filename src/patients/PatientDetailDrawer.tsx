import { useEffect, useState } from 'react';
import {
  Activity,
  Baby,
  Copy,
  KeyRound,
  Link2,
  Lock,
  Mail,
  MessageSquare,
  Pencil,
  Printer,
  ShieldAlert,
  Stethoscope,
  Unlink,
  UserX,
  X,
} from 'lucide-react';
import {
  deactivatePatientRecord,
  loadPatientMedicalSummary,
  logPatientView,
  proposePatientLink,
  sendActivationCode,
  sendPatientInvite,
  updatePatientDetails,
  type PatientMedicalSummary,
} from './patientsApi';
import {
  APP_STATUS_META,
  PAYER_LABELS,
  validateFaydaFin,
  validateOptionalEmail,
  type PatientInviteResult,
  type PatientRecordM6,
  type PayerType,
} from './types';

interface Props {
  hospitalId: string;
  patient: PatientRecordM6;
  canEdit: boolean;
  canVerifyApp: boolean;
  canDeactivate: boolean;
  canViewMedicalInfo: boolean;
  onClose: () => void;
  onOpenClinical?: () => void;
  onPrintCard: (pt: PatientRecordM6) => void;
  onRequestUnlink: (pt: PatientRecordM6) => void;
  onRequestDeceased: (pt: PatientRecordM6) => void;
  onRegisterNewborn: (pt: PatientRecordM6) => void;
  onUpdated: (msg: string) => void;
  onSyncError: (msg: string, retryFn: () => void) => void;
}

export default function PatientDetailDrawer({
  hospitalId,
  patient,
  canEdit,
  canVerifyApp,
  canDeactivate,
  canViewMedicalInfo,
  onClose,
  onOpenClinical,
  onPrintCard,
  onRequestUnlink,
  onRequestDeceased,
  onRegisterNewborn,
  onUpdated,
  onSyncError,
}: Props) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [localErr, setLocalErr] = useState('');

  // Edit fields
  const [firstName, setFirstName] = useState(patient.first_name);
  const [fatherName, setFatherName] = useState(patient.father_name);
  const [grandfatherName, setGrandfatherName] = useState(patient.grandfather_name);
  const [birthDate, setBirthDate] = useState(patient.birth_date ?? '');
  const [sex, setSex] = useState<'Female' | 'Male'>(patient.sex);
  const [phone, setPhone] = useState(patient.phone);
  const [email, setEmail] = useState(patient.email ?? '');
  const [region, setRegion] = useState(patient.region);
  const [woreda, setWoreda] = useState(patient.woreda);
  const [faydaFin, setFaydaFin] = useState(patient.fayda_fin ?? '');
  const [payerType, setPayerType] = useState<PayerType>(patient.payer_type);
  const [payerNumber, setPayerNumber] = useState(patient.payer_number);

  // One-time activation code & Email/Amharic SMS invite display
  const [issuedCode, setIssuedCode] = useState<{ code: string; expiresAt: string; note: string } | null>(null);
  const [inviteInfo, setInviteInfo] = useState<PatientInviteResult | null>(null);
  const [proposeFin, setProposeFin] = useState('');
  const [deactivateOpen, setDeactivateOpen] = useState(false);
  const [deactivateReason, setDeactivateReason] = useState('');

  // Protected medical info placeholder (ONLY queried when authorized!)
  const [medLoading, setMedLoading] = useState(false);
  const [medSummary, setMedSummary] = useState<PatientMedicalSummary | null>(null);

  useEffect(() => {
    void logPatientView(hospitalId, patient.id);
    if (!canViewMedicalInfo) {
      setMedSummary({ locked: true, allergies: [], vitals: [], history: [], notes: [] });
      return;
    }
    setMedLoading(true);
    void loadPatientMedicalSummary(hospitalId, patient.id)
      .then((res) => setMedSummary(res))
      .catch(() => setMedSummary({ locked: true, allergies: [], vitals: [], history: [], notes: [] }))
      .finally(() => setMedLoading(false));
  }, [canViewMedicalInfo, hospitalId, patient.id]);

  const appMeta = APP_STATUS_META[patient.app_status] ?? APP_STATUS_META.not_linked;

  const handleSaveEdit = async () => {
    setLocalErr('');
    const finCheck = validateFaydaFin(faydaFin);
    if (!finCheck.valid) {
      setLocalErr(finCheck.error ?? 'Invalid Fayda FIN.');
      return;
    }
    const emailCheck = validateOptionalEmail(email);
    if (!emailCheck.valid) {
      setLocalErr(emailCheck.error ?? 'Invalid email address.');
      return;
    }
    setBusy(true);
    try {
      await updatePatientDetails(hospitalId, patient.id, {
        firstName, fatherName, grandfatherName, birthDate: birthDate || null,
        sex, phone, email: email.trim().toLowerCase(), region, woreda, faydaFin: faydaFin || null, payerType, payerNumber,
      });
      setEditing(false);
      onUpdated(`Updated ${patient.mrn}. App card synced with hospital's version.`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Update failed.';
      setLocalErr(msg);
      onSyncError(msg, () => void handleSaveEdit());
    } finally {
      setBusy(false);
    }
  };

  const handleSendAppInvite = async () => {
    setLocalErr('');
    setBusy(true);
    try {
      const res = await sendPatientInvite(hospitalId, patient.id, {
        email: email.trim().toLowerCase() || patient.email || undefined,
        phone: phone.trim() || patient.phone || undefined,
        includeActivationCode: patient.app_status !== 'linked',
      });
      setInviteInfo(res.invite);
      onUpdated(`Invite processed for ${patient.mrn} (Email: ${res.invite.emailStatus}, SMS: ${res.invite.smsStatus}).`);
    } catch (e) {
      setLocalErr(e instanceof Error ? e.message : 'Could not send app invite.');
    } finally {
      setBusy(false);
    }
  };

  const handleSendCode = async () => {
    setLocalErr('');
    setBusy(true);
    try {
      const res = await sendActivationCode(hospitalId, patient.id, phone || patient.phone);
      setIssuedCode({ code: res.code, expiresAt: res.expiresAt, note: res.note });
      onUpdated(`Activation code issued for ${patient.mrn} (expires in 48h, single-use, hashed).`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Could not issue activation code.';
      setLocalErr(msg);
      onSyncError(msg, () => void handleSendCode());
    } finally {
      setBusy(false);
    }
  };

  const handleProposeLink = async () => {
    setLocalErr('');
    if (!/^\d{12}$/.test(proposeFin.trim())) {
      setLocalErr('Enter a verified 12-digit Fayda FIN — never link by phone alone.');
      return;
    }
    setBusy(true);
    try {
      await proposePatientLink(hospitalId, patient.id, proposeFin.trim());
      setProposeFin('');
      onUpdated(`Invitation sent. Patient must tap Accept in their CuraNet app.`);
    } catch (e) {
      setLocalErr(e instanceof Error ? e.message : 'Could not propose link.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeactivate = async () => {
    if (deactivateReason.trim().length < 5) {
      setLocalErr('Provide a deactivation reason (at least 5 characters).');
      return;
    }
    setBusy(true);
    try {
      await deactivatePatientRecord(hospitalId, patient.id, deactivateReason.trim());
      setDeactivateOpen(false);
      onUpdated(`Deactivated ${patient.mrn}. History is preserved per retention law.`);
      onClose();
    } catch (e) {
      setLocalErr(e instanceof Error ? e.message : 'Deactivation failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40">
      <div className="flex h-full w-full max-w-lg flex-col bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] px-5 py-4">
          <div>
            <p className="font-mono text-xs font-bold text-[#582BE8]">{patient.mrn}</p>
            <h3 className="text-base font-bold text-[#16132b]">{patient.full_name}</h3>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-[#64748B] hover:bg-[#F1F5F9]">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex rounded-full border px-2.5 py-0.5 font-semibold" style={{ color: appMeta.color, backgroundColor: appMeta.bg, borderColor: appMeta.border }}>
              {appMeta.label}
            </span>
            <span className="rounded-full bg-[#F1F5F9] px-2.5 py-0.5 font-semibold capitalize text-[#334155]">
              Record: {patient.status}
            </span>
            {!patient.details_verified && (
              <span className="rounded-full bg-[#FFF7ED] px-2.5 py-0.5 font-semibold text-[#C2410C]">Unverified</span>
            )}
          </div>

          {localErr && (
            <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-[#DC2626]">{localErr}</div>
          )}

          {issuedCode && (
            <div className="space-y-1.5 rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] p-3">
              <p className="font-bold text-[#1D4ED8]">One-time activation code (give to patient now)</p>
              <div className="flex items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 font-mono text-base font-bold tracking-widest text-[#16132b]">
                <span>{issuedCode.code}</span>
                <button
                  type="button"
                  onClick={() => void navigator.clipboard?.writeText(issuedCode.code)}
                  className="inline-flex items-center gap-1 rounded bg-[#EEECFE] px-2 py-1 text-[11px] font-semibold text-[#582BE8]"
                >
                  <Copy className="h-3 w-3" /> Copy
                </button>
              </div>
              <p className="text-[11px] text-[#475569]">{issuedCode.note} Expires {new Date(issuedCode.expiresAt).toLocaleString()}.</p>
            </div>
          )}

          {inviteInfo && (
            <div className="space-y-2 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] p-3 text-[11px]">
              <div className="flex flex-wrap gap-2 font-semibold">
                <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[#1E293B]">
                  <Mail className="h-3 w-3" /> Email: {inviteInfo.emailStatus}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[#1E293B]">
                  <MessageSquare className="h-3 w-3 text-[#15803D]" /> SMS: {inviteInfo.smsStatus}
                </span>
              </div>
              {inviteInfo.smsMessage && <p className="text-[#C2410C]">{inviteInfo.smsMessage}</p>}
              {inviteInfo.activationCode && (
                <p className="font-mono font-bold text-[#1D4ED8]">One-time code: {inviteInfo.activationCode}</p>
              )}
              <div className="rounded-lg border border-[#E2E8F0] bg-white p-2 text-[#1E293B]">{inviteInfo.amharicSmsText}</div>
              <button
                type="button"
                onClick={() => void navigator.clipboard?.writeText(inviteInfo.amharicSmsText)}
                className="inline-flex items-center gap-1 rounded-lg bg-[#582BE8] px-2.5 py-1 font-semibold text-white"
              >
                <Copy className="h-3 w-3" /> Copy Amharic SMS
              </button>
            </div>
          )}

          {/* Action toolbar */}
          <div className="flex flex-wrap gap-2">
            {canEdit && patient.status !== 'merged' && (
              <button type="button" onClick={() => setEditing((v) => !v)} className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8F0] px-3 py-1.5 font-semibold text-[#1E293B]">
                <Pencil className="h-3.5 w-3.5" /> {editing ? 'Cancel edit' : 'Edit'}
              </button>
            )}
            <button type="button" onClick={() => onPrintCard(patient)} className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8F0] px-3 py-1.5 font-semibold text-[#1E293B]">
              <Printer className="h-3.5 w-3.5" /> Print card
            </button>
            {canVerifyApp && patient.status !== 'merged' && patient.status !== 'deceased' && (
              <button type="button" disabled={busy} onClick={() => void handleSendAppInvite()} className="inline-flex items-center gap-1.5 rounded-xl bg-[#15803D] px-3 py-1.5 font-semibold text-white">
                <Mail className="h-3.5 w-3.5" /> Send App Invite (Email &amp; SMS)
              </button>
            )}
            {canVerifyApp && patient.app_status !== 'linked' && patient.status !== 'merged' && patient.status !== 'deceased' && (
              <button type="button" disabled={busy} onClick={() => void handleSendCode()} className="inline-flex items-center gap-1.5 rounded-xl bg-[#582BE8] px-3 py-1.5 font-semibold text-white">
                <KeyRound className="h-3.5 w-3.5" /> {patient.app_status === 'invited' ? 'Resend code' : 'Send code'}
              </button>
            )}
            {canVerifyApp && patient.app_status === 'linked' && (
              <button type="button" onClick={() => onRequestUnlink(patient)} className="inline-flex items-center gap-1.5 rounded-xl border border-[#FED7AA] px-3 py-1.5 font-semibold text-[#C2410C]">
                <Unlink className="h-3.5 w-3.5" /> Unlink
              </button>
            )}
            {canEdit && patient.sex === 'Female' && patient.status !== 'merged' && patient.status !== 'deceased' && (
              <button type="button" onClick={() => onRegisterNewborn(patient)} className="inline-flex items-center gap-1.5 rounded-xl border border-[#BFDBFE] px-3 py-1.5 font-semibold text-[#1D4ED8]">
                <Baby className="h-3.5 w-3.5" /> Add newborn
              </button>
            )}
            {canDeactivate && patient.status !== 'deactivated' && patient.status !== 'merged' && (
              <button type="button" onClick={() => setDeactivateOpen(true)} className="inline-flex items-center gap-1.5 rounded-xl border border-[#CBD5E1] px-3 py-1.5 font-semibold text-[#64748B]">
                <UserX className="h-3.5 w-3.5" /> Deactivate
              </button>
            )}
            {canDeactivate && patient.status !== 'deceased' && patient.status !== 'merged' && (
              <button type="button" onClick={() => onRequestDeceased(patient)} className="inline-flex items-center gap-1.5 rounded-xl border border-[#FECACA] px-3 py-1.5 font-semibold text-[#DC2626]">
                <ShieldAlert className="h-3.5 w-3.5" /> Mark deceased
              </button>
            )}
          </div>

          {editing ? (
            <div className="space-y-2.5 rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] p-3.5">
              <p className="font-bold text-[#16132b]">Edit hospital record (updates app card for this hospital)</p>
              <div className="grid grid-cols-2 gap-2">
                <input value={firstName} onChange={(e) => setFirstName(e.target.value)} placeholder="First name" className="rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5" />
                <input value={fatherName} onChange={(e) => setFatherName(e.target.value)} placeholder="Father's name" className="rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5" />
                <input value={grandfatherName} onChange={(e) => setGrandfatherName(e.target.value)} placeholder="Grandfather's name" className="rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5" />
                <select value={sex} onChange={(e) => setSex(e.target.value as 'Female' | 'Male')} className="rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5">
                  <option value="Female">Female</option>
                  <option value="Male">Male</option>
                </select>
                <input type="date" value={birthDate} onChange={(e) => setBirthDate(e.target.value)} className="rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5" />
                <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone" className="rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5" />
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email (for app invite)" className="col-span-2 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5" />
                <input value={region} onChange={(e) => setRegion(e.target.value)} placeholder="Region" className="rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5" />
                <input value={woreda} onChange={(e) => setWoreda(e.target.value)} placeholder="Woreda" className="rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5" />
                <input value={faydaFin} onChange={(e) => setFaydaFin(e.target.value.replace(/\D/g, '').slice(0, 12))} placeholder="Fayda FIN (12 digits)" className="rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5" />
                <select value={payerType} onChange={(e) => setPayerType(e.target.value as PayerType)} className="rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5">
                  {Object.entries(PAYER_LABELS).map(([k, lbl]) => <option key={k} value={k}>{lbl}</option>)}
                </select>
                <input value={payerNumber} onChange={(e) => setPayerNumber(e.target.value)} placeholder="Payer number" className="col-span-2 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5" />
              </div>
              <button type="button" disabled={busy} onClick={() => void handleSaveEdit()} className="w-full rounded-xl bg-[#582BE8] py-2 font-semibold text-white">
                {busy ? 'Saving…' : 'Save hospital changes'}
              </button>
            </div>
          ) : (
            <div className="space-y-2 rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] p-3.5">
              <div className="grid grid-cols-2 gap-y-2">
                <div><span className="text-[#64748B]">Sex / Age:</span> <strong>{patient.sex}, {patient.age_years}y</strong></div>
                <div><span className="text-[#64748B]">Birth date:</span> <strong>{patient.birth_date || 'Estimated'}</strong></div>
                <div><span className="text-[#64748B]">Phone:</span> <strong>{patient.phone || '—'}</strong></div>
                <div><span className="text-[#64748B]">Email:</span> <strong>{patient.email || '—'}</strong></div>
                <div><span className="text-[#64748B]">Fayda FIN:</span> <strong>{patient.fayda_fin || '—'}</strong></div>
                <div><span className="text-[#64748B]">Payer:</span> <strong>{PAYER_LABELS[patient.payer_type]}</strong></div>
                <div><span className="text-[#64748B]">Address:</span> <strong>{[patient.region, patient.subcity_zone, patient.woreda].filter(Boolean).join(', ') || '—'}</strong></div>
                <div><span className="text-[#64748B]">Emergency:</span> <strong>{patient.emergency_contact_phone || '—'}</strong></div>
                <div><span className="text-[#64748B]">Invite status:</span> <strong>Email: {patient.invite_email_status ?? 'none'} · SMS: {patient.invite_sms_status ?? 'none'}</strong></div>
                <div><span className="text-[#64748B]">Card prints:</span> <strong>{patient.card_printed_count}</strong></div>
              </div>
            </div>
          )}

          {/* MEDICAL INFORMATION PLACEHOLDER (strictly locked for non-clinical roles!) */}
          <div className="rounded-xl border border-[#E2E8F0] bg-white p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 font-bold text-[#16132b]">
                {!canViewMedicalInfo || medSummary?.locked ? (
                  <Lock className="h-3.5 w-3.5 text-[#64748B]" />
                ) : (
                  <Stethoscope className="h-3.5 w-3.5 text-[#582BE8]" />
                )}
                Medical Information
              </p>
              {!canViewMedicalInfo || medSummary?.locked ? (
                <span className="rounded-full bg-[#F1F5F9] px-2 py-0.5 text-[10px] font-bold text-[#64748B]">
                  Locked
                </span>
              ) : (
                <span className="rounded-full bg-[#F0FDF4] px-2 py-0.5 text-[10px] font-bold text-[#15803D]">
                  Clinical access
                </span>
              )}
            </div>

            {!canViewMedicalInfo || medSummary?.locked ? (
              <div className="rounded-lg border border-[#E2E8F0] bg-[#F8F9FD] p-3 text-[11px] leading-relaxed text-[#475569]">
                <p className="font-semibold text-[#1E293B]">Restricted clinical record</p>
                <p className="mt-0.5">
                  Allergies, vitals, diagnoses, past history, and clinical notes are locked for your role.
                  Only authorized clinical staff (Doctor, Nurse, Midwife, or roles granted clinical view permission) can open this section. Enforced in the database.
                </p>
              </div>
            ) : medLoading ? (
              <p className="text-[11px] text-[#64748B]">Loading clinical record…</p>
            ) : (
              <div className="space-y-2 text-[11px]">
                <div className="rounded-lg bg-[#F8F9FD] p-2.5">
                  <p className="font-semibold text-[#1E293B]">Allergies ({medSummary?.allergies.length ?? 0})</p>
                  {medSummary && medSummary.allergies.length > 0 ? (
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {medSummary.allergies.map((a) => (
                        <span key={a.id} className="rounded bg-[#FEF2F2] px-2 py-0.5 font-semibold text-[#DC2626]">
                          {a.substance} ({a.severity})
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-0.5 text-[#64748B]">No allergies recorded yet.</p>
                  )}
                </div>

                <div className="rounded-lg bg-[#F8F9FD] p-2.5">
                  <p className="flex items-center gap-1 font-semibold text-[#1E293B]">
                    <Activity className="h-3 w-3 text-[#582BE8]" /> Latest vitals ({medSummary?.vitals.length ?? 0})
                  </p>
                  {medSummary && medSummary.vitals.length > 0 ? (
                    <p className="mt-0.5 text-[#334155]">
                      BP {medSummary.vitals[0].bp_systolic ?? '—'}/{medSummary.vitals[0].bp_diastolic ?? '—'} · Pulse {medSummary.vitals[0].pulse_bpm ?? '—'} · Temp {medSummary.vitals[0].temp_c ?? '—'}°C · SpO₂ {medSummary.vitals[0].spo2_pct ?? '—'}%
                    </p>
                  ) : (
                    <p className="mt-0.5 text-[#64748B]">No vitals recorded yet.</p>
                  )}
                </div>

                <div className="rounded-lg bg-[#F8F9FD] p-2.5">
                  <p className="font-semibold text-[#1E293B]">History &amp; diagnoses ({medSummary?.history.length ?? 0})</p>
                  {medSummary && medSummary.history.length > 0 ? (
                    <ul className="mt-1 space-y-0.5 text-[#334155]">
                      {medSummary.history.slice(0, 3).map((h) => (
                        <li key={h.id}>• <span className="capitalize">{h.entry_type}:</span> {h.summary}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-0.5 text-[#64748B]">No past history or diagnoses recorded yet.</p>
                  )}
                </div>

                <div className="rounded-lg bg-[#F8F9FD] p-2.5">
                  <p className="font-semibold text-[#1E293B]">Clinical / nursing notes ({medSummary?.notes.length ?? 0})</p>
                  {medSummary && medSummary.notes.length > 0 ? (
                    <p className="mt-0.5 text-[#334155]">
                      “{medSummary.notes[0].content.slice(0, 120)}” — {medSummary.notes[0].signed_by_name}
                    </p>
                  ) : (
                    <p className="mt-0.5 text-[#64748B]">No clinical notes recorded yet.</p>
                  )}
                </div>

                {onOpenClinical && (
                  <button
                    type="button"
                    onClick={onOpenClinical}
                    className="w-full rounded-lg border border-[#582BE8] bg-white py-1.5 font-semibold text-[#582BE8]"
                  >
                    Open in Clinical Workspace
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Propose existing app account link (Fayda FIN ONLY — never phone alone!) */}
          {canVerifyApp && patient.app_status !== 'linked' && patient.status !== 'merged' && (
            <div className="space-y-2 rounded-xl border border-[#E2E8F0] p-3.5">
              <p className="font-bold text-[#16132b]">Already has a CuraNet app account?</p>
              <p className="text-[11px] text-[#64748B]">Enter their verified 12-digit Fayda FIN (never phone alone). The patient must tap Accept in the app.</p>
              <div className="flex gap-2">
                <input
                  value={proposeFin}
                  onChange={(e) => setProposeFin(e.target.value.replace(/\D/g, '').slice(0, 12))}
                  placeholder="12-digit Fayda FIN"
                  className="flex-1 rounded-lg border border-[#E2E8F0] px-2.5 py-1.5"
                />
                <button type="button" disabled={busy} onClick={() => void handleProposeLink()} className="inline-flex items-center gap-1 rounded-lg bg-[#15803D] px-3 py-1.5 font-semibold text-white">
                  <Link2 className="h-3.5 w-3.5" /> Invite link
                </button>
              </div>
            </div>
          )}

          {deactivateOpen && (
            <div className="space-y-2 rounded-xl border border-[#CBD5E1] bg-[#F8F9FD] p-3.5">
              <p className="font-bold text-[#16132b]">Deactivate record (history stays preserved)</p>
              <input value={deactivateReason} onChange={(e) => setDeactivateReason(e.target.value)} placeholder="Reason (required, min 5 chars)" className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5" />
              <div className="flex gap-2">
                <button type="button" onClick={() => setDeactivateOpen(false)} className="flex-1 rounded-lg border border-[#E2E8F0] bg-white py-1.5 font-semibold">Cancel</button>
                <button type="button" disabled={busy} onClick={() => void handleDeactivate()} className="flex-1 rounded-lg bg-[#64748B] py-1.5 font-semibold text-white">Confirm</button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
