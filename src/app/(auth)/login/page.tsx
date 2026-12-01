'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { Lock, Mail, Sparkles, ShieldCheck } from 'lucide-react';
import AuthShell from '@/components/auth/AuthShell';
import { Button } from '@/components/ui/Primitives';
import {
  createSupabaseBrowserClient,
  isSupabaseBrowserConfigured,
} from '@/lib/supabase/client';
import {
  clearBrowserEphemeralSession,
  markBrowserEphemeralSession,
} from '@/lib/supabase/cookie-options';

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [mode, setMode] = useState<'password' | 'magic'>('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [needsVerify, setNeedsVerify] = useState(false);
  const [magicSent, setMagicSent] = useState(false);

  // TOTP MFA step if account already has enrolled factor
  const [mfaFactorId, setMfaFactorId] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState('');

  useEffect(() => {
    const errParam = searchParams.get('error');
    if (errParam) {
      toast.error(errParam);
    }
    if (searchParams.get('session_expired') === '1') {
      toast.message('Session closed — please sign in again.');
    }
    const verifiedParam = searchParams.get('verified');
    if (verifiedParam === '1') {
      toast.success('Email confirmed — sign in to continue.');
    }

    if (!isSupabaseBrowserConfigured()) return;
    const supabase = createSupabaseBrowserClient();

    // Guard against recovery hash/event arriving at /login
    if (typeof window !== 'undefined' && window.location.hash.includes('type=recovery')) {
      router.replace(`/reset-password?mode=update${window.location.hash}`);
      return;
    }

    const { data: authSub } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        router.replace('/reset-password?mode=update');
      }
    });

    supabase.auth.getUser().then(async ({ data: { user } }) => {
      if (user && user.email_confirmed_at) {
        const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
        if (aal && aal.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') {
          const { data: factors } = await supabase.auth.mfa.listFactors();
          const verifiedTotp = factors?.totp?.find((f) => f.status === 'verified');
          if (verifiedTotp) setMfaFactorId(verifiedTotp.id);
        }
      }
    });

    return () => {
      authSub.subscription.unsubscribe();
    };
  }, [searchParams, router]);

  const rawNext = searchParams.get('next');
  const safeNext =
    rawNext && rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : '/workspace';

  async function handlePasswordSignIn(e: React.FormEvent) {
    e.preventDefault();
    if (!isSupabaseBrowserConfigured()) {
      toast.error('Authentication setup is pending.');
      return;
    }

    setLoading(true);
    setNeedsVerify(false);
    try {
      document.cookie = 'samarth_auth_intent=login; path=/; max-age=3600; SameSite=Lax';
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) {
        if (/email not confirmed/i.test(error.message)) {
          setNeedsVerify(true);
          toast.error('Please verify your email address before entering your workspace.');
        } else {
          toast.error(error.message || 'Sign in failed.');
        }
        return;
      }

      if (!data.user?.email_confirmed_at) {
        setNeedsVerify(true);
        clearBrowserEphemeralSession();
        await supabase.auth.signOut();
        toast.error('Verify your email first to continue.');
        return;
      }

      markBrowserEphemeralSession();

      const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (aal && aal.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') {
        const { data: factors } = await supabase.auth.mfa.listFactors();
        const verifiedTotp = factors?.totp?.find((f) => f.status === 'verified');
        if (verifiedTotp) {
          setMfaFactorId(verifiedTotp.id);
          toast.message('Enter the 6-digit code from your authenticator app.');
          return;
        }
      }

      toast.success('Welcome back to Samarth.');
      router.push(safeNext);
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  async function handleMagicLink(e: React.FormEvent) {
    e.preventDefault();
    if (!isSupabaseBrowserConfigured()) {
      toast.error('Authentication setup is pending.');
      return;
    }

    setLoading(true);
    try {
      document.cookie = 'samarth_auth_intent=login; path=/; max-age=3600; SameSite=Lax';
      const supabase = createSupabaseBrowserClient();
      const redirectTo = `${window.location.origin}/auth/callback`;
      const { error } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: { emailRedirectTo: redirectTo },
      });
      if (error) {
        toast.error(error.message);
        return;
      }
      setMagicSent(true);
      toast.success('Sign-in link dispatched to your email.');
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyMfa(e: React.FormEvent) {
    e.preventDefault();
    if (!mfaFactorId || !mfaCode.trim()) return;
    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data: challenge, error: chalErr } = await supabase.auth.mfa.challenge({
        factorId: mfaFactorId,
      });
      if (chalErr || !challenge) {
        toast.error(chalErr?.message || 'Could not initiate verification challenge.');
        return;
      }

      const { error: verErr } = await supabase.auth.mfa.verify({
        factorId: mfaFactorId,
        challengeId: challenge.id,
        code: mfaCode.trim(),
      });
      if (verErr) {
        toast.error('Invalid 2FA code. Check your authenticator app and retry.');
        return;
      }

      markBrowserEphemeralSession();
      toast.success('Two-factor verification complete.');
      router.push(safeNext);
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  async function handleResendVerification() {
    if (!email.trim()) return;
    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: email.trim(),
        options: { emailRedirectTo: `${window.location.origin}/confirm-email` },
      });
      if (error) {
        toast.error(error.message);
      } else {
        toast.success('Verification email sent. Check your inbox.');
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleOAuth() {
    if (!isSupabaseBrowserConfigured()) {
      toast.error('Authentication setup is pending.');
      return;
    }
    const supabase = createSupabaseBrowserClient();
    await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
      },
    });
  }

  if (mfaFactorId) {
    return (
      <AuthShell
        title="Verify Two-Factor Code"
        subtitle="Your account protects access with authenticator-based MFA."
      >
        <form onSubmit={handleVerifyMfa} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--rc-text-muted)] mb-1.5">
              6-Digit Authenticator Code
            </label>
            <div className="relative">
              <ShieldCheck className="w-4 h-4 text-[var(--rc-text-subtle)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                required
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, ''))}
                placeholder="000000"
                className="w-full h-10 pl-9 pr-3 rounded-[8px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg)] text-sm tracking-[0.25em] font-mono text-[var(--rc-text)] focus:outline-none focus:border-[var(--rc-accent)]"
              />
            </div>
          </div>
          <Button type="submit" variant="primary" className="w-full h-10" loading={loading}>
            Verify &amp; Enter Workspace
          </Button>
          <button
            type="button"
            onClick={async () => {
              const supabase = createSupabaseBrowserClient();
              await supabase.auth.signOut();
              setMfaFactorId(null);
            }}
            className="w-full text-xs text-[var(--rc-text-muted)] hover:text-[var(--rc-text)] py-1"
          >
            Sign in with a different account
          </button>
        </form>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Sign in"
      subtitle="Continue to your Samarth workspace."
    >
      {searchParams.get('verified') === '1' && (
        <div className="mb-4 rounded-[10px] border border-[var(--rc-success)]/30 bg-[var(--rc-success-soft)] p-3 text-xs text-[var(--rc-text-muted)] space-y-1">
          <p className="font-medium text-[var(--rc-text)]">Email link verified</p>
          <p>
            Sign in below — or if you opened a password reset link from a different browser,{' '}
            <Link href="/reset-password" className="text-[var(--rc-accent)] hover:underline font-medium">
              request the reset here
            </Link>
            .
          </p>
        </div>
      )}

      <div className="grid grid-cols-2 p-1 rounded-[9px] bg-[var(--rc-bg)] border border-[var(--rc-border)] mb-5">
        <button
          type="button"
          onClick={() => {
            setMode('password');
            setMagicSent(false);
          }}
          className={`py-1.5 text-xs font-medium rounded-[7px] transition-colors ${mode === 'password'
            ? 'bg-[var(--rc-surface)] text-[var(--rc-text)] shadow-xs'
            : 'text-[var(--rc-text-muted)] hover:text-[var(--rc-text)]'
            }`}
        >
          Password
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('magic');
            setNeedsVerify(false);
          }}
          className={`py-1.5 text-xs font-medium rounded-[7px] transition-colors ${mode === 'magic'
            ? 'bg-[var(--rc-surface)] text-[var(--rc-text)] shadow-xs'
            : 'text-[var(--rc-text-muted)] hover:text-[var(--rc-text)]'
            }`}
        >
          Magic Link
        </button>
      </div>

      {magicSent ? (
        <div className="rounded-[10px] border border-[var(--rc-success)]/30 bg-[var(--rc-success-soft)] p-4 text-sm space-y-2">
          <div className="flex items-center gap-2 font-medium text-[var(--rc-text)]">
            <Sparkles className="w-4 h-4 text-[var(--rc-success)]" />
            Check your inbox
          </div>
          <p className="text-xs text-[var(--rc-text-muted)] leading-relaxed">
            We sent a one-click sign-in link to <span className="font-medium text-[var(--rc-text)]">{email}</span>.
          </p>
        </div>
      ) : (
        <form
          onSubmit={mode === 'password' ? handlePasswordSignIn : handleMagicLink}
          className="space-y-4"
        >
          <div>
            <label className="block text-xs font-medium text-[var(--rc-text-muted)] mb-1.5">
              Email Address
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-[var(--rc-text-subtle)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@domain.com"
                className="w-full h-10 pl-9 pr-3 rounded-[8px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg)] text-sm text-[var(--rc-text)] focus:outline-none focus:border-[var(--rc-accent)]"
              />
            </div>
          </div>

          {mode === 'password' && (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-medium text-[var(--rc-text-muted)]">
                  Password
                </label>
                <Link
                  href="/reset-password"
                  className="text-xs text-[var(--rc-accent)] hover:underline"
                >
                  Forgot password?
                </Link>
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-[var(--rc-text-subtle)] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full h-10 pl-9 pr-3 rounded-[8px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg)] text-sm text-[var(--rc-text)] focus:outline-none focus:border-[var(--rc-accent)]"
                />
              </div>
            </div>
          )}

          {needsVerify && (
            <div className="rounded-[8px] border border-[var(--rc-warning)]/40 bg-[var(--rc-warning-soft)] p-3 text-xs flex items-center justify-between gap-2">
              <span className="text-[var(--rc-text-muted)]">Email verification pending.</span>
              <button
                type="button"
                onClick={handleResendVerification}
                className="font-medium text-[var(--rc-accent)] hover:underline shrink-0"
              >
                Resend email
              </button>
            </div>
          )}

          <Button type="submit" variant="primary" className="w-full h-10" loading={loading}>
            {mode === 'password' ? 'Sign In' : 'Send Magic Link'}
          </Button>
        </form>
      )}

      <div className="my-5 flex items-center gap-3 text-[11px] uppercase tracking-wider text-[var(--rc-text-subtle)]">
        <span className="h-px flex-1 bg-[var(--rc-border)]" />
        or
        <span className="h-px flex-1 bg-[var(--rc-border)]" />
      </div>

      <Button type="button" variant="secondary" className="w-full h-10" onClick={handleGoogleOAuth}>
        Continue with Google
      </Button>

      <p className="mt-6 text-center text-xs text-[var(--rc-text-muted)]">
        New to Samarth?{' '}
        <Link href="/signup" className="font-medium text-[var(--rc-accent)] hover:underline">
          Create your workspace
        </Link>
      </p>
    </AuthShell>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[var(--rc-bg)]" />}>
      <LoginFormContent />
    </Suspense>
  );
}
