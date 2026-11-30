'use client';

import React, { useMemo } from 'react';
import { Panel } from '@/components/ui/Primitives';
import type { ApplicationStatus, JobApplicationRecord, ResumeData } from '@/types';

interface CareerAnalyticsProps {
  applications: JobApplicationRecord[];
  masterResume: ResumeData;
  versionCount: number;
}

const PIPELINE_ORDER: ApplicationStatus[] = [
  'saved',
  'applied',
  'interviewing',
  'offer',
  'rejected',
  'withdrawn',
];

export default function CareerAnalytics({
  applications,
  masterResume,
  versionCount,
}: CareerAnalyticsProps) {
  const stats = useMemo(() => {
    const counts: Record<ApplicationStatus, number> = {
      saved: 0,
      applied: 0,
      interviewing: 0,
      offer: 0,
      rejected: 0,
      withdrawn: 0,
    };

    let scoredSum = 0;
    let scoredCount = 0;
    let roundsCompleted = 0;
    let roundsCleared = 0;

    for (const app of applications) {
      counts[app.status] = (counts[app.status] || 0) + 1;
      if (app.overallMatchScore > 0) {
        scoredSum += app.overallMatchScore;
        scoredCount += 1;
      }
      for (const r of app.rounds) {
        if (r.status === 'completed' || r.status === 'cleared') roundsCompleted += 1;
        if (r.status === 'cleared') roundsCleared += 1;
      }
    }

    return {
      counts,
      avgMatch: scoredCount > 0 ? Math.round(scoredSum / scoredCount) : 0,
      roundsCompleted,
      roundsCleared,
    };
  }, [applications]);

  const maxBucket = Math.max(1, ...Object.values(stats.counts));

  return (
    <div className="space-y-6 max-w-5xl">
      <h2 className="text-2xl font-light tracking-[-0.025em] text-[var(--rc-text)]">
        Analytics
      </h2>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Panel className="p-5">
          <div className="text-xs text-[var(--rc-text-muted)]">Average JD Match</div>
          <div className="text-2xl font-semibold text-[var(--rc-text)] mt-1 tabular-nums">
            {stats.avgMatch}%
          </div>
        </Panel>
        <Panel className="p-5">
          <div className="text-xs text-[var(--rc-text-muted)]">Rounds Completed</div>
          <div className="text-2xl font-semibold text-[var(--rc-accent)] mt-1 tabular-nums">
            {stats.roundsCompleted}
          </div>
        </Panel>
        <Panel className="p-5">
          <div className="text-xs text-[var(--rc-text-muted)]">Rounds Cleared</div>
          <div className="text-2xl font-semibold text-[var(--rc-success)] mt-1 tabular-nums">
            {stats.roundsCleared}
          </div>
        </Panel>
        <Panel className="p-5">
          <div className="text-xs text-[var(--rc-text-muted)]">Master Snapshots</div>
          <div className="text-2xl font-semibold text-[var(--rc-text)] mt-1 tabular-nums">
            {versionCount}
          </div>
        </Panel>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Panel className="p-6 space-y-4">
          <h3 className="text-sm font-semibold text-[var(--rc-text)]">Pipeline Funnel</h3>
          <div className="space-y-3">
            {PIPELINE_ORDER.map((stage) => {
              const count = stats.counts[stage];
              const pct = Math.round((count / maxBucket) * 100);
              return (
                <div key={stage} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="capitalize font-medium text-[var(--rc-text)]">{stage}</span>
                    <span className="tabular-nums text-[var(--rc-text-muted)]">{count}</span>
                  </div>
                  <div className="h-2 rounded-full bg-[var(--rc-border)] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[var(--rc-accent)] transition-all duration-500"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </Panel>

        <Panel className="p-6 space-y-4">
          <h3 className="text-sm font-semibold text-[var(--rc-text)]">Master Profile Depth</h3>
          <div className="space-y-2.5 text-xs">
            <div className="flex justify-between py-2 border-b border-[var(--rc-border)]">
              <span className="text-[var(--rc-text-muted)]">Documented Work Experiences</span>
              <span className="font-semibold text-[var(--rc-text)]">
                {masterResume.experiences.length}
              </span>
            </div>
            <div className="flex justify-between py-2 border-b border-[var(--rc-border)]">
              <span className="text-[var(--rc-text-muted)]">Documented Achievements / Bullets</span>
              <span className="font-semibold text-[var(--rc-text)]">
                {masterResume.experiences.reduce((s, e) => s + e.bullets.filter(Boolean).length, 0)}
              </span>
            </div>
            <div className="flex justify-between py-2 border-b border-[var(--rc-border)]">
              <span className="text-[var(--rc-text-muted)]">Total Skills Indexed</span>
              <span className="font-semibold text-[var(--rc-text)]">
                {masterResume.skills.technical.length +
                  masterResume.skills.tools.length +
                  masterResume.skills.soft.length +
                  masterResume.skills.languages.length}
              </span>
            </div>
            <div className="flex justify-between py-2">
              <span className="text-[var(--rc-text-muted)]">Projects &amp; Credentials</span>
              <span className="font-semibold text-[var(--rc-text)]">
                {masterResume.projects.length + masterResume.certifications.length}
              </span>
            </div>
          </div>
        </Panel>
      </div>
    </div>
  );
}
