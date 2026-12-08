import React from 'react';
import { X } from 'lucide-react';

export function Card({
  children,
  className = '',
  padding = 'p-5',
  onClick,
}: {
  children: React.ReactNode;
  className?: string;
  padding?: string;
  onClick?: () => void;
}) {
  return (
    <div
      onClick={onClick}
      className={`surface-card min-w-0 max-w-full rounded-2xl shadow-[0_1px_2px_rgba(6,59,43,0.04)] ${padding} ${
        onClick ? 'cursor-pointer transition-colors hover:border-[#0b6b4f]/40 dark:hover:border-[#c89b3c]/40' : ''
      } ${className}`}
    >
      {children}
    </div>
  );
}

type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'gold' | 'danger';
type ButtonSize = 'xs' | 'sm' | 'md' | 'lg';

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  className = '',
  loading = false,
  disabled,
  type = 'button',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}) {
  const variants: Record<ButtonVariant, string> = {
    primary:
      'bg-[#063b2b] text-[#f8f5ee] hover:bg-[#084e39] border border-[#063b2b] dark:bg-[#0d6f52] dark:hover:bg-[#108260] dark:border-[#138f6a]',
    secondary:
      'bg-[#f2ede2] text-[#063b2b] hover:bg-[#e8e0cf] border border-[#dfd5c3] dark:bg-[#132f26] dark:text-[#f2ede2] dark:border-[#214539] dark:hover:bg-[#1a3e33]',
    outline:
      'bg-transparent text-[#12211c] hover:bg-[#f2ede2] border border-[#d6ccba] dark:text-[#f2ede2] dark:border-[#244a3d] dark:hover:bg-[#112a22]',
    ghost:
      'bg-transparent text-[#384d45] hover:bg-[#f2ede2] border border-transparent dark:text-emerald-100/80 dark:hover:bg-[#112a22]',
    gold:
      'bg-[#c89b3c] text-[#05271c] font-semibold hover:bg-[#b88d31] border border-[#b5862a]',
    danger:
      'bg-rose-700 text-white hover:bg-rose-800 border border-rose-700 dark:bg-rose-800 dark:hover:bg-rose-700',
  };

  const sizes: Record<ButtonSize, string> = {
    xs: 'px-2.5 py-1 text-xs rounded-lg gap-1',
    sm: 'px-3 py-1.5 text-xs font-medium rounded-lg gap-1.5',
    md: 'px-4 py-2 text-sm font-medium rounded-xl gap-2',
    lg: 'px-6 py-3 text-sm font-semibold rounded-xl gap-2',
  };

  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`inline-flex min-w-0 max-w-full items-center justify-center whitespace-normal break-words text-center leading-snug transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c89b3c] disabled:cursor-not-allowed disabled:opacity-55 sm:whitespace-nowrap ${variants[variant]} ${sizes[size]} ${className}`}
      {...props}
    >
      {loading && (
        <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
      )}
      {children}
    </button>
  );
}

export function Badge({
  children,
  tone = 'neutral',
  className = '',
}: {
  children: React.ReactNode;
  tone?: 'neutral' | 'emerald' | 'gold' | 'amber' | 'rose' | 'sky';
  className?: string;
}) {
  const tones = {
    neutral: 'bg-[#f1ece1] text-[#3f524a] border-[#e2d9c8] dark:bg-[#143027] dark:text-emerald-100/80 dark:border-[#244a3d]',
    emerald: 'bg-emerald-900/10 text-emerald-900 border-emerald-700/20 dark:bg-emerald-500/15 dark:text-emerald-200 dark:border-emerald-500/30',
    gold: 'bg-[#c89b3c]/15 text-[#7c5d16] border-[#c89b3c]/35 dark:bg-[#c89b3c]/20 dark:text-[#ecd088] dark:border-[#c89b3c]/40',
    amber: 'bg-amber-500/15 text-amber-900 border-amber-500/30 dark:text-amber-200',
    rose: 'bg-rose-500/10 text-rose-800 border-rose-500/30 dark:text-rose-200',
    sky: 'bg-sky-500/10 text-sky-800 border-sky-500/30 dark:text-sky-200',
  };
  return (
    <span
      className={`inline-flex min-w-0 max-w-full items-center gap-1 whitespace-normal break-words text-center leading-tight rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${tones[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

export function ProgressBar({
  value,
  max = 100,
  tone = 'emerald',
  height = 'h-2',
  className = '',
}: {
  value: number;
  max?: number;
  tone?: 'emerald' | 'gold';
  height?: string;
  className?: string;
}) {
  const pct = max > 0 ? Math.min(100, Math.max(0, Math.round((value / max) * 100))) : 0;
  return (
    <div
      role="progressbar"
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
      className={`w-full overflow-hidden rounded-full bg-[#e9e2d4] dark:bg-[#17342b] ${height} ${className}`}
    >
      <div
        className={`h-full rounded-full transition-all duration-300 ${
          tone === 'gold' ? 'bg-[#c89b3c]' : 'bg-[#0b6b4f] dark:bg-[#189973]'
        }`}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

export function StatCard({
  label,
  value,
  sub,
  icon,
  accent = 'emerald',
}: {
  label: string;
  value: string | number;
  sub?: string;
  icon: React.ReactNode;
  accent?: 'emerald' | 'gold';
}) {
  return (
    <Card padding="p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs font-medium text-[#5a6f66] dark:text-emerald-200/70">{label}</div>
          <div className="mt-1.5 text-2xl font-bold tracking-tight text-[#12211c] dark:text-[#f2ede2]">
            {value}
          </div>
          {sub && (
            <div className="mt-0.5 break-words text-xs leading-tight text-[#647870] dark:text-emerald-200/60 sm:truncate">{sub}</div>
          )}
        </div>
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
            accent === 'gold'
              ? 'border-[#c89b3c]/35 bg-[#c89b3c]/12 text-[#8d6a1a] dark:text-[#e5c169]'
              : 'border-[#0b6b4f]/20 bg-[#0b6b4f]/10 text-[#063b2b] dark:bg-emerald-500/15 dark:text-emerald-300'
          }`}
        >
          {icon}
        </div>
      </div>
    </Card>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#d8cebc] bg-[#faf7f1]/70 px-6 py-12 text-center dark:border-[#214539] dark:bg-[#0b1c17]">
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0b6b4f]/10 text-[#063b2b] dark:bg-emerald-500/15 dark:text-emerald-300">
        {icon}
      </div>
      <h3 className="mt-3 text-base font-semibold">{title}</h3>
      <p className="mt-1 max-w-md text-sm text-[#5b6f66] dark:text-emerald-200/70">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Skeleton({ className = 'h-4 w-full' }: { className?: string }) {
  return (
    <div
      className={`animate-pulse rounded-lg bg-[#e9e2d4] dark:bg-[#15332a] ${className}`}
      aria-hidden="true"
    />
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
  maxWidth = 'max-w-lg',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`surface-card w-full min-w-0 max-w-full ${maxWidth} max-h-[88vh] overflow-y-auto rounded-2xl shadow-2xl`}
      >
        <div className="flex items-center justify-between gap-3 border-b border-[#e5ddd0] px-4 py-4 dark:border-[#1c3a30] sm:px-5">
          <h3 className="min-w-0 break-words text-base font-semibold">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1 text-[#5b6f66] hover:bg-[#f2ede2] dark:text-emerald-200/70 dark:hover:bg-[#143027]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export function VerificationBadge({
  status,
  labels,
}: {
  status: string;
  labels: { verifiedSource: string; scholarVerified: string; pendingReview: string };
}) {
  if (status === 'scholar_verified') return <Badge tone="emerald">{labels.scholarVerified}</Badge>;
  if (status === 'verified_source') return <Badge tone="gold">{labels.verifiedSource}</Badge>;
  return <Badge tone="amber">{labels.pendingReview}</Badge>;
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val < 10 && idx > 0 ? val.toFixed(1) : Math.round(val)} ${units[idx]}`;
}
