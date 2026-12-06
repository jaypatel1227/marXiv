import type { APIRoute } from 'astro';
import { searchPapers } from '../../lib/arxiv';

export const GET: APIRoute = async ({ request }) => {
  const url = new URL(request.url);
  const q = url.searchParams.get('q') || '';
  const start = parseInt(url.searchParams.get('start') || '0');
  const max_results = parseInt(url.searchParams.get('max_results') || '6');

  if (!q) {
    return new Response(JSON.stringify({ error: 'Query parameter "q" is required' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  try {
    const data = await searchPapers(q, start, Math.min(max_results, 50), url.searchParams.get('raw') === '1');
    if (data.upstreamStatus) {
      return new Response(JSON.stringify({ error: 'arXiv is unavailable', upstreamStatus: data.upstreamStatus }), {
        status: 503,
        headers: { 'Content-Type': 'application/json', 'Retry-After': '5' },
      });
    }
    return new Response(JSON.stringify(data), {
      status: 200,
      // Browser-only cache: repeat queries skip arXiv without any shared (CDN) copy of the query.
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, max-age=300' },
    });
  } catch (error) {
    return new Response(JSON.stringify({ error: 'Internal Server Error' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};
