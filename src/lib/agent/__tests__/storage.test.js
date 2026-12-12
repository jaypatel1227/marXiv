import 'fake-indexeddb/auto';
import { expect, test } from 'bun:test';
import { openDB } from 'idb';
import { IndexedDBAgentSessionStore } from '../index';
import { exportAllData, getNotesByPaperId, getSetting, importAllData, initDB } from '../../storage';
import { firstPaper, secondPaper } from './fixtures';

const session = (id, updatedAt, papers) => ({
  id, updatedAt, papers, paperIds: papers.map(paper => paper.shortId), messages: [
    { role: 'user', content: 'Question' }, { role: 'assistant', content: 'Answer' },
  ],
});

test('v3 upgrade preserves settings and notes, and v4 indexes sort and query multiple papers', async () => {
  const v3 = await openDB('marxiv-db', 3, {
    upgrade(db) {
      db.createObjectStore('settings');
      db.createObjectStore('notes', { keyPath: 'paperId' });
      db.createObjectStore('meta');
    },
  });
  await v3.put('settings', 'swiss', 'theme');
  await v3.put('settings', [firstPaper.shortId], 'readPapers');
  await v3.put('notes', { paperId: firstPaper.shortId, paperTitle: firstPaper.title, notes: [] });
  v3.close();
  expect((await initDB()).version).toBe(4);
  expect(await getSetting('theme')).toBe('swiss');
  expect(await getSetting('readPapers')).toEqual([firstPaper.shortId]);
  expect(await getNotesByPaperId(firstPaper.shortId)).toMatchObject({ paperTitle: firstPaper.title });
  const backup = JSON.parse(await exportAllData());
  expect(backup.personalization).toEqual({ theme: 'light', font: 'serif' });
  expect(backup.readPapers).toEqual([firstPaper.shortId]);
  const store = new IndexedDBAgentSessionStore();
  const older = session('old', 1, [firstPaper]);
  const newer = session('new', 2, [firstPaper, secondPaper]);
  await store.save(older);
  await store.save(newer);
  expect(await store.get('new')).toEqual(newer);
  expect(await store.list()).toEqual([newer, older]);
  expect(await store.list(secondPaper.shortId)).toEqual([newer]);
  await store.delete('old');
  expect(await store.get('old')).toBeUndefined();
});

test('v4 backup round-trips sessions and legacy backup does not remove the new store', async () => {
  const store = new IndexedDBAgentSessionStore();
  const saved = session('new', 2, [firstPaper, secondPaper]);
  await store.save(saved);
  const exported = await exportAllData();
  expect(JSON.parse(exported).agentSessions).toContainEqual(saved);
  await store.delete(saved.id);
  await importAllData(exported);
  expect(await store.get(saved.id)).toEqual(saved);
  await importAllData(JSON.stringify({ personalization: { theme: 'research', font: 'editorial' }, notes: [] }));
  expect(await getSetting('theme')).toBe('dark');
  expect(await getSetting('font')).toBe('serif');
  expect(await store.get(saved.id)).toEqual(saved);
  await expect(importAllData(JSON.stringify({ agentSessions: [{}] }))).rejects.toThrow('Invalid data format');
  expect(await store.get(saved.id)).toEqual(saved);
  await importAllData(JSON.stringify({ agentSessions: [] }));
  expect(await store.list()).toEqual([]);
});
