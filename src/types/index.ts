export type ThemeMode = 'dark' | 'light';
export type PrivacyMode = 'standard_encrypted' | 'private_client_locked';

export interface PersonalInfo {
  fullName: string;
  jobTitle: string;
  email: string;
  phone: string;
  location: string;
  website?: string;
  linkedin?: string;
  github?: string;
  photoAssetPath?: string;
  photoUrl?: string;
  showPhoto: boolean;
  photoShape: 'circle' | 'rounded' | 'square';
}

export interface ExperienceItem {
  id: string;
  company: string;
  role: string;
  location: string;
  startDate: string;
  endDate: string;
  current: boolean;
  bullets: string[];
}

export interface ProjectItem {
  id: string;
  name: string;
  description: string;
  techStack: string[];
  link?: string;
  bullets: string[];
}

export interface EducationItem {
  id: string;
  institution: string;
  degree: string;
  field: string;
  gradYear: string;
  gpa?: string;
}

export interface CertificationItem {
  id: string;
  name: string;
  issuer: string;
  year: string;
}

export interface SkillsCategory {
  technical: string[];
  tools: string[];
  soft: string[];
  languages: string[];
}

export interface ResumeData {
  personal: PersonalInfo;
  summary: string;
  skills: SkillsCategory;
  experiences: ExperienceItem[];
  projects: ProjectItem[];
  education: EducationItem[];
  certifications: CertificationItem[];
}

export type ResumeTemplateId =
  | 'modern-crisp'
  | 'nordic-sidebar'
  | 'minimalist-swiss'
  | 'executive-classic'
  | 'compact-single'
  | 'two-column-slate'
  | 'header-banner'
  | 'specialist-cv';

export type ResumeAccentId =
  | 'indigo'
  | 'slate'
  | 'emerald'
  | 'navy'
  | 'plum'
  | 'crimson'
  | 'teal'
  | 'amber';

export type ResumeDensity = 'compact' | 'balanced' | 'spacious';

export type ResumeSectionKey =
  | 'summary'
  | 'skills'
  | 'experiences'
  | 'projects'
  | 'education'
  | 'certifications';

export interface ResumeLayoutConfig {
  template: ResumeTemplateId;
  accent: ResumeAccentId;
  density: ResumeDensity;
  fontScale: number; // 0.9 to 1.1
  showPhoto: boolean;
  photoShape: 'circle' | 'rounded' | 'square';
  sectionOrder: ResumeSectionKey[];
  hiddenSections: ResumeSectionKey[];
}

export interface StructuredJobDescription {
  title: string;
  company: string;
  location: string;
  experienceRequired: string;
  summary: string;
  mustHaveSkills: string[];
  niceToHaveSkills: string[];
  responsibilities: string[];
  qualifications: string[];
  domainKeywords: string[];
}

export interface JobDescription {
  title: string;
  company: string;
  location: string;
  rawText: string;
  jobUrl?: string;
  structured?: StructuredJobDescription;
}

export interface UploadedDocumentInput {
  fileName?: string;
  mimeType:
    | 'application/pdf'
    | 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    | 'text/plain';
  base64Data?: string;
  text?: string;
}

/** Strictly JD vs. Resume alignment scoring — zero acceptance % or ATS labels */
export interface JdMatchScores {
  overallMatch: number;
  keywordCoverage: number;
  skillsAlignment: number;
  experienceRelevance: number;
}

export interface MatchEvidenceItem {
  criterion: string;
  status: 'matched' | 'partial' | 'missing';
  importance: 'required' | 'preferred';
  evidenceFromResume: string;
  confidence: 'high' | 'medium' | 'low';
}

export interface SkillDomainGroup {
  matched: string[];
  missingRequired: string[];
  missingPreferred: string[];
}

export interface SkillBreakdown {
  technical: SkillDomainGroup;
  functional: SkillDomainGroup;
  interpersonal: SkillDomainGroup;
}

export interface BulletImprovement {
  id: string;
  section: 'experience' | 'project';
  parentId?: string;
  original: string;
  improved: string;
  reason: string;
  matchedJdKeywords: string[];
}

export interface CareerGapRecommendation {
  skill: string;
  priority: 'high' | 'medium';
  reason: string;
  learningAction: string;
}

export interface AnalysisResult {
  matchScores: JdMatchScores;
  roleFitVerdict: string;
  summaryFeedback: string;
  evidenceItems: MatchEvidenceItem[];
  skillBreakdown: SkillBreakdown;
  matchedKeywords: string[];
  missingRequiredKeywords: string[];
  missingPreferredKeywords: string[];
  missingQualifications: string[];
  duplicateKeywordsDetected: string[];
  bulletImprovements: BulletImprovement[];
  keyStrengths: string[];
  gapFlags: string[];
  actionPlan: string[];
  careerGapRecommendations: CareerGapRecommendation[];
}

export interface SurveyQuestion {
  id: string;
  topic: string;
  question: string;
  context: string;
  userAnswer: string;
  appliedToResume?: boolean;
}

export interface CoverLetterData {
  recipientName: string;
  recipientTitle: string;
  companyName: string;
  jobTitle: string;
  tone: 'professional' | 'passionate' | 'concise' | 'executive';
  content: string;
}

export type ApplicationStatus =
  | 'saved'
  | 'applied'
  | 'interviewing'
  | 'offer'
  | 'rejected'
  | 'withdrawn';

export type RoundStatus = 'upcoming' | 'completed' | 'cleared' | 'not_cleared';

export interface ApplicationRound {
  id: string;
  applicationId: string;
  roundNumber: number;
  roundName: string;
  status: RoundStatus;
  completedAt?: string | null;
  notes: string;
}

export interface JobApplicationRecord {
  id: string;
  userId: string;
  company: string;
  jobTitle: string;
  location: string;
  jobUrl?: string;
  jdRawText: string;
  jdStructured: StructuredJobDescription;
  tailoredResume: ResumeData;
  templateConfig: ResumeLayoutConfig;
  matchAnalysis: AnalysisResult;
  overallMatchScore: number;
  coverLetter: CoverLetterData;
  surveyQuestions: SurveyQuestion[];
  status: ApplicationStatus;
  appliedAt?: string | null;
  notes: string;
  rounds: ApplicationRound[];
  createdAt: string;
  updatedAt: string;
}

export interface MasterResumeRecord {
  id: string;
  userId: string;
  title: string;
  resume: ResumeData;
  layoutConfig: ResumeLayoutConfig;
  updatedAt: string;
}

export interface ResumeVersionRecord {
  id: string;
  masterResumeId: string;
  versionNumber: number;
  source: 'manual_edit' | 'upload_import' | 'promoted_from_jd' | 'restore';
  summaryNote: string;
  resume: ResumeData;
  createdAt: string;
}

export interface UserProfileRecord {
  id: string;
  fullName: string;
  headline: string;
  email: string;
  phone: string;
  location: string;
  avatarAssetPath?: string;
  avatarSignedUrl?: string;
  updatedAt: string;
}

export interface UserPrivacySettings {
  theme: ThemeMode;
  privacyMode: PrivacyMode;
  allowAiProcessing: boolean;
  allowTemporaryDocProcessing: boolean;
  deleteUploadsAfterParse: boolean;
  consentVersion: string;
  consentedAt?: string | null;
}

export interface AuditLogRecord {
  id: string;
  action: string;
  resourceType: string;
  resourceId?: string;
  metadata: Record<string, string | number | boolean>;
  createdAt: string;
}

export interface UploadedResumeCopy {
  id: string;
  fileName: string;
  mimeType: string;
  byteSize: number;
  storagePath: string;
  viewUrl: string;
  createdAt: string;
}

export interface AdminUserDirectoryEntry {
  id: string;
  email: string;
  createdAt: string;
  lastSignInAt: string | null;
  emailConfirmedAt: string | null;
  isSuperAdmin: boolean;
  encryptionActive: boolean;
  activeKeyVersion: number | null;
  masterResumeCount: number;
  applicationCount: number;
  uploadedDocumentCount: number;
  privacyMode: string;
  allowAiProcessing: boolean;
  ciphertextStatus: 'aes-256-gcm' | 'none';
}

export interface AdminInspectedUserPayload {
  user: {
    id: string;
    email: string;
    createdAt: string;
    lastSignInAt: string | null;
  };
  profile: UserProfileRecord | null;
  settings: UserPrivacySettings | null;
  masterResume: MasterResumeRecord | null;
  applications: Array<{
    id: string;
    company: string;
    jobTitle: string;
    status: ApplicationStatus;
    overallMatchScore: number;
    updatedAt: string;
  }>;
  documents: UploadedResumeCopy[];
  inspectedAt: string;
  reason: string;
  warnings: string[];
}
