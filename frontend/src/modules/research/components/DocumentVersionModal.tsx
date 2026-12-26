import React, { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileText,
  History,
  Loader2,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import { downloadFileWithGuaranteedName } from '../../../utils/fileDownload';
import type { ResearchDocument } from '../types/research.types';

interface DocumentVersionModalProps {
  document: ResearchDocument | null;
  canEdit: boolean;
  onClose: () => void;
  onUploadVersion: (
    documentId: string,
    payload: { changelog?: string; file: File },
  ) => Promise<void>;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function buildDownloadFilename(docTitle: string, versionNumber: number, fileUrl: string): string {
  const cleanTitle = docTitle.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'document';
  const urlPath = fileUrl.split('?')[0] || '';
  const match = urlPath.match(/\.[a-zA-Z0-9]+$/);
  const ext = match ? match[0] : '.pdf';
  return `${cleanTitle}_v${versionNumber}${ext}`;
}

export const DocumentVersionModal: React.FC<DocumentVersionModalProps> = ({
  document,
  canEdit,
  onClose,
  onUploadVersion,
}) => {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [changelog, setChangelog] = useState('');
  const [uploading, setUploading] = useState(false);
  const [copiedHashId, setCopiedHashId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!document) return null;

  const handleCopyHash = async (id: string, checksum: string) => {
    await navigator.clipboard.writeText(checksum);
    setCopiedHashId(id);
    setTimeout(() => setCopiedHashId(null), 1800);
  };

  const handleDownload = async (versionId: string, versionNumber: number, fileUrl: string) => {
    setDownloadingId(versionId);
    try {
      const filename = buildDownloadFilename(document.title, versionNumber, fileUrl);
      await downloadFileWithGuaranteedName(fileUrl, filename);
    } finally {
      setDownloadingId(null);
    }
  };

  const handleUploadNewVersion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setError('Select a file (.pdf, .docx, .pptx, .csv, .zip, .md) up to 25 MB.');
      return;
    }
    if (selectedFile.size > 25 * 1024 * 1024) {
      setError('File exceeds the 25 MB maximum upload limit.');
      return;
    }

    setUploading(true);
    setError(null);
    try {
      await onUploadVersion(document.id, {
        changelog: changelog.trim() || undefined,
        file: selectedFile,
      });
      setSelectedFile(null);
      setChangelog('');
    } catch (err: any) {
      setError(err?.message || 'Failed to upload new document version');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-surface-container-lowest border border-outline-variant/40 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-outline-variant/30 bg-surface-container-low/70">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-primary-fixed text-primary flex items-center justify-center shrink-0">
              <History className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-headline-sm text-on-surface truncate">{document.title}</h3>
              <p className="text-xs text-on-surface-variant">
                {document.docType} · Current Version: v{document.currentVersion}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-on-surface-variant hover:bg-surface-container"
            aria-label="Close version history"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-y-auto p-6 space-y-5">
          {error && (
            <div className="rounded-xl border border-error/30 bg-error-container px-4 py-3 text-body-sm text-on-error-container">
              {error}
            </div>
          )}

          {canEdit && (
            <form
              onSubmit={handleUploadNewVersion}
              className="rounded-xl border border-primary/25 bg-surface-container-low/60 p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <span className="text-label-sm font-bold text-on-surface flex items-center gap-1.5">
                  <Upload className="w-4 h-4 text-primary" />
                  Upload Version v{document.currentVersion + 1}
                </span>
                <span className="text-[11px] text-on-surface-variant">
                  Max 25 MB · .pdf, .docx, .pptx, .csv, .zip, .md
                </span>
              </div>

              <input
                type="file"
                accept=".pdf,.docx,.pptx,.csv,.zip,.md"
                onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                className="block w-full text-xs text-on-surface-variant file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-primary file:text-on-primary hover:file:bg-primary-container"
              />

              <input
                type="text"
                value={changelog}
                onChange={(e) => setChangelog(e.target.value)}
                placeholder="Changelog summary (e.g. Updated methodology & added Table 2)..."
                maxLength={1000}
                className="w-full rounded-xl border border-outline-variant bg-white px-3 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/30"
              />

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={uploading || !selectedFile}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container disabled:opacity-60"
                >
                  {uploading ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Hashing &amp; Uploading...
                    </>
                  ) : (
                    <>
                      <Upload className="w-3.5 h-3.5" />
                      Commit v{document.currentVersion + 1}
                    </>
                  )}
                </button>
              </div>
            </form>
          )}

          {/* Immutable Version Chain */}
          <div className="space-y-3">
            <h4 className="text-label-caps uppercase text-on-surface-variant">
              Immutable Version History ({document.versions.length})
            </h4>

            {document.versions.map((ver) => (
              <div
                key={ver.id}
                className="rounded-xl border border-outline-variant/50 bg-white p-4 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-full bg-primary-fixed text-primary text-xs font-bold">
                      v{ver.versionNumber}
                    </span>
                    <span className="text-xs font-medium text-on-surface flex items-center gap-1">
                      <FileText className="w-3.5 h-3.5 text-on-surface-variant" />
                      {formatBytes(ver.fileSizeBytes)}
                    </span>
                    <span className="text-xs text-on-surface-variant">
                      · {new Date(ver.createdAt).toLocaleString()}
                    </span>
                  </div>

                  <button
                    type="button"
                    disabled={downloadingId === ver.id}
                    onClick={() => handleDownload(ver.id, ver.versionNumber, ver.fileUrl)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-outline-variant text-xs font-semibold text-on-surface hover:bg-surface-container-low"
                  >
                    {downloadingId === ver.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5 text-primary" />
                    )}
                    Download
                  </button>
                </div>

                {ver.changelog && (
                  <p className="text-body-sm text-on-surface">{ver.changelog}</p>
                )}

                <div className="flex items-center justify-between gap-2 rounded-lg bg-surface-container-low px-3 py-1.5 text-[11px] font-mono text-on-surface-variant">
                  <span className="flex items-center gap-1.5 truncate">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    SHA-256: {ver.sha256Checksum}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopyHash(ver.id, ver.sha256Checksum)}
                    className="inline-flex items-center gap-1 text-primary font-sans font-semibold shrink-0 hover:underline"
                  >
                    {copiedHashId === ver.id ? (
                      <>
                        <Check className="w-3 h-3" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        Copy
                      </>
                    )}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
