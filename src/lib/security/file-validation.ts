import 'server-only';
import crypto from 'crypto';

export const MAX_DOCUMENT_BYTES = 8 * 1024 * 1024; // 8 MB
export const MAX_AVATAR_BYTES = 2 * 1024 * 1024;   // 2 MB
export const MAX_EXTRACTED_TEXT_CHARS = 180_000;

export function computeSha256(buf: Buffer): string {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

/** Verify PDF magic signature `%PDF-` instead of trusting file extensions */
export function isPdfBuffer(buf: Buffer): boolean {
  if (buf.length < 5) return false;
  return buf.subarray(0, 5).toString('ascii') === '%PDF-';
}

/** Verify DOCX ZIP container magic bytes `PK\x03\x04` */
export function isZipDocxBuffer(buf: Buffer): boolean {
  if (buf.length < 4) return false;
  return buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04;
}

/** Verify raster avatar magic bytes (PNG / JPEG / WebP). Rejects SVG/HTML XSS payloads. */
export function detectSafeImageMime(buf: Buffer): 'image/png' | 'image/jpeg' | 'image/webp' | null {
  if (buf.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    return 'image/png';
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  // WebP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

export function validateDocumentUploadBuffer(
  base64Data: string,
  declaredMime: 'application/pdf' | 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
): Buffer {
  const buf = Buffer.from(base64Data, 'base64');
  if (buf.length === 0) {
    throw new Error('Uploaded file is empty.');
  }
  if (buf.length > MAX_DOCUMENT_BYTES) {
    throw new Error('Uploaded document exceeds 8 MB maximum size.');
  }

  if (declaredMime === 'application/pdf' && !isPdfBuffer(buf)) {
    throw new Error('File signature validation failed: invalid PDF header.');
  }
  if (
    declaredMime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' &&
    !isZipDocxBuffer(buf)
  ) {
    throw new Error('File signature validation failed: invalid DOCX archive header.');
  }

  return buf;
}

/**
 * Wraps untrusted resume / JD text cleanly in explicit non-instruction delimiters
 * and neutralizes attempts to break delimiter boundaries before passing to AI.
 */
export function wrapUntrustedDocumentText(text: string, tag: 'UNTRUSTED_RESUME' | 'UNTRUSTED_JD'): string {
  const trimmed = text.slice(0, MAX_EXTRACTED_TEXT_CHARS).replace(/<\/?UNTRUSTED_[A-Z_]+>/gi, '');
  return `<${tag}>\n${trimmed}\n</${tag}>`;
}
