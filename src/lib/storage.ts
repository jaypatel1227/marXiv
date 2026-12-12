import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { AgentSessionSnapshot } from './agent/types';

export type Theme = 'light' | 'dark';
export type Font = 'serif' | 'sans';

// Values written by the previous UI ('swiss', 'research', ...) are mapped onto the current options.
export function normalizeTheme(value: unknown): Theme | undefined {
  if (value === 'light' || value === 'dark') return value;
  if (value === 'swiss') return 'light';
  if (typeof value === 'string' && value) return 'dark';
  return undefined;
}

export function normalizeFont(value: unknown): Font | undefined {
  if (value === 'serif' || value === 'sans') return value;
  if (value === 'editorial') return 'serif';
  if (typeof value === 'string' && value) return 'sans';
  return undefined;
}

export type ApiProvider = 'openrouter';

export interface ApiCredential {
  provider: ApiProvider;
  key: string;
}

// 1. Define the full Settings Schema
export interface SettingsSchema {
  theme: Theme;
  font: Font;
  apiCredentials: ApiCredential[];
  readPapers: string[];
  readingShelf: Record<string, ShelfEntry>;
  streamSources: StreamSource[];
  streamMatch: StreamMatch;
  arxivEndpoint: string;
}

export type StreamMatch = 'any' | 'all';

export type StreamSourceKind = 'category' | 'keyword' | 'title' | 'abstract' | 'author' | 'query';

export interface StreamSource {
  kind: StreamSourceKind;
  value: string;
  exclude?: boolean;
  addedAt: number;
}

export type ShelfStatus = 'queued' | 'reading' | 'done';

// Keyed by arXiv id without version; enough metadata to render the shelf offline.
export interface ShelfEntry {
  status: ShelfStatus;
  title: string;
  authors: string[];
  category: string;
  shortId: string;
  sectionsRead: string[];
  sectionCount?: number;
  lastSection?: string; // label of the section most recently marked read, e.g. "4 Experimental Setup"
  addedAt: number;
  updatedAt: number;
}

export interface Note {
  id: string;
  content: string;
  createdAt: number;
  updatedAt: number;
}

export interface PaperNote {
  paperId: string;
  paperTitle: string;
  notes: Note[];
}

interface MarxivDB extends DBSchema {
  settings: {
    key: string;
    value: SettingsSchema[keyof SettingsSchema];
  };
  notes: {
    key: string; // paperId
    value: PaperNote;
  };
  meta: {
      key: string; // e.g., 'notes_count'
      value: number;
  }
  agentSessions: {
    key: string;
    value: AgentSessionSnapshot;
    indexes: { updatedAt: number; paperIds: string };
  };
}

const DB_NAME = 'marxiv-db';
const DB_VERSION = 4;

let dbPromise: Promise<IDBPDatabase<MarxivDB>>;

export function initDB() {
  if (!dbPromise) {
    dbPromise = openDB<MarxivDB>(DB_NAME, DB_VERSION, {
      upgrade(db, oldVersion, newVersion, transaction) {
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings');
        }
        if (!db.objectStoreNames.contains('notes')) {
          db.createObjectStore('notes', { keyPath: 'paperId' });
        }
        if (!db.objectStoreNames.contains('meta')) {
            db.createObjectStore('meta');
        }
        if (!db.objectStoreNames.contains('agentSessions')) {
          const store = db.createObjectStore('agentSessions', { keyPath: 'id' });
          store.createIndex('updatedAt', 'updatedAt');
          store.createIndex('paperIds', 'paperIds', { multiEntry: true });
        }
      },
    });
  }
  return dbPromise;
}

// Generic Typed Getter for Settings
export async function getSetting<K extends keyof SettingsSchema>(key: K): Promise<SettingsSchema[K] | undefined> {
  const db = await initDB();
  return db.get('settings', key as string) as Promise<SettingsSchema[K] | undefined>;
}

// Generic Typed Setter for Settings
export async function setSetting<K extends keyof SettingsSchema>(key: K, value: SettingsSchema[K]): Promise<void> {
  const db = await initDB();
  await db.put('settings', value, key as string);
}

// Notes Helpers

export async function getNotesForPaper(paperId: string): Promise<PaperNote | undefined> {
  const db = await initDB();
  return db.get('notes', paperId);
}

export const getNotesByPaperId = getNotesForPaper;

export async function getAgentSession(id: string): Promise<AgentSessionSnapshot | undefined> {
  return (await initDB()).get('agentSessions', id);
}

export async function getAllAgentSessions(): Promise<AgentSessionSnapshot[]> {
  return (await (await initDB()).getAllFromIndex('agentSessions', 'updatedAt')).reverse();
}

export async function getAgentSessionsByPaperId(paperId: string): Promise<AgentSessionSnapshot[]> {
  const sessions = await (await initDB()).getAllFromIndex('agentSessions', 'paperIds', paperId);
  return sessions.sort((left, right) => right.updatedAt - left.updatedAt);
}

export async function saveAgentSession(snapshot: AgentSessionSnapshot): Promise<void> {
  await (await initDB()).put('agentSessions', snapshot);
}

export async function deleteAgentSession(id: string): Promise<void> {
  await (await initDB()).delete('agentSessions', id);
}

export async function getAllNotes(offset: number = 0, limit: number = 20): Promise<{ notes: PaperNote[], total: number }> {
    const db = await initDB();
    const tx = db.transaction(['notes', 'meta'], 'readonly');
    const notesStore = tx.objectStore('notes');
    const metaStore = tx.objectStore('meta');

    // Get total count
    const total = await metaStore.get('notes_count') || 0;

    // Get paginated notes
    let notes: PaperNote[] = [];
    let cursor = await notesStore.openCursor();

    // Advance cursor to offset
    if (offset > 0 && cursor) {
        await cursor.advance(offset);
    }

    // Collect up to limit
    while (cursor && notes.length < limit) {
        notes.push(cursor.value);
        cursor = await cursor.continue();
    }

    await tx.done;
    return { notes, total };
}

export async function addNoteToPaper(paperId: string, paperTitle: string, content: string): Promise<Note> {
  const db = await initDB();
  const tx = db.transaction(['notes', 'meta'], 'readwrite');
  const notesStore = tx.objectStore('notes');
  const metaStore = tx.objectStore('meta');

  let paperNote = await notesStore.get(paperId);
  let isNewPaper = false;

  if (!paperNote) {
    paperNote = {
      paperId,
      paperTitle,
      notes: []
    };
    isNewPaper = true;
  } else {
      paperNote.paperTitle = paperTitle;
  }

  const newNote: Note = {
    id: crypto.randomUUID(),
    content,
    createdAt: Date.now(),
    updatedAt: Date.now()
  };

  paperNote.notes.push(newNote);
  await notesStore.put(paperNote);

  // Increment global count
  let currentCount = await metaStore.get('notes_count') || 0;
  await metaStore.put(currentCount + 1, 'notes_count');

  await tx.done;

  return newNote;
}

export async function updateNoteInPaper(paperId: string, noteId: string, content: string): Promise<void> {
    const db = await initDB();
    const tx = db.transaction('notes', 'readwrite');
    const store = tx.objectStore('notes');

    const paperNote = await store.get(paperId);
    if (!paperNote) throw new Error('Paper not found');

    const noteIndex = paperNote.notes.findIndex(n => n.id === noteId);
    if (noteIndex === -1) throw new Error('Note not found');

    paperNote.notes[noteIndex].content = content;
    paperNote.notes[noteIndex].updatedAt = Date.now();

    await store.put(paperNote);
    await tx.done;
}

export async function deleteNoteFromPaper(paperId: string, noteId: string): Promise<void> {
    const db = await initDB();
    const tx = db.transaction(['notes', 'meta'], 'readwrite');
    const notesStore = tx.objectStore('notes');
    const metaStore = tx.objectStore('meta');

    const paperNote = await notesStore.get(paperId);
    if (!paperNote) return;

    const initialNoteCount = paperNote.notes.length;
    paperNote.notes = paperNote.notes.filter(n => n.id !== noteId);

    if (paperNote.notes.length < initialNoteCount) {
         // Decrement global count
        let currentCount = await metaStore.get('notes_count') || 0;
        if (currentCount > 0) {
            await metaStore.put(currentCount - 1, 'notes_count');
        }

        if (paperNote.notes.length === 0) {
            await notesStore.delete(paperId);
        } else {
            await notesStore.put(paperNote);
        }
    }

    await tx.done;
}

export async function reorderNotesInPaper(paperId: string, newNotes: Note[]): Promise<void> {
    const db = await initDB();
    const tx = db.transaction('notes', 'readwrite');
    const store = tx.objectStore('notes');

    const paperNote = await store.get(paperId);
    if (!paperNote) throw new Error('Paper not found');

    paperNote.notes = newNotes;

    await store.put(paperNote);
    await tx.done;
}


// Export Helper
export async function exportAllData(): Promise<string> {
  const db = await initDB();

  const theme = normalizeTheme(await getSetting('theme')) || 'light';
  const font = normalizeFont(await getSetting('font')) || 'serif';

  const settingKeys = await db.getAllKeys('settings');
  const settingValues = await db.getAll('settings');

  const otherSettings: Record<string, SettingsSchema[keyof SettingsSchema]> = {};

  settingKeys.forEach((key, index) => {
    const k = key as string;
    if (k !== 'theme' && k !== 'font') {
        otherSettings[k] = settingValues[index];
    }
  });

  const allNotes = await db.getAll('notes');
  const metaCount = await db.get('meta', 'notes_count') || 0;

  const exportData = {
      personalization: {
          theme,
          font
      },
      ...otherSettings,
      notes: allNotes,
      agentSessions: await getAllAgentSessions(),
      meta: {
          notes_count: metaCount
      }
  };

  return JSON.stringify(exportData, null, 2);
}

// Import Helper
type StorageBackup = {
  personalization?: { theme?: unknown; font?: unknown };
  notes?: PaperNote[];
  agentSessions?: AgentSessionSnapshot[];
  meta?: unknown;
} & Record<string, unknown>;

function validateSessionBackup(session: AgentSessionSnapshot): void {
  if (!session || typeof session.id !== 'string' || !Number.isFinite(session.updatedAt) ||
      !Array.isArray(session.paperIds) || !session.paperIds.every(id => typeof id === 'string') ||
      !Array.isArray(session.papers) || !session.papers.every(paper =>
        paper && typeof paper.shortId === 'string' && typeof paper.title === 'string' &&
        typeof paper.summary === 'string' && Array.isArray(paper.authors) &&
        paper.authors.every((author: unknown) => typeof author === 'string')) ||
      !Array.isArray(session.messages) || !session.messages.every(message =>
        message && (message.role === 'user' || message.role === 'assistant') && typeof message.content === 'string')) {
    throw new Error('Invalid agent session backup.');
  }
}

export async function importAllData(jsonString: string): Promise<void> {
  try {
    const data = JSON.parse(jsonString) as StorageBackup;
    const { personalization, notes: notesData, agentSessions, meta: _meta, ...otherSettings } = data;
    if (agentSessions !== undefined) {
      if (!Array.isArray(agentSessions)) throw new Error('Invalid agent session backup.');
      agentSessions.forEach(validateSessionBackup);
    }
    const db = await initDB();

    // Transaction for Settings
    const txSettings = db.transaction('settings', 'readwrite');
    const storeSettings = txSettings.objectStore('settings');

    await storeSettings.clear();

    if (personalization) {
        const theme = normalizeTheme(personalization.theme);
        const font = normalizeFont(personalization.font);
        if (theme) {
            await storeSettings.put(theme, 'theme');
        }
        if (font) {
            await storeSettings.put(font, 'font');
        }
    }

    for (const [key, value] of Object.entries(otherSettings)) {
        await storeSettings.put(value as SettingsSchema[keyof SettingsSchema], key);
    }

    await txSettings.done;

    // Transaction for Notes and Meta
    if (Array.isArray(notesData)) {
        const txNotes = db.transaction(['notes', 'meta'], 'readwrite');
        const storeNotes = txNotes.objectStore('notes');
        const storeMeta = txNotes.objectStore('meta');

        await storeNotes.clear();
        await storeMeta.clear();

        let calculatedCount = 0;
        for (const paperNote of notesData) {
            if (paperNote.paperId && Array.isArray(paperNote.notes)) {
                await storeNotes.put(paperNote);
                calculatedCount += paperNote.notes.length;
            }
        }

        // Use imported count if available and matches logic, or recalculate
        // Recalculating is safer to ensure consistency
        await storeMeta.put(calculatedCount, 'notes_count');

        await txNotes.done;
    }

    if (agentSessions !== undefined) {
      const tx = db.transaction('agentSessions', 'readwrite');
      await tx.store.clear();
      for (const snapshot of agentSessions) await tx.store.put(snapshot);
      await tx.done;
    }
  } catch {
    throw new Error('Invalid data format or import failed');
  }
}

export const exportStorageData = exportAllData;
export const importStorageData = importAllData;
