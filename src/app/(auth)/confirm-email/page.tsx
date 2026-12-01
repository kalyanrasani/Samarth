'use client';

import React, { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { AlertCircle, ArrowRight, CheckCircle2, Loader2, ShieldCheck } from 'lucide-react';
import type { EmailOtpType } from '@supabase/supabase-js';
import AuthShell from '@/components/auth/AuthShell';
import { Button } from '@/components/ui/Primitives';
import {
  createSupabaseBrowserClient,
  isSupabaseBrowserConfigured,
} from '@/lib/supabase/client';
import { markBrowserEphemeralSession } from '@/lib/supabase/cookie-options';

function ConfirmEmailContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const tokenHash = searchParams.get('token_hash');
  const otpType = (searchParams.get('type') as EmailOtpType | null) || 'signup';
  const code = searchParams.get('code');
  const queryError = searchParams.get('error_description') || searchParams.get('error');

  const [status, setStatus] = useState<'verifying' | 'confirmed' | 'cross_browser' | 'mfa' | 'error'>(() => {
    if (queryError) return 'error';
    if (!tokenHash && !code) return searchParams.get('confirmed') === '1' ? 'confirmed' : 'error';
    return 'verifying';
  });
  const [errorMessage, setErrorMessage] = useState<string | null>(() => {
    if (queryError) return queryError;
    if (!tokenHash && !code && searchParams.get('confirmed') !== '1') {
      return 'Verification token missing or expired. You can sign in or request a new link below.';
    }
    return null;
  });

  const [resendEmail, setResendEmail] = useState('');
  const [resending, setResending] = useState(false);

  const [mfaFactorId, setMfaFactorId] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [mfaBusy, setMfaBusy] = useState(false);

  const processedRef = useRef(false);

  useEffect(() => {
    if (processedRef.current) return;
    if (!tokenHash && !code) return;
    if (!isSupabaseBrowserConfigured()) return;
    processedRef.current = true;

    const supabase = createSupabaseBrowserClient();

    async function verify() {
      await Promise.resolve();
      if (tokenHash) {
        const { error } = await supabase.auth.verifyOtp({
          token_hash: tokenHash,
          type: otpType,
        });
        if (error) {
          setStatus('error');
          setErrorMessage(error.message);
          return;
        }
      } else if (code) {
        const { error } = await supabase.auth.exchangeCodeForSession(code);
        if (error) {
          if (error.message.toLowerCase().includes('code verifier')) {
            setStatus('cross_browser');
            toast.success('Email confirmed — sign in to enter Samarth.');
            return;
          }
          setStatus('error');
          setErrorMessage(error.message);
          return;
        }
      }

      markBrowserEphemeralSession();

      if (otpType === 'recovery') {
        router.replace('/reset-password?mode=update');
        return;
      }

      const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (aal && aal.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') {
        const { data: factors } = await supabase.auth.mfa.listFactors();
        const verifiedTotp = factors?.totp?.find((f) => f.status === 'verified');
        if (verifiedTotp) {
          setMfaFactorId(verifiedTotp.id);
          setStatus('mfa');
          return;
        }
      }

      setStatus('confirmed');
      toast.success('Email confirmed — welcome to your Samarth.');
    }

    void verify();
  }, [tokenHash, otpType, code, router]);

  async function handleVerifyMfa(e: React.FormEvent) {
    e.preventDefault();
    if (!mfaFactorId || !mfaCode.trim()) return;
    setMfaBusy(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data: challenge, error: chalErr } = await supabase.auth.mfa.challenge({
        factorId: mfaFactorId,
      });
      if (chalErr || !challenge) {
        toast.error(chalErr?.message || 'Could not start verification.');
        return;
      }
      const { error: verErr } = await supabase.auth.mfa.verify({
        factorId: mfaFactorId,
        challengeId: challenge.id,
        code: mfaCode.trim(),
      });
      if (verErr) {
        toast.error('Invalid 2FA code.');
        return;
      }
      markBrowserEphemeralSession();
      router.push('/workspace?confirmed=1');
      router.refresh();
    } finally {
      setMfaBusy(false);
    }
  }

  async function handleResend(e: React.FormEvent) {
    e.preventDefault();
    if (!resendEmail.trim() || !isSupabaseBrowserConfigured()) return;
    setResending(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: resendEmail.trim(),
        options: { emailRedirectTo: `${window.location.origin}/confirm-email` },
      });
      if (error) {
        toast.error(error.message);
        return;
      }
      toast.success('Fresh confirmation email sent.');
    } finally {
      setResending(false);
    }
  }

  if (status === 'verifying') {
    return (
      <AuthShell
        title="Confirming email"
        subtitle="Setting up your Samarth workspace session."
      >
        <div className="flex flex-col items-center justify-center py-8 gap-3 text-xs text-[var(--rc-text-muted)]">
          <Loader2 className="w-6 h-6 animate-spin text-[var(--rc-accent)]" />
          <p>Verifying your link…</p>
        </div>
      </AuthShell>
    );
  }

  if (status === 'mfa') {
    return (
      <AuthShell
        title="Two-factor verification"
        subtitle="Your email is verified. Enter your authenticator code to enter."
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
          <Button type="submit" variant="primary" className="w-full h-10" loading={mfaBusy}>
            Verify &amp; Enter Samarth
          </Button>
        </form>
      </AuthShell>
    );
  }

  if (status === 'confirmed') {
    return (
      <AuthShell
        title="Email confirmed"
        subtitle="Your Samarth workspace is ready."
      >
        <div className="space-y-5">
          <div className="rounded-[12px] border border-[var(--rc-success)]/30 bg-[var(--rc-success-soft)] p-4 flex gap-3 items-start">
            <CheckCircle2 className="w-5 h-5 text-[var(--rc-success)] shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs">
              <p className="font-medium text-[var(--rc-text)]">Account verified</p>
              <p className="text-[var(--rc-text-muted)] leading-relaxed">
                Welcome to your Samarth. Let&apos;s record your capabilities and build your workspace.
              </p>
            </div>
          </div>

          <Link href="/workspace?confirmed=1" className="block">
            <Button
              variant="primary"
              className="w-full h-10"
              icon={<ArrowRight className="w-4 h-4" />}
            >
              Enter Samarth
            </Button>
          </Link>
        </div>
      </AuthShell>
    );
  }

  if (status === 'cross_browser') {
    return (
      <AuthShell
        title="Email confirmed"
        subtitle="Verified from another browser or device."
      >
        <div className="space-y-5">
          <div className="rounded-[12px] border border-[var(--rc-success)]/30 bg-[var(--rc-success-soft)] p-4 flex gap-3 items-start">
            <CheckCircle2 className="w-5 h-5 text-[var(--rc-success)] shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs">
              <p className="font-medium text-[var(--rc-text)]">Account verified</p>
              <p className="text-[var(--rc-text-muted)] leading-relaxed">
                Your email address is confirmed. Sign in now to enter your Samarth workspace.
              </p>
            </div>
          </div>

          <Link href="/login?verified=1" className="block">
            <Button
              variant="primary"
              className="w-full h-10"
              icon={<ArrowRight className="w-4 h-4" />}
            >
              Sign In to Samarth
            </Button>
          </Link>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Verification link expired"
      subtitle="Request a fresh confirmation email or sign in if already confirmed."
    >
      <div className="space-y-4">
        {errorMessage && (
          <div
            role="alert"
            className="rounded-[10px] border border-[var(--rc-danger)]/40 bg-[var(--rc-danger-soft)] p-3 text-xs text-[var(--rc-danger)] flex gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        <form onSubmit={handleResend} className="space-y-3">
          <input
            type="email"
            required
            value={resendEmail}
            onChange={(e) => setResendEmail(e.target.value)}
            placeholder="you@domain.com"
            className="w-full h-10 px-3 rounded-[8px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg)] text-sm text-[var(--rc-text)] focus:outline-none focus:border-[var(--rc-accent)]"
          />
          <Button type="submit" variant="primary" className="w-full h-10" loading={resending}>
            Resend Confirmation Email
          </Button>
        </form>

        <Link href="/login" className="block">
          <Button variant="secondary" className="w-full h-10">
            Go to Sign In
          </Button>
        </Link>
      </div>
    </AuthShell>
  );
}

export default function ConfirmEmailPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[var(--rc-bg)]" />}>
      <ConfirmEmailContent />
    </Suspense>
  );
}
