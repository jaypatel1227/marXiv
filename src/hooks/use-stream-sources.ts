import { useCallback, useEffect, useState } from 'react';
import { getSetting, setSetting, type StreamMatch, type StreamSource } from '../lib/storage';
import { sourceKey } from '../lib/stream';

const EVENT = 'marxiv-stream-update';
let cache: StreamSource[] | undefined;
let matchCache: StreamMatch = 'any';

export function useStreamSources() {
  const [sources, setSources] = useState<StreamSource[] | undefined>(cache);
  const [match, setMatch] = useState<StreamMatch>(matchCache);

  useEffect(() => {
    let alive = true;
    const sync = async () => {
      if (!cache) {
        matchCache = (await getSetting('streamMatch')) ?? 'any';
        cache = (await getSetting('streamSources')) ?? [];
      }
      if (alive) { setSources(cache); setMatch(matchCache); }
    };
    sync();
    window.addEventListener(EVENT, sync);
    return () => { alive = false; window.removeEventListener(EVENT, sync); };
  }, []);

  const save = useCallback(async (next: StreamSource[], nextMatch: StreamMatch = matchCache) => {
    cache = next;
    matchCache = nextMatch;
    setSources(next);
    setMatch(nextMatch);
    window.dispatchEvent(new CustomEvent(EVENT));
    await setSetting('streamSources', next);
    await setSetting('streamMatch', nextMatch);
  }, []);

  const has = useCallback((s: Pick<StreamSource, 'kind' | 'value'>) => Boolean(sources?.some((x) => sourceKey(x) === sourceKey(s))), [sources]);

  const toggle = useCallback(async (s: Pick<StreamSource, 'kind' | 'value'>) => {
    const list = cache ?? [];
    const key = sourceKey(s);
    await save(list.some((x) => sourceKey(x) === key) ? list.filter((x) => sourceKey(x) !== key) : [...list, { ...s, addedAt: Date.now() }]);
  }, [save]);

  return { sources, match, loaded: sources !== undefined, save, has, toggle };
}
