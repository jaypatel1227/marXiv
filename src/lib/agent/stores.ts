import { normalizeArxivId } from '../arxiv';
import {
  deleteAgentSession, getAgentSession, getAllAgentSessions, getAgentSessionsByPaperId, saveAgentSession,
} from '../storage';
import type { AgentSessionSnapshot, AgentSessionStore } from './types';

export class MemoryAgentSessionStore implements AgentSessionStore {
  private readonly snapshots = new Map<string, AgentSessionSnapshot>();

  async get(id: string): Promise<AgentSessionSnapshot | undefined> {
    return structuredClone(this.snapshots.get(id));
  }

  async list(paperId?: string): Promise<AgentSessionSnapshot[]> {
    const id = paperId === undefined ? undefined : normalizeArxivId(paperId);
    const matching = [...this.snapshots.values()].filter(snapshot => id === undefined || (id && snapshot.paperIds.includes(id)));
    return structuredClone(matching.sort((left, right) => right.updatedAt - left.updatedAt));
  }

  async save(snapshot: AgentSessionSnapshot): Promise<void> {
    this.snapshots.set(snapshot.id, structuredClone(snapshot));
  }

  async delete(id: string): Promise<void> {
    this.snapshots.delete(id);
  }
}

export class IndexedDBAgentSessionStore implements AgentSessionStore {
  get = getAgentSession;
  save = saveAgentSession;
  delete = deleteAgentSession;

  list(paperId?: string): Promise<AgentSessionSnapshot[]> {
    if (paperId === undefined) return getAllAgentSessions();
    const id = normalizeArxivId(paperId);
    return id ? getAgentSessionsByPaperId(id) : Promise.resolve([]);
  }
}
