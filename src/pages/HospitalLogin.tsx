import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff, Lock, Mail, ShieldCheck } from 'lucide-react';
import { useAuth } from '../App';
import { CURANET_BRAND } from '../lib/brand';
import { fetchPublicHospitalBranding } from '../settings/settingsApi';

export default function HospitalLogin() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { login } = useAuth();
  const requestedNext = searchParams.get('next');
  const nextPath =
    requestedNext && requestedNext.startsWith('/') && !requestedNext.startsWith('//')
      ? requestedNext
      : '/';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [liveBrand, setLiveBrand] = useState<{ hospital_name: string; logo_url: string; brand_color: string } | null>(null);

  useEffect(() => {
    void fetchPublicHospitalBranding().then((b) => {
      if (b) setLiveBrand(b);
    });
  }, []);

  const brandColor = liveBrand?.brand_color || '#582BE8';
  const brandLogo = liveBrand?.logo_url || CURANET_BRAND.logoMark;
  const brandHospitalName = liveBrand?.hospital_name || '';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const identifier = email.trim();
    if (!identifier || !password) {
      setError('Enter your email or staff ID and password.');
      return;
    }
    setBusy(true);
    let loginEmail = identifier;
    if (!identifier.includes('@')) {
      const { supabase } = await import('../lib/supabase');
      const { data, error: resolveErr } = await supabase.functions.invoke('staff-admin', {
        body: { action: 'resolve_staff_login', staffCode: identifier },
      });
      if (resolveErr || !(data as { loginEmail?: string })?.loginEmail) {
        setError('Staff ID not found or account is inactive.');
        setBusy(false);
        return;
      }
      loginEmail = (data as { loginEmail: string }).loginEmail;
    }

    const { error: loginError } = await login(loginEmail, password);
    if (loginError) {
      setError(
        loginError.toLowerCase().includes('invalid login')
          ? 'Incorrect email/staff ID or password.'
          : loginError,
      );
      setBusy(false);
      return;
    }
    try {
      const { supabase } = await import('../lib/supabase');
      await supabase.rpc('sync_my_last_login');
    } catch {
      // HmsApp also syncs on mount
    }
    navigate(nextPath.startsWith('/onboarding/') ? '/' : nextPath, { replace: true });
  };

  return (
    <div className="relative flex min-h-screen overflow-hidden bg-[#120d2b]">
      {/* Full-screen background photo with calm hospital-grade overlay */}
      <img
        src={CURANET_BRAND.heroBg}
        alt=""
        className="absolute inset-0 h-full w-full object-cover object-center"
      />
      <div className="absolute inset-0 bg-gradient-to-br from-[#120d2b]/88 via-[#1e1448]/74 to-[#120d2b]/80" />

      <div className="relative z-10 mx-auto flex w-full max-w-6xl flex-col justify-between px-6 py-8 lg:flex-row lg:items-center lg:gap-16 lg:px-12 lg:py-12">
        {/* Left side: clean, minimal brand identity */}
        <div className="flex flex-col justify-between lg:min-h-[520px] lg:max-w-lg">
          <div className="flex items-center gap-4">
            <img
              src={brandLogo}
              alt={brandHospitalName || 'CuraNet logo'}
              className="h-14 w-14 rounded-2xl bg-white object-contain p-2 shadow-xl sm:h-16 sm:w-16"
            />
            <div>
              <p className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
                {brandHospitalName ? (
                  brandHospitalName
                ) : (
                  <>
                    Cura<span className="text-[#c4b5fd]">Net</span>
                  </>
                )}
              </p>
              <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-white/70">
                {brandHospitalName ? 'Powered by CuraNet' : 'Hospital Portal'}
              </p>
            </div>
          </div>

          <div className="mt-10 lg:mt-0">
            <h1 className="text-3xl font-semibold leading-tight tracking-tight text-white sm:text-4xl lg:text-[2.65rem]">
              The operating system for modern hospitals.
            </h1>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-white/75">
              Secure access to your hospital workspace, built for Ethiopian healthcare.
            </p>
          </div>

          <div className="mt-8 hidden items-center gap-2 text-xs text-white/60 lg:flex">
            <ShieldCheck className="h-4 w-4 text-[#c4b5fd]" />
            <span>Isolated tenant environment · Role-based access</span>
          </div>
        </div>

        {/* Right side: crisp executive sign-in card with live hospital colour */}
        <div className="mt-8 w-full max-w-[420px] overflow-hidden rounded-2xl border border-white/25 bg-white shadow-[0_30px_80px_-24px_rgba(10,6,28,0.65)] lg:mt-0">
          <div
            className="px-8 py-7 text-white"
            style={{ background: `linear-gradient(135deg, ${brandColor}, #1e1448)` }}
          >
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#ddd6fe]">
              Authorized Access
            </p>
            <h2 className="mt-1.5 text-2xl font-semibold tracking-tight">
              Sign in
            </h2>
            <p className="mt-1 text-xs text-white/80">
              Enter your hospital administrator or staff credentials.
            </p>
          </div>

          <div className="px-8 py-7">
            {error && (
              <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#3b3556]">
                  Email or Staff ID
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8c86a8]" />
                  <input
                    type="text"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@hospital.et or NUR-014"
                    autoComplete="username"
                    className="w-full rounded-xl border border-[#e0dbf0] bg-[#faf9fd] py-2.5 pl-10 pr-4 text-sm text-[#16132b] outline-none transition placeholder:text-[#9c96b4] focus:border-[#582BE8] focus:bg-white focus:ring-4 focus:ring-[#582BE8]/12"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#3b3556]">
                  Password
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8c86a8]" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    autoComplete="current-password"
                    className="w-full rounded-xl border border-[#e0dbf0] bg-[#faf9fd] py-2.5 pl-10 pr-11 text-sm text-[#16132b] outline-none transition placeholder:text-[#9c96b4] focus:border-[#582BE8] focus:bg-white focus:ring-4 focus:ring-[#582BE8]/12"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-[#8c86a8] transition hover:bg-[#f2effb] hover:text-[#582BE8]"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="mt-1 flex w-full items-center justify-center gap-2 rounded-xl bg-[#582BE8] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#4620C4] focus:outline-none focus:ring-4 focus:ring-[#582BE8]/25 disabled:opacity-60"
              >
                {busy ? 'Signing in…' : 'Sign in'}
                {!busy && <ArrowRight className="h-4 w-4" />}
              </button>
            </form>

            <div className="mt-5 border-t border-[#efecf7] pt-4 text-center text-[11px] text-[#6d6788]">
              New hospital? Open the setup link from your CuraNet email.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
