import React from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import A4Templates from '@/components/resume/A4Templates';
import { sampleResume } from '@/lib/sample-data';
import { DEFAULT_CLIENT_LAYOUT, RESUME_TEMPLATE_META } from '@/lib/workspace-helpers';

describe('A4 Printable Resume Templates & Branding Hygiene', () => {
  it('renders all 8 A4 templates using pure inline hex/RGB colors without oklch CSS crashes', () => {
    RESUME_TEMPLATE_META.forEach((meta) => {
      const { container, unmount } = render(
        <A4Templates
          resume={sampleResume}
          layout={{ ...DEFAULT_CLIENT_LAYOUT, template: meta.id }}
          elementId={`sheet-${meta.id}`}
        />
      );

      const sheet = container.querySelector(`#sheet-${meta.id}`) as HTMLElement | null;
      expect(sheet).not.toBeNull();
      expect(sheet?.style.backgroundColor).toBe('rgb(255, 255, 255)');
      expect(container.innerHTML).not.toMatch(/oklch|lab\(/i);

      // Verify clean Samarth naming without forbidden strings anywhere in rendered resume markup
      const text = container.textContent || '';
      expect(text).toContain('Alex Rivera');
      expect(text).not.toMatch(/\bATS\b|Chance of Selection|Selection Probability|JobMatch|100% Free/i);

      unmount();
    });
  });

  it('toggles candidate headshot strictly per layout showPhoto flag', () => {
    const withPhoto = {
      ...sampleResume,
      personal: {
        ...sampleResume.personal,
        photoUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
        showPhoto: true,
      },
    };

    const { rerender } = render(
      <A4Templates
        resume={withPhoto}
        layout={{ ...DEFAULT_CLIENT_LAYOUT, showPhoto: true }}
      />
    );
    expect(screen.getByAltText('Alex Rivera')).toBeInTheDocument();

    rerender(
      <A4Templates
        resume={withPhoto}
        layout={{ ...DEFAULT_CLIENT_LAYOUT, showPhoto: false }}
      />
    );
    expect(screen.queryByAltText('Alex Rivera')).toBeNull();
  });

  it('renders discrete page slices independently for separated multi-page layouts', () => {
    const page1 = {
      includeHeader: true,
      includeSummary: true,
      includeSkills: true,
      experienceIds: [sampleResume.experiences[0].id],
      projectIds: [],
      includeEducation: false,
      includeCertifications: false,
    };
    const page2 = {
      includeHeader: false,
      includeSummary: false,
      includeSkills: false,
      experienceIds: [sampleResume.experiences[1].id],
      projectIds: [sampleResume.projects[0].id],
      includeEducation: true,
      includeCertifications: true,
    };

    const { container: p1 } = render(
      <A4Templates resume={sampleResume} layout={DEFAULT_CLIENT_LAYOUT} slice={page1} fixedHeight />
    );
    const { container: p2 } = render(
      <A4Templates resume={sampleResume} layout={DEFAULT_CLIENT_LAYOUT} slice={page2} fixedHeight />
    );

    expect(p1.textContent).toContain('Apex Cloud Solutions');
    expect(p1.textContent).not.toContain('Vanguard Interactive Labs');
    expect(p2.textContent).toContain('Vanguard Interactive Labs');
    expect(p2.textContent).toContain('Experience (Continued)');
    expect(p2.textContent).not.toContain('Alex Rivera');
  });
});
