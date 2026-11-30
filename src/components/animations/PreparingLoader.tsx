'use client';

import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { UtensilsCrossed, Flame, Sparkles, CheckCircle2, ChefHat } from 'lucide-react';

interface PreparingLoaderProps {
  visible: boolean;
  title?: string;
  stages?: string[];
}

const DEFAULT_RECIPE_STAGES = [
  'Gathering ingredients — reading your Master Resume details...',
  'Prepping the criteria — mapping key requirements cleanly...',
  'Simmering skill alignment & domain relevance...',
  'Refining achievement phrasing with outcomes...',
  'Plating your Samarth workspace analysis...',
];

const CAREER_TIPS = [
  'Tip: Keep a single Master Resume and tailor a fresh copy for each job posting.',
  'Tip: Quantified results (time saved, scale handled, revenue impact) boost recruiter clarity.',
  'Tip: Mirror exact domain terminology from the job description where genuinely accurate.',
  'Tip: Track every interview round right after it ends while questions are fresh.',
];

export default function PreparingLoader({
  visible,
  title = 'Preparing Your Tailored Match',
  stages = DEFAULT_RECIPE_STAGES,
}: PreparingLoaderProps) {
  if (!visible) return null;
  return <PreparingLoaderContent title={title} stages={stages} />;
}

function PreparingLoaderContent({
  title,
  stages,
}: {
  title: string;
  stages: string[];
}) {
  const [stageIdx, setStageIdx] = useState(0);
  const [tipIdx, setTipIdx] = useState(0);

  useEffect(() => {
    const stageInterval = setInterval(() => {
      setStageIdx((prev) => (prev < stages.length - 1 ? prev + 1 : prev));
    }, 2800);
    const tipInterval = setInterval(() => {
      setTipIdx((prev) => (prev + 1) % CAREER_TIPS.length);
    }, 4200);

    return () => {
      clearInterval(stageInterval);
      clearInterval(tipInterval);
    };
  }, [stages.length]);

  const progress = Math.min(94, Math.round(((stageIdx + 1) / stages.length) * 90));

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-md"
        role="status"
        aria-live="polite"
      >
        <motion.div
          initial={{ scale: 0.96, opacity: 0, y: 8 }}
          animate={{ scale: 1, opacity: 1, y: 0 }}
          className="w-full max-w-lg rounded-[18px] border border-[var(--rc-border-strong)] bg-[var(--rc-surface)] p-7 sm:p-8 text-[var(--rc-text)] space-y-6"
          style={{ boxShadow: 'var(--rc-shadow-md)' }}
        >
          {/* Animated Culinary Craft Header */}
          <div className="flex flex-col items-center text-center space-y-3">
            <div className="relative w-20 h-20 flex items-center justify-center">
              <svg className="w-20 h-20 -rotate-90" viewBox="0 0 80 80">
                <circle
                  cx="40"
                  cy="40"
                  r="35"
                  stroke="var(--rc-border-strong)"
                  strokeWidth="4"
                  fill="none"
                />
                <motion.circle
                  cx="40"
                  cy="40"
                  r="35"
                  stroke="var(--rc-accent)"
                  strokeWidth="4"
                  strokeLinecap="round"
                  fill="none"
                  initial={{ pathLength: 0.1 }}
                  animate={{ pathLength: progress / 100 }}
                  transition={{ duration: 0.6, ease: 'easeOut' }}
                />
              </svg>
              <motion.div
                animate={{ y: [0, -3, 0] }}
                transition={{ repeat: Infinity, duration: 1.6, ease: 'easeInOut' }}
                className="absolute flex items-center justify-center w-11 h-11 rounded-full bg-[var(--rc-accent-soft)] text-[var(--rc-accent)]"
              >
                <ChefHat className="w-5 h-5" />
              </motion.div>
            </div>

            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-[var(--rc-accent)]">
                <Flame className="w-3.5 h-3.5" />
                <span>In the Kitchen</span>
              </div>
              <h3 className="text-lg font-semibold tracking-tight">{title}</h3>
            </div>
          </div>

          {/* Recipe Checklist Steps */}
          <div className="space-y-2">
            {stages.map((label, idx) => {
              const done = idx < stageIdx;
              const active = idx === stageIdx;
              return (
                <div
                  key={label}
                  className={`flex items-center gap-3 px-3.5 py-2.5 rounded-[10px] border text-xs transition-colors ${
                    active
                      ? 'border-[var(--rc-accent)]/40 bg-[var(--rc-accent-soft)] text-[var(--rc-text)] font-medium'
                      : done
                      ? 'border-[var(--rc-border)] bg-[var(--rc-bg-subtle)] text-[var(--rc-text-muted)]'
                      : 'border-transparent text-[var(--rc-text-subtle)] opacity-60'
                  }`}
                >
                  {done ? (
                    <CheckCircle2 className="w-4 h-4 text-[var(--rc-success)] shrink-0" />
                  ) : active ? (
                    <UtensilsCrossed className="w-4 h-4 text-[var(--rc-accent)] animate-pulse shrink-0" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span className="leading-snug">{label}</span>
                </div>
              );
            })}
          </div>

          {/* Rotating Tip Footer */}
          <div className="pt-3 border-t border-[var(--rc-border)] text-center">
            <AnimatePresence mode="wait">
              <motion.p
                key={tipIdx}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.25 }}
                className="text-[11px] text-[var(--rc-text-muted)]"
              >
                {CAREER_TIPS[tipIdx]}
              </motion.p>
            </AnimatePresence>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
