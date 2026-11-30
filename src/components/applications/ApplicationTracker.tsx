'use client';

import React, { useMemo, useState } from 'react';
import { toast } from 'sonner';
import {
  Briefcase,
  CheckCircle2,
  ExternalLink,
  Layers,
  ListChecks,
  Plus,
  Trash2,
} from 'lucide-react';
import { Button, Panel } from '@/components/ui/Primitives';
import {
  buildFallbackStructuredJd,
  DEFAULT_CLIENT_LAYOUT,
  DEFAULT_EMPTY_ANALYSIS,
  DEFAULT_EMPTY_COVER_LETTER,
  formatShortDate,
  safeExternalUrl,
} from '@/lib/workspace-helpers';
import type {
  ApplicationRound,
  ApplicationStatus,
  JobApplicationRecord,
  ResumeData,
  RoundStatus,
} from '@/types';

interface ApplicationTrackerProps {
  applications: JobApplicationRecord[];
  masterResume: ResumeData;
  onCreateApplication: (payload: {
    company: string;
    jobTitle: string;
    location: string;
    jobUrl: string;
    jdRawText: string;
    jdStructured: JobApplicationRecord['jdStructured'];
    tailoredResume: ResumeData;
    templateConfig: JobApplicationRecord['templateConfig'];
    matchAnalysis: JobApplicationRecord['matchAnalysis'];
    coverLetter: JobApplicationRecord['coverLetter'];
    surveyQuestions: JobApplicationRecord['surveyQuestions'];
    status: ApplicationStatus;
    appliedAt?: string | null;
    notes: string;
  }) => Promise<JobApplicationRecord | null>;
  onUpdateApplication: (id: string, patch: Partial<JobApplicationRecord>) => Promise<void>;
  onDeleteApplication: (id: string) => Promise<void>;
  onUpsertRound: (
    applicationId: string,
    round: Omit<ApplicationRound, 'id' | 'applicationId'> & { id?: string }
  ) => Promise<void>;
  onDeleteRound: (applicationId: string, roundId: string) => Promise<void>;
  onLoadApplicationIntoWorkspace: (app: JobApplicationRecord) => void;
}

const STATUS_META: Record<
  ApplicationStatus,
  { label: string; badgeClass: string }
> = {
  saved: { label: 'Saved', badgeClass: 'bg-[var(--rc-border)] text-[var(--rc-text)]' },
  applied: { label: 'Applied', badgeClass: 'bg-[var(--rc-accent-soft)] text-[var(--rc-accent)]' },
  interviewing: { label: 'Interviewing', badgeClass: 'bg-[var(--rc-warning-soft)] text-[var(--rc-warning)]' },
  offer: { label: 'Offer', badgeClass: 'bg-[var(--rc-success-soft)] text-[var(--rc-success)]' },
  rejected: { label: 'Rejected', badgeClass: 'bg-[var(--rc-danger-soft)] text-[var(--rc-danger)]' },
  withdrawn: { label: 'Withdrawn', badgeClass: 'bg-[var(--rc-border)] text-[var(--rc-text-muted)]' },
};

const ROUND_STATUS_LABELS: Record<RoundStatus, string> = {
  upcoming: 'Upcoming',
  completed: 'Completed',
  cleared: 'Cleared',
  not_cleared: 'Not Cleared',
};

export default function ApplicationTracker({
  applications,
  masterResume,
  onCreateApplication,
  onUpdateApplication,
  onDeleteApplication,
  onUpsertRound,
  onDeleteRound,
  onLoadApplicationIntoWorkspace,
}: ApplicationTrackerProps) {
  const [filter, setFilter] = useState<'all' | ApplicationStatus>('all');
  const [selectedId, setSelectedId] = useState<string | null>(applications[0]?.id || null);
  const [showAddModal, setShowAddModal] = useState(false);

  const [newForm, setNewForm] = useState({
    company: '',
    jobTitle: '',
    location: '',
    jobUrl: '',
    status: 'applied' as ApplicationStatus,
    notes: '',
  });
  const [creating, setCreating] = useState(false);

  const [newRound, setNewRound] = useState({
    roundName: '',
    status: 'completed' as RoundStatus,
    notes: '',
  });
  const [addingRound, setAddingRound] = useState(false);

  const filtered = useMemo(() => {
    if (filter === 'all') return applications;
    return applications.filter((a) => a.status === filter);
  }, [applications, filter]);

  const selectedApp = useMemo(
    () => applications.find((a) => a.id === selectedId) || filtered[0] || null,
    [applications, filtered, selectedId]
  );

  const totalRoundsCompleted = useMemo(
    () =>
      applications.reduce(
        (acc, app) =>
          acc + app.rounds.filter((r) => r.status === 'completed' || r.status === 'cleared').length,
        0
      ),
    [applications]
  );

  async function handleManualCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!newForm.company.trim() || !newForm.jobTitle.trim()) {
      toast.error('Company and job title are required.');
      return;
    }

    setCreating(true);
    try {
      const jdRawText = `${newForm.jobTitle} at ${newForm.company}`;
      const created = await onCreateApplication({
        company: newForm.company.trim(),
        jobTitle: newForm.jobTitle.trim(),
        location: newForm.location.trim(),
        jobUrl: newForm.jobUrl.trim(),
        jdRawText,
        jdStructured: buildFallbackStructuredJd({
          title: newForm.jobTitle.trim(),
          company: newForm.company.trim(),
          location: newForm.location.trim(),
          rawText: jdRawText,
        }),
        tailoredResume: masterResume,
        templateConfig: DEFAULT_CLIENT_LAYOUT,
        matchAnalysis: DEFAULT_EMPTY_ANALYSIS,
        coverLetter: {
          ...DEFAULT_EMPTY_COVER_LETTER,
          companyName: newForm.company.trim(),
          jobTitle: newForm.jobTitle.trim(),
        },
        surveyQuestions: [],
        status: newForm.status,
        appliedAt: newForm.status !== 'saved' ? new Date().toISOString() : null,
        notes: newForm.notes.trim(),
      });

      if (created) {
        setSelectedId(created.id);
        setShowAddModal(false);
        setNewForm({ company: '', jobTitle: '', location: '', jobUrl: '', status: 'applied', notes: '' });
      }
    } finally {
      setCreating(false);
    }
  }

  async function handleAddRound(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedApp || !newRound.roundName.trim()) return;
    setAddingRound(true);
    try {
      const nextNum =
        selectedApp.rounds.length > 0
          ? Math.max(...selectedApp.rounds.map((r) => r.roundNumber)) + 1
          : 1;
      await onUpsertRound(selectedApp.id, {
        roundNumber: nextNum,
        roundName: newRound.roundName.trim(),
        status: newRound.status,
        completedAt:
          newRound.status === 'completed' || newRound.status === 'cleared'
            ? new Date().toISOString()
            : null,
        notes: newRound.notes.trim(),
      });
      setNewRound({ roundName: '', status: 'completed', notes: '' });
    } finally {
      setAddingRound(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <h2 className="text-2xl font-light tracking-[-0.025em] text-[var(--rc-text)]">
          Applications
        </h2>
        <Button
          variant="primary"
          size="sm"
          icon={<Plus className="w-4 h-4" />}
          onClick={() => setShowAddModal((v) => !v)}
        >
          Log Application
        </Button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Panel className="p-4">
          <div className="text-[11px] text-[var(--rc-text-muted)]">Total Tracked Roles</div>
          <div className="text-xl font-semibold text-[var(--rc-text)] mt-1 tabular-nums">
            {applications.length}
          </div>
        </Panel>
        <Panel className="p-4">
          <div className="text-[11px] text-[var(--rc-text-muted)]">Active Interviewing</div>
          <div className="text-xl font-semibold text-[var(--rc-warning)] mt-1 tabular-nums">
            {applications.filter((a) => a.status === 'interviewing').length}
          </div>
        </Panel>
        <Panel className="p-4">
          <div className="text-[11px] text-[var(--rc-text-muted)]">Interview Rounds Done</div>
          <div className="text-xl font-semibold text-[var(--rc-accent)] mt-1 tabular-nums">
            {totalRoundsCompleted}
          </div>
        </Panel>
        <Panel className="p-4">
          <div className="text-[11px] text-[var(--rc-text-muted)]">Offers Received</div>
          <div className="text-xl font-semibold text-[var(--rc-success)] mt-1 tabular-nums">
            {applications.filter((a) => a.status === 'offer').length}
          </div>
        </Panel>
      </div>

      {/* Quick Create Form */}
      {showAddModal && (
        <Panel className="p-5">
          <form onSubmit={handleManualCreate} className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <input
              type="text"
              required
              placeholder="Company Name *"
              value={newForm.company}
              onChange={(e) => setNewForm({ ...newForm, company: e.target.value })}
              className="h-9 px-3 rounded-[8px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg)]"
            />
            <input
              type="text"
              required
              placeholder="Role Title *"
              value={newForm.jobTitle}
              onChange={(e) => setNewForm({ ...newForm, jobTitle: e.target.value })}
              className="h-9 px-3 rounded-[8px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg)]"
            />
            <input
              type="text"
              placeholder="Location"
              value={newForm.location}
              onChange={(e) => setNewForm({ ...newForm, location: e.target.value })}
              className="h-9 px-3 rounded-[8px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg)]"
            />
            <input
              type="url"
              placeholder="Job Posting URL"
              value={newForm.jobUrl}
              onChange={(e) => setNewForm({ ...newForm, jobUrl: e.target.value })}
              className="h-9 px-3 rounded-[8px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg)]"
            />
            <select
              value={newForm.status}
              onChange={(e) => setNewForm({ ...newForm, status: e.target.value as ApplicationStatus })}
              className="h-9 px-3 rounded-[8px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg)]"
            >
              {(Object.keys(STATUS_META) as ApplicationStatus[]).map((st) => (
                <option key={st} value={st}>
                  {STATUS_META[st].label}
                </option>
              ))}
            </select>
            <div className="flex justify-end gap-2">
              <Button type="button" size="sm" variant="ghost" onClick={() => setShowAddModal(false)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" variant="primary" loading={creating}>
                Save Role
              </Button>
            </div>
          </form>
        </Panel>
      )}

      {/* Status Filter Pills */}
      <div className="flex flex-wrap gap-1.5">
        {(['all', 'saved', 'applied', 'interviewing', 'offer', 'rejected', 'withdrawn'] as const).map(
          (tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`h-8 px-3 rounded-full text-xs font-medium border transition-colors ${
                filter === tab
                  ? 'border-[var(--rc-accent)] bg-[var(--rc-accent-soft)] text-[var(--rc-accent)]'
                  : 'border-[var(--rc-border)] bg-[var(--rc-surface)] text-[var(--rc-text-muted)] hover:text-[var(--rc-text)]'
              }`}
            >
              {tab === 'all' ? `All (${applications.length})` : STATUS_META[tab].label}
            </button>
          )
        )}
      </div>

      {/* Master-Detail Split Tracker */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left List */}
        <div className="lg:col-span-5 space-y-2.5">
          {filtered.length === 0 ? (
            <Panel className="p-8 text-center text-xs text-[var(--rc-text-muted)]">
              No tracked applications match this filter yet.
            </Panel>
          ) : (
            filtered.map((app) => {
              const active = selectedApp?.id === app.id;
              const completedRounds = app.rounds.filter(
                (r) => r.status === 'completed' || r.status === 'cleared'
              ).length;
              return (
                <button
                  key={app.id}
                  type="button"
                  onClick={() => setSelectedId(app.id)}
                  className={`w-full text-left p-4 rounded-[12px] border transition-colors ${
                    active
                      ? 'border-[var(--rc-accent)] bg-[var(--rc-accent-soft)]'
                      : 'border-[var(--rc-border)] bg-[var(--rc-surface)] hover:border-[var(--rc-border-strong)]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-semibold text-[var(--rc-text)]">
                        {app.jobTitle}
                      </div>
                      <div className="text-xs text-[var(--rc-text-muted)] mt-0.5">
                        {app.company} {app.location ? `· ${app.location}` : ''}
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${
                        STATUS_META[app.status].badgeClass
                      }`}
                    >
                      {STATUS_META[app.status].label}
                    </span>
                  </div>

                  <div className="mt-3 flex items-center justify-between text-[11px] text-[var(--rc-text-subtle)]">
                    <span className="inline-flex items-center gap-1">
                      <ListChecks className="w-3.5 h-3.5" />
                      {completedRounds}/{app.rounds.length} rounds done
                    </span>
                    {app.overallMatchScore > 0 && (
                      <span className="font-medium text-[var(--rc-text)]">
                        {app.overallMatchScore}% JD Match
                      </span>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Right Application Detail & Interview Rounds */}
        <div className="lg:col-span-7">
          {!selectedApp ? (
            <Panel className="p-8 text-center text-xs text-[var(--rc-text-muted)]">
              Select an application to inspect status, notes, and interview rounds.
            </Panel>
          ) : (
            <Panel className="p-6 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-[var(--rc-border)] pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <Briefcase className="w-4 h-4 text-[var(--rc-accent)]" />
                    <h3 className="text-base font-semibold text-[var(--rc-text)]">
                      {selectedApp.jobTitle}
                    </h3>
                  </div>
                  <p className="text-xs text-[var(--rc-text-muted)] mt-1">
                    {selectedApp.company}
                    {selectedApp.location ? ` · ${selectedApp.location}` : ''} · Updated{' '}
                    {formatShortDate(selectedApp.updatedAt)}
                  </p>
                  {safeExternalUrl(selectedApp.jobUrl) && (
                    <a
                      href={safeExternalUrl(selectedApp.jobUrl)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-[var(--rc-accent)] hover:underline mt-1.5"
                    >
                      View Job Posting <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={selectedApp.status}
                    onChange={(e) =>
                      onUpdateApplication(selectedApp.id, {
                        status: e.target.value as ApplicationStatus,
                      })
                    }
                    className="h-8 px-2.5 rounded-[8px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg)] text-xs font-medium"
                  >
                    {(Object.keys(STATUS_META) as ApplicationStatus[]).map((st) => (
                      <option key={st} value={st}>
                        {STATUS_META[st].label}
                      </option>
                    ))}
                  </select>

                  <Button
                    size="sm"
                    variant="secondary"
                    icon={<Layers className="w-3.5 h-3.5" />}
                    onClick={() => onLoadApplicationIntoWorkspace(selectedApp)}
                  >
                    Open in Studio
                  </Button>

                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => onDeleteApplication(selectedApp.id)}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </div>

              {/* Interview Rounds Completed */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--rc-text-muted)]">
                    Interview Rounds &amp; Milestones ({selectedApp.rounds.length})
                  </h4>
                </div>

                <div className="space-y-2">
                  {selectedApp.rounds.length === 0 ? (
                    <p className="text-xs text-[var(--rc-text-subtle)] py-2">
                      No interview rounds logged yet. Add rounds below as you progress.
                    </p>
                  ) : (
                    selectedApp.rounds.map((round) => (
                      <div
                        key={round.id}
                        className="p-3.5 rounded-[10px] border border-[var(--rc-border)] bg-[var(--rc-bg)] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                      >
                        <div>
                          <div className="font-medium text-[var(--rc-text)] flex items-center gap-1.5">
                            <CheckCircle2
                              className={`w-3.5 h-3.5 ${
                                round.status === 'cleared' || round.status === 'completed'
                                  ? 'text-[var(--rc-success)]'
                                  : round.status === 'not_cleared'
                                  ? 'text-[var(--rc-danger)]'
                                  : 'text-[var(--rc-text-subtle)]'
                              }`}
                            />
                            Round {round.roundNumber}: {round.roundName}
                          </div>
                          {round.notes && (
                            <p className="text-[11px] text-[var(--rc-text-muted)] mt-1">
                              {round.notes}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <select
                            value={round.status}
                            onChange={(e) =>
                              onUpsertRound(selectedApp.id, {
                                id: round.id,
                                roundNumber: round.roundNumber,
                                roundName: round.roundName,
                                status: e.target.value as RoundStatus,
                                completedAt:
                                  e.target.value === 'completed' || e.target.value === 'cleared'
                                    ? round.completedAt || new Date().toISOString()
                                    : null,
                                notes: round.notes,
                              })
                            }
                            className="h-7 px-2 rounded-[7px] border border-[var(--rc-border-strong)] bg-[var(--rc-surface)] text-[11px]"
                          >
                            {(Object.keys(ROUND_STATUS_LABELS) as RoundStatus[]).map((rs) => (
                              <option key={rs} value={rs}>
                                {ROUND_STATUS_LABELS[rs]}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => onDeleteRound(selectedApp.id, round.id)}
                            className="text-[var(--rc-text-subtle)] hover:text-[var(--rc-danger)] p-1"
                            aria-label="Delete round"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {/* Add Round Form */}
                <form
                  onSubmit={handleAddRound}
                  className="p-3 rounded-[10px] border border-[var(--rc-border)] bg-[var(--rc-bg-subtle)] grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs"
                >
                  <input
                    type="text"
                    required
                    placeholder="Round name (e.g. System Design)"
                    value={newRound.roundName}
                    onChange={(e) => setNewRound({ ...newRound, roundName: e.target.value })}
                    className="h-8 px-2.5 rounded-[7px] border border-[var(--rc-border-strong)] bg-[var(--rc-surface)] sm:col-span-2"
                  />
                  <select
                    value={newRound.status}
                    onChange={(e) => setNewRound({ ...newRound, status: e.target.value as RoundStatus })}
                    className="h-8 px-2 rounded-[7px] border border-[var(--rc-border-strong)] bg-[var(--rc-surface)]"
                  >
                    {(Object.keys(ROUND_STATUS_LABELS) as RoundStatus[]).map((rs) => (
                      <option key={rs} value={rs}>
                        {ROUND_STATUS_LABELS[rs]}
                      </option>
                    ))}
                  </select>
                  <Button type="submit" size="sm" variant="primary" loading={addingRound}>
                    + Add Round
                  </Button>
                  <input
                    type="text"
                    placeholder="Optional interview notes or takeaways..."
                    value={newRound.notes}
                    onChange={(e) => setNewRound({ ...newRound, notes: e.target.value })}
                    className="h-8 px-2.5 rounded-[7px] border border-[var(--rc-border-strong)] bg-[var(--rc-surface)] sm:col-span-4"
                  />
                </form>
              </div>

              {/* Notes */}
              <div className="space-y-2">
                <label className="block text-xs font-medium text-[var(--rc-text-muted)]">
                  Application Notes
                </label>
                <textarea
                  rows={3}
                  defaultValue={selectedApp.notes}
                  key={selectedApp.id}
                  onBlur={(e) => {
                    if (e.target.value !== selectedApp.notes) {
                      onUpdateApplication(selectedApp.id, { notes: e.target.value });
                    }
                  }}
                  placeholder="Add private notes (saved on blur)..."
                  className="w-full p-3 rounded-[9px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg)] text-xs leading-relaxed"
                />
              </div>
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}
