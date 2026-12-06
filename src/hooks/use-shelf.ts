import { useCallback, useEffect, useState } from 'react';
import type { ArxivPaper, PaperSection } from '../lib/arxiv';
import { getSetting, setSetting, type ShelfEntry, type ShelfStatus } from '../lib/storage';
import { baseId } from './use-read-papers';

const SHELF_EVENT = 'marxiv-shelf-update';
type Shelf = Record<string, ShelfEntry>;

let cache: Shelf | undefined;

async function load(): Promise<Shelf> {
  if (!cache) cache = (await getSetting('readingShelf')) ?? {};
  return cache;
}

async function write(next: Shelf) {
  cache = next;
  window.dispatchEvent(new CustomEvent(SHELF_EVENT));
  await setSetting('readingShelf', next);
}

function entryFor(shelf: Shelf, paper: ArxivPaper): ShelfEntry {
  const now = Date.now();
  return shelf[baseId(paper.shortId)] ?? {
    status: 'queued',
    title: paper.title,
    authors: paper.authors,
    category: paper.category,
    shortId: paper.shortId,
    sectionsRead: [],
    addedAt: now,
    updatedAt: now,
  };
}

export function shelfProgress(entry?: ShelfEntry): number {
  if (!entry) return 0;
  if (entry.status === 'done') return 1;
  if (!entry.sectionCount) return 0;
  return Math.min(1, entry.sectionsRead.length / entry.sectionCount);
}

export function useShelf() {
  const [shelf, setShelf] = useState<Shelf>(() => cache ?? {});

  useEffect(() => {
    const sync = () => { load().then(setShelf).catch((e) => console.error('Failed to load shelf:', e)); };
    sync();
    window.addEventListener(SHELF_EVENT, sync);
    return () => window.removeEventListener(SHELF_EVENT, sync);
  }, []);

  const mutate = useCallback(async (paper: ArxivPaper, change: (entry: ShelfEntry) => ShelfEntry | undefined) => {
    const current = await load();
    const id = baseId(paper.shortId);
    const updated = change(entryFor(current, paper));
    const next = { ...current };
    if (updated) next[id] = { ...updated, updatedAt: Date.now() };
    else delete next[id];
    await write(next).catch((e) => console.error('Failed to save shelf:', e));
  }, []);

  const get = useCallback((shortId: string) => shelf[baseId(shortId)], [shelf]);

  const setStatus = useCallback((paper: ArxivPaper, status: ShelfStatus | undefined) =>
    mutate(paper, (entry) => (status ? { ...entry, status } : undefined)), [mutate]);

  const toggleSection = useCallback((paper: ArxivPaper, section: PaperSection, sectionCount: number) =>
    mutate(paper, (entry) => {
      const read = new Set(entry.sectionsRead);
      const added = !read.delete(section.id);
      if (added) read.add(section.id);
      const sectionsRead = [...read];
      const status: ShelfStatus = sectionsRead.length >= sectionCount ? 'done' : sectionsRead.length ? 'reading' : entry.status;
      const lastSection = added ? [section.number, section.title].filter(Boolean).join(' ') : entry.lastSection;
      return { ...entry, sectionsRead, sectionCount, lastSection, status };
    }), [mutate]);

  const recordSectionCount = useCallback((paper: ArxivPaper, sectionCount: number) => {
    const entry = shelf[baseId(paper.shortId)];
    if (entry && entry.sectionCount !== sectionCount) mutate(paper, (e) => ({ ...e, sectionCount }));
  }, [shelf, mutate]);

  return { shelf, get, setStatus, toggleSection, recordSectionCount };
}
