import React, { useState } from 'react';
import { Eye, FileEdit, Loader2, Plus, Save, Tag, Trash2 } from 'lucide-react';
import { MarkdownViewer } from '../../../components/MarkdownViewer';
import type { ResearchNote } from '../types/research.types';

interface MarkdownNotesEditorProps {
  notes: ResearchNote[];
  canEdit: boolean;
  onCreateNote: (payload: { title: string; markdownBody: string; tags: string[] }) => Promise<void>;
  onUpdateNote: (
    noteId: string,
    patch: { title?: string; markdownBody?: string; tags?: string[] },
  ) => Promise<void>;
  onDeleteNote: (noteId: string) => Promise<void>;
}

const DEFAULT_NOTE_TEMPLATE = `## Literature & Methodology Notes

### Key Observations
- Summarize verified experimental assumptions here.

### Open Questions
1. Compare baseline metrics before prototype milestone.
`;

export const MarkdownNotesEditor: React.FC<MarkdownNotesEditorProps> = ({
  notes,
  canEdit,
  onCreateNote,
  onUpdateNote,
  onDeleteNote,
}) => {
  const [selectedNoteId, setSelectedNoteId] = useState<string | 'NEW'>(
    notes[0]?.id || 'NEW',
  );
  const [title, setTitle] = useState<string>(notes[0]?.title || '');
  const [body, setBody] = useState<string>(notes[0]?.markdownBody || DEFAULT_NOTE_TEMPLATE);
  const [tagsInput, setTagsInput] = useState<string>(notes[0]?.tags?.join(', ') || '');
  const [viewMode, setViewMode] = useState<'split' | 'edit' | 'preview'>('split');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectNote = (note: ResearchNote) => {
    setSelectedNoteId(note.id);
    setTitle(note.title);
    setBody(note.markdownBody);
    setTagsInput(note.tags.join(', '));
    setError(null);
  };

  const startNewNote = () => {
    setSelectedNoteId('NEW');
    setTitle('');
    setBody(DEFAULT_NOTE_TEMPLATE);
    setTagsInput('');
    setError(null);
  };

  const parseTags = (raw: string): string[] =>
    raw
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 15);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 2 || !body.trim()) {
      setError('Note title and Markdown content are required.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const tags = parseTags(tagsInput);
      if (selectedNoteId === 'NEW') {
        await onCreateNote({ title: title.trim(), markdownBody: body, tags });
        setTitle('');
        setTagsInput('');
      } else {
        await onUpdateNote(selectedNoteId, { title: title.trim(), markdownBody: body, tags });
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to save research note');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (noteId: string) => {
    setSaving(true);
    try {
      await onDeleteNote(noteId);
      if (selectedNoteId === noteId) {
        startNewNote();
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Notes Sidebar */}
      <div className="lg:col-span-4 bg-surface-container-lowest border border-outline-variant/40 rounded-2xl p-4 space-y-3 h-fit">
        <div className="flex items-center justify-between">
          <h3 className="font-headline-sm text-on-surface">Research Notes ({notes.length})</h3>
          {canEdit && (
            <button
              type="button"
              onClick={startNewNote}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container"
            >
              <Plus className="w-3.5 h-3.5" />
              New Note
            </button>
          )}
        </div>

        <div className="space-y-2 max-h-[480px] overflow-y-auto pr-1">
          {notes.length === 0 ? (
            <p className="text-xs text-on-surface-variant py-4 text-center">
              No collaborative notes yet. Create your first Markdown note on the right.
            </p>
          ) : (
            notes.map((n) => {
              const active = selectedNoteId === n.id;
              return (
                <div
                  key={n.id}
                  onClick={() => selectNote(n)}
                  className={`cursor-pointer rounded-xl border p-3 transition-colors ${
                    active
                      ? 'bg-primary-fixed/60 border-primary'
                      : 'bg-white border-outline-variant/40 hover:bg-surface-container-low'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="text-sm font-semibold text-on-surface line-clamp-1">{n.title}</h4>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDelete(n.id);
                        }}
                        className="p-1 rounded text-on-surface-variant hover:text-error"
                        aria-label="Delete note"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] text-on-surface-variant mt-1">
                    {n.authorName || 'Team Member'} · {new Date(n.updatedAt).toLocaleDateString()}
                  </p>
                  {n.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-2">
                      {n.tags.slice(0, 4).map((t) => (
                        <span
                          key={t}
                          className="px-1.5 py-0.5 rounded bg-surface-container text-[10px] font-medium text-on-surface-variant"
                        >
                          #{t}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Split Editor & MarkdownViewer Preview */}
      <form
        onSubmit={handleSave}
        className="lg:col-span-8 bg-surface-container-lowest border border-outline-variant/40 rounded-2xl p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-primary">
              {selectedNoteId === 'NEW' ? 'Drafting New Note' : 'Editing Collaborative Note'}
            </span>
          </div>

          <div className="inline-flex rounded-lg border border-outline-variant bg-surface-container-low p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('edit')}
              className={`px-2.5 py-1 rounded-md font-medium flex items-center gap-1 ${
                viewMode === 'edit' ? 'bg-white text-primary shadow-2xs' : 'text-on-surface-variant'
              }`}
            >
              <FileEdit className="w-3.5 h-3.5" />
              Edit
            </button>
            <button
              type="button"
              onClick={() => setViewMode('split')}
              className={`px-2.5 py-1 rounded-md font-medium ${
                viewMode === 'split' ? 'bg-white text-primary shadow-2xs' : 'text-on-surface-variant'
              }`}
            >
              Split
            </button>
            <button
              type="button"
              onClick={() => setViewMode('preview')}
              className={`px-2.5 py-1 rounded-md font-medium flex items-center gap-1 ${
                viewMode === 'preview' ? 'bg-white text-primary shadow-2xs' : 'text-on-surface-variant'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              Preview
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-error/30 bg-error-container px-4 py-2.5 text-xs text-on-error-container">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            disabled={!canEdit}
            placeholder="Note title (e.g. Week 3 Ablation Metrics)..."
            className="sm:col-span-2 rounded-xl border border-outline-variant bg-white px-3.5 py-2 text-body-md text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
          <div className="relative">
            <Tag className="w-3.5 h-3.5 text-on-surface-variant absolute left-3 top-3" />
            <input
              type="text"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              disabled={!canEdit}
              placeholder="tags, comma, separated"
              className="w-full rounded-xl border border-outline-variant bg-white pl-8 pr-3 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>
        </div>

        <div
          className={`grid gap-4 ${
            viewMode === 'split' ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'
          }`}
        >
          {(viewMode === 'edit' || viewMode === 'split') && (
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              disabled={!canEdit}
              rows={14}
              placeholder="Write collaborative Markdown notes, equations, or mermaid diagrams..."
              className="w-full rounded-xl border border-outline-variant bg-white p-3.5 font-mono text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/30 resize-y"
            />
          )}

          {(viewMode === 'preview' || viewMode === 'split') && (
            <div className="rounded-xl border border-outline-variant/50 bg-surface p-4 max-h-[380px] overflow-y-auto">
              <MarkdownViewer content={body || '_Nothing to preview yet._'} />
            </div>
          )}
        </div>

        {canEdit && (
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-primary text-on-primary text-label-md font-semibold hover:bg-primary-container disabled:opacity-60"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              {selectedNoteId === 'NEW' ? 'Save New Note' : 'Update Note'}
            </button>
          </div>
        )}
      </form>
    </div>
  );
};
