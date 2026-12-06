import { useEffect, useState } from 'react';
import { getPaperHtml, type PaperHtml } from '../lib/arxiv';

export function usePaperHtml(shortId: string | undefined) {
  const [state, setState] = useState<{ id?: string; html: PaperHtml | null; loading: boolean }>({ html: null, loading: false });

  useEffect(() => {
    if (!shortId) return;
    let cancelled = false;
    setState({ id: shortId, html: null, loading: true });
    getPaperHtml(shortId).then((html) => { if (!cancelled) setState({ id: shortId, html, loading: false }); });
    return () => { cancelled = true; };
  }, [shortId]);

  return state.id === shortId ? state : { html: null, loading: Boolean(shortId) };
}
