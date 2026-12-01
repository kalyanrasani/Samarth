'use client';

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { toast } from 'sonner';
import {
  ArrowLeft,
  ArrowRight,
  FileUp,
  MessageSquare,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/Primitives';
import PreparingLoader from '@/components/animations/PreparingLoader';
import { fileToUploadedDoc, persistUploadedResumeCopy } from '@/lib/workspace-helpers';
import type { ResumeData, UploadedResumeCopy } from '@/types';

interface CasualRoleDraft {
  id: string;
  company: string;
  role: string;
  location: string;
  startDate: string;
  endDate: string;
  current: boolean;
  casualDescription: string;
}

interface CapabilitiesOnboardingProps {
  initialResume: ResumeData;
  defaultEmail?: string;
  defaultName?: string;
  deleteUploadsAfterParse?: boolean;
  onDocumentSaved?: (doc: UploadedResumeCopy) => void;
  onComplete: (synthesized: ResumeData, note: string) => Promise<void>;
  onSkip: () => void;
}

type OnboardingStep =
  | 'welcome'
  | 'identity'
  | 'reach'
  | 'roles'
  | 'skills'
  | 'extras';

const SLOW_FADE = {
  initial: { opacity: 0, y: 14 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -10 },
  transition: { duration: 0.42, ease: [0.22, 1, 0.36, 1] as const },
};

function buildLocalFallbackResume(
  base: ResumeData,
  identity: { fullName: string; jobTitle: string },
  reach: { email: string; phone: string; location: string; website: string; linkedin: string; github: string },
  roles: CasualRoleDraft[],
  skills: string[],
  projectsNote: string,
  educationNote: string
): ResumeData {
  const cleanedRoles = roles
    .filter((r) => r.company.trim() || r.role.trim() || r.casualDescription.trim())
    .map((r, idx) => ({
      id: r.id || `exp-${idx + 1}`,
      company: r.company.trim(),
      role: r.role.trim(),
      location: r.location.trim(),
      startDate: r.startDate.trim(),
      endDate: r.current ? 'Present' : r.endDate.trim(),
      current: r.current,
      bullets: r.casualDescription
        .split(/\n+|[.!?]\s+/)
        .map((s) => s.trim())
        .filter(Boolean),
    }));

  const fallbackSummary =
    base.summary.trim() ||
    [
      identity.jobTitle ? `${identity.jobTitle}` : 'Focused practitioner',
      skills.length > 0 ? `skilled in ${skills.slice(0, 5).join(', ')}` : '',
      cleanedRoles.length > 0
        ? `with hands-on experience across ${cleanedRoles.map((r) => r.company || r.role).filter(Boolean).slice(0, 2).join(' and ')}.`
        : '.',
    ]
      .filter(Boolean)
      .join(' ');

  return {
    ...base,
    personal: {
      ...base.personal,
      fullName: identity.fullName.trim() || base.personal.fullName,
      jobTitle: identity.jobTitle.trim() || base.personal.jobTitle,
      email: reach.email.trim() || base.personal.email,
      phone: reach.phone.trim() || base.personal.phone,
      location: reach.location.trim() || base.personal.location,
      website: reach.website.trim() || base.personal.website || '',
      linkedin: reach.linkedin.trim() || base.personal.linkedin || '',
      github: reach.github.trim() || base.personal.github || '',
    },
    summary: fallbackSummary,
    skills: {
      technical: skills.length > 0 ? skills : base.skills.technical,
      tools: base.skills.tools,
      soft: base.skills.soft,
      languages: base.skills.languages,
    },
    experiences: cleanedRoles.length > 0 ? cleanedRoles : base.experiences,
    projects:
      projectsNote.trim() && base.projects.length === 0
        ? [
            {
              id: `proj-${Date.now()}`,
              name: 'Highlighted Work',
              description: projectsNote.trim(),
              techStack: skills.slice(0, 4),
              link: '',
              bullets: [],
            },
          ]
        : base.projects,
    education:
      educationNote.trim() && base.education.length === 0
        ? [
            {
              id: `edu-${Date.now()}`,
              institution: educationNote.trim(),
              degree: '',
              field: '',
              gradYear: '',
              gpa: '',
            },
          ]
        : base.education,
  };
}

export default function CapabilitiesOnboarding({
  initialResume,
  defaultEmail = '',
  defaultName = '',
  deleteUploadsAfterParse = false,
  onDocumentSaved,
  onComplete,
  onSkip,
}: CapabilitiesOnboardingProps) {
  const [step, setStep] = useState<OnboardingStep>('welcome');
  const [stepQueue, setStepQueue] = useState<OnboardingStep[]>([
    'identity',
    'reach',
    'roles',
    'skills',
    'extras',
  ]);
  const [missingHints, setMissingHints] = useState<string[]>([]);
  const [hasUploadedResume, setHasUploadedResume] = useState(false);

  const [baseResume, setBaseResume] = useState<ResumeData>(initialResume);
  const [identity, setIdentity] = useState({
    fullName: initialResume.personal.fullName || defaultName,
    jobTitle: initialResume.personal.jobTitle || '',
  });
  const [reach, setReach] = useState({
    email: initialResume.personal.email || defaultEmail,
    phone: initialResume.personal.phone || '',
    location: initialResume.personal.location || '',
    linkedin: initialResume.personal.linkedin || '',
    github: initialResume.personal.github || '',
    website: initialResume.personal.website || '',
  });
  const [roles, setRoles] = useState<CasualRoleDraft[]>(
    initialResume.experiences.length > 0
      ? initialResume.experiences.map((e) => ({
          id: e.id,
          company: e.company,
          role: e.role,
          location: e.location,
          startDate: e.startDate,
          endDate: e.endDate,
          current: e.current,
          casualDescription: e.bullets.join('. '),
        }))
      : [
          {
            id: 'exp-1',
            company: '',
            role: '',
            location: '',
            startDate: '',
            endDate: '',
            current: false,
            casualDescription: '',
          },
        ]
  );
  const [skills, setSkills] = useState<string[]>([
    ...initialResume.skills.technical,
    ...initialResume.skills.tools,
    ...initialResume.skills.soft,
  ]);
  const [skillDraft, setSkillDraft] = useState('');
  const [projectsNote, setProjectsNote] = useState('');
  const [educationNote, setEducationNote] = useState('');

  const [importing, setImporting] = useState(false);
  const [synthesizing, setSynthesizing] = useState(false);

  async function handleResumeUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    setImporting(true);
    try {
      const doc = await fileToUploadedDoc(file);
      const [res, savedCopy] = await Promise.all([
        fetch('/api/ai', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'extract_resume', document: doc }),
        }),
        persistUploadedResumeCopy(doc, deleteUploadsAfterParse),
      ]);
      if (savedCopy && onDocumentSaved) {
        onDocumentSaved(savedCopy);
      }
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || 'Could not read resume.');

      const extracted: ResumeData = json.data.resume;
      setBaseResume(extracted);
      setHasUploadedResume(true);

      const nextIdentity = {
        fullName: extracted.personal.fullName || defaultName,
        jobTitle: extracted.personal.jobTitle || '',
      };
      const nextReach = {
        email: extracted.personal.email || defaultEmail,
        phone: extracted.personal.phone || '',
        location: extracted.personal.location || '',
        linkedin: extracted.personal.linkedin || '',
        github: extracted.personal.github || '',
        website: extracted.personal.website || '',
      };
      const nextRoles: CasualRoleDraft[] =
        extracted.experiences.length > 0
          ? extracted.experiences.map((exp) => ({
              id: exp.id,
              company: exp.company,
              role: exp.role,
              location: exp.location,
              startDate: exp.startDate,
              endDate: exp.endDate,
              current: exp.current,
              casualDescription: exp.bullets.join('\n'),
            }))
          : [
              {
                id: 'exp-1',
                company: '',
                role: '',
                location: '',
                startDate: '',
                endDate: '',
                current: false,
                casualDescription: '',
              },
            ];
      const nextSkills = Array.from(
        new Set([
          ...extracted.skills.technical,
          ...extracted.skills.tools,
          ...extracted.skills.soft,
        ])
      );

      setIdentity(nextIdentity);
      setReach(nextReach);
      setRoles(nextRoles);
      setSkills(nextSkills);

      // Identify missing pieces gently so we only ask follow-up questions for gaps
      const gaps: OnboardingStep[] = [];
      const hints: string[] = [];

      if (!nextIdentity.fullName.trim() || !nextIdentity.jobTitle.trim()) {
        gaps.push('identity');
        hints.push('name or current focus');
      }
      if (!nextReach.email.trim() || !nextReach.location.trim()) {
        gaps.push('reach');
        hints.push('contact location');
      }
      if (
        extracted.experiences.length === 0 ||
        extracted.experiences.some((exp) => exp.bullets.length === 0)
      ) {
        gaps.push('roles');
        hints.push('details on what you worked on');
      }
      if (nextSkills.length === 0) {
        gaps.push('skills');
        hints.push('key skills');
      }

      if (gaps.length === 0) {
        setMissingHints([]);
        setStepQueue(['extras']);
        setStep('extras');
        toast.success('Got your resume details — review optional extras, then craft your fresh summary & resume.');
        return;
      }

      if (!gaps.includes('extras')) {
        gaps.push('extras');
      }
      setMissingHints(hints);
      setStepQueue(gaps);
      setStep(gaps[0]);
      toast.success('Got most of your details — let us fill in a couple missing pieces.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Resume import failed.');
    } finally {
      setImporting(false);
    }
  }

  function advanceStep() {
    const idx = stepQueue.indexOf(step);
    if (idx < 0) {
      setStep(stepQueue[0] || 'identity');
      return;
    }
    if (idx < stepQueue.length - 1) {
      setStep(stepQueue[idx + 1]);
    } else {
      void finishAndSynthesize();
    }
  }

  function prevStep() {
    const idx = stepQueue.indexOf(step);
    if (idx <= 0) {
      setStep('welcome');
      return;
    }
    setStep(stepQueue[idx - 1]);
  }

  function addSkill() {
    const clean = skillDraft.trim();
    if (!clean) return;
    if (!skills.includes(clean)) {
      setSkills((prev) => [...prev, clean]);
    }
    setSkillDraft('');
  }

  async function finishAndSynthesize() {
    setSynthesizing(true);
    try {
      const res = await fetch('/api/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'synthesize_capabilities',
          payload: {
            fullName: identity.fullName.trim() || 'Candidate',
            jobTitle: identity.jobTitle.trim(),
            email: reach.email.trim(),
            phone: reach.phone.trim(),
            location: reach.location.trim(),
            linkedin: reach.linkedin.trim(),
            github: reach.github.trim(),
            website: reach.website.trim(),
            casualRoles: roles.filter(
              (r) => r.company.trim() || r.role.trim() || r.casualDescription.trim()
            ),
            rawSkills: skills,
            projectsNote: projectsNote.trim() || undefined,
            educationNote: educationNote.trim() || undefined,
            baseResume: hasUploadedResume ? baseResume : undefined,
          },
        }),
      });
      const json = await res.json();
      if (res.ok && json.data?.resume) {
        await onComplete(json.data.resume, 'Recorded capabilities from guided session');
        return;
      }

      // Graceful local composition fallback if AI consent is paused
      const fallback = buildLocalFallbackResume(
        baseResume,
        identity,
        reach,
        roles,
        skills,
        projectsNote,
        educationNote
      );
      await onComplete(fallback, 'Recorded capabilities');
    } catch {
      const fallback = buildLocalFallbackResume(
        baseResume,
        identity,
        reach,
        roles,
        skills,
        projectsNote,
        educationNote
      );
      await onComplete(fallback, 'Recorded capabilities');
    } finally {
      setSynthesizing(false);
    }
  }

  const currentIdx = stepQueue.indexOf(step);
  const progressPct =
    step === 'welcome'
      ? 10
      : Math.min(100, Math.round(((currentIdx + 1) / Math.max(1, stepQueue.length)) * 100));

  return (
    <div className="min-h-[82vh] flex flex-col justify-between max-w-2xl mx-auto px-2 py-4">
      <PreparingLoader
        visible={importing || synthesizing}
        title={importing ? 'Reading Your Resume' : 'Writing Your Profile & Capabilities'}
        stages={
          importing
            ? ['Reading what you shared...', 'Checking if anything needs follow-up...']
            : ['Gathering the details you shared...', 'Crafting your summary & capability highlights...']
        }
      />

      {/* Minimal Top Progress Hairline */}
      <div className="space-y-3">
        <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-[0.18em] text-[var(--rc-text-subtle)]">
          <span>
            {step === 'welcome'
              ? 'Capabilities Setup'
              : `Step ${currentIdx + 1} of ${stepQueue.length}`}
          </span>
          <button
            type="button"
            onClick={onSkip}
            className="hover:text-[var(--rc-text)] transition-colors cursor-pointer"
          >
            Skip for now
          </button>
        </div>
        <div className="h-[2px] w-full bg-[var(--rc-border)] overflow-hidden">
          <div
            className="h-full bg-[var(--rc-accent)] transition-all duration-500 ease-out"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {/* Single Slow-Fade Question Canvas */}
      <div className="my-auto py-10">
        <AnimatePresence mode="wait">
          {step === 'welcome' && (
            <motion.div key="welcome" {...SLOW_FADE} className="space-y-8">
              <div className="space-y-3">
                <p className="text-[11px] font-mono uppercase tracking-[0.22em] text-[var(--rc-accent)]">
                  Welcome to your Samarth
                </p>
                <h1 className="text-4xl sm:text-5xl font-light tracking-[-0.035em] leading-[1.08] text-[var(--rc-text)]">
                  Let&apos;s record your capabilities.
                </h1>
                <p className="text-sm text-[var(--rc-text-muted)] max-w-md leading-relaxed">
                  Share an existing resume so we can pull what&apos;s already there, or answer a few simple questions and we&apos;ll craft your summary for you.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="group p-6 rounded-[16px] border border-[var(--rc-border-strong)] bg-[var(--rc-surface)]/75 backdrop-blur-md hover:border-[var(--rc-accent)] transition-all cursor-pointer space-y-3">
                  <div className="w-9 h-9 rounded-full bg-[var(--rc-accent-soft)] text-[var(--rc-accent)] flex items-center justify-center">
                    <FileUp className="w-4 h-4" />
                  </div>
                  <div className="text-sm font-medium text-[var(--rc-text)]">
                    I have a resume
                  </div>
                  <p className="text-xs text-[var(--rc-text-muted)] leading-relaxed">
                    Upload PDF or DOCX — we&apos;ll only ask follow-up questions if anything is missing.
                  </p>
                  <input
                    type="file"
                    accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
                    onChange={handleResumeUpload}
                    className="hidden"
                  />
                </label>

                <button
                  type="button"
                  onClick={() => {
                    setHasUploadedResume(false);
                    setStepQueue(['identity', 'reach', 'roles', 'skills', 'extras']);
                    setStep('identity');
                  }}
                  className="text-left group p-6 rounded-[16px] border border-[var(--rc-border-strong)] bg-[var(--rc-surface)]/75 backdrop-blur-md hover:border-[var(--rc-accent)] transition-all cursor-pointer space-y-3"
                >
                  <div className="w-9 h-9 rounded-full bg-[var(--rc-accent-soft)] text-[var(--rc-accent)] flex items-center justify-center">
                    <MessageSquare className="w-4 h-4" />
                  </div>
                  <div className="text-sm font-medium text-[var(--rc-text)]">
                    Start a fresh record
                  </div>
                  <p className="text-xs text-[var(--rc-text-muted)] leading-relaxed">
                    Answer short, conversational questions — we&apos;ll shape the summary &amp; highlights.
                  </p>
                </button>
              </div>
            </motion.div>
          )}

          {step === 'identity' && (
            <motion.div key="identity" {...SLOW_FADE} className="space-y-6">
              {hasUploadedResume && missingHints.length > 0 && (
                <p className="text-xs text-[var(--rc-accent)]">
                  We noticed your resume was missing: {missingHints.join(', ')}.
                </p>
              )}
              <div className="space-y-2">
                <h2 className="text-3xl font-light tracking-[-0.03em] text-[var(--rc-text)]">
                  What&apos;s your name, and what work do you focus on?
                </h2>
                <p className="text-xs text-[var(--rc-text-muted)]">
                  Keep your title natural — like &ldquo;Product Designer&rdquo; or &ldquo;Backend Engineer&rdquo;.
                </p>
              </div>

              <div className="space-y-4">
                <input
                  type="text"
                  autoFocus
                  value={identity.fullName}
                  onChange={(e) => setIdentity({ ...identity, fullName: e.target.value })}
                  placeholder="Your full name"
                  className="w-full h-12 px-4 rounded-[12px] border border-[var(--rc-border-strong)] bg-[var(--rc-surface)]/80 backdrop-blur text-sm text-[var(--rc-text)] focus:outline-none focus:border-[var(--rc-accent)]"
                />
                <input
                  type="text"
                  value={identity.jobTitle}
                  onChange={(e) => setIdentity({ ...identity, jobTitle: e.target.value })}
                  placeholder="Your current or target role (e.g. Full Stack Engineer)"
                  className="w-full h-12 px-4 rounded-[12px] border border-[var(--rc-border-strong)] bg-[var(--rc-surface)]/80 backdrop-blur text-sm text-[var(--rc-text)] focus:outline-none focus:border-[var(--rc-accent)]"
                />
              </div>

              <div className="flex items-center justify-between pt-2">
                <Button variant="ghost" size="sm" onClick={prevStep} icon={<ArrowLeft className="w-3.5 h-3.5" />}>
                  Back
                </Button>
                <Button
                  variant="primary"
                  onClick={() => {
                    if (!identity.fullName.trim()) {
                      toast.error('Let us know your name first.');
                      return;
                    }
                    advanceStep();
                  }}
                  icon={<ArrowRight className="w-3.5 h-3.5" />}
                >
                  Continue
                </Button>
              </div>
            </motion.div>
          )}

          {step === 'reach' && (
            <motion.div key="reach" {...SLOW_FADE} className="space-y-6">
              <div className="space-y-2">
                <h2 className="text-3xl font-light tracking-[-0.03em] text-[var(--rc-text)]">
                  How should people reach you?
                </h2>
                <p className="text-xs text-[var(--rc-text-muted)]">
                  Fill whatever applies — leave anything optional blank.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <input
                  type="email"
                  value={reach.email}
                  onChange={(e) => setReach({ ...reach, email: e.target.value })}
                  placeholder="Email address"
                  className="h-11 px-4 rounded-[10px] border border-[var(--rc-border-strong)] bg-[var(--rc-surface)]/80 text-sm"
                />
                <input
                  type="text"
                  value={reach.location}
                  onChange={(e) => setReach({ ...reach, location: e.target.value })}
                  placeholder="City / Country (or Remote)"
                  className="h-11 px-4 rounded-[10px] border border-[var(--rc-border-strong)] bg-[var(--rc-surface)]/80 text-sm"
                />
                <input
                  type="text"
                  value={reach.phone}
                  onChange={(e) => setReach({ ...reach, phone: e.target.value })}
                  placeholder="Phone number (optional)"
                  className="h-11 px-4 rounded-[10px] border border-[var(--rc-border-strong)] bg-[var(--rc-surface)]/80 text-sm"
                />
                <input
                  type="text"
                  value={reach.linkedin}
                  onChange={(e) => setReach({ ...reach, linkedin: e.target.value })}
                  placeholder="LinkedIn or Portfolio URL (optional)"
                  className="h-11 px-4 rounded-[10px] border border-[var(--rc-border-strong)] bg-[var(--rc-surface)]/80 text-sm"
                />
              </div>

              <div className="flex items-center justify-between pt-2">
                <Button variant="ghost" size="sm" onClick={prevStep} icon={<ArrowLeft className="w-3.5 h-3.5" />}>
                  Back
                </Button>
                <Button variant="primary" onClick={advanceStep} icon={<ArrowRight className="w-3.5 h-3.5" />}>
                  Continue
                </Button>
              </div>
            </motion.div>
          )}

          {step === 'roles' && (
            <motion.div key="roles" {...SLOW_FADE} className="space-y-6">
              <div className="space-y-2">
                <h2 className="text-3xl font-light tracking-[-0.03em] text-[var(--rc-text)]">
                  Tell us about a job you&apos;ve done.
                </h2>
                <p className="text-xs text-[var(--rc-text-muted)]">
                  Just explain what you worked on in everyday words — we&apos;ll shape crisp highlights and your summary automatically.
                </p>
              </div>

              <div className="space-y-4 max-h-[48vh] overflow-y-auto pr-1">
                {roles.map((r, idx) => (
                  <div
                    key={r.id}
                    className="p-4 rounded-[14px] border border-[var(--rc-border)] bg-[var(--rc-surface)]/75 space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-[var(--rc-text-muted)]">
                        Role {idx + 1}
                      </span>
                      {roles.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setRoles(roles.filter((_, i) => i !== idx))}
                          className="text-xs text-[var(--rc-text-subtle)] hover:text-[var(--rc-danger)]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        value={r.role}
                        placeholder="What was your role?"
                        onChange={(e) => {
                          const next = [...roles];
                          next[idx] = { ...next[idx], role: e.target.value };
                          setRoles(next);
                        }}
                        className="h-9 px-3 rounded-[8px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg)] text-xs"
                      />
                      <input
                        type="text"
                        value={r.company}
                        placeholder="Where did you work?"
                        onChange={(e) => {
                          const next = [...roles];
                          next[idx] = { ...next[idx], company: e.target.value };
                          setRoles(next);
                        }}
                        className="h-9 px-3 rounded-[8px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg)] text-xs"
                      />
                      <input
                        type="text"
                        value={r.startDate}
                        placeholder="When did you start? (e.g. 2022)"
                        onChange={(e) => {
                          const next = [...roles];
                          next[idx] = { ...next[idx], startDate: e.target.value };
                          setRoles(next);
                        }}
                        className="h-9 px-3 rounded-[8px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg)] text-xs"
                      />
                      <input
                        type="text"
                        value={r.endDate}
                        placeholder="When did it wrap? (or Present)"
                        onChange={(e) => {
                          const next = [...roles];
                          next[idx] = { ...next[idx], endDate: e.target.value };
                          setRoles(next);
                        }}
                        className="h-9 px-3 rounded-[8px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg)] text-xs"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] text-[var(--rc-text-muted)] mb-1">
                        What did you build, handle, or solve there?
                      </label>
                      <textarea
                        rows={3}
                        value={r.casualDescription}
                        placeholder="Write naturally — e.g. I led the checkout redesign, cut load times in half, and worked closely with two designers..."
                        onChange={(e) => {
                          const next = [...roles];
                          next[idx] = { ...next[idx], casualDescription: e.target.value };
                          setRoles(next);
                        }}
                        className="w-full p-3 rounded-[9px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg)] text-xs leading-relaxed"
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <div className="flex items-center gap-2">
                  <Button variant="ghost" size="sm" onClick={prevStep} icon={<ArrowLeft className="w-3.5 h-3.5" />}>
                    Back
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={<Plus className="w-3.5 h-3.5" />}
                    onClick={() =>
                      setRoles((prev) => [
                        ...prev,
                        {
                          id: `exp-${Date.now()}`,
                          company: '',
                          role: '',
                          location: '',
                          startDate: '',
                          endDate: '',
                          current: false,
                          casualDescription: '',
                        },
                      ])
                    }
                  >
                    Add Another Role
                  </Button>
                </div>

                <Button variant="primary" onClick={advanceStep} icon={<ArrowRight className="w-3.5 h-3.5" />}>
                  {currentIdx === stepQueue.length - 1 ? 'Finish & Shape Profile' : 'Continue'}
                </Button>
              </div>
            </motion.div>
          )}

          {step === 'skills' && (
            <motion.div key="skills" {...SLOW_FADE} className="space-y-6">
              <div className="space-y-2">
                <h2 className="text-3xl font-light tracking-[-0.03em] text-[var(--rc-text)]">
                  Which skills or tools do you use comfortably?
                </h2>
                <p className="text-xs text-[var(--rc-text-muted)]">
                  Type a skill and press Enter, or tap any suggestion below.
                </p>
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={skillDraft}
                  onChange={(e) => setSkillDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addSkill();
                    }
                  }}
                  placeholder="e.g. TypeScript, Product Strategy, SQL, Figma..."
                  className="flex-1 h-11 px-4 rounded-[10px] border border-[var(--rc-border-strong)] bg-[var(--rc-surface)]/80 text-sm"
                />
                <Button variant="secondary" onClick={addSkill} icon={<Plus className="w-4 h-4" />}>
                  Add
                </Button>
              </div>

              <div className="flex flex-wrap gap-2">
                {skills.map((sk) => (
                  <span
                    key={sk}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-[var(--rc-border-strong)] bg-[var(--rc-surface)]/80 text-xs"
                  >
                    {sk}
                    <button
                      type="button"
                      onClick={() => setSkills(skills.filter((item) => item !== sk))}
                      className="text-[var(--rc-text-subtle)] hover:text-[var(--rc-danger)]"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>

              <div className="flex items-center justify-between pt-2">
                <Button variant="ghost" size="sm" onClick={prevStep} icon={<ArrowLeft className="w-3.5 h-3.5" />}>
                  Back
                </Button>
                <Button variant="primary" onClick={advanceStep} icon={<ArrowRight className="w-3.5 h-3.5" />}>
                  {currentIdx === stepQueue.length - 1 ? 'Finish & Shape Profile' : 'Continue'}
                </Button>
              </div>
            </motion.div>
          )}

          {step === 'extras' && (
            <motion.div key="extras" {...SLOW_FADE} className="space-y-6">
              <div className="space-y-2">
                <h2 className="text-3xl font-light tracking-[-0.03em] text-[var(--rc-text)]">
                  Any standout projects or education to include?
                </h2>
                <p className="text-xs text-[var(--rc-text-muted)]">
                  Optional — we&apos;ll gather all your notes and write your opening summary next.
                </p>
              </div>

              <div className="space-y-4">
                <textarea
                  rows={3}
                  value={projectsNote}
                  onChange={(e) => setProjectsNote(e.target.value)}
                  placeholder="Projects or side work you're proud of (optional)..."
                  className="w-full p-3.5 rounded-[12px] border border-[var(--rc-border-strong)] bg-[var(--rc-surface)]/80 text-xs leading-relaxed"
                />
                <input
                  type="text"
                  value={educationNote}
                  onChange={(e) => setEducationNote(e.target.value)}
                  placeholder="Degree / University / Certifications (optional)..."
                  className="w-full h-11 px-4 rounded-[10px] border border-[var(--rc-border-strong)] bg-[var(--rc-surface)]/80 text-xs"
                />
              </div>

              <div className="flex items-center justify-between pt-2">
                <Button variant="ghost" size="sm" onClick={prevStep} icon={<ArrowLeft className="w-3.5 h-3.5" />}>
                  Back
                </Button>
                <Button
                  variant="primary"
                  onClick={() => void finishAndSynthesize()}
                  loading={synthesizing}
                  icon={<Sparkles className="w-4 h-4" />}
                >
                  Craft Summary &amp; Create Resume
                </Button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="text-center text-[11px] font-mono text-[var(--rc-text-subtle)]">
        Samarth
      </div>
    </div>
  );
}
