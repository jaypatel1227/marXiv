import { useState, type FormEvent } from 'react';
import { Search } from 'lucide-react';
import { cn } from '@/lib/utils';

interface SearchBarProps {
  initialQuery?: string;
  className?: string;
  size?: 'default' | 'lg';
  autoFocus?: boolean;
  inputId?: string;
}

export default function SearchBar({ initialQuery = '', className, size = 'default', autoFocus, inputId }: SearchBarProps) {
  const [query, setQuery] = useState(initialQuery);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    if (q) window.location.href = `/search?q=${encodeURIComponent(q)}`;
  };

  return (
    <form role="search" aria-label="Search arXiv" onSubmit={submit} className={cn('relative', className)}>
      <Search aria-hidden className={cn('pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground', size === 'lg' ? 'h-5 w-5' : 'h-4 w-4')} />
      <input
        id={inputId}
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        autoFocus={autoFocus}
        placeholder="Search arXiv: au:hinton, ti:diffusion…"
        aria-label="Search arXiv"
        className={cn(
          'w-full rounded-full border border-border bg-surface text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring/40',
          size === 'lg' ? 'h-12 pl-11 pr-4 text-base' : 'h-8 pl-9 pr-9'
        )}
      />
      {size === 'default' && (
        <kbd className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded border border-border px-1.5 font-mono text-[10px] text-muted-foreground">Ctrl K</kbd>
      )}
    </form>
  );
}
