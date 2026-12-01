'use client';

import React, { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { AlertCircle, CheckCircle2, Lock, Mail, ShieldCheck } from 'lucide-react';
import AuthShell from '@/components/auth/AuthShell';
import { Button } from '@/components/ui/Primitives';
import {
  createSupabaseBrowserClient,
  isSupabaseBrowserConfigured,
} from '@/lib/supabase/client';
import { markBrowserEphemeralSession } from '@/lib/supabase/cookie-options';

function ResetPasswordContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const modeParam = searchParams.get('mode');
  const queryError = searchParams.get('error') || searchParams.get('error_description');
  const [updateModeOverride, setUpdateModeOverride] = useState<boolean | null>(null);
  const isUpdateMode = updateModeOverride ?? modeParam === 'update';

  const [email, setEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [checkingSession, setCheckingSession] = useState(false);
  const [hasRecoverySession, setHasRecoverySession] = useState<boolean | null>(null);
  const [sent, setSent] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const formError = actionError ?? queryError;

  // TOTP MFA elevation required by Supabase before updateUser({ password }) when enrolled
  const [mfaFactorId, setMfaFactorId] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState('');

  const processedTokenRef = useRef<string | null>(null);

  useEffect(() => {
    async function refreshSessionAndMfa() {
      if (!isSupabaseBrowserConfigured()) return;
      const supabase = createSupabaseBrowserClient();
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session) {
        setHasRecoverySession(false);
        setMfaFactorId(null);
        return;
      }

      setHasRecoverySession(true);
      markBrowserEphemeralSession();
      const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (aal && aal.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') {
        const { data: factors } = await supabase.auth.mfa.listFactors();
        const verifiedTotp = factors?.totp?.find((f) => f.status === 'verified');
        setMfaFactorId(verifiedTotp?.id ?? null);
      } else {
        setMfaFactorId(null);
      }
    }

    if (queryError) {
      toast.error(queryError);
    }

    if (!isSupabaseBrowserConfigured()) return;
    const supabase = createSupabaseBrowserClient();

    async function hydrateRecoveryFromUrl() {
      await Promise.resolve();
      const code = searchParams.get('code');
      const tokenHash = searchParams.get('token_hash');
      const type = searchParams.get('type');
      const rawHash = typeof window !== 'undefined' ? window.location.hash.slice(1) : '';
      const hashParams = new URLSearchParams(rawHash);
      const hashError = hashParams.get('error_description') || hashParams.get('error');

      if (hashError) {
        const cleanErr = hashError.replace(/\+/g, ' ');
        setActionError(cleanErr);
        setUpdateModeOverride(false);
        setHasRecoverySession(false);
        window.history.replaceState(window.history.state, '', '/reset-password');
        return;
      }

      const tokenKey = code || tokenHash || hashParams.get('access_token') || '';
      if (tokenKey && processedTokenRef.current === tokenKey) {
        await refreshSessionAndMfa();
        return;
      }

      if (code) {
        processedTokenRef.current = code;
        setCheckingSession(true);
        const { error } = await supabase.auth.exchangeCodeForSession(code);
        setCheckingSession(false);
        if (!error) {
          setActionError(null);
          setUpdateModeOverride(true);
          window.history.replaceState(window.history.state, '', '/reset-password?mode=update');
          await refreshSessionAndMfa();
        } else {
          setUpdateModeOverride(false);
          setHasRecoverySession(false);
          setActionError(
            error.message.toLowerCase().includes('code verifier')
              ? 'Open the reset link in the same browser where you requested it, or send a fresh reset link below.'
              : error.message,
          );
        }
        return;
      }

      if (tokenHash && type === 'recovery') {
        processedTokenRef.current = tokenHash;
        setCheckingSession(true);
        const { error } = await supabase.auth.verifyOtp({
          token_hash: tokenHash,
          type: 'recovery',
        });
        setCheckingSession(false);
        if (!error) {
          setActionError(null);
          setUpdateModeOverride(true);
          window.history.replaceState(window.history.state, '', '/reset-password?mode=update');
          await refreshSessionAndMfa();
        } else {
          setUpdateModeOverride(false);
          setHasRecoverySession(false);
          setActionError(error.message);
        }
        return;
      }

      // @supabase/ssr sets flowType: "pkce", which skips implicit #access_token hashes.
      // Hydrate implicit recovery hashes manually via setSession when present.
      const accessToken = hashParams.get('access_token');
      const refreshToken = hashParams.get('refresh_token');
      const hashType = hashParams.get('type');
      if (accessToken && refreshToken) {
        processedTokenRef.current = accessToken;
        setCheckingSession(true);
        const { error } = await supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });
        setCheckingSession(false);
        if (!error) {
          setActionError(null);
          setUpdateModeOverride(true);
          window.history.replaceState(window.history.state, '', '/reset-password?mode=update');
          await refreshSessionAndMfa();
        } else {
          setUpdateModeOverride(false);
          setHasRecoverySession(false);
          setActionError(error.message);
        }
        return;
      }

      if (hashType === 'recovery' || modeParam === 'update') {
        setUpdateModeOverride(true);
        setCheckingSession(true);
        await refreshSessionAndMfa();
        setCheckingSession(false);
      }
    }

    void hydrateRecoveryFromUrl();

    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        setActionError(null);
        setUpdateModeOverride(true);
        void refreshSessionAndMfa();
      }
    });
    return () => {
      sub.subscription.unsubscribe();
    };
  }, [searchParams, modeParam, queryError]);

  async function handleRequestReset(e?: React.FormEvent) {
    e?.preventDefault();
    if (!email.trim()) return;
    if (!isSupabaseBrowserConfigured()) {
      const msg = 'Authentication setup is pending.';
      setActionError(msg);
      toast.error(msg);
      return;
    }

    setLoading(true);
    setActionError(null);
    try {
      const supabase = createSupabaseBrowserClient();
      // Mark recovery intent locally so exact /auth/callback match routes back to password update
      document.cookie = 'samarth_auth_intent=recovery; path=/; max-age=7200; SameSite=Lax';
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (error) {
        setActionError(error.message);
        toast.error(error.message);
        return;
      }
      setSent(true);
      toast.success('Password reset instructions sent.');
    } finally {
      setLoading(false);
    }
  }

  async function handleUpdatePassword(e: React.FormEvent) {
    e.preventDefault();
    setActionError(null);

    if (newPassword.length < 10) {
      const msg = 'Use at least 10 characters.';
      setActionError(msg);
      toast.error(msg);
      return;
    }
    if (newPassword !== confirmPassword) {
      const msg = 'Passwords do not match.';
      setActionError(msg);
      toast.error(msg);
      return;
    }

    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();

      // Elevate session to AAL2 when TOTP 2FA is enrolled on the account
      if (mfaFactorId) {
        const cleanedCode = mfaCode.trim();
        if (!cleanedCode) {
          const msg = 'Enter the 6-digit code from your authenticator app.';
          setActionError(msg);
          toast.error(msg);
          return;
        }
        const { data: challenge, error: chalErr } = await supabase.auth.mfa.challenge({
          factorId: mfaFactorId,
        });
        if (chalErr || !challenge) {
          const msg = chalErr?.message || 'Could not initiate authenticator check.';
          setActionError(msg);
          toast.error(msg);
          return;
        }
        const { error: verErr } = await supabase.auth.mfa.verify({
          factorId: mfaFactorId,
          challengeId: challenge.id,
          code: cleanedCode,
        });
        if (verErr) {
          const msg = 'Invalid 2FA code. Check your authenticator app and retry.';
          setActionError(msg);
          toast.error(msg);
          return;
        }
        setMfaFactorId(null);
      }

      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) {
        // Fallback detection if MFA requirement surfaced at update time
        if (/aal2|mfa|factor/i.test(error.message)) {
          const { data: factors } = await supabase.auth.mfa.listFactors();
          const verifiedTotp = factors?.totp?.find((f) => f.status === 'verified');
          if (verifiedTotp) {
            setMfaFactorId(verifiedTotp.id);
            const msg = 'Two-factor verification required before saving your new password.';
            setActionError(msg);
            toast.message(msg);
            return;
          }
        }
        setActionError(error.message);
        toast.error(error.message);
        return;
      }

      document.cookie = 'samarth_auth_intent=; path=/; max-age=0';
      toast.success('Password updated cleanly.');
      router.push('/workspace');
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  if (isUpdateMode) {
    return (
      <AuthShell title="Set a new password" subtitle="Choose a strong new password for Samarth.">
        {formError && (
          <div
            role="alert"
            className="mb-4 rounded-[10px] border border-[var(--rc-danger)]/40 bg-[var(--rc-danger-soft)] p-3 text-xs text-[var(--rc-danger)] flex gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{formError}</span>
          </div>
        )}

        {checkingSession ? (
          <p className="text-xs text-[var(--rc-text-muted)] py-4">Verifying reset session…</p>
        ) : hasRecoverySession === false ? (
          <div className="space-y-4">
            <div className="rounded-[10px] border border-[var(--rc-warning)]/40 bg-[var(--rc-warning-soft)] p-3.5 text-xs text-[var(--rc-text-muted)] leading-relaxed">
              This reset session has expired or was opened in a different browser. Request a fresh link to continue.
            </div>
            <Button
              type="button"
              variant="primary"
              className="w-full h-10"
              onClick={() => {
                setUpdateModeOverride(false);
                setActionError(null);
                router.replace('/reset-password');
              }}
            >
              Request Fresh Reset Link
            </Button>
          </div>
        ) : (
          <form onSubmit={handleUpdatePassword} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-[var(--rc-text-muted)] mb-1.5">
                New Password (10+ characters)
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[var(--rc-text-subtle)] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  minLength={10}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full h-10 pl-9 pr-3 rounded-[8px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg)] text-sm text-[var(--rc-text)] focus:outline-none focus:border-[var(--rc-accent)]"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--rc-text-muted)] mb-1.5">
                Confirm New Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[var(--rc-text-subtle)] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full h-10 pl-9 pr-3 rounded-[8px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg)] text-sm text-[var(--rc-text)] focus:outline-none focus:border-[var(--rc-accent)]"
                />
              </div>
            </div>
            {mfaFactorId && (
              <div>
                <label className="block text-xs font-medium text-[var(--rc-text-muted)] mb-1.5">
                  6-Digit Authenticator Code (Required for 2FA accounts)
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
            )}
            <Button type="submit" variant="primary" className="w-full h-10" loading={loading}>
              Save New Password
            </Button>
          </form>
        )}
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Reset password"
      subtitle="Enter your account email and open the reset link in this same browser."
    >
      {formError && (
        <div
          role="alert"
          className="mb-4 rounded-[10px] border border-[var(--rc-danger)]/40 bg-[var(--rc-danger-soft)] p-3 text-xs text-[var(--rc-danger)] flex gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{formError}</span>
        </div>
      )}

      {sent ? (
        <div className="space-y-4">
          <div className="rounded-[10px] border border-[var(--rc-success)]/30 bg-[var(--rc-success-soft)] p-4 text-xs space-y-1.5">
            <div className="flex items-center gap-2 font-medium text-[var(--rc-text)]">
              <CheckCircle2 className="w-4 h-4 text-[var(--rc-success)]" />
              Check your inbox
            </div>
            <p className="text-[var(--rc-text-muted)] leading-relaxed">
              If an account exists for <strong className="text-[var(--rc-text)]">{email}</strong>,
              open the reset link in this browser to choose a new password.
            </p>
          </div>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="secondary"
              className="flex-1 h-10"
              loading={loading}
              onClick={() => handleRequestReset()}
            >
              Send Again
            </Button>
            <Link href="/login" className="flex-1">
              <Button variant="primary" className="w-full h-10">
                Back to Sign In
              </Button>
            </Link>
          </div>
        </div>
      ) : (
        <form onSubmit={handleRequestReset} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--rc-text-muted)] mb-1.5">
              Account Email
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
          <Button type="submit" variant="primary" className="w-full h-10" loading={loading}>
            Send Reset Link
          </Button>
          <div className="text-center">
            <Link href="/login" className="text-xs text-[var(--rc-text-muted)] hover:underline">
              Back to Sign In
            </Link>
          </div>
        </form>
      )}
    </AuthShell>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[var(--rc-bg)]" />}>
      <ResetPasswordContent />
    </Suspense>
  );
}
