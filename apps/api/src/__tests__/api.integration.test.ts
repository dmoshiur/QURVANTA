import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { setStore } from '../db/index.js';
import { LocalFileStore } from '../db/localStore.js';
import { ensureSeedData } from '../db/seed.js';
import { sendTemplatedEmail } from '../services/email/emailService.js';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qurvanta-test-'));

let app: ReturnType<typeof createApp>;
let adminToken = '';
let studentToken = '';
let studentId = '';
let teacherToken = '';
let teacherId = '';
let parentToken = '';

beforeAll(async () => {
  const store = new LocalFileStore(tmpDir, { inMemory: true });
  setStore(store);
  await ensureSeedData(store);
  app = createApp();
});

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('QURVANTA API end-to-end integration', () => {
  it('GET /api/health returns healthy status & setupRequired=true initially', async () => {
    const res = await request(app).get('/api/health').expect(200);
    expect(res.body.status).toBe('healthy');
    expect(res.body.database.ok).toBe(true);
    expect(res.body.storage.ok).toBe(true);
    expect(res.body.setupRequired).toBe(true);
  });

  it('allows one-time first Super Admin setup and locks immediately afterward', async () => {
    const first = await request(app)
      .post('/api/auth/setup-first-admin')
      .send({
        email: 'admin@qurvanta.test',
        password: 'AdminPassword123!',
        displayName: 'Lead Administrator',
      })
      .expect(201);
    expect(first.body.user.role).toBe('super_admin');
    expect(first.body.user.passwordHash).toBeUndefined();
    adminToken = first.body.token;

    // Second attempt MUST be rejected
    await request(app)
      .post('/api/auth/setup-first-admin')
      .send({
        email: 'attacker@qurvanta.test',
        password: 'AttackerPassword123!',
        displayName: 'Attacker',
      })
      .expect(403);
  });

  it('registers a student, verifies email, runs forgot/reset password, and logs in', async () => {
    const reg = await request(app)
      .post('/api/auth/register')
      .send({
        email: 'student@qurvanta.test',
        password: 'StudentPassword1!',
        displayName: 'Amina Rahman',
        preferredLanguage: 'bn',
      })
      .expect(201);
    expect(reg.body.user.role).toBe('student');
    expect(reg.body.user.emailVerified).toBe(false);
    expect(reg.body.devVerificationToken).toBeTruthy();
    studentId = reg.body.user.id;
    studentToken = reg.body.token;

    // Cannot elevate role via register
    const badRole = await request(app)
      .post('/api/auth/register')
      .send({
        email: 'fakeadmin@qurvanta.test',
        password: 'FakePassword1!',
        displayName: 'Fake',
        role: 'super_admin',
      })
      .expect(400);
    expect(badRole.body.error.code).toBe('VALIDATION_ERROR');

    // Verify email
    const ver = await request(app)
      .post('/api/auth/verify-email')
      .send({ token: reg.body.devVerificationToken })
      .expect(200);
    expect(ver.body.verified).toBe(true);

    // Forgot & reset password
    const fp = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'student@qurvanta.test', language: 'bn' })
      .expect(200);
    expect(fp.body.devResetToken).toBeTruthy();

    await request(app)
      .post('/api/auth/reset-password')
      .send({ token: fp.body.devResetToken, newPassword: 'NewStudentPassword2!' })
      .expect(200);

    // Old password fails, new password succeeds
    await request(app)
      .post('/api/auth/login')
      .send({ email: 'student@qurvanta.test', password: 'StudentPassword1!' })
      .expect(401);

    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'student@qurvanta.test', password: 'NewStudentPassword2!' })
      .expect(200);
    studentToken = login.body.token;
    expect(login.body.user.emailVerified).toBe(true);
  });

  it('enforces server-side RBAC on admin & teacher endpoints', async () => {
    await request(app).get('/api/admin/analytics').expect(401);
    await request(app)
      .get('/api/admin/analytics')
      .set('Authorization', `Bearer ${studentToken}`)
      .expect(403);
    await request(app)
      .get('/api/teacher/students')
      .set('Authorization', `Bearer ${studentToken}`)
      .expect(403);

    const analytics = await request(app)
      .get('/api/admin/analytics')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(analytics.body.kpis.levelsCount).toBe(8);
    expect(analytics.body.kpis.fullSurahsLoaded).toBe(30);
    expect(analytics.body.kpis.totalVersesLoaded).toBe(325);
  });

  it('serves all 6 languages, 8 levels, 28 Arabic letters, verified Quran Surahs, and offline level package', async () => {
    const langs = await request(app).get('/api/curriculum/languages').expect(200);
    expect(langs.body.languages.map((l: { code: string }) => l.code)).toEqual([
      'bn',
      'en',
      'zh',
      'ja',
      'hi',
      'tr',
    ]);

    const alpha = await request(app).get('/api/curriculum/alphabet').expect(200);
    expect(alpha.body.letters).toHaveLength(28);
    expect(alpha.body.letters[0].arabic).toBe('ا');
    expect(alpha.body.letters[27].arabic).toBe('ي');

    const surahs = await request(app).get('/api/quran/surahs').expect(200);
    expect(surahs.body.surahs).toHaveLength(114);

    const fatihah = await request(app).get('/api/quran/surahs/1').expect(200);
    expect(fatihah.body.verses).toHaveLength(7);
    expect(fatihah.body.verses[0].translations.bn).toBeTruthy();
    expect(fatihah.body.verses[0].translations.en).toBeTruthy();
    expect(fatihah.body.verses[0].translations.zh).toBeTruthy();
    expect(fatihah.body.verses[0].translations.ja).toBeTruthy();
    expect(fatihah.body.verses[0].translations.hi).toBeTruthy();
    expect(fatihah.body.verses[0].translations.tr).toBeTruthy();

    const pkg = await request(app).get('/api/curriculum/offline-package/level-06').expect(200);
    expect(pkg.body.lessons.length).toBeGreaterThanOrEqual(3);
    expect(pkg.body.verses.length).toBeGreaterThan(10);
  });

  it('tracks lesson progress, unlocks achievements, grades quizzes, and deduplicates offline sync mutations', async () => {
    const prog = await request(app)
      .post('/api/progress/lesson')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        lessonId: 'lesson-01-01',
        status: 'completed',
        progressPercent: 100,
        completedSectionIds: ['s1', 's2', 's3'],
        timeSpentDeltaSeconds: 300,
        clientMutationId: 'mut-lesson-1',
      })
      .expect(200);
    expect(prog.body.newlyCompleted).toBe(true);
    expect(prog.body.xpAwarded).toBe(40);
    expect(prog.body.unlockedAchievements.some((a: { code: string }) => a.code === 'first_lesson')).toBe(true);

    // Offline sync batch: includes duplicate mut-lesson-1 + new progress + stale downgrade attempt
    const sync = await request(app)
      .post('/api/progress/sync')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        mutations: [
          {
            mutationId: 'mut-lesson-1',
            type: 'progress_update',
            payload: { lessonId: 'lesson-01-01', progressPercent: 100, status: 'completed' },
            clientTimestamp: '2026-12-07T10:00:00.000Z',
          },
          {
            mutationId: 'mut-stale-downgrade',
            type: 'progress_update',
            payload: { lessonId: 'lesson-01-01', progressPercent: 20, status: 'in_progress' },
            clientTimestamp: '2020-01-01T00:00:00.000Z',
          },
          {
            mutationId: 'mut-bookmark-1',
            type: 'bookmark_toggle',
            payload: { verseKey: '1:1', bookmarked: true },
            clientTimestamp: '2026-12-07T10:05:00.000Z',
          },
        ],
      })
      .expect(200);
    expect(sync.body.results[0].status).toBe('deduplicated');
    expect(sync.body.results[1].status).toBe('merged');
    expect(sync.body.profile.bookmarkedVerses).toContain('1:1');

    // Submit perfect quiz attempt (including matching pairs)
    const quizRes = await request(app)
      .post('/api/quizzes/quiz-level-01-alphabet/submit')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        durationSeconds: 75,
        answers: [
          { questionId: 'q1-1', selectedOptionId: 'b' },
          { questionId: 'q1-2', selectedOptionId: 'b' },
          { questionId: 'q1-3', selectedOptionId: 'b' },
          {
            questionId: 'q1-4',
            matchedPairs: [
              { left: 'ق', right: 'Qaf (heavy)' },
              { left: 'ف', right: 'Fa' },
              { left: 'ل', right: 'Lam' },
              { left: 'م', right: 'Meem' },
            ],
          },
        ],
      })
      .expect(201);
    expect(quizRes.body.attempt.scorePercent).toBe(100);
    expect(quizRes.body.attempt.passed).toBe(true);

    const dash = await request(app)
      .get('/api/progress/dashboard')
      .set('Authorization', `Bearer ${studentToken}`)
      .expect(200);
    expect(dash.body.summary.completedLessonsCount).toBe(1);
    expect(dash.body.summary.xp).toBeGreaterThan(200);
  });

  it('uploads audio, supports HTTP 206 byte-range streaming, teacher assignments, voice recording & parent view', async () => {
    // Admin uploads sample audio buffer
    const audioBytes = Buffer.alloc(1024, 0x42);
    const up = await request(app)
      .post('/api/audio/upload')
      .set('Authorization', `Bearer ${adminToken}`)
      .field('title', 'Letter Alif Sample')
      .field('audioType', 'letter')
      .field('reciterName', 'Test Qari')
      .field('durationSeconds', '2')
      .attach('file', audioBytes, { filename: 'alif.mp3', contentType: 'audio/mpeg' })
      .expect(201);
    const audioId = up.body.audioAsset.id;

    // Range request returns 206 Partial Content
    const ranged = await request(app)
      .get(`/api/audio/${audioId}/stream`)
      .set('Range', 'bytes=0-127')
      .expect(206);
    expect(ranged.headers['content-range']).toBe('bytes 0-127/1024');
    expect(ranged.body.length).toBe(128);

    // Admin creates Teacher account
    const tCreate = await request(app)
      .post('/api/admin/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        email: 'teacher@qurvanta.test',
        password: 'TeacherPassword1!',
        displayName: 'Ustadh Yusuf',
        role: 'teacher',
      })
      .expect(201);
    teacherId = tCreate.body.user.id;
    const tLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'teacher@qurvanta.test', password: 'TeacherPassword1!' })
      .expect(200);
    teacherToken = tLogin.body.token;

    // Teacher creates homework assignment for student
    const asg = await request(app)
      .post('/api/teacher/assignments')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        studentId,
        lessonId: 'lesson-06-01',
        surahNumber: 1,
        verseRange: '1-7',
        title: 'Recite Surah Al-Fatihah',
        instructions: 'Recite clearly at a calm Tartil pace.',
        dueDate: '2026-12-20',
      })
      .expect(201);

    // Student submits voice recording linked to assignment
    const recUp = await request(app)
      .post('/api/recordings')
      .set('Authorization', `Bearer ${studentToken}`)
      .field('title', 'Al-Fatihah Submission')
      .field('targetArabic', 'بِسۡمِ ٱللَّهِ ٱلرَّحۡمَٰنِ ٱلرَّحِيمِ')
      .field('assignmentId', asg.body.assignment.id)
      .field('durationSeconds', '18')
      .attach('file', Buffer.from('WEBM-DUMMY-AUDIO-BYTES'), {
        filename: 'fatihah.webm',
        contentType: 'audio/webm',
      })
      .expect(201);
    expect(recUp.body.recording.aiDisclaimer).toContain('cannot reliably evaluate');

    // Teacher reviews recitation with rubric
    const rev = await request(app)
      .patch(`/api/teacher/submissions/${recUp.body.recording.id}/review`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        status: 'approved',
        teacherFeedback: 'Clear vowels and calm pacing. Keep practicing heavy Sad in verse 6.',
        rubric: { makharij: 4, harakat: 5, tajweed: 4, fluency: 5 },
      })
      .expect(200);
    expect(rev.body.submission.status).toBe('approved');

    // Parent registers, links child student, and reads teacher feedback
    const pReg = await request(app)
      .post('/api/auth/register')
      .send({
        email: 'parent@qurvanta.test',
        password: 'ParentPassword1!',
        displayName: 'Fatima Rahman',
        role: 'parent',
      })
      .expect(201);
    parentToken = pReg.body.token;

    await request(app)
      .post('/api/parent/children/link')
      .set('Authorization', `Bearer ${parentToken}`)
      .send({ studentEmail: 'student@qurvanta.test' })
      .expect(200);

    const children = await request(app)
      .get('/api/parent/children')
      .set('Authorization', `Bearer ${parentToken}`)
      .expect(200);
    expect(children.body.children).toHaveLength(1);
    expect(children.body.children[0].teacherFeedback).toHaveLength(1);

    // Cleanup uploaded sample audio
    await request(app)
      .delete(`/api/audio/${audioId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(teacherId).toBeTruthy();
  });

  it('encrypts & masks email credentials, prevents duplicate emails, checks storage health, and exports redacted backup', async () => {
    const putCfg = await request(app)
      .put('/api/admin/email/config')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        provider: 'console',
        fromName: 'QURVANTA Team',
        fromAddress: 'hello@qurvanta.test',
        verificationRequired: false,
        resendApiKey: 're_secret_1234567890abcdef',
        smtpHost: 'smtp.example.test',
        smtpPort: 587,
        smtpEncryption: 'starttls',
        smtpUsername: 'mailer',
        smtpPassword: 'super-secret-smtp-password',
      })
      .expect(200);

    // Raw secrets MUST NEVER be returned
    expect(JSON.stringify(putCfg.body)).not.toContain('re_secret_1234567890abcdef');
    expect(JSON.stringify(putCfg.body)).not.toContain('super-secret-smtp-password');
    expect(putCfg.body.config.hasResendApiKey).toBe(true);
    expect(putCfg.body.config.hasSmtpPassword).toBe(true);

    // Deduplication test
    const first = await sendTemplatedEmail(
      'dedup@qurvanta.test',
      'welcome',
      { displayName: 'Test' },
      { dedupKey: 'unique-key-1' },
    );
    const second = await sendTemplatedEmail(
      'dedup@qurvanta.test',
      'welcome',
      { displayName: 'Test' },
      { dedupKey: 'unique-key-1' },
    );
    expect(first.status).toBe('dry_run');
    expect(second.status).toBe('deduplicated');

    // Test email endpoint + logs
    await request(app)
      .post('/api/admin/email/test')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ to: 'admin@qurvanta.test', template: 'custom', subject: 'Ping' })
      .expect(200);

    // Storage adapter health
    const st = await request(app)
      .get('/api/admin/storage')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(st.body.health.providers.local.ok).toBe(true);
    expect(st.body.health.providers.custom_gateway.configured).toBe(false);

    // Redacted backup export
    const bk = await request(app)
      .get('/api/admin/backup/export')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(JSON.stringify(bk.body)).not.toContain('passwordHash');
    expect(JSON.stringify(bk.body)).not.toContain('super-secret-smtp-password');

    // Admin CMS lesson CRUD
    const created = await request(app)
      .post('/api/admin/lessons')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        levelId: 'level-01',
        title: { en: 'Extra Practice Drill' },
        summary: { en: 'Supplemental letter review' },
        published: false,
      })
      .expect(201);
    const lid = created.body.lesson.id;
    await request(app)
      .patch(`/api/admin/lessons/${lid}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ published: true, verificationStatus: 'scholar_verified' })
      .expect(200);
    await request(app)
      .delete(`/api/admin/lessons/${lid}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
  });
});
