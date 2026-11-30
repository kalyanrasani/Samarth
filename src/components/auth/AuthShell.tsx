'use client';

import React from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { ArrowLeft, AlertTriangle } from 'lucide-react';
import ThreeCanvas from '@/components/ThreeCanvas';
import { Panel, ThemeToggle } from '@/components/ui/Primitives';
import { isSupabaseBrowserConfigured } from '@/lib/supabase/client';

interface AuthShellProps {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}

export default function AuthShell({ title, subtitle, children }: AuthShellProps) {
  const serviceReady = isSupabaseBrowserConfigured();

  return (
    <div className="min-h-screen relative flex flex-col justify-between bg-[var(--rc-bg)] text-[var(--rc-text)] px-6 sm:px-10 py-6">
      <ThreeCanvas />

      <header className="relative z-10 max-w-6xl w-full mx-auto flex items-center justify-between h-12">
        <div className="flex items-center gap-4">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-xs text-[var(--rc-text-muted)] hover:text-[var(--rc-text)] transition-colors"
            aria-label="Back to home"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
          </Link>
          <Link href="/" className="inline-flex items-baseline gap-2.5">
            <span className="text-sm font-semibold tracking-[0.22em] uppercase text-[var(--rc-text)]">
              Samarth
            </span>
            <span className="text-[11px] text-[var(--rc-text-subtle)] tracking-wider">
              सामर्थ्य
            </span>
          </Link>
        </div>

        <ThemeToggle />
      </header>

      <main className="relative z-10 w-full max-w-[420px] mx-auto my-8">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
        >
          <Panel className="p-6 sm:p-8">
            <div className="mb-6">
              <h1 className="text-2xl font-light tracking-[-0.025em] text-[var(--rc-text)]">
                {title}
              </h1>
              <p className="mt-1.5 text-xs text-[var(--rc-text-muted)]">{subtitle}</p>
            </div>

            {!serviceReady && (
              <div className="mb-5 rounded-[10px] border border-[var(--rc-warning)]/40 bg-[var(--rc-warning-soft)] p-3 text-xs text-[var(--rc-text)] flex gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-[var(--rc-warning)] mt-0.5" />
                <p className="text-[var(--rc-text-muted)] leading-relaxed">
                  Authentication configuration is pending setup.
                </p>
              </div>
            )}

            {children}
          </Panel>
        </motion.div>
      </main>

      <footer className="relative z-10 max-w-6xl w-full mx-auto text-center text-[11px] font-mono tracking-[0.18em] uppercase text-[var(--rc-text-subtle)]">
        Samarth
      </footer>
    </div>
  );
}
