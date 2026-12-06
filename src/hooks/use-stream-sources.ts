import { useCallback, useEffect, useState } from 'react';
import { getSetting, setSetting, type StreamSource } from '../lib/storage';
import { sourceKey } from '../lib/stream';

const EVENT = 'marxiv-stream-update';
let cache: StreamSource[] | undefined;

export function useStreamSources() {
  const [sources, setSources] = useState<StreamSource[] | undefined>(cache);

  useEffect(() => {
    let alive = true;
    const sync = async () => {
      if (!cache) cache = (await getSetting('streamSources')) ?? [];
      if (alive) setSources(cache);
    };
    sync();
    window.addEventListener(EVENT, sync);
    return () => { alive = false; window.removeEventListener(EVENT, sync); };
  }, []);

  const save = useCallback(async (next: StreamSource[]) => {
    cache = next;
    setSources(next);
    window.dispatchEvent(new CustomEvent(EVENT));
    await setSetting('streamSources', next);
  }, []);

  const has = useCallback((s: Pick<StreamSource, 'kind' | 'value'>) => Boolean(sources?.some((x) => sourceKey(x) === sourceKey(s))), [sources]);

  const toggle = useCallback(async (s: Pick<StreamSource, 'kind' | 'value'>) => {
    const list = cache ?? [];
    const key = sourceKey(s);
    await save(list.some((x) => sourceKey(x) === key) ? list.filter((x) => sourceKey(x) !== key) : [...list, { ...s, addedAt: Date.now() }]);
  }, [save]);

  return { sources, loaded: sources !== undefined, save, has, toggle };
}
