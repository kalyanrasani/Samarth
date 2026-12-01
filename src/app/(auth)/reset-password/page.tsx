'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { Lock, Mail } from 'lucide-react';
import AuthShell from '@/components/auth/AuthShell';
import { Button } from '@/components/ui/Primitives';
import {
  createSupabaseBrowserClient,
  isSupabaseBrowserConfigured,
} from '@/lib/supabase/client';

function ResetPasswordContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const [isUpdateMode, setIsUpdateMode] = useState(
    searchParams.get('mode') === 'update'
  );

  const [email, setEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    const err = searchParams.get('error');
    if (err) toast.error(err);

    if (!isSupabaseBrowserConfigured()) return;
    const supabase = createSupabaseBrowserClient();

    // Support direct ?code= or ?token_hash=&type=recovery or #access_token= landing here
    const code = searchParams.get('code');
    if (code) {
      supabase.auth.exchangeCodeForSession(code).then(({ error }) => {
        if (!error) setIsUpdateMode(true);
        else toast.error('Reset link expired or opened in another browser. Request a fresh link.');
      });
    }

    const tokenHash = searchParams.get('token_hash');
    const type = searchParams.get('type');
    if (tokenHash && type === 'recovery') {
      supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'recovery' }).then(({ error }) => {
        if (!error) setIsUpdateMode(true);
        else toast.error('Reset link expired. Request a new one.');
      });
    }

    if (typeof window !== 'undefined' && window.location.hash.includes('type=recovery')) {
      setTimeout(() => setIsUpdateMode(true), 0);
    }

    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        setIsUpdateMode(true);
      }
    });
    return () => {
      sub.subscription.unsubscribe();
    };
  }, [searchParams]);

  async function handleRequestReset(e: React.FormEvent) {
    e.preventDefault();
    if (!isSupabaseBrowserConfigured()) {
      toast.error('Authentication setup is pending.');
      return;
    }

    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      // Mark recovery intent locally so exact /auth/callback match routes back to password update
      document.cookie = 'samarth_auth_intent=recovery; path=/; max-age=3600; SameSite=Lax';
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/auth/callback`,
      });
      if (error) {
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
    if (newPassword.length < 10) {
      toast.error('Use at least 10 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) {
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
          <Button type="submit" variant="primary" className="w-full h-10" loading={loading}>
            Save New Password
          </Button>
        </form>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Reset password"
      subtitle="Enter your account email and open the reset link in this same browser."
    >
      {sent ? (
        <div className="space-y-4 text-xs text-[var(--rc-text-muted)]">
          <p className="leading-relaxed">
            If an account exists for <strong className="text-[var(--rc-text)]">{email}</strong>,
            you will receive reset instructions shortly.
          </p>
          <Link href="/login" className="block">
            <Button variant="secondary" className="w-full h-10">
              Back to Sign In
            </Button>
          </Link>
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
