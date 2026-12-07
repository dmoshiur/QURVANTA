import React, { useEffect, useState } from 'react';
import { CheckCircle2, ClipboardList, GraduationCap, Mic, Plus, Users } from 'lucide-react';
import type {
  RecitationSubmissionEntity,
  SafeUser,
  TeacherAssignmentEntity,
} from '@qurvanta/shared';
import { useToast } from '../contexts/ToastContext';
import { api } from '../lib/api';
import { PlayAudioButton } from '../components/audio/PlayAudioButton';
import { Badge, Button, Card, EmptyState, Modal, StatCard } from '../components/ui/Primitives';

interface TeacherStudentItem {
  user: SafeUser;
  assignedToMe: boolean;
  metrics: {
    currentLevelNumber: number;
    xp: number;
    streakDays: number;
    completedLessons: number;
    totalLessons: number;
    completionPercent: number;
    quizAttempts: number;
    quizAveragePercent: number;
    totalMinutesStudied: number;
    lastStudyDate: string | null;
  };
}

export default function TeacherPage() {
  const toast = useToast();
  const [students, setStudents] = useState<TeacherStudentItem[]>([]);
  const [assignments, setAssignments] = useState<TeacherAssignmentEntity[]>([]);
  const [submissions, setSubmissions] = useState<RecitationSubmissionEntity[]>([]);
  const [tab, setTab] = useState<'reviews' | 'students' | 'assignments'>('reviews');

  const [openAssign, setOpenAssign] = useState(false);
  const [studentId, setStudentId] = useState('');
  const [title, setTitle] = useState('');
  const [instructions, setInstructions] = useState('');
  const [dueDate, setDueDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return d.toISOString().slice(0, 10);
  });
  const [savingAssign, setSavingAssign] = useState(false);

  const [reviewing, setReviewing] = useState<RecitationSubmissionEntity | null>(null);
  const [feedback, setFeedback] = useState('');
  const [reviewStatus, setReviewStatus] = useState<'reviewed' | 'needs_revision' | 'approved'>(
    'approved',
  );
  const [rubric, setRubric] = useState({ makharij: 4, harakat: 4, tajweed: 4, fluency: 4 });
  const [savingReview, setSavingReview] = useState(false);

  const load = async () => {
    const [st, asg, sub] = await Promise.all([
      api
        .get<{ students: TeacherStudentItem[] }>('/api/teacher/students')
        .catch(() => ({ students: [] })),
      api
        .get<{ assignments: TeacherAssignmentEntity[] }>('/api/teacher/assignments')
        .catch(() => ({ assignments: [] })),
      api
        .get<{ submissions: RecitationSubmissionEntity[] }>('/api/teacher/submissions')
        .catch(() => ({ submissions: [] })),
    ]);
    setStudents(st.students);
    setAssignments(asg.assignments);
    setSubmissions(sub.submissions);
    if (!studentId && st.students[0]) setStudentId(st.students[0].user.id);
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const createAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentId || !title.trim() || !dueDate) return;
    setSavingAssign(true);
    try {
      await api.post('/api/teacher/assignments', {
        studentId,
        title: title.trim(),
        instructions: instructions.trim(),
        dueDate,
      });
      toast.success('Homework assignment created and student notified.');
      setTitle('');
      setInstructions('');
      setOpenAssign(false);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create assignment.');
    } finally {
      setSavingAssign(false);
    }
  };

  const submitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewing || !feedback.trim()) return;
    setSavingReview(true);
    try {
      await api.patch(`/api/teacher/submissions/${reviewing.id}/review`, {
        status: reviewStatus,
        teacherFeedback: feedback.trim(),
        rubric,
      });
      toast.success('Recitation review saved and student notified.');
      setReviewing(null);
      setFeedback('');
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save review.');
    } finally {
      setSavingReview(false);
    }
  };

  const pendingReviews = submissions.filter((r) => r.status === 'pending_review');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Badge tone="gold">
            <GraduationCap className="h-3 w-3" /> TEACHER PORTAL
          </Badge>
          <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
            Classroom &amp; Recitation Review
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Evaluate authentic Quranic Makharij &amp; Tajweed recordings, track student milestones, and assign homework.
          </p>
        </div>
        <Button size="sm" onClick={() => setOpenAssign(true)} disabled={students.length === 0}>
          <Plus className="h-4 w-4" /> New Assignment
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Students" value={students.length} icon={<Users className="h-5 w-5" />} />
        <StatCard
          label="Pending Reviews"
          value={pendingReviews.length}
          icon={<Mic className="h-5 w-5" />}
        />
        <StatCard
          label="Total Recordings"
          value={submissions.length}
          icon={<CheckCircle2 className="h-5 w-5" />}
        />
        <StatCard
          label="Assignments"
          value={assignments.length}
          icon={<ClipboardList className="h-5 w-5" />}
        />
      </div>

      <div className="flex gap-1.5 border-b border-[var(--border-subtle)] pb-2">
        {(
          [
            ['reviews', `Recitation Queue (${pendingReviews.length})`],
            ['students', `Students (${students.length})`],
            ['assignments', `Assignments (${assignments.length})`],
          ] as const
        ).map(([k, lbl]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
              tab === k
                ? 'bg-[#063b2b] text-white dark:bg-[#0d6f52]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
            }`}
          >
            {lbl}
          </button>
        ))}
      </div>

      {tab === 'reviews' && (
        <div className="space-y-3">
          {submissions.length === 0 ? (
            <EmptyState
              icon={<Mic className="h-6 w-6" />}
              title="No student recordings yet"
              description="Student voice submissions will appear here for qualified Makharij & Tajweed grading."
            />
          ) : (
            submissions.map((r) => (
              <Card key={r.id} className="space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-bold">{r.title}</h3>
                      <Badge
                        tone={
                          r.status === 'approved'
                            ? 'emerald'
                            : r.status === 'needs_revision'
                              ? 'amber'
                              : r.status === 'reviewed'
                                ? 'sky'
                                : 'gold'
                        }
                      >
                        {r.status.replace('_', ' ')}
                      </Badge>
                    </div>
                    <p className="text-xs text-[var(--text-secondary)]">
                      Student: <strong>{r.studentName}</strong> &bull; {r.durationSeconds}s &bull;{' '}
                      {new Date(r.submittedAt).toLocaleString()}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <PlayAudioButton
                      size="xs"
                      label="Listen"
                      track={{
                        id: r.audioAssetId,
                        title: `${r.studentName} — ${r.title}`,
                        audioType: 'recording',
                        url: r.audioUrl,
                        mimeType: r.mimeType,
                        requiresAuth: true,
                      }}
                    />
                    <Button
                      size="xs"
                      onClick={() => {
                        setReviewing(r);
                        setFeedback(r.teacherFeedback || '');
                        setReviewStatus(r.status === 'pending_review' ? 'approved' : r.status);
                        setRubric(r.rubric || { makharij: 4, harakat: 4, tajweed: 4, fluency: 4 });
                      }}
                    >
                      {r.status === 'pending_review' ? 'Evaluate' : 'Edit Review'}
                    </Button>
                  </div>
                </div>
                {r.targetArabic && (
                  <div className="font-arabic rounded-xl bg-[var(--bg-subtle)] px-4 py-2 text-right text-xl">
                    {r.targetArabic}
                  </div>
                )}
                {r.teacherFeedback && (
                  <p className="text-xs text-[var(--text-secondary)]">
                    <strong>Feedback:</strong> {r.teacherFeedback}
                  </p>
                )}
              </Card>
            ))
          )}
        </div>
      )}

      {tab === 'students' && (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--border-subtle)] text-[var(--text-secondary)]">
                <tr>
                  <th className="py-2 pr-3">Student</th>
                  <th className="py-2 pr-3">Level</th>
                  <th className="py-2 pr-3">Completion</th>
                  <th className="py-2 pr-3">Quizzes</th>
                  <th className="py-2 pr-3">XP / Streak</th>
                  <th className="py-2">Studied</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {students.map((s) => (
                  <tr key={s.user.id}>
                    <td className="py-2.5 pr-3">
                      <div className="font-semibold">{s.user.displayName}</div>
                      <div className="text-[11px] text-[var(--text-secondary)]">{s.user.email}</div>
                    </td>
                    <td className="py-2.5 pr-3">L{String(s.metrics.currentLevelNumber).padStart(2, '0')}</td>
                    <td className="py-2.5 pr-3 font-medium">
                      {s.metrics.completedLessons}/{s.metrics.totalLessons} ({s.metrics.completionPercent}%)
                    </td>
                    <td className="py-2.5 pr-3">
                      {s.metrics.quizAttempts} ({s.metrics.quizAveragePercent}% avg)
                    </td>
                    <td className="py-2.5 pr-3">
                      {s.metrics.xp} XP / {s.metrics.streakDays}d
                    </td>
                    <td className="py-2.5 text-[var(--text-secondary)]">
                      {s.metrics.totalMinutesStudied}m
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {tab === 'assignments' && (
        <div className="space-y-3">
          {assignments.length === 0 ? (
            <EmptyState
              icon={<ClipboardList className="h-6 w-6" />}
              title="No homework assigned yet"
              description="Click New Assignment above to assign a lesson, quiz, or Surah recitation."
            />
          ) : (
            assignments.map((a) => (
              <Card key={a.id} className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold">{a.title}</h3>
                    <Badge tone={a.status === 'completed' || a.status === 'reviewed' ? 'emerald' : 'gold'}>
                      {a.status}
                    </Badge>
                  </div>
                  <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                    Student: {a.studentName} &bull; Due {a.dueDate}
                  </p>
                  <p className="mt-1 text-xs">{a.instructions}</p>
                </div>
              </Card>
            ))
          )}
        </div>
      )}

      <Modal open={openAssign} onClose={() => setOpenAssign(false)} title="Assign Student Homework">
        <form onSubmit={createAssignment} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium">Student</label>
            <select
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
            >
              {students.map((s) => (
                <option key={s.user.id} value={s.user.id}>
                  {s.user.displayName} ({s.user.email})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Title</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Recite Surah Al-Ikhlas focusing on Qalqalah"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Instructions</label>
            <textarea
              required
              rows={3}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder="Record a slow, clear recitation and listen back before submitting."
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Due Date</label>
            <input
              type="date"
              required
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setOpenAssign(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={savingAssign}>
              Send Assignment
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(reviewing)}
        onClose={() => setReviewing(null)}
        title={reviewing ? `Evaluate: ${reviewing.studentName}` : ''}
      >
        {reviewing && (
          <form onSubmit={submitReview} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              {(['makharij', 'harakat', 'tajweed', 'fluency'] as const).map((axis) => (
                <div key={axis} className="surface-subtle rounded-xl p-3">
                  <div className="flex items-center justify-between text-xs font-semibold capitalize">
                    <span>{axis}</span>
                    <span className="text-[#8d6a1a] dark:text-[#e5c169]">{rubric[axis]}/5</span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={5}
                    value={rubric[axis]}
                    onChange={(e) =>
                      setRubric((prev) => ({ ...prev, [axis]: Number(e.target.value) }))
                    }
                    className="mt-2 w-full accent-[#063b2b]"
                  />
                </div>
              ))}
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Decision</label>
              <select
                value={reviewStatus}
                onChange={(e) =>
                  setReviewStatus(e.target.value as 'reviewed' | 'needs_revision' | 'approved')
                }
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              >
                <option value="approved">Approved (Mastered)</option>
                <option value="reviewed">Reviewed (Good Progress)</option>
                <option value="needs_revision">Needs Revision (Re-record)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Written Feedback</label>
              <textarea
                required
                rows={4}
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
                placeholder="Write constructive feedback on articulation points, vowel lengths, and stops..."
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setReviewing(null)}>
                Cancel
              </Button>
              <Button type="submit" loading={savingReview}>
                Save Evaluation
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
