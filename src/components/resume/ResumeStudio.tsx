'use client';

import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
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
import A4Templates from '@/components/resume/A4Templates';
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

const A4_PAGE_HEIGHT_PX = 1122; // 297mm at 96 DPI reference height

const SECTION_LABELS: Record<ResumeSectionKey, string> = {
  summary: 'Professional Summary',
  experiences: 'Work Experience',
  skills: 'Core Skills',
  projects: 'Projects',
  education: 'Education',
  certifications: 'Certifications',
};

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
  layoutConfig,
  activeJd,
  savingMaster,
  onChangeResume,
  onChangeLayout,
  onSaveToMaster,
}: ResumeStudioProps) {
  const [editorTab, setEditorTab] = useState<'design' | 'content'>('design');
  const [zoom, setZoom] = useState(0.75);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [enhancingSummary, setEnhancingSummary] = useState(false);
  const [pageCount, setPageCount] = useState(1);
  const isClient = useSyncExternalStore(
    () => () => { },
    () => true,
    () => false
  );

  // Undo / Redo state stacks
  const [historyPast, setHistoryPast] = useState<ResumeData[]>([]);
  const [historyFuture, setHistoryFuture] = useState<ResumeData[]>([]);

  const previewRef = useRef<HTMLDivElement | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  // Dynamically compute real A4 sheet count from rendered scrollHeight asynchronously
  const measurePages = useCallback(() => {
    const el = document.getElementById('samarth-a4-canvas');
    if (!el) return;
    const h = el.scrollHeight;
    setPageCount(Math.max(1, Math.ceil(h / A4_PAGE_HEIGHT_PX)));
  }, []);

  useEffect(() => {
    const timer = setTimeout(measurePages, 80);
    const el = document.getElementById('samarth-a4-canvas');
    if (!el || typeof ResizeObserver === 'undefined') {
      return () => clearTimeout(timer);
    }
    const observer = new ResizeObserver(() => measurePages());
    observer.observe(el);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
    };
  }, [resume, layoutConfig, measurePages]);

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
        toast.success('Photo uploaded securely to private storage.');
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Photo upload failed.');
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleEnhanceSummary() {
    if (!activeJd?.rawText && !activeJd?.structured) {
      toast.message('Provide a Job Description in JD Match Studio to target your summary.');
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
      toast.success('Summary tailored cleanly.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not enhance summary.');
    } finally {
      setEnhancingSummary(false);
    }
  }

  async function handleDownloadMultiPagePdf() {
    const node = document.getElementById('samarth-a4-canvas');
    if (!node) return;
    setExportingPdf(true);

    try {
      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
        import('html2canvas'),
        import('jspdf'),
      ]);

      const canvas = await html2canvas(node, {
        scale: 2,
        backgroundColor: '#ffffff',
        useCORS: true,
        logging: false,
        onclone: (doc) => {
          const wrapper = doc.getElementById('samarth-zoom-wrapper');
          if (wrapper) {
            wrapper.style.transform = 'none';
            wrapper.style.height = 'auto';
          }
          doc.querySelectorAll('.rc-page-guide').forEach((el) => {
            (el as HTMLElement).style.display = 'none';
          });
        },
      });

      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
      });

      const pageWidthMm = 210;
      const pageHeightMm = 297;
      const imgWidthMm = pageWidthMm;
      const imgHeightMm = (canvas.height * imgWidthMm) / canvas.width;
      const imgData = canvas.toDataURL('image/png');

      let heightLeft = imgHeightMm;
      let positionY = 0;

      pdf.addImage(imgData, 'PNG', 0, positionY, imgWidthMm, imgHeightMm);
      heightLeft -= pageHeightMm;

      while (heightLeft > 2) {
        positionY -= pageHeightMm;
        pdf.addPage();
        pdf.addImage(imgData, 'PNG', 0, positionY, imgWidthMm, imgHeightMm);
        heightLeft -= pageHeightMm;
      }

      const safeName = (resume.personal.fullName || 'Samarth_Resume')
        .replace(/[^a-z0-9_-]+/gi, '_')
        .replace(/^_+|_+$/g, '');
      pdf.save(`${safeName || 'Samarth_Resume'}.pdf`);
      toast.success(`Exported ${Math.max(1, Math.ceil(imgHeightMm / pageHeightMm))}-page A4 PDF.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'PDF export failed.');
    } finally {
      setExportingPdf(false);
    }
  }

  return (
    <div className="space-y-4">
      <PreparingLoader
        visible={enhancingSummary}
        title="Refining Summary Phrasing"
        stages={['Highlighting outcomes from your history...', 'Aligning wording with role requirements...']}
      />

      {/* Studio Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-baseline gap-3">
          <h2 className="text-2xl font-light tracking-[-0.025em] text-[var(--rc-text)]">
            Resume Studio
          </h2>
          <span className="text-[11px] font-mono text-[var(--rc-text-subtle)]">
            {pageCount} {pageCount === 1 ? 'Page' : 'Pages'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
            onClick={() => onSaveToMaster(resume, 'manual_edit', 'Saved from Resume Studio')}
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
            onClick={handleDownloadMultiPagePdf}
          >
            Download PDF
          </Button>
        </div>
      </div>

      {/* Main Split Studio */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left Controls */}
        <Panel className="xl:col-span-4 p-4 space-y-4">
          <div className="grid grid-cols-2 p-1 rounded-[9px] bg-[var(--rc-bg)] border border-[var(--rc-border)]">
            <button
              type="button"
              onClick={() => setEditorTab('design')}
              className={`py-1.5 text-xs font-medium rounded-[7px] transition-colors ${editorTab === 'design'
                ? 'bg-[var(--rc-surface)] text-[var(--rc-text)] shadow-xs'
                : 'text-[var(--rc-text-muted)]'
                }`}
            >
              Templates &amp; Layout
            </button>
            <button
              type="button"
              onClick={() => setEditorTab('content')}
              className={`py-1.5 text-xs font-medium rounded-[7px] transition-colors ${editorTab === 'content'
                ? 'bg-[var(--rc-surface)] text-[var(--rc-text)] shadow-xs'
                : 'text-[var(--rc-text-muted)]'
                }`}
            >
              Quick Edit Content
            </button>
          </div>

          {editorTab === 'design' ? (
            <div className="space-y-5 max-h-[75vh] overflow-y-auto pr-1">
              {/* 8 A4 Templates Picker */}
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
                        className={`text-left p-2.5 rounded-[9px] border transition-colors ${active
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

              {/* Accent Swatches */}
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
                        className={`h-7 px-2.5 rounded-full border text-[11px] flex items-center gap-1.5 ${selected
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

              {/* Density & Typography Scale */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-[var(--rc-text-muted)] mb-1">
                    Spacing Density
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
                    Font Scale ({Math.round(layoutConfig.fontScale * 100)}%)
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

              {/* Photo Controls */}
              <div className="p-3 rounded-[10px] border border-[var(--rc-border)] bg-[var(--rc-bg)] space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[var(--rc-text)]">Include Profile Photo</span>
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
                    <option value="circle">Circle Frame</option>
                    <option value="rounded">Rounded Square</option>
                    <option value="square">Sharp Square</option>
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

              {/* Drag-and-Drop Section Ordering */}
              <div className="space-y-2">
                <div className="text-xs font-semibold text-[var(--rc-text)]">
                  Drag to Reorder / Hide Sections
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
                  placeholder="Headline / Target Role"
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
                <div className="font-medium text-[var(--rc-text-muted)]">Experience Bullets</div>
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

        {/* Right Live A4 Preview Stage */}
        <div className="xl:col-span-8 space-y-3">
          <div className="flex items-center justify-between px-3 py-2 rounded-[10px] border border-[var(--rc-border)] bg-[var(--rc-surface)]/80 text-xs">
            <span className="text-[var(--rc-text-muted)]">
              Document Preview · {pageCount} {pageCount === 1 ? 'Page' : 'Pages'}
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

          <div
            ref={previewRef}
            className="overflow-auto rounded-[14px] border border-[var(--rc-border)] bg-[var(--rc-bg-subtle)] p-4 sm:p-6 flex justify-center min-h-[70vh]"
          >
            <div
              id="samarth-zoom-wrapper"
              style={{
                transform: `scale(${zoom})`,
                transformOrigin: 'top center',
                height: `${pageCount * A4_PAGE_HEIGHT_PX * zoom}px`,
              }}
            >
              <div className="relative shadow-2xl">
                <A4Templates
                  resume={resume}
                  layout={layoutConfig}
                  elementId="samarth-a4-canvas"
                />

                {/* Visual A4 Page-Break Guides (Hidden during Print & PDF export) */}
                {Array.from({ length: Math.max(0, pageCount - 1) }).map((_, i) => (
                  <div
                    key={i}
                    className="rc-page-guide pointer-events-none absolute left-0 right-0 flex items-center justify-between px-4"
                    style={{
                      top: `${(i + 1) * A4_PAGE_HEIGHT_PX}px`,
                      borderTop: '2px dashed #6366f1',
                    }}
                  >
                    <span
                      style={{
                        backgroundColor: '#6366f1',
                        color: '#ffffff',
                        fontSize: '10px',
                        fontWeight: 600,
                        padding: '2px 8px',
                        borderRadius: '4px',
                        transform: 'translateY(-50%)',
                      }}
                    >
                      Page {i + 1} Break · Page {i + 2} Starts
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Isolated Dedicated Print Portal mounted cleanly directly under <body> */}
      {isClient &&
        document.getElementById('samarth-print-portal') &&
        createPortal(
          <A4Templates resume={resume} layout={layoutConfig} elementId="samarth-print-sheet" />,
          document.getElementById('samarth-print-portal')!
        )}
    </div>
  );
}
