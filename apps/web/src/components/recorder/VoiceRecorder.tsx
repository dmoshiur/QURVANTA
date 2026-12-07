import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  HardDriveDownload,
  Mic,
  RotateCcw,
  Send,
  Square,
} from 'lucide-react';
import { api } from '../../lib/api';
import { offlineDb, type StoredLocalRecording } from '../../lib/db';
import { useAuth } from '../../contexts/AuthContext';
import { useOffline } from '../../contexts/OfflineContext';
import { useToast } from '../../contexts/ToastContext';
import { useI18n } from '../../i18n';
import { Button, Card } from '../ui/Primitives';

interface VoiceRecorderProps {
  title: string;
  targetArabic: string;
  lessonId?: string;
  surahNumber?: number;
  verseKey?: string;
  assignmentId?: string;
  onSubmitted?: () => void;
}

export function VoiceRecorder({
  title,
  targetArabic,
  lessonId,
  surahNumber,
  verseKey,
  assignmentId,
  onSubmitted,
}: VoiceRecorderProps) {
  const { t } = useI18n();
  const { user } = useAuth();
  const { online, refreshStats } = useOffline();
  const toast = useToast();

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);

  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [level, setLevel] = useState(0);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [studentNote, setStudentNote] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);

  const cleanupStream = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    if (timerRef.current) window.clearInterval(timerRef.current);
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
    analyserRef.current = null;
  };

  useEffect(() => {
    return () => {
      cleanupStream();
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const startRecording = async () => {
    setErrorMsg(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMsg('Microphone recording is not supported by this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      // Live volume level meter
      try {
        const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof window.AudioContext }).webkitAudioContext;
        const ctx = new AC();
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
        analyserRef.current = analyser;
        const data = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => {
          if (!analyserRef.current) return;
          analyserRef.current.getByteTimeDomainData(data);
          let peak = 0;
          for (let i = 0; i < data.length; i++) {
            peak = Math.max(peak, Math.abs((data[i]! - 128) / 128));
          }
          setLevel(Math.min(1, peak * 2.4));
          rafRef.current = requestAnimationFrame(tick);
        };
        tick();
      } catch {
        // Optional meter
      }

      const preferredMime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'].find(
        (m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m),
      );
      const mr = preferredMime ? new MediaRecorder(stream, { mimeType: preferredMime }) : new MediaRecorder(stream);
      chunksRef.current = [];
      mr.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
      };
      mr.onstop = () => {
        const recorded = new Blob(chunksRef.current, { type: mr.mimeType || 'audio/webm' });
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        setBlob(recorded);
        setPreviewUrl(URL.createObjectURL(recorded));
        cleanupStream();
        setLevel(0);
      };

      mediaRecorderRef.current = mr;
      mr.start(250);
      setRecording(true);
      setSeconds(0);
      timerRef.current = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    } catch (err) {
      const name = (err as { name?: string })?.name;
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setErrorMsg(t.recorder.permissionDenied);
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to access microphone.');
      }
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setRecording(false);
  };

  const reset = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setBlob(null);
    setPreviewUrl(null);
    setSeconds(0);
    setErrorMsg(null);
  };

  const saveOfflineDraft = async () => {
    if (!blob) return;
    setSavingDraft(true);
    try {
      const rec: StoredLocalRecording = {
        id: `draft-${Date.now()}`,
        title,
        targetArabic,
        durationSeconds: Math.max(1, seconds),
        mimeType: blob.type || 'audio/webm',
        blob,
        lessonId,
        surahNumber,
        createdAt: new Date().toISOString(),
        uploaded: false,
      };
      await offlineDb.put('localRecordings', rec);
      await refreshStats();
      toast.success('Recording saved locally in IndexedDB.');
    } catch {
      toast.error('Could not save local draft.');
    } finally {
      setSavingDraft(false);
    }
  };

  const submitForReview = async () => {
    if (!blob) return;
    if (!user) {
      toast.info('Please sign in to submit your recitation to a teacher.');
      return;
    }
    if (!online) {
      await saveOfflineDraft();
      return;
    }
    setSubmitting(true);
    try {
      const ext = blob.type.includes('ogg') ? 'ogg' : blob.type.includes('mp4') ? 'm4a' : 'webm';
      const fd = new FormData();
      fd.append('file', blob, `recitation-${Date.now()}.${ext}`);
      fd.append('title', title);
      fd.append('targetArabic', targetArabic);
      fd.append('durationSeconds', String(Math.max(1, seconds)));
      if (lessonId) fd.append('lessonId', lessonId);
      if (surahNumber) fd.append('surahNumber', String(surahNumber));
      if (verseKey) fd.append('verseKey', verseKey);
      if (assignmentId) fd.append('assignmentId', assignmentId);
      if (studentNote.trim()) fd.append('studentNote', studentNote.trim());

      await api.upload('/api/recordings', fd);
      toast.success('Recitation submitted for qualified teacher review (+30 XP)!');
      setStudentNote('');
      reset();
      onSubmitted?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Submission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#063b2b] text-[#e5c169]">
            <Mic className="h-4 w-4" />
          </div>
          <div>
            <h4 className="text-sm font-semibold">{t.recorder.title}</h4>
            <p className="text-xs text-[#5b6f66] dark:text-emerald-200/70">{title}</p>
          </div>
        </div>
        <div className="font-mono text-sm font-semibold tabular-nums text-[#063b2b] dark:text-[#e5c169]">
          {String(Math.floor(seconds / 60)).padStart(2, '0')}:{String(seconds % 60).padStart(2, '0')}
        </div>
      </div>

      {targetArabic && (
        <div className="font-arabic rounded-xl border border-[#e5ddd0] bg-[#faf7f1] px-4 py-3 text-right text-2xl dark:border-[#1c3a30] dark:bg-[#091914]">
          {targetArabic}
        </div>
      )}

      {/* Waveform / level bars when recording */}
      {recording && (
        <div className="flex h-10 items-center justify-center gap-1 rounded-xl bg-rose-500/8 px-4">
          {Array.from({ length: 18 }).map((_, i) => {
            const wave = Math.max(0.16, Math.min(1, level * (0.55 + Math.sin(i * 0.9 + seconds) * 0.45)));
            return (
              <span
                key={i}
                className="w-1.5 rounded-full bg-rose-600 transition-all duration-75 dark:bg-rose-400"
                style={{ height: `${Math.round(wave * 32)}px` }}
              />
            );
          })}
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-800 dark:text-rose-200">
          {errorMsg}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {!recording && !blob && (
          <Button onClick={startRecording} variant="primary">
            <Mic className="h-4 w-4" />
            {t.recorder.start}
          </Button>
        )}
        {recording && (
          <Button onClick={stopRecording} variant="danger">
            <Square className="h-3.5 w-3.5 fill-current" />
            {t.recorder.stop}
          </Button>
        )}
        {blob && previewUrl && (
          <div className="w-full space-y-3">
            <audio controls src={previewUrl} className="h-10 w-full" />
            <input
              type="text"
              value={studentNote}
              onChange={(e) => setStudentNote(e.target.value)}
              placeholder="Optional note or question for your teacher (e.g., check my Ghunna or heavy Sad)..."
              className="w-full rounded-xl border border-[#d6ccba] bg-white px-3.5 py-2 text-sm dark:border-[#244a3d] dark:bg-[#091914]"
            />
            <div className="flex flex-wrap gap-2">
              <Button onClick={submitForReview} loading={submitting} variant="primary">
                <Send className="h-4 w-4" />
                {t.recorder.submit}
              </Button>
              <Button onClick={saveOfflineDraft} loading={savingDraft} variant="secondary">
                <HardDriveDownload className="h-4 w-4" />
                {t.recorder.saveLocal}
              </Button>
              <Button onClick={reset} variant="outline">
                <RotateCcw className="h-4 w-4" />
                {t.recorder.retake}
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Explicit scholarly accuracy disclaimer per spec Section 8 */}
      <div className="flex items-start gap-2 rounded-xl border border-[#c89b3c]/30 bg-[#c89b3c]/8 px-3 py-2 text-xs text-[#5d4713] dark:text-[#ecd088]">
        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <div>
          <span className="font-semibold">{t.recorder.disclaimerTitle}:</span> {t.recorder.disclaimerBody}
        </div>
      </div>
    </Card>
  );
}
