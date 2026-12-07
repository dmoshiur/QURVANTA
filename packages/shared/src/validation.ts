import { z } from 'zod';

export const supportedLanguageSchema = z.enum(['bn', 'en', 'zh', 'ja', 'hi', 'tr']);
export const userRoleSchema = z.enum(['super_admin', 'admin', 'teacher', 'student', 'parent']);
export const accountStatusSchema = z.enum(['active', 'suspended', 'pending_verification']);
export const verificationStatusSchema = z.enum(['verified_source', 'scholar_verified', 'pending_review']);

export const localizedTextSchema = z.object({
  bn: z.string().min(1),
  en: z.string().min(1),
  zh: z.string().min(1),
  ja: z.string().min(1),
  hi: z.string().min(1),
  tr: z.string().min(1),
});

export const partialLocalizedTextSchema = z.object({
  en: z.string().min(1),
  bn: z.string().optional(),
  zh: z.string().optional(),
  ja: z.string().optional(),
  hi: z.string().optional(),
  tr: z.string().optional(),
});

export const registerSchema = z.object({
  email: z.string().trim().email().max(180),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  displayName: z.string().trim().min(2).max(80),
  preferredLanguage: supportedLanguageSchema.optional().default('en'),
  role: z.enum(['student', 'parent']).optional().default('student'),
});

export const loginSchema = z.object({
  email: z.string().trim().email().max(180),
  password: z.string().min(1).max(128),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email().max(180),
  language: supportedLanguageSchema.optional().default('en'),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(16).max(256),
  newPassword: z.string().min(8).max(128),
});

export const verifyEmailSchema = z.object({
  token: z.string().min(16).max(256),
});

export const updateProfileSchema = z.object({
  displayName: z.string().trim().min(2).max(80).optional(),
  preferredLanguage: supportedLanguageSchema.optional(),
  theme: z.enum(['light', 'dark', 'system']).optional(),
  dailyGoalMinutes: z.number().int().min(5).max(240).optional(),
  arabicFontSize: z.enum(['sm', 'md', 'lg', 'xl']).optional(),
  showTransliteration: z.boolean().optional(),
  showTranslation: z.boolean().optional(),
  showWordByWord: z.boolean().optional(),
  preferredReciter: z.string().trim().min(1).max(120).optional(),
  emailRemindersEnabled: z.boolean().optional(),
  bio: z.string().max(400).optional(),
});

export const progressUpdateSchema = z.object({
  lessonId: z.string().min(1).max(120),
  status: z.enum(['not_started', 'in_progress', 'completed']).optional(),
  progressPercent: z.number().min(0).max(100),
  completedSectionIds: z.array(z.string()).max(100).optional(),
  timeSpentDeltaSeconds: z.number().int().min(0).max(14400).optional().default(0),
  masteryScore: z.number().min(0).max(100).optional(),
  clientUpdatedAt: z.string().optional(),
  clientMutationId: z.string().max(120).optional(),
});

export const quizSubmissionSchema = z.object({
  durationSeconds: z.number().int().min(0).max(7200).default(30),
  clientMutationId: z.string().max(120).optional(),
  answers: z
    .array(
      z.object({
        questionId: z.string().min(1),
        selectedOptionId: z.string().optional(),
        matchedPairs: z
          .array(z.object({ left: z.string(), right: z.string() }))
          .optional(),
      }),
    )
    .min(1)
    .max(100),
});

export const offlineSyncBatchSchema = z.object({
  mutations: z
    .array(
      z.object({
        mutationId: z.string().min(4).max(128),
        type: z.enum(['progress_update', 'quiz_attempt', 'bookmark_toggle', 'study_minutes']),
        payload: z.record(z.unknown()),
        clientTimestamp: z.string().min(8),
      }),
    )
    .max(200),
});

export const emailConfigSchema = z.object({
  provider: z.enum(['resend', 'smtp', 'console']),
  fromName: z.string().trim().min(1).max(100),
  fromAddress: z.string().trim().email().max(180),
  verificationRequired: z.boolean().default(false),
  resendApiKey: z.string().max(300).optional(),
  smtpHost: z.string().trim().max(200).optional(),
  smtpPort: z.number().int().min(1).max(65535).optional(),
  smtpEncryption: z.enum(['tls', 'starttls', 'none']).optional(),
  smtpUsername: z.string().trim().max(200).optional(),
  smtpPassword: z.string().max(300).optional(),
});

export const testEmailSchema = z.object({
  to: z.string().trim().email().max(180),
  template: z.enum(['welcome', 'verification', 'password_reset', 'reminder', 'custom']).default('custom'),
  subject: z.string().trim().min(1).max(200).optional(),
  message: z.string().trim().max(2000).optional(),
  language: supportedLanguageSchema.optional().default('en'),
});

export const storageConfigSchema = z.object({
  provider: z.enum(['local', 'custom_gateway', 'firebase']),
  fallbackProvider: z.enum(['local', 'firebase']).default('local'),
  customGatewayBaseUrl: z.string().trim().max(500).optional(),
  customGatewayApiKey: z.string().max(400).optional(),
  customGatewayAuthHeader: z.string().trim().max(80).optional(),
  customGatewayAuthScheme: z.string().trim().max(40).optional(),
  customGatewayUploadPath: z.string().trim().max(200).optional(),
  customGatewayDownloadPath: z.string().trim().max(200).optional(),
  customGatewayDeletePath: z.string().trim().max(200).optional(),
  customGatewayMetadataPath: z.string().trim().max(200).optional(),
  customGatewayHealthPath: z.string().trim().max(200).optional(),
  customGatewayTimeoutMs: z.number().int().min(1000).max(120000).optional(),
});

export const teacherAssignmentCreateSchema = z.object({
  studentId: z.string().min(1),
  lessonId: z.string().optional(),
  surahNumber: z.number().int().min(1).max(114).optional(),
  verseRange: z.string().max(40).optional(),
  title: z.string().trim().min(2).max(140),
  instructions: z.string().trim().min(2).max(2000),
  dueDate: z.string().min(4).max(60),
});

export const reviewRecitationSchema = z.object({
  status: z.enum(['reviewed', 'needs_revision', 'approved']),
  teacherFeedback: z.string().trim().min(2).max(2000),
  rubric: z.object({
    makharij: z.number().int().min(1).max(5),
    harakat: z.number().int().min(1).max(5),
    tajweed: z.number().int().min(1).max(5),
    fluency: z.number().int().min(1).max(5),
  }),
});

export const RECITATION_AI_DISCLAIMER =
  'Approximate speech-to-text preview only. Automated speech recognition cannot reliably evaluate Quranic Makharij or Tajweed rules. Please submit your recording for verification by a qualified Quran teacher.';
