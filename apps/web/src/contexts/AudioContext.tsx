import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { AudioTimingSegment } from '@qurvanta/shared';
import { getStoredToken, resolveApiUrl } from '../lib/api';
import { offlineDb, type StoredAudioBlob } from '../lib/db';

export interface PlayableTrack {
  id: string;
  title: string;
  subtitle?: string;
  arabicText?: string;
  reciterName?: string;
  audioType: 'letter' | 'word' | 'verse' | 'surah' | 'lesson' | 'recording';
  url?: string;
  mimeType?: string;
  requiresAuth?: boolean;
  wordTimings?: AudioTimingSegment[];
  verseKey?: string;
}

interface AudioContextValue {
  currentTrack: PlayableTrack | null;
  isPlaying: boolean;
  isSyntheticPreview: boolean;
  isCachedOffline: boolean;
  currentTime: number;
  duration: number;
  playbackRate: number;
  repeatMode: 'off' | 'one' | 'queue';
  activeWordPosition: number | null;
  queue: PlayableTrack[];
  queueIndex: number;
  playTrack: (track: PlayableTrack, queue?: PlayableTrack[]) => Promise<void>;
  togglePlay: () => void;
  stop: () => void;
  seek: (seconds: number) => void;
  setPlaybackRate: (rate: number) => void;
  cycleRepeat: () => void;
  nextTrack: () => void;
  prevTrack: () => void;
  downloadCurrentTrack: () => Promise<boolean>;
}

const AudioContext = createContext<AudioContextValue | null>(null);

export function AudioProvider({ children }: { children: React.ReactNode }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const syntheticTimerRef = useRef<number | null>(null);

  const [currentTrack, setCurrentTrack] = useState<PlayableTrack | null>(null);
  const [queue, setQueue] = useState<PlayableTrack[]>([]);
  const [queueIndex, setQueueIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isSyntheticPreview, setIsSyntheticPreview] = useState(false);
  const [isCachedOffline, setIsCachedOffline] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRateState] = useState(1);
  const [repeatMode, setRepeatMode] = useState<'off' | 'one' | 'queue'>('off');
  const [activeWordPosition, setActiveWordPosition] = useState<number | null>(null);

  const repeatRef = useRef(repeatMode);
  repeatRef.current = repeatMode;
  const queueRef = useRef(queue);
  queueRef.current = queue;
  const idxRef = useRef(queueIndex);
  idxRef.current = queueIndex;
  const trackRef = useRef(currentTrack);
  trackRef.current = currentTrack;

  const clearSynthetic = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    if (syntheticTimerRef.current) {
      window.clearInterval(syntheticTimerRef.current);
      syntheticTimerRef.current = null;
    }
  }, []);

  const revokeObjUrl = useCallback(() => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  }, []);

  const updateWordHighlight = useCallback((track: PlayableTrack | null, seconds: number) => {
    if (!track?.wordTimings?.length) {
      setActiveWordPosition(null);
      return;
    }
    const ms = seconds * 1000;
    const hit = track.wordTimings.find((w) => ms >= w.startMs && ms <= w.endMs);
    setActiveWordPosition(hit ? hit.wordPosition : null);
  }, []);

  const playGentleCue = useCallback(() => {
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof window.AudioContext }).webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(528, ctx.currentTime);
      gain.gain.setValueAtTime(0.04, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.36);
      setTimeout(() => ctx.close().catch(() => undefined), 450);
    } catch {
      // Ignore if AudioContext blocked
    }
  }, []);

  const startSyntheticPreview = useCallback(
    (track: PlayableTrack, rate: number, onDone: () => void) => {
      clearSynthetic();
      setIsSyntheticPreview(true);
      setIsCachedOffline(false);
      const text = track.arabicText || track.title;
      const words = text.trim().split(/\s+/).filter(Boolean);
      const estSec = Math.max(1.5, Math.min(20, (words.length * 0.85) / rate));
      setDuration(estSec);
      setCurrentTime(0);

      const started = performance.now();
      setIsPlaying(true);

      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = 'ar-SA';
        utter.rate = Math.max(0.5, Math.min(1.5, rate * 0.88));
        const voices = window.speechSynthesis.getVoices();
        const arVoice = voices.find((v) => v.lang.toLowerCase().startsWith('ar'));
        if (arVoice) utter.voice = arVoice;

        utter.onend = () => {
          if (syntheticTimerRef.current) {
            window.clearInterval(syntheticTimerRef.current);
            syntheticTimerRef.current = null;
          }
          setCurrentTime(estSec);
          setActiveWordPosition(null);
          setIsPlaying(false);
          onDone();
        };
        utter.onerror = () => {
          if (syntheticTimerRef.current) {
            window.clearInterval(syntheticTimerRef.current);
            syntheticTimerRef.current = null;
          }
          setIsPlaying(false);
        };
        window.speechSynthesis.speak(utter);
      } else {
        playGentleCue();
      }

      syntheticTimerRef.current = window.setInterval(() => {
        const elapsed = (performance.now() - started) / 1000;
        if (elapsed >= estSec) {
          setCurrentTime(estSec);
          setActiveWordPosition(null);
          if (!('speechSynthesis' in window) || !window.speechSynthesis.speaking) {
            if (syntheticTimerRef.current) {
              window.clearInterval(syntheticTimerRef.current);
              syntheticTimerRef.current = null;
            }
            setIsPlaying(false);
            onDone();
          }
        } else {
          setCurrentTime(elapsed);
          if (words.length > 0) {
            setActiveWordPosition(Math.min(words.length, Math.floor((elapsed / estSec) * words.length) + 1));
          }
        }
      }, 120);
    },
    [clearSynthetic, playGentleCue],
  );

  const playTrackRef = useRef<(track: PlayableTrack, q?: PlayableTrack[]) => Promise<void>>(async () => {});

  const handleEnded = useCallback(() => {
    const mode = repeatRef.current;
    const t = trackRef.current;
    const q = queueRef.current;
    const idx = idxRef.current;
    if (mode === 'one' && t) {
      void playTrackRef.current(t, q.length ? q : undefined);
      return;
    }
    if (q.length > 0 && idx + 1 < q.length) {
      const next = q[idx + 1]!;
      setQueueIndex(idx + 1);
      void playTrackRef.current(next, q);
      return;
    }
    if (mode === 'queue' && q.length > 0) {
      setQueueIndex(0);
      void playTrackRef.current(q[0]!, q);
    }
  }, []);

  const playTrack = useCallback(
    async (track: PlayableTrack, newQueue?: PlayableTrack[]) => {
      clearSynthetic();
      const audio = audioRef.current || new Audio();
      audioRef.current = audio;
      audio.pause();
      revokeObjUrl();

      setCurrentTrack(track);
      trackRef.current = track;
      if (newQueue && newQueue.length > 0) {
        setQueue(newQueue);
        const foundIdx = newQueue.findIndex((x) => x.id === track.id);
        setQueueIndex(foundIdx >= 0 ? foundIdx : 0);
      } else {
        setQueue([track]);
        setQueueIndex(0);
      }

      if ('mediaSession' in navigator) {
        try {
          navigator.mediaSession.metadata = new MediaMetadata({
            title: track.title,
            artist: track.reciterName || 'QURVANTA Audio',
            album: 'QURVANTA • Learn • Recite • Understand',
            artwork: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
          });
        } catch {
          // Ignore unsupported browser MediaSession options
        }
      }

      // 1. Prefer offline IndexedDB Blob cache
      const cached = await offlineDb.get<StoredAudioBlob>('audioBlobs', track.id);
      if (cached?.blob) {
        setIsSyntheticPreview(false);
        setIsCachedOffline(true);
        const objUrl = URL.createObjectURL(cached.blob);
        objectUrlRef.current = objUrl;
        audio.src = objUrl;
        audio.playbackRate = playbackRate;
        await audio.play().catch(() => undefined);
        return;
      }

      // 2. Stream real audio URL if available
      if (track.url) {
        setIsSyntheticPreview(false);
        setIsCachedOffline(false);
        let src = resolveApiUrl(track.url);
        if (track.requiresAuth) {
          const tok = getStoredToken();
          if (tok) src += `${src.includes('?') ? '&' : '?'}token=${encodeURIComponent(tok)}`;
        }
        audio.src = src;
        audio.playbackRate = playbackRate;
        try {
          await audio.play();
          return;
        } catch {
          // Fall back gracefully if stream offline & Arabic text present
          if (track.arabicText) {
            startSyntheticPreview(track, playbackRate, handleEnded);
          }
          return;
        }
      }

      // 3. Clearly labeled synthetic browser speech preview fallback
      startSyntheticPreview(track, playbackRate, handleEnded);
    },
    [clearSynthetic, handleEnded, playbackRate, revokeObjUrl, startSyntheticPreview],
  );

  playTrackRef.current = playTrack;

  useEffect(() => {
    const audio = audioRef.current || new Audio();
    audioRef.current = audio;

    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);
    const onTime = () => {
      setCurrentTime(audio.currentTime || 0);
      updateWordHighlight(trackRef.current, audio.currentTime || 0);
    };
    const onMeta = () => setDuration(Number.isFinite(audio.duration) ? audio.duration : 0);
    const onEnd = () => {
      setIsPlaying(false);
      setActiveWordPosition(null);
      handleEnded();
    };

    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('timeupdate', onTime);
    audio.addEventListener('loadedmetadata', onMeta);
    audio.addEventListener('ended', onEnd);

    return () => {
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('timeupdate', onTime);
      audio.removeEventListener('loadedmetadata', onMeta);
      audio.removeEventListener('ended', onEnd);
      audio.pause();
      clearSynthetic();
      revokeObjUrl();
    };
  }, [clearSynthetic, handleEnded, revokeObjUrl, updateWordHighlight]);

  const togglePlay = useCallback(() => {
    if (!currentTrack) return;
    if (isSyntheticPreview) {
      if (isPlaying) {
        clearSynthetic();
        setIsPlaying(false);
      } else {
        startSyntheticPreview(currentTrack, playbackRate, handleEnded);
      }
      return;
    }
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      void audio.play().catch(() => undefined);
    } else {
      audio.pause();
    }
  }, [clearSynthetic, currentTrack, handleEnded, isPlaying, isSyntheticPreview, playbackRate, startSyntheticPreview]);

  const stop = useCallback(() => {
    clearSynthetic();
    audioRef.current?.pause();
    revokeObjUrl();
    setIsPlaying(false);
    setCurrentTrack(null);
    setCurrentTime(0);
    setDuration(0);
    setActiveWordPosition(null);
  }, [clearSynthetic, revokeObjUrl]);

  const seek = useCallback(
    (seconds: number) => {
      if (isSyntheticPreview || !audioRef.current) return;
      audioRef.current.currentTime = Math.max(0, Math.min(duration || 0, seconds));
      setCurrentTime(audioRef.current.currentTime);
    },
    [duration, isSyntheticPreview],
  );

  const setPlaybackRate = useCallback((rate: number) => {
    const safe = Math.max(0.5, Math.min(1.75, rate));
    setPlaybackRateState(safe);
    if (audioRef.current) audioRef.current.playbackRate = safe;
  }, []);

  const cycleRepeat = useCallback(() => {
    setRepeatMode((prev) => (prev === 'off' ? 'one' : prev === 'one' ? 'queue' : 'off'));
  }, []);

  const nextTrack = useCallback(() => {
    if (queue.length <= 1) return;
    const next = (queueIndex + 1) % queue.length;
    setQueueIndex(next);
    void playTrack(queue[next]!, queue);
  }, [playTrack, queue, queueIndex]);

  const prevTrack = useCallback(() => {
    if (queue.length <= 1) return;
    const prev = (queueIndex - 1 + queue.length) % queue.length;
    setQueueIndex(prev);
    void playTrack(queue[prev]!, queue);
  }, [playTrack, queue, queueIndex]);

  const downloadCurrentTrack = useCallback(async () => {
    if (!currentTrack?.url) return false;
    try {
      let url = resolveApiUrl(currentTrack.url);
      if (currentTrack.requiresAuth) {
        const tok = getStoredToken();
        if (tok) url += `${url.includes('?') ? '&' : '?'}token=${encodeURIComponent(tok)}`;
      }
      const res = await fetch(url);
      if (!res.ok) return false;
      const blob = await res.blob();
      await offlineDb.put<StoredAudioBlob>('audioBlobs', {
        assetId: currentTrack.id,
        title: currentTrack.title,
        mimeType: currentTrack.mimeType || blob.type || 'audio/mpeg',
        sizeBytes: blob.size,
        blob,
        cachedAt: new Date().toISOString(),
      });
      setIsCachedOffline(true);
      return true;
    } catch {
      return false;
    }
  }, [currentTrack]);

  return (
    <AudioContext.Provider
      value={{
        currentTrack,
        isPlaying,
        isSyntheticPreview,
        isCachedOffline,
        currentTime,
        duration,
        playbackRate,
        repeatMode,
        activeWordPosition,
        queue,
        queueIndex,
        playTrack,
        togglePlay,
        stop,
        seek,
        setPlaybackRate,
        cycleRepeat,
        nextTrack,
        prevTrack,
        downloadCurrentTrack,
      }}
    >
      {children}
    </AudioContext.Provider>
  );
}

export function useAudio() {
  const ctx = useContext(AudioContext);
  if (!ctx) throw new Error('useAudio must be used within AudioProvider');
  return ctx;
}
