import { useState } from 'react';
import { Download, FileSpreadsheet, Upload, X } from 'lucide-react';
import { bulkImportDrafts, logStaffExport } from './usersApi';
import type { StaffProfile } from './types';

export function ImportStaffModal({
  hospitalId,
  onClose,
  onImported,
}: {
  hospitalId: string;
  onClose: () => void;
  onImported: (msg: string) => void;
}) {
  const [preview, setPreview] = useState<Array<{ rowNum: number; data: Record<string, string>; error?: string }>>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const downloadTemplate = () => {
    const csv = [
      'first_name,father_name,grandfather_name,email,phone,national_id,role,job_title,department,branch,employment_type,staff_id',
      'Sara,Bekele,Tadesse,sara@hospital.et,+251911223344,ET-123456,nurse,Ward Nurse,Nursing,main,permanent,ABH-NUR-0010',
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'curanet-staff-import-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const onFile = async (file: File | null) => {
    if (!file) return;
    setErr(null);
    const text = await file.text();
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length < 2) {
      setErr('CSV file must include a header row and at least one staff row.');
      return;
    }
    const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
    const parsed = lines.slice(1).map((line, i) => {
      const cols = line.split(',').map((c) => c.trim());
      const data: Record<string, string> = {};
      headers.forEach((h, idx) => { data[h] = cols[idx] ?? ''; });
      const missing: string[] = [];
      if (!data.first_name && !data.full_name) missing.push('first_name');
      if (!data.role) missing.push('role');
      return {
        rowNum: i + 2,
        data,
        error: missing.length ? `Missing: ${missing.join(', ')}` : undefined,
      };
    });
    setPreview(parsed);
  };

  const confirmImport = async () => {
    const valid = preview.filter((p) => !p.error).map((p) => p.data);
    if (valid.length === 0) return;
    setBusy(true);
    try {
      const res = await bulkImportDrafts(hospitalId, valid);
      onImported(`Imported ${res.created} staff as Drafts (${res.failed} failed). Invites are sent separately.`);
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Import failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#16132b]/55 p-4 backdrop-blur-[2px]" onClick={onClose}>
      <div className="w-full max-w-3xl overflow-hidden rounded-2xl border border-[#e0dbf0] bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between bg-[#582BE8] px-6 py-4 text-white">
          <div className="flex items-center gap-2"><Upload className="h-4 w-4" /><h3 className="text-sm font-bold">Import Staff (Preview before saving)</h3></div>
          <button type="button" onClick={onClose}><X className="h-4 w-4" /></button>
        </div>
        <div className="max-h-[75vh] space-y-4 overflow-y-auto p-6 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-[#c9bff2] bg-[#faf9fd] p-4">
            <p className="text-[#4b4663]">Nothing is saved until you confirm. Imported rows start as <strong>Draft</strong>; invites are sent separately.</p>
            <div className="flex gap-2">
              <button type="button" onClick={downloadTemplate} className="inline-flex items-center gap-1.5 rounded-xl border border-[#ddd5fa] bg-white px-3 py-1.5 font-semibold text-[#4620c4]"><Download className="h-3.5 w-3.5" /> Template</button>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#582BE8] px-3 py-1.5 font-semibold text-white">
                <Upload className="h-3.5 w-3.5" /> Choose CSV
                <input type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => void onFile(e.target.files?.[0] ?? null)} />
              </label>
            </div>
          </div>

          {err && <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-red-700">{err}</div>}

          {preview.length > 0 && (
            <div className="overflow-x-auto rounded-xl border border-[#e7e3f3]">
              <table className="w-full text-left">
                <thead className="bg-[#faf9fd] text-[10px] uppercase text-[#7c7696]">
                  <tr><th className="p-2">Row</th><th className="p-2">Name</th><th className="p-2">Email</th><th className="p-2">Role</th><th className="p-2">Validation</th></tr>
                </thead>
                <tbody>
                  {preview.map((p) => (
                    <tr key={p.rowNum} className="border-t border-[#f2effa]">
                      <td className="p-2">{p.rowNum}</td>
                      <td className="p-2 font-medium">{p.data.first_name || p.data.full_name} {p.data.father_name}</td>
                      <td className="p-2">{p.data.email || '—'}</td>
                      <td className="p-2">{p.data.role || '—'}</td>
                      <td className="p-2">{p.error ? <span className="font-semibold text-red-600">{p.error}</span> : <span className="font-semibold text-emerald-700">Ready</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="rounded-xl border border-[#e0dbf0] px-4 py-2 font-semibold text-[#5d5878]">Cancel</button>
            <button type="button" disabled={busy || preview.filter((p) => !p.error).length === 0} onClick={() => void confirmImport()} className="rounded-xl bg-[#582BE8] px-4 py-2 font-semibold text-white disabled:opacity-50">
              {busy ? 'Importing…' : `Confirm Import (${preview.filter((p) => !p.error).length} rows)`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

const EXPORT_COLUMNS: Array<{ key: keyof StaffProfile; label: string }> = [
  { key: 'full_name', label: 'Full name' },
  { key: 'staff_code', label: 'Staff ID' },
  { key: 'hospital_role_id', label: 'Role' },
  { key: 'department_id', label: 'Department' },
  { key: 'branch_id', label: 'Branch' },
  { key: 'phone', label: 'Phone' },
  { key: 'email', label: 'Email' },
  { key: 'status', label: 'Status' },
  { key: 'employment_type', label: 'Employment type' },
  { key: 'licence_expiry_date', label: 'Licence expiry' },
];

export function ExportStaffModal({
  hospitalId,
  rows,
  onClose,
  onExported,
}: {
  hospitalId: string;
  rows: StaffProfile[];
  onClose: () => void;
  onExported: (msg: string) => void;
}) {
  const [selectedCols, setSelectedCols] = useState<Array<keyof StaffProfile>>(['full_name', 'staff_code', 'hospital_role_id', 'department_id', 'phone', 'status', 'licence_expiry_date']);
  const [format, setFormat] = useState<'excel_csv' | 'pdf'>('excel_csv');

  const runExport = async () => {
    await logStaffExport(hospitalId, format, selectedCols, rows.length);
    if (format === 'excel_csv') {
      const header = selectedCols.map((k) => EXPORT_COLUMNS.find((c) => c.key === k)?.label ?? k).join(',');
      const body = rows
        .map((r) => selectedCols.map((k) => `"${String(r[k] ?? '').replace(/"/g, '""')}"`).join(','))
        .join('\n');
      const blob = new Blob([`${header}\n${body}`], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `curanet-staff-export-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } else {
      window.print();
    }
    onExported(`Exported ${rows.length} staff rows (${format === 'excel_csv' ? 'Excel/CSV' : 'PDF'}). Logged to audit log.`);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#16132b]/55 p-4 backdrop-blur-[2px]" onClick={onClose}>
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-[#e0dbf0] bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between bg-[#582BE8] px-6 py-4 text-white">
          <div className="flex items-center gap-2"><FileSpreadsheet className="h-4 w-4" /><h3 className="text-sm font-bold">Export Staff ({rows.length} filtered rows)</h3></div>
          <button type="button" onClick={onClose}><X className="h-4 w-4" /></button>
        </div>
        <div className="space-y-4 p-6 text-xs">
          <div className="flex gap-2">
            <button type="button" onClick={() => setFormat('excel_csv')} className={`flex-1 rounded-xl border px-3 py-2 font-semibold ${format === 'excel_csv' ? 'border-[#582BE8] bg-[#f4f1fd] text-[#4620c4]' : 'border-[#e0dbf0]'}`}>Excel / CSV</button>
            <button type="button" onClick={() => setFormat('pdf')} className={`flex-1 rounded-xl border px-3 py-2 font-semibold ${format === 'pdf' ? 'border-[#582BE8] bg-[#f4f1fd] text-[#4620c4]' : 'border-[#e0dbf0]'}`}>PDF (Print)</button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {EXPORT_COLUMNS.map((c) => {
              const checked = selectedCols.includes(c.key);
              return (
                <label key={c.key} className="flex items-center gap-2 text-[#3b3556]">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => setSelectedCols((prev) => e.target.checked ? [...prev, c.key] : prev.filter((k) => k !== c.key))}
                    className="accent-[#582BE8]"
                  />
                  {c.label}
                </label>
              );
            })}
          </div>
          <p className="text-[10px] text-[#7c7696]">All exports follow your active filters and are logged to the audit trail.</p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="rounded-xl border border-[#e0dbf0] px-4 py-2 font-semibold text-[#5d5878]">Cancel</button>
            <button type="button" disabled={selectedCols.length === 0} onClick={() => void runExport()} className="rounded-xl bg-[#582BE8] px-4 py-2 font-semibold text-white">Export</button>
          </div>
        </div>
      </div>
    </div>
  );
}
