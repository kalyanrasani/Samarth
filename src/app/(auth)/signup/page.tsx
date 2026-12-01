'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { CheckCircle2, Lock, Mail, User } from 'lucide-react';
import AuthShell from '@/components/auth/AuthShell';
import { Button } from '@/components/ui/Primitives';
import {
  createSupabaseBrowserClient,
  isSupabaseBrowserConfigured,
} from '@/lib/supabase/client';

export default function SignupPage() {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [created, setCreated] = useState(false);

  async function handleSignup(e: React.FormEvent) {
    e.preventDefault();
    if (!isSupabaseBrowserConfigured()) {
      toast.error('Authentication setup is pending.');
      return;
    }
    if (password.length < 10) {
      toast.error('Use at least 10 characters for strong account security.');
      return;
    }
    if (password !== confirmPassword) {
      toast.error('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      document.cookie = 'samarth_auth_intent=signup; path=/; max-age=86400; SameSite=Lax';
      const supabase = createSupabaseBrowserClient();
      // Exact /auth/callback match (zero query params) avoids strict redirect allowlist rejection
      const { error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback`,
          data: { full_name: fullName.trim() },
        },
      });
      if (error) {
        toast.error(error.message);
        return;
      }
      setCreated(true);
      toast.success('Verification email sent.');
    } finally {
      setLoading(false);
    }
  }

  async function handleResend() {
    if (!email.trim()) return;
    setResending(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: email.trim(),
        options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
      });
      if (error) throw error;
      toast.success('Fresh confirmation email sent.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not resend email.');
    } finally {
      setResending(false);
    }
  }

  return (
    <AuthShell title="Create account" subtitle="Start with your Samarth workspace.">
      {created ? (
        <div className="space-y-4">
          <div className="rounded-[10px] border border-[var(--rc-success)]/30 bg-[var(--rc-success-soft)] p-4 text-sm space-y-2">
            <div className="flex items-center gap-2 font-medium text-[var(--rc-text)]">
              <CheckCircle2 className="w-4 h-4 text-[var(--rc-success)]" />
              Confirm your email
            </div>
            <p className="text-xs text-[var(--rc-text-muted)] leading-relaxed">
              We sent a confirmation link to{' '}
              <span className="font-medium text-[var(--rc-text)]">{email}</span>. Open the link in
              this browser to enter your workspace directly.
            </p>
          </div>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="secondary"
              className="flex-1 h-10"
              loading={resending}
              onClick={handleResend}
            >
              Resend Email
            </Button>
            <Link href="/login" className="flex-1">
              <Button variant="primary" className="w-full h-10">
                Sign In
              </Button>
            </Link>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSignup} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--rc-text-muted)] mb-1.5">
              Full Name
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-[var(--rc-text-subtle)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Alex Rivera"
                className="w-full h-10 pl-9 pr-3 rounded-[8px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg)] text-sm text-[var(--rc-text)] focus:outline-none focus:border-[var(--rc-accent)]"
              />
            </div>
          </div>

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

          <div>
            <label className="block text-xs font-medium text-[var(--rc-text-muted)] mb-1.5">
              Password (10+ characters)
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-[var(--rc-text-subtle)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                required
                minLength={10}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Create a strong password"
                className="w-full h-10 pl-9 pr-3 rounded-[8px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg)] text-sm text-[var(--rc-text)] focus:outline-none focus:border-[var(--rc-accent)]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--rc-text-muted)] mb-1.5">
              Confirm Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-[var(--rc-text-subtle)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repeat your password"
                className="w-full h-10 pl-9 pr-3 rounded-[8px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg)] text-sm text-[var(--rc-text)] focus:outline-none focus:border-[var(--rc-accent)]"
              />
            </div>
          </div>

          <Button type="submit" variant="primary" className="w-full h-10" loading={loading}>
            Create Account
          </Button>
        </form>
      )}

      <p className="mt-6 text-center text-xs text-[var(--rc-text-muted)]">
        Already have an account?{' '}
        <Link href="/login" className="font-medium text-[var(--rc-accent)] hover:underline">
          Sign in
        </Link>
      </p>
    </AuthShell>
  );
}
