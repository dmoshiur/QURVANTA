import React from 'react';
import { useI18n } from '../../i18n';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
  inverted?: boolean;
  className?: string;
  taglineClassName?: string;
}

export function BrandLogo({
  size = 'md',
  showTagline = false,
  inverted = false,
  className = '',
  taglineClassName = '',
}: BrandLogoProps) {
  const { t } = useI18n();
  const imgSize =
    size === 'sm' ? 'h-8 w-8 rounded-lg' : size === 'lg' ? 'h-14 w-14 rounded-2xl' : 'h-10 w-10 rounded-xl';
  const titleClass =
    size === 'sm'
      ? 'text-sm tracking-[0.14em]'
      : size === 'lg'
        ? 'text-2xl tracking-[0.16em]'
        : 'text-base tracking-[0.15em]';

  return (
    <div className={`inline-flex min-w-0 max-w-full items-center gap-2.5 select-none ${className}`}>
      <img
        src="/brand/qurvanta-emblem.png"
        alt="QURVANTA crest"
        className={`${imgSize} max-w-full shrink-0 border border-[#c89b3c]/50 object-contain shadow-sm`}
      />
      <div className="min-w-0 leading-tight">
        <div
          className={`font-bold ${titleClass} ${
            inverted ? 'text-[#e5c169]' : 'text-[#063b2b] dark:text-[#e5c169]'
          }`}
        >
          QURVANTA
        </div>
        {showTagline && (
          <div
            className={`truncate text-[11px] font-medium ${taglineClassName} ${
              inverted ? 'text-emerald-100/80' : 'text-[#5b6f66] dark:text-emerald-200/70'
            }`}
          >
            {t.brandTagline}
          </div>
        )}
      </div>
    </div>
  );
}
