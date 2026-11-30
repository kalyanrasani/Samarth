'use client';

import React, { useMemo, useState } from 'react';
import { toast } from 'sonner';
import {
  AlertCircle,
  ArrowRight,
  BookmarkPlus,
  CheckCircle2,
  GitBranch,
  RotateCcw,
  Sparkles,
  Target,
  Upload,
  Wand2,
} from 'lucide-react';
import { AnimatedNumber, Button, Panel } from '@/components/ui/Primitives';
import PreparingLoader from '@/components/animations/PreparingLoader';
import { fileToUploadedDoc } from '@/lib/workspace-helpers';
import { sampleJobDescription } from '@/lib/sample-data';
import type {
  AnalysisResult,
  ApplicationStatus,
  BulletImprovement,
  JobDescription,
  ResumeData,
  UploadedDocumentInput,
} from '@/types';

interface JdMatchStudioProps {
  masterResume: ResumeData;
  tailoredResume: ResumeData;
  jd: JobDescription;
  analysis: AnalysisResult | null;
  savingApp: boolean;
  onChangeJd: (next: JobDescription) => void;
  onChangeTailoredResume: (next: ResumeData) => void;
  onChangeAnalysis: (next: AnalysisResult) => void;
  onPromoteBulletToMaster: (original: string, improved: string) => Promise<void>;
  onSaveToTracker: (status: ApplicationStatus) => Promise<void>;
  onOpenStudio: () => void;
}

export default function JdMatchStudio({
  masterResume,
  tailoredResume,
  jd,
  analysis,
  savingApp,
  onChangeJd,
  onChangeTailoredResume,
  onChangeAnalysis,
  onPromoteBulletToMaster,
  onSaveToTracker,
  onOpenStudio,
}: JdMatchStudioProps) {
  const [analyzing, setAnalyzing] = useState(false);
  const [optimizing, setOptimizing] = useState(false);
  const [jdUploadedDoc, setJdUploadedDoc] = useState<UploadedDocumentInput | null>(null);
  const [saveStatusChoice, setSaveStatusChoice] = useState<ApplicationStatus>('applied');

  const modifiedBulletCount = useMemo(() => {
    const masterBullets = masterResume.experiences.flatMap((e) => e.bullets);
    const tailoredBullets = tailoredResume.experiences.flatMap((e) => e.bullets);
    let diffs = masterResume.summary !== tailoredResume.summary ? 1 : 0;
    tailoredBullets.forEach((b, i) => {
      if (b !== masterBullets[i]) diffs += 1;
    });
    return diffs;
  }, [masterResume, tailoredResume]);

  async function handleJdFilePick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    try {
      const doc = await fileToUploadedDoc(file);
      setJdUploadedDoc(doc);
      if (doc.mimeType === 'text/plain' && doc.text) {
        onChangeJd({ ...jd, rawText: doc.text });
      }
      toast.success(`Loaded ${file.name} for alignment analysis.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not read JD file.');
    }
  }

  async function handleRunMatch() {
    if (!jdUploadedDoc && !jd.rawText.trim()) {
      toast.error('Paste a Job Description or upload a JD PDF/DOCX first.');
      return;
    }

    setAnalyzing(true);
    try {
      const payload = jdUploadedDoc
        ? {
            action: 'ingest_and_analyze',
            currentResume: tailoredResume,
            jdDocument: jdUploadedDoc,
            jobTitle: jd.title,
            company: jd.company,
          }
        : {
            action: 'analyze',
            resume: tailoredResume,
            jd,
          };

      const res = await fetch('/api/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || 'Could not complete JD alignment evaluation.');

      if (json.data.jd) {
        onChangeJd({
          ...json.data.jd,
          jobUrl: jd.jobUrl,
        });
      }
      onChangeAnalysis(json.data.analysis);
      setJdUploadedDoc(null);
      toast.success('JD alignment scorecard ready.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Analysis failed.');
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleAutoTailor() {
    if (!jd.rawText.trim() && !jd.structured) {
      toast.error('Provide a target Job Description first.');
      return;
    }
    setOptimizing(true);
    try {
      const res = await fetch('/api/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'auto_optimize_resume',
          resume: tailoredResume,
          jd,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || 'Could not tailor resume draft.');
      onChangeTailoredResume(json.data.optimizedResume);
      onChangeAnalysis(json.data.analysis);
      toast.success('Created a tailored draft for this role without changing your Master Resume.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Tailoring failed.');
    } finally {
      setOptimizing(false);
    }
  }

  function applyBulletToTailored(imp: BulletImprovement) {
    let applied = false;
    const nextExps = tailoredResume.experiences.map((exp) => ({
      ...exp,
      bullets: exp.bullets.map((b) => {
        if (b.trim() === imp.original.trim()) {
          applied = true;
          return imp.improved;
        }
        return b;
      }),
    }));
    const nextProjs = tailoredResume.projects.map((p) => ({
      ...p,
      bullets: p.bullets.map((b) => {
        if (b.trim() === imp.original.trim()) {
          applied = true;
          return imp.improved;
        }
        return b;
      }),
    }));

    if (!applied) {
      toast.message('Could not auto-locate exact matching bullet — you can edit it directly in Studio.');
      return;
    }

    onChangeTailoredResume({
      ...tailoredResume,
      experiences: nextExps,
      projects: nextProjs,
    });
    toast.success('Applied tailored phrasing to this role draft.');
  }

  return (
    <div className="space-y-6">
      <PreparingLoader
        visible={analyzing || optimizing}
        title={optimizing ? 'Simmering Tailored Role Upgrades' : 'Preparing Your Role Alignment Recipe'}
      />

      {/* Top Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <h2 className="text-2xl font-light tracking-[-0.025em] text-[var(--rc-text)]">
          Compare Role
        </h2>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] border border-[var(--rc-border)] bg-[var(--rc-surface)]/80 text-xs">
            <GitBranch className="w-3.5 h-3.5 text-[var(--rc-accent)]" />
            <span>
              {modifiedBulletCount === 0
                ? 'Master branch'
                : `${modifiedBulletCount} custom edits`}
            </span>
            {modifiedBulletCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  onChangeTailoredResume(masterResume);
                  toast.message('Reset draft cleanly back to your Master Resume.');
                }}
                className="ml-1 text-[var(--rc-accent)] hover:underline inline-flex items-center gap-0.5"
              >
                <RotateCcw className="w-3 h-3" /> Reset
              </button>
            )}
          </div>

          <Button variant="secondary" size="sm" onClick={onOpenStudio}>
            Open Studio
            <ArrowRight className="w-3.5 h-3.5" />
          </Button>
        </div>
      </div>

      {/* Job Description Input Card */}
      <Panel className="p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-[var(--rc-text)] flex items-center gap-2">
            <Target className="w-4 h-4 text-[var(--rc-accent)]" />
            Target Job Description
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[8px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg)] text-xs font-medium cursor-pointer hover:bg-[var(--rc-surface-elevated)]">
              <Upload className="w-3.5 h-3.5 text-[var(--rc-accent)]" />
              {jdUploadedDoc ? `Attached: ${jdUploadedDoc.fileName}` : 'Upload JD PDF/DOCX'}
              <input
                type="file"
                accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
                onChange={handleJdFilePick}
                className="hidden"
              />
            </label>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                onChangeJd(sampleJobDescription);
                setJdUploadedDoc(null);
              }}
            >
              Use Sample JD
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <input
            type="text"
            value={jd.title}
            onChange={(e) => onChangeJd({ ...jd, title: e.target.value })}
            placeholder="Job Title (e.g. Senior Frontend Engineer)"
            className="h-9 px-3 rounded-[8px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg)] text-xs"
          />
          <input
            type="text"
            value={jd.company}
            onChange={(e) => onChangeJd({ ...jd, company: e.target.value })}
            placeholder="Company Name"
            className="h-9 px-3 rounded-[8px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg)] text-xs"
          />
          <input
            type="text"
            value={jd.location}
            onChange={(e) => onChangeJd({ ...jd, location: e.target.value })}
            placeholder="Location / Remote"
            className="h-9 px-3 rounded-[8px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg)] text-xs"
          />
          <input
            type="url"
            value={jd.jobUrl || ''}
            onChange={(e) => onChangeJd({ ...jd, jobUrl: e.target.value })}
            placeholder="Job Posting URL (optional)"
            className="h-9 px-3 rounded-[8px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg)] text-xs"
          />
        </div>

        <textarea
          rows={6}
          value={jd.rawText}
          onChange={(e) => {
            onChangeJd({ ...jd, rawText: e.target.value, structured: undefined });
            if (jdUploadedDoc) setJdUploadedDoc(null);
          }}
          placeholder="Paste the full job responsibilities, requirements, and preferred qualifications here..."
          className="w-full p-3 rounded-[10px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg)] text-xs leading-relaxed text-[var(--rc-text)] focus:outline-none focus:border-[var(--rc-accent)]"
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Button
              variant="primary"
              icon={<Sparkles className="w-4 h-4" />}
              onClick={handleRunMatch}
              loading={analyzing}
            >
              Evaluate JD vs. Resume Match
            </Button>
            <Button
              variant="secondary"
              icon={<Wand2 className="w-4 h-4" />}
              onClick={handleAutoTailor}
              loading={optimizing}
            >
              Tailor Draft for This Role
            </Button>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={saveStatusChoice}
              onChange={(e) => setSaveStatusChoice(e.target.value as ApplicationStatus)}
              className="h-9 px-2.5 rounded-[8px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg)] text-xs"
            >
              <option value="saved">Save as Saved</option>
              <option value="applied">Mark as Applied</option>
              <option value="interviewing">Mark as Interviewing</option>
            </select>
            <Button
              variant="secondary"
              icon={<BookmarkPlus className="w-4 h-4" />}
              loading={savingApp}
              onClick={() => onSaveToTracker(saveStatusChoice)}
            >
              Save to Tracker
            </Button>
          </div>
        </div>
      </Panel>

      {/* Match Scorecard & Deep Insights */}
      {analysis && (
        <div className="space-y-6">
          {/* 4-Metric Match Overview */}
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
            <Panel className="lg:col-span-2 p-6 flex items-center gap-5">
              <div className="relative w-24 h-24 shrink-0 flex items-center justify-center">
                <svg className="w-24 h-24 -rotate-90" viewBox="0 0 100 100">
                  <circle
                    cx="50"
                    cy="50"
                    r="42"
                    stroke="var(--rc-border-strong)"
                    strokeWidth="8"
                    fill="none"
                  />
                  <circle
                    cx="50"
                    cy="50"
                    r="42"
                    stroke="var(--rc-accent)"
                    strokeWidth="8"
                    strokeLinecap="round"
                    strokeDasharray={264}
                    strokeDashoffset={264 - (264 * analysis.matchScores.overallMatch) / 100}
                    fill="none"
                  />
                </svg>
                <div className="absolute text-xl font-semibold text-[var(--rc-text)]">
                  <AnimatedNumber value={analysis.matchScores.overallMatch} suffix="%" />
                </div>
              </div>
              <div>
                <div className="text-[11px] uppercase tracking-wider font-medium text-[var(--rc-accent)]">
                  Overall JD Match
                </div>
                <div className="text-base font-semibold text-[var(--rc-text)] mt-0.5">
                  {analysis.roleFitVerdict}
                </div>
                <p className="text-xs text-[var(--rc-text-muted)] mt-1 leading-relaxed">
                  {analysis.summaryFeedback}
                </p>
              </div>
            </Panel>

            <div className="lg:col-span-3 grid grid-cols-1 sm:grid-cols-3 gap-4">
              {[
                {
                  label: 'Keyword Coverage',
                  value: analysis.matchScores.keywordCoverage,
                  sub: 'Domain terms reflected cleanly',
                },
                {
                  label: 'Skills Alignment',
                  value: analysis.matchScores.skillsAlignment,
                  sub: 'Required & preferred match',
                },
                {
                  label: 'Experience Relevance',
                  value: analysis.matchScores.experienceRelevance,
                  sub: 'Depth & scope correspondence',
                },
              ].map((card) => (
                <Panel key={card.label} className="p-5 flex flex-col justify-between">
                  <div className="text-xs font-medium text-[var(--rc-text-muted)]">
                    {card.label}
                  </div>
                  <div className="text-2xl font-semibold text-[var(--rc-text)] my-2">
                    <AnimatedNumber value={card.value} suffix="%" />
                  </div>
                  <div className="h-1.5 rounded-full bg-[var(--rc-border)] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[var(--rc-accent)] transition-all duration-500"
                      style={{ width: `${Math.min(100, Math.max(0, card.value))}%` }}
                    />
                  </div>
                  <div className="text-[11px] text-[var(--rc-text-subtle)] mt-2">{card.sub}</div>
                </Panel>
              ))}
            </div>
          </div>

          {/* Skills Categorized Grid + Duplicate Keyword Check */}
          <Panel className="p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[var(--rc-text)]">
                Required vs. Preferred Skills Breakdown
              </h3>
              {analysis.duplicateKeywordsDetected.length > 0 && (
                <div className="text-[11px] text-[var(--rc-warning)] flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5" />
                  Repeated wording noticed: {analysis.duplicateKeywordsDetected.join(', ')}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {(
                [
                  { key: 'technical', title: 'Technical Stack' },
                  { key: 'functional', title: 'Functional & Delivery' },
                  { key: 'interpersonal', title: 'Collaboration & Leadership' },
                ] as const
              ).map((cat) => {
                const group = analysis.skillBreakdown[cat.key];
                return (
                  <div
                    key={cat.key}
                    className="p-4 rounded-[10px] border border-[var(--rc-border)] bg-[var(--rc-bg)] space-y-3 text-xs"
                  >
                    <div className="font-semibold text-[var(--rc-text)]">{cat.title}</div>
                    <div>
                      <div className="text-[11px] text-[var(--rc-success)] font-medium mb-1">
                        Matched ({group.matched.length})
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {group.matched.map((s) => (
                          <span
                            key={s}
                            className="px-2 py-0.5 rounded bg-[var(--rc-success-soft)] text-[var(--rc-success)] text-[11px]"
                          >
                            {s}
                          </span>
                        ))}
                      </div>
                    </div>
                    {group.missingRequired.length > 0 && (
                      <div>
                        <div className="text-[11px] text-[var(--rc-danger)] font-medium mb-1">
                          Missing Required
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {group.missingRequired.map((s) => (
                            <span
                              key={s}
                              className="px-2 py-0.5 rounded bg-[var(--rc-danger-soft)] text-[var(--rc-danger)] text-[11px]"
                            >
                              {s}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                    {group.missingPreferred.length > 0 && (
                      <div>
                        <div className="text-[11px] text-[var(--rc-warning)] font-medium mb-1">
                          Missing Preferred
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {group.missingPreferred.map((s) => (
                            <span
                              key={s}
                              className="px-2 py-0.5 rounded bg-[var(--rc-warning-soft)] text-[var(--rc-warning)] text-[11px]"
                            >
                              {s}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </Panel>

          {/* Evidence Matrix & Career Gap Recommendations */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Panel className="p-6 space-y-3">
              <h3 className="text-sm font-semibold text-[var(--rc-text)]">
                Cited Resume Evidence
              </h3>
              <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                {analysis.evidenceItems.map((ev, i) => (
                  <div
                    key={`${ev.criterion}-${i}`}
                    className="p-3.5 rounded-[10px] border border-[var(--rc-border)] bg-[var(--rc-bg)] text-xs space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[var(--rc-text)]">{ev.criterion}</span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="px-1.5 py-0.5 rounded text-[10px] uppercase bg-[var(--rc-surface)] border border-[var(--rc-border)]">
                          {ev.importance}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-medium uppercase ${
                            ev.status === 'matched'
                              ? 'bg-[var(--rc-success-soft)] text-[var(--rc-success)]'
                              : ev.status === 'partial'
                              ? 'bg-[var(--rc-warning-soft)] text-[var(--rc-warning)]'
                              : 'bg-[var(--rc-danger-soft)] text-[var(--rc-danger)]'
                          }`}
                        >
                          {ev.status}
                        </span>
                      </div>
                    </div>
                    <p className="text-[11px] text-[var(--rc-text-muted)] italic">
                      {ev.evidenceFromResume || 'No direct resume evidence found yet.'}
                    </p>
                  </div>
                ))}
              </div>
            </Panel>

            <Panel className="p-6 space-y-4">
              <h3 className="text-sm font-semibold text-[var(--rc-text)]">
                Gaps &amp; Learning Recommendations
              </h3>
              {analysis.missingQualifications.length > 0 && (
                <div className="p-3 rounded-[10px] border border-[var(--rc-warning)]/30 bg-[var(--rc-warning-soft)] text-xs space-y-1">
                  <div className="font-semibold text-[var(--rc-warning)]">
                    Unmet Qualifications Highlighted
                  </div>
                  <ul className="list-disc pl-4 space-y-0.5 text-[var(--rc-text)]">
                    {analysis.missingQualifications.map((q) => (
                      <li key={q}>{q}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="space-y-2.5">
                {analysis.careerGapRecommendations.map((gap) => (
                  <div
                    key={gap.skill}
                    className="p-3.5 rounded-[10px] border border-[var(--rc-border)] bg-[var(--rc-bg)] text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[var(--rc-text)]">{gap.skill}</span>
                      <span className="text-[10px] uppercase px-1.5 py-0.5 rounded bg-[var(--rc-accent-soft)] text-[var(--rc-accent)] font-medium">
                        {gap.priority} priority
                      </span>
                    </div>
                    <p className="text-[11px] text-[var(--rc-text-muted)]">{gap.reason}</p>
                    <p className="text-[11px] text-[var(--rc-text)] font-medium">
                      Next step: {gap.learningAction}
                    </p>
                  </div>
                ))}
              </div>
            </Panel>
          </div>

          {/* Interactive Before / After Bullet Upgrades */}
          {analysis.bulletImprovements.length > 0 && (
            <Panel className="p-6 space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-[var(--rc-text)]">
                  Suggested Bullet Upgrades (You Choose What Applies)
                </h3>
                <p className="text-xs text-[var(--rc-text-muted)] mt-0.5">
                  Apply an upgrade solely to this job&apos;s tailored draft, or promote strong wording back into your canonical Master Resume.
                </p>
              </div>
              <div className="space-y-3">
                {analysis.bulletImprovements.map((imp) => (
                  <div
                    key={imp.id}
                    className="p-4 rounded-[12px] border border-[var(--rc-border)] bg-[var(--rc-bg)] space-y-3 text-xs"
                  >
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div className="p-3 rounded-[8px] border border-[var(--rc-border)] bg-[var(--rc-surface)]">
                        <div className="text-[10px] uppercase tracking-wider text-[var(--rc-text-subtle)] mb-1">
                          Current Wording
                        </div>
                        <p className="text-[var(--rc-text-muted)] leading-relaxed">{imp.original}</p>
                      </div>
                      <div className="p-3 rounded-[8px] border border-[var(--rc-accent)]/40 bg-[var(--rc-accent-soft)]">
                        <div className="text-[10px] uppercase tracking-wider text-[var(--rc-accent)] mb-1">
                          Tailored Suggestion
                        </div>
                        <p className="text-[var(--rc-text)] leading-relaxed">{imp.improved}</p>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <span className="text-[11px] text-[var(--rc-text-muted)]">{imp.reason}</span>
                      <div className="flex items-center gap-2 shrink-0">
                        <Button
                          size="sm"
                          variant="secondary"
                          icon={<CheckCircle2 className="w-3.5 h-3.5" />}
                          onClick={() => applyBulletToTailored(imp)}
                        >
                          Use in Role Draft
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => onPromoteBulletToMaster(imp.original, imp.improved)}
                        >
                          Promote to Master
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </Panel>
          )}
        </div>
      )}
    </div>
  );
}
