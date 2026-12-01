'use client';

import React from 'react';
import { RESUME_ACCENT_PALETTES, safeExternalUrl } from '@/lib/workspace-helpers';
import type { ResumeData, ResumeLayoutConfig, ResumeSectionKey } from '@/types';

export type SkillGroupId = 'technical' | 'tools' | 'soft' | 'languages';

export interface ResumePageSlice {
  includeHeader: boolean;
  includeSummary: boolean;
  includeSkills: boolean;
  skillGroups?: SkillGroupId[];
  experienceIds: string[];
  projectIds: string[];
  includeEducation: boolean;
  includeCertifications: boolean;
}

interface A4TemplatesProps {
  resume: ResumeData;
  layout: ResumeLayoutConfig;
  elementId?: string;
  slice?: ResumePageSlice;
  fixedHeight?: boolean;
  className?: string;
}

function getDensityMetrics(density: ResumeLayoutConfig['density'], scale: number) {
  const baseFont =
    density === 'compact' ? 9.5 * scale : density === 'spacious' ? 10.8 * scale : 10 * scale;
  const lineHeight = density === 'compact' ? 1.36 : density === 'spacious' ? 1.52 : 1.44;
  const sectionGap = density === 'compact' ? 12 : density === 'spacious' ? 20 : 16;
  const itemGap = density === 'compact' ? 7 : density === 'spacious' ? 12 : 9;
  const pagePadding = density === 'compact' ? 28 : density === 'spacious' ? 40 : 34;

  return { baseFont, lineHeight, sectionGap, itemGap, pagePadding };
}

function photoBorderRadius(shape: ResumeLayoutConfig['photoShape']): string {
  if (shape === 'circle') return '9999px';
  if (shape === 'rounded') return '10px';
  return '2px';
}

function renderPhoto(resume: ResumeData, layout: ResumeLayoutConfig, size = 66) {
  const show = layout.showPhoto ?? resume.personal.showPhoto;
  const url = resume.personal.photoUrl;
  if (!show || !url) return null;

  return (
    /* eslint-disable-next-line @next/next/no-img-element */
    <img
      src={url}
      alt={resume.personal.fullName || 'Candidate portrait'}
      crossOrigin="anonymous"
      style={{
        width: `${size}px`,
        height: `${size}px`,
        objectFit: 'cover',
        borderRadius: photoBorderRadius(layout.photoShape || resume.personal.photoShape),
        border: '1px solid #cbd5e1',
        flexShrink: 0,
      }}
    />
  );
}

/**
 * Pure inline-hex/RGB A4 Resume Renderer supporting 8 distinct layouts and discrete page slicing.
 * Avoids Tailwind v4 oklch() colors inside this subtree so html2canvas PDF slicing
 * and native vector @media print never suffer color-parsing crashes or bleed.
 */
export default function A4Templates({
  resume,
  layout,
  elementId,
  slice,
  fixedHeight = false,
  className = '',
}: A4TemplatesProps) {
  const palette = RESUME_ACCENT_PALETTES[layout.accent] || RESUME_ACCENT_PALETTES.indigo;
  const m = getDensityMetrics(layout.density, layout.fontScale || 1);

  const visibleSections = layout.sectionOrder.filter(
    (sec) => !layout.hiddenSections.includes(sec)
  );

  const includeHeader = slice ? slice.includeHeader : true;
  const includeSummary = slice ? slice.includeSummary : true;
  const includeSkills = slice ? slice.includeSkills : true;
  const includeEducation = slice ? slice.includeEducation : true;
  const includeCertifications = slice ? slice.includeCertifications : true;

  const filteredExperiences = slice
    ? resume.experiences.filter((e) => slice.experienceIds.includes(e.id))
    : resume.experiences;

  const filteredProjects = slice
    ? resume.projects.filter((p) => slice.projectIds.includes(p.id))
    : resume.projects;

  const contactItems = [
    resume.personal.email,
    resume.personal.phone,
    resume.personal.location,
    resume.personal.linkedin,
    resume.personal.github,
    resume.personal.website,
  ]
    .map((v) => (v || '').trim())
    .filter(Boolean);

  const sectionHeadingStyle: React.CSSProperties =
    layout.template === 'executive-classic'
      ? {
          fontSize: `${m.baseFont + 1.5}pt`,
          fontWeight: 700,
          letterSpacing: '0.06em',
          textTransform: 'uppercase',
          color: '#0f172a',
          borderBottom: '1.5px solid #0f172a',
          paddingBottom: '3px',
          marginBottom: `${m.itemGap}px`,
        }
      : layout.template === 'minimalist-swiss'
      ? {
          fontSize: `${m.baseFont + 0.5}pt`,
          fontWeight: 700,
          letterSpacing: '0.12em',
          textTransform: 'uppercase',
          color: '#334155',
          borderBottom: '1px solid #e2e8f0',
          paddingBottom: '4px',
          marginBottom: `${m.itemGap}px`,
        }
      : {
          fontSize: `${m.baseFont + 1}pt`,
          fontWeight: 700,
          letterSpacing: '0.08em',
          textTransform: 'uppercase',
          color: palette.primary,
          borderBottom: `1.5px solid ${palette.border}`,
          paddingBottom: '3px',
          marginBottom: `${m.itemGap}px`,
        };

  const renderSection = (key: ResumeSectionKey) => {
    if (key === 'summary') {
      if (!includeSummary || !resume.summary.trim()) return null;
      return (
        <section
          key="summary"
          data-rc-block="summary"
          className="rc-avoid-break"
          style={{ marginBottom: `${m.sectionGap}px` }}
        >
          <h2 style={sectionHeadingStyle}>Professional Summary</h2>
          <p style={{ margin: 0, color: '#1e293b', fontSize: `${m.baseFont}pt`, lineHeight: m.lineHeight }}>
            {resume.summary}
          </p>
        </section>
      );
    }

    if (key === 'skills') {
      if (!includeSkills) return null;
      const allPopulatedGroups: { id: SkillGroupId; label: string; items: string[] }[] = (
        [
          { id: 'technical' as const, label: 'Technical', items: resume.skills.technical },
          { id: 'tools' as const, label: 'Tools & Cloud', items: resume.skills.tools },
          { id: 'soft' as const, label: 'Leadership', items: resume.skills.soft },
          { id: 'languages' as const, label: 'Languages', items: resume.skills.languages },
        ]
      ).filter((g) => g.items.length > 0);

      if (allPopulatedGroups.length === 0) return null;

      const isSidebarLayout =
        layout.template === 'nordic-sidebar' || layout.template === 'two-column-slate';
      const groups =
        !isSidebarLayout && slice?.skillGroups && slice.skillGroups.length > 0
          ? allPopulatedGroups.filter((g) => slice.skillGroups!.includes(g.id))
          : allPopulatedGroups;

      if (groups.length === 0) return null;

      const isSkillsContinued =
        !isSidebarLayout &&
        Boolean(slice?.skillGroups) &&
        groups[0]?.id !== allPopulatedGroups[0]?.id;

      return (
        <section
          key="skills"
          data-rc-block={isSidebarLayout ? 'skills' : undefined}
          className="rc-avoid-break"
          style={{ marginBottom: `${m.sectionGap}px` }}
        >
          <h2 style={sectionHeadingStyle}>
            {isSkillsContinued ? 'Core Skills (Continued)' : 'Core Skills'}
          </h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: `${Math.max(4, m.itemGap - 3)}px` }}>
            {groups.map((grp) => (
              <div
                key={grp.id}
                data-rc-block={!isSidebarLayout ? `skill:${grp.id}` : undefined}
                style={{ fontSize: `${m.baseFont}pt`, lineHeight: m.lineHeight, color: '#1e293b' }}
              >
                <strong style={{ color: '#0f172a' }}>{grp.label}: </strong>
                <span>{grp.items.join(' · ')}</span>
              </div>
            ))}
          </div>
        </section>
      );
    }

    if (key === 'experiences') {
      if (filteredExperiences.length === 0) return null;
      const isContinued =
        Boolean(slice) &&
        resume.experiences.length > 0 &&
        filteredExperiences[0]?.id !== resume.experiences[0]?.id;

      return (
        <section key="experiences" style={{ marginBottom: `${m.sectionGap}px` }}>
          <h2 style={sectionHeadingStyle}>{isContinued ? 'Experience (Continued)' : 'Experience'}</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: `${m.itemGap + 3}px` }}>
            {filteredExperiences.map((exp) => (
              <div key={exp.id} data-rc-block={`exp:${exp.id}`} className="rc-avoid-break">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '12px' }}>
                  <div style={{ fontSize: `${m.baseFont + 0.8}pt`, fontWeight: 700, color: '#0f172a' }}>
                    {exp.role || 'Role'}{' '}
                    {exp.company ? (
                      <span style={{ fontWeight: 600, color: palette.primary }}>· {exp.company}</span>
                    ) : null}
                  </div>
                  <div style={{ fontSize: `${m.baseFont - 0.8}pt`, color: '#475569', whiteSpace: 'nowrap' }}>
                    {[exp.startDate, exp.current ? 'Present' : exp.endDate].filter(Boolean).join(' – ')}
                    {exp.location ? ` · ${exp.location}` : ''}
                  </div>
                </div>
                {exp.bullets.filter((b) => b.trim()).length > 0 && (
                  <ul
                    style={{
                      margin: '4px 0 0 0',
                      paddingLeft: '16px',
                      color: '#1e293b',
                      fontSize: `${m.baseFont}pt`,
                      lineHeight: m.lineHeight,
                    }}
                  >
                    {exp.bullets
                      .filter((b) => b.trim())
                      .map((bullet, bIdx) => (
                        <li key={bIdx} style={{ marginBottom: '2px' }}>
                          {bullet}
                        </li>
                      ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </section>
      );
    }

    if (key === 'projects') {
      if (filteredProjects.length === 0) return null;
      const isContinued =
        Boolean(slice) &&
        resume.projects.length > 0 &&
        filteredProjects[0]?.id !== resume.projects[0]?.id;

      return (
        <section key="projects" style={{ marginBottom: `${m.sectionGap}px` }}>
          <h2 style={sectionHeadingStyle}>{isContinued ? 'Projects (Continued)' : 'Projects'}</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: `${m.itemGap + 2}px` }}>
            {filteredProjects.map((proj) => {
              const safeLink = safeExternalUrl(proj.link);
              return (
                <div key={proj.id} data-rc-block={`proj:${proj.id}`} className="rc-avoid-break">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '8px' }}>
                    <span style={{ fontSize: `${m.baseFont + 0.6}pt`, fontWeight: 700, color: '#0f172a' }}>
                      {proj.name}
                    </span>
                    {safeLink && (
                      <a
                        href={safeLink}
                        target="_blank"
                        rel="noreferrer"
                        style={{ fontSize: `${m.baseFont - 1}pt`, color: palette.primary, textDecoration: 'none' }}
                      >
                        {proj.link}
                      </a>
                    )}
                  </div>
                  {proj.description && (
                    <p style={{ margin: '2px 0', fontSize: `${m.baseFont}pt`, color: '#334155', lineHeight: m.lineHeight }}>
                      {proj.description}
                    </p>
                  )}
                  {proj.bullets.filter((b) => b.trim()).length > 0 && (
                    <ul
                      style={{
                        margin: '3px 0 0 0',
                        paddingLeft: '16px',
                        color: '#1e293b',
                        fontSize: `${m.baseFont}pt`,
                        lineHeight: m.lineHeight,
                      }}
                    >
                      {proj.bullets
                        .filter((b) => b.trim())
                        .map((b, bi) => (
                          <li key={bi} style={{ marginBottom: '2px' }}>
                            {b}
                          </li>
                        ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      );
    }

    if (key === 'education') {
      if (!includeEducation || resume.education.length === 0) return null;
      return (
        <section
          key="education"
          data-rc-block="education"
          className="rc-avoid-break"
          style={{ marginBottom: `${m.sectionGap}px` }}
        >
          <h2 style={sectionHeadingStyle}>Education</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: `${m.itemGap}px` }}>
            {resume.education.map((edu) => (
              <div key={edu.id} style={{ display: 'flex', justifyContent: 'space-between', gap: '12px' }}>
                <div>
                  <div style={{ fontSize: `${m.baseFont + 0.4}pt`, fontWeight: 700, color: '#0f172a' }}>
                    {edu.institution}
                  </div>
                  <div style={{ fontSize: `${m.baseFont}pt`, color: '#334155' }}>
                    {[edu.degree, edu.field].filter(Boolean).join(' in ')}
                    {edu.gpa ? ` · GPA ${edu.gpa}` : ''}
                  </div>
                </div>
                <div style={{ fontSize: `${m.baseFont - 0.5}pt`, color: '#475569', whiteSpace: 'nowrap' }}>
                  {edu.gradYear}
                </div>
              </div>
            ))}
          </div>
        </section>
      );
    }

    if (key === 'certifications') {
      if (!includeCertifications || resume.certifications.length === 0) return null;
      return (
        <section
          key="certifications"
          data-rc-block="certifications"
          className="rc-avoid-break"
          style={{ marginBottom: `${m.sectionGap}px` }}
        >
          <h2 style={sectionHeadingStyle}>Certifications</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            {resume.certifications.map((cert) => (
              <div
                key={cert.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: `${m.baseFont}pt`,
                  color: '#1e293b',
                }}
              >
                <span>
                  <strong style={{ color: '#0f172a' }}>{cert.name}</strong>
                  {cert.issuer ? ` · ${cert.issuer}` : ''}
                </span>
                <span style={{ color: '#475569' }}>{cert.year}</span>
              </div>
            ))}
          </div>
        </section>
      );
    }

    return null;
  };

  const fontFamily =
    layout.template === 'executive-classic'
      ? 'Georgia, "Times New Roman", serif'
      : 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

  const baseSheetStyle: React.CSSProperties = {
    width: '210mm',
    height: fixedHeight ? '297mm' : undefined,
    minHeight: '297mm',
    backgroundColor: '#ffffff',
    color: '#0f172a',
    fontFamily,
    boxSizing: 'border-box',
    padding: `${m.pagePadding}px`,
    overflow: fixedHeight ? 'hidden' : 'visible',
  };

  // Two-column layouts: 'nordic-sidebar' & 'two-column-slate'
  if (layout.template === 'nordic-sidebar' || layout.template === 'two-column-slate') {
    const sidebarBg = layout.template === 'nordic-sidebar' ? palette.soft : '#f8fafc';
    const sidebarSections: ResumeSectionKey[] = ['skills', 'education', 'certifications'];
    const mainSections = visibleSections.filter((s) => !sidebarSections.includes(s));
    const orderedSidebar = visibleSections.filter((s) => sidebarSections.includes(s));

    return (
      <div
        id={elementId}
        className={className}
        data-template={layout.template}
        style={{
          ...baseSheetStyle,
          padding: 0,
          display: 'grid',
          gridTemplateColumns: '68mm 1fr',
        }}
      >
        <aside
          style={{
            backgroundColor: sidebarBg,
            borderRight: '1px solid #e2e8f0',
            padding: `${m.pagePadding}px 20px`,
            boxSizing: 'border-box',
          }}
        >
          {includeHeader && (
            <div data-rc-header="true" style={{ marginBottom: `${m.sectionGap + 2}px` }}>
              {renderPhoto(resume, layout, 76)}
              <h1
                style={{
                  margin: layout.showPhoto && resume.personal.photoUrl ? '10px 0 2px 0' : '0 0 2px 0',
                  fontSize: `${m.baseFont + 7}pt`,
                  fontWeight: 800,
                  color: '#0f172a',
                  lineHeight: 1.15,
                }}
              >
                {resume.personal.fullName || 'Your Name'}
              </h1>
              {resume.personal.jobTitle && (
                <div style={{ fontSize: `${m.baseFont + 0.5}pt`, fontWeight: 600, color: palette.primary }}>
                  {resume.personal.jobTitle}
                </div>
              )}
              <div style={{ marginTop: '10px', display: 'flex', flexDirection: 'column', gap: '3px', fontSize: `${m.baseFont - 0.8}pt`, color: '#334155', wordBreak: 'break-word' }}>
                {contactItems.map((c) => (
                  <span key={c}>{c}</span>
                ))}
              </div>
            </div>
          )}

          {orderedSidebar.map((sec) => renderSection(sec))}
        </aside>

        <main style={{ padding: `${m.pagePadding}px ${m.pagePadding}px`, boxSizing: 'border-box' }}>
          {mainSections.map((sec) => renderSection(sec))}
        </main>
      </div>
    );
  }

  // Editorial Banner Header ('header-banner')
  if (layout.template === 'header-banner') {
    return (
      <div
        id={elementId}
        className={className}
        data-template={layout.template}
        style={{ ...baseSheetStyle, padding: 0 }}
      >
        {includeHeader && (
          <header
            data-rc-header="true"
            style={{
              backgroundColor: palette.primary,
              color: '#ffffff',
              padding: `${Math.max(22, m.pagePadding - 4)}px ${m.pagePadding}px`,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '16px',
            }}
          >
            <div>
              <h1 style={{ margin: 0, fontSize: `${m.baseFont + 10}pt`, fontWeight: 800, color: '#ffffff' }}>
                {resume.personal.fullName || 'Your Name'}
              </h1>
              {resume.personal.jobTitle && (
                <div style={{ marginTop: '2px', fontSize: `${m.baseFont + 1.5}pt`, color: '#e2e8f0', fontWeight: 500 }}>
                  {resume.personal.jobTitle}
                </div>
              )}
              <div style={{ marginTop: '8px', display: 'flex', flexWrap: 'wrap', gap: '10px', fontSize: `${m.baseFont - 0.8}pt`, color: '#f8fafc' }}>
                {contactItems.map((c) => (
                  <span key={c}>{c}</span>
                ))}
              </div>
            </div>
            {renderPhoto(resume, layout, 72)}
          </header>
        )}

        <div style={{ padding: `${m.pagePadding - 4}px ${m.pagePadding}px` }}>
          {visibleSections.map((sec) => renderSection(sec))}
        </div>
      </div>
    );
  }

  // Single-column variants: 'modern-crisp', 'minimalist-swiss', 'executive-classic', 'compact-single', 'specialist-cv'
  const orderedForSingleColumn =
    layout.template === 'specialist-cv'
      ? [
          ...visibleSections.filter((s) => s === 'summary' || s === 'skills' || s === 'projects'),
          ...visibleSections.filter((s) => s !== 'summary' && s !== 'skills' && s !== 'projects'),
        ]
      : visibleSections;

  const isCenteredHeader = layout.template === 'executive-classic';

  return (
    <div id={elementId} className={className} data-template={layout.template} style={baseSheetStyle}>
      {includeHeader && (
        <header
          data-rc-header="true"
          style={{
            borderBottom:
              layout.template === 'minimalist-swiss'
                ? '2px solid #0f172a'
                : `2px solid ${palette.primary}`,
            paddingBottom: '12px',
            marginBottom: `${m.sectionGap}px`,
            display: 'flex',
            flexDirection: isCenteredHeader ? 'column' : 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            textAlign: isCenteredHeader ? 'center' : 'left',
            gap: '14px',
          }}
        >
          <div style={{ flex: 1 }}>
            <h1
              style={{
                margin: 0,
                fontSize: `${m.baseFont + 10}pt`,
                fontWeight: 800,
                color: '#0f172a',
                letterSpacing: layout.template === 'minimalist-swiss' ? '-0.02em' : 'normal',
              }}
            >
              {resume.personal.fullName || 'Your Name'}
            </h1>
            {resume.personal.jobTitle && (
              <div
                style={{
                  marginTop: '2px',
                  fontSize: `${m.baseFont + 1.4}pt`,
                  fontWeight: 600,
                  color: layout.template === 'executive-classic' ? '#334155' : palette.primary,
                }}
              >
                {resume.personal.jobTitle}
              </div>
            )}
            <div
              style={{
                marginTop: '6px',
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: isCenteredHeader ? 'center' : 'flex-start',
                gap: '4px 12px',
                fontSize: `${m.baseFont - 0.7}pt`,
                color: '#475569',
              }}
            >
              {contactItems.map((c) => (
                <span key={c}>{c}</span>
              ))}
            </div>
          </div>
          {renderPhoto(resume, layout, 68)}
        </header>
      )}

      <div>{orderedForSingleColumn.map((sec) => renderSection(sec))}</div>
    </div>
  );
}
