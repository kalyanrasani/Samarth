import { ResumeData, UploadedDocumentInput } from '@/types';

export const emptyResume: ResumeData = {
  personal: {
    fullName: '',
    jobTitle: '',
    email: '',
    phone: '',
    location: '',
    website: '',
    linkedin: '',
    github: '',
    photoUrl: '',
    showPhoto: false,
    photoShape: 'circle',
  },
  summary: '',
  skills: {
    technical: [],
    tools: [],
    soft: [],
    languages: [],
  },
  experiences: [],
  projects: [],
  education: [],
  certifications: [],
};

const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    parts.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)));
  }
  return btoa(parts.join(''));
}

/**
 * Reads an uploaded Resume or Job Description file into an UploadedDocumentInput
 * ready for Stage-1 AI conversion into clean structured JSON.
 * Supports .pdf, .docx, and plain text (.txt, .md, .json).
 */
export async function readUploadedDocument(file: File): Promise<UploadedDocumentInput> {
  if (file.size > MAX_FILE_BYTES) {
    throw new Error('File exceeds 10 MB limit. Please upload a smaller PDF, DOCX, or text file.');
  }

  const lowerName = file.name.toLowerCase();

  if (file.type === 'application/pdf' || lowerName.endsWith('.pdf')) {
    const buffer = await file.arrayBuffer();
    return {
      fileName: file.name,
      mimeType: 'application/pdf',
      base64Data: arrayBufferToBase64(buffer),
    };
  }

  if (
    file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    lowerName.endsWith('.docx')
  ) {
    const buffer = await file.arrayBuffer();
    return {
      fileName: file.name,
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      base64Data: arrayBufferToBase64(buffer),
    };
  }

  if (lowerName.endsWith('.doc')) {
    throw new Error(
      'Legacy binary .doc files are not directly readable. Please save/export as .pdf or .docx, or paste the text below.'
    );
  }

  const text = await file.text();
  if (!text.trim()) {
    throw new Error('The uploaded file appears empty.');
  }

  return {
    fileName: file.name,
    mimeType: 'text/plain',
    text,
  };
}
