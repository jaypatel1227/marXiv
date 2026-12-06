import { cn } from '@/lib/utils';

interface ProgressBarProps {
  value: number;
  segments?: number;
  color?: string;
  className?: string;
  tone?: 'default' | 'anchor';
}

export default function ProgressBar({ value, segments, color, className, tone = 'default' }: ProgressBarProps) {
  const count = Math.max(1, Math.min(segments ?? 1, 16));
  const filled = Math.round(value * count);
  const fill = color ?? 'var(--foreground)';
  return (
    <div className={cn('flex gap-[3px]', className)} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)}>
      {Array.from({ length: count }, (_, i) => (
        <span
          key={i}
          className={cn('h-[5px] flex-1 rounded-full', tone === 'anchor' ? 'bg-anchor-foreground/15' : 'bg-foreground/10')}
          style={i < filled ? { background: fill } : undefined}
        />
      ))}
    </div>
  );
}
