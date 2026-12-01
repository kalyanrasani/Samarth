'use client';

import React, { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Check, Loader2, Sun, Moon } from 'lucide-react';
import { useTheme } from '@/components/ui/Providers';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  success?: boolean;
  icon?: React.ReactNode;
}

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  loading = false,
  success = false,
  icon,
  disabled,
  className = '',
  type = 'button',
  ...props
}: ButtonProps) {
  const reduceMotion = useReducedMotion();

  const variantClasses: Record<NonNullable<ButtonProps['variant']>, string> = {
    primary:
      'bg-[var(--rc-accent)] hover:bg-[var(--rc-accent-hover)] text-white border border-transparent shadow-sm',
    secondary:
      'bg-[var(--rc-surface)] hover:bg-[var(--rc-surface-elevated)] text-[var(--rc-text)] border border-[var(--rc-border-strong)]',
    ghost:
      'bg-transparent hover:bg-[var(--rc-accent-soft)] text-[var(--rc-text-muted)] hover:text-[var(--rc-text)] border border-transparent',
    danger:
      'bg-[var(--rc-danger-soft)] hover:bg-[var(--rc-danger)] text-[var(--rc-danger)] hover:text-white border border-[var(--rc-danger)]/30',
  };

  const sizeClasses: Record<NonNullable<ButtonProps['size']>, string> = {
    sm: 'h-8 px-3 text-xs rounded-[10px] gap-1.5',
    md: 'h-10 px-4 text-xs sm:text-sm rounded-[12px] gap-2',
    lg: 'h-11 px-5 text-sm rounded-[12px] gap-2',
  };

  const isDisabled = Boolean(disabled || loading);

  return (
    <motion.button
      type={type}
      whileTap={isDisabled || reduceMotion ? undefined : { scale: 0.97 }}
      disabled={isDisabled}
      className={`inline-flex flex-row items-center justify-center whitespace-nowrap shrink-0 font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--rc-ring)] disabled:opacity-45 disabled:pointer-events-none cursor-pointer select-none ${variantClasses[variant]} ${sizeClasses[size]} ${className}`}
      {...(props as React.ComponentPropsWithoutRef<typeof motion.button>)}
    >
      {loading ? (
        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
      ) : success ? (
        <Check className="w-3.5 h-3.5 text-[var(--rc-success)] shrink-0" />
      ) : icon ? (
        <span className="inline-flex items-center shrink-0">{icon}</span>
      ) : null}
      <span className="inline-flex flex-row items-center justify-center gap-1.5 whitespace-nowrap">{children}</span>
    </motion.button>
  );
}

export function Panel({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-[14px] border border-[var(--rc-border)] bg-[var(--rc-surface)]/80 backdrop-blur-md ${className}`}
      style={{ boxShadow: 'var(--rc-shadow-sm)' }}
    >
      {children}
    </div>
  );
}

export function Skeleton({ className = '' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded-[10px] bg-[var(--rc-border-strong)]/60 ${className}`}
    />
  );
}

export function WorkspaceSkeleton() {
  return (
    <div className="space-y-6 p-6">
      <div className="flex items-center justify-between">
        <div className="space-y-2">
          <Skeleton className="h-6 w-52" />
          <Skeleton className="h-4 w-80" />
        </div>
        <Skeleton className="h-10 w-36" />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-28 w-full" />
      </div>
      <Skeleton className="h-72 w-full" />
    </div>
  );
}

export function AnimatedNumber({ value, suffix = '' }: { value: number; suffix?: string }) {
  const [display, setDisplay] = useState(0);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (reduceMotion) return;
    const start = display;
    const diff = value - start;
    if (diff === 0) return;

    const duration = 500;
    const t0 = performance.now();
    let frame = 0;

    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setDisplay(Math.round(start + diff * eased));
      if (p < 1) {
        frame = requestAnimationFrame(step);
      }
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, reduceMotion]);

  return (
    <span className="tabular-nums">
      {reduceMotion ? value : display}
      {suffix}
    </span>
  );
}

export function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
      title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
      className="h-9 w-9 inline-flex items-center justify-center rounded-[10px] border border-[var(--rc-border)] bg-[var(--rc-surface)] text-[var(--rc-text-muted)] hover:text-[var(--rc-text)] hover:border-[var(--rc-border-strong)] transition-colors cursor-pointer"
    >
      {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
    </button>
  );
}
