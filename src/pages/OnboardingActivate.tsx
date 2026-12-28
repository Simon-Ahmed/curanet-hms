import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { User } from '@supabase/supabase-js';
import { ArrowRight, Eye, EyeOff, Lock, Mail, ShieldCheck } from 'lucide-react';
import { supabase } from '../lib/supabase';
import {
  OnboardingApiError,
  activateInvitationWithPassword,
  previewInvitation,
  redeemInvitation,
} from '../lib/onboarding/api';
import {
  PENDING_INVITE_EMAIL_KEY,
  PENDING_INVITE_KEY,
} from '../lib/onboarding/steps';

const TOKEN_PATTERN = /^[a-f0-9]{64}$/i;

export default function OnboardingActivate() {
  const navigate = useNavigate();
  const [token, setToken] = useState('');
  const [parsing, setParsing] = useState(true);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [preview, setPreview] = useState<{
    hospital_name: string;
    masked_email: string;
    expires_at: string;
  } | null>(null);
  const [tokenError, setTokenError] = useState<{ code: string; message: string } | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [user, setUser] = useState<User | null>(null);

  const [mode, setMode] = useState<'signup' | 'signin'>('signup');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [resetSending, setResetSending] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [redeeming, setRedeeming] = useState(false);
  const [redeemError, setRedeemError] = useState<{ code: string; message: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const inFlightRef = useRef(false);
  const directActivatedRef = useRef(false);

  useEffect(() => {
    let nextToken = '';
    try {
      const hash = window.location.hash.replace(/^#/, '');
      if (hash) nextToken = new URLSearchParams(hash).get('token') ?? '';
      if (!nextToken) nextToken = new URLSearchParams(window.location.search).get('token') ?? '';
      if (nextToken) {
        window.localStorage.setItem(PENDING_INVITE_KEY, nextToken);
        window.history.replaceState(null, '', window.location.pathname);
      } else {
        nextToken = window.localStorage.getItem(PENDING_INVITE_KEY) ?? '';
      }
      const savedEmail = window.localStorage.getItem(PENDING_INVITE_EMAIL_KEY);
      if (savedEmail) setEmail(savedEmail);
    } catch {
      nextToken = '';
    }

    if (!nextToken) {
      setTokenError({
        code: 'missing_token',
        message: 'This setup link is incomplete. Open the newest email from CuraNet or request a new link.',
      });
    } else if (!TOKEN_PATTERN.test(nextToken)) {
      setTokenError({
        code: 'invalid_invitation',
        message: 'This setup link is not valid. Open the newest email from CuraNet or request a new link.',
      });
    }
    setToken(nextToken);
    setParsing(false);
  }, []);

  useEffect(() => {
    if (parsing || !token || tokenError) return;
    let cancelled = false;
    setPreviewLoading(true);
    previewInvitation(token)
      .then((res) => {
        if (cancelled) return;
        setPreview({
          hospital_name: res.preview.hospital_name,
          masked_email: res.preview.masked_email,
          expires_at: res.preview.expires_at,
        });
      })
      .catch((error) => {
        if (cancelled) return;
        if (error instanceof OnboardingApiError) {
          setTokenError({ code: error.code, message: error.message });
          if (['invitation_expired', 'invitation_revoked', 'invitation_already_used'].includes(error.code)) {
            window.localStorage.removeItem(PENDING_INVITE_KEY);
          }
        } else {
          setTokenError({
            code: 'unexpected_error',
            message: 'We could not verify this setup link. Please try again.',
          });
        }
      })
      .finally(() => {
        if (!cancelled) setPreviewLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [parsing, token, tokenError]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null);
      setAuthLoading(false);
      if (session?.user.email) setEmail(session.user.email);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      if (session?.user.email) setEmail(session.user.email);
    });

    return () => subscription.unsubscribe();
  }, []);

  const redeem = useCallback(async () => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setRedeeming(true);
    setRedeemError(null);
    try {
      const result = await redeemInvitation(token);
      window.localStorage.removeItem(PENDING_INVITE_KEY);
      window.localStorage.removeItem(PENDING_INVITE_EMAIL_KEY);
      navigate(`/onboarding/${result.onboarding.hospital_id}`, { replace: true });
    } catch (error) {
      if (error instanceof OnboardingApiError) {
        setRedeemError({ code: error.code, message: error.message });
        if (['invitation_expired', 'invitation_revoked', 'invitation_already_used'].includes(error.code)) {
          window.localStorage.removeItem(PENDING_INVITE_KEY);
        }
      } else {
        setRedeemError({
          code: 'unexpected_error',
          message: 'We could not verify this setup link. Please try again.',
        });
      }
    } finally {
      inFlightRef.current = false;
      setRedeeming(false);
    }
  }, [navigate, token]);

  useEffect(() => {
    if (!user || !token || tokenError || previewLoading || directActivatedRef.current) return;
    void redeem();
  }, [attempt, previewLoading, redeem, token, tokenError, user]);

  const handleAuth = async (event: React.FormEvent) => {
    event.preventDefault();
    setAuthError(null);
    setNotice(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setAuthError('Enter the email address that received your setup link.');
      return;
    }

    if (mode === 'signup') {
      if (password.length < 8) {
        setAuthError('Create a password with at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setAuthError('Passwords do not match.');
        return;
      }
    } else if (!password) {
      setAuthError('Enter your existing account password.');
      return;
    }

    setAuthSubmitting(true);
    try {
      if (mode === 'signin') {
        const { error } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });
        if (error) {
          setAuthError(
            error.message.toLowerCase().includes('invalid login')
              ? 'Incorrect password for this existing CuraNet account. Use the password you already created for this email, or click "Forgot password?" below.'
              : error.message,
          );
          return;
        }
      } else {
        try {
          directActivatedRef.current = true;
          const result = await activateInvitationWithPassword(token, trimmedEmail, password);
          const { error: signInErr } = await supabase.auth.signInWithPassword({
            email: result.email,
            password,
          });
          if (signInErr) {
            directActivatedRef.current = false;
            setMode('signin');
            setPassword('');
            setConfirmPassword('');
            setNotice('Account created! Sign in with your new password to open your setup.');
            return;
          }
          window.localStorage.removeItem(PENDING_INVITE_KEY);
          window.localStorage.removeItem(PENDING_INVITE_EMAIL_KEY);
          navigate(`/onboarding/${result.onboarding.hospital_id}`, { replace: true });
        } catch (err) {
          directActivatedRef.current = false;
          if (err instanceof OnboardingApiError && err.code === 'account_already_exists') {
            setMode('signin');
            // Clear the new password so the user does not accidentally submit it against their existing account.
            setPassword('');
            setConfirmPassword('');
            setNotice(
              'A CuraNet account already exists for this email. Enter your EXISTING password to link this hospital and continue.',
            );
            return;
          }
          setAuthError(
            err instanceof Error ? err.message : 'Could not create your account. Please try again.',
          );
        }
      }
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleResetPassword = async () => {
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setAuthError('Enter your email address first.');
      return;
    }
    setResetSending(true);
    setAuthError(null);
    setNotice(null);
    const { error } = await supabase.auth.resetPasswordForEmail(trimmedEmail, {
      redirectTo: `${window.location.origin}/login`,
    });
    setResetSending(false);
    if (error) {
      setAuthError(error.message);
      return;
    }
    setNotice(`If an account exists for ${trimmedEmail}, a password reset email has been sent.`);
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    setUser(null);
    setRedeemError(null);
  };

  const mismatch =
    redeemError?.code === 'invitation_email_mismatch' ||
    redeemError?.message.toLowerCase().includes('different email');
  const terminalError =
    redeemError &&
    ['invitation_expired', 'invitation_revoked', 'invitation_already_used'].includes(redeemError.code);
  const canRetry = Boolean(redeemError && !mismatch && !terminalError);

  return (
    <div className="relative flex min-h-screen overflow-hidden bg-[#120d2b]">
      <img
        src="/brand/hospital-bg.jpg"
        alt=""
        className="absolute inset-0 h-full w-full object-cover object-center"
      />
      <div className="absolute inset-0 bg-gradient-to-br from-[#120d2b]/88 via-[#1e1448]/74 to-[#120d2b]/80" />

      <div className="relative z-10 mx-auto flex w-full max-w-6xl flex-col justify-between px-6 py-8 lg:flex-row lg:items-center lg:gap-16 lg:px-12 lg:py-12">
        {/* Left side: clean CuraNet brand matching HospitalLogin */}
        <div className="flex flex-col justify-between lg:min-h-[500px] lg:max-w-lg">
          <div className="flex items-center gap-4">
            <img
              src="/brand/curanet-logo.png"
              alt="CuraNet logo"
              className="h-14 w-14 rounded-2xl bg-white object-contain p-2 shadow-xl sm:h-16 sm:w-16"
            />
            <div>
              <p className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
                Cura<span className="text-[#c4b5fd]">Net</span>
              </p>
              <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-white/70">
                Hospital Portal
              </p>
            </div>
          </div>

          <div className="mt-10 lg:mt-0">
            <h1 className="text-3xl font-semibold leading-tight tracking-tight text-white sm:text-4xl lg:text-[2.65rem]">
              {preview?.hospital_name ? `Welcome, ${preview.hospital_name}.` : 'Activate your hospital.'}
            </h1>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-white/75">
              Set up your administrator access to launch your hospital&apos;s workspace on CuraNet.
            </p>
          </div>

          <div className="mt-8 hidden items-center gap-2 text-xs text-white/60 lg:flex">
            <ShieldCheck className="h-4 w-4 text-[#c4b5fd]" />
            <span>Single-use encrypted link · Isolated tenant environment</span>
          </div>
        </div>

        {/* Right side: crisp white card with CuraNet #582BE8 purple header */}
        <div className="mt-8 w-full max-w-[430px] overflow-hidden rounded-2xl border border-white/25 bg-white shadow-[0_30px_80px_-24px_rgba(10,6,28,0.65)] lg:mt-0">
          <div className="bg-gradient-to-br from-[#582BE8] via-[#4c24d0] to-[#341891] px-8 py-6 text-white">
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#ddd6fe]">
              Hospital Setup Invitation
            </p>
            <h2 className="mt-1.5 text-2xl font-semibold tracking-tight">
              {parsing || authLoading || previewLoading
                ? 'Checking link…'
                : tokenError
                  ? 'Link unavailable'
                  : user
                    ? redeeming
                      ? 'Opening setup…'
                      : 'Verify access'
                    : mode === 'signup'
                      ? 'Create your password'
                      : 'Sign in to continue'}
            </h2>
            {preview && !tokenError && !user && (
              <p className="mt-1 text-xs text-white/80">
                For {preview.hospital_name} ({preview.masked_email})
              </p>
            )}
          </div>

          <div className="px-8 py-7">
            {parsing || authLoading || previewLoading ? (
              <div className="flex flex-col items-center gap-3 py-10">
                <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#582BE8] border-t-transparent" />
                <p className="text-xs text-[#6d6788]">Verifying your setup link…</p>
              </div>
            ) : tokenError ? (
              <div className="space-y-4">
                <p className="text-sm leading-relaxed text-[#4b4663]">{tokenError.message}</p>
                <button
                  type="button"
                  onClick={() => navigate('/login')}
                  className="w-full rounded-xl bg-[#582BE8] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#4620C4]"
                >
                  Go to sign in
                </button>
              </div>
            ) : user ? (
              <div className="space-y-4">
                <div className="rounded-xl border border-[#e7e3f3] bg-[#faf9fd] px-4 py-3">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#7c7696]">
                    Signed in as
                  </p>
                  <p className="mt-0.5 truncate text-sm font-medium text-[#16132b]">{user.email}</p>
                </div>

                {redeemError && (
                  <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                    {mismatch
                      ? `You are signed in as ${user.email}, but this link belongs to ${preview?.masked_email ?? 'another email'}. Sign out and use the invited email.`
                      : redeemError.message}
                  </div>
                )}

                <div className="flex flex-col gap-2">
                  {canRetry && (
                    <button
                      type="button"
                      disabled={redeeming}
                      onClick={() => {
                        setRedeemError(null);
                        setAttempt((v) => v + 1);
                      }}
                      className="w-full rounded-xl bg-[#582BE8] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#4620C4] disabled:opacity-60"
                    >
                      Try again
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="w-full rounded-xl border border-[#e0dbf0] bg-white px-4 py-2.5 text-sm font-semibold text-[#3b3556] hover:bg-[#faf9fd]"
                  >
                    Sign out
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {authError && (
                  <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium leading-relaxed text-red-700">
                    {authError}
                  </div>
                )}
                {notice && (
                  <div className="rounded-xl border border-[#ddd5fa] bg-[#f4f1fd] px-3.5 py-2.5 text-xs font-medium leading-relaxed text-[#381b9e]">
                    {notice}
                  </div>
                )}

                <form onSubmit={handleAuth} className="space-y-4">
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-[#3b3556]">
                      Email address
                    </label>
                    <div className="relative">
                      <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8c86a8]" />
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder={preview?.masked_email || 'name@hospital.et'}
                        autoComplete="email"
                        className="w-full rounded-xl border border-[#e0dbf0] bg-[#faf9fd] py-2.5 pl-10 pr-4 text-sm text-[#16132b] outline-none transition placeholder:text-[#9c96b4] focus:border-[#582BE8] focus:bg-white focus:ring-4 focus:ring-[#582BE8]/12"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <label className="text-xs font-medium text-[#3b3556]">
                        {mode === 'signup' ? 'New password' : 'Existing password'}
                      </label>
                      {mode === 'signin' && (
                        <button
                          type="button"
                          disabled={resetSending}
                          onClick={handleResetPassword}
                          className="text-[11px] font-semibold text-[#582BE8] hover:underline disabled:opacity-50"
                        >
                          {resetSending ? 'Sending…' : 'Forgot password?'}
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8c86a8]" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={mode === 'signup' ? 8 : 1}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={mode === 'signup' ? 'At least 8 characters' : 'Your existing password'}
                        autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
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

                  {mode === 'signup' && (
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-[#3b3556]">
                        Confirm password
                      </label>
                      <div className="relative">
                        <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8c86a8]" />
                        <input
                          type={showPassword ? 'text' : 'password'}
                          required
                          minLength={8}
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Re-enter password"
                          autoComplete="new-password"
                          className="w-full rounded-xl border border-[#e0dbf0] bg-[#faf9fd] py-2.5 pl-10 pr-4 text-sm text-[#16132b] outline-none transition placeholder:text-[#9c96b4] focus:border-[#582BE8] focus:bg-white focus:ring-4 focus:ring-[#582BE8]/12"
                        />
                      </div>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={authSubmitting}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#582BE8] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#4620C4] disabled:opacity-60"
                  >
                    {authSubmitting
                      ? 'Please wait…'
                      : mode === 'signup'
                        ? 'Create password & start setup'
                        : 'Sign in & start setup'}
                    {!authSubmitting && <ArrowRight className="h-4 w-4" />}
                  </button>
                </form>

                <div className="flex items-center justify-between border-t border-[#efecf7] pt-4 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setMode((v) => (v === 'signup' ? 'signin' : 'signup'));
                      setPassword('');
                      setConfirmPassword('');
                      setAuthError(null);
                      setNotice(null);
                    }}
                    className="font-semibold text-[#582BE8] hover:underline"
                  >
                    {mode === 'signup' ? 'Already have an account?' : 'Create a new password'}
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/login')}
                    className="text-[#6d6788] hover:text-[#16132b]"
                  >
                    Sign in
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
