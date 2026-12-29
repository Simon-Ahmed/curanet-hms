import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { CURANET_BRAND } from '../lib/brand';
import { fetchPublicHospitalBranding } from '../settings/settingsApi';

interface PreviewInfo {
  hospitalName: string;
  fullName: string;
  email: string;
  roleName: string;
  expiresAt: string;
}

const TOKEN_PATTERN = /^[0-9a-f]{64}$/i;

export default function StaffActivatePage() {
  const navigate = useNavigate();
  const [token, setToken] = useState('');
  const [loading, setLoading] = useState(true);
  const [preview, setPreview] = useState<PreviewInfo | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [liveBrand, setLiveBrand] = useState<{ hospital_name: string; logo_url: string; brand_color: string } | null>(null);

  useEffect(() => {
    void fetchPublicHospitalBranding().then((b) => { if (b) setLiveBrand(b); });
    const hash = window.location.hash.replace(/^#/, '');
    const t =
      new URLSearchParams(hash).get('token') ??
      new URLSearchParams(window.location.search).get('token') ??
      '';
    if (t) {
      window.history.replaceState(null, '', window.location.pathname);
    }
    if (!t || !TOKEN_PATTERN.test(t)) {
      setError('This invitation link is incomplete or invalid. Ask your hospital administrator to resend it.');
      setLoading(false);
      return;
    }
    setToken(t);

    supabase.functions
      .invoke('staff-admin', { body: { action: 'preview_staff_invite', token: t } })
      .then(async ({ data, error: fnErr }) => {
        if (fnErr) {
          let msg = 'This invitation link is no longer valid.';
          const ctx = (fnErr as { context?: Response }).context;
          if (ctx && typeof ctx.json === 'function') {
            try {
              const p = (await ctx.json()) as { error?: { message?: string } };
              if (p?.error?.message) msg = p.error.message;
            } catch {
              // ignore
            }
          }
          setError(msg);
          setLoading(false);
          return;
        }
        setPreview((data as { preview: PreviewInfo }).preview);
        setLoading(false);
      });
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!preview) return;
    setError(null);
    if (password.length < 8) {
      setError('Create a password with at least 8 characters.');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    const { error: fnErr } = await supabase.functions.invoke('staff-admin', {
      body: { action: 'redeem_staff_invite', token, password },
    });

    if (fnErr) {
      let msg = fnErr.message;
      const ctx = (fnErr as { context?: Response }).context;
      if (ctx && typeof ctx.json === 'function') {
        try {
          const p = (await ctx.json()) as { error?: { message?: string } };
          if (p?.error?.message) msg = p.error.message;
        } catch {
          // ignore
        }
      }
      setError(msg);
      setSubmitting(false);
      return;
    }

    const { error: signInErr } = await supabase.auth.signInWithPassword({
      email: preview.email,
      password,
    });
    if (!signInErr) {
      try {
        await supabase.rpc('sync_my_last_login');
      } catch {
        // HmsApp also syncs on mount
      }
    }
    setSubmitting(false);
    if (signInErr) {
      navigate('/login', { replace: true });
      return;
    }
    navigate('/hms', { replace: true });
  };

  return (
    <div className="relative flex min-h-screen overflow-hidden bg-[#120d2b]">
      <img
        src={CURANET_BRAND.heroBg}
        alt=""
        className="absolute inset-0 h-full w-full object-cover object-center"
      />
      <div className="absolute inset-0 bg-gradient-to-br from-[#120d2b]/88 via-[#1e1448]/74 to-[#120d2b]/80" />

      <div className="relative z-10 mx-auto flex w-full max-w-6xl flex-col justify-between px-6 py-8 lg:flex-row lg:items-center lg:gap-16 lg:px-12 lg:py-12">
        <div className="flex flex-col justify-between lg:min-h-[460px] lg:max-w-lg">
          <div className="flex items-center gap-4">
            <img
              src={liveBrand?.logo_url || CURANET_BRAND.logoMark}
              alt={preview?.hospitalName || liveBrand?.hospital_name || 'CuraNet'}
              className="h-14 w-14 rounded-2xl bg-white object-contain p-2 shadow-xl"
            />
            <div>
              <p className="text-2xl font-bold tracking-tight text-white">
                {preview?.hospitalName || liveBrand?.hospital_name || <>Cura<span className="text-[#c4b5fd]">Net</span></>}
              </p>
              <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-white/70">
                {preview?.hospitalName || liveBrand?.hospital_name ? 'Powered by CuraNet' : 'Hospital Portal'}
              </p>
            </div>
          </div>

          <div className="mt-10 lg:mt-0">
            <h1 className="text-3xl font-semibold leading-tight text-white sm:text-4xl">
              {preview ? `Welcome to ${preview.hospitalName}.` : 'Activate your account.'}
            </h1>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-white/75">
              Your hospital and role are pre-assigned by your administrator. Create your password to begin.
            </p>
          </div>

          <div className="mt-8 hidden items-center gap-2 text-xs text-white/60 lg:flex">
            <ShieldCheck className="h-4 w-4 text-[#c4b5fd]" />
            <span>Private single-use link · Expires in 7 days</span>
          </div>
        </div>

        <div className="mt-8 w-full max-w-[430px] overflow-hidden rounded-2xl border border-white/25 bg-white shadow-2xl lg:mt-0">
          <div className="bg-gradient-to-br from-[#582BE8] via-[#4c24d0] to-[#341891] px-8 py-6 text-white">
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#ddd6fe]">
              Staff Invitation
            </p>
            <h2 className="mt-1 text-2xl font-semibold">
              {loading ? 'Checking link…' : preview ? 'Create your password' : 'Link unavailable'}
            </h2>
          </div>

          <div className="px-8 py-7">
            {loading ? (
              <div className="flex flex-col items-center gap-3 py-10">
                <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#582BE8] border-t-transparent" />
                <p className="text-xs text-[#6d6788]">Verifying your invitation…</p>
              </div>
            ) : !preview ? (
              <div className="space-y-4">
                <p className="text-sm text-[#4b4663]">{error}</p>
                <button
                  type="button"
                  onClick={() => navigate('/login')}
                  className="w-full rounded-xl bg-[#582BE8] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#4620C4]"
                >
                  Go to sign in
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {/* Locked pre-assigned identity */}
                <div className="grid gap-2 rounded-xl border border-[#e7e3f3] bg-[#faf9fd] p-3.5 text-xs">
                  <div className="flex justify-between gap-2">
                    <span className="text-[#7c7696]">Hospital</span>
                    <span className="font-semibold text-[#16132b]">{preview.hospitalName}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#7c7696]">Assigned role</span>
                    <span className="rounded-full bg-[#f4f1fd] px-2 py-0.5 font-semibold text-[#4620c4]">{preview.roleName}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#7c7696]">Email</span>
                    <span className="truncate font-medium text-[#16132b]">{preview.email}</span>
                  </div>
                </div>

                {error && (
                  <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                    {error}
                  </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-4">
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-[#3b3556]">Password</label>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8c86a8]" />
                      <input
                        type={show ? 'text' : 'password'}
                        required
                        minLength={8}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="At least 8 characters"
                        className="w-full rounded-xl border border-[#e0dbf0] bg-[#faf9fd] py-2.5 pl-10 pr-11 text-sm outline-none focus:border-[#582BE8] focus:bg-white focus:ring-4 focus:ring-[#582BE8]/12"
                      />
                      <button
                        type="button"
                        onClick={() => setShow((v) => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-[#8c86a8]"
                      >
                        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-[#3b3556]">Confirm password</label>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8c86a8]" />
                      <input
                        type={show ? 'text' : 'password'}
                        required
                        minLength={8}
                        value={confirm}
                        onChange={(e) => setConfirm(e.target.value)}
                        placeholder="Re-enter password"
                        className="w-full rounded-xl border border-[#e0dbf0] bg-[#faf9fd] py-2.5 pl-10 pr-4 text-sm outline-none focus:border-[#582BE8] focus:bg-white focus:ring-4 focus:ring-[#582BE8]/12"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#582BE8] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#4620C4] disabled:opacity-60"
                  >
                    {submitting ? 'Activating…' : 'Create password & enter workspace'}
                    {!submitting && <ArrowRight className="h-4 w-4" />}
                  </button>
                </form>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
