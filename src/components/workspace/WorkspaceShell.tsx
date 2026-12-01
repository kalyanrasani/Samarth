'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { toast } from 'sonner';
import {
  BarChart3,
  Briefcase,
  FileSignature,
  HelpCircle,
  Layers,
  LogOut,
  Menu,
  PenTool,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import ThreeCanvas from '@/components/ThreeCanvas';
import { Button, Panel, ThemeToggle, WorkspaceSkeleton } from '@/components/ui/Primitives';
import CapabilitiesOnboarding from '@/components/workspace/CapabilitiesOnboarding';
import CapabilitiesHub from '@/components/workspace/CapabilitiesHub';
import JdMatchStudio from '@/components/workspace/JdMatchStudio';
import ResumeStudio from '@/components/resume/ResumeStudio';
import ApplicationTracker from '@/components/applications/ApplicationTracker';
import CoverLetterStudio from '@/components/workspace/CoverLetterStudio';
import InterviewPrepStudio from '@/components/workspace/InterviewPrepStudio';
import CareerAnalytics from '@/components/workspace/CareerAnalytics';
import PrivacyCenter from '@/components/workspace/PrivacyCenter';
import SuperadminConsole from '@/components/workspace/SuperadminConsole';
import { useTheme } from '@/components/ui/Providers';
import { createSupabaseBrowserClient, isSupabaseBrowserConfigured } from '@/lib/supabase/client';
import { clearBrowserEphemeralSession } from '@/lib/supabase/cookie-options';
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
  UploadedResumeCopy,
  UserPrivacySettings,
  UserProfileRecord,
} from '@/types';

type WorkspaceTab =
  | 'capabilities'
  | 'compare'
  | 'sharpen'
  | 'tracker'
  | 'cover'
  | 'prep'
  | 'analytics'
  | 'privacy'
  | 'admin';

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
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('capabilities');
  const [menuOpen, setMenuOpen] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);

  // Persistent backend state
  const [profile, setProfile] = useState<UserProfileRecord | null>(null);
  const [settings, setSettings] = useState<UserPrivacySettings>(DEFAULT_SETTINGS);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);

  const [capabilities, setCapabilities] = useState<ResumeData>(emptyResume);
  const [layoutConfig, setLayoutConfig] = useState<ResumeLayoutConfig>(DEFAULT_CLIENT_LAYOUT);
  const [versions, setVersions] = useState<ResumeVersionRecord[]>([]);
  const [uploadedDocuments, setUploadedDocuments] = useState<UploadedResumeCopy[]>([]);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [capabilitiesUpdatedAt, setCapabilitiesUpdatedAt] = useState<string | null>(null);
  const [savingCapabilities, setSavingCapabilities] = useState(false);

  const [applications, setApplications] = useState<JobApplicationRecord[]>([]);

  // Active role-tailoring draft (branches cleanly from Capabilities)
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
      const bootstrapRes = await fetch('/api/workspace/bootstrap');

      if (bootstrapRes.status === 401 || bootstrapRes.status === 403) {
        const errJson = await bootstrapRes.json().catch(() => ({}));
        if (errJson.error === 'MFA_REQUIRED' || errJson.error === 'UNAUTHORIZED') {
          router.replace('/login?next=/workspace');
          return;
        }
        setAuthError(errJson.message || 'Please complete account verification.');
        return;
      }

      if (bootstrapRes.status === 503) {
        setAuthError('Workspace authentication configuration is pending.');
        return;
      }

      if (!bootstrapRes.ok) {
        throw new Error('Could not load workspace data.');
      }

      const bootstrapJson = await bootstrapRes.json();
      const data = bootstrapJson.data;

      setProfile(data.profile);
      setSettings(data.settings);
      setAuditLogs(data.auditLogs || []);
      setUploadedDocuments(data.documents || []);
      setIsSuperAdmin(Boolean(data.isSuperAdmin));
      if (data.settings?.theme) {
        setTheme(data.settings.theme);
      }

      const loadedRecord = data.masterResume;
      if (loadedRecord) {
        setCapabilities(loadedRecord.resume);
        setTailoredResume(loadedRecord.resume);
        setLayoutConfig(loadedRecord.layoutConfig || DEFAULT_CLIENT_LAYOUT);
        setCapabilitiesUpdatedAt(loadedRecord.updatedAt);

        const isBlank =
          !loadedRecord.resume.personal?.fullName?.trim() &&
          loadedRecord.resume.experiences.length === 0 &&
          !loadedRecord.resume.summary?.trim();
        setShowOnboarding(isBlank);
      } else {
        const seeded: ResumeData = {
          ...emptyResume,
          personal: {
            ...emptyResume.personal,
            fullName: data.profile?.fullName || '',
            jobTitle: data.profile?.headline || '',
            email: data.profile?.email || '',
            phone: data.profile?.phone || '',
            location: data.profile?.location || '',
            photoAssetPath: data.profile?.avatarAssetPath || '',
            photoUrl: data.profile?.avatarSignedUrl || '',
          },
        };
        setCapabilities(seeded);
        setTailoredResume(seeded);
        setShowOnboarding(true);
      }

      setVersions(data.versions || []);
      setApplications(data.applications || []);

      try {
        if (sessionStorage.getItem('samarth:justSignedIn') === '1') {
          sessionStorage.removeItem('samarth:justSignedIn');
          toast.success('Welcome back to Samarth.');
        }
      } catch {
        // Ignore sessionStorage restrictions
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Workspace could not load.');
    } finally {
      setBooting(false);
    }
  }, [router, setTheme]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      if (window.location.hash.includes('type=recovery')) {
        window.location.replace(`/reset-password?mode=update${window.location.hash}`);
        return;
      }
      const qs = new URLSearchParams(window.location.search);
      if (qs.get('confirmed') === '1') {
        toast.success('Email confirmed — welcome to your Samarth.');
      }
    }

    let unsubscribeAuth: (() => void) | undefined;
    if (isSupabaseBrowserConfigured()) {
      const supabase = createSupabaseBrowserClient();
      const { data: sub } = supabase.auth.onAuthStateChange((event) => {
        if (event === 'PASSWORD_RECOVERY') {
          router.replace('/reset-password?mode=update');
        }
      });
      unsubscribeAuth = () => sub.subscription.unsubscribe();
    }

    const t = setTimeout(() => {
      void hydrateWorkspace();
    }, 0);
    return () => {
      clearTimeout(t);
      unsubscribeAuth?.();
    };
  }, [hydrateWorkspace, router]);

  async function handlePersistCapabilities(
    nextResume: ResumeData,
    source: ResumeVersionRecord['source'] = 'manual_edit',
    summaryNote = 'Updated Capabilities'
  ) {
    setSavingCapabilities(true);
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
      setCapabilities(json.data.masterResume.resume);
      setTailoredResume(json.data.masterResume.resume);
      setCapabilitiesUpdatedAt(json.data.masterResume.updatedAt);
      setVersions(json.data.versions || []);
      toast.success('Saved cleanly.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed saving Capabilities.');
    } finally {
      setSavingCapabilities(false);
    }
  }

  async function handleRestoreVersion(versionId: string) {
    setSavingCapabilities(true);
    try {
      const res = await fetch('/api/resumes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'restore', versionId }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message);
      setCapabilities(json.data.masterResume.resume);
      setTailoredResume(json.data.masterResume.resume);
      setCapabilitiesUpdatedAt(json.data.masterResume.updatedAt);
      setVersions(json.data.versions || []);
      toast.success('Snapshot restored.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Restore failed.');
    } finally {
      setSavingCapabilities(false);
    }
  }

  async function handlePromoteBulletToCapabilities(original: string, improved: string) {
    const nextExps = capabilities.experiences.map((exp) => ({
      ...exp,
      bullets: exp.bullets.map((b) => (b.trim() === original.trim() ? improved : b)),
    }));
    const nextRecord = { ...capabilities, experiences: nextExps };
    setCapabilities(nextRecord);
    await handlePersistCapabilities(nextRecord, 'promoted_from_jd', 'Updated bullet from Compare');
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
      toast.success(`Added ${created.jobTitle} at ${created.company}.`);
      return created;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save application.');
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
      toast.success('Application removed.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Remove failed.');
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
      toast.error(err instanceof Error ? err.message : 'Could not save interview round.');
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
      toast.success('Round removed.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Delete failed.');
    }
  }

  async function handleSignOut() {
    clearBrowserEphemeralSession();
    if (isSupabaseBrowserConfigured()) {
      const supabase = createSupabaseBrowserClient();
      await supabase.auth.signOut();
    }
    router.push('/login');
    router.refresh();
  }

  const primaryMenu: { id: WorkspaceTab; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'capabilities', label: 'Capabilities', icon: <Layers className="w-4 h-4" /> },
    { id: 'compare', label: 'Compare', icon: <Sparkles className="w-4 h-4" /> },
    { id: 'sharpen', label: 'Sharpen', icon: <PenTool className="w-4 h-4" /> },
    {
      id: 'tracker',
      label: 'Application Tracker',
      icon: <Briefcase className="w-4 h-4" />,
      badge: applications.length || undefined,
    },
  ];

  const secondaryMenu: { id: WorkspaceTab; label: string; icon: React.ReactNode }[] = [
    { id: 'cover', label: 'Cover Letter', icon: <FileSignature className="w-4 h-4" /> },
    { id: 'prep', label: 'Interview Prep', icon: <HelpCircle className="w-4 h-4" /> },
    { id: 'analytics', label: 'Analytics', icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'privacy', label: 'Account & Privacy', icon: <ShieldCheck className="w-4 h-4" /> },
    ...(isSuperAdmin
      ? [{ id: 'admin' as WorkspaceTab, label: 'Admin Console', icon: <ShieldAlert className="w-4 h-4" /> }]
      : []),
  ];

  const activeLabel =
    [...primaryMenu, ...secondaryMenu].find((m) => m.id === activeTab)?.label || 'Capabilities';

  if (booting) {
    return (
      <div className="min-h-screen bg-[var(--rc-bg)] text-[var(--rc-text)] max-w-5xl mx-auto py-14 px-6">
        <WorkspaceSkeleton />
      </div>
    );
  }

  if (authError) {
    return (
      <div className="min-h-screen bg-[var(--rc-bg)] text-[var(--rc-text)] flex items-center justify-center p-6">
        <Panel className="max-w-md w-full p-6 space-y-4">
          <div className="text-base font-medium text-[var(--rc-text)]">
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
                Home
              </Button>
            </Link>
          </div>
        </Panel>
      </div>
    );
  }

  return (
    <div className="min-h-screen relative bg-[var(--rc-bg)] text-[var(--rc-text)]">
      <ThreeCanvas />

      {/* Minimal Floating Top Bar with Single Left-Side Menu Button */}
      <header className="no-print sticky top-0 z-30 backdrop-blur-md bg-[var(--rc-bg)]/60 border-b border-[var(--rc-border)]/70">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label="Open Samarth menu"
              className="inline-flex items-center gap-2.5 h-9 px-3.5 rounded-full border border-[var(--rc-border-strong)] bg-[var(--rc-surface)]/80 hover:border-[var(--rc-accent)] text-xs font-medium text-[var(--rc-text)] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Menu className="w-4 h-4 text-[var(--rc-accent)] shrink-0" />
              <span className="tracking-[0.16em] uppercase font-semibold">Samarth</span>
              <span className="text-[var(--rc-border-strong)]">/</span>
              <span className="text-[var(--rc-text-muted)] font-normal">{activeLabel}</span>
            </button>
          </div>

          <div className="flex items-center gap-3">
            <ThemeToggle />
          </div>
        </div>
      </header>

      {/* Single Left-Side Slide-Over Drawer Menu */}
      <AnimatePresence>
        {menuOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={() => setMenuOpen(false)}
              className="no-print fixed inset-0 z-40 bg-black/50 backdrop-blur-xs"
            />
            <motion.aside
              initial={reduceMotion ? false : { x: '-100%' }}
              animate={{ x: 0 }}
              exit={reduceMotion ? undefined : { x: '-100%' }}
              transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
              className="no-print fixed top-0 left-0 bottom-0 z-50 w-72 border-r border-[var(--rc-border-strong)] bg-[var(--rc-surface)]/92 backdrop-blur-2xl p-6 flex flex-col justify-between"
            >
              <div className="space-y-8">
                <div className="flex items-center justify-between">
                  <Link
                    href="/"
                    className="inline-flex items-baseline gap-2"
                    onClick={() => setMenuOpen(false)}
                  >
                    <span className="text-xs font-semibold tracking-[0.22em] uppercase text-[var(--rc-text)]">
                      Samarth
                    </span>
                    <span className="text-[11px] text-[var(--rc-text-subtle)]">सामर्थ्य</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => setMenuOpen(false)}
                    aria-label="Close menu"
                    className="h-8 w-8 inline-flex items-center justify-center rounded-full border border-[var(--rc-border)] text-[var(--rc-text-muted)] hover:text-[var(--rc-text)] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Primary 4 Menus */}
                <nav className="space-y-1">
                  {primaryMenu.map((item) => {
                    const active = !showOnboarding && activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setShowOnboarding(false);
                          setActiveTab(item.id);
                          setMenuOpen(false);
                        }}
                        className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-[10px] text-sm font-normal transition-colors cursor-pointer ${
                          active
                            ? 'bg-[var(--rc-accent-soft)] text-[var(--rc-accent)] font-medium'
                            : 'text-[var(--rc-text-muted)] hover:text-[var(--rc-text)] hover:bg-[var(--rc-bg)]/60'
                        }`}
                      >
                        <span className="flex items-center gap-3">
                          {item.icon}
                          <span>{item.label}</span>
                        </span>
                        {item.badge !== undefined && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--rc-surface-elevated)] border border-[var(--rc-border)] text-[var(--rc-text)]">
                            {item.badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </nav>

                <div className="border-t border-[var(--rc-border)] pt-5 space-y-1">
                  {secondaryMenu.map((item) => {
                    const active = !showOnboarding && activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setShowOnboarding(false);
                          setActiveTab(item.id);
                          setMenuOpen(false);
                        }}
                        className={`w-full flex items-center gap-3 px-3.5 py-2 rounded-[10px] text-xs transition-colors cursor-pointer ${
                          active
                            ? 'bg-[var(--rc-accent-soft)] text-[var(--rc-accent)] font-medium'
                            : 'text-[var(--rc-text-muted)] hover:text-[var(--rc-text)] hover:bg-[var(--rc-bg)]/60'
                        }`}
                      >
                        {item.icon}
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="pt-4 border-t border-[var(--rc-border)] space-y-3">
                <div className="px-2">
                  <div className="text-xs font-medium text-[var(--rc-text)] truncate">
                    {profile?.fullName || capabilities.personal.fullName || 'Workspace Member'}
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
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* Main Open Canvas Content */}
      <main className="relative z-10 max-w-7xl mx-auto px-5 sm:px-8 py-8 sm:py-10">
        {showOnboarding ? (
          <CapabilitiesOnboarding
            initialResume={capabilities}
            defaultEmail={profile?.email || ''}
            defaultName={profile?.fullName || ''}
            deleteUploadsAfterParse={settings.deleteUploadsAfterParse}
            onDocumentSaved={(doc) =>
              setUploadedDocuments((prev) => [
                doc,
                ...prev.filter((d) => d.storagePath !== doc.storagePath),
              ])
            }
            onComplete={async (synthesized, note) => {
              setCapabilities(synthesized);
              setTailoredResume(synthesized);
              await handlePersistCapabilities(synthesized, 'manual_edit', note);
              setShowOnboarding(false);
              setActiveTab('capabilities');
            }}
            onSkip={() => {
              setShowOnboarding(false);
              setActiveTab('capabilities');
            }}
          />
        ) : (
          <motion.div
            key={activeTab}
            initial={reduceMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
          >
            {activeTab === 'capabilities' && (
              <CapabilitiesHub
                resume={capabilities}
                layoutConfig={layoutConfig}
                versions={versions}
                uploadedDocuments={uploadedDocuments}
                deleteUploadsAfterParse={settings.deleteUploadsAfterParse}
                applicationsCount={applications.length}
                lastUpdatedAt={capabilitiesUpdatedAt}
                saving={savingCapabilities}
                onChangeResume={(next) => {
                  setCapabilities(next);
                  setTailoredResume(next);
                }}
                onPersistCapabilities={handlePersistCapabilities}
                onRestoreVersion={handleRestoreVersion}
                onDocumentSaved={(doc) =>
                  setUploadedDocuments((prev) => [
                    doc,
                    ...prev.filter((d) => d.storagePath !== doc.storagePath),
                  ])
                }
                onDeleteUploadedDocument={async (storagePath) => {
                  const res = await fetch('/api/documents', {
                    method: 'DELETE',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      bucket: 'samarth-documents',
                      assetPath: storagePath,
                    }),
                  });
                  if (!res.ok) {
                    toast.error('Could not remove uploaded resume copy.');
                    return;
                  }
                  setUploadedDocuments((prev) => prev.filter((d) => d.storagePath !== storagePath));
                  toast.success('Removed uploaded resume copy.');
                }}
                onLaunchGuidedFlow={() => setShowOnboarding(true)}
                onOpenSharpen={() => setActiveTab('sharpen')}
                onCreateNewResume={() => {
                  setTailoredResume({
                    ...capabilities,
                    personal: { ...capabilities.personal },
                    experiences: capabilities.experiences.map((e) => ({
                      ...e,
                      bullets: [...e.bullets],
                    })),
                  });
                  setActiveTab('sharpen');
                  toast.success('Opened a fresh resume draft in Sharpen.');
                }}
                onOpenCompare={() => setActiveTab('compare')}
              />
            )}

            {activeTab === 'compare' && (
              <JdMatchStudio
                masterResume={capabilities}
                tailoredResume={tailoredResume}
                jd={activeJd}
                analysis={matchAnalysis}
                savingApp={savingApp}
                onChangeJd={setActiveJd}
                onChangeTailoredResume={setTailoredResume}
                onChangeAnalysis={setMatchAnalysis}
                onPromoteBulletToMaster={handlePromoteBulletToCapabilities}
                onSaveToTracker={handleSaveActiveMatchToTracker}
                onOpenStudio={() => setActiveTab('sharpen')}
              />
            )}

            {activeTab === 'sharpen' && (
              <ResumeStudio
                resume={tailoredResume}
                masterResume={capabilities}
                layoutConfig={layoutConfig}
                activeJd={activeJd}
                savingMaster={savingCapabilities}
                onChangeResume={setTailoredResume}
                onChangeLayout={setLayoutConfig}
                onSaveToMaster={handlePersistCapabilities}
              />
            )}

            {activeTab === 'tracker' && (
              <ApplicationTracker
                applications={applications}
                masterResume={capabilities}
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
                  setActiveTab('sharpen');
                  toast.success(`Opened tailored draft for ${app.jobTitle} at ${app.company}.`);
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
                masterResume={capabilities}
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

            {activeTab === 'admin' && isSuperAdmin && <SuperadminConsole />}
          </motion.div>
        )}
      </main>
    </div>
  );
}
