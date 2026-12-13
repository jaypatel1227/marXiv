import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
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
  const panel = useRef<HTMLDivElement>(null);
  const close = () => { setOpen(false); trigger.current?.focus({ preventScroll: true }); };
  useLayoutEffect(() => {
    const popover = panel.current;
    const anchor = wrapper.current?.closest('form, header');
    const surface = anchor?.closest('[data-agent-surface]');
    if (!open || !popover || !anchor || !surface) return;
    const measure = () => {
      const bounds = surface.getBoundingClientRect();
      const attachedTo = anchor.getBoundingClientRect();
      const padding = getComputedStyle(surface);
      const available = above
        ? attachedTo.top - bounds.top - parseFloat(padding.paddingTop)
        : bounds.bottom - attachedTo.bottom - parseFloat(padding.paddingBottom);
      popover.style.setProperty('--popover-room', `${Math.max(0, available - 12)}px`);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(anchor);
    observer.observe(surface);
    measure();
    return () => observer.disconnect();
  }, [above, open]);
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
      {open && <div ref={panel} role="region" aria-label={name} tabIndex={0} className={cn('absolute inset-x-4 z-10 max-h-[min(var(--popover-room,58dvh),30rem)] overflow-y-auto overscroll-contain rounded-xl border border-border bg-surface p-4 shadow-lg', above
        ? 'bottom-[calc(100%-0.25rem)] z-30'
        : 'top-[calc(100%+0.25rem)]')}>
        {children(close)}
      </div>}
    </div>
  );
}
