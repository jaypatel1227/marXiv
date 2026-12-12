import { useEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

export default function AgentPopover({ label, name, above, className, children }: {
  label: ReactNode;
  name: string;
  above?: boolean;
  className: string;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const close = () => { setOpen(false); trigger.current?.focus(); };
  useEffect(() => {
    if (!open) return;
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !wrapper.current?.contains(event.target)) setOpen(false);
    };
    window.addEventListener('pointerdown', dismiss);
    return () => window.removeEventListener('pointerdown', dismiss);
  }, [open]);
  return (
    <div ref={wrapper} onBlur={event => {
      if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }} onKeyDown={event => {
      if (open && event.key === 'Escape') { event.stopPropagation(); close(); }
    }}>
      <button ref={trigger} type="button" aria-expanded={open} className={className} onClick={() => setOpen(value => !value)}>{label}</button>
      {open && <div role="region" aria-label={name} className={cn('absolute inset-x-4 z-10 overflow-auto rounded-xl border border-border bg-surface p-4 shadow-lg', above
        ? 'bottom-[calc(100%-0.25rem)] z-30 max-h-[min(58dvh,30rem)]'
        : 'top-[calc(100%+0.25rem)] max-h-[min(58dvh,30rem)]')}>
        {children(close)}
      </div>}
    </div>
  );
}
