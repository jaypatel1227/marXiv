import { useCallback, useEffect, useState } from 'react';
import { getSetting, setSetting } from '../lib/storage';

export function baseId(shortId: string): string {
  return shortId.replace(/v\d+$/, '');
}

function persist(ids: Set<string>) {
  setSetting('readPapers', [...ids]).catch((e) => console.error('Failed to save read state:', e));
}

export function useReadPapers() {
  const [read, setRead] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    getSetting('readPapers')
      .then((ids) => { if (ids) setRead(new Set(ids)); })
      .catch((e) => console.error('Failed to load read state:', e));
  }, []);

  const isRead = useCallback((shortId: string) => read.has(baseId(shortId)), [read]);

  const markRead = useCallback((shortId: string) => {
    const id = baseId(shortId);
    setRead((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev).add(id);
      persist(next);
      return next;
    });
  }, []);

  const toggleRead = useCallback((shortId: string) => {
    const id = baseId(shortId);
    setRead((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      persist(next);
      return next;
    });
  }, []);

  return { isRead, markRead, toggleRead };
}
