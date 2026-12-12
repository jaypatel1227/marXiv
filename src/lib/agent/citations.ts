export interface PaperCitation {
  refId: string;
  paperId: string;
  paperTitle: string;
  anchorId: string;
  sectionHeading: string;
  source: 'html-section' | 'abstract';
  excerpt: string;
}

export class CitationRegistry {
  private readonly references = new Map<string, PaperCitation>();

  issue(citation: Omit<PaperCitation, 'refId'>): string {
    const refId = 'cite:' + citation.paperId + '#' + encodeURIComponent(citation.anchorId);
    this.references.set(refId, { refId, ...citation });
    return refId;
  }

  resolve(refId: string): PaperCitation | undefined {
    const citation = this.references.get(refId);
    return citation && { ...citation };
  }
}

export function extractVerifiedCitations(text: string, registry: CitationRegistry): PaperCitation[] {
  const verified = new Map<string, PaperCitation>();
  for (const [, refId] of text.matchAll(/\[(cite:[^\s\[\]]+)\]/g)) {
    const citation = registry.resolve(refId);
    if (citation) verified.set(refId, citation);
  }
  return [...verified.values()];
}
