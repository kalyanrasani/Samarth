import React, { Suspense } from 'react';
import WorkspaceShell from '@/components/workspace/WorkspaceShell';
import { WorkspaceSkeleton } from '@/components/ui/Primitives';

export default function WorkspacePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[var(--rc-bg)] p-8 max-w-6xl mx-auto">
          <WorkspaceSkeleton />
        </div>
      }
    >
      <WorkspaceShell />
    </Suspense>
  );
}
