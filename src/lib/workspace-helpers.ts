import { readUploadedDocument } from '@/lib/parser';
import type {
  AnalysisResult,
  CoverLetterData,
  JobDescription,
  ResumeAccentId,
  ResumeLayoutConfig,
  ResumeSectionKey,
  ResumeTemplateId,
  StructuredJobDescription,
  UploadedDocumentInput,
} from '@/types';

export const DEFAULT_SECTION_ORDER: ResumeSectionKey[] = [
  'summary',
  'experiences',
  'skills',
  'projects',
  'education',
  'certifications',
];

export const DEFAULT_CLIENT_LAYOUT: ResumeLayoutConfig = {
  template: 'modern-crisp',
  accent: 'indigo',
  density: 'balanced',
  fontScale: 1,
  showPhoto: false,
  photoShape: 'circle',
  sectionOrder: DEFAULT_SECTION_ORDER,
  hiddenSections: [],
};

export const RESUME_TEMPLATE_META: {
  id: ResumeTemplateId;
  name: string;
  subtitle: string;
}[] = [
  { id: 'modern-crisp', name: 'Modern Crisp', subtitle: 'Clean single-column with bold accent headers' },
  { id: 'nordic-sidebar', name: 'Nordic Sidebar', subtitle: 'Left navigation rail for skills & contact' },
  { id: 'minimalist-swiss', name: 'Minimalist Swiss', subtitle: 'Swiss grid hierarchy with razor dividers' },
  { id: 'executive-classic', name: 'Executive Classic', subtitle: 'Refined serif authority for senior leads' },
  { id: 'compact-single', name: 'Compact Single', subtitle: 'High-density layout maximizing A4 real estate' },
  { id: 'two-column-slate', name: 'Two-Column Slate', subtitle: 'Balanced left summary column + main history' },
  { id: 'header-banner', name: 'Header Banner', subtitle: 'Full-width editorial banner top strip' },
  { id: 'specialist-cv', name: 'Specialist CV', subtitle: 'Project-forward & technical focus' },
];

export const RESUME_ACCENT_PALETTES: Record<
  ResumeAccentId,
  { name: string; primary: string; soft: string; border: string }
> = {
  indigo: { name: 'Indigo', primary: '#4338ca', soft: '#eef2ff', border: '#c7d2fe' },
  slate: { name: 'Charcoal', primary: '#1e293b', soft: '#f1f5f9', border: '#cbd5e1' },
  emerald: { name: 'Emerald', primary: '#047857', soft: '#ecfdf5', border: '#a7f3d0' },
  navy: { name: 'Navy', primary: '#1d4ed8', soft: '#eff6ff', border: '#bfdbfe' },
  plum: { name: 'Plum', primary: '#6d28d9', soft: '#f5f3ff', border: '#ddd6fe' },
  crimson: { name: 'Crimson', primary: '#be123c', soft: '#fff1f2', border: '#fecdd3' },
  teal: { name: 'Teal', primary: '#0f766e', soft: '#f0fdfa', border: '#99f6e4' },
  amber: { name: 'Bronze', primary: '#b45309', soft: '#fffbeb', border: '#fde68a' },
};

export const DEFAULT_EMPTY_ANALYSIS: AnalysisResult = {
  matchScores: {
    overallMatch: 0,
    keywordCoverage: 0,
    skillsAlignment: 0,
    experienceRelevance: 0,
  },
  roleFitVerdict: 'Not yet evaluated against a target JD',
  summaryFeedback: 'Run a JD comparison to measure alignment and identify skill gaps.',
  evidenceItems: [],
  skillBreakdown: {
    technical: { matched: [], missingRequired: [], missingPreferred: [] },
    functional: { matched: [], missingRequired: [], missingPreferred: [] },
    interpersonal: { matched: [], missingRequired: [], missingPreferred: [] },
  },
  matchedKeywords: [],
  missingRequiredKeywords: [],
  missingPreferredKeywords: [],
  missingQualifications: [],
  duplicateKeywordsDetected: [],
  bulletImprovements: [],
  keyStrengths: [],
  gapFlags: [],
  actionPlan: [],
  careerGapRecommendations: [],
};

export const DEFAULT_EMPTY_COVER_LETTER: CoverLetterData = {
  recipientName: 'Hiring Team',
  recipientTitle: 'Hiring Manager',
  companyName: '',
  jobTitle: '',
  tone: 'professional',
  content: '',
};

export async function fileToUploadedDoc(file: File): Promise<UploadedDocumentInput> {
  return readUploadedDocument(file);
}

export function buildFallbackStructuredJd(jd: JobDescription): StructuredJobDescription {
  if (jd.structured) return jd.structured;
  return {
    title: jd.title || 'Target Role',
    company: jd.company || '',
    location: jd.location || '',
    experienceRequired: '',
    summary: jd.rawText.slice(0, 400),
    mustHaveSkills: [],
    niceToHaveSkills: [],
    responsibilities: [],
    qualifications: [],
    domainKeywords: [],
  };
}

export function safeExternalUrl(url?: string): string | undefined {
  if (!url) return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export function formatShortDate(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}
