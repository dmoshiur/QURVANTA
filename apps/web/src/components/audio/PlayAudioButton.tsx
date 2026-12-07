import React from 'react';
import { Pause, Volume2 } from 'lucide-react';
import { useAudio, type PlayableTrack } from '../../contexts/AudioContext';

export function PlayAudioButton({
  track,
  queue,
  label,
  size = 'sm',
  className = '',
}: {
  track: PlayableTrack;
  queue?: PlayableTrack[];
  label?: string;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
}) {
  const { currentTrack, isPlaying, playTrack, togglePlay } = useAudio();
  const isCurrent = currentTrack?.id === track.id;
  const active = isCurrent && isPlaying;

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isCurrent) togglePlay();
    else void playTrack(track, queue);
  };

  const dims =
    size === 'xs'
      ? 'h-7 px-2 text-xs gap-1'
      : size === 'md'
        ? 'h-10 px-3.5 text-sm gap-2'
        : 'h-8 px-2.5 text-xs gap-1.5';

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-label={active ? `Pause ${track.title}` : `Play ${track.title}`}
      className={`inline-flex items-center justify-center rounded-lg border font-medium transition-colors ${dims} ${
        active
          ? 'border-[#c89b3c] bg-[#063b2b] text-[#e5c169] dark:bg-[#0d6f52]'
          : 'border-[#d6ccba] bg-[#f8f5ee] text-[#063b2b] hover:border-[#0b6b4f]/50 hover:bg-[#efe9db] dark:border-[#244a3d] dark:bg-[#112a22] dark:text-emerald-200 dark:hover:bg-[#17392e]'
      } ${className}`}
    >
      {active ? <Pause className="h-3.5 w-3.5 shrink-0" /> : <Volume2 className="h-3.5 w-3.5 shrink-0" />}
      {label && <span>{label}</span>}
    </button>
  );
}
