'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowUpRight } from 'lucide-react';
import SamarthHeroCanvas from '@/components/three/SamarthHeroCanvas';
import { ThemeToggle } from '@/components/ui/Primitives';
import {
  createSupabaseBrowserClient,
  isSupabaseBrowserConfigured,
} from '@/lib/supabase/client';

export default function HomePage() {
  const router = useRouter();
  const reduceMotion = useReducedMotion();
  const [signedIn, setSignedIn] = useState(false);
  const [heroHoverBoost, setHeroHoverBoost] = useState(0);

  const cursorRingRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const search = window.location.search;
      const hash = window.location.hash;

      if (hash.includes('type=recovery')) {
        window.location.replace(`/reset-password?mode=update${hash}`);
        return;
      }
      if (search.includes('code=') || search.includes('token_hash=')) {
        window.location.replace(`/auth/callback${search}`);
        return;
      }
    }

    if (!isSupabaseBrowserConfigured()) return;
    const supabase = createSupabaseBrowserClient();

    const { data: authSub } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        router.replace('/reset-password?mode=update');
      }
    });

    supabase.auth.getUser().then(({ data: { user } }) => {
      if (user && user.email_confirmed_at) {
        setSignedIn(true);
      }
    });

    return () => {
      authSub.subscription.unsubscribe();
    };
  }, [router]);

  // Zero-re-render subtle desktop pointer ring
  useEffect(() => {
    if (reduceMotion) return;
    const ring = cursorRingRef.current;
    if (!ring) return;

    const onPointerMove = (e: PointerEvent) => {
      ring.style.opacity = '1';
      ring.style.transform = `translate3d(${e.clientX - 16}px, ${e.clientY - 16}px, 0)`;
    };
    const onPointerLeave = () => {
      ring.style.opacity = '0';
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerleave', onPointerLeave, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerleave', onPointerLeave);
    };
  }, [reduceMotion]);

  const primaryHref = signedIn ? '/workspace' : '/signup';

  return (
    <div className="h-screen min-h-[600px] overflow-hidden relative flex flex-col justify-between bg-[var(--rc-bg)] text-[var(--rc-text)] selection:bg-[var(--rc-accent-soft)] selection:text-[var(--rc-text)]">
      <SamarthHeroCanvas accentBoost={heroHoverBoost} />

      {/* Subtle desktop cursor ring */}
      {!reduceMotion && (
        <div
          ref={cursorRingRef}
          aria-hidden="true"
          className="hidden lg:block fixed top-0 left-0 w-8 h-8 rounded-full border border-[var(--rc-accent)]/45 pointer-events-none z-50 opacity-0 transition-opacity duration-300"
          style={{ willChange: 'transform' }}
        />
      )}

      {/* Floating Minimal Header */}
      <header className="relative z-20 max-w-6xl w-full mx-auto px-6 sm:px-10 h-20 flex items-center justify-between">
        <Link href="/" className="inline-flex items-baseline gap-2.5">
          <span className="text-sm font-semibold tracking-[0.22em] uppercase text-[var(--rc-text)]">
            Samarth
          </span>
          <span className="text-[11px] text-[var(--rc-text-subtle)] tracking-wider">
            सामर्थ्य
          </span>
        </Link>

        <div className="flex items-center gap-4 sm:gap-6">
          <ThemeToggle />
          {!signedIn && (
            <Link
              href="/login"
              className="text-xs tracking-wide text-[var(--rc-text-muted)] hover:text-[var(--rc-text)] transition-colors"
            >
              Sign in
            </Link>
          )}
          <Link
            href={primaryHref}
            onMouseEnter={() => setHeroHoverBoost(1)}
            onMouseLeave={() => setHeroHoverBoost(0)}
            className="inline-flex items-center gap-1.5 h-9 px-4 rounded-full border border-[var(--rc-border-strong)] bg-[var(--rc-surface)]/70 backdrop-blur-md text-xs font-medium text-[var(--rc-text)] hover:border-[var(--rc-accent)] transition-colors"
          >
            <span>{signedIn ? 'Workspace' : 'Enter'}</span>
            <ArrowUpRight className="w-3.5 h-3.5 text-[var(--rc-accent)]" />
          </Link>
        </div>
      </header>

      {/* Pure Centered/Editorial Viewport */}
      <main className="relative z-10 max-w-6xl w-full mx-auto px-6 sm:px-10">
        <motion.div
          initial={reduceMotion ? false : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
          className="max-w-xl space-y-6"
        >
          <p className="text-[11px] font-mono uppercase tracking-[0.26em] text-[var(--rc-text-subtle)]">
            Compare · Shape · Apply
          </p>

          <h1 className="text-6xl sm:text-8xl lg:text-[7rem] font-light tracking-[-0.045em] leading-[0.94] text-[var(--rc-text)]">
            Samarth<span className="text-[var(--rc-accent)]">.</span>
          </h1>

          <p className="text-base sm:text-lg font-light text-[var(--rc-text-muted)] max-w-sm leading-relaxed">
            Bring your capabilities into focus.
          </p>

          <div className="flex items-center gap-7 pt-2">
            <Link
              href={primaryHref}
              onMouseEnter={() => setHeroHoverBoost(1)}
              onMouseLeave={() => setHeroHoverBoost(0)}
              className="group inline-flex items-center gap-3 h-11 px-6 rounded-full bg-[var(--rc-text)] text-[var(--rc-bg)] text-xs font-medium tracking-wider uppercase hover:opacity-90 transition-all"
            >
              <span>{signedIn ? 'Open Workspace' : 'Get Started'}</span>
              <ArrowUpRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </Link>

            {!signedIn && (
              <Link
                href="/login"
                className="text-xs tracking-wider uppercase text-[var(--rc-text-muted)] hover:text-[var(--rc-text)] underline underline-offset-8 decoration-[var(--rc-border-strong)] transition-colors"
              >
                Sign in
              </Link>
            )}
          </div>
        </motion.div>
      </main>

      {/* Quiet Bottom Whisper */}
      <footer className="relative z-20 max-w-6xl w-full mx-auto px-6 sm:px-10 py-6 flex items-center justify-between text-[11px] font-mono tracking-[0.16em] uppercase text-[var(--rc-text-subtle)]">
        <span>Move cursor to sculpt</span>
        <span>Samarth</span>
      </footer>
    </div>
  );
}
