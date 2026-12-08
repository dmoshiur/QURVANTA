import React, { useState } from 'react';
import {
  Check,
  Download,
  Pause,
  Play,
  Repeat,
  Repeat1,
  SkipBack,
  SkipForward,
  Volume2,
  X,
} from 'lucide-react';
import { useAudio } from '../../contexts/AudioContext';
import { useToast } from '../../contexts/ToastContext';
import { useI18n } from '../../i18n';

function fmtTime(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5];

export function PersistentAudioBar() {
  const {
    currentTrack,
    isPlaying,
    isSyntheticPreview,
    isCachedOffline,
    currentTime,
    duration,
    playbackRate,
    repeatMode,
    queue,
    togglePlay,
    stop,
    seek,
    setPlaybackRate,
    cycleRepeat,
    nextTrack,
    prevTrack,
    downloadCurrentTrack,
  } = useAudio();
  const { t } = useI18n();
  const toast = useToast();
  const [downloading, setDownloading] = useState(false);

  if (!currentTrack) return null;

  const cycleSpeed = () => {
    const idx = SPEEDS.indexOf(playbackRate);
    const next = SPEEDS[(idx + 1) % SPEEDS.length] || 1;
    setPlaybackRate(next);
  };

  const handleDownload = async () => {
    if (!currentTrack.url) return;
    setDownloading(true);
    const ok = await downloadCurrentTrack();
    setDownloading(false);
    if (ok) toast.success('Audio cached to IndexedDB for offline playback.');
    else toast.error('Could not cache audio file.');
  };

  return (
    <div className="fixed inset-x-0 bottom-14 z-40 border-t border-[#c89b3c]/35 bg-[#063b2b] px-3 py-2.5 text-[#f8f5ee] shadow-2xl xl:bottom-0 xl:left-64 xl:px-6">
      <div className="mx-auto flex min-w-0 max-w-6xl flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        {/* Track metadata */}
        <div className="flex min-w-0 items-center gap-3 sm:max-w-xs">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#c89b3c]/40 bg-[#084c37] text-[#e5c169]">
            <Volume2 className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold">{currentTrack.title}</div>
            <div className="truncate text-[11px] text-emerald-100/75">
              {isSyntheticPreview
                ? t.audio.syntheticNotice
                : `${currentTrack.reciterName || 'Verified Reciter'}${currentTrack.subtitle ? ` • ${currentTrack.subtitle}` : ''}`}
            </div>
          </div>
        </div>

        {/* Transport & scrubber */}
        <div className="flex min-w-0 flex-1 flex-col items-center gap-1 px-2">
          <div className="flex max-w-full flex-wrap items-center justify-center gap-2">
            {queue.length > 1 && (
              <button
                type="button"
                onClick={prevTrack}
                aria-label="Previous track"
                className="rounded-lg p-1.5 text-emerald-100/80 hover:bg-white/10 hover:text-white"
              >
                <SkipBack className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={togglePlay}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-[#c89b3c] text-[#05271c] shadow hover:bg-[#d9ae52]"
            >
              {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="ml-0.5 h-4 w-4" />}
            </button>
            {queue.length > 1 && (
              <button
                type="button"
                onClick={nextTrack}
                aria-label="Next track"
                className="rounded-lg p-1.5 text-emerald-100/80 hover:bg-white/10 hover:text-white"
              >
                <SkipForward className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={cycleRepeat}
              title={`Repeat: ${repeatMode}`}
              aria-label={`Repeat mode ${repeatMode}`}
              className={`rounded-lg p-1.5 transition-colors ${
                repeatMode !== 'off'
                  ? 'bg-[#c89b3c]/25 text-[#e5c169]'
                  : 'text-emerald-100/70 hover:bg-white/10'
              }`}
            >
              {repeatMode === 'one' ? <Repeat1 className="h-4 w-4" /> : <Repeat className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={cycleSpeed}
              title="Playback speed"
              className="rounded-lg border border-white/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-50 hover:bg-white/10"
            >
              {playbackRate}x
            </button>
          </div>
          <div className="flex w-full max-w-md items-center gap-2 text-[11px] tabular-nums text-emerald-100/80">
            <span>{fmtTime(currentTime)}</span>
            <input
              type="range"
              min={0}
              max={Math.max(duration, 0.1)}
              step={0.1}
              value={Math.min(currentTime, duration || 0.1)}
              onChange={(e) => seek(Number(e.target.value))}
              disabled={isSyntheticPreview}
              aria-label="Audio progress"
              className="h-1.5 flex-1 cursor-pointer accent-[#c89b3c] disabled:cursor-default"
            />
            <span>{fmtTime(duration)}</span>
          </div>
        </div>

        {/* Actions */}
        <div className="flex min-w-0 flex-wrap items-center justify-end gap-1.5">
          {currentTrack.url && (
            <button
              type="button"
              onClick={handleDownload}
              disabled={downloading || isCachedOffline}
              title={isCachedOffline ? t.audio.cached : t.audio.download}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium ${
                isCachedOffline
                  ? 'border-emerald-400/40 bg-emerald-500/20 text-emerald-100'
                  : 'border-white/20 text-emerald-50 hover:bg-white/10'
              }`}
            >
              {isCachedOffline ? <Check className="h-3.5 w-3.5" /> : <Download className="h-3.5 w-3.5" />}
              <span className="hidden md:inline">
                {isCachedOffline ? t.audio.cached : t.audio.download}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={stop}
            aria-label="Close audio player"
            className="rounded-lg p-1.5 text-emerald-100/75 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
