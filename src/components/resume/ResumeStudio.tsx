'use client';

import React, { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import {
  DndContext,
  PointerSensor,
  KeyboardSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { toast } from 'sonner';
import {
  Camera,
  Download,
  Eye,
  EyeOff,
  FilePlus2,
  GripVertical,
  Printer,
  Redo2,
  Save,
  Sparkles,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Button, Panel } from '@/components/ui/Primitives';
import A4Templates, {
  type ResumePageSlice,
  type SkillGroupId,
} from '@/components/resume/A4Templates';
import PreparingLoader from '@/components/animations/PreparingLoader';
import {
  RESUME_ACCENT_PALETTES,
  RESUME_TEMPLATE_META,
} from '@/lib/workspace-helpers';
import type {
  JobDescription,
  ResumeAccentId,
  ResumeData,
  ResumeLayoutConfig,
  ResumeSectionKey,
  ResumeVersionRecord,
} from '@/types';

const PAGE_HEIGHT_PX = 1122; // 297mm @ 96dpi
const USABLE_HEIGHT_PX = 1062; // Fills clean margin-to-margin height without leaving bottom gaps

const SECTION_LABELS: Record<ResumeSectionKey, string> = {
  summary: 'Professional Summary',
  experiences: 'Work Experience',
  skills: 'Core Skills',
  projects: 'Projects',
  education: 'Education',
  certifications: 'Certifications',
};

function createEmptySlice(includeHeader = false): ResumePageSlice {
  return {
    includeHeader,
    includeSummary: false,
    includeSkills: false,
    skillGroups: [],
    experienceIds: [],
    projectIds: [],
    includeEducation: false,
    includeCertifications: false,
  };
}

function createFullSlice(resume: ResumeData): ResumePageSlice {
  return {
    includeHeader: true,
    includeSummary: true,
    includeSkills: true,
    skillGroups: ['technical', 'tools', 'soft', 'languages'],
    experienceIds: resume.experiences.map((e) => e.id),
    projectIds: resume.projects.map((p) => p.id),
    includeEducation: true,
    includeCertifications: true,
  };
}

function SortableSectionRow({
  id,
  hidden,
  onToggleHidden,
}: {
  id: ResumeSectionKey;
  hidden: boolean;
  onToggleHidden: (id: ResumeSectionKey) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className="flex items-center justify-between px-3 py-2 rounded-[8px] border border-[var(--rc-border)] bg-[var(--rc-bg)] text-xs"
    >
      <div className="flex items-center gap-2">
        <button
          type="button"
          {...attributes}
          {...listeners}
          aria-label={`Reorder ${SECTION_LABELS[id]}`}
          className="text-[var(--rc-text-subtle)] hover:text-[var(--rc-text)] cursor-grab active:cursor-grabbing"
        >
          <GripVertical className="w-3.5 h-3.5" />
        </button>
        <span className={hidden ? 'line-through text-[var(--rc-text-subtle)]' : 'text-[var(--rc-text)]'}>
          {SECTION_LABELS[id]}
        </span>
      </div>
      <button
        type="button"
        onClick={() => onToggleHidden(id)}
        className="text-[var(--rc-text-muted)] hover:text-[var(--rc-text)]"
        title={hidden ? 'Show section' : 'Hide section'}
      >
        {hidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
      </button>
    </div>
  );
}

interface ResumeStudioProps {
  resume: ResumeData;
  masterResume?: ResumeData;
  layoutConfig: ResumeLayoutConfig;
  activeJd?: JobDescription | null;
  savingMaster: boolean;
  onChangeResume: (next: ResumeData) => void;
  onChangeLayout: (next: ResumeLayoutConfig) => void;
  onSaveToMaster: (
    nextResume: ResumeData,
    source?: ResumeVersionRecord['source'],
    note?: string
  ) => Promise<void>;
}

export default function ResumeStudio({
  resume,
  masterResume,
  layoutConfig,
  activeJd,
  savingMaster,
  onChangeResume,
  onChangeLayout,
  onSaveToMaster,
}: ResumeStudioProps) {
  const [editorTab, setEditorTab] = useState<'design' | 'content'>('design');
  const [zoom, setZoom] = useState(0.72);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [enhancingSummary, setEnhancingSummary] = useState(false);
  const [showNewMenu, setShowNewMenu] = useState(false);
  const [fitOverride, setFitOverride] = useState<{
    sig: string;
    density: ResumeLayoutConfig['density'];
    fontScale: number;
  } | null>(null);
  const [pageSlices, setPageSlices] = useState<ResumePageSlice[]>(() => [createFullSlice(resume)]);

  const layoutSignature = useMemo(
    () =>
      JSON.stringify({
        t: layoutConfig.template,
        d: layoutConfig.density,
        s: layoutConfig.fontScale,
        o: layoutConfig.sectionOrder,
        h: layoutConfig.hiddenSections,
        r: resume,
      }),
    [layoutConfig, resume]
  );

  const isCvFormat = layoutConfig.template === 'specialist-cv';
  const effectiveLayout: ResumeLayoutConfig = useMemo(
    () =>
      !isCvFormat && fitOverride && fitOverride.sig === layoutSignature
        ? {
            ...layoutConfig,
            density: fitOverride.density,
            fontScale: fitOverride.fontScale,
          }
        : layoutConfig,
    [isCvFormat, fitOverride, layoutSignature, layoutConfig]
  );

  const isClient = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );

  // Undo / Redo stacks
  const [historyPast, setHistoryPast] = useState<ResumeData[]>([]);
  const [historyFuture, setHistoryFuture] = useState<ResumeData[]>([]);

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  // Measure real block heights offscreen, auto-fit 1-page resume formats, and eliminate Page 1 gaps
  const recomputePages = useCallback(() => {
    const stage = document.getElementById('samarth-measure-stage');
    if (!stage || stage.scrollHeight === 0) {
      setPageSlices([createFullSlice(resume)]);
      return;
    }

    const isTwoCol =
      effectiveLayout.template === 'nordic-sidebar' || effectiveLayout.template === 'two-column-slate';
    const asideEl = stage.querySelector('aside') as HTMLElement | null;
    const mainEl = stage.querySelector('main') as HTMLElement | null;
    const measuredFullHeight = isTwoCol
      ? Math.max(asideEl?.scrollHeight || 0, mainEl?.scrollHeight || 0, stage.scrollHeight)
      : stage.scrollHeight;

    // For non-CV resume templates, dynamically adjust density/scale to fit cleanly on 1 page
    if (!isCvFormat && fitOverride?.sig !== layoutSignature && measuredFullHeight > PAGE_HEIGHT_PX - 12) {
      const ratio = (PAGE_HEIGHT_PX - 32) / measuredFullHeight;
      const nextScale = Math.max(
        0.74,
        Math.min(layoutConfig.fontScale, Number((layoutConfig.fontScale * Math.sqrt(ratio)).toFixed(2)))
      );
      setFitOverride({
        sig: layoutSignature,
        density: 'compact',
        fontScale: nextScale,
      });
      return;
    }

    const sidebarKeys = new Set(['skills', 'education', 'certifications']);

    const headerEl = stage.querySelector('[data-rc-header="true"]') as HTMLElement | null;
    const headerHeight = headerEl ? headerEl.offsetHeight + 14 : 92;

    const blocks = Array.from(stage.querySelectorAll('[data-rc-block]')) as HTMLElement[];
    if (blocks.length === 0) {
      setPageSlices([createFullSlice(resume)]);
      return;
    }

    const pages: ResumePageSlice[] = [createEmptySlice(true)];
    const topPad = effectiveLayout.density === 'compact' ? 28 : 34;
    let currentY = isTwoCol ? topPad : headerHeight + topPad;
    const marginReserve = topPad;

    for (const block of blocks) {
      const key = block.dataset.rcBlock || '';
      const h = block.offsetHeight + 10;

      // Sidebar sections stay anchored in column 1 of Page 1 for two-column formats
      if (isTwoCol && sidebarKeys.has(key)) {
        if (key === 'skills') {
          pages[0].includeSkills = true;
          pages[0].skillGroups = ['technical', 'tools', 'soft', 'languages'];
        }
        if (key === 'education') pages[0].includeEducation = true;
        if (key === 'certifications') pages[0].includeCertifications = true;
        continue;
      }

      if (currentY + h > USABLE_HEIGHT_PX && currentY > marginReserve + 60) {
        pages.push(createEmptySlice(false));
        currentY = marginReserve;
      }

      const target = pages[pages.length - 1];
      if (key === 'summary') target.includeSummary = true;
      else if (key === 'skills') {
        target.includeSkills = true;
        target.skillGroups = ['technical', 'tools', 'soft', 'languages'];
      } else if (key.startsWith('skill:')) {
        target.includeSkills = true;
        const grpId = key.slice(6) as SkillGroupId;
        target.skillGroups = [...(target.skillGroups || []), grpId];
      } else if (key === 'education') target.includeEducation = true;
      else if (key === 'certifications') target.includeCertifications = true;
      else if (key.startsWith('exp:')) target.experienceIds.push(key.slice(4));
      else if (key.startsWith('proj:')) target.projectIds.push(key.slice(5));

      currentY += h;
    }

    // Standard resume formats avoid multi-page split whenever everything fits cleanly
    if (pages.length === 1) {
      setPageSlices([createFullSlice(resume)]);
      return;
    }

    setPageSlices(pages);
  }, [effectiveLayout, fitOverride?.sig, isCvFormat, layoutConfig.fontScale, layoutSignature, resume]);

  useEffect(() => {
    const timer = setTimeout(recomputePages, 60);
    const stage = document.getElementById('samarth-measure-stage');
    if (!stage || typeof ResizeObserver === 'undefined') {
      return () => clearTimeout(timer);
    }
    const observer = new ResizeObserver(() => recomputePages());
    observer.observe(stage);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
    };
  }, [resume, effectiveLayout, recomputePages]);

  function pushEdit(next: ResumeData) {
    setHistoryPast((prev) => [...prev.slice(-24), resume]);
    setHistoryFuture([]);
    onChangeResume(next);
  }

  function handleUndo() {
    if (historyPast.length === 0) return;
    const previous = historyPast[historyPast.length - 1];
    setHistoryPast((prev) => prev.slice(0, -1));
    setHistoryFuture((prev) => [resume, ...prev]);
    onChangeResume(previous);
  }

  function handleRedo() {
    if (historyFuture.length === 0) return;
    const [next, ...rest] = historyFuture;
    setHistoryFuture(rest);
    setHistoryPast((prev) => [...prev, resume]);
    onChangeResume(next);
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = layoutConfig.sectionOrder.indexOf(active.id as ResumeSectionKey);
    const newIndex = layoutConfig.sectionOrder.indexOf(over.id as ResumeSectionKey);
    if (oldIndex < 0 || newIndex < 0) return;
    onChangeLayout({
      ...layoutConfig,
      sectionOrder: arrayMove(layoutConfig.sectionOrder, oldIndex, newIndex),
    });
  }

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const res = await fetch('/api/documents', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ kind: 'avatar', base64Data: String(reader.result || '') }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.message || 'Photo upload failed.');

        pushEdit({
          ...resume,
          personal: {
            ...resume.personal,
            photoAssetPath: json.data.assetPath,
            photoUrl: json.data.signedUrl,
            showPhoto: true,
          },
        });
        onChangeLayout({ ...layoutConfig, showPhoto: true });
        toast.success('Photo uploaded.');
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Photo upload failed.');
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleEnhanceSummary() {
    if (!activeJd?.rawText && !activeJd?.structured) {
      toast.message('Open Compare Role first to target your summary for a role.');
      return;
    }
    setEnhancingSummary(true);
    try {
      const res = await fetch('/api/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'enhance_summary',
          resume,
          jd: activeJd,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message);
      pushEdit({ ...resume, summary: json.data.summary });
      toast.success('Summary refined.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not enhance summary.');
    } finally {
      setEnhancingSummary(false);
    }
  }

  async function handleDownloadDiscretePdf() {
    const sheetNodes = Array.from(document.querySelectorAll('.samarth-page-sheet')) as HTMLElement[];
    if (sheetNodes.length === 0) return;
    setExportingPdf(true);

    try {
      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
        import('html2canvas'),
        import('jspdf'),
      ]);

      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
      });

      for (let i = 0; i < sheetNodes.length; i++) {
        const sheet = sheetNodes[i];
        const canvas = await html2canvas(sheet, {
          scale: 2,
          backgroundColor: '#ffffff',
          useCORS: true,
          logging: false,
          onclone: (doc) => {
            doc.querySelectorAll('.samarth-page-frame').forEach((el) => {
              const frame = el as HTMLElement;
              frame.style.width = '210mm';
              frame.style.height = '297mm';
            });
            doc.querySelectorAll('.samarth-zoom-shell').forEach((el) => {
              (el as HTMLElement).style.transform = 'none';
            });
          },
        });

        if (i > 0) pdf.addPage();
        pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, 210, 297);
      }

      const safeName = (resume.personal.fullName || 'Samarth_Resume')
        .replace(/[^a-z0-9_-]+/gi, '_')
        .replace(/^_+|_+$/g, '');
      pdf.save(`${safeName || 'Samarth_Resume'}.pdf`);
      toast.success(`Exported ${sheetNodes.length}-page PDF.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'PDF export failed.');
    } finally {
      setExportingPdf(false);
    }
  }

  return (
    <div className="space-y-5">
      <PreparingLoader
        visible={enhancingSummary}
        title="Refining Summary Phrasing"
        stages={['Highlighting outcomes from your history...', 'Aligning wording with role requirements...']}
      />

      {/* Offscreen Measurement Stage for Exact Page Separation */}
      <div
        aria-hidden="true"
        style={{
          position: 'fixed',
          left: '-99999px',
          top: 0,
          pointerEvents: 'none',
          opacity: 0,
        }}
      >
        <A4Templates
          resume={resume}
          layout={effectiveLayout}
          elementId="samarth-measure-stage"
        />
      </div>

      {/* Studio Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-baseline gap-3">
          <h2 className="text-2xl font-light tracking-[-0.025em] text-[var(--rc-text)]">
            Sharpen
          </h2>
          <span className="text-[11px] font-mono text-[var(--rc-text-subtle)]">
            {pageSlices.length} {pageSlices.length === 1 ? 'Page' : 'Pages'}
            {isCvFormat
              ? ' · CV Format'
              : fitOverride?.sig === layoutSignature
                ? ' · Auto-fitted'
                : ' · Resume Format'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Button
              size="sm"
              variant="secondary"
              icon={<FilePlus2 className="w-3.5 h-3.5" />}
              onClick={() => setShowNewMenu((v) => !v)}
            >
              New Resume
            </Button>
            {showNewMenu && (
              <div className="absolute right-0 mt-1.5 w-52 rounded-[10px] border border-[var(--rc-border-strong)] bg-[var(--rc-surface)] shadow-xl p-1.5 z-30 space-y-1 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    const source = masterResume || resume;
                    pushEdit({
                      ...source,
                      personal: { ...source.personal },
                      experiences: source.experiences.map((e) => ({ ...e, bullets: [...e.bullets] })),
                      projects: source.projects.map((p) => ({ ...p, techStack: [...p.techStack], bullets: [...p.bullets] })),
                    });
                    setShowNewMenu(false);
                    toast.success('Started a fresh draft from Capabilities.');
                  }}
                  className="w-full text-left px-3 py-2 rounded-[7px] hover:bg-[var(--rc-bg)] text-[var(--rc-text)] cursor-pointer"
                >
                  Fresh from Capabilities
                </button>
                <button
                  type="button"
                  onClick={() => {
                    pushEdit({
                      personal: {
                        fullName: resume.personal.fullName,
                        jobTitle: '',
                        email: resume.personal.email,
                        phone: resume.personal.phone,
                        location: resume.personal.location,
                        website: '',
                        linkedin: '',
                        github: '',
                        photoUrl: '',
                        showPhoto: false,
                        photoShape: 'circle',
                      },
                      summary: '',
                      skills: { technical: [], tools: [], soft: [], languages: [] },
                      experiences: [],
                      projects: [],
                      education: [],
                      certifications: [],
                    });
                    setEditorTab('content');
                    setShowNewMenu(false);
                    toast.message('Blank resume draft ready — add your sections on the left.');
                  }}
                  className="w-full text-left px-3 py-2 rounded-[7px] hover:bg-[var(--rc-bg)] text-[var(--rc-text-muted)] cursor-pointer"
                >
                  Blank Sheet (Keep Contact)
                </button>
              </div>
            )}
          </div>

          <Button
            size="sm"
            variant="ghost"
            disabled={historyPast.length === 0}
            onClick={handleUndo}
            icon={<Undo2 className="w-3.5 h-3.5" />}
          >
            Undo
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={historyFuture.length === 0}
            onClick={handleRedo}
            icon={<Redo2 className="w-3.5 h-3.5" />}
          >
            Redo
          </Button>

          <Button
            size="sm"
            variant="secondary"
            loading={savingMaster}
            icon={<Save className="w-3.5 h-3.5" />}
            onClick={() => onSaveToMaster(resume, 'manual_edit', 'Saved from Sharpen')}
          >
            Save
          </Button>

          <Button
            size="sm"
            variant="secondary"
            icon={<Printer className="w-3.5 h-3.5" />}
            onClick={() => window.print()}
          >
            Print
          </Button>

          <Button
            size="sm"
            variant="primary"
            loading={exportingPdf}
            icon={<Download className="w-3.5 h-3.5" />}
            onClick={handleDownloadDiscretePdf}
          >
            Download PDF
          </Button>
        </div>
      </div>

      {/* Split Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left Controls */}
        <Panel className="xl:col-span-4 p-4 space-y-4">
          <div className="grid grid-cols-2 p-1 rounded-[9px] bg-[var(--rc-bg)] border border-[var(--rc-border)]">
            <button
              type="button"
              onClick={() => setEditorTab('design')}
              className={`py-1.5 text-xs font-medium rounded-[7px] transition-colors ${
                editorTab === 'design'
                  ? 'bg-[var(--rc-surface)] text-[var(--rc-text)] shadow-xs'
                  : 'text-[var(--rc-text-muted)]'
              }`}
            >
              Design
            </button>
            <button
              type="button"
              onClick={() => setEditorTab('content')}
              className={`py-1.5 text-xs font-medium rounded-[7px] transition-colors ${
                editorTab === 'content'
                  ? 'bg-[var(--rc-surface)] text-[var(--rc-text)] shadow-xs'
                  : 'text-[var(--rc-text-muted)]'
              }`}
            >
              Quick Edit
            </button>
          </div>

          {editorTab === 'design' ? (
            <div className="space-y-5 max-h-[75vh] overflow-y-auto pr-1">
              <div className="space-y-2">
                <div className="text-xs font-semibold text-[var(--rc-text)]">
                  Formats ({RESUME_TEMPLATE_META.length})
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {RESUME_TEMPLATE_META.map((tpl) => {
                    const active = layoutConfig.template === tpl.id;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => onChangeLayout({ ...layoutConfig, template: tpl.id })}
                        className={`text-left p-2.5 rounded-[9px] border transition-colors ${
                          active
                            ? 'border-[var(--rc-accent)] bg-[var(--rc-accent-soft)]'
                            : 'border-[var(--rc-border)] bg-[var(--rc-bg)] hover:border-[var(--rc-border-strong)]'
                        }`}
                      >
                        <div className="text-xs font-semibold text-[var(--rc-text)]">{tpl.name}</div>
                        <div className="text-[10px] text-[var(--rc-text-muted)] leading-snug mt-0.5">
                          {tpl.subtitle}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold text-[var(--rc-text)]">Accent Palette</div>
                <div className="flex flex-wrap gap-2">
                  {(Object.keys(RESUME_ACCENT_PALETTES) as ResumeAccentId[]).map((accentKey) => {
                    const swatch = RESUME_ACCENT_PALETTES[accentKey];
                    const selected = layoutConfig.accent === accentKey;
                    return (
                      <button
                        key={accentKey}
                        type="button"
                        title={swatch.name}
                        onClick={() => onChangeLayout({ ...layoutConfig, accent: accentKey })}
                        className={`h-7 px-2.5 rounded-full border text-[11px] flex items-center gap-1.5 ${
                          selected
                            ? 'border-[var(--rc-text)] font-semibold'
                            : 'border-[var(--rc-border)] text-[var(--rc-text-muted)]'
                        }`}
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{ backgroundColor: swatch.primary }}
                        />
                        {swatch.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-[var(--rc-text-muted)] mb-1">
                    Spacing
                  </label>
                  <select
                    value={layoutConfig.density}
                    onChange={(e) =>
                      onChangeLayout({
                        ...layoutConfig,
                        density: e.target.value as ResumeLayoutConfig['density'],
                      })
                    }
                    className="w-full h-8 px-2 rounded-[8px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg)] text-xs"
                  >
                    <option value="compact">Compact</option>
                    <option value="balanced">Balanced</option>
                    <option value="spacious">Spacious</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[var(--rc-text-muted)] mb-1">
                    Scale ({Math.round(layoutConfig.fontScale * 100)}%)
                  </label>
                  <input
                    type="range"
                    min={0.85}
                    max={1.15}
                    step={0.05}
                    value={layoutConfig.fontScale}
                    onChange={(e) =>
                      onChangeLayout({ ...layoutConfig, fontScale: Number(e.target.value) })
                    }
                    className="w-full accent-[var(--rc-accent)] mt-2"
                  />
                </div>
              </div>

              <div className="p-3 rounded-[10px] border border-[var(--rc-border)] bg-[var(--rc-bg)] space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[var(--rc-text)]">Include Photo</span>
                  <input
                    type="checkbox"
                    checked={layoutConfig.showPhoto}
                    onChange={(e) => {
                      const val = e.target.checked;
                      onChangeLayout({ ...layoutConfig, showPhoto: val });
                      pushEdit({ ...resume, personal: { ...resume.personal, showPhoto: val } });
                    }}
                    className="h-4 w-4 accent-[var(--rc-accent)]"
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <select
                    value={layoutConfig.photoShape}
                    onChange={(e) => {
                      const shape = e.target.value as ResumeLayoutConfig['photoShape'];
                      onChangeLayout({ ...layoutConfig, photoShape: shape });
                      pushEdit({ ...resume, personal: { ...resume.personal, photoShape: shape } });
                    }}
                    className="h-8 px-2 rounded-[7px] border border-[var(--rc-border-strong)] bg-[var(--rc-surface)] text-xs"
                  >
                    <option value="circle">Circle</option>
                    <option value="rounded">Rounded</option>
                    <option value="square">Square</option>
                  </select>

                  <label className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[7px] border border-[var(--rc-border-strong)] bg-[var(--rc-surface)] text-[11px] cursor-pointer">
                    <Camera className="w-3 h-3" /> Upload Photo
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handlePhotoUpload}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold text-[var(--rc-text)]">
                  Reorder Sections
                </div>
                <DndContext
                  sensors={sensors}
                  collisionDetection={closestCenter}
                  onDragEnd={handleDragEnd}
                >
                  <SortableContext
                    items={layoutConfig.sectionOrder}
                    strategy={verticalListSortingStrategy}
                  >
                    <div className="space-y-1.5">
                      {layoutConfig.sectionOrder.map((sec) => (
                        <SortableSectionRow
                          key={sec}
                          id={sec}
                          hidden={layoutConfig.hiddenSections.includes(sec)}
                          onToggleHidden={(target) => {
                            const exists = layoutConfig.hiddenSections.includes(target);
                            onChangeLayout({
                              ...layoutConfig,
                              hiddenSections: exists
                                ? layoutConfig.hiddenSections.filter((s) => s !== target)
                                : [...layoutConfig.hiddenSections, target],
                            });
                          }}
                        />
                      ))}
                    </div>
                  </SortableContext>
                </DndContext>
              </div>
            </div>
          ) : (
            <div className="space-y-4 max-h-[75vh] overflow-y-auto pr-1 text-xs">
              <div className="grid grid-cols-1 gap-2.5">
                <input
                  type="text"
                  value={resume.personal.fullName}
                  onChange={(e) =>
                    pushEdit({
                      ...resume,
                      personal: { ...resume.personal, fullName: e.target.value },
                    })
                  }
                  placeholder="Full Name"
                  className="h-9 px-3 rounded-[8px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg)]"
                />
                <input
                  type="text"
                  value={resume.personal.jobTitle}
                  onChange={(e) =>
                    pushEdit({
                      ...resume,
                      personal: { ...resume.personal, jobTitle: e.target.value },
                    })
                  }
                  placeholder="Title"
                  className="h-9 px-3 rounded-[8px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg)]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="font-medium text-[var(--rc-text-muted)]">Summary</span>
                  <button
                    type="button"
                    onClick={handleEnhanceSummary}
                    className="inline-flex items-center gap-1 text-[11px] text-[var(--rc-accent)] hover:underline"
                  >
                    <Sparkles className="w-3 h-3" /> Tailor Summary
                  </button>
                </div>
                <textarea
                  rows={4}
                  value={resume.summary}
                  onChange={(e) => pushEdit({ ...resume, summary: e.target.value })}
                  className="w-full p-2.5 rounded-[8px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg)] leading-relaxed"
                />
              </div>

              <div className="space-y-3">
                <div className="font-medium text-[var(--rc-text-muted)]">Experience</div>
                {resume.experiences.map((exp, idx) => (
                  <div
                    key={exp.id}
                    className="p-3 rounded-[9px] border border-[var(--rc-border)] bg-[var(--rc-bg)] space-y-2"
                  >
                    <div className="font-semibold text-[var(--rc-text)]">
                      {exp.role || 'Role'} · {exp.company || 'Company'}
                    </div>
                    <textarea
                      rows={3}
                      value={exp.bullets.join('\n')}
                      onChange={(e) => {
                        const next = [...resume.experiences];
                        next[idx] = { ...next[idx], bullets: e.target.value.split('\n') };
                        pushEdit({ ...resume, experiences: next });
                      }}
                      className="w-full p-2 rounded-[7px] border border-[var(--rc-border-strong)] bg-[var(--rc-surface)]"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}
        </Panel>

        {/* Right Discrete Separated Physical Page Desk */}
        <div className="xl:col-span-8 space-y-3">
          <div className="flex items-center justify-between px-3 py-2 rounded-[10px] border border-[var(--rc-border)] bg-[var(--rc-surface)]/80 text-xs">
            <span className="text-[var(--rc-text-muted)]">
              Separate Pages · {pageSlices.length} {pageSlices.length === 1 ? 'Sheet' : 'Sheets'}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.55, Number((z - 0.1).toFixed(2))))}
                className="p-1 rounded hover:bg-[var(--rc-bg)]"
                aria-label="Zoom out"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <span className="w-12 text-center font-mono text-[11px]">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(1.05, Number((z + 0.1).toFixed(2))))}
                className="p-1 rounded hover:bg-[var(--rc-bg)]"
                aria-label="Zoom in"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="overflow-auto rounded-[16px] border border-[var(--rc-border)] bg-[var(--rc-bg-subtle)]/75 p-5 sm:p-8 flex flex-col items-center gap-8 min-h-[72vh]">
            {pageSlices.map((slice, idx) => (
              <div key={idx} className="flex flex-col items-center gap-2">
                <span className="text-[10px] font-mono uppercase tracking-[0.2em] text-[var(--rc-text-subtle)]">
                  Page {idx + 1} of {pageSlices.length}
                </span>
                <div
                  className="samarth-page-frame"
                  style={{
                    width: `calc(210mm * ${zoom})`,
                    height: `${PAGE_HEIGHT_PX * zoom}px`,
                    position: 'relative',
                  }}
                >
                  <div
                    className="samarth-zoom-shell"
                    style={{
                      transform: `scale(${zoom})`,
                      transformOrigin: 'top left',
                      width: '210mm',
                    }}
                  >
                    <A4Templates
                      resume={resume}
                      layout={effectiveLayout}
                      slice={slice}
                      fixedHeight
                      className="samarth-page-sheet shadow-2xl"
                      elementId={idx === 0 ? 'samarth-a4-canvas' : `samarth-a4-canvas-${idx}`}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Isolated Print Portal rendering each discrete page with explicit page break */}
      {isClient &&
        document.getElementById('samarth-print-portal') &&
        createPortal(
          <>
            {pageSlices.map((slice, idx) => (
              <A4Templates
                key={`print-${idx}`}
                resume={resume}
                layout={effectiveLayout}
                slice={slice}
                fixedHeight
                className="samarth-print-page"
                elementId={`samarth-print-sheet-${idx}`}
              />
            ))}
          </>,
          document.getElementById('samarth-print-portal')!
        )}
    </div>
  );
}
