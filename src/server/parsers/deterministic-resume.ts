import 'server-only';
import zlib from 'node:zlib';
import mammoth from 'mammoth';
import { validateDocumentUploadBuffer } from '@/lib/security/file-validation';
import { ResumeDataSchema, StructuredJobDescriptionSchema } from '@/lib/validation/schemas';
import type {
  AnalysisResult,
  JobDescription,
  ResumeData,
  StructuredJobDescription,
  UploadedDocumentInput,
} from '@/types';
import type { CapabilitiesSynthesisInput } from '@/server/ai/gemini-gateway';

interface PdfTextItemLike {
  str?: string;
  transform?: number[];
  hasEOL?: boolean;
}

async function extractPdfPlainText(buffer: Buffer): Promise<string> {
  try {
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const loadingTask = pdfjs.getDocument({
      data: new Uint8Array(buffer),
      useWorkerFetch: false,
      verbosity: 0,
    });
    const doc = await loadingTask.promise;
    const pages: string[] = [];

    for (let pageNum = 1; pageNum <= doc.numPages; pageNum++) {
      const page = await doc.getPage(pageNum);
      const content = await page.getTextContent();
      const rows = new Map<number, { x: number; text: string }[]>();

      for (const rawItem of content.items) {
        const item = rawItem as PdfTextItemLike;
        const text = (item.str || '').trim();
        if (!text) continue;
        const x = Array.isArray(item.transform) ? item.transform[4] ?? 0 : 0;
        const yRaw = Array.isArray(item.transform) ? item.transform[5] ?? 0 : 0;
        const yBucket = Math.round(yRaw / 4) * 4;
        const row = rows.get(yBucket) || [];
        row.push({ x, text });
        rows.set(yBucket, row);
      }

      const sortedY = Array.from(rows.keys()).sort((a, b) => b - a);
      const pageLines = sortedY.map((y) => {
        const items = rows.get(y)!.sort((a, b) => a.x - b.x);
        return items.map((i) => i.text).join(' ').replace(/\s{2,}/g, ' ').trim();
      });
      pages.push(pageLines.filter(Boolean).join('\n'));
    }

    const joined = pages.join('\n').trim();
    if (joined) return joined;
  } catch {
    // Fall through to pure-Node FlateDecode + ASCII PDF scanner when worker/DOMMatrix unavailable
  }

  return extractFlateAndRawPdfText(buffer);
}

function unescapePdfLiteral(raw: string): string {
  return raw
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, ' ')
    .replace(/\\([()\\])/g, '$1');
}

function extractTextFromPdfStream(streamText: string): string {
  const chunks: string[] = [];
  const tokenRegex = /\((?:\\.|[^\\()])*\)\s*Tj|\[(?:[^[\]]*)\]\s*TJ|\bT[dD*m]\b/g;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(streamText)) !== null) {
    const tok = match[0];
    if (tok.endsWith('Tj')) {
      const lit = tok.slice(1, tok.lastIndexOf(')'));
      const clean = unescapePdfLiteral(lit);
      if (clean) chunks.push(clean);
    } else if (tok.endsWith('TJ')) {
      const literals = Array.from(tok.matchAll(/\(((?:\\.|[^\\()])*)\)/g)).map((m) =>
        unescapePdfLiteral(m[1])
      );
      if (literals.length > 0) chunks.push(literals.join(''));
    } else {
      chunks.push('\n');
    }
  }

  return chunks
    .join(' ')
    .replace(/[ \t]*\n[ \t]*/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function extractFlateAndRawPdfText(buffer: Buffer): string {
  const latin = buffer.toString('latin1');
  const streamParts: string[] = [];
  let cursor = 0;

  while (cursor < latin.length) {
    const streamIdx = latin.indexOf('stream', cursor);
    if (streamIdx < 0) break;
    let dataStart = streamIdx + 6;
    if (latin[dataStart] === '\r' && latin[dataStart + 1] === '\n') dataStart += 2;
    else if (latin[dataStart] === '\n' || latin[dataStart] === '\r') dataStart += 1;

    const endIdx = latin.indexOf('endstream', dataStart);
    if (endIdx < 0) break;

    const slice = buffer.subarray(dataStart, endIdx);
    let contentStr = '';
    try {
      contentStr = zlib.inflateSync(slice).toString('latin1');
    } catch {
      const rawStr = slice.toString('latin1');
      if (/\)\s*Tj|\bTJ\b/.test(rawStr)) {
        contentStr = rawStr;
      }
    }

    if (contentStr && (/\)\s*Tj|\bTJ\b/.test(contentStr))) {
      const extracted = extractTextFromPdfStream(contentStr);
      if (extracted) streamParts.push(extracted);
    }
    cursor = endIdx + 9;
  }

  if (streamParts.length > 0) {
    return streamParts.join('\n').trim();
  }

  const literalMatches = Array.from(latin.matchAll(/\(([^()]{2,200})\)\s*Tj/g))
    .map((m) => unescapePdfLiteral(m[1]).trim())
    .filter((s) => /[a-zA-Z]{2,}/.test(s));
  return literalMatches.join('\n').trim();
}

export async function extractDocumentPlainText(doc: UploadedDocumentInput): Promise<string> {
  if (doc.text?.trim()) {
    return doc.text.trim();
  }

  if (doc.mimeType === 'application/pdf') {
    if (!doc.base64Data) throw new Error('Uploaded PDF file is empty.');
    const buf = validateDocumentUploadBuffer(doc.base64Data, 'application/pdf');
    const text = await extractPdfPlainText(buf);
    if (!text) {
      throw new Error('Could not read text from this PDF. Try a text-based PDF or DOCX.');
    }
    return text;
  }

  if (doc.mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
    if (!doc.base64Data) throw new Error('Uploaded DOCX file is empty.');
    const buf = validateDocumentUploadBuffer(
      doc.base64Data,
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    );
    const extracted = await mammoth.extractRawText({ buffer: buf });
    const text = (extracted.value || '').trim();
    if (!text) {
      throw new Error('No readable text found inside this DOCX document.');
    }
    return text;
  }

  throw new Error('Document text cannot be empty.');
}

const SECTION_REGEX =
  /^(?:(summary|professional summary|profile|about me|about|career summary|objective)|(work experience|professional experience|experience|employment|work history|career history)|(skills|technical skills|core competencies|competencies|tech stack|technologies & tools|tools & technologies)|(projects|key projects|selected projects|personal projects)|(education|academic background|academics|qualifications)|(certifications|certificates|licenses|credentials))[:\s-]*$/i;

const DATE_RANGE_REGEX =
  /((?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{4}|\d{1,2}\/\d{4}|\b(?:19|20)\d{2}\b)\s*(?:[-–—to]+)\s*(present|current|now|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{4}|\d{1,2}\/\d{4}|\b(?:19|20)\d{2}\b)/i;

function normalizeUrl(raw?: string): string {
  if (!raw) return '';
  const cleaned = raw.replace(/[),.;]+$/, '').trim();
  return /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
}

function classifySkillList(rawItems: string[]): ResumeData['skills'] {
  const technical: string[] = [];
  const tools: string[] = [];
  const soft: string[] = [];
  const languages: string[] = [];

  const toolMatcher =
    /^(aws|azure|gcp|google cloud|docker|kubernetes|k8s|git|github|gitlab|jira|figma|tableau|power\s?bi|vercel|supabase|postgres|postgresql|mysql|mongodb|redis|terraform|jenkins|ci\/cd|postman|vs\s?code|excel|linux|notion|slack|confluence)$/i;
  const softMatcher =
    /(leadership|communication|mentoring|agile|scrum|management|collaboration|stakeholder|problem|strategy|teamwork|presentation|negotiation|planning|ownership)/i;
  const languageMatcher =
    /^(english|hindi|telugu|tamil|kannada|malayalam|marathi|bengali|gujarati|spanish|french|german|japanese|mandarin)$/i;

  const seen = new Set<string>();
  for (const item of rawItems) {
    const clean = item
      .replace(/^[•\-*▪→\d.)\s]+/, '')
      .replace(/^(?:languages|frameworks|tools|cloud|databases|skills|soft skills|technical)[:\s-]+/i, '')
      .trim();
    if (!clean || clean.length > 60 || clean.length < 2) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    if (languageMatcher.test(clean)) {
      languages.push(clean);
    } else if (softMatcher.test(clean)) {
      soft.push(clean);
    } else if (toolMatcher.test(clean) || /cloud|docker|aws|azure|git|jira|sql|ci\/cd/i.test(clean)) {
      tools.push(clean);
    } else {
      technical.push(clean);
    }
  }

  return {
    technical: technical.slice(0, 40),
    tools: tools.slice(0, 30),
    soft: soft.slice(0, 20),
    languages: languages.slice(0, 10),
  };
}

function cleanBulletLine(line: string): string {
  const trimmed = line.replace(/^[•\-*▪◦·→\s]+/, '').trim();
  if (!trimmed) return '';
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

export function parseResumeTextDeterministically(
  rawText: string,
  preservePhoto?: {
    showPhoto: boolean;
    photoShape: 'circle' | 'rounded' | 'square';
    photoAssetPath?: string;
    photoUrl?: string;
  }
): ResumeData {
  const lines = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\u00a0/g, ' ')
    .split('\n')
    .map((l) => l.replace(/\s{2,}/g, ' ').trim())
    .filter(Boolean);

  const joined = lines.join('\n');
  const email = joined.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0] || '';
  const linkedinMatch = joined.match(/(?:https?:\/\/)?(?:www\.)?linkedin\.com\/in\/[^\s|,;)]+/i)?.[0];
  const githubMatch = joined.match(/(?:https?:\/\/)?(?:www\.)?github\.com\/[^\s|,;)]+/i)?.[0];
  const websiteMatch = joined
    .match(/https?:\/\/[^\s|,;)]+/gi)
    ?.find((u) => !/linkedin\.com|github\.com/i.test(u));

  const phoneMatch = joined.match(
    /(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{2,5}\)[\s.-]?|\d{3,5}[\s.-])\d{3,5}[\s.-]?\d{3,5}/
  )?.[0]?.trim() || '';

  const buckets: Record<
    'header' | 'summary' | 'experiences' | 'skills' | 'projects' | 'education' | 'certifications',
    string[]
  > = {
    header: [],
    summary: [],
    experiences: [],
    skills: [],
    projects: [],
    education: [],
    certifications: [],
  };

  let activeSection: keyof typeof buckets = 'header';
  for (const line of lines) {
    const cleanHeading = line.replace(/^[•\-*▪\s]+/, '').trim();
    const m = cleanHeading.match(SECTION_REGEX);
    if (m) {
      if (m[1]) activeSection = 'summary';
      else if (m[2]) activeSection = 'experiences';
      else if (m[3]) activeSection = 'skills';
      else if (m[4]) activeSection = 'projects';
      else if (m[5]) activeSection = 'education';
      else if (m[6]) activeSection = 'certifications';
      continue;
    }
    buckets[activeSection].push(line);
  }

  let fullName = '';
  let jobTitle = '';
  let location = '';
  for (const hLine of buckets.header) {
    const hasContact =
      /@|linkedin\.com|github\.com|https?:\/\//i.test(hLine) ||
      (/\d{4,}/.test(hLine) && hLine.length < 45);
    if (hasContact) {
      if (!location) {
        const locPart = hLine
          .split(/[|•·]/)
          .map((p) => p.trim())
          .find(
            (p) =>
              p.length >= 3 &&
              p.length <= 45 &&
              !/[@\d]/.test(p) &&
              !/http|linkedin|github/i.test(p) &&
              /,/.test(p)
          );
        if (locPart) location = locPart;
      }
      continue;
    }
    if (!fullName && hLine.length <= 55 && hLine.split(/\s+/).length <= 5) {
      fullName = hLine;
    } else if (!jobTitle && hLine.length <= 90) {
      jobTitle = hLine;
    }
  }

  // Parse experiences grouped around date ranges
  const experiences: ResumeData['experiences'] = [];
  let currentExp: ResumeData['experiences'][number] | null = null;
  for (let i = 0; i < buckets.experiences.length; i++) {
    const line = buckets.experiences[i];
    const dateMatch = line.match(DATE_RANGE_REGEX);
    const isBullet = /^[•\-*▪◦·→]/.test(line);

    if (dateMatch && !isBullet) {
      if (currentExp) experiences.push(currentExp);
      const startDate = dateMatch[1].trim();
      const rawEnd = dateMatch[2].trim();
      const current = /present|current|now/i.test(rawEnd);
      const remainder = line
        .replace(dateMatch[0], '')
        .replace(/[()[\]|·•—–-]+$/g, '')
        .replace(/^[()[\]|·•—–-]+/g, '')
        .trim();

      let role = '';
      let company = '';
      if (remainder.includes(' at ')) {
        const [r, c] = remainder.split(/\s+at\s+/i);
        role = r?.trim() || '';
        company = c?.trim() || '';
      } else if (/[|·—–-]/.test(remainder)) {
        const parts = remainder.split(/[|·—–]/).map((p) => p.trim()).filter(Boolean);
        role = parts[0] || '';
        company = parts[1] || '';
      } else {
        role = remainder;
      }

      if (!role && i > 0 && !/^[•\-*▪]/.test(buckets.experiences[i - 1])) {
        const prev = buckets.experiences[i - 1];
        if (!DATE_RANGE_REGEX.test(prev) && prev.length < 90) {
          role = prev;
        }
      }

      currentExp = {
        id: `exp-${experiences.length + 1}`,
        company: company || 'Organization',
        role: role || 'Role',
        location: '',
        startDate,
        endDate: current ? 'Present' : rawEnd,
        current,
        bullets: [],
      };
      continue;
    }

    if (currentExp) {
      if (isBullet || line.length > 28) {
        const cleaned = cleanBulletLine(line);
        if (cleaned) currentExp.bullets.push(cleaned);
      } else if (currentExp.company === 'Organization' && line.length <= 70) {
        currentExp.company = line;
      }
    } else if (line.length > 20 && experiences.length === 0 && buckets.experiences.length > 0) {
      currentExp = {
        id: 'exp-1',
        company: 'Previous Experience',
        role: jobTitle || 'Role',
        location: '',
        startDate: '',
        endDate: '',
        current: false,
        bullets: [cleanBulletLine(line)],
      };
    }
  }
  if (currentExp) experiences.push(currentExp);

  // Deduplicate accidental header lookbacks inside previous experience bullets
  for (const exp of experiences) {
    exp.bullets = exp.bullets.slice(0, 12);
  }

  // Parse skills cleanly
  const rawSkillTokens = buckets.skills
    .flatMap((line) => line.split(/[,|•·/]+/))
    .map((s) => s.trim())
    .filter(Boolean);
  const skills = classifySkillList(rawSkillTokens);

  // Parse projects
  const projects: ResumeData['projects'] = [];
  if (buckets.projects.length > 0) {
    let currProj: ResumeData['projects'][number] | null = null;
    for (const pLine of buckets.projects) {
      const isBullet = /^[•\-*▪◦·→]/.test(pLine);
      if (!isBullet && pLine.length < 85) {
        if (currProj) projects.push(currProj);
        currProj = {
          id: `proj-${projects.length + 1}`,
          name: pLine.replace(/[|:-]+$/, '').trim(),
          description: '',
          techStack: [],
          link: '',
          bullets: [],
        };
      } else if (currProj) {
        const cleaned = cleanBulletLine(pLine);
        if (!currProj.description && !isBullet) {
          currProj.description = cleaned;
        } else if (cleaned) {
          currProj.bullets.push(cleaned);
        }
      }
    }
    if (currProj) projects.push(currProj);
  }

  // Parse education
  const education: ResumeData['education'] = [];
  if (buckets.education.length > 0) {
    for (let i = 0; i < buckets.education.length; i += 2) {
      const first = buckets.education[i] || '';
      const second = buckets.education[i + 1] || '';
      const gradYear =
        `${first} ${second}`.match(/\b(?:19|20)\d{2}\b/)?.[0] || '';
      education.push({
        id: `edu-${education.length + 1}`,
        institution: first.replace(gradYear, '').replace(/[|,]+$/, '').trim(),
        degree: second.replace(gradYear, '').replace(/[|,]+$/, '').trim(),
        field: '',
        gradYear,
        gpa: '',
      });
    }
  }

  // Parse certifications
  const certifications: ResumeData['certifications'] = buckets.certifications
    .slice(0, 10)
    .map((line, idx) => ({
      id: `cert-${idx + 1}`,
      name: cleanBulletLine(line),
      issuer: '',
      year: line.match(/\b(?:19|20)\d{2}\b/)?.[0] || '',
    }));

  const summary = buckets.summary.join(' ').trim();

  return ResumeDataSchema.parse({
    personal: {
      fullName: fullName.slice(0, 120),
      jobTitle: jobTitle.slice(0, 150),
      email,
      phone: phoneMatch,
      location,
      website: normalizeUrl(websiteMatch),
      linkedin: normalizeUrl(linkedinMatch),
      github: normalizeUrl(githubMatch),
      showPhoto: preservePhoto?.showPhoto ?? false,
      photoShape: preservePhoto?.photoShape ?? 'circle',
      photoAssetPath: preservePhoto?.photoAssetPath ?? '',
      photoUrl: preservePhoto?.photoUrl ?? '',
    },
    summary: summary.slice(0, 2400),
    skills,
    experiences,
    projects,
    education,
    certifications,
  });
}

export function synthesizeCapabilitiesLocally(
  input: CapabilitiesSynthesisInput
): ResumeData {
  const base = input.baseResume;
  const cleanedRoles = input.casualRoles
    .filter((r) => r.company.trim() || r.role.trim() || r.casualDescription.trim())
    .map((r, idx) => ({
      id: `exp-${idx + 1}`,
      company: r.company.trim() || 'Organization',
      role: r.role.trim() || 'Contributor',
      location: r.location.trim(),
      startDate: r.startDate.trim(),
      endDate: r.current ? 'Present' : r.endDate.trim(),
      current: r.current,
      bullets: r.casualDescription
        .split(/\n+|[.;!?]+(?=\s|$)/)
        .map((s) => cleanBulletLine(s))
        .filter((s) => s.length >= 3)
        .slice(0, 10),
    }));

  const mergedSkillsRaw = Array.from(
    new Set([
      ...input.rawSkills,
      ...(base?.skills.technical || []),
      ...(base?.skills.tools || []),
      ...(base?.skills.soft || []),
    ])
  ).filter(Boolean);

  const classifiedSkills = classifySkillList(mergedSkillsRaw);
  const effectiveExperiences =
    cleanedRoles.length > 0 ? cleanedRoles : base?.experiences || [];

  const focusRole = input.jobTitle.trim() || base?.personal.jobTitle || 'versatile practitioner';
  const topSkills = [
    ...classifiedSkills.technical,
    ...classifiedSkills.tools,
  ].slice(0, 5);
  const recentOrgs = effectiveExperiences
    .map((e) => e.company)
    .filter((c) => c && c !== 'Previous Experience' && c !== 'Organization')
    .slice(0, 2);

  const craftedSentences = [
    `${focusRole} focused on delivering dependable, outcome-driven work.`,
    topSkills.length > 0
      ? `Core capabilities span ${topSkills.join(', ')}.`
      : '',
    recentOrgs.length > 0
      ? `Brings hands-on delivery experience from ${recentOrgs.join(' and ')}.`
      : effectiveExperiences[0]?.bullets?.[0]
        ? `Key highlight: ${effectiveExperiences[0].bullets[0]}`
        : '',
  ].filter(Boolean);

  const summary =
    craftedSentences.join(' ').trim() ||
    base?.summary?.trim() ||
    '';

  const projects = [...(base?.projects || [])];
  if (input.projectsNote?.trim()) {
    projects.unshift({
      id: `proj-${Date.now()}`,
      name: 'Key Deliverable',
      description: input.projectsNote.trim(),
      techStack: topSkills.slice(0, 4),
      link: '',
      bullets: [],
    });
  }

  const education = [...(base?.education || [])];
  if (input.educationNote?.trim() && education.length === 0) {
    education.push({
      id: `edu-${Date.now()}`,
      institution: input.educationNote.trim(),
      degree: '',
      field: '',
      gradYear: input.educationNote.match(/\b(?:19|20)\d{2}\b/)?.[0] || '',
      gpa: '',
    });
  }

  return ResumeDataSchema.parse({
    personal: {
      fullName: input.fullName.trim() || base?.personal.fullName || '',
      jobTitle: input.jobTitle.trim() || base?.personal.jobTitle || '',
      email: input.email.trim() || base?.personal.email || '',
      phone: input.phone.trim() || base?.personal.phone || '',
      location: input.location.trim() || base?.personal.location || '',
      linkedin: input.linkedin?.trim() || base?.personal.linkedin || '',
      github: input.github?.trim() || base?.personal.github || '',
      website: input.website?.trim() || base?.personal.website || '',
      showPhoto: base?.personal.showPhoto ?? false,
      photoShape: base?.personal.photoShape ?? 'circle',
      photoAssetPath: base?.personal.photoAssetPath ?? '',
      photoUrl: base?.personal.photoUrl ?? '',
    },
    summary,
    skills: {
      technical: classifiedSkills.technical,
      tools: classifiedSkills.tools,
      soft: classifiedSkills.soft,
      languages:
        classifiedSkills.languages.length > 0
          ? classifiedSkills.languages
          : base?.skills.languages || [],
    },
    experiences: effectiveExperiences,
    projects: projects.slice(0, 20),
    education: education.slice(0, 12),
    certifications: base?.certifications || [],
  });
}

export function extractJdDeterministically(
  rawText: string,
  overrides?: { title?: string; company?: string }
): { structured: StructuredJobDescription; rawSummaryText: string } {
  const lines = rawText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const tokens = Array.from(
    new Set(
      (
        rawText.match(
          /\b(?:TypeScript|JavaScript|Python|React|Next\.js|Node\.js|Java|Go|SQL|PostgreSQL|AWS|Azure|GCP|Docker|Kubernetes|Terraform|Figma|Product|Design|Leadership|Agile|Communication|REST|GraphQL)\b/gi
        ) || []
      ).map((t) => t.trim())
    )
  ).slice(0, 16);

  const responsibilities = lines
    .filter((l) => /^[•\-*]/.test(l))
    .map((l) => cleanBulletLine(l))
    .slice(0, 12);

  const structured = StructuredJobDescriptionSchema.parse({
    title: overrides?.title?.trim() || lines[0]?.slice(0, 120) || 'Target Role',
    company: overrides?.company?.trim() || 'Target Organization',
    location: 'Specified in description',
    experienceRequired:
      rawText.match(/\b\d+\+?\s*(?:years?|yrs?)\b/i)?.[0] || 'Not specified',
    summary: lines.slice(0, 4).join(' ').slice(0, 800),
    mustHaveSkills: tokens.slice(0, 8),
    niceToHaveSkills: tokens.slice(8, 14),
    responsibilities,
    qualifications: [],
    domainKeywords: tokens,
  });

  return { structured, rawSummaryText: rawText.slice(0, 60_000) };
}

export function evaluateJdDeterministically(
  resume: ResumeData,
  jd: JobDescription
): AnalysisResult {
  const resumeBlob = JSON.stringify(resume).toLowerCase();
  const jdTokens = Array.from(
    new Set(
      (jd.structured?.mustHaveSkills || [])
        .concat(jd.structured?.domainKeywords || [])
        .concat(
          jd.rawText.match(/\b[A-Za-z][A-Za-z0-9.+#/-]{2,24}\b/g)?.slice(0, 80) || []
        )
    )
  )
    .filter((w) => w.length >= 3 && !/^(the|and|with|for|you|our|that|this|are|from|will|have)$/i.test(w))
    .slice(0, 20);

  const matched = jdTokens.filter((t) => resumeBlob.includes(t.toLowerCase()));
  const missing = jdTokens.filter((t) => !resumeBlob.includes(t.toLowerCase()));
  const ratio = jdTokens.length > 0 ? Math.round((matched.length / jdTokens.length) * 100) : 50;
  const clamped = Math.max(15, Math.min(95, ratio));

  return {
    matchScores: {
      overallMatch: clamped,
      keywordCoverage: clamped,
      skillsAlignment: clamped,
      experienceRelevance: Math.max(20, clamped - 5),
    },
    roleFitVerdict:
      clamped >= 70
        ? 'Strong Alignment'
        : clamped >= 45
          ? 'Moderate Alignment'
          : 'Cross-Domain Gap',
    summaryFeedback:
      'Local keyword comparison completed. Add or expand missing role terms in Capabilities or Sharpen to strengthen alignment.',
    evidenceItems: matched.slice(0, 6).map((kw) => ({
      criterion: kw,
      status: 'matched',
      importance: 'required',
      evidenceFromResume: `Present in your recorded capabilities (${kw}).`,
      confidence: 'medium',
    })),
    skillBreakdown: {
      technical: {
        matched: matched.slice(0, 8),
        missingRequired: missing.slice(0, 6),
        missingPreferred: missing.slice(6, 10),
      },
      functional: { matched: [], missingRequired: [], missingPreferred: [] },
      interpersonal: { matched: [], missingRequired: [], missingPreferred: [] },
    },
    matchedKeywords: matched.slice(0, 12),
    missingRequiredKeywords: missing.slice(0, 8),
    missingPreferredKeywords: missing.slice(8, 12),
    missingQualifications: [],
    duplicateKeywordsDetected: [],
    bulletImprovements: [],
    keyStrengths: matched.slice(0, 5),
    gapFlags: missing.slice(0, 4).map((m) => `Role lists "${m}" which is not yet highlighted.`),
    actionPlan: [
      'Highlight concrete metrics matching the role priorities in Sharpen.',
      'Incorporate verified terms from Missing Requirements if you hold that experience.',
    ],
    careerGapRecommendations: missing.slice(0, 3).map((m) => ({
      skill: m,
      priority: 'medium',
      reason: 'Listed in the target role description.',
      learningAction: `Review your background or build a focused example showcasing ${m}.`,
    })),
  };
}
