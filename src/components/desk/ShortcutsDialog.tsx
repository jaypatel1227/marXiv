import { useEffect, useRef } from 'react';

export const SHORTCUTS: [string, string][] = [
  ['j / ↓', 'Next paper'],
  ['k / ↑', 'Previous paper'],
  ['a', 'Overview'],
  ['h', 'Full text (arXiv HTML)'],
  ['p', 'PDF'],
  ['o', 'Open PDF in a new tab'],
  ['q', 'Set aside'],
  ['r', 'Mark as reading'],
  ['d', 'Mark finished'],
  ['n', 'Write a note'],
  ['m', 'Mark seen / unseen'],
  ['u', 'Hide seen papers'],
  ['b', 'Copy BibTeX'],
  ['1 / 2 / 3', 'Stream / Shelf / Notes'],
  ['c', 'Edit stream / change category'],
  ['/', 'Search arXiv'],
  ['t', 'Toggle light / dark'],
  ['?', 'Show shortcuts'],
];

export function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="inline-flex min-w-5 items-center justify-center rounded border border-border bg-muted px-1.5 font-mono text-[11px] leading-5 text-foreground">
      {children}
    </kbd>
  );
}

export default function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.focus(), []);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4" onClick={onClose}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby="shortcuts-title"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-lg border border-border bg-surface p-6 shadow-2xl focus:outline-none"
      >
        <div className="flex items-baseline justify-between">
          <h2 id="shortcuts-title" className="font-serif text-xl font-semibold">Keyboard shortcuts</h2>
          <button onClick={onClose} className="text-sm text-muted-foreground hover:text-foreground">Close <Kbd>Esc</Kbd></button>
        </div>
        <dl className="mt-5 grid grid-cols-2 gap-x-8 gap-y-2.5 text-sm">
          {SHORTCUTS.map(([keys, label]) => (
            <div key={label} className="flex items-center justify-between gap-3">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="flex gap-1">{keys.split(' / ').map((k) => <Kbd key={k}>{k}</Kbd>)}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
