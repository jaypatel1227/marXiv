import type { APIRoute } from 'astro';
import { getPaperById } from '../../lib/arxiv';

// Stateless lookup: public arXiv identifiers only, no personal state.
export const GET: APIRoute = async ({ url }) => {
  const id = url.searchParams.get('id') || '';
  if (!/^(?:\d{4}\.\d{4,5}|[a-z.-]+\/\d{7})(?:v\d+)?$/i.test(id)) {
    return Response.json({ error: 'A valid arXiv paper ID is required.' }, { status: 400 });
  }
  const paper = await getPaperById(id);
  return paper ? Response.json(paper) : Response.json({ error: 'Paper not found.' }, { status: 404 });
};
