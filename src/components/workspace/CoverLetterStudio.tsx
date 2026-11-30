'use client';

import React, { useState } from 'react';
import { toast } from 'sonner';
import { Copy, Download, FileSignature, Sparkles } from 'lucide-react';
import { Button, Panel } from '@/components/ui/Primitives';
import PreparingLoader from '@/components/animations/PreparingLoader';
import type { CoverLetterData, JobDescription, ResumeData, SurveyQuestion } from '@/types';

interface CoverLetterStudioProps {
  resume: ResumeData;
  jd: JobDescription;
  surveyQuestions: SurveyQuestion[];
  coverLetter: CoverLetterData;
  onChangeCoverLetter: (next: CoverLetterData) => void;
}

export default function CoverLetterStudio({
  resume,
  jd,
  surveyQuestions,
  coverLetter,
  onChangeCoverLetter,
}: CoverLetterStudioProps) {
  const [generating, setGenerating] = useState(false);

  async function handleGenerate() {
    if (!jd.rawText.trim() && !jd.structured) {
      toast.error('Provide a Job Description in JD Match Studio before drafting a cover letter.');
      return;
    }

    setGenerating(true);
    try {
      const res = await fetch('/api/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'generate_cover_letter',
          resume,
          jd,
          surveyQuestions,
          tone: coverLetter.tone,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message);

      onChangeCoverLetter({
        ...coverLetter,
        companyName: coverLetter.companyName || jd.company || '',
        jobTitle: coverLetter.jobTitle || jd.title || '',
        content: json.data.content,
      });
      toast.success('Cover letter crafted cleanly from your authentic experience.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Cover letter generation failed.');
    } finally {
      setGenerating(false);
    }
  }

  async function handleDownloadPdf() {
    const node = document.getElementById('samarth-cover-letter-sheet');
    if (!node) return;
    try {
      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
        import('html2canvas'),
        import('jspdf'),
      ]);
      const canvas = await html2canvas(node, {
        scale: 2,
        backgroundColor: '#ffffff',
        logging: false,
      });
      const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
      const imgHeightMm = (canvas.height * 210) / canvas.width;
      pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, 210, Math.min(297, imgHeightMm));
      pdf.save(`${(coverLetter.companyName || 'Samarth').replace(/[^a-z0-9]+/gi, '_')}_Cover_Letter.pdf`);
      toast.success('Cover letter PDF exported.');
    } catch {
      toast.error('Could not export cover letter PDF.');
    }
  }

  return (
    <div className="space-y-6">
      <PreparingLoader
        visible={generating}
        title="Crafting Tailored Cover Letter"
        stages={[
          'Connecting verified achievements to role outcomes...',
          'Refining tone & concise narrative flow...',
        ]}
      />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h2 className="text-2xl font-light tracking-[-0.025em] text-[var(--rc-text)]">
          Cover Letter
        </h2>

        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="secondary"
            icon={<Copy className="w-3.5 h-3.5" />}
            onClick={() => {
              navigator.clipboard.writeText(coverLetter.content);
              toast.success('Copied letter text to clipboard.');
            }}
          >
            Copy Text
          </Button>
          <Button
            size="sm"
            variant="secondary"
            icon={<Download className="w-3.5 h-3.5" />}
            onClick={handleDownloadPdf}
          >
            Download PDF
          </Button>
          <Button
            size="sm"
            variant="primary"
            icon={<Sparkles className="w-3.5 h-3.5" />}
            loading={generating}
            onClick={handleGenerate}
          >
            Draft From Resume + JD
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Panel className="lg:col-span-5 p-5 space-y-4 text-xs">
          <h3 className="text-sm font-semibold text-[var(--rc-text)] flex items-center gap-2">
            <FileSignature className="w-4 h-4 text-[var(--rc-accent)]" />
            Letter Parameters
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              placeholder="Recipient Name"
              value={coverLetter.recipientName}
              onChange={(e) => onChangeCoverLetter({ ...coverLetter, recipientName: e.target.value })}
              className="h-9 px-3 rounded-[8px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg)]"
            />
            <select
              value={coverLetter.tone}
              onChange={(e) =>
                onChangeCoverLetter({
                  ...coverLetter,
                  tone: e.target.value as CoverLetterData['tone'],
                })
              }
              className="h-9 px-3 rounded-[8px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg)]"
            >
              <option value="professional">Professional Tone</option>
              <option value="executive">Executive Tone</option>
              <option value="passionate">Builder / Mission-Driven</option>
              <option value="concise">Crisp &amp; Concise</option>
            </select>
          </div>

          <textarea
            rows={14}
            value={coverLetter.content}
            onChange={(e) => onChangeCoverLetter({ ...coverLetter, content: e.target.value })}
            placeholder="Generate an evidence-backed cover letter or write your draft directly here..."
            className="w-full p-3 rounded-[10px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg)] leading-relaxed"
          />
        </Panel>

        <div className="lg:col-span-7 overflow-auto rounded-[14px] border border-[var(--rc-border)] bg-[var(--rc-bg-subtle)] p-6 flex justify-center">
          <div
            id="samarth-cover-letter-sheet"
            style={{
              width: '210mm',
              minHeight: '260mm',
              backgroundColor: '#ffffff',
              color: '#0f172a',
              padding: '44px 48px',
              fontFamily: 'Inter, -apple-system, sans-serif',
              boxSizing: 'border-box',
              boxShadow: '0 8px 30px rgba(0,0,0,0.12)',
            }}
          >
            <div style={{ borderBottom: '2px solid #4338ca', paddingBottom: '12px', marginBottom: '24px' }}>
              <div style={{ fontSize: '18pt', fontWeight: 800, color: '#0f172a' }}>
                {resume.personal.fullName || 'Candidate Name'}
              </div>
              <div style={{ fontSize: '9.5pt', color: '#475569', marginTop: '4px' }}>
                {[resume.personal.email, resume.personal.phone, resume.personal.location]
                  .filter(Boolean)
                  .join(' · ')}
              </div>
            </div>

            <div style={{ fontSize: '10pt', color: '#475569', marginBottom: '20px' }}>
              <div>{new Date().toLocaleDateString()}</div>
              <div style={{ marginTop: '8px', fontWeight: 600, color: '#0f172a' }}>
                {coverLetter.recipientName} · {coverLetter.companyName || jd.company || 'Hiring Organization'}
              </div>
              {(coverLetter.jobTitle || jd.title) && (
                <div>Re: {coverLetter.jobTitle || jd.title}</div>
              )}
            </div>

            <div style={{ fontSize: '10.5pt', lineHeight: 1.65, color: '#1e293b', whiteSpace: 'pre-wrap' }}>
              {coverLetter.content || 'Click "Draft From Resume + JD" to compose your letter preview.'}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
