'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  Camera,
  Download,
  KeyRound,
  LogOut,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { Button, Panel } from '@/components/ui/Primitives';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import type {
  AuditLogRecord,
  PrivacyMode,
  UserPrivacySettings,
  UserProfileRecord,
} from '@/types';

interface PrivacyCenterProps {
  profile: UserProfileRecord;
  settings: UserPrivacySettings;
  auditLogs: AuditLogRecord[];
  onProfileUpdated: (next: UserProfileRecord) => void;
  onSettingsUpdated: (next: UserPrivacySettings) => void;
}

interface TotpFactorSummary {
  id: string;
  friendlyName?: string;
  status: string;
}

export default function PrivacyCenter({
  profile,
  settings,
  auditLogs,
  onProfileUpdated,
  onSettingsUpdated,
}: PrivacyCenterProps) {
  const router = useRouter();

  const [form, setForm] = useState({
    fullName: profile.fullName,
    headline: profile.headline,
    email: profile.email,
    phone: profile.phone,
    location: profile.location,
  });
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPrivacy, setSavingPrivacy] = useState(false);
  const [rotatingKey, setRotatingKey] = useState(false);
  const [exporting, setExporting] = useState(false);

  // MFA enrollment state
  const [totpFactors, setTotpFactors] = useState<TotpFactorSummary[]>([]);
  const [enrollingQr, setEnrollingQr] = useState<string>('');
  const [enrollingSecret, setEnrollingSecret] = useState<string>('');
  const [enrollingFactorId, setEnrollingFactorId] = useState<string>('');
  const [totpVerifyCode, setTotpVerifyCode] = useState('');
  const [mfaBusy, setMfaBusy] = useState(false);

  // Account purge confirmation
  const [deletePhrase, setDeletePhrase] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);

  async function refreshMfaFactors() {
    try {
      const supabase = createSupabaseBrowserClient();
      const { data } = await supabase.auth.mfa.listFactors();
      setTotpFactors(
        (data?.totp || []).map((f) => ({
          id: f.id,
          friendlyName: f.friendly_name,
          status: f.status,
        }))
      );
    } catch {
      // Ignore outside browser configuration
    }
  }

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const supabase = createSupabaseBrowserClient();
        const { data } = await supabase.auth.mfa.listFactors();
        if (active) {
          setTotpFactors(
            (data?.totp || []).map((f) => ({
              id: f.id,
              friendlyName: f.friendly_name,
              status: f.status,
            }))
          );
        }
      } catch {
        // Ignore outside browser configuration
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await fetch('/api/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'profile',
          data: {
            ...form,
            avatarAssetPath: profile.avatarAssetPath,
          },
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || 'Could not update profile.');
      onProfileUpdated(json.data.profile);
      toast.success('Profile saved.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleAvatarUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const result = String(reader.result || '');
        const res = await fetch('/api/documents', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ kind: 'avatar', base64Data: result }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.message || 'Photo upload failed.');

        const saveRes = await fetch('/api/profile', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            kind: 'profile',
            data: { ...form, avatarAssetPath: json.data.assetPath },
          }),
        });
        const saveJson = await saveRes.json();
        if (!saveRes.ok) throw new Error(saveJson.message);
        onProfileUpdated(saveJson.data.profile);
        toast.success('Profile photo stored in your private bucket.');
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Avatar upload failed.');
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleToggleSetting(patch: Partial<UserPrivacySettings>) {
    setSavingPrivacy(true);
    try {
      const res = await fetch('/api/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: 'privacy', data: patch }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || 'Could not update privacy setting.');
      onSettingsUpdated(json.data.settings);
      toast.success('Privacy preference recorded.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setSavingPrivacy(false);
    }
  }

  async function handleEnrollTotp() {
    setMfaBusy(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase.auth.mfa.enroll({
        factorType: 'totp',
        friendlyName: 'Samarth Authenticator',
      });
      if (error || !data) throw new Error(error?.message || 'Could not initiate TOTP setup.');

      setEnrollingFactorId(data.id);
      setEnrollingQr(data.totp.qr_code);
      setEnrollingSecret(data.totp.secret);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'MFA enrollment error.');
    } finally {
      setMfaBusy(false);
    }
  }

  async function handleConfirmTotp(e: React.FormEvent) {
    e.preventDefault();
    if (!enrollingFactorId || totpVerifyCode.length !== 6) return;

    setMfaBusy(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data: challenge, error: chalErr } = await supabase.auth.mfa.challenge({
        factorId: enrollingFactorId,
      });
      if (chalErr || !challenge) throw new Error(chalErr?.message || 'Challenge creation failed.');

      const { error: verErr } = await supabase.auth.mfa.verify({
        factorId: enrollingFactorId,
        challengeId: challenge.id,
        code: totpVerifyCode,
      });
      if (verErr) throw new Error('Code invalid — verify authenticator time and retry.');

      setEnrollingFactorId('');
      setEnrollingQr('');
      setEnrollingSecret('');
      setTotpVerifyCode('');
      await refreshMfaFactors();
      toast.success('Two-factor authentication is now active.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setMfaBusy(false);
    }
  }

  async function handleRemoveTotp(factorId: string) {
    setMfaBusy(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.mfa.unenroll({ factorId });
      if (error) throw new Error(error.message);
      await refreshMfaFactors();
      toast.success('Authenticator factor removed.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not remove factor.');
    } finally {
      setMfaBusy(false);
    }
  }

  async function handleRotateKey() {
    setRotatingKey(true);
    try {
      const res = await fetch('/api/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'rotate_key' }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message);
      toast.success(`User encryption key rotated cleanly to version v${json.data.newVersion}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Key rotation failed.');
    } finally {
      setRotatingKey(false);
    }
  }

  async function handleExportData() {
    setExporting(true);
    try {
      const res = await fetch('/api/profile?export=1');
      const json = await res.json();
      if (!res.ok) throw new Error(json.message);

      const blob = new Blob([JSON.stringify(json.data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `samarth-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success('Full decrypted workspace export downloaded.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setExporting(false);
    }
  }

  async function handleSignOutOtherSessions() {
    try {
      const supabase = createSupabaseBrowserClient();
      await supabase.auth.signOut({ scope: 'others' });
      toast.success('All other active devices and sessions revoked.');
    } catch {
      toast.error('Could not revoke other sessions.');
    }
  }

  async function handleDeleteAccount() {
    if (deletePhrase !== 'DELETE MY ACCOUNT') {
      toast.error('Type DELETE MY ACCOUNT exactly to confirm permanent deletion.');
      return;
    }

    setDeletingAccount(true);
    try {
      const res = await fetch('/api/profile', { method: 'DELETE' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message);
      toast.success('Your account and data have been removed.');
      router.push('/');
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Deletion failed.');
    } finally {
      setDeletingAccount(false);
    }
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <h2 className="text-2xl font-light tracking-[-0.025em] text-[var(--rc-text)]">
        Account &amp; Privacy
      </h2>

      {/* User Profile Card */}
      <Panel className="p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[var(--rc-border)]">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-full overflow-hidden border border-[var(--rc-border-strong)] bg-[var(--rc-bg)] flex items-center justify-center shrink-0">
              {profile.avatarSignedUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={profile.avatarSignedUrl}
                  alt="Profile"
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="text-base font-semibold text-[var(--rc-accent)]">
                  {(form.fullName || 'S').slice(0, 1).toUpperCase()}
                </span>
              )}
            </div>
            <div>
              <h3 className="text-sm font-semibold text-[var(--rc-text)]">
                Profile
              </h3>
              <p className="text-xs text-[var(--rc-text-muted)]">
                Private contact details linked to your account.
              </p>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-[8px] border border-[var(--rc-border-strong)] text-xs font-medium cursor-pointer hover:bg-[var(--rc-bg)] transition-colors">
            <Camera className="w-3.5 h-3.5" />
            Upload Photo
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleAvatarUpload}
              className="hidden"
            />
          </label>
        </div>

        <form onSubmit={handleSaveProfile} className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-5">
          <div>
            <label className="block text-xs font-medium text-[var(--rc-text-muted)] mb-1">
              Full Name
            </label>
            <input
              type="text"
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              className="w-full h-9 px-3 rounded-[8px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg)] text-sm text-[var(--rc-text)] focus:outline-none focus:border-[var(--rc-accent)]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--rc-text-muted)] mb-1">
              Target Headline
            </label>
            <input
              type="text"
              value={form.headline}
              onChange={(e) => setForm({ ...form, headline: e.target.value })}
              placeholder="e.g. Staff Product Engineer"
              className="w-full h-9 px-3 rounded-[8px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg)] text-sm text-[var(--rc-text)] focus:outline-none focus:border-[var(--rc-accent)]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--rc-text-muted)] mb-1">
              Contact Email
            </label>
            <input
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="w-full h-9 px-3 rounded-[8px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg)] text-sm text-[var(--rc-text)] focus:outline-none focus:border-[var(--rc-accent)]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--rc-text-muted)] mb-1">
              Phone
            </label>
            <input
              type="text"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="w-full h-9 px-3 rounded-[8px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg)] text-sm text-[var(--rc-text)] focus:outline-none focus:border-[var(--rc-accent)]"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-[var(--rc-text-muted)] mb-1">
              Location
            </label>
            <input
              type="text"
              value={form.location}
              onChange={(e) => setForm({ ...form, location: e.target.value })}
              className="w-full h-9 px-3 rounded-[8px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg)] text-sm text-[var(--rc-text)] focus:outline-none focus:border-[var(--rc-accent)]"
            />
          </div>
          <div className="sm:col-span-2 flex justify-end">
            <Button type="submit" variant="primary" loading={savingProfile}>
              Save Profile
            </Button>
          </div>
        </form>
      </Panel>

      {/* AI Processing & Privacy Modes */}
      <Panel className="p-6 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-[var(--rc-text)] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[var(--rc-accent)]" />
              Privacy Mode
            </h3>
            <p className="text-xs text-[var(--rc-text-muted)] mt-1 leading-relaxed">
              Choose whether role matching runs automatically on request or remains locked until unlocked per action.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {(
            [
              {
                id: 'standard_encrypted',
                title: 'Standard Private Mode',
                desc: 'Private workspace storage with on-demand role matching.',
              },
              {
                id: 'private_client_locked',
                title: 'Locked Mode',
                desc: 'Pauses role-match processing unless approved per action.',
              },
            ] as { id: PrivacyMode; title: string; desc: string }[]
          ).map((modeOption) => {
            const active = settings.privacyMode === modeOption.id;
            return (
              <button
                key={modeOption.id}
                type="button"
                disabled={savingPrivacy}
                onClick={() => handleToggleSetting({ privacyMode: modeOption.id })}
                className={`text-left p-4 rounded-[10px] border transition-colors ${
                  active
                    ? 'border-[var(--rc-accent)] bg-[var(--rc-accent-soft)]'
                    : 'border-[var(--rc-border-strong)] hover:bg-[var(--rc-bg)]'
                }`}
              >
                <div className="text-xs font-semibold text-[var(--rc-text)]">
                  {modeOption.title}
                </div>
                <div className="text-[11px] text-[var(--rc-text-muted)] mt-1 leading-relaxed">
                  {modeOption.desc}
                </div>
              </button>
            );
          })}
        </div>

        <div className="space-y-3 pt-2 border-t border-[var(--rc-border)]">
          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <div className="text-xs font-medium text-[var(--rc-text)]">
                Allow controlled role-match &amp; cover letter analysis
              </div>
              <div className="text-[11px] text-[var(--rc-text-muted)]">
                Processes text on demand when you run evaluations or bullet enhancements.
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.allowAiProcessing}
              disabled={savingPrivacy}
              onChange={(e) => handleToggleSetting({ allowAiProcessing: e.target.checked })}
              className="h-4 w-4 accent-[var(--rc-accent)]"
            />
          </label>

          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <div className="text-xs font-medium text-[var(--rc-text)]">
                Discard uploaded source files right after import
              </div>
              <div className="text-[11px] text-[var(--rc-text-muted)]">
                Keeps your edited profile cleanly without retaining original upload binaries.
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.deleteUploadsAfterParse}
              disabled={savingPrivacy}
              onChange={(e) =>
                handleToggleSetting({ deleteUploadsAfterParse: e.target.checked })
              }
              className="h-4 w-4 accent-[var(--rc-accent)]"
            />
          </label>
        </div>
      </Panel>

      {/* Two-Factor Authentication */}
      <Panel className="p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[var(--rc-text)] flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-[var(--rc-accent)]" />
              Two-Factor Authentication (TOTP MFA)
            </h3>
            <p className="text-xs text-[var(--rc-text-muted)] mt-0.5">
              Require an authenticator code alongside your password when signing in.
            </p>
          </div>
          {!enrollingFactorId && (
            <Button variant="secondary" onClick={handleEnrollTotp} loading={mfaBusy}>
              Add Authenticator
            </Button>
          )}
        </div>

        {totpFactors.length > 0 && (
          <div className="space-y-2">
            {totpFactors.map((factor) => (
              <div
                key={factor.id}
                className="flex items-center justify-between px-3 py-2 rounded-[8px] border border-[var(--rc-border)] bg-[var(--rc-bg)] text-xs"
              >
                <div>
                  <span className="font-medium text-[var(--rc-text)]">
                    {factor.friendlyName || 'Authenticator App'}
                  </span>{' '}
                  <span className="text-[var(--rc-success)] font-medium">({factor.status})</span>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => handleRemoveTotp(factor.id)}
                  disabled={mfaBusy}
                >
                  Remove
                </Button>
              </div>
            ))}
          </div>
        )}

        {enrollingQr && (
          <div className="p-4 rounded-[10px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg)] space-y-4">
            <div className="flex flex-col sm:flex-row items-center gap-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={enrollingQr}
                alt="Authenticator QR Code"
                className="w-36 h-36 rounded-[8px] bg-white p-2 border border-[var(--rc-border)]"
              />
              <div className="text-xs space-y-2">
                <p className="font-medium text-[var(--rc-text)]">
                  Scan this QR code in your authenticator app
                </p>
                <p className="text-[var(--rc-text-muted)]">
                  Or enter manual key:{' '}
                  <code className="px-1.5 py-0.5 rounded bg-[var(--rc-surface)] border border-[var(--rc-border)] font-mono text-[11px]">
                    {enrollingSecret}
                  </code>
                </p>
                <form onSubmit={handleConfirmTotp} className="flex items-center gap-2 pt-1">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={totpVerifyCode}
                    onChange={(e) => setTotpVerifyCode(e.target.value.replace(/\D/g, ''))}
                    placeholder="123456"
                    className="w-32 h-9 px-3 rounded-[8px] border border-[var(--rc-border-strong)] bg-[var(--rc-surface)] text-sm font-mono tracking-widest"
                  />
                  <Button type="submit" variant="primary" size="sm" loading={mfaBusy}>
                    Confirm 2FA
                  </Button>
                </form>
              </div>
            </div>
          </div>
        )}
      </Panel>

      {/* Encryption Keys, Data Export, Sessions */}
      <Panel className="p-6 space-y-4">
        <h3 className="text-sm font-semibold text-[var(--rc-text)] flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-[var(--rc-accent)]" />
          Keys, Export &amp; Sessions
        </h3>
        <div className="flex flex-wrap gap-3">
          <Button variant="secondary" onClick={handleRotateKey} loading={rotatingKey}>
            <RefreshCw className="w-3.5 h-3.5" />
            Rotate Encryption Key
          </Button>
          <Button variant="secondary" onClick={handleExportData} loading={exporting}>
            <Download className="w-3.5 h-3.5" />
            Export All Data (JSON)
          </Button>
          <Button variant="secondary" onClick={handleSignOutOtherSessions}>
            <LogOut className="w-3.5 h-3.5" />
            Revoke Other Devices
          </Button>
        </div>

        {auditLogs.length > 0 && (
          <div className="pt-3 border-t border-[var(--rc-border)]">
            <h4 className="text-xs font-medium text-[var(--rc-text-muted)] mb-2">
              Recent Security &amp; Access Activity
            </h4>
            <div className="max-h-48 overflow-y-auto rounded-[8px] border border-[var(--rc-border)] divide-y divide-[var(--rc-border)] text-xs">
              {auditLogs.map((log) => (
                <div
                  key={log.id}
                  className="px-3 py-2 flex items-center justify-between gap-4 bg-[var(--rc-bg)]"
                >
                  <span className="font-mono text-[11px] text-[var(--rc-text)]">
                    {log.action} · {log.resourceType}
                  </span>
                  <span className="text-[11px] text-[var(--rc-text-subtle)]">
                    {new Date(log.createdAt).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </Panel>

      {/* Danger Zone */}
      <Panel className="p-6 border-[var(--rc-danger)]/40">
        <h3 className="text-sm font-semibold text-[var(--rc-danger)] flex items-center gap-2">
          <ShieldAlert className="w-4 h-4" />
          Permanently Delete Account
        </h3>
        <p className="text-xs text-[var(--rc-text-muted)] mt-1 leading-relaxed">
          Irreversibly erases your Master Resume, version history, tracked applications, interview rounds, wrapped encryption keys, stored files, and account login.
        </p>
        <div className="mt-4 flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={deletePhrase}
            onChange={(e) => setDeletePhrase(e.target.value)}
            placeholder="Type DELETE MY ACCOUNT"
            className="flex-1 h-9 px-3 rounded-[8px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg)] text-sm text-[var(--rc-text)]"
          />
          <Button
            variant="danger"
            onClick={handleDeleteAccount}
            loading={deletingAccount}
          >
            <Trash2 className="w-3.5 h-3.5" />
            Delete Everything
          </Button>
        </div>
      </Panel>
    </div>
  );
}
