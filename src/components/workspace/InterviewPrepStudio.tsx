'use client';

import React, { useState } from 'react';
import { toast } from 'sonner';
import { HelpCircle, Sparkles } from 'lucide-react';
import { Button, Panel } from '@/components/ui/Primitives';
import PreparingLoader from '@/components/animations/PreparingLoader';
import type { JobDescription, ResumeData, SurveyQuestion } from '@/types';

interface InterviewPrepStudioProps {
  resume: ResumeData;
  jd: JobDescription;
  questions: SurveyQuestion[];
  onChangeQuestions: (next: SurveyQuestion[]) => void;
}

export default function InterviewPrepStudio({
  resume,
  jd,
  questions,
  onChangeQuestions,
}: InterviewPrepStudioProps) {
  const [generating, setGenerating] = useState(false);

  async function handleGenerate() {
    if (!jd.rawText.trim() && !jd.structured) {
      toast.error('Paste a Job Description in JD Match Studio to tailor prep questions.');
      return;
    }

    setGenerating(true);
    try {
      const res = await fetch('/api/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'generate_survey',
          resume,
          jd,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message);
      onChangeQuestions(json.data.questions);
      toast.success('Generated targeted interview & metric discovery prompts.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Generation failed.');
    } finally {
      setGenerating(false);
    }
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <PreparingLoader
        visible={generating}
        title="Preparing Role-Specific Questions"
        stages={['Analyzing experience gaps against JD scope...', 'Generating structured STAR prompts...']}
      />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h2 className="text-2xl font-light tracking-[-0.025em] text-[var(--rc-text)]">
          Interview Prep
        </h2>

        <Button
          size="sm"
          variant="primary"
          icon={<Sparkles className="w-3.5 h-3.5" />}
          loading={generating}
          onClick={handleGenerate}
        >
          Generate Role Questions
        </Button>
      </div>

      {questions.length === 0 ? (
        <Panel className="p-8 text-center space-y-2">
          <HelpCircle className="w-6 h-6 text-[var(--rc-accent)] mx-auto" />
          <div className="text-sm font-medium text-[var(--rc-text)]">No prep questions yet</div>
          <p className="text-xs text-[var(--rc-text-muted)]">
            Generate targeted discovery questions based on your active Master Resume and target JD.
          </p>
        </Panel>
      ) : (
        <div className="space-y-4">
          {questions.map((q, idx) => (
            <Panel key={q.id} className="p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="px-2 py-0.5 rounded bg-[var(--rc-accent-soft)] text-[var(--rc-accent)] text-[11px] font-medium">
                  {q.topic}
                </span>
                <span className="text-[11px] text-[var(--rc-text-subtle)]">Question {idx + 1}</span>
              </div>
              <div className="text-sm font-medium text-[var(--rc-text)]">{q.question}</div>
              <p className="text-xs text-[var(--rc-text-muted)]">{q.context}</p>
              <textarea
                rows={3}
                value={q.userAnswer}
                onChange={(e) => {
                  const next = [...questions];
                  next[idx] = { ...next[idx], userAnswer: e.target.value };
                  onChangeQuestions(next);
                }}
                placeholder="Outline metrics, scope, trade-offs, and measurable impact..."
                className="w-full p-3 rounded-[9px] border border-[var(--rc-border-strong)] bg-[var(--rc-bg)] text-xs leading-relaxed"
              />
            </Panel>
          ))}
        </div>
      )}
    </div>
  );
}
