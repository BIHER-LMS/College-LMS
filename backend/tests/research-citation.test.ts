import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  citationVerifierService,
  normalizeDoi,
  buildBibtex,
} from '../src/modules/research/services/citationVerifier';
import { addVerifiedCitationSchema } from '../src/modules/research/research.validation';
import { memoryCache } from '../src/lib/cache';

describe('Research Citation Verifier (Crossref / OpenAlex)', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    memoryCache.clear();
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    memoryCache.clear();
  });

  it('normalizes DOIs and builds valid deterministic BibTeX', () => {
    expect(normalizeDoi('https://doi.org/10.1109/CVPR.2016.90 ')).toBe('10.1109/cvpr.2016.90');
    expect(normalizeDoi('DOI: 10.1000/XYZ')).toBe('10.1000/xyz');

    const bib = buildBibtex({
      doi: '10.1109/cvpr.2016.90',
      title: 'Deep Residual Learning for Image Recognition',
      authors: ['Kaiming He', 'Xiangyu Zhang'],
      venue: 'IEEE Conference on Computer Vision and Pattern Recognition',
      publishedYear: 2016,
      type: 'proceedings-article',
    });

    expect(bib).toContain('@inproceedings{');
    expect(bib).toContain('Kaiming He and Xiangyu Zhang');
    expect(bib).toContain('year = {2016}');
    expect(bib).toContain('doi = {10.1109/cvpr.2016.90}');
  });

  it('parses live Crossref 200 DOI metadata and caches repeated lookups', async () => {
    process.env.ENABLE_TEST_CACHE = 'true';
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        message: {
          DOI: '10.1109/CVPR.2016.90',
          title: ['Deep Residual Learning for Image Recognition'],
          author: [
            { given: 'Kaiming', family: 'He' },
            { given: 'Xiangyu', family: 'Zhang' },
          ],
          'container-title': ['2016 IEEE Conference on Computer Vision and Pattern Recognition (CVPR)'],
          published: { 'date-parts': [[2016, 6]] },
          URL: 'https://doi.org/10.1109/CVPR.2016.90',
          type: 'proceedings-article',
        },
      }),
    });
    global.fetch = mockFetch as any;

    const first = await citationVerifierService.lookupByDoi('https://doi.org/10.1109/CVPR.2016.90');
    const second = await citationVerifierService.lookupByDoi('10.1109/cvpr.2016.90');

    expect(first.providerStatus).toBe('LIVE');
    expect(first.fallbackRecommended).toBe(false);
    expect(first.results).toHaveLength(1);
    expect(first.results[0].sourceProvider).toBe('CROSSREF');
    expect(first.results[0].authors).toEqual(['Kaiming He', 'Xiangyu Zhang']);
    expect(first.results[0].publishedYear).toBe(2016);
    expect(second.results[0].title).toBe('Deep Residual Learning for Image Recognition');
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('falls back to OpenAlex when Crossref returns 404', async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 404, json: async () => ({}) })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          id: 'https://openalex.org/W2194775991',
          doi: 'https://doi.org/10.1109/cvpr.2016.90',
          display_name: 'Deep Residual Learning for Image Recognition',
          publication_year: 2016,
          authorships: [{ author: { display_name: 'Kaiming He' } }],
          primary_location: { source: { display_name: 'CVPR' } },
          abstract_inverted_index: { Residual: [0], learning: [1], framework: [2] },
        }),
      });
    global.fetch = mockFetch as any;

    const res = await citationVerifierService.lookupByDoi('10.1109/cvpr.2016.90');
    expect(res.providerStatus).toBe('LIVE');
    expect(res.results[0].sourceProvider).toBe('OPENALEX');
    expect(res.results[0].abstractSnippet).toBe('Residual learning framework');
  });

  it('signals manual fallback cleanly when both Crossref and OpenAlex fail or time out', async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error('ETIMEDOUT')) as any;

    const res = await citationVerifierService.lookupByDoi('10.1000/unknown-doi');
    expect(res.providerStatus).toBe('UNAVAILABLE');
    expect(res.fallbackRecommended).toBe(true);
    expect(res.results).toEqual([]);
    expect(res.message).toContain('Manual Entry');
  });

  it('validates citation payload strictly with Zod', () => {
    const valid = addVerifiedCitationSchema.safeParse({
      doi: '10.1109/cvpr.2016.90',
      sourceProvider: 'CROSSREF',
      title: 'Deep Residual Learning',
      authors: ['Kaiming He'],
      publishedYear: 2016,
    });
    expect(valid.success).toBe(true);

    const invalid = addVerifiedCitationSchema.safeParse({
      sourceProvider: 'AI_GENERATED',
      title: 'Fake',
      authors: [],
    });
    expect(invalid.success).toBe(false);
  });
});
