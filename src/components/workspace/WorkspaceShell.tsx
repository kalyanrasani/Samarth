'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion, useReducedMotion } from 'framer-motion';
import { toast } from 'sonner';
import {
  BarChart3,
  Briefcase,
  FileSignature,
  FileText,
  HelpCircle,
  Layers,
  LogOut,
  Menu,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import ThreeCanvas from '@/components/ThreeCanvas';
import { Button, Panel, ThemeToggle, WorkspaceSkeleton } from '@/components/ui/Primitives';
import MasterResumeHub from '@/components/workspace/MasterResumeHub';
import JdMatchStudio from '@/components/workspace/JdMatchStudio';
import ResumeStudio from '@/components/resume/ResumeStudio';
import ApplicationTracker from '@/components/applications/ApplicationTracker';
import CoverLetterStudio from '@/components/workspace/CoverLetterStudio';
import InterviewPrepStudio from '@/components/workspace/InterviewPrepStudio';
import CareerAnalytics from '@/components/workspace/CareerAnalytics';
import PrivacyCenter from '@/components/workspace/PrivacyCenter';
import { useTheme } from '@/components/ui/Providers';
import { createSupabaseBrowserClient, isSupabaseBrowserConfigured } from '@/lib/supabase/client';
import { emptyResume } from '@/lib/parser';
import {
  buildFallbackStructuredJd,
  DEFAULT_CLIENT_LAYOUT,
  DEFAULT_EMPTY_ANALYSIS,
  DEFAULT_EMPTY_COVER_LETTER,
} from '@/lib/workspace-helpers';
import type {
  AnalysisResult,
  ApplicationRound,
  ApplicationStatus,
  AuditLogRecord,
  CoverLetterData,
  JobApplicationRecord,
  JobDescription,
  ResumeData,
  ResumeLayoutConfig,
  ResumeVersionRecord,
  SurveyQuestion,
  UserPrivacySettings,
  UserProfileRecord,
} from '@/types';

type WorkspaceTab =
  | 'master'
  | 'match'
  | 'studio'
  | 'tracker'
  | 'cover'
  | 'prep'
  | 'analytics'
  | 'privacy';

const DEFAULT_SETTINGS: UserPrivacySettings = {
  theme: 'dark',
  privacyMode: 'standard_encrypted',
  allowAiProcessing: true,
  allowTemporaryDocProcessing: true,
  deleteUploadsAfterParse: false,
  consentVersion: 'v1',
  consentedAt: null,
};

export default function WorkspaceShell() {
  const router = useRouter();
  const reduceMotion = useReducedMotion();
  const { setTheme } = useTheme();

  const [booting, setBooting] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('master');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Persistent database state
  const [profile, setProfile] = useState<UserProfileRecord | null>(null);
  const [settings, setSettings] = useState<UserPrivacySettings>(DEFAULT_SETTINGS);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);

  const [masterResume, setMasterResume] = useState<ResumeData>(emptyResume);
  const [layoutConfig, setLayoutConfig] = useState<ResumeLayoutConfig>(DEFAULT_CLIENT_LAYOUT);
  const [versions, setVersions] = useState<ResumeVersionRecord[]>([]);
  const [masterUpdatedAt, setMasterUpdatedAt] = useState<string | null>(null);
  const [savingMaster, setSavingMaster] = useState(false);

  const [applications, setApplications] = useState<JobApplicationRecord[]>([]);

  // Active role-tailoring state (never mutates Master Resume unless user promotes)
  const [tailoredResume, setTailoredResume] = useState<ResumeData>(emptyResume);
  const [activeJd, setActiveJd] = useState<JobDescription>({
    title: '',
    company: '',
    location: '',
    rawText: '',
  });
  const [matchAnalysis, setMatchAnalysis] = useState<AnalysisResult | null>(null);
  const [coverLetter, setCoverLetter] = useState<CoverLetterData>(DEFAULT_EMPTY_COVER_LETTER);
  const [surveyQuestions, setSurveyQuestions] = useState<SurveyQuestion[]>([]);
  const [savingApp, setSavingApp] = useState(false);

  const hydrateWorkspace = useCallback(async () => {
    try {
      const [profileRes, resumesRes, appsRes] = await Promise.all([
        fetch('/api/profile'),
        fetch('/api/resumes'),
        fetch('/api/applications'),
      ]);

      if (profileRes.status === 401 || profileRes.status === 403) {
        const errJson = await profileRes.json().catch(() => ({}));
        if (errJson.error === 'MFA_REQUIRED' || errJson.error === 'UNAUTHORIZED') {
          router.replace('/login?next=/workspace');
          return;
        }
        setAuthError(errJson.message || 'Please complete account verification.');
        return;
      }

      if (profileRes.status === 503) {
        setAuthError('Workspace database services are not configured in environment variables yet.');
        return;
      }

      if (!profileRes.ok || !resumesRes.ok || !appsRes.ok) {
        throw new Error('Could not load workspace data.');
      }

      const [profileJson, resumesJson, appsJson] = await Promise.all([
        profileRes.json(),
        resumesRes.json(),
        appsRes.json(),
      ]);

      setProfile(profileJson.data.profile);
      setSettings(profileJson.data.settings);
      setAuditLogs(profileJson.data.auditLogs || []);
      if (profileJson.data.settings?.theme) {
        setTheme(profileJson.data.settings.theme);
      }

      const loadedMaster = resumesJson.data.masterResume;
      if (loadedMaster) {
        setMasterResume(loadedMaster.resume);
        setTailoredResume(loadedMaster.resume);
        setLayoutConfig(loadedMaster.layoutConfig || DEFAULT_CLIENT_LAYOUT);
        setMasterUpdatedAt(loadedMaster.updatedAt);
      } else if (profileJson.data.profile) {
        const seeded: ResumeData = {
          ...emptyResume,
          personal: {
            ...emptyResume.personal,
            fullName: profileJson.data.profile.fullName || '',
            jobTitle: profileJson.data.profile.headline || '',
            email: profileJson.data.profile.email || '',
            phone: profileJson.data.profile.phone || '',
            location: profileJson.data.profile.location || '',
            photoAssetPath: profileJson.data.profile.avatarAssetPath || '',
            photoUrl: profileJson.data.profile.avatarSignedUrl || '',
          },
        };
        setMasterResume(seeded);
        setTailoredResume(seeded);
      }

      setVersions(resumesJson.data.versions || []);
      setApplications(appsJson.data.applications || []);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Workspace hydration failed.');
    } finally {
      setBooting(false);
    }
  }, [router, setTheme]);

  useEffect(() => {
    const t = setTimeout(() => {
      void hydrateWorkspace();
    }, 0);
    return () => clearTimeout(t);
  }, [hydrateWorkspace]);

  async function handlePersistMasterResume(
    nextResume: ResumeData,
    source: ResumeVersionRecord['source'] = 'manual_edit',
    summaryNote = 'Updated Master Resume'
  ) {
    setSavingMaster(true);
    try {
      const res = await fetch('/api/resumes', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          resume: nextResume,
          layoutConfig,
          source,
          summaryNote,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message);
      setMasterResume(json.data.masterResume.resume);
      setMasterUpdatedAt(json.data.masterResume.updatedAt);
      setVersions(json.data.versions || []);
      toast.success('Master Resume saved cleanly.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed saving Master Resume.');
    } finally {
      setSavingMaster(false);
    }
  }

  async function handleRestoreVersion(versionId: string) {
    setSavingMaster(true);
    try {
      const res = await fetch('/api/resumes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'restore', versionId }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message);
      setMasterResume(json.data.masterResume.resume);
      setTailoredResume(json.data.masterResume.resume);
      setMasterUpdatedAt(json.data.masterResume.updatedAt);
      setVersions(json.data.versions || []);
      toast.success('Restored snapshot into Master Resume.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Restore failed.');
    } finally {
      setSavingMaster(false);
    }
  }

  async function handlePromoteBulletToMaster(original: string, improved: string) {
    const nextExps = masterResume.experiences.map((exp) => ({
      ...exp,
      bullets: exp.bullets.map((b) => (b.trim() === original.trim() ? improved : b)),
    }));
    const nextMaster = { ...masterResume, experiences: nextExps };
    setMasterResume(nextMaster);
    await handlePersistMasterResume(nextMaster, 'promoted_from_jd', 'Promoted improved bullet from JD review');
  }

  async function handleCreateApplication(payload: {
    company: string;
    jobTitle: string;
    location: string;
    jobUrl: string;
    jdRawText: string;
    jdStructured: JobApplicationRecord['jdStructured'];
    tailoredResume: ResumeData;
    templateConfig: ResumeLayoutConfig;
    matchAnalysis: AnalysisResult;
    coverLetter: CoverLetterData;
    surveyQuestions: SurveyQuestion[];
    status: ApplicationStatus;
    appliedAt?: string | null;
    notes: string;
  }): Promise<JobApplicationRecord | null> {
    try {
      const res = await fetch('/api/applications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message);
      const created: JobApplicationRecord = json.data.application;
      setApplications((prev) => [created, ...prev]);
      toast.success(`Added ${created.jobTitle} at ${created.company} to tracker.`);
      return created;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not create application.');
      return null;
    }
  }

  async function handleSaveActiveMatchToTracker(status: ApplicationStatus) {
    const title = activeJd.title.trim() || 'Target Role';
    const company = activeJd.company.trim() || 'Target Company';
    setSavingApp(true);
    try {
      const created = await handleCreateApplication({
        company,
        jobTitle: title,
        location: activeJd.location || '',
        jobUrl: activeJd.jobUrl || '',
        jdRawText: activeJd.rawText || title,
        jdStructured: buildFallbackStructuredJd(activeJd),
        tailoredResume,
        templateConfig: layoutConfig,
        matchAnalysis: matchAnalysis || DEFAULT_EMPTY_ANALYSIS,
        coverLetter,
        surveyQuestions,
        status,
        appliedAt: status === 'saved' ? null : new Date().toISOString(),
        notes: '',
      });
      if (created) {
        setActiveTab('tracker');
      }
    } finally {
      setSavingApp(false);
    }
  }

  async function handleUpdateApplication(id: string, patch: Partial<JobApplicationRecord>) {
    try {
      const res = await fetch('/api/applications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, ...patch }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message);
      const updated: JobApplicationRecord = json.data.application;
      setApplications((prev) => prev.map((a) => (a.id === id ? updated : a)));
      toast.success('Application updated.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Update failed.');
    }
  }

  async function handleDeleteApplication(id: string) {
    try {
      const res = await fetch(`/api/applications?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error('Delete failed.');
      setApplications((prev) => prev.filter((a) => a.id !== id));
      toast.success('Application archived.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Archive failed.');
    }
  }

  async function handleUpsertRound(
    applicationId: string,
    round: Omit<ApplicationRound, 'id' | 'applicationId'> & { id?: string }
  ) {
    try {
      const res = await fetch('/api/applications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'upsert_round', applicationId, round }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message);
      const savedRound: ApplicationRound = json.data.round;

      setApplications((prev) =>
        prev.map((app) => {
          if (app.id !== applicationId) return app;
          const exists = app.rounds.some((r) => r.id === savedRound.id);
          const nextRounds = exists
            ? app.rounds.map((r) => (r.id === savedRound.id ? savedRound : r))
            : [...app.rounds, savedRound];
          return {
            ...app,
            rounds: nextRounds.sort((a, b) => a.roundNumber - b.roundNumber),
          };
        })
      );
      toast.success(`Saved round: ${savedRound.roundName}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update interview round.');
    }
  }

  async function handleDeleteRound(applicationId: string, roundId: string) {
    try {
      const res = await fetch(
        `/api/applications?id=${encodeURIComponent(roundId)}&type=round`,
        { method: 'DELETE' }
      );
      if (!res.ok) throw new Error('Could not delete round.');
      setApplications((prev) =>
        prev.map((app) =>
          app.id === applicationId
            ? { ...app, rounds: app.rounds.filter((r) => r.id !== roundId) }
            : app
        )
      );
      toast.success('Interview round removed.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Round deletion failed.');
    }
  }

  async function handleSignOut() {
    if (isSupabaseBrowserConfigured()) {
      const supabase = createSupabaseBrowserClient();
      await supabase.auth.signOut();
    }
    router.push('/login');
    router.refresh();
  }

  const navItems: { id: WorkspaceTab; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'master', label: 'Master Resume', icon: <Layers className="w-4 h-4" /> },
    { id: 'match', label: 'Compare Role', icon: <Sparkles className="w-4 h-4" /> },
    { id: 'studio', label: 'Studio', icon: <FileText className="w-4 h-4" /> },
    {
      id: 'tracker',
      label: 'Applications',
      icon: <Briefcase className="w-4 h-4" />,
      badge: applications.length || undefined,
    },
    { id: 'cover', label: 'Cover Letter', icon: <FileSignature className="w-4 h-4" /> },
    { id: 'prep', label: 'Prep', icon: <HelpCircle className="w-4 h-4" /> },
    { id: 'analytics', label: 'Analytics', icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'privacy', label: 'Account', icon: <ShieldCheck className="w-4 h-4" /> },
  ];

  if (booting) {
    return (
      <div className="min-h-screen bg-[var(--rc-bg)] text-[var(--rc-text)] max-w-6xl mx-auto py-10 px-4">
        <WorkspaceSkeleton />
      </div>
    );
  }

  if (authError) {
    return (
      <div className="min-h-screen bg-[var(--rc-bg)] text-[var(--rc-text)] flex items-center justify-center p-6">
        <Panel className="max-w-md w-full p-6 space-y-4">
          <div className="text-base font-semibold text-[var(--rc-text)]">
            Workspace Access Required
          </div>
          <p className="text-xs text-[var(--rc-text-muted)] leading-relaxed">{authError}</p>
          <div className="flex gap-2">
            <Link href="/login" className="flex-1">
              <Button variant="primary" className="w-full">
                Sign In
              </Button>
            </Link>
            <Link href="/" className="flex-1">
              <Button variant="secondary" className="w-full">
                Back Home
              </Button>
            </Link>
          </div>
        </Panel>
      </div>
    );
  }

  return (
    <div className="min-h-screen relative flex flex-col md:flex-row bg-[var(--rc-bg)] text-[var(--rc-text)]">
      <ThreeCanvas />

      {/* Mobile Header */}
      <header className="no-print md:hidden relative z-20 flex items-center justify-between px-5 py-3.5 border-b border-[var(--rc-border)] bg-[var(--rc-surface)]/80 backdrop-blur-xl">
        <Link href="/" className="inline-flex items-baseline gap-2">
          <span className="text-sm font-semibold tracking-[0.22em] uppercase">Samarth</span>
          <span className="text-[11px] text-[var(--rc-text-subtle)]">सामर्थ्य</span>
        </Link>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="h-9 w-9 inline-flex items-center justify-center rounded-[9px] border border-[var(--rc-border)]"
            aria-label="Toggle workspace navigation"
          >
            {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Sidebar */}
      <aside
        className={`no-print relative z-20 md:w-60 md:shrink-0 border-r border-[var(--rc-border)] bg-[var(--rc-surface)]/75 backdrop-blur-xl flex flex-col justify-between p-5 ${mobileMenuOpen ? 'block' : 'hidden md:flex'
          }`}
      >
        <div className="space-y-8">
          <div className="hidden md:flex items-center justify-between px-1">
            <Link href="/" className="inline-flex items-baseline gap-2">
              <span className="text-xs font-semibold tracking-[0.22em] uppercase text-[var(--rc-text)]">
                Samarth
              </span>
              <span className="text-[10px] text-[var(--rc-text-subtle)]">सामर्थ्य</span>
            </Link>
            <ThemeToggle />
          </div>

          <nav className="space-y-1">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-[9px] text-xs font-medium transition-colors cursor-pointer ${active
                    ? 'bg-[var(--rc-accent-soft)] text-[var(--rc-accent)]'
                    : 'text-[var(--rc-text-muted)] hover:text-[var(--rc-text)] hover:bg-[var(--rc-bg)]'
                    }`}
                >
                  <span className="flex items-center gap-2.5">
                    {item.icon}
                    {item.label}
                  </span>
                  {item.badge !== undefined && (
                    <span className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--rc-surface-elevated)] border border-[var(--rc-border)] text-[var(--rc-text)]">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="pt-4 mt-4 border-t border-[var(--rc-border)] space-y-2.5">
          <div className="px-2">
            <div className="text-xs font-medium text-[var(--rc-text)] truncate">
              {profile?.fullName || 'Workspace Member'}
            </div>
            <div className="text-[11px] text-[var(--rc-text-subtle)] truncate">
              {profile?.email}
            </div>
          </div>
          <Button
            size="sm"
            variant="ghost"
            className="w-full justify-start"
            icon={<LogOut className="w-3.5 h-3.5" />}
            onClick={handleSignOut}
          >
            Sign Out
          </Button>
        </div>
      </aside>

      {/* Workspace Main Content */}
      <main className="relative z-10 flex-1 min-w-0 p-4 sm:p-6 lg:p-8 overflow-x-hidden">
        <motion.div
          key={activeTab}
          initial={reduceMotion ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
        >
          {activeTab === 'master' && (
            <MasterResumeHub
              resume={masterResume}
              layoutConfig={layoutConfig}
              versions={versions}
              lastUpdatedAt={masterUpdatedAt}
              saving={savingMaster}
              onChangeResume={(next) => {
                setMasterResume(next);
                setTailoredResume(next);
              }}
              onPersistMasterResume={handlePersistMasterResume}
              onRestoreVersion={handleRestoreVersion}
              onOpenStudio={() => setActiveTab('studio')}
              onOpenMatchStudio={() => setActiveTab('match')}
            />
          )}

          {activeTab === 'match' && (
            <JdMatchStudio
              masterResume={masterResume}
              tailoredResume={tailoredResume}
              jd={activeJd}
              analysis={matchAnalysis}
              savingApp={savingApp}
              onChangeJd={setActiveJd}
              onChangeTailoredResume={setTailoredResume}
              onChangeAnalysis={setMatchAnalysis}
              onPromoteBulletToMaster={handlePromoteBulletToMaster}
              onSaveToTracker={handleSaveActiveMatchToTracker}
              onOpenStudio={() => setActiveTab('studio')}
            />
          )}

          {activeTab === 'studio' && (
            <ResumeStudio
              resume={tailoredResume}
              layoutConfig={layoutConfig}
              activeJd={activeJd}
              savingMaster={savingMaster}
              onChangeResume={setTailoredResume}
              onChangeLayout={setLayoutConfig}
              onSaveToMaster={handlePersistMasterResume}
            />
          )}

          {activeTab === 'tracker' && (
            <ApplicationTracker
              applications={applications}
              masterResume={masterResume}
              onCreateApplication={handleCreateApplication}
              onUpdateApplication={handleUpdateApplication}
              onDeleteApplication={handleDeleteApplication}
              onUpsertRound={handleUpsertRound}
              onDeleteRound={handleDeleteRound}
              onLoadApplicationIntoWorkspace={(app) => {
                setTailoredResume(app.tailoredResume);
                setLayoutConfig(app.templateConfig || DEFAULT_CLIENT_LAYOUT);
                setActiveJd({
                  title: app.jobTitle,
                  company: app.company,
                  location: app.location,
                  jobUrl: app.jobUrl,
                  rawText: app.jdRawText,
                  structured: app.jdStructured,
                });
                setMatchAnalysis(app.matchAnalysis);
                setCoverLetter(app.coverLetter);
                setSurveyQuestions(app.surveyQuestions || []);
                setActiveTab('studio');
                toast.success(`Loaded tailored draft for ${app.jobTitle} at ${app.company}.`);
              }}
            />
          )}

          {activeTab === 'cover' && (
            <CoverLetterStudio
              resume={tailoredResume}
              jd={activeJd}
              surveyQuestions={surveyQuestions}
              coverLetter={coverLetter}
              onChangeCoverLetter={setCoverLetter}
            />
          )}

          {activeTab === 'prep' && (
            <InterviewPrepStudio
              resume={tailoredResume}
              jd={activeJd}
              questions={surveyQuestions}
              onChangeQuestions={setSurveyQuestions}
            />
          )}

          {activeTab === 'analytics' && (
            <CareerAnalytics
              applications={applications}
              masterResume={masterResume}
              versionCount={versions.length}
            />
          )}

          {activeTab === 'privacy' && profile && (
            <PrivacyCenter
              key={`${profile.id}-${profile.updatedAt}`}
              profile={profile}
              settings={settings}
              auditLogs={auditLogs}
              onProfileUpdated={setProfile}
              onSettingsUpdated={(next) => {
                setSettings(next);
                if (next.theme) setTheme(next.theme);
              }}
            />
          )}
        </motion.div>
      </main>
    </div>
  );
}
