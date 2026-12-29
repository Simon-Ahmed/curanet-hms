import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ShieldAlert, ShieldCheck } from 'lucide-react';
import { CURANET_BRAND } from '../lib/brand';
import { verifyPublicStaffCard } from './usersApi';

/** Public QR check page — shows ONLY name, role, hospital, and whether card is valid. Never logs anyone in! */
export default function StaffVerifyPage() {
  const { qrToken } = useParams<{ qrToken: string }>();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<Awaited<ReturnType<typeof verifyPublicStaffCard>> | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!qrToken) return;
    void (async () => {
      try {
        setData(await verifyPublicStaffCard(qrToken));
      } catch (e) {
        setErr(e instanceof Error ? e.message : 'Verification failed.');
      } finally {
        setLoading(false);
      }
    })();
  }, [qrToken]);

  const brandColor = data?.hospital_brand_color || '#582BE8';
  const brandLogo = data?.hospital_logo_url || CURANET_BRAND.logoMark;

  return (
    <div
      className="flex min-h-screen items-center justify-center p-4"
      style={{ background: `linear-gradient(135deg, #19113d, #2b1a6e, ${brandColor})` }}
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center gap-3 bg-[#16132b] px-6 py-4 text-white">
          <img src={brandLogo} alt={data?.hospital_name || 'CuraNet'} className="h-9 w-9 rounded-xl bg-white object-contain p-1" />
          <div>
            <p className="text-sm font-bold">{data?.hospital_name || 'CuraNet'} Staff ID Verification</p>
            <p className="text-[11px] text-white/70">Public check · Read-only</p>
          </div>
        </div>

        <div className="p-6 text-center">
          {loading ? (
            <p className="py-6 text-xs text-[#6b6485]">Checking card status…</p>
          ) : err ? (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-700">{err}</div>
          ) : !data?.found ? (
            <div className="space-y-2 py-4">
              <ShieldAlert className="mx-auto h-12 w-12 text-red-600" />
              <h1 className="text-lg font-bold text-red-700">INVALID CARD</h1>
              <p className="text-xs text-[#6b6485]">{data?.reason || 'Card not found in CuraNet.'}</p>
            </div>
          ) : (
            <div className="space-y-4">
              <div
                className={`inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-sm font-bold ${
                  data.valid
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : 'border-red-200 bg-red-50 text-red-700'
                }`}
              >
                {data.valid ? <ShieldCheck className="h-5 w-5" /> : <ShieldAlert className="h-5 w-5" />}
                {data.valid ? 'VALID STAFF ID' : 'INVALID / INACTIVE'}
              </div>

              {!data.valid && data.reason && (
                <p className="text-xs font-medium text-red-700">{data.reason}</p>
              )}

              <div className="rounded-xl border border-[#e7e3f3] bg-[#faf9fd] p-4 text-left text-xs">
                <p className="text-base font-bold text-[#16132b]">{data.full_name}</p>
                {data.full_name_amharic && (
                  <p className="font-medium text-[#582BE8]">{data.full_name_amharic}</p>
                )}
                <dl className="mt-3 space-y-1.5 border-t border-[#e7e3f3] pt-3">
                  <div className="flex justify-between"><dt className="text-[#6b6485]">Hospital</dt><dd className="font-semibold text-[#16132b]">{data.hospital_name}</dd></div>
                  <div className="flex justify-between"><dt className="text-[#6b6485]">Role</dt><dd className="font-semibold text-[#16132b]">{data.role_name}</dd></div>
                  {data.department && <div className="flex justify-between"><dt className="text-[#6b6485]">Department</dt><dd className="font-semibold text-[#16132b]">{data.department}</dd></div>}
                  {data.staff_code && <div className="flex justify-between"><dt className="text-[#6b6485]">Staff ID</dt><dd className="font-mono font-semibold text-[#16132b]">{data.staff_code}</dd></div>}
                  <div className="flex justify-between"><dt className="text-[#6b6485]">Card Expires</dt><dd className="font-semibold text-[#16132b]">{data.expires_at}</dd></div>
                </dl>
              </div>
              <p className="text-[10px] text-[#8c86a8]">
                Sensitive details (phone, national ID, home address) are never displayed on verification pages.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
