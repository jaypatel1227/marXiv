import type { APIRoute } from 'astro';
import { ARXIV_CACHE_SECONDS, arxivProxyError, fetchArxivFeed } from '../../lib/arxiv';

export const GET: APIRoute = async ({ url }) => {
  const id = url.searchParams.get('id');
  if (!id) return Response.json({ error: 'Query parameter "id" is required' }, {
    status: 400, headers: { 'Cache-Control': 'no-store' },
  });

  try {
    const { entries } = await fetchArxivFeed(new URLSearchParams({ id_list: id }));
    const headers = { 'Cache-Control': `private, max-age=${ARXIV_CACHE_SECONDS}` };
    return entries.length ? Response.json(entries[0], { headers }) : Response.json({ error: 'Not found' }, { status: 404, headers });
  } catch (error) {
    return arxivProxyError(error);
  }
};
