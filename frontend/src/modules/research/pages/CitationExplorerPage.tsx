import React, { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  BookMarked,
  Check,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  Plus,
  Search,
  ShieldCheck,
} from 'lucide-react';
import type { AppDispatch } from '../../../store';
import { researchApi } from '../services/researchApi';
import {
  fetchResearchProjects,
  lookupScholarlyCitations,
  type ResearchState,
} from '../store/researchSlice';
import type { VerifiedCitationCandidate } from '../types/research.types';

function resolvePortalBase(pathname: string): string {
  if (pathname.startsWith('/hod')) return '/hod';
  if (pathname.startsWith('/faculty')) return '/faculty';
  return '/student';
}

export const CitationExplorerPage: React.FC = () => {
  const dispatch = useDispatch<AppDispatch>();
  const navigate = useNavigate();
  const location = useLocation();
  const portalBase = resolvePortalBase(location.pathname);

  const research = useSelector((state: { research?: ResearchState }) => state.research);
  const projects = research?.projects ?? [];
  const citationLookup = research?.citationLookup ?? null;
  const lookingUp = research?.lookingUpCitations ?? false;

  const [mode, setMode] = useState<'q' | 'doi'>('q');
  const [query, setQuery] = useState('');
  const [targetProjectId, setTargetProjectId] = useState('');
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [attachedKeys, setAttachedKeys] = useState<Record<string, boolean>>({});
  const [attachingKey, setAttachingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    dispatch(fetchResearchProjects({ scope: 'my' }));
  }, [dispatch]);

  useEffect(() => {
    if (!targetProjectId && projects.length > 0) {
      setTargetProjectId(projects[0].id);
    }
  }, [projects, targetProjectId]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setError(null);
    await dispatch(
      lookupScholarlyCitations(mode === 'doi' ? { doi: query.trim() } : { q: query.trim() }),
    );
  };

  const handleCopyBibtex = async (idx: number, bibtex: string) => {
    await navigator.clipboard.writeText(bibtex);
    setCopiedIdx(idx);
    setTimeout(() => setCopiedIdx(null), 1800);
  };

  const handleExportAllBib = () => {
    const results = citationLookup?.results || [];
    if (results.length === 0) return;
    const content = results.map((r) => r.bibtex).join('\n\n');
    const blob = new Blob([content], { type: 'application/x-bibtex;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'verified_references.bib';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const handleAttach = async (cand: VerifiedCitationCandidate, key: string) => {
    if (!targetProjectId) {
      setError('Create or select a target research project first.');
      return;
    }
    setAttachingKey(key);
    setError(null);
    try {
      await researchApi.addCitation(targetProjectId, {
        doi: cand.doi,
        sourceProvider: cand.sourceProvider,
        title: cand.title,
        authors: cand.authors,
        venue: cand.venue,
        publishedYear: cand.publishedYear,
        sourceUrl: cand.sourceUrl,
        verifiedMetadata: cand.verifiedMetadata,
        bibtex: cand.bibtex,
      });
      setAttachedKeys((prev) => ({ ...prev, [key]: true }));
    } catch (err: any) {
      setError(err?.message || 'Failed to attach citation to project');
    } finally {
      setAttachingKey(null);
    }
  };

  const results = citationLookup?.results || [];

  return (
    <div className="mx-auto max-w-[1320px] p-4 sm:p-6 space-y-6 text-on-surface">
      <div className="bg-surface-container-lowest border border-outline-variant/40 rounded-2xl p-6 space-y-4 shadow-2xs">
        <button
          type="button"
          onClick={() => navigate(`${portalBase}/research`)}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Research Projects
        </button>

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary text-on-primary flex items-center justify-center">
              <BookMarked className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-headline-md text-on-surface">
                Verified Citation Explorer
              </h1>
              <p className="text-body-sm text-on-surface-variant">
                Live Crossref &amp; OpenAlex metadata lookup with deterministic BibTeX export (zero AI-fabricated DOIs).
              </p>
            </div>
          </div>

          {results.length > 0 && (
            <button
              type="button"
              onClick={handleExportAllBib}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-outline-variant bg-white text-xs font-semibold hover:bg-surface-container-low"
            >
              <Download className="w-4 h-4 text-primary" />
              Export .bib ({results.length})
            </button>
          )}
        </div>

        <form onSubmit={handleSearch} className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-2">
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value as 'q' | 'doi')}
            className="md:col-span-2 rounded-xl border border-outline-variant bg-white px-3 py-2.5 text-xs font-semibold"
          >
            <option value="q">Keyword / Title</option>
            <option value="doi">Exact DOI</option>
          </select>

          <div className="md:col-span-6 relative">
            <Search className="w-4 h-4 text-on-surface-variant absolute left-3.5 top-3" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                mode === 'doi'
                  ? 'e.g. 10.1109/CVPR.2016.90'
                  : 'e.g. Attention Is All You Need OR ResNet Deep Residual Learning'
              }
              className="w-full rounded-xl border border-outline-variant bg-white pl-10 pr-3 py-2.5 text-sm"
            />
          </div>

          <select
            value={targetProjectId}
            onChange={(e) => setTargetProjectId(e.target.value)}
            aria-label="Target project for attachment"
            className="md:col-span-2 rounded-xl border border-outline-variant bg-white px-3 py-2.5 text-xs"
          >
            {projects.length === 0 ? (
              <option value="">No project selected</option>
            ) : (
              projects.map((p) => (
                <option key={p.id} value={p.id}>
                  Attach to: {p.title}
                </option>
              ))
            )}
          </select>

          <button
            type="submit"
            disabled={lookingUp}
            className="md:col-span-2 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container disabled:opacity-60"
          >
            {lookingUp ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            Search Registry
          </button>
        </form>
      </div>

      {error && (
        <div className="rounded-xl border border-error/30 bg-error-container px-4 py-3 text-xs text-on-error-container">
          {error}
        </div>
      )}

      {citationLookup?.message && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          {citationLookup.message}
        </div>
      )}

      <div className="space-y-4">
        {results.map((cand, idx) => {
          const key = cand.doi || `res-${idx}`;
          const attached = attachedKeys[key];
          return (
            <div
              key={key}
              className="bg-surface-container-lowest border border-outline-variant/50 rounded-2xl p-5 space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1.5 flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-semibold">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      {cand.sourceProvider}
                    </span>
                    {cand.publishedYear && (
                      <span className="text-xs font-semibold text-on-surface-variant bg-surface-container-low px-2 py-0.5 rounded">
                        {cand.publishedYear}
                      </span>
                    )}
                    {cand.doi && (
                      <span className="text-xs font-mono text-on-surface-variant">
                        DOI: {cand.doi}
                      </span>
                    )}
                  </div>
                  <h3 className="font-headline-sm text-on-surface">{cand.title}</h3>
                  <p className="text-body-sm text-on-surface-variant">
                    {cand.authors.join(', ')}
                    {cand.venue ? ` · ${cand.venue}` : ''}
                  </p>
                  {cand.abstractSnippet && (
                    <p className="text-xs text-on-surface-variant line-clamp-3 pt-1">
                      {cand.abstractSnippet}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {cand.sourceUrl && (
                    <a
                      href={cand.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-outline-variant text-xs font-semibold text-on-surface hover:bg-surface-container-low"
                    >
                      Source
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => handleCopyBibtex(idx, cand.bibtex)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-outline-variant text-xs font-semibold text-on-surface hover:bg-surface-container-low"
                  >
                    {copiedIdx === idx ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        Copied BibTeX
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Copy BibTeX
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={attached || attachingKey === key || !targetProjectId}
                    onClick={() => handleAttach(cand, key)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container disabled:opacity-60"
                  >
                    {attachingKey === key ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : attached ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Plus className="w-3.5 h-3.5" />
                    )}
                    {attached ? 'Attached' : 'Attach to Project'}
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
