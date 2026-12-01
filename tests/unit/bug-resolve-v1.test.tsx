import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/login',
}));

vi.mock('framer-motion', () => {
  const MOTION_PROPS = new Set([
    'whileTap',
    'whileHover',
    'initial',
    'animate',
    'exit',
    'transition',
  ]);
  return {
    motion: new Proxy(
      {},
      {
        get: (_target, prop: string) =>
          ({ children, ...rest }: React.HTMLAttributes<HTMLElement> & Record<string, unknown>) => {
            const domProps = Object.fromEntries(
              Object.entries(rest).filter(([k]) => !MOTION_PROPS.has(k))
            );
            return React.createElement(
              prop === 'button' || prop === 'form' ? prop : 'div',
              domProps as React.HTMLAttributes<HTMLElement>,
              children
            );
          },
      }
    ),
    AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    useReducedMotion: () => true,
  };
});

vi.mock('@/components/ThreeCanvas', () => ({
  default: () => <div data-testid="three-canvas" />,
}));

import PreparingLoader from '@/components/animations/PreparingLoader';
import LoginPage from '@/app/(auth)/login/page';
import A4Templates from '@/components/resume/A4Templates';
import { DEFAULT_CLIENT_LAYOUT, RESUME_TEMPLATE_META } from '@/lib/workspace-helpers';
import { sampleResume } from '@/lib/sample-data';

describe('Bug Resolve Ver1.0 UI & Layout checks', () => {
  it('removes "In the Kitchen" culinary text from PreparingLoader (Bug 5)', () => {
    render(<PreparingLoader visible />);
    expect(screen.getByText('Preparing Your Workspace')).toBeInTheDocument();
    expect(screen.queryByText(/in the kitchen/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/chef/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/marinating/i)).not.toBeInTheDocument();
  });

  it('removes Magic Link sign-in tab on LoginPage while preserving Password Sign In (Bug 1)', () => {
    render(<LoginPage />);
    expect(screen.getByRole('heading', { name: /^sign in$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^sign in$/i })).toBeInTheDocument();
    expect(screen.queryByText(/magic link/i)).not.toBeInTheDocument();
  });

  it('marks only specialist-cv as 2-Page CV and all other templates as 1-Page Resume (Bug 2)', () => {
    const cvEntries = RESUME_TEMPLATE_META.filter((m) => m.subtitle.startsWith('2-Page CV'));
    const resumeEntries = RESUME_TEMPLATE_META.filter((m) =>
      m.subtitle.startsWith('1-Page Resume')
    );

    expect(cvEntries.map((m) => m.id)).toEqual(['specialist-cv']);
    expect(resumeEntries).toHaveLength(7);
  });

  it('renders granular Core Skills groups cleanly across page slices (Bug 3)', () => {
    const richResume = {
      ...sampleResume,
      skills: {
        technical: ['TypeScript', 'Next.js'],
        tools: ['Docker', 'Postgres'],
        soft: ['Technical Leadership'],
        languages: ['English', 'Hindi'],
      },
    };

    const { container: page1Container } = render(
      <A4Templates
        resume={richResume}
        layout={DEFAULT_CLIENT_LAYOUT}
        slice={{
          includeHeader: false,
          includeSummary: false,
          includeSkills: true,
          skillGroups: ['technical', 'tools'],
          experienceIds: [],
          projectIds: [],
          includeEducation: false,
          includeCertifications: false,
        }}
      />
    );
    expect(page1Container.textContent).toContain('Core Skills');
    expect(page1Container.textContent).not.toContain('Core Skills (Continued)');
    expect(page1Container.textContent).toContain('Technical:');
    expect(page1Container.textContent).toContain('Tools & Cloud:');
    expect(page1Container.textContent).not.toContain('Languages:');

    const { container: page2Container } = render(
      <A4Templates
        resume={richResume}
        layout={DEFAULT_CLIENT_LAYOUT}
        slice={{
          includeHeader: false,
          includeSummary: false,
          includeSkills: true,
          skillGroups: ['soft', 'languages'],
          experienceIds: [],
          projectIds: [],
          includeEducation: false,
          includeCertifications: false,
        }}
      />
    );
    expect(page2Container.textContent).toContain('Core Skills (Continued)');
    expect(page2Container.textContent).toContain('Languages:');
  });
});
