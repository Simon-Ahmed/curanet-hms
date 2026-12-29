import { useEffect, useState } from 'react';
import { ArrowRight, Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { CURANET_BRAND } from '../lib/brand';
import { useAuth } from '../App';
import { fetchPublicHospitalBranding } from '../settings/settingsApi';

export default function SetPasswordPage({ onCompleted }: { onCompleted: () => void }) {
  const { user, logout } = useAuth();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [liveBrand, setLiveBrand] = useState<{ hospital_name: string; logo_url: string; brand_color: string } | null>(null);

  useEffect(() => {
    void fetchPublicHospitalBranding().then((b) => { if (b) setLiveBrand(b); });
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError('Create a password with at least 8 characters.');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }

    setBusy(true);
    try {
      const { error: updateErr } = await supabase.auth.updateUser({
        password,
        data: {
          ...(user?.user_metadata ?? {}),
          must_change_password: false,
        },
      });
      if (updateErr) {
        setError(updateErr.message);
        return;
      }

      // Mark directory record active & password changed + record authoritative last_login_at
      await Promise.allSettled([
        supabase.functions.invoke('staff-admin', {
          body: { action: 'complete_password_setup' },
        }),
        supabase.rpc('sync_my_last_login'),
      ]);

      await supabase.auth.refreshSession();
      onCompleted();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update your password.');
    } finally {
      setBusy(false);
    }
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
              alt={liveBrand?.hospital_name || 'CuraNet'}
              className="h-14 w-14 rounded-2xl bg-white object-contain p-2 shadow-xl"
            />
            <div>
              <p className="text-2xl font-bold tracking-tight text-white">
                {liveBrand?.hospital_name || <>Cura<span className="text-[#c4b5fd]">Net</span></>}
              </p>
              <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-white/70">
                {liveBrand?.hospital_name ? 'Powered by CuraNet' : 'Hospital Portal'}
              </p>
            </div>
          </div>

          <div className="mt-10 lg:mt-0">
            <h1 className="text-3xl font-semibold leading-tight text-white sm:text-4xl">
              Set your personal password.
            </h1>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-white/75">
              For security, replace your one-time password with a private password only you know.
            </p>
          </div>

          <div className="mt-8 hidden items-center gap-2 text-xs text-white/60 lg:flex">
            <ShieldCheck className="h-4 w-4 text-[#c4b5fd]" />
            <span>Signed in as {user?.email}</span>
          </div>
        </div>

        <div className="mt-8 w-full max-w-[420px] overflow-hidden rounded-2xl border border-white/25 bg-white shadow-2xl lg:mt-0">
          <div className="bg-gradient-to-br from-[#582BE8] via-[#4c24d0] to-[#341891] px-8 py-6 text-white">
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#ddd6fe]">
              First-time sign in
            </p>
            <h2 className="mt-1 text-2xl font-semibold">Create your password</h2>
            <p className="mt-1 text-xs text-white/80">{user?.email}</p>
          </div>

          <div className="px-8 py-7">
            {error && (
              <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#3b3556]">New password</label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8c86a8]" />
                  <input
                    type={show ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 8 characters"
                    className="w-full rounded-xl border border-[#e0dbf0] bg-[#faf9fd] py-2.5 pl-10 pr-11 text-sm text-[#16132b] outline-none focus:border-[#582BE8] focus:bg-white focus:ring-4 focus:ring-[#582BE8]/12"
                  />
                  <button
                    type="button"
                    onClick={() => setShow((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-[#8c86a8] hover:text-[#582BE8]"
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
                    placeholder="Re-enter your password"
                    className="w-full rounded-xl border border-[#e0dbf0] bg-[#faf9fd] py-2.5 pl-10 pr-4 text-sm text-[#16132b] outline-none focus:border-[#582BE8] focus:bg-white focus:ring-4 focus:ring-[#582BE8]/12"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#582BE8] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#4620C4] disabled:opacity-60"
              >
                {busy ? 'Saving password…' : 'Save password & open workspace'}
                {!busy && <ArrowRight className="h-4 w-4" />}
              </button>
            </form>

            <button
              type="button"
              onClick={() => void logout()}
              className="mt-4 w-full text-center text-xs text-[#6d6788] hover:text-[#16132b]"
            >
              Sign out
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
