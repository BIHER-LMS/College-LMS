import { memoryCache } from '../../../lib/cache';
import { logger } from '../../../utils/logger';
import type { CitationProvider } from '../research.validation';

export interface VerifiedCitationCandidate {
  doi: string | null;
  sourceProvider: Extract<CitationProvider, 'CROSSREF' | 'OPENALEX'>;
  title: string;
  authors: string[];
  venue: string | null;
  publishedYear: number | null;
  sourceUrl: string | null;
  abstractSnippet: string | null;
  bibtex: string;
  verifiedMetadata: Record<string, unknown>;
}

export interface CitationLookupResponse {
  query: { doi?: string; q?: string };
  results: VerifiedCitationCandidate[];
  providerStatus: 'LIVE' | 'UNAVAILABLE' | 'NOT_FOUND';
  fallbackRecommended: boolean;
  message?: string;
}

const LOOKUP_TIMEOUT_MS = 5000;
const CACHE_TTL_SECONDS = 3600; // 1 hour per spec

export function normalizeDoi(raw: string): string {
  return raw
    .trim()
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, '')
    .replace(/^doi:\s*/i, '')
    .trim()
    .toLowerCase();
}

function buildPoliteHeaders(): Record<string, string> {
  const mailto = process.env.CROSSREF_MAILTO?.trim();
  const ua = mailto
    ? `AuraAcademia/1.0 (mailto:${mailto})`
    : 'AuraAcademia/1.0 (Academic Research Workspace)';
  return {
    Accept: 'application/json',
    'User-Agent': ua,
  };
}

function sanitizeBibtexField(val: string): string {
  return val.replace(/[{}]/g, '').replace(/\s+/g, ' ').trim();
}

export function buildBibtex(entry: {
  doi?: string | null;
  title: string;
  authors: string[];
  venue?: string | null;
  publishedYear?: number | null;
  sourceUrl?: string | null;
  type?: string;
}): string {
  const firstAuthorSurname =
    (entry.authors[0] || 'Author')
      .split(/[\s,]+/)
      .filter(Boolean)
      .slice(-1)[0]
      ?.replace(/[^a-zA-Z0-9]/g, '') || 'Author';
  const year = entry.publishedYear || new Date().getUTCFullYear();
  const firstWord =
    entry.title
      .split(/\s+/)
      .find((w) => w.replace(/[^a-zA-Z0-9]/g, '').length > 2)
      ?.replace(/[^a-zA-Z0-9]/g, '') || 'Work';
  const citeKey = `${firstAuthorSurname}${year}${firstWord}`.toLowerCase();

  const bibType =
    entry.type === 'proceedings-article' || entry.type === 'conference'
      ? 'inproceedings'
      : entry.venue
      ? 'article'
      : 'misc';

  const lines = [
    `@${bibType}{${citeKey},`,
    `  author = {${entry.authors.map(sanitizeBibtexField).join(' and ')}},`,
    `  title = {${sanitizeBibtexField(entry.title)}},`,
  ];

  if (entry.venue) {
    const field = bibType === 'inproceedings' ? 'booktitle' : 'journal';
    lines.push(`  ${field} = {${sanitizeBibtexField(entry.venue)}},`);
  }
  if (entry.publishedYear) {
    lines.push(`  year = {${entry.publishedYear}},`);
  }
  if (entry.doi) {
    lines.push(`  doi = {${sanitizeBibtexField(entry.doi)}},`);
  }
  if (entry.sourceUrl) {
    lines.push(`  url = {${sanitizeBibtexField(entry.sourceUrl)}},`);
  }
  lines.push('}');
  return lines.join('\n');
}

function reconstructOpenAlexAbstract(inverted?: Record<string, number[]> | null): string | null {
  if (!inverted || typeof inverted !== 'object') return null;
  const words: Array<{ pos: number; word: string }> = [];
  for (const [word, positions] of Object.entries(inverted)) {
    if (!Array.isArray(positions)) continue;
    for (const pos of positions) {
      if (typeof pos === 'number') {
        words.push({ pos, word });
      }
    }
  }
  if (words.length === 0) return null;
  words.sort((a, b) => a.pos - b.pos);
  return words.map((w) => w.word).join(' ').slice(0, 1200);
}

function stripJatsXml(text?: string | null): string | null {
  if (!text) return null;
  const cleaned = text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  return cleaned ? cleaned.slice(0, 1200) : null;
}

function mapCrossrefItem(item: any): VerifiedCitationCandidate | null {
  const titleArr = Array.isArray(item?.title) ? item.title : [];
  const title = (titleArr[0] || item?.title || '').toString().trim();
  if (!title) return null;

  const rawAuthors = Array.isArray(item?.author) ? item.author : [];
  const authors = rawAuthors
    .map((a: any) => [a?.given, a?.family].filter(Boolean).join(' ').trim() || a?.name)
    .filter((n: unknown): n is string => typeof n === 'string' && n.length > 0);
  const safeAuthors = authors.length > 0 ? authors : ['Unknown Author'];

  const doi = typeof item?.DOI === 'string' ? normalizeDoi(item.DOI) : null;
  const containerArr = Array.isArray(item?.['container-title']) ? item['container-title'] : [];
  const venue = (containerArr[0] || item?.publisher || null) as string | null;

  const dateParts =
    item?.published?.['date-parts']?.[0] ||
    item?.['published-print']?.['date-parts']?.[0] ||
    item?.['published-online']?.['date-parts']?.[0] ||
    item?.created?.['date-parts']?.[0];
  const publishedYear =
    Array.isArray(dateParts) && typeof dateParts[0] === 'number' ? dateParts[0] : null;

  const sourceUrl =
    (typeof item?.URL === 'string' && item.URL) ||
    (doi ? `https://doi.org/${doi}` : null);

  const bibtex = buildBibtex({
    doi,
    title,
    authors: safeAuthors,
    venue,
    publishedYear,
    sourceUrl,
    type: item?.type,
  });

  return {
    doi,
    sourceProvider: 'CROSSREF',
    title,
    authors: safeAuthors,
    venue: venue ? String(venue).slice(0, 255) : null,
    publishedYear,
    sourceUrl,
    abstractSnippet: stripJatsXml(item?.abstract),
    bibtex,
    verifiedMetadata: {
      provider: 'CROSSREF',
      type: item?.type ?? null,
      publisher: item?.publisher ?? null,
      volume: item?.volume ?? null,
      issue: item?.issue ?? null,
      page: item?.page ?? null,
      isReferencedByCount: item?.['is-referenced-by-count'] ?? null,
      fetchedAt: new Date().toISOString(),
    },
  };
}

function mapOpenAlexWork(work: any): VerifiedCitationCandidate | null {
  const title = (work?.display_name || work?.title || '').toString().trim();
  if (!title) return null;

  const rawAuthorships = Array.isArray(work?.authorships) ? work.authorships : [];
  const authors = rawAuthorships
    .map((a: any) => a?.author?.display_name)
    .filter((n: unknown): n is string => typeof n === 'string' && n.length > 0);
  const safeAuthors = authors.length > 0 ? authors : ['Unknown Author'];

  const rawDoi = typeof work?.doi === 'string' ? work.doi : null;
  const doi = rawDoi ? normalizeDoi(rawDoi) : null;
  const venue =
    (work?.primary_location?.source?.display_name as string | undefined) ||
    (work?.host_venue?.display_name as string | undefined) ||
    null;
  const publishedYear = typeof work?.publication_year === 'number' ? work.publication_year : null;
  const sourceUrl =
    (doi ? `https://doi.org/${doi}` : null) ||
    (typeof work?.id === 'string' ? work.id : null);

  const bibtex = buildBibtex({
    doi,
    title,
    authors: safeAuthors,
    venue,
    publishedYear,
    sourceUrl,
    type: work?.type,
  });

  return {
    doi,
    sourceProvider: 'OPENALEX',
    title,
    authors: safeAuthors,
    venue: venue ? String(venue).slice(0, 255) : null,
    publishedYear,
    sourceUrl,
    abstractSnippet: reconstructOpenAlexAbstract(work?.abstract_inverted_index),
    bibtex,
    verifiedMetadata: {
      provider: 'OPENALEX',
      openAlexId: work?.id ?? null,
      type: work?.type ?? null,
      citedByCount: work?.cited_by_count ?? null,
      isOa: work?.open_access?.is_oa ?? null,
      oaUrl: work?.open_access?.oa_url ?? null,
      fetchedAt: new Date().toISOString(),
    },
  };
}

async function fetchWithTimeout(url: string): Promise<globalThis.Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('Scholarly API timeout')), LOOKUP_TIMEOUT_MS);
  try {
    return await fetch(url, {
      method: 'GET',
      headers: buildPoliteHeaders(),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

export class CitationVerifierService {
  async lookupByDoi(rawDoi: string): Promise<CitationLookupResponse> {
    const normDoi = normalizeDoi(rawDoi);
    if (!normDoi) {
      return {
        query: { doi: rawDoi },
        results: [],
        providerStatus: 'NOT_FOUND',
        fallbackRecommended: true,
        message: 'DOI cannot be empty. Provide a valid DOI or enter citation details manually.',
      };
    }

    const cacheKey = `res:doi:${normDoi}`;
    return memoryCache.getOrSet(
      cacheKey,
      async (): Promise<CitationLookupResponse> => {
        let hadNetworkError = false;

        // 1. Primary: Crossref REST API
        try {
          const res = await fetchWithTimeout(
            `https://api.crossref.org/works/${encodeURIComponent(normDoi)}`,
          );
          if (res.ok) {
            const payload: any = await res.json();
            const mapped = mapCrossrefItem(payload?.message);
            if (mapped) {
              return {
                query: { doi: normDoi },
                results: [mapped],
                providerStatus: 'LIVE',
                fallbackRecommended: false,
              };
            }
          } else if (res.status >= 500 || res.status === 429) {
            hadNetworkError = true;
          }
        } catch (err) {
          hadNetworkError = true;
          logger.warn('Crossref DOI lookup failed, falling back to OpenAlex', {
            doi: normDoi,
            error: err instanceof Error ? err.message : String(err),
          });
        }

        // 2. Secondary: OpenAlex REST API
        try {
          const oaRes = await fetchWithTimeout(
            `https://api.openalex.org/works/https://doi.org/${encodeURIComponent(normDoi)}`,
          );
          if (oaRes.ok) {
            const work: any = await oaRes.json();
            const mapped = mapOpenAlexWork(work);
            if (mapped) {
              return {
                query: { doi: normDoi },
                results: [mapped],
                providerStatus: 'LIVE',
                fallbackRecommended: false,
              };
            }
          } else if (oaRes.status >= 500 || oaRes.status === 429) {
            hadNetworkError = true;
          }
        } catch (err) {
          hadNetworkError = true;
          logger.warn('OpenAlex DOI lookup failed', {
            doi: normDoi,
            error: err instanceof Error ? err.message : String(err),
          });
        }

        return {
          query: { doi: normDoi },
          results: [],
          providerStatus: hadNetworkError ? 'UNAVAILABLE' : 'NOT_FOUND',
          fallbackRecommended: true,
          message: hadNetworkError
            ? 'Crossref/OpenAlex API timed out or is unreachable. You may record this citation as Manual Entry (Unverified External DOI).'
            : `No Crossref or OpenAlex record found for DOI "${normDoi}". You may enter it as Manual Entry.`,
        };
      },
      CACHE_TTL_SECONDS,
    );
  }

  async searchWorks(rawQuery: string): Promise<CitationLookupResponse> {
    const cleanQuery = rawQuery.trim();
    if (!cleanQuery) {
      return {
        query: { q: rawQuery },
        results: [],
        providerStatus: 'NOT_FOUND',
        fallbackRecommended: true,
        message: 'Search query cannot be empty.',
      };
    }

    const normKey = cleanQuery.toLowerCase().replace(/\s+/g, ' ');
    const cacheKey = `res:q:${normKey}`;

    return memoryCache.getOrSet(
      cacheKey,
      async (): Promise<CitationLookupResponse> => {
        let hadNetworkError = false;
        const results: VerifiedCitationCandidate[] = [];

        // 1. Primary keyword search: OpenAlex (rich abstracts + fast)
        try {
          const oaRes = await fetchWithTimeout(
            `https://api.openalex.org/works?search=${encodeURIComponent(cleanQuery)}&per-page=8`,
          );
          if (oaRes.ok) {
            const payload: any = await oaRes.json();
            const works = Array.isArray(payload?.results) ? payload.results : [];
            for (const w of works) {
              const mapped = mapOpenAlexWork(w);
              if (mapped) results.push(mapped);
            }
          } else if (oaRes.status >= 500 || oaRes.status === 429) {
            hadNetworkError = true;
          }
        } catch (err) {
          hadNetworkError = true;
          logger.warn('OpenAlex keyword search failed', {
            query: cleanQuery,
            error: err instanceof Error ? err.message : String(err),
          });
        }

        // 2. Fallback/supplement: Crossref keyword search if OpenAlex returned empty
        if (results.length === 0) {
          try {
            const crRes = await fetchWithTimeout(
              `https://api.crossref.org/works?query=${encodeURIComponent(cleanQuery)}&rows=6`,
            );
            if (crRes.ok) {
              const payload: any = await crRes.json();
              const items = Array.isArray(payload?.message?.items) ? payload.message.items : [];
              for (const item of items) {
                const mapped = mapCrossrefItem(item);
                if (mapped) results.push(mapped);
              }
            } else if (crRes.status >= 500 || crRes.status === 429) {
              hadNetworkError = true;
            }
          } catch (err) {
            hadNetworkError = true;
            logger.warn('Crossref keyword search failed', {
              query: cleanQuery,
              error: err instanceof Error ? err.message : String(err),
            });
          }
        }

        if (results.length > 0) {
          return {
            query: { q: cleanQuery },
            results,
            providerStatus: 'LIVE',
            fallbackRecommended: false,
          };
        }

        return {
          query: { q: cleanQuery },
          results: [],
          providerStatus: hadNetworkError ? 'UNAVAILABLE' : 'NOT_FOUND',
          fallbackRecommended: true,
          message: hadNetworkError
            ? 'Scholarly lookup services timed out or are unavailable. You can add verified metadata manually.'
            : `No verified works matched "${cleanQuery}". Try a DOI or add a manual citation.`,
        };
      },
      CACHE_TTL_SECONDS,
    );
  }
}

export const citationVerifierService = new CitationVerifierService();
