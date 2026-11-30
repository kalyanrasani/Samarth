'use client';

import React, { useState } from 'react';
import { toast } from 'sonner';
import {
  Briefcase,
  Check,
  FileText,
  FolderGit2,
  GraduationCap,
  History,
  PenLine,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { Button, Panel } from '@/components/ui/Primitives';
import PreparingLoader from '@/components/animations/PreparingLoader';
import { fileToUploadedDoc, formatShortDate } from '@/lib/workspace-helpers';
import { sampleResume } from '@/lib/sample-data';
import type {
  CertificationItem,
  EducationItem,
  ExperienceItem,
  ProjectItem,
  ResumeData,
  ResumeLayoutConfig,
  ResumeVersionRecord,
} from '@/types';

interface MasterResumeHubProps {
  resume: ResumeData;
  layoutConfig: ResumeLayoutConfig;
  versions: ResumeVersionRecord[];
  lastUpdatedAt: string | null;
  saving: boolean;
  onChangeResume: (next: ResumeData) => void;
  onPersistMasterResume: (
    nextResume: ResumeData,
    source?: ResumeVersionRecord['source'],
    summaryNote?: string
  ) => Promise<void>;
  onRestoreVersion: (versionId: string) => Promise<void>;
  onOpenStudio: () => void;
  onOpenMatchStudio: () => void;
}

export default function MasterResumeHub({
  resume,
  versions,
  lastUpdatedAt,
  saving,
  onChangeResume,
  onPersistMasterResume,
  onRestoreVersion,
  onOpenStudio,
  onOpenMatchStudio,
}: MasterResumeHubProps) {
  const [importing, setImporting] = useState(false);
  const [skillInput, setSkillInput] = useState('');
  const [skillBucket, setSkillBucket] = useState<keyof ResumeData['skills']>('technical');
  const [showHistory, setShowHistory] = useState(false);

  async function handleImportDocument(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    setImporting(true);
    try {
      const doc = await fileToUploadedDoc(file);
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
      if (!res.ok) throw new Error(json.message || 'Could not extract resume details.');

      const imported: ResumeData = json.data.resume;
      onChangeResume(imported);
      await onPersistMasterResume(imported, 'upload_import', `Imported from ${file.name}`);
      toast.success('Master Resume imported.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Resume import failed.');
    } finally {
      setImporting(false);
    }
  }

  function addSkillTag() {
    const clean = skillInput.trim();
    if (!clean) return;
    if (resume.skills[skillBucket].includes(clean)) {
      setSkillInput('');
      return;
    }
    onChangeResume({
      ...resume,
      skills: {
        ...resume.skills,
        [skillBucket]: [...resume.skills[skillBucket], clean],
      },
    });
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

  function removeExperience(idx: number) {
    onChangeResume({
      ...resume,
      experiences: resume.experiences.filter((_, i) => i !== idx),
    });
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

  const totalSkills =
    resume.skills.technical.length +
    resume.skills.tools.length +
    resume.skills.soft.length +
    resume.skills.languages.length;

  return (
    <div className="space-y-6">
      <PreparingLoader
        visible={importing}
        title="Importing Resume"
        stages={[
          'Reading uploaded file...',
          'Structuring experience, skills & education...',
          'Saving Master Resume...',
        ]}
      />

      {/* Minimal Header & Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-baseline gap-3">
          <h2 className="text-2xl font-light tracking-[-0.025em] text-[var(--rc-text)]">
            Master Resume
          </h2>
          {lastUpdatedAt && (
            <span className="text-[11px] font-mono text-[var(--rc-text-subtle)]">
              Saved {formatShortDate(lastUpdatedAt)}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-2 h-8 px-3 rounded-[9px] border border-[var(--rc-border-strong)] bg-[var(--rc-surface)]/80 text-xs font-medium cursor-pointer hover:bg-[var(--rc-surface-elevated)] transition-colors">
            <Upload className="w-3.5 h-3.5 text-[var(--rc-accent)]" />
            Import PDF / DOCX
            <input
              type="file"
              accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
              onChange={handleImportDocument}
              className="hidden"
            />
          </label>

          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              onChangeResume(sampleResume);
              toast.message('Starter data loaded — click Save to keep changes.');
            }}
          >
            Sample
          </Button>

          <Button
            variant="secondary"
            size="sm"
            icon={<History className="w-3.5 h-3.5" />}
            onClick={() => setShowHistory((v) => !v)}
          >
            History ({versions.length})
          </Button>

          <Button
            variant="secondary"
            size="sm"
            onClick={onOpenStudio}
            icon={<FileText className="w-3.5 h-3.5" />}
          >
            Studio
          </Button>

          <Button
            variant="secondary"
            size="sm"
            onClick={onOpenMatchStudio}
            icon={<Sparkles className="w-3.5 h-3.5" />}
          >
            Compare
          </Button>

          <Button
            variant="primary"
            size="sm"
            loading={saving}
            icon={<Save className="w-3.5 h-3.5" />}
            onClick={() => onPersistMasterResume(resume, 'manual_edit', 'Saved Master Resume updates')}
          >
            Save
          </Button>
        </div>
      </div>

      {/* Subtle Single-Line Summary */}
      <div className="flex flex-wrap items-center gap-6 px-1 text-xs text-[var(--rc-text-muted)]">
        <span><strong className="font-medium text-[var(--rc-text)]">{resume.experiences.length}</strong> Roles</span>
        <span><strong className="font-medium text-[var(--rc-text)]">{totalSkills}</strong> Skills</span>
        <span><strong className="font-medium text-[var(--rc-text)]">{resume.projects.length + resume.certifications.length}</strong> Projects &amp; Certs</span>
      </div>

      {/* Version History Drawer */}
      {showHistory && (
        <Panel className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[var(--rc-text)]">
              Master Resume Version History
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
            <p className="text-xs text-[var(--rc-text-muted)]">
              Save your Master Resume to keep version snapshots.
            </p>
          ) : (
            <div className="divide-y divide-[var(--rc-border)] border border-[var(--rc-border)] rounded-[10px] overflow-hidden">
              {versions.map((ver) => (
                <div
                  key={ver.id}
                  className="px-4 py-3 bg-[var(--rc-bg)] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="font-medium text-[var(--rc-text)]">
                      v{ver.versionNumber} · {ver.summaryNote || 'Snapshot'}
                    </div>
                    <div className="text-[11px] text-[var(--rc-text-subtle)] mt-0.5">
                      {ver.source.replace(/_/g, ' ')} · {formatShortDate(ver.createdAt)} ·{' '}
                      {ver.resume.experiences.length} roles
                    </div>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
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

      {/* Personal & Contact Details */}
      <Panel className="p-6 space-y-4">
        <h3 className="text-sm font-semibold text-[var(--rc-text)] flex items-center gap-2">
          <PenLine className="w-4 h-4 text-[var(--rc-accent)]" />
          Personal Header &amp; Links
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {[
            { key: 'fullName', label: 'Full Name', placeholder: 'Alex Rivera' },
            { key: 'jobTitle', label: 'Professional Title', placeholder: 'Senior Engineer' },
            { key: 'email', label: 'Email', placeholder: 'alex@domain.com' },
            { key: 'phone', label: 'Phone', placeholder: '+1 555-0102' },
            { key: 'location', label: 'Location', placeholder: 'San Francisco, CA' },
            { key: 'linkedin', label: 'LinkedIn URL', placeholder: 'https://linkedin.com/in/...' },
            { key: 'github', label: 'GitHub / Portfolio', placeholder: 'https://github.com/...' },
            { key: 'website', label: 'Website', placeholder: 'https://alexrivera.dev' },
          ].map((f) => (
            <div key={f.key}>
              <label className="block text-[11px] font-medium text-[var(--rc-text-muted)] mb-1">
                {f.label}
              </label>
              <input
                type="text"
                value={String(resume.personal[f.key as keyof ResumeData['personal']] ?? '')}
                placeholder={f.placeholder}
                onChange={(e) =>
                  onChangeResume({
                    ...resume,
                    personal: { ...resume.personal, [f.key]: e.target.value },
                  })
                }
                className="w-full h-9 px-3 rounded-[8px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg)] text-xs text-[var(--rc-text)] focus:outline-none focus:border-[var(--rc-accent)]"
              />
            </div>
          ))}
        </div>

        <div>
          <label className="block text-[11px] font-medium text-[var(--rc-text-muted)] mb-1">
            Master Professional Summary
          </label>
          <textarea
            rows={3}
            value={resume.summary}
            onChange={(e) => onChangeResume({ ...resume, summary: e.target.value })}
            placeholder="Summarize your core domain expertise, scale of impact, and standout achievements..."
            className="w-full p-3 rounded-[8px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg)] text-xs leading-relaxed text-[var(--rc-text)] focus:outline-none focus:border-[var(--rc-accent)]"
          />
        </div>
      </Panel>

      {/* Skills Matrix */}
      <Panel className="p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-[var(--rc-text)]">Skills Inventory</h3>
          <div className="flex items-center gap-2">
            <select
              value={skillBucket}
              onChange={(e) => setSkillBucket(e.target.value as keyof ResumeData['skills'])}
              className="h-8 px-2.5 rounded-[8px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg)] text-xs"
            >
              <option value="technical">Technical</option>
              <option value="tools">Tools &amp; Platforms</option>
              <option value="soft">Leadership &amp; Soft</option>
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
              placeholder="Add skill & press Enter"
              className="h-8 px-3 rounded-[8px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg)] text-xs w-44"
            />
            <Button size="sm" variant="secondary" onClick={addSkillTag}>
              <Plus className="w-3.5 h-3.5" />
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {(
            [
              { key: 'technical', label: 'Technical' },
              { key: 'tools', label: 'Tools & Cloud' },
              { key: 'soft', label: 'Leadership & Interpersonal' },
              { key: 'languages', label: 'Spoken Languages' },
            ] as const
          ).map((bucket) => (
            <div
              key={bucket.key}
              className="p-3.5 rounded-[10px] border border-[var(--rc-border)] bg-[var(--rc-bg)] space-y-2"
            >
              <div className="text-[11px] font-medium text-[var(--rc-text-muted)]">
                {bucket.label}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {resume.skills[bucket.key].length === 0 ? (
                  <span className="text-[11px] text-[var(--rc-text-subtle)]">None added</span>
                ) : (
                  resume.skills[bucket.key].map((item) => (
                    <span
                      key={item}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--rc-surface)] border border-[var(--rc-border-strong)] text-[11px] text-[var(--rc-text)]"
                    >
                      {item}
                      <button
                        type="button"
                        onClick={() => removeSkillTag(bucket.key, item)}
                        className="text-[var(--rc-text-subtle)] hover:text-[var(--rc-danger)]"
                        aria-label={`Remove ${item}`}
                      >
                        ×
                      </button>
                    </span>
                  ))
                )}
              </div>
            </div>
          ))}
        </div>
      </Panel>

      {/* Experience */}
      <Panel className="p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[var(--rc-text)] flex items-center gap-2">
            <Briefcase className="w-4 h-4 text-[var(--rc-accent)]" />
            Work Experience
          </h3>
          <Button size="sm" variant="secondary" icon={<Plus className="w-3.5 h-3.5" />} onClick={addExperience}>
            Add Role
          </Button>
        </div>

        <div className="space-y-4">
          {resume.experiences.map((exp, idx) => (
            <div
              key={exp.id}
              className="p-4 rounded-[12px] border border-[var(--rc-border)] bg-[var(--rc-bg)] space-y-3"
            >
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-[var(--rc-text)]">
                  {exp.role || 'Untitled Role'} {exp.company ? `@ ${exp.company}` : ''}
                </span>
                <button
                  type="button"
                  onClick={() => removeExperience(idx)}
                  className="text-xs text-[var(--rc-text-subtle)] hover:text-[var(--rc-danger)] inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Remove
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                <input
                  type="text"
                  value={exp.role}
                  onChange={(e) => updateExperience(idx, { role: e.target.value })}
                  placeholder="Role Title"
                  className="h-8 px-2.5 rounded-[7px] border border-[var(--rc-border-strong)] bg-[var(--rc-surface)] text-xs"
                />
                <input
                  type="text"
                  value={exp.company}
                  onChange={(e) => updateExperience(idx, { company: e.target.value })}
                  placeholder="Company"
                  className="h-8 px-2.5 rounded-[7px] border border-[var(--rc-border-strong)] bg-[var(--rc-surface)] text-xs"
                />
                <input
                  type="text"
                  value={exp.location}
                  onChange={(e) => updateExperience(idx, { location: e.target.value })}
                  placeholder="Location"
                  className="h-8 px-2.5 rounded-[7px] border border-[var(--rc-border-strong)] bg-[var(--rc-surface)] text-xs"
                />
                <input
                  type="text"
                  value={exp.startDate}
                  onChange={(e) => updateExperience(idx, { startDate: e.target.value })}
                  placeholder="Start (e.g. 2022-03)"
                  className="h-8 px-2.5 rounded-[7px] border border-[var(--rc-border-strong)] bg-[var(--rc-surface)] text-xs"
                />
                <input
                  type="text"
                  value={exp.endDate}
                  onChange={(e) => updateExperience(idx, { endDate: e.target.value })}
                  placeholder="End (or Present)"
                  className="h-8 px-2.5 rounded-[7px] border border-[var(--rc-border-strong)] bg-[var(--rc-surface)] text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[var(--rc-text-muted)] mb-1">
                  Impact Bullets (one per line)
                </label>
                <textarea
                  rows={3}
                  value={exp.bullets.join('\n')}
                  onChange={(e) =>
                    updateExperience(idx, { bullets: e.target.value.split('\n') })
                  }
                  className="w-full p-2.5 rounded-[8px] border border-[var(--rc-border-strong)] bg-[var(--rc-surface)] text-xs leading-relaxed"
                />
              </div>
            </div>
          ))}
        </div>
      </Panel>

      {/* Projects, Education & Certifications Compact Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Panel className="p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[var(--rc-text)] flex items-center gap-2">
              <FolderGit2 className="w-4 h-4 text-[var(--rc-accent)]" />
              Key Projects
            </h3>
            <Button size="sm" variant="secondary" icon={<Plus className="w-3.5 h-3.5" />} onClick={addProject}>
              Add Project
            </Button>
          </div>
          <div className="space-y-3">
            {resume.projects.map((proj, idx) => (
              <div
                key={proj.id}
                className="p-3.5 rounded-[10px] border border-[var(--rc-border)] bg-[var(--rc-bg)] space-y-2"
              >
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={proj.name}
                    placeholder="Project name"
                    onChange={(e) => {
                      const next = [...resume.projects];
                      next[idx] = { ...next[idx], name: e.target.value };
                      onChangeResume({ ...resume, projects: next });
                    }}
                    className="flex-1 h-8 px-2.5 rounded-[7px] border border-[var(--rc-border-strong)] bg-[var(--rc-surface)] text-xs"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      onChangeResume({
                        ...resume,
                        projects: resume.projects.filter((_, i) => i !== idx),
                      })
                    }
                    className="text-xs text-[var(--rc-text-subtle)] hover:text-[var(--rc-danger)] px-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <input
                  type="text"
                  value={proj.description}
                  placeholder="Short outcome-focused summary"
                  onChange={(e) => {
                    const next = [...resume.projects];
                    next[idx] = { ...next[idx], description: e.target.value };
                    onChangeResume({ ...resume, projects: next });
                  }}
                  className="w-full h-8 px-2.5 rounded-[7px] border border-[var(--rc-border-strong)] bg-[var(--rc-surface)] text-xs"
                />
                <textarea
                  rows={2}
                  value={proj.bullets.join('\n')}
                  placeholder="Measurable bullets (one per line)"
                  onChange={(e) => {
                    const next = [...resume.projects];
                    next[idx] = { ...next[idx], bullets: e.target.value.split('\n') };
                    onChangeResume({ ...resume, projects: next });
                  }}
                  className="w-full p-2 rounded-[7px] border border-[var(--rc-border-strong)] bg-[var(--rc-surface)] text-xs"
                />
              </div>
            ))}
          </div>
        </Panel>

        <Panel className="p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[var(--rc-text)] flex items-center gap-2">
              <GraduationCap className="w-4 h-4 text-[var(--rc-accent)]" />
              Education &amp; Certifications
            </h3>
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" onClick={addEducation}>
                + Edu
              </Button>
              <Button size="sm" variant="secondary" onClick={addCertification}>
                + Cert
              </Button>
            </div>
          </div>

          <div className="space-y-3">
            {resume.education.map((edu, idx) => (
              <div
                key={edu.id}
                className="p-3 rounded-[10px] border border-[var(--rc-border)] bg-[var(--rc-bg)] grid grid-cols-1 sm:grid-cols-2 gap-2"
              >
                <input
                  type="text"
                  value={edu.institution}
                  placeholder="Institution"
                  onChange={(e) => {
                    const next = [...resume.education];
                    next[idx] = { ...next[idx], institution: e.target.value };
                    onChangeResume({ ...resume, education: next });
                  }}
                  className="h-8 px-2.5 rounded-[7px] border border-[var(--rc-border-strong)] bg-[var(--rc-surface)] text-xs"
                />
                <input
                  type="text"
                  value={edu.degree}
                  placeholder="Degree (e.g. B.S.)"
                  onChange={(e) => {
                    const next = [...resume.education];
                    next[idx] = { ...next[idx], degree: e.target.value };
                    onChangeResume({ ...resume, education: next });
                  }}
                  className="h-8 px-2.5 rounded-[7px] border border-[var(--rc-border-strong)] bg-[var(--rc-surface)] text-xs"
                />
                <input
                  type="text"
                  value={edu.field}
                  placeholder="Field of study"
                  onChange={(e) => {
                    const next = [...resume.education];
                    next[idx] = { ...next[idx], field: e.target.value };
                    onChangeResume({ ...resume, education: next });
                  }}
                  className="h-8 px-2.5 rounded-[7px] border border-[var(--rc-border-strong)] bg-[var(--rc-surface)] text-xs"
                />
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={edu.gradYear}
                    placeholder="Year"
                    onChange={(e) => {
                      const next = [...resume.education];
                      next[idx] = { ...next[idx], gradYear: e.target.value };
                      onChangeResume({ ...resume, education: next });
                    }}
                    className="flex-1 h-8 px-2.5 rounded-[7px] border border-[var(--rc-border-strong)] bg-[var(--rc-surface)] text-xs"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      onChangeResume({
                        ...resume,
                        education: resume.education.filter((_, i) => i !== idx),
                      })
                    }
                    className="text-xs text-[var(--rc-text-subtle)] hover:text-[var(--rc-danger)] px-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}

            {resume.certifications.map((cert, idx) => (
              <div
                key={cert.id}
                className="p-3 rounded-[10px] border border-[var(--rc-border)] bg-[var(--rc-bg)] grid grid-cols-1 sm:grid-cols-3 gap-2 items-center"
              >
                <input
                  type="text"
                  value={cert.name}
                  placeholder="Certification"
                  onChange={(e) => {
                    const next = [...resume.certifications];
                    next[idx] = { ...next[idx], name: e.target.value };
                    onChangeResume({ ...resume, certifications: next });
                  }}
                  className="h-8 px-2.5 rounded-[7px] border border-[var(--rc-border-strong)] bg-[var(--rc-surface)] text-xs"
                />
                <input
                  type="text"
                  value={cert.issuer}
                  placeholder="Issuer"
                  onChange={(e) => {
                    const next = [...resume.certifications];
                    next[idx] = { ...next[idx], issuer: e.target.value };
                    onChangeResume({ ...resume, certifications: next });
                  }}
                  className="h-8 px-2.5 rounded-[7px] border border-[var(--rc-border-strong)] bg-[var(--rc-surface)] text-xs"
                />
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={cert.year}
                    placeholder="Year"
                    onChange={(e) => {
                      const next = [...resume.certifications];
                      next[idx] = { ...next[idx], year: e.target.value };
                      onChangeResume({ ...resume, certifications: next });
                    }}
                    className="flex-1 h-8 px-2.5 rounded-[7px] border border-[var(--rc-border-strong)] bg-[var(--rc-surface)] text-xs"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      onChangeResume({
                        ...resume,
                        certifications: resume.certifications.filter((_, i) => i !== idx),
                      })
                    }
                    className="text-xs text-[var(--rc-text-subtle)] hover:text-[var(--rc-danger)] px-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      <div className="flex justify-end">
        <Button
          variant="primary"
          loading={saving}
          icon={<Check className="w-4 h-4" />}
          onClick={() => onPersistMasterResume(resume, 'manual_edit', 'Saved Master Resume updates')}
        >
          Save Master Resume
        </Button>
      </div>
    </div>
  );
}
