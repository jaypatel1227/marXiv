import type { APIRoute } from 'astro';
import { ARXIV_CACHE_SECONDS, arxivProxyError, fetchArxivFeed, searchParams } from '../../lib/arxiv';

export const GET: APIRoute = async ({ url }) => {
  const q = url.searchParams.get('q')?.trim();
  const start = Number(url.searchParams.get('start') ?? '0');
  const size = Number(url.searchParams.get('max_results') ?? '6');
  if (!q || !Number.isSafeInteger(start) || start < 0 || !Number.isSafeInteger(size) || size < 1) {
    return Response.json({ error: 'A query and valid pagination are required' }, {
      status: 400,
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  try {
    const data = await fetchArxivFeed(searchParams(q, start, Math.min(size, 50), url.searchParams.get('raw') === '1'));
    return Response.json(data, { headers: { 'Cache-Control': `private, max-age=${ARXIV_CACHE_SECONDS}` } });
  } catch (error) {
    return arxivProxyError(error);
  }
};
