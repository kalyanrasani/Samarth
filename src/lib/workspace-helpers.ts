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
  UploadedResumeCopy,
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
  { id: 'modern-crisp', name: 'Modern Crisp', subtitle: '1-Page Resume · Single-column with crisp accent headers' },
  { id: 'nordic-sidebar', name: 'Nordic Sidebar', subtitle: '1-Page Resume · Left rail for skills & contact' },
  { id: 'minimalist-swiss', name: 'Minimalist Swiss', subtitle: '1-Page Resume · Swiss grid with razor dividers' },
  { id: 'executive-classic', name: 'Executive Classic', subtitle: '1-Page Resume · Serif typography for senior leads' },
  { id: 'compact-single', name: 'Compact Single', subtitle: '1-Page Resume · High-density layout' },
  { id: 'two-column-slate', name: 'Two-Column Slate', subtitle: '1-Page Resume · Left summary rail + main track' },
  { id: 'header-banner', name: 'Header Banner', subtitle: '1-Page Resume · Full-width top banner' },
  { id: 'specialist-cv', name: 'Specialist CV', subtitle: '2-Page CV · Extended experience & technical depth' },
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

export async function persistUploadedResumeCopy(
  doc: UploadedDocumentInput,
  deleteAfterParse = false
): Promise<UploadedResumeCopy | null> {
  if (deleteAfterParse) return null;
  if (
    !doc.base64Data ||
    (doc.mimeType !== 'application/pdf' &&
      doc.mimeType !== 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
  ) {
    return null;
  }

  try {
    const res = await fetch('/api/documents', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'document',
        fileName: doc.fileName,
        mimeType: doc.mimeType,
        base64Data: doc.base64Data,
        isClientEncrypted: false,
        deleteAfterParse: false,
      }),
    });
    const json = await res.json();
    if (!res.ok || !json.data) return null;
    return json.data as UploadedResumeCopy;
  } catch {
    return null;
  }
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
