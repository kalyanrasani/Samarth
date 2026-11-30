import { z } from 'zod';

export const PersonalInfoSchema = z.object({
  fullName: z.string().trim().max(120).default(''),
  jobTitle: z.string().trim().max(150).default(''),
  email: z.string().trim().max(160).default(''),
  phone: z.string().trim().max(60).default(''),
  location: z.string().trim().max(160).default(''),
  website: z.string().trim().max(240).optional().default(''),
  linkedin: z.string().trim().max(240).optional().default(''),
  github: z.string().trim().max(240).optional().default(''),
  photoAssetPath: z.string().trim().max(300).optional().default(''),
  photoUrl: z.string().max(3_000_000).optional().default(''),
  showPhoto: z.boolean().default(false),
  photoShape: z.enum(['circle', 'rounded', 'square']).default('circle'),
});

export const ExperienceItemSchema = z.object({
  id: z.string().trim().min(1).max(80),
  company: z.string().trim().max(160).default(''),
  role: z.string().trim().max(160).default(''),
  location: z.string().trim().max(120).default(''),
  startDate: z.string().trim().max(40).default(''),
  endDate: z.string().trim().max(40).default(''),
  current: z.boolean().default(false),
  bullets: z.array(z.string().trim().max(600)).max(20).default([]),
});

export const ProjectItemSchema = z.object({
  id: z.string().trim().min(1).max(80),
  name: z.string().trim().max(160).default(''),
  description: z.string().trim().max(600).default(''),
  techStack: z.array(z.string().trim().max(80)).max(30).default([]),
  link: z.string().trim().max(240).optional().default(''),
  bullets: z.array(z.string().trim().max(600)).max(15).default([]),
});

export const EducationItemSchema = z.object({
  id: z.string().trim().min(1).max(80),
  institution: z.string().trim().max(180).default(''),
  degree: z.string().trim().max(160).default(''),
  field: z.string().trim().max(160).default(''),
  gradYear: z.string().trim().max(40).default(''),
  gpa: z.string().trim().max(40).optional().default(''),
});

export const CertificationItemSchema = z.object({
  id: z.string().trim().min(1).max(80),
  name: z.string().trim().max(180).default(''),
  issuer: z.string().trim().max(160).default(''),
  year: z.string().trim().max(40).default(''),
});

export const SkillsCategorySchema = z.object({
  technical: z.array(z.string().trim().max(80)).max(60).default([]),
  tools: z.array(z.string().trim().max(80)).max(60).default([]),
  soft: z.array(z.string().trim().max(80)).max(40).default([]),
  languages: z.array(z.string().trim().max(80)).max(20).default([]),
});

export const ResumeDataSchema = z.object({
  personal: PersonalInfoSchema,
  summary: z.string().trim().max(2500).default(''),
  skills: SkillsCategorySchema,
  experiences: z.array(ExperienceItemSchema).max(30).default([]),
  projects: z.array(ProjectItemSchema).max(25).default([]),
  education: z.array(EducationItemSchema).max(15).default([]),
  certifications: z.array(CertificationItemSchema).max(30).default([]),
});

export const ResumeSectionKeySchema = z.enum([
  'summary',
  'skills',
  'experiences',
  'projects',
  'education',
  'certifications',
]);

export const ResumeLayoutConfigSchema = z.object({
  template: z
    .enum([
      'modern-crisp',
      'nordic-sidebar',
      'minimalist-swiss',
      'executive-classic',
      'compact-single',
      'two-column-slate',
      'header-banner',
      'specialist-cv',
    ])
    .default('modern-crisp'),
  accent: z
    .enum(['indigo', 'slate', 'emerald', 'navy', 'plum', 'crimson', 'teal', 'amber'])
    .default('indigo'),
  density: z.enum(['compact', 'balanced', 'spacious']).default('balanced'),
  fontScale: z.number().min(0.85).max(1.15).default(1),
  showPhoto: z.boolean().default(false),
  photoShape: z.enum(['circle', 'rounded', 'square']).default('circle'),
  sectionOrder: z
    .array(ResumeSectionKeySchema)
    .default(['summary', 'experiences', 'skills', 'projects', 'education', 'certifications']),
  hiddenSections: z.array(ResumeSectionKeySchema).default([]),
});

export const StructuredJobDescriptionSchema = z.object({
  title: z.string().trim().max(180).default('Target Role'),
  company: z.string().trim().max(180).default('Hiring Organization'),
  location: z.string().trim().max(160).default('Not specified'),
  experienceRequired: z.string().trim().max(120).default('Not specified'),
  summary: z.string().trim().max(1500).default(''),
  mustHaveSkills: z.array(z.string().trim().max(100)).max(50).default([]),
  niceToHaveSkills: z.array(z.string().trim().max(100)).max(50).default([]),
  responsibilities: z.array(z.string().trim().max(500)).max(35).default([]),
  qualifications: z.array(z.string().trim().max(500)).max(35).default([]),
  domainKeywords: z.array(z.string().trim().max(100)).max(60).default([]),
});

export const SkillDomainGroupSchema = z.object({
  matched: z.array(z.string().trim().max(100)).default([]),
  missingRequired: z.array(z.string().trim().max(100)).default([]),
  missingPreferred: z.array(z.string().trim().max(100)).default([]),
});

export const AnalysisResultSchema = z.object({
  matchScores: z.object({
    overallMatch: z.number().min(0).max(100),
    keywordCoverage: z.number().min(0).max(100),
    skillsAlignment: z.number().min(0).max(100),
    experienceRelevance: z.number().min(0).max(100),
  }),
  roleFitVerdict: z.string().trim().max(200).default('Moderate Alignment'),
  summaryFeedback: z.string().trim().max(1500).default(''),
  evidenceItems: z
    .array(
      z.object({
        criterion: z.string().trim().max(240),
        status: z.enum(['matched', 'partial', 'missing']),
        importance: z.enum(['required', 'preferred']),
        evidenceFromResume: z.string().trim().max(500),
        confidence: z.enum(['high', 'medium', 'low']),
      })
    )
    .max(30)
    .default([]),
  skillBreakdown: z.object({
    technical: SkillDomainGroupSchema,
    functional: SkillDomainGroupSchema,
    interpersonal: SkillDomainGroupSchema,
  }),
  matchedKeywords: z.array(z.string().trim().max(100)).default([]),
  missingRequiredKeywords: z.array(z.string().trim().max(100)).default([]),
  missingPreferredKeywords: z.array(z.string().trim().max(100)).default([]),
  missingQualifications: z.array(z.string().trim().max(300)).default([]),
  duplicateKeywordsDetected: z.array(z.string().trim().max(100)).default([]),
  bulletImprovements: z
    .array(
      z.object({
        id: z.string().trim().max(80),
        section: z.enum(['experience', 'project']).default('experience'),
        parentId: z.string().trim().max(80).optional(),
        original: z.string().trim().max(600),
        improved: z.string().trim().max(600),
        reason: z.string().trim().max(400),
        matchedJdKeywords: z.array(z.string().trim().max(100)).default([]),
      })
    )
    .max(12)
    .default([]),
  keyStrengths: z.array(z.string().trim().max(400)).default([]),
  gapFlags: z.array(z.string().trim().max(400)).default([]),
  actionPlan: z.array(z.string().trim().max(400)).default([]),
  careerGapRecommendations: z
    .array(
      z.object({
        skill: z.string().trim().max(120),
        priority: z.enum(['high', 'medium']),
        reason: z.string().trim().max(400),
        learningAction: z.string().trim().max(400),
      })
    )
    .max(12)
    .default([]),
});

export const UploadedDocumentInputSchema = z.object({
  fileName: z.string().trim().max(260).optional(),
  mimeType: z.enum([
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'text/plain',
  ]),
  base64Data: z.string().max(12_000_000).optional(),
  text: z.string().max(250_000).optional(),
});

export const SurveyQuestionSchema = z.object({
  id: z.string().trim().max(80),
  topic: z.string().trim().max(160),
  question: z.string().trim().max(600),
  context: z.string().trim().max(400),
  userAnswer: z.string().max(2000).default(''),
  appliedToResume: z.boolean().optional(),
});

export const CoverLetterDataSchema = z.object({
  recipientName: z.string().trim().max(140).default('Hiring Team'),
  recipientTitle: z.string().trim().max(140).default('Hiring Manager'),
  companyName: z.string().trim().max(180).default(''),
  jobTitle: z.string().trim().max(180).default(''),
  tone: z.enum(['professional', 'passionate', 'concise', 'executive']).default('professional'),
  content: z.string().max(12000).default(''),
});

export const JobDescriptionSchema = z.object({
  title: z.string().trim().max(180).default(''),
  company: z.string().trim().max(180).default(''),
  location: z.string().trim().max(160).default(''),
  rawText: z.string().max(200_000).default(''),
  jobUrl: z.string().trim().max(500).optional(),
  structured: StructuredJobDescriptionSchema.optional(),
});

export const ApplicationStatusSchema = z.enum([
  'saved',
  'applied',
  'interviewing',
  'offer',
  'rejected',
  'withdrawn',
]);

export const RoundStatusSchema = z.enum(['upcoming', 'completed', 'cleared', 'not_cleared']);

export const RoundInputSchema = z.object({
  id: z.string().uuid().optional(),
  roundNumber: z.number().int().min(1).max(30),
  roundName: z.string().trim().min(1).max(160),
  status: RoundStatusSchema.default('upcoming'),
  completedAt: z.string().nullable().optional(),
  notes: z.string().max(4000).default(''),
});

export const CreateApplicationSchema = z.object({
  company: z.string().trim().min(1).max(180),
  jobTitle: z.string().trim().min(1).max(180),
  location: z.string().trim().max(160).default(''),
  jobUrl: z.string().trim().max(500).default(''),
  jdRawText: z.string().max(200_000).default(''),
  jdStructured: StructuredJobDescriptionSchema,
  tailoredResume: ResumeDataSchema,
  templateConfig: ResumeLayoutConfigSchema,
  matchAnalysis: AnalysisResultSchema,
  coverLetter: CoverLetterDataSchema,
  surveyQuestions: z.array(SurveyQuestionSchema).max(20).default([]),
  status: ApplicationStatusSchema.default('saved'),
  appliedAt: z.string().nullable().optional(),
  notes: z.string().max(8000).default(''),
});

export const UpdateApplicationSchema = CreateApplicationSchema.partial().extend({
  id: z.string().uuid(),
});

export const PrivacySettingsSchema = z.object({
  theme: z.enum(['dark', 'light']).optional(),
  privacyMode: z.enum(['standard_encrypted', 'private_client_locked']).optional(),
  allowAiProcessing: z.boolean().optional(),
  allowTemporaryDocProcessing: z.boolean().optional(),
  deleteUploadsAfterParse: z.boolean().optional(),
});

export const ProfileUpdateSchema = z.object({
  fullName: z.string().trim().max(120),
  headline: z.string().trim().max(180),
  email: z.string().trim().max(160),
  phone: z.string().trim().max(60),
  location: z.string().trim().max(160),
  avatarAssetPath: z.string().trim().max(300).optional(),
});
