'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import {
  Download,
  Eye,
  FileText,
  KeyRound,
  Lock,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Unlock,
  Users,
  X,
} from 'lucide-react';
import { Button, Panel } from '@/components/ui/Primitives';
import { formatShortDate } from '@/lib/workspace-helpers';
import type { AdminInspectedUserPayload, AdminUserDirectoryEntry } from '@/types';

export default function SuperadminConsole() {
  const [loading, setLoading] = useState(true);
  const [adminConfigured, setAdminConfigured] = useState(true);
  const [users, setUsers] = useState<AdminUserDirectoryEntry[]>([]);
  const [query, setQuery] = useState('');
  const [reasonInput, setReasonInput] = useState('Administrative support inspection');
  const [inspectingId, setInspectingId] = useState<string | null>(null);
  const [inspected, setInspected] = useState<AdminInspectedUserPayload | null>(null);

  const fetchDirectoryPayload = useCallback(async () => {
    const res = await fetch('/api/admin/users');
    const json = await res.json();
    if (!res.ok) {
      throw new Error(json.message || 'Unable to load account directory.');
    }
    return {
      configured: Boolean(json.data?.adminConfigured),
      rows: (json.data?.users || []) as AdminUserDirectoryEntry[],
    };
  }, []);

  const refreshDirectory = useCallback(async () => {
    setLoading(true);
    try {
      const { configured, rows } = await fetchDirectoryPayload();
      setAdminConfigured(configured);
      setUsers(rows);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Directory load failed.');
    } finally {
      setLoading(false);
    }
  }, [fetchDirectoryPayload]);

  useEffect(() => {
    let active = true;
    fetch('/api/admin/users')
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json.message || 'Unable to load account directory.');
        }
        return {
          configured: Boolean(json.data?.adminConfigured),
          rows: (json.data?.users || []) as AdminUserDirectoryEntry[],
        };
      })
      .then(({ configured, rows }) => {
        if (!active) return;
        setAdminConfigured(configured);
        setUsers(rows);
      })
      .catch((err) => {
        if (active) {
          toast.error(err instanceof Error ? err.message : 'Directory load failed.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredUsers = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) => u.email.toLowerCase().includes(q) || u.id.toLowerCase().includes(q)
    );
  }, [users, query]);

  async function handleInspectUser(targetUserId: string) {
    setInspectingId(targetUserId);
    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'inspect_user',
          targetUserId,
          reason: reasonInput.trim() || 'Administrative support inspection',
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.message || 'Unable to inspect user records.');
      }
      setInspected(json.data as AdminInspectedUserPayload);
      toast.success('Decrypted records loaded for audited review.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Inspection request failed.');
    } finally {
      setInspectingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs uppercase tracking-wider text-[var(--rc-accent)] font-semibold">
            <ShieldAlert className="w-3.5 h-3.5" />
            Superadmin Oversight
          </div>
          <h2 className="text-xl font-medium tracking-tight text-[var(--rc-text)]">
            Registered Accounts & Encrypted Vault Status
          </h2>
          <p className="text-xs text-[var(--rc-text-muted)] max-w-2xl">
            Directory listing reads encrypted status metadata only. User resumes, profiles, and
            application notes remain AES-256-GCM encrypted unless explicitly unlocked for an
            audited inspection.
          </p>
        </div>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => void refreshDirectory()}
          loading={loading}
          icon={<RefreshCw className="w-3.5 h-3.5" />}
        >
          Refresh Directory
        </Button>
      </div>

      {!adminConfigured ? (
        <Panel className="p-6 space-y-3 border-amber-500/30">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--rc-text)]">
            <KeyRound className="w-4 h-4 text-[var(--rc-accent)]" />
            Server Administrative Key Required
          </div>
          <p className="text-xs text-[var(--rc-text-muted)] leading-relaxed">
            Your email is recognized as Superadmin, and user accounts remain protected with
            per-user AES-256-GCM encryption keys. To enable listing users and audited on-demand
            inspection from this console, add the server administrative key in your local encrypted
            connection setup or deployment environment variables.
          </p>
        </Panel>
      ) : (
        <>
          <Panel className="p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-3.5 h-3.5 text-[var(--rc-text-subtle)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter accounts by email or ID..."
                className="w-full h-9 pl-9 pr-3 rounded-[9px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg)] text-xs text-[var(--rc-text)] placeholder:text-[var(--rc-text-subtle)] focus:outline-none focus:border-[var(--rc-accent)]"
              />
            </div>
            <div className="flex items-center gap-2 min-w-[260px]">
              <span className="text-[11px] text-[var(--rc-text-muted)] whitespace-nowrap">
                Audit Reason:
              </span>
              <input
                type="text"
                value={reasonInput}
                onChange={(e) => setReasonInput(e.target.value)}
                maxLength={240}
                className="flex-1 h-9 px-3 rounded-[9px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg)] text-xs text-[var(--rc-text)] focus:outline-none focus:border-[var(--rc-accent)]"
              />
            </div>
          </Panel>

          <Panel className="overflow-hidden">
            <div className="px-5 py-3 border-b border-[var(--rc-border)] flex items-center justify-between text-xs text-[var(--rc-text-muted)]">
              <span className="inline-flex items-center gap-2 font-medium text-[var(--rc-text)]">
                <Users className="w-3.5 h-3.5 text-[var(--rc-accent)]" />
                {filteredUsers.length} Account{filteredUsers.length === 1 ? '' : 's'}
              </span>
              <span className="inline-flex items-center gap-1.5 text-[11px]">
                <Lock className="w-3 h-3 text-emerald-400" />
                Zero plaintext transmitted during directory view
              </span>
            </div>

            {filteredUsers.length === 0 ? (
              <div className="p-8 text-center text-xs text-[var(--rc-text-muted)]">
                {loading ? 'Loading registered accounts...' : 'No matching accounts found.'}
              </div>
            ) : (
              <div className="divide-y divide-[var(--rc-border)]">
                {filteredUsers.map((u) => (
                  <div
                    key={u.id}
                    className="px-5 py-4 flex flex-wrap items-center justify-between gap-4 hover:bg-[var(--rc-surface-elevated)]/40 transition"
                  >
                    <div className="space-y-1 min-w-[220px]">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium text-[var(--rc-text)]">
                          {u.email || u.id}
                        </span>
                        {u.isSuperAdmin && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--rc-accent-soft)] text-[var(--rc-accent)] border border-[var(--rc-accent)]/30">
                            Superadmin
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
                          <ShieldCheck className="w-3 h-3" />
                          {u.encryptionActive
                            ? `AES-256-GCM · Key v${u.activeKeyVersion ?? 1}`
                            : 'No Encrypted Records Yet'}
                        </span>
                      </div>
                      <div className="text-[11px] text-[var(--rc-text-subtle)] flex flex-wrap gap-x-3 gap-y-1">
                        <span>Joined {formatShortDate(u.createdAt)}</span>
                        <span>Last Active {formatShortDate(u.lastSignInAt)}</span>
                        <span>Resumes: {u.masterResumeCount}</span>
                        <span>Applications: {u.applicationCount}</span>
                        <span>Uploaded Files: {u.uploadedDocumentCount}</span>
                      </div>
                    </div>

                    <Button
                      size="sm"
                      variant="secondary"
                      loading={inspectingId === u.id}
                      onClick={() => void handleInspectUser(u.id)}
                      icon={<Eye className="w-3.5 h-3.5" />}
                    >
                      Inspect Decrypted Data
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </Panel>

          {inspected && (
            <Panel className="p-6 space-y-5 border-[var(--rc-accent)]/40">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--rc-border)] pb-4">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                    <Unlock className="w-3.5 h-3.5" />
                    Audited On-Demand Decryption
                  </div>
                  <h3 className="text-base font-medium text-[var(--rc-text)]">
                    {inspected.profile?.fullName || inspected.user.email}
                  </h3>
                  <p className="text-[11px] text-[var(--rc-text-muted)]">
                    {inspected.user.email} · Inspected {formatShortDate(inspected.inspectedAt)} ·
                    Reason: {inspected.reason}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setInspected(null)}
                  icon={<X className="w-3.5 h-3.5" />}
                >
                  Clear Decrypted View
                </Button>
              </div>

              {inspected.warnings.length > 0 && (
                <div className="rounded-[10px] border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200 space-y-1">
                  {inspected.warnings.map((w, i) => (
                    <div key={i}>{w}</div>
                  ))}
                </div>
              )}

              <div className="grid md:grid-cols-2 gap-4">
                <div className="p-4 rounded-[12px] border border-[var(--rc-border)] bg-[var(--rc-bg)]/50 space-y-2 text-xs">
                  <div className="font-semibold uppercase tracking-wider text-[11px] text-[var(--rc-text-muted)]">
                    Profile & Privacy Controls
                  </div>
                  <div>
                    <span className="text-[var(--rc-text-subtle)]">Headline: </span>
                    <span className="text-[var(--rc-text)]">
                      {inspected.profile?.headline || '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[var(--rc-text-subtle)]">Location / Phone: </span>
                    <span className="text-[var(--rc-text)]">
                      {[inspected.profile?.location, inspected.profile?.phone]
                        .filter(Boolean)
                        .join(' · ') || '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[var(--rc-text-subtle)]">Privacy Mode: </span>
                    <span className="text-[var(--rc-text)]">
                      {inspected.settings?.privacyMode || 'standard_encrypted'}
                    </span>
                  </div>
                </div>

                <div className="p-4 rounded-[12px] border border-[var(--rc-border)] bg-[var(--rc-bg)]/50 space-y-2 text-xs">
                  <div className="font-semibold uppercase tracking-wider text-[11px] text-[var(--rc-text-muted)]">
                    Capabilities Summary
                  </div>
                  {inspected.masterResume ? (
                    <>
                      <div className="font-medium text-[var(--rc-text)]">
                        {inspected.masterResume.resume.personal.fullName || 'Untitled'} —{' '}
                        {inspected.masterResume.resume.personal.jobTitle || 'Role'}
                      </div>
                      <p className="text-[var(--rc-text-muted)] line-clamp-3">
                        {inspected.masterResume.resume.summary || 'No summary written.'}
                      </p>
                      <div className="text-[11px] text-[var(--rc-text-subtle)]">
                        {inspected.masterResume.resume.experiences.length} experience roles ·{' '}
                        {inspected.masterResume.resume.education.length} education entries
                      </div>
                    </>
                  ) : (
                    <div className="text-[var(--rc-text-muted)]">No Capabilities saved yet.</div>
                  )}
                </div>
              </div>

              <div className="grid md:grid-cols-2 gap-4">
                <div className="p-4 rounded-[12px] border border-[var(--rc-border)] bg-[var(--rc-bg)]/50 space-y-2 text-xs">
                  <div className="font-semibold uppercase tracking-wider text-[11px] text-[var(--rc-text-muted)]">
                    Tracked Applications ({inspected.applications.length})
                  </div>
                  {inspected.applications.length === 0 ? (
                    <div className="text-[var(--rc-text-muted)]">No applications tracked.</div>
                  ) : (
                    <div className="space-y-2 max-h-48 overflow-y-auto">
                      {inspected.applications.map((app) => (
                        <div
                          key={app.id}
                          className="flex items-center justify-between gap-2 border-b border-[var(--rc-border)]/60 pb-1.5"
                        >
                          <div>
                            <div className="font-medium text-[var(--rc-text)]">{app.jobTitle}</div>
                            <div className="text-[11px] text-[var(--rc-text-subtle)]">
                              {app.company} · {app.status}
                            </div>
                          </div>
                          <span className="text-[11px] font-semibold text-[var(--rc-accent)]">
                            {app.overallMatchScore}%
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="p-4 rounded-[12px] border border-[var(--rc-border)] bg-[var(--rc-bg)]/50 space-y-2 text-xs">
                  <div className="font-semibold uppercase tracking-wider text-[11px] text-[var(--rc-text-muted)]">
                    Uploaded Resume Copies ({inspected.documents.length})
                  </div>
                  {inspected.documents.length === 0 ? (
                    <div className="text-[var(--rc-text-muted)]">No uploaded files stored.</div>
                  ) : (
                    <div className="space-y-2 max-h-48 overflow-y-auto">
                      {inspected.documents.map((doc) => (
                        <div
                          key={doc.storagePath}
                          className="flex items-center justify-between gap-2 border-b border-[var(--rc-border)]/60 pb-1.5"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <FileText className="w-3.5 h-3.5 text-[var(--rc-accent)] shrink-0" />
                            <div className="min-w-0">
                              <div className="font-medium text-[var(--rc-text)] truncate">
                                {doc.fileName}
                              </div>
                              <div className="text-[11px] text-[var(--rc-text-subtle)]">
                                {formatShortDate(doc.createdAt)} ·{' '}
                                {Math.max(1, Math.round(doc.byteSize / 1024))} KB
                              </div>
                            </div>
                          </div>
                          {doc.viewUrl && (
                            <a
                              href={doc.viewUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] text-[var(--rc-accent)] hover:underline shrink-0"
                            >
                              <Download className="w-3 h-3" /> View
                            </a>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </Panel>
          )}
        </>
      )}
    </div>
  );
}
