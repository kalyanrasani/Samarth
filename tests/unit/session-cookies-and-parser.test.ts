import zlib from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { handleApiError } from '@/server/services/api-error';
import {
  buildBrowserSessionCookieString,
  toSessionOnlyCookieOptions,
} from '@/lib/supabase/cookie-options';
import {
  extractDocumentPlainText,
  parseResumeTextDeterministically,
  synthesizeCapabilitiesLocally,
} from '@/server/parsers/deterministic-resume';

describe('Session-only auth cookies & deterministic resume fallback parser', () => {
  it('strips persistent maxAge/expires on auth session cookies so browser close logs out', () => {
    const activeOpts = toSessionOnlyCookieOptions(
      { maxAge: 34_560_000, expires: new Date(Date.now() + 86_400_000), httpOnly: true },
      'jwt-token-value',
    );
    expect(activeOpts.maxAge).toBeUndefined();
    expect(activeOpts.expires).toBeUndefined();
    expect(activeOpts.path).toBe('/');

    const clearOpts = toSessionOnlyCookieOptions({ maxAge: 34_560_000 }, '');
    expect(clearOpts.maxAge).toBe(0);

    const cookieStr = buildBrowserSessionCookieString('sb-test-auth-token', 'abc', {
      maxAge: 34_560_000,
    });
    expect(cookieStr).not.toContain('Max-Age');
    expect(cookieStr).not.toContain('Expires');
    expect(cookieStr).toContain('SameSite=Lax');
  });

  it('extracts structured resume fields deterministically without external AI', async () => {
    const sample = `
Riya Sharma
Senior Platform Engineer
riya.sharma@example.com | +91 98765 43210 | Bengaluru, India | linkedin.com/in/riyasharma | github.com/riyasharma

Summary
Platform engineer building distributed web APIs and observability tooling.

Skills
TypeScript, React, Next.js, Node.js, PostgreSQL, Docker, AWS, Leadership

Work Experience
Senior Engineer | Acme Cloud | Jan 2022 - Present
- Built zero-downtime deployment pipelines cutting release rollback time by 45%.
- Designed multi-tenant row-level security schemas across analytics services.

Projects
Samarth Ledger
Built encrypted document synchronization workflows.

Education
IIT Madras · B.Tech Computer Science 2019
`;

    const extracted = parseResumeTextDeterministically(sample);
    expect(extracted.personal.fullName).toBe('Riya Sharma');
    expect(extracted.personal.jobTitle).toBe('Senior Platform Engineer');
    expect(extracted.personal.email).toBe('riya.sharma@example.com');
    expect(extracted.personal.linkedin).toContain('linkedin.com/in/riyasharma');
    expect(extracted.skills.technical).toEqual(expect.arrayContaining(['TypeScript', 'React', 'Next.js']));
    expect(extracted.skills.tools).toEqual(expect.arrayContaining(['Docker', 'AWS']));
    expect(extracted.experiences.length).toBe(1);
    expect(extracted.experiences[0].company).toBe('Acme Cloud');
    expect(extracted.experiences[0].current).toBe(true);
    expect(extracted.experiences[0].bullets.length).toBe(2);

    const crafted = synthesizeCapabilitiesLocally({
      fullName: extracted.personal.fullName,
      jobTitle: extracted.personal.jobTitle,
      email: extracted.personal.email,
      phone: extracted.personal.phone,
      location: extracted.personal.location,
      casualRoles: [],
      rawSkills: ['Kubernetes'],
      baseResume: extracted,
    });
    expect(crafted.summary).toContain('Senior Platform Engineer');
    expect(crafted.skills.tools).toContain('Kubernetes');
  });

  it('reads minimal PDF streams locally cleanly', async () => {
    const minimalPdf = Buffer.from(
      '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Count 1/Kids[3 0 R]>>endobj 3 0 obj<</Type/Page/MediaBox[0 0 612 792]/Parent 2 0 R/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj 4 0 obj<</Length 44>>stream\nBT /F1 12 Tf 72 720 Td (Hello Samarth) Tj ET\nendstream endobj 5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000229 00000 n \n0000000323 00000 n \ntrailer<</Size 6/Root 1 0 R>>\nstartxref\n391\n%%EOF',
      'ascii',
    );
    const extracted = await extractDocumentPlainText({
      fileName: 'resume.pdf',
      mimeType: 'application/pdf',
      base64Data: minimalPdf.toString('base64'),
    });
    expect(extracted).toContain('Hello Samarth');
  });

  it('extracts FlateDecode compressed PDF streams and maps KEK/PDF errors without 500 leaks', async () => {
    const compressed = zlib.deflateSync(Buffer.from('BT /F1 12 Tf 72 720 Td [(Compressed ) 10 (Resume)] TJ ET', 'ascii'));
    const flatePdf = Buffer.concat([
      Buffer.from('%PDF-1.4\n1 0 obj<</Length ' + compressed.length + '/Filter/FlateDecode>>stream\n', 'ascii'),
      compressed,
      Buffer.from('\nendstream endobj\n%%EOF', 'ascii'),
    ]);

    const extracted = await extractDocumentPlainText({
      fileName: 'compressed.pdf',
      mimeType: 'application/pdf',
      base64Data: flatePdf.toString('base64'),
    });
    expect(extracted).toContain('Compressed Resume');

    const kekRes = handleApiError('test', new Error('Missing application encryption KEK (SAMARTH_MASTER_KEK_V1).'));
    expect(kekRes.status).toBe(503);

    const pdfErrRes = handleApiError('test', new Error('Could not read text from this PDF. Try a text-based PDF or DOCX.'));
    expect(pdfErrRes.status).toBe(400);
  });
});
