import React, { useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  Copy,
  ExternalLink,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { CitationProvider, ResearchCitation } from '../types/research.types';

interface VerifiedCitationCardProps {
  citation: ResearchCitation;
  canDelete?: boolean;
  onDelete?: (citationId: string) => Promise<void>;
}

const PROVIDER_META: Record<
  CitationProvider,
  { label: string; className: string; isVerified: boolean }
> = {
  CROSSREF: {
    label: 'Crossref Verified',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    isVerified: true,
  },
  OPENALEX: {
    label: 'OpenAlex Verified',
    className: 'bg-sky-50 text-sky-700 border-sky-200',
    isVerified: true,
  },
  MANUAL_VERIFIED: {
    label: 'Unverified External DOI — Manual Entry',
    className: 'bg-amber-50 text-amber-800 border-amber-200',
    isVerified: false,
  },
};

export const VerifiedCitationCard: React.FC<VerifiedCitationCardProps> = ({
  citation,
  canDelete = false,
  onDelete,
}) => {
  const [showBibtex, setShowBibtex] = useState(false);
  const [copied, setCopied] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const badge = PROVIDER_META[citation.sourceProvider] || PROVIDER_META.MANUAL_VERIFIED;

  const handleCopyBibtex = async () => {
    if (!citation.bibtex) return;
    await navigator.clipboard.writeText(citation.bibtex);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDelete = async () => {
    if (!onDelete) return;
    setDeleting(true);
    try {
      await onDelete(citation.id);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="bg-surface-container-lowest border border-outline-variant/50 rounded-2xl p-4 space-y-2.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${badge.className}`}
        >
          {badge.isVerified ? (
            <ShieldCheck className="w-3.5 h-3.5" />
          ) : (
            <AlertTriangle className="w-3.5 h-3.5" />
          )}
          {badge.label}
        </span>

        <div className="flex items-center gap-2">
          {citation.publishedYear && (
            <span className="text-xs font-semibold text-on-surface-variant bg-surface-container-low px-2 py-0.5 rounded">
              {citation.publishedYear}
            </span>
          )}
          {canDelete && onDelete && (
            <button
              type="button"
              disabled={deleting}
              onClick={handleDelete}
              className="p-1.5 rounded-lg text-on-surface-variant hover:text-error hover:bg-error-container/40 transition-colors"
              aria-label="Remove citation"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      <h4 className="font-semibold text-on-surface text-base leading-snug">{citation.title}</h4>

      <p className="text-body-sm text-on-surface-variant">
        {citation.authors.join(', ')}
        {citation.venue ? ` · ${citation.venue}` : ''}
      </p>

      <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
        {citation.doi && (
          <span className="font-mono text-on-surface-variant bg-surface-container-low px-2 py-0.5 rounded">
            DOI: {citation.doi}
          </span>
        )}
        {citation.sourceUrl && (
          <a
            href={citation.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-primary font-semibold hover:underline"
          >
            Open Source
            <ExternalLink className="w-3 h-3" />
          </a>
        )}
        {citation.bibtex && (
          <>
            <button
              type="button"
              onClick={() => setShowBibtex((v) => !v)}
              className="inline-flex items-center gap-1 text-on-surface-variant hover:text-primary font-medium"
            >
              <BookOpen className="w-3.5 h-3.5" />
              {showBibtex ? 'Hide BibTeX' : 'View BibTeX'}
            </button>
            <button
              type="button"
              onClick={handleCopyBibtex}
              className="inline-flex items-center gap-1 text-primary font-semibold hover:underline"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  Copied BibTeX
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copy BibTeX
                </>
              )}
            </button>
          </>
        )}
      </div>

      {showBibtex && citation.bibtex && (
        <pre className="rounded-xl bg-inverse-surface text-inverse-on-surface p-3 text-[11px] font-mono overflow-x-auto leading-relaxed">
          {citation.bibtex}
        </pre>
      )}
    </div>
  );
};
