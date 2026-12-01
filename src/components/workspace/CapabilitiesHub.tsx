'use client';

import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowUpRight,
  Briefcase,
  Check,
  Download,
  ExternalLink,
  Eye,
  FileText,
  History,
  LayoutGrid,
  Mail,
  MapPin,
  MessageSquare,
  PenLine,
  Phone,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button, Panel } from '@/components/ui/Primitives';
import PreparingLoader from '@/components/animations/PreparingLoader';
import A4Templates from '@/components/resume/A4Templates';
import { sampleResume } from '@/lib/sample-data';
import {
  fileToUploadedDoc,
  formatShortDate,
  persistUploadedResumeCopy,
  safeExternalUrl,
} from '@/lib/workspace-helpers';
import type {
  CertificationItem,
  EducationItem,
  ExperienceItem,
  ProjectItem,
  ResumeData,
  ResumeLayoutConfig,
  ResumeVersionRecord,
  UploadedResumeCopy,
} from '@/types';

interface CapabilitiesHubProps {
  resume: ResumeData;
  layoutConfig: ResumeLayoutConfig;
  versions: ResumeVersionRecord[];
  uploadedDocuments?: UploadedResumeCopy[];
  deleteUploadsAfterParse?: boolean;
  applicationsCount: number;
  lastUpdatedAt: string | null;
  saving: boolean;
  onChangeResume: (next: ResumeData) => void;
  onPersistCapabilities: (
    nextResume: ResumeData,
    source?: ResumeVersionRecord['source'],
    summaryNote?: string
  ) => Promise<void>;
  onRestoreVersion: (versionId: string) => Promise<void>;
  onDocumentSaved?: (doc: UploadedResumeCopy) => void;
  onDeleteUploadedDocument?: (assetPath: string) => Promise<void>;
  onLaunchGuidedFlow: () => void;
  onOpenSharpen: () => void;
  onCreateNewResume: () => void;
  onOpenCompare: () => void;
}

export default function CapabilitiesHub({
  resume,
  layoutConfig,
  versions,
  uploadedDocuments = [],
  deleteUploadsAfterParse = false,
  applicationsCount,
  lastUpdatedAt,
  saving,
  onChangeResume,
  onPersistCapabilities,
  onRestoreVersion,
  onDocumentSaved,
  onDeleteUploadedDocument,
  onLaunchGuidedFlow,
  onOpenSharpen,
  onCreateNewResume,
  onOpenCompare,
}: CapabilitiesHubProps) {
  const [viewMode, setViewMode] = useState<'portfolio' | 'resume' | 'edit'>('portfolio');
  const [showHistory, setShowHistory] = useState(false);
  const [showUploadedModal, setShowUploadedModal] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<UploadedResumeCopy | null>(null);
  const [deletingAssetPath, setDeletingAssetPath] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  // Edit form helpers
  const [skillInput, setSkillInput] = useState('');
  const [skillBucket, setSkillBucket] = useState<keyof ResumeData['skills']>('technical');

  const totalSkills =
    resume.skills.technical.length +
    resume.skills.tools.length +
    resume.skills.soft.length +
    resume.skills.languages.length;

  async function handleQuickImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setImporting(true);
    try {
      const doc = await fileToUploadedDoc(file);
      const copyPromise = persistUploadedResumeCopy(doc, deleteUploadsAfterParse);
      const res = await fetch('/api/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'extract_resume',
          document: doc,
          preservePhoto: {
            showPhoto: resume.personal.showPhoto,
            photoShape: resume.personal.photoShape,
            photoAssetPath: resume.personal.photoAssetPath,
            photoUrl: resume.personal.photoUrl,
          },
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || 'Could not import resume.');
      const savedCopy = await copyPromise;
      if (savedCopy) {
        onDocumentSaved?.(savedCopy);
      }
      const extracted: ResumeData = json.data.resume;

      // Craft a fresh summary & organized capabilities from the imported resume
      let crafted = extracted;
      try {
        const synthRes = await fetch('/api/ai', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'synthesize_capabilities',
            payload: {
              fullName: extracted.personal.fullName || resume.personal.fullName || 'Candidate',
              jobTitle: extracted.personal.jobTitle || '',
              email: extracted.personal.email || resume.personal.email || '',
              phone: extracted.personal.phone || '',
              location: extracted.personal.location || '',
              linkedin: extracted.personal.linkedin || '',
              github: extracted.personal.github || '',
              website: extracted.personal.website || '',
              casualRoles: extracted.experiences.map((exp) => ({
                company: exp.company,
                role: exp.role,
                location: exp.location,
                startDate: exp.startDate,
                endDate: exp.endDate,
                current: exp.current,
                casualDescription: exp.bullets.join('\n'),
              })),
              rawSkills: [
                ...extracted.skills.technical,
                ...extracted.skills.tools,
                ...extracted.skills.soft,
              ],
              baseResume: extracted,
            },
          }),
        });
        const synthJson = await synthRes.json();
        if (synthRes.ok && synthJson.data?.resume) {
          crafted = synthJson.data.resume;
        }
      } catch {
        // Keep extracted resume cleanly if enrichment fails
      }

      onChangeResume(crafted);
      await onPersistCapabilities(crafted, 'upload_import', `Created Capabilities & Resume from ${file.name}`);
      toast.success('Created fresh Capabilities & Resume from uploaded document.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setImporting(false);
    }
  }

  function addSkillTag() {
    const clean = skillInput.trim();
    if (!clean) return;
    if (!resume.skills[skillBucket].includes(clean)) {
      onChangeResume({
        ...resume,
        skills: {
          ...resume.skills,
          [skillBucket]: [...resume.skills[skillBucket], clean],
        },
      });
    }
    setSkillInput('');
  }

  function removeSkillTag(bucket: keyof ResumeData['skills'], value: string) {
    onChangeResume({
      ...resume,
      skills: {
        ...resume.skills,
        [bucket]: resume.skills[bucket].filter((s) => s !== value),
      },
    });
  }

  function addExperience() {
    const item: ExperienceItem = {
      id: `exp-${Date.now()}`,
      company: '',
      role: '',
      location: '',
      startDate: '',
      endDate: 'Present',
      current: true,
      bullets: [''],
    };
    onChangeResume({ ...resume, experiences: [item, ...resume.experiences] });
  }

  function updateExperience(idx: number, patch: Partial<ExperienceItem>) {
    const next = [...resume.experiences];
    next[idx] = { ...next[idx], ...patch };
    onChangeResume({ ...resume, experiences: next });
  }

  function addProject() {
    const item: ProjectItem = {
      id: `proj-${Date.now()}`,
      name: '',
      description: '',
      techStack: [],
      link: '',
      bullets: [''],
    };
    onChangeResume({ ...resume, projects: [...resume.projects, item] });
  }

  function addEducation() {
    const item: EducationItem = {
      id: `edu-${Date.now()}`,
      institution: '',
      degree: '',
      field: '',
      gradYear: '',
      gpa: '',
    };
    onChangeResume({ ...resume, education: [...resume.education, item] });
  }

  function addCertification() {
    const item: CertificationItem = {
      id: `cert-${Date.now()}`,
      name: '',
      issuer: '',
      year: '',
    };
    onChangeResume({ ...resume, certifications: [...resume.certifications, item] });
  }

  const displayName = resume.personal.fullName.trim() || 'Your Profile';
  const initials = displayName
    .split(/\s+/)
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <div className="max-w-5xl mx-auto space-y-10 pb-16">
      <PreparingLoader
        visible={importing}
        title="Reading Resume"
        stages={['Capturing details...', 'Updating Capabilities...']}
      />

      {/* Profile Dashboard Hero Strip */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-8 border-b border-[var(--rc-border)]">
        <div className="flex items-start gap-5">
          <div className="w-16 h-16 rounded-full border border-[var(--rc-border-strong)] bg-[var(--rc-surface)]/80 backdrop-blur flex items-center justify-center overflow-hidden shrink-0">
            {resume.personal.photoUrl ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={resume.personal.photoUrl}
                alt={displayName}
                className="w-full h-full object-cover"
              />
            ) : (
              <span className="text-lg font-light tracking-wider text-[var(--rc-accent)]">
                {initials || 'S'}
              </span>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-mono uppercase tracking-[0.2em] text-[var(--rc-text-subtle)]">
              Capabilities
            </div>
            <h1 className="text-3xl sm:text-4xl font-light tracking-[-0.03em] text-[var(--rc-text)]">
              {displayName}
            </h1>
            {resume.personal.jobTitle && (
              <p className="text-sm text-[var(--rc-accent)] font-medium">
                {resume.personal.jobTitle}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-xs text-[var(--rc-text-muted)]">
              {resume.personal.location && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5" /> {resume.personal.location}
                </span>
              )}
              {resume.personal.email && (
                <span className="inline-flex items-center gap-1">
                  <Mail className="w-3.5 h-3.5" /> {resume.personal.email}
                </span>
              )}
              {resume.personal.phone && (
                <span className="inline-flex items-center gap-1">
                  <Phone className="w-3.5 h-3.5" /> {resume.personal.phone}
                </span>
              )}
              {[
                { label: 'LinkedIn', url: safeExternalUrl(resume.personal.linkedin) },
                { label: 'GitHub', url: safeExternalUrl(resume.personal.github) },
                { label: 'Website', url: safeExternalUrl(resume.personal.website) },
              ]
                .filter((l) => Boolean(l.url))
                .map((lnk) => (
                  <a
                    key={lnk.label}
                    href={lnk.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 hover:text-[var(--rc-text)] transition-colors"
                  >
                    {lnk.label} <ExternalLink className="w-3 h-3" />
                  </a>
                ))}
            </div>
          </div>
        </div>

        {/* Mode Switcher + Clean Quick Actions */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex p-1 rounded-full border border-[var(--rc-border-strong)] bg-[var(--rc-surface)]/80 backdrop-blur">
            <button
              type="button"
              onClick={() => setViewMode('portfolio')}
              className={`inline-flex items-center gap-1.5 h-8 px-3.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                viewMode === 'portfolio'
                  ? 'bg-[var(--rc-text)] text-[var(--rc-bg)]'
                  : 'text-[var(--rc-text-muted)] hover:text-[var(--rc-text)]'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Portfolio</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('resume')}
              className={`inline-flex items-center gap-1.5 h-8 px-3.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                viewMode === 'resume'
                  ? 'bg-[var(--rc-text)] text-[var(--rc-bg)]'
                  : 'text-[var(--rc-text-muted)] hover:text-[var(--rc-text)]'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Resume</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('edit')}
              className={`inline-flex items-center gap-1.5 h-8 px-3.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                viewMode === 'edit'
                  ? 'bg-[var(--rc-text)] text-[var(--rc-bg)]'
                  : 'text-[var(--rc-text-muted)] hover:text-[var(--rc-text)]'
              }`}
            >
              <PenLine className="w-3.5 h-3.5" />
              <span>Edit</span>
            </button>
          </div>
        </div>
      </section>

      {/* Dashboard Metrics & Utility Row (Open Minimalist Typography — zero heavy cards) */}
      <div className="flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="flex flex-wrap items-center gap-6 text-[var(--rc-text-muted)]">
          <span>
            <strong className="font-semibold text-[var(--rc-text)]">{resume.experiences.length}</strong>{' '}
            Experiences
          </span>
          <span>
            <strong className="font-semibold text-[var(--rc-text)]">{totalSkills}</strong> Skills
          </span>
          <span>
            <strong className="font-semibold text-[var(--rc-text)]">{resume.projects.length}</strong>{' '}
            Projects
          </span>
          <span>
            <strong className="font-semibold text-[var(--rc-text)]">{applicationsCount}</strong>{' '}
            Applications Tracked
          </span>
          {lastUpdatedAt && (
            <span className="text-[var(--rc-text-subtle)]">Updated {formatShortDate(lastUpdatedAt)}</span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="ghost"
            icon={<MessageSquare className="w-3.5 h-3.5" />}
            onClick={onLaunchGuidedFlow}
          >
            Guided Recording
          </Button>
          <Button
            size="sm"
            variant="ghost"
            icon={<History className="w-3.5 h-3.5" />}
            onClick={() => setShowHistory((v) => !v)}
          >
            History ({versions.length})
          </Button>
          <Button
            size="sm"
            variant="ghost"
            icon={<Eye className="w-3.5 h-3.5" />}
            onClick={() => {
              setPreviewDoc(uploadedDocuments[0] || null);
              setShowUploadedModal(true);
            }}
          >
            Uploaded Resume ({uploadedDocuments.length})
          </Button>
          <Button
            size="sm"
            variant="secondary"
            icon={<Sparkles className="w-3.5 h-3.5" />}
            onClick={onOpenCompare}
          >
            Compare Role
          </Button>
          <Button
            size="sm"
            variant="primary"
            icon={<ArrowUpRight className="w-3.5 h-3.5" />}
            onClick={onOpenSharpen}
          >
            Sharpen
          </Button>
        </div>
      </div>

      {/* Optional Snapshot History Drawer */}
      {showHistory && (
        <Panel className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--rc-text-muted)]">
              Saved Snapshots
            </h3>
            <button
              type="button"
              onClick={() => setShowHistory(false)}
              className="text-xs text-[var(--rc-text-muted)] hover:text-[var(--rc-text)]"
            >
              Close
            </button>
          </div>
          {versions.length === 0 ? (
            <p className="text-xs text-[var(--rc-text-muted)]">No previous snapshots saved yet.</p>
          ) : (
            <div className="divide-y divide-[var(--rc-border)] border border-[var(--rc-border)] rounded-[10px] overflow-hidden">
              {versions.map((ver) => (
                <div
                  key={ver.id}
                  className="px-4 py-3 bg-[var(--rc-bg)]/60 flex items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="font-medium text-[var(--rc-text)]">
                      v{ver.versionNumber} · {ver.summaryNote || 'Snapshot'}
                    </div>
                    <div className="text-[11px] text-[var(--rc-text-subtle)]">
                      {formatShortDate(ver.createdAt)} · {ver.resume.experiences.length} roles
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={<RotateCcw className="w-3 h-3" />}
                    onClick={() => onRestoreVersion(ver.id)}
                  >
                    Restore
                  </Button>
                </div>
              ))}
            </div>
          )}
        </Panel>
      )}

      {/* VIEW 1: EDITORIAL PORTFOLIO SHOWCASE */}
      {viewMode === 'portfolio' && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
          className="space-y-14"
        >
          {/* About Narrative */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-6 pt-2">
            <div className="md:col-span-3 text-[11px] font-mono uppercase tracking-[0.18em] text-[var(--rc-text-subtle)]">
              Overview
            </div>
            <div className="md:col-span-9">
              {resume.summary ? (
                <p className="text-base sm:text-lg font-light leading-relaxed text-[var(--rc-text)] max-w-2xl">
                  {resume.summary}
                </p>
              ) : (
                <div className="text-sm text-[var(--rc-text-muted)] flex items-center gap-3">
                  <span>No narrative summary recorded yet.</span>
                  <Button size="sm" variant="secondary" onClick={onLaunchGuidedFlow}>
                    Record Capabilities
                  </Button>
                </div>
              )}
            </div>
          </div>

          {/* Core Capabilities / Skills */}
          {totalSkills > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 pt-8 border-t border-[var(--rc-border)]">
              <div className="md:col-span-3 text-[11px] font-mono uppercase tracking-[0.18em] text-[var(--rc-text-subtle)]">
                Capabilities
              </div>
              <div className="md:col-span-9 grid grid-cols-1 sm:grid-cols-2 gap-6">
                {(
                  [
                    { label: 'Technical', items: resume.skills.technical },
                    { label: 'Tools & Cloud', items: resume.skills.tools },
                    { label: 'Leadership', items: resume.skills.soft },
                    { label: 'Languages', items: resume.skills.languages },
                  ] as const
                )
                  .filter((g) => g.items.length > 0)
                  .map((grp) => (
                    <div key={grp.label} className="space-y-2.5">
                      <div className="text-xs font-medium text-[var(--rc-text-muted)]">
                        {grp.label}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {grp.items.map((item) => (
                          <span
                            key={item}
                            className="px-2.5 py-1 rounded-full border border-[var(--rc-border-strong)] bg-[var(--rc-surface)]/75 text-xs text-[var(--rc-text)]"
                          >
                            {item}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {/* Experience Timeline */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-6 pt-8 border-t border-[var(--rc-border)]">
            <div className="md:col-span-3 text-[11px] font-mono uppercase tracking-[0.18em] text-[var(--rc-text-subtle)]">
              Experience
            </div>
            <div className="md:col-span-9 space-y-8">
              {resume.experiences.length === 0 ? (
                <p className="text-sm text-[var(--rc-text-muted)]">
                  No work experiences recorded yet.
                </p>
              ) : (
                resume.experiences.map((exp) => (
                  <div
                    key={exp.id}
                    className="grid grid-cols-1 sm:grid-cols-12 gap-3 pb-7 border-b border-[var(--rc-border)]/70 last:border-b-0"
                  >
                    <div className="sm:col-span-4 space-y-1">
                      <div className="text-sm font-medium text-[var(--rc-text)]">
                        {exp.company || 'Organization'}
                      </div>
                      <div className="text-xs font-mono text-[var(--rc-text-subtle)]">
                        {[exp.startDate, exp.current ? 'Present' : exp.endDate]
                          .filter(Boolean)
                          .join(' — ')}
                      </div>
                      {exp.location && (
                        <div className="text-xs text-[var(--rc-text-muted)]">{exp.location}</div>
                      )}
                    </div>
                    <div className="sm:col-span-8 space-y-2">
                      <div className="text-base font-medium text-[var(--rc-text)]">
                        {exp.role || 'Role'}
                      </div>
                      {exp.bullets.filter(Boolean).length > 0 && (
                        <ul className="space-y-1.5 text-xs sm:text-sm text-[var(--rc-text-muted)] leading-relaxed list-disc pl-4">
                          {exp.bullets.filter(Boolean).map((b, bi) => (
                            <li key={bi}>{b}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Projects */}
          {resume.projects.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 pt-8 border-t border-[var(--rc-border)]">
              <div className="md:col-span-3 text-[11px] font-mono uppercase tracking-[0.18em] text-[var(--rc-text-subtle)]">
                Selected Work
              </div>
              <div className="md:col-span-9 grid grid-cols-1 sm:grid-cols-2 gap-6">
                {resume.projects.map((proj) => {
                  const link = safeExternalUrl(proj.link);
                  return (
                    <div
                      key={proj.id}
                      className="p-5 rounded-[14px] border border-[var(--rc-border)] bg-[var(--rc-surface)]/70 backdrop-blur space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-sm font-semibold text-[var(--rc-text)]">{proj.name}</h3>
                        {link && (
                          <a
                            href={link}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[var(--rc-accent)] hover:opacity-80"
                          >
                            <ArrowUpRight className="w-4 h-4" />
                          </a>
                        )}
                      </div>
                      {proj.description && (
                        <p className="text-xs text-[var(--rc-text-muted)] leading-relaxed">
                          {proj.description}
                        </p>
                      )}
                      {proj.bullets.filter(Boolean).length > 0 && (
                        <ul className="space-y-1 text-xs text-[var(--rc-text-muted)] list-disc pl-4">
                          {proj.bullets.filter(Boolean).map((b, bi) => (
                            <li key={bi}>{b}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Education & Credentials */}
          {(resume.education.length > 0 || resume.certifications.length > 0) && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 pt-8 border-t border-[var(--rc-border)]">
              <div className="md:col-span-3 text-[11px] font-mono uppercase tracking-[0.18em] text-[var(--rc-text-subtle)]">
                Education
              </div>
              <div className="md:col-span-9 grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs">
                {resume.education.map((edu) => (
                  <div key={edu.id} className="space-y-0.5">
                    <div className="text-sm font-medium text-[var(--rc-text)]">{edu.institution}</div>
                    <div className="text-[var(--rc-text-muted)]">
                      {[edu.degree, edu.field].filter(Boolean).join(' · ')}
                    </div>
                    <div className="font-mono text-[var(--rc-text-subtle)]">{edu.gradYear}</div>
                  </div>
                ))}
                {resume.certifications.map((cert) => (
                  <div key={cert.id} className="space-y-0.5">
                    <div className="text-sm font-medium text-[var(--rc-text)]">{cert.name}</div>
                    <div className="text-[var(--rc-text-muted)]">
                      {[cert.issuer, cert.year].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </motion.div>
      )}

      {/* VIEW 2: CLEAN SIMPLE RESUME MODE */}
      {viewMode === 'resume' && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[var(--rc-text-muted)]">
              Simple Resume View — switch to Sharpen to customize pages, formats, or start a new draft.
            </span>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                onClick={onCreateNewResume}
                icon={<Plus className="w-3.5 h-3.5" />}
              >
                Create New Resume
              </Button>
              <Button
                size="sm"
                variant="primary"
                onClick={onOpenSharpen}
                icon={<ArrowUpRight className="w-3.5 h-3.5" />}
              >
                Open in Sharpen
              </Button>
            </div>
          </div>
          <div className="overflow-auto rounded-[16px] border border-[var(--rc-border)] bg-[var(--rc-bg-subtle)] p-6 flex justify-center">
            <div className="shadow-2xl">
              <A4Templates resume={resume} layout={layoutConfig} elementId="samarth-capabilities-resume" />
            </div>
          </div>
        </motion.div>
      )}

      {/* VIEW 3: DIRECT INLINE EDITOR MODE */}
      {viewMode === 'edit' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <label className="inline-flex items-center gap-2 h-8 px-3 rounded-[9px] border border-[var(--rc-border-strong)] bg-[var(--rc-surface)]/80 text-xs font-medium cursor-pointer hover:bg-[var(--rc-surface-elevated)]">
                <Upload className="w-3.5 h-3.5 text-[var(--rc-accent)]" />
                Import PDF / DOCX
                <input
                  type="file"
                  accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
                  onChange={handleQuickImport}
                  className="hidden"
                />
              </label>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  onChangeResume(sampleResume);
                  toast.message('Starter sample loaded — click Save to keep changes.');
                }}
              >
                Load Sample
              </Button>
            </div>
            <Button
              variant="primary"
              size="sm"
              loading={saving}
              icon={<Save className="w-3.5 h-3.5" />}
              onClick={() => onPersistCapabilities(resume, 'manual_edit', 'Updated Capabilities')}
            >
              Save Capabilities
            </Button>
          </div>

          <Panel className="p-6 space-y-4">
            <h3 className="text-sm font-medium text-[var(--rc-text)]">Identity &amp; Summary</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {[
                { key: 'fullName', label: 'Full Name' },
                { key: 'jobTitle', label: 'Title' },
                { key: 'email', label: 'Email' },
                { key: 'phone', label: 'Phone' },
                { key: 'location', label: 'Location' },
                { key: 'linkedin', label: 'LinkedIn URL' },
                { key: 'github', label: 'GitHub URL' },
                { key: 'website', label: 'Website' },
              ].map((f) => (
                <input
                  key={f.key}
                  type="text"
                  placeholder={f.label}
                  value={String(resume.personal[f.key as keyof ResumeData['personal']] ?? '')}
                  onChange={(e) =>
                    onChangeResume({
                      ...resume,
                      personal: { ...resume.personal, [f.key]: e.target.value },
                    })
                  }
                  className="h-9 px-3 rounded-[8px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg)] text-xs"
                />
              ))}
            </div>
            <textarea
              rows={3}
              value={resume.summary}
              placeholder="Summary"
              onChange={(e) => onChangeResume({ ...resume, summary: e.target.value })}
              className="w-full p-3 rounded-[8px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg)] text-xs leading-relaxed"
            />
          </Panel>

          <Panel className="p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-medium text-[var(--rc-text)]">Skills</h3>
              <div className="flex items-center gap-2">
                <select
                  value={skillBucket}
                  onChange={(e) => setSkillBucket(e.target.value as keyof ResumeData['skills'])}
                  className="h-8 px-2.5 rounded-[8px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg)] text-xs"
                >
                  <option value="technical">Technical</option>
                  <option value="tools">Tools</option>
                  <option value="soft">Leadership</option>
                  <option value="languages">Languages</option>
                </select>
                <input
                  type="text"
                  value={skillInput}
                  onChange={(e) => setSkillInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addSkillTag();
                    }
                  }}
                  placeholder="Add skill + Enter"
                  className="h-8 px-3 rounded-[8px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg)] text-xs w-44"
                />
                <Button size="sm" variant="secondary" icon={<Plus className="w-3.5 h-3.5" />} onClick={addSkillTag}>
                  Add
                </Button>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(['technical', 'tools', 'soft', 'languages'] as const).flatMap((b) =>
                resume.skills[b].map((s) => (
                  <span
                    key={`${b}-${s}`}
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border border-[var(--rc-border-strong)] bg-[var(--rc-bg)] text-xs"
                  >
                    {s}
                    <button
                      type="button"
                      onClick={() => removeSkillTag(b, s)}
                      className="text-[var(--rc-text-subtle)] hover:text-[var(--rc-danger)]"
                    >
                      ×
                    </button>
                  </span>
                ))
              )}
            </div>
          </Panel>

          <Panel className="p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-medium text-[var(--rc-text)] flex items-center gap-2">
                <Briefcase className="w-4 h-4 text-[var(--rc-accent)]" />
                Experiences
              </h3>
              <Button size="sm" variant="secondary" icon={<Plus className="w-3.5 h-3.5" />} onClick={addExperience}>
                Add Role
              </Button>
            </div>
            <div className="space-y-4">
              {resume.experiences.map((exp, idx) => (
                <div
                  key={exp.id}
                  className="p-4 rounded-[12px] border border-[var(--rc-border)] bg-[var(--rc-bg)]/60 space-y-2.5"
                >
                  <div className="flex justify-between items-center text-xs">
                    <span className="font-medium">{exp.role || 'Role'}</span>
                    <button
                      type="button"
                      onClick={() =>
                        onChangeResume({
                          ...resume,
                          experiences: resume.experiences.filter((_, i) => i !== idx),
                        })
                      }
                      className="text-[var(--rc-text-subtle)] hover:text-[var(--rc-danger)]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
                    <input
                      type="text"
                      value={exp.role}
                      placeholder="Role"
                      onChange={(e) => updateExperience(idx, { role: e.target.value })}
                      className="h-8 px-2.5 rounded-[7px] border border-[var(--rc-border-strong)] bg-[var(--rc-surface)] text-xs"
                    />
                    <input
                      type="text"
                      value={exp.company}
                      placeholder="Company"
                      onChange={(e) => updateExperience(idx, { company: e.target.value })}
                      className="h-8 px-2.5 rounded-[7px] border border-[var(--rc-border-strong)] bg-[var(--rc-surface)] text-xs"
                    />
                    <input
                      type="text"
                      value={exp.location}
                      placeholder="Location"
                      onChange={(e) => updateExperience(idx, { location: e.target.value })}
                      className="h-8 px-2.5 rounded-[7px] border border-[var(--rc-border-strong)] bg-[var(--rc-surface)] text-xs"
                    />
                    <input
                      type="text"
                      value={exp.startDate}
                      placeholder="Start"
                      onChange={(e) => updateExperience(idx, { startDate: e.target.value })}
                      className="h-8 px-2.5 rounded-[7px] border border-[var(--rc-border-strong)] bg-[var(--rc-surface)] text-xs"
                    />
                    <input
                      type="text"
                      value={exp.endDate}
                      placeholder="End"
                      onChange={(e) => updateExperience(idx, { endDate: e.target.value })}
                      className="h-8 px-2.5 rounded-[7px] border border-[var(--rc-border-strong)] bg-[var(--rc-surface)] text-xs"
                    />
                  </div>
                  <textarea
                    rows={3}
                    value={exp.bullets.join('\n')}
                    placeholder="Highlights (one per line)"
                    onChange={(e) => updateExperience(idx, { bullets: e.target.value.split('\n') })}
                    className="w-full p-2.5 rounded-[8px] border border-[var(--rc-border-strong)] bg-[var(--rc-surface)] text-xs"
                  />
                </div>
              ))}
            </div>
          </Panel>

          <Panel className="p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-medium text-[var(--rc-text)]">
                Projects, Education &amp; Certifications
              </h3>
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" onClick={addProject}>
                  + Project
                </Button>
                <Button size="sm" variant="secondary" onClick={addEducation}>
                  + Education
                </Button>
                <Button size="sm" variant="secondary" onClick={addCertification}>
                  + Cert
                </Button>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              {resume.projects.map((p, idx) => (
                <div key={p.id} className="p-3 rounded-[10px] border border-[var(--rc-border)] bg-[var(--rc-bg)]/60 space-y-2">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={p.name}
                      placeholder="Project name"
                      onChange={(e) => {
                        const next = [...resume.projects];
                        next[idx] = { ...next[idx], name: e.target.value };
                        onChangeResume({ ...resume, projects: next });
                      }}
                      className="flex-1 h-8 px-2.5 rounded-[7px] border border-[var(--rc-border-strong)] bg-[var(--rc-surface)]"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        onChangeResume({ ...resume, projects: resume.projects.filter((_, i) => i !== idx) })
                      }
                      className="text-[var(--rc-text-subtle)] hover:text-[var(--rc-danger)]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <input
                    type="text"
                    value={p.description}
                    placeholder="Description"
                    onChange={(e) => {
                      const next = [...resume.projects];
                      next[idx] = { ...next[idx], description: e.target.value };
                      onChangeResume({ ...resume, projects: next });
                    }}
                    className="w-full h-8 px-2.5 rounded-[7px] border border-[var(--rc-border-strong)] bg-[var(--rc-surface)]"
                  />
                </div>
              ))}
              {resume.education.map((edu, idx) => (
                <div key={edu.id} className="p-3 rounded-[10px] border border-[var(--rc-border)] bg-[var(--rc-bg)]/60 space-y-2">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={edu.institution}
                      placeholder="Institution"
                      onChange={(e) => {
                        const next = [...resume.education];
                        next[idx] = { ...next[idx], institution: e.target.value };
                        onChangeResume({ ...resume, education: next });
                      }}
                      className="flex-1 h-8 px-2.5 rounded-[7px] border border-[var(--rc-border-strong)] bg-[var(--rc-surface)]"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        onChangeResume({ ...resume, education: resume.education.filter((_, i) => i !== idx) })
                      }
                      className="text-[var(--rc-text-subtle)] hover:text-[var(--rc-danger)]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={edu.degree}
                      placeholder="Degree"
                      onChange={(e) => {
                        const next = [...resume.education];
                        next[idx] = { ...next[idx], degree: e.target.value };
                        onChangeResume({ ...resume, education: next });
                      }}
                      className="h-8 px-2.5 rounded-[7px] border border-[var(--rc-border-strong)] bg-[var(--rc-surface)]"
                    />
                    <input
                      type="text"
                      value={edu.gradYear}
                      placeholder="Year"
                      onChange={(e) => {
                        const next = [...resume.education];
                        next[idx] = { ...next[idx], gradYear: e.target.value };
                        onChangeResume({ ...resume, education: next });
                      }}
                      className="h-8 px-2.5 rounded-[7px] border border-[var(--rc-border-strong)] bg-[var(--rc-surface)]"
                    />
                  </div>
                </div>
              ))}
              {resume.certifications.map((cert, idx) => (
                <div key={cert.id} className="p-3 rounded-[10px] border border-[var(--rc-border)] bg-[var(--rc-bg)]/60 space-y-2">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={cert.name}
                      placeholder="Certification"
                      onChange={(e) => {
                        const next = [...resume.certifications];
                        next[idx] = { ...next[idx], name: e.target.value };
                        onChangeResume({ ...resume, certifications: next });
                      }}
                      className="flex-1 h-8 px-2.5 rounded-[7px] border border-[var(--rc-border-strong)] bg-[var(--rc-surface)]"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        onChangeResume({
                          ...resume,
                          certifications: resume.certifications.filter((_, i) => i !== idx),
                        })
                      }
                      className="text-[var(--rc-text-subtle)] hover:text-[var(--rc-danger)]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </Panel>

          <div className="flex justify-end">
            <Button
              variant="primary"
              loading={saving}
              icon={<Check className="w-4 h-4" />}
              onClick={() => onPersistCapabilities(resume, 'manual_edit', 'Updated Capabilities')}
            >
              Save Changes
            </Button>
          </div>
        </div>
      )}

      {/* Uploaded Resume Copy Viewer Modal */}
      {showUploadedModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Uploaded Resume Copies"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
        >
          <div className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-[16px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg-elevated)] shadow-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[var(--rc-border)] flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-[var(--rc-text)]">
                  Saved Uploaded Resumes
                </h3>
                <p className="text-[11px] text-[var(--rc-text-muted)]">
                  {deleteUploadsAfterParse
                    ? 'Auto-delete after parse is enabled in Privacy Controls.'
                    : 'Private copies of your uploaded source resumes stored in your encrypted vault.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowUploadedModal(false)}
                aria-label="Close uploaded resume viewer"
                className="w-8 h-8 rounded-[8px] flex items-center justify-center border border-[var(--rc-border)] text-[var(--rc-text-muted)] hover:text-[var(--rc-text)] hover:bg-[var(--rc-surface)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {uploadedDocuments.length === 0 ? (
              <div className="p-8 text-center space-y-3">
                <FileText className="w-8 h-8 mx-auto text-[var(--rc-text-subtle)]" />
                <div className="text-sm font-medium text-[var(--rc-text)]">
                  No uploaded resume copies saved yet
                </div>
                <p className="text-xs text-[var(--rc-text-muted)] max-w-md mx-auto">
                  When you upload a PDF or DOCX resume to import or rebuild your Capabilities, a
                  private copy is saved here automatically so you can view or download it anytime.
                </p>
              </div>
            ) : (
              <div className="flex-1 min-h-0 grid md:grid-cols-[260px_1fr] divide-y md:divide-y-0 md:divide-x divide-[var(--rc-border)]">
                <div className="p-3 space-y-2 overflow-y-auto max-h-[65vh]">
                  {uploadedDocuments.map((doc) => {
                    const active = previewDoc?.storagePath === doc.storagePath;
                    const sizeKb = Math.max(1, Math.round(doc.byteSize / 1024));
                    return (
                      <div
                        key={doc.storagePath}
                        className={`p-3 rounded-[10px] border transition ${
                          active
                            ? 'border-[var(--rc-accent)] bg-[var(--rc-accent-soft)]'
                            : 'border-[var(--rc-border)] bg-[var(--rc-surface)] hover:border-[var(--rc-border-strong)]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setPreviewDoc(doc)}
                          className="w-full text-left space-y-1"
                        >
                          <div className="text-xs font-medium text-[var(--rc-text)] truncate">
                            {doc.fileName}
                          </div>
                          <div className="text-[11px] text-[var(--rc-text-subtle)]">
                            {formatShortDate(doc.createdAt)} · {sizeKb} KB
                          </div>
                        </button>
                        <div className="mt-2 flex items-center justify-between gap-2">
                          {doc.viewUrl && (
                            <a
                              href={doc.viewUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] text-[var(--rc-accent)] hover:underline"
                            >
                              <Download className="w-3 h-3" /> Open / Download
                            </a>
                          )}
                          {onDeleteUploadedDocument && (
                            <button
                              type="button"
                              disabled={deletingAssetPath === doc.storagePath}
                              onClick={async () => {
                                setDeletingAssetPath(doc.storagePath);
                                try {
                                  await onDeleteUploadedDocument(doc.storagePath);
                                  if (previewDoc?.storagePath === doc.storagePath) {
                                    const remaining = uploadedDocuments.filter(
                                      (d) => d.storagePath !== doc.storagePath
                                    );
                                    setPreviewDoc(remaining[0] || null);
                                  }
                                } finally {
                                  setDeletingAssetPath(null);
                                }
                              }}
                              className="inline-flex items-center gap-1 text-[11px] text-[var(--rc-text-muted)] hover:text-[var(--rc-danger)]"
                            >
                              <Trash2 className="w-3 h-3" />
                              {deletingAssetPath === doc.storagePath ? 'Removing...' : 'Remove'}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="p-4 flex flex-col min-h-[380px] bg-[var(--rc-bg)]/50">
                  {previewDoc ? (
                    previewDoc.viewUrl && previewDoc.mimeType === 'application/pdf' ? (
                      <iframe
                        src={previewDoc.viewUrl}
                        title={previewDoc.fileName}
                        className="w-full flex-1 min-h-[460px] rounded-[10px] border border-[var(--rc-border)] bg-white"
                      />
                    ) : (
                      <div className="flex-1 flex flex-col items-center justify-center text-center p-6 space-y-3">
                        <FileText className="w-10 h-10 text-[var(--rc-accent)]" />
                        <div className="text-sm font-medium text-[var(--rc-text)]">
                          {previewDoc.fileName}
                        </div>
                        <p className="text-xs text-[var(--rc-text-muted)] max-w-sm">
                          Browser inline preview is available for PDF files. Use Open / Download
                          below to open this document in your local viewer.
                        </p>
                        {previewDoc.viewUrl && (
                          <a
                            href={previewDoc.viewUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[9px] bg-[var(--rc-accent)] text-[#09090b] text-xs font-semibold hover:opacity-90"
                          >
                            <Download className="w-3.5 h-3.5" /> Open / Download File
                          </a>
                        )}
                      </div>
                    )
                  ) : (
                    <div className="flex-1 flex items-center justify-center text-xs text-[var(--rc-text-muted)]">
                      Select an uploaded resume on the left to inspect it.
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
