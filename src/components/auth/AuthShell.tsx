'use client';

import React, { useEffect, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import { ArrowLeft, AlertTriangle } from 'lucide-react';
import ThreeCanvas from '@/components/ThreeCanvas';
import { Panel, ThemeToggle } from '@/components/ui/Primitives';
import {
  createSupabaseBrowserClient,
  isSupabaseBrowserConfigured,
} from '@/lib/supabase/client';

interface AuthShellProps {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}

function subscribeHashChange(callback: () => void) {
  window.addEventListener('hashchange', callback);
  return () => window.removeEventListener('hashchange', callback);
}

function getHashErrorSnapshot(): string | null {
  const rawHash = window.location.hash?.slice(1) || '';
  if (!rawHash) return null;
  const params = new URLSearchParams(rawHash);
  const err = params.get('error_description') || params.get('error');
  return err ? err.replace(/\+/g, ' ') : null;
}

export default function AuthShell({ title, subtitle, children }: AuthShellProps) {
  const serviceReady = isSupabaseBrowserConfigured();
  const pathname = usePathname();
  const router = useRouter();
  const hashError = useSyncExternalStore(
    subscribeHashChange,
    getHashErrorSnapshot,
    () => null,
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const rawHash = window.location.hash?.slice(1) || '';
    if (!rawHash) return;

    const params = new URLSearchParams(rawHash);
    const type = params.get('type');
    if (params.get('error_description') || params.get('error')) return;

    if (type === 'recovery' && pathname !== '/reset-password') {
      window.location.replace(`/reset-password?mode=update#${rawHash}`);
      return;
    }

    if (params.get('access_token') && isSupabaseBrowserConfigured()) {
      const supabase = createSupabaseBrowserClient();
      void supabase.auth.getSession().then(({ data }) => {
        if (data.session) {
          router.replace(type === 'signup' ? '/workspace?confirmed=1' : '/workspace');
        }
      });
    }
  }, [pathname, router]);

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

            {hashError && (
              <div className="mb-5 rounded-[10px] border border-[var(--rc-danger)]/40 bg-[var(--rc-danger-soft)] p-3 text-xs text-[var(--rc-danger)]">
                {hashError}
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
