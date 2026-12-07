export type SupportedLanguage = 'bn' | 'en' | 'zh' | 'ja' | 'hi' | 'tr';

export const SUPPORTED_LANGUAGES: readonly SupportedLanguage[] = [
  'bn',
  'en',
  'zh',
  'ja',
  'hi',
  'tr',
] as const;

export type LocalizedText = Record<SupportedLanguage, string>;

export type PartialLocalizedText = Partial<LocalizedText> & { en: string };

export type UserRole = 'super_admin' | 'admin' | 'teacher' | 'student' | 'parent';

export type AccountStatus = 'active' | 'suspended' | 'pending_verification';

export type VerificationStatus = 'verified_source' | 'scholar_verified' | 'pending_review';

export type CollectionName =
  | 'users'
  | 'userProfiles'
  | 'languages'
  | 'courses'
  | 'levels'
  | 'lessons'
  | 'alphabet'
  | 'words'
  | 'quranSurahs'
  | 'quranVerses'
  | 'quranTranslations'
  | 'tajweedRules'
  | 'audioAssets'
  | 'quizzes'
  | 'quizAttempts'
  | 'learningProgress'
  | 'userAchievements'
  | 'teacherAssignments'
  | 'recitationSubmissions'
  | 'notifications'
  | 'systemSettings'
  | 'emailLogs'
  | 'auditLogs';

export interface BaseEntity {
  id: string;
  createdAt: string;
  updatedAt: string;
}

export interface UserEntity extends BaseEntity {
  email: string;
  displayName: string;
  role: UserRole;
  status: AccountStatus;
  emailVerified: boolean;
  authProvider: 'firebase' | 'google' | 'local';
  firebaseUid?: string;
  avatarUrl?: string;
  assignedTeacherId?: string;
  lastLoginAt?: string;
  /** Server-only password hash for local mode; NEVER returned to clients */
  passwordHash?: string;
  /** Server-only email verification token hash */
  verifyTokenHash?: string;
  verifyTokenExpiresAt?: string;
  /** Server-only password reset token hash */
  resetTokenHash?: string;
  resetTokenExpiresAt?: string;
}

export type SafeUser = Omit<
  UserEntity,
  'passwordHash' | 'verifyTokenHash' | 'verifyTokenExpiresAt' | 'resetTokenHash' | 'resetTokenExpiresAt'
>;

export interface UserProfileEntity extends BaseEntity {
  userId: string;
  preferredLanguage: SupportedLanguage;
  theme: 'light' | 'dark' | 'system';
  dailyGoalMinutes: number;
  arabicFontSize: 'sm' | 'md' | 'lg' | 'xl';
  showTransliteration: boolean;
  showTranslation: boolean;
  showWordByWord: boolean;
  preferredReciter: string;
  xp: number;
  streakDays: number;
  longestStreakDays: number;
  lastStudyDate?: string;
  currentLevelNumber: number;
  currentLessonId?: string;
  todayMinutesStudied: number;
  totalMinutesStudied: number;
  bookmarkedVerses: string[];
  linkedStudentIds: string[];
  emailRemindersEnabled: boolean;
  bio?: string;
}

export interface LanguageEntity extends BaseEntity {
  code: SupportedLanguage;
  nameEnglish: string;
  nameNative: string;
  direction: 'ltr' | 'rtl';
  enabled: boolean;
  isDefault: boolean;
  translationSource: string;
  completionPercent: number;
  sortOrder: number;
}

export interface CourseEntity extends BaseEntity {
  slug: string;
  title: LocalizedText;
  description: LocalizedText;
  levelCount: number;
  estimatedHours: number;
  published: boolean;
  order: number;
  accentColor: string;
}

export interface LevelEntity extends BaseEntity {
  courseId: string;
  number: number; // 1..8
  code: string; // LEVEL_01 .. LEVEL_08
  title: LocalizedText;
  subtitle: LocalizedText;
  description: LocalizedText;
  objectives: LocalizedText[];
  estimatedMinutes: number;
  published: boolean;
  badgeIcon: string;
}

export type LessonType =
  | 'alphabet'
  | 'letter_forms'
  | 'harakat'
  | 'word_formation'
  | 'sentence_reading'
  | 'quran_reading'
  | 'tajweed'
  | 'recitation';

export interface LessonDrillItem {
  id: string;
  arabic: string;
  transliteration: string;
  meaning: PartialLocalizedText;
  breakdown?: string[];
  forms?: {
    isolated: string;
    initial: string;
    medial: string;
    final: string;
  };
  highlightRule?: string;
  audioAssetId?: string;
  note?: PartialLocalizedText;
}

export interface LessonSection {
  id: string;
  type: 'explanation' | 'examples' | 'comparison' | 'reading' | 'tip' | 'recitation_prompt';
  title: PartialLocalizedText;
  body: PartialLocalizedText;
  items?: LessonDrillItem[];
  surahNumber?: number;
  verseRange?: [number, number];
}

export interface LessonEntity extends BaseEntity {
  courseId: string;
  levelId: string;
  levelNumber: number;
  slug: string;
  order: number;
  type: LessonType;
  title: LocalizedText;
  summary: LocalizedText;
  durationMinutes: number;
  xpReward: number;
  published: boolean;
  verificationStatus: VerificationStatus;
  reviewedBy?: string;
  sections: LessonSection[];
  relatedQuizId?: string;
  audioAssetIds: string[];
  surahNumber?: number;
}

export interface AlphabetLetterEntity extends BaseEntity {
  order: number; // 1..28
  arabic: string;
  nameArabic: string;
  nameTranslit: string;
  names: LocalizedText;
  phonetic: string;
  ipa: string;
  connectsAfter: boolean;
  forms: {
    isolated: string;
    initial: string;
    medial: string;
    final: string;
  };
  makhrajCategory: string;
  makhrajTip: LocalizedText;
  pronunciationGuide: LocalizedText;
  harakatExamples: {
    fatha: { arabic: string; sound: string };
    kasra: { arabic: string; sound: string };
    damma: { arabic: string; sound: string };
  };
  exampleWord: {
    arabic: string;
    transliteration: string;
    meaning: LocalizedText;
  };
  audioAssetId?: string;
  verificationStatus: VerificationStatus;
}

export interface WordEntity extends BaseEntity {
  levelNumber: number;
  lessonId?: string;
  arabic: string;
  letters: string[];
  transliteration: string;
  meaning: LocalizedText;
  category: 'two_letter' | 'three_letter' | 'harakat' | 'tanween' | 'sukoon' | 'shaddah' | 'madd' | 'sentence' | 'quranic';
  audioAssetId?: string;
}

export interface QuranSurahEntity extends BaseEntity {
  number: number; // 1..114
  nameArabic: string;
  transliteration: string;
  revelationType: 'meccan' | 'medinan' | string;
  totalVerses: number;
  hasFullText: boolean;
  names: LocalizedText;
  verificationStatus: VerificationStatus;
  sourceAttribution: string;
  published: boolean;
}

export interface QuranWordToken {
  position: number;
  arabic: string;
  transliteration: string;
  startMs?: number;
  endMs?: number;
}

export interface QuranVerseEntity extends BaseEntity {
  surahId: string;
  surahNumber: number;
  verseNumber: number;
  verseKey: string; // e.g. "1:1"
  textArabic: string;
  transliteration: string;
  words: QuranWordToken[];
  translations: LocalizedText;
  audioAssetId?: string;
  verificationStatus: VerificationStatus;
}

export interface QuranTranslationEntity extends BaseEntity {
  language: SupportedLanguage;
  editionKey: string;
  translatorName: string;
  sourceUrl: string;
  license: string;
  verificationStatus: VerificationStatus;
  enabled: boolean;
}

export type TajweedCategory =
  | 'makharij'
  | 'sifaat'
  | 'noon_sakinah'
  | 'tanween'
  | 'meem_sakinah'
  | 'ghunna'
  | 'madd'
  | 'waqf_ibtida'
  | 'qalqalah';

export interface TajweedExample {
  arabic: string;
  transliteration: string;
  surahRef?: string;
  explanation: PartialLocalizedText;
  audioAssetId?: string;
}

export interface TajweedRuleEntity extends BaseEntity {
  category: TajweedCategory;
  order: number;
  arabicTerm: string;
  transliteration: string;
  title: LocalizedText;
  summary: LocalizedText;
  detailedGuide: LocalizedText;
  triggerLetters: string[];
  colorCode: string;
  examples: TajweedExample[];
  published: boolean;
  verificationStatus: VerificationStatus;
  sourceCitation: string;
  reviewedBy?: string;
}

export type AudioAssetType = 'letter' | 'word' | 'verse' | 'surah' | 'lesson' | 'recording';

export interface AudioTimingSegment {
  wordPosition: number;
  startMs: number;
  endMs: number;
}

export interface AudioAssetEntity extends BaseEntity {
  title: string;
  language: string; // e.g. 'ar'
  lessonId?: string;
  surahNumber?: number;
  verseNumber?: number;
  letterOrder?: number;
  audioType: AudioAssetType;
  storageProvider: 'local' | 'custom_gateway' | 'firebase' | 'external_verified';
  storageKey: string;
  storageUrl: string;
  mimeType: string;
  sizeBytes: number;
  durationSeconds: number;
  reciterName: string;
  reciterStyle?: string;
  licenseNote: string;
  verificationStatus: VerificationStatus;
  wordTimings?: AudioTimingSegment[];
  checksumSha256?: string;
}

export type QuizQuestionType =
  | 'mcq'
  | 'audio_identification'
  | 'letter_matching'
  | 'word_matching'
  | 'harakat'
  | 'reading_assessment';

export interface QuizMatchPair {
  left: string;
  right: string;
}

export interface QuizQuestion {
  id: string;
  type: QuizQuestionType;
  prompt: PartialLocalizedText;
  arabicPrompt?: string;
  audioAssetId?: string;
  audioTextFallback?: string;
  options?: { id: string; label: string; arabic?: string; transliteration?: string }[];
  correctOptionId?: string;
  pairs?: QuizMatchPair[];
  explanation: PartialLocalizedText;
  points: number;
}

export interface QuizEntity extends BaseEntity {
  levelId: string;
  levelNumber: number;
  lessonId?: string;
  title: LocalizedText;
  description: LocalizedText;
  category: QuizQuestionType | 'mixed' | 'daily_challenge';
  passingScorePercent: number;
  xpReward: number;
  estimatedMinutes: number;
  published: boolean;
  questions: QuizQuestion[];
}

export interface QuizAttemptAnswer {
  questionId: string;
  selectedOptionId?: string;
  matchedPairs?: QuizMatchPair[];
  correct: boolean;
  pointsEarned: number;
}

export interface QuizAttemptEntity extends BaseEntity {
  userId: string;
  quizId: string;
  levelNumber: number;
  scorePercent: number;
  earnedPoints: number;
  totalPoints: number;
  passed: boolean;
  xpAwarded: number;
  durationSeconds: number;
  answers: QuizAttemptAnswer[];
  submittedAt: string;
  clientMutationId?: string;
}

export interface LearningProgressEntity extends BaseEntity {
  userId: string;
  lessonId: string;
  levelId: string;
  levelNumber: number;
  status: 'not_started' | 'in_progress' | 'completed';
  progressPercent: number;
  completedSectionIds: string[];
  timeSpentSeconds: number;
  masteryScore: number; // 0..100
  reviewCount: number;
  completedAt?: string;
  lastAccessedAt: string;
  nextReviewAt?: string;
  clientUpdatedAt?: string;
  clientMutationId?: string;
}

export interface AchievementDefinition {
  code: string;
  title: LocalizedText;
  description: LocalizedText;
  icon: string;
  xpBonus: number;
  category: 'milestone' | 'streak' | 'quiz' | 'quran' | 'recitation';
}

export interface UserAchievementEntity extends BaseEntity {
  userId: string;
  code: string;
  title: LocalizedText;
  description: LocalizedText;
  icon: string;
  xpBonus: number;
  unlockedAt: string;
}

export interface TeacherAssignmentEntity extends BaseEntity {
  teacherId: string;
  teacherName: string;
  studentId: string;
  studentName: string;
  lessonId?: string;
  surahNumber?: number;
  verseRange?: string;
  title: string;
  instructions: string;
  dueDate: string;
  status: 'assigned' | 'submitted' | 'reviewed' | 'completed';
  submissionId?: string;
  grade?: string;
  teacherNotes?: string;
}

export interface RecitationRubric {
  makharij: number; // 1..5
  harakat: number; // 1..5
  tajweed: number; // 1..5
  fluency: number; // 1..5
}

export interface RecitationSubmissionEntity extends BaseEntity {
  userId: string;
  studentName: string;
  teacherId?: string;
  lessonId?: string;
  assignmentId?: string;
  surahNumber?: number;
  verseKey?: string;
  targetArabic: string;
  title: string;
  audioAssetId: string;
  audioUrl: string;
  mimeType: string;
  durationSeconds: number;
  status: 'pending_review' | 'reviewed' | 'needs_revision' | 'approved';
  studentNote?: string;
  approximateTranscript?: string;
  aiDisclaimer: string;
  teacherFeedback?: string;
  rubric?: RecitationRubric;
  reviewedBy?: string;
  reviewedByName?: string;
  reviewedAt?: string;
  submittedAt: string;
}

export interface NotificationEntity extends BaseEntity {
  userId: string;
  type: 'info' | 'achievement' | 'assignment' | 'feedback' | 'reminder' | 'system';
  title: string;
  message: string;
  link?: string;
  read: boolean;
  readAt?: string;
}

export interface SystemSettingsEntity extends BaseEntity {
  key: string; // 'general' | 'email' | 'storage'
  value: Record<string, unknown>;
  updatedBy?: string;
}

export interface EmailLogEntity extends BaseEntity {
  dedupKey?: string;
  provider: 'resend' | 'smtp' | 'console';
  template: string;
  to: string;
  subject: string;
  status: 'sent' | 'failed' | 'dry_run' | 'deduplicated';
  providerMessageId?: string;
  errorMessage?: string;
  sentByUserId?: string;
}

export interface AuditLogEntity extends BaseEntity {
  actorId: string;
  actorEmail: string;
  actorRole: UserRole | 'system';
  action: string;
  entityType: string;
  entityId?: string;
  summary: string;
  metadata?: Record<string, unknown>;
  ipAddress?: string;
}

export interface OfflineSyncMutation {
  mutationId: string;
  type: 'progress_update' | 'quiz_attempt' | 'bookmark_toggle' | 'study_minutes';
  payload: Record<string, unknown>;
  clientTimestamp: string;
}

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}
