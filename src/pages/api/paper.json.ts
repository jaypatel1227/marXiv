import type { APIRoute } from 'astro';
import { getPaperById } from '../../lib/arxiv';

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

export const GET: APIRoute = async ({ url }) => {
  const id = url.searchParams.get('id');
  if (!id) return json({ error: 'Query parameter "id" is required' }, 400);

  const paper = await getPaperById(id);
  return paper ? json(paper, 200) : json({ error: 'Not found' }, 404);
};
