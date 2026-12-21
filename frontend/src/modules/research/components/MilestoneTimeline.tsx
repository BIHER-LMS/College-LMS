import React, { useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Clock,
  Loader2,
  MessageSquare,
  Plus,
  RotateCcw,
  Send,
} from 'lucide-react';
import { StatusBadge, type SharedStatusVariant } from '../../../shared/components/StatusBadge';
import type { MemberRole, MilestoneStatus, ResearchMilestone } from '../types/research.types';

interface MilestoneTimelineProps {
  milestones: ResearchMilestone[];
  myRole: MemberRole | 'HOD' | null;
  onCreateMilestone: (payload: { title: string; description?: string; dueDate?: string }) => Promise<void>;
  onUpdateMilestone: (
    milestoneId: string,
    patch: { status?: MilestoneStatus; facultyFeedback?: string | null },
  ) => Promise<void>;
}

const STATUS_BADGE_MAP: Record<MilestoneStatus, { label: string; variant: SharedStatusVariant }> = {
  PENDING: { label: 'Pending', variant: 'neutral' },
  SUBMITTED: { label: 'Submitted for Review', variant: 'info' },
  APPROVED: { label: 'Approved', variant: 'success' },
  REVISION_REQUIRED: { label: 'Revision Required', variant: 'warning' },
};

export const MilestoneTimeline: React.FC<MilestoneTimelineProps> = ({
  milestones,
  myRole,
  onCreateMilestone,
  onUpdateMilestone,
}) => {
  const [showAdd, setShowAdd] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [submittingNew, setSubmittingNew] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedbackDrafts, setFeedbackDrafts] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  const canCreate = myRole === 'OWNER' || myRole === 'CO_AUTHOR' || myRole === 'MENTOR' || myRole === 'HOD';
  const canAuthorSubmit = myRole === 'OWNER' || myRole === 'CO_AUTHOR';
  const canFacultyReview = myRole === 'MENTOR' || myRole === 'HOD';

  const approvedCount = milestones.filter((m) => m.status === 'APPROVED').length;
  const pct = milestones.length > 0 ? Math.round((approvedCount / milestones.length) * 100) : 0;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 2) return;
    setSubmittingNew(true);
    setError(null);
    try {
      await onCreateMilestone({
        title: title.trim(),
        description: description.trim() || undefined,
        dueDate: dueDate || undefined,
      });
      setTitle('');
      setDescription('');
      setDueDate('');
      setShowAdd(false);
    } catch (err: any) {
      setError(err?.message || 'Failed to add milestone');
    } finally {
      setSubmittingNew(false);
    }
  };

  const handleAction = async (
    milestoneId: string,
    status: MilestoneStatus,
    includeFeedback = false,
  ) => {
    setBusyId(milestoneId);
    setError(null);
    try {
      const fb = feedbackDrafts[milestoneId]?.trim();
      await onUpdateMilestone(milestoneId, {
        status,
        ...(includeFeedback && fb ? { facultyFeedback: fb } : {}),
      });
    } catch (err: any) {
      setError(err?.message || 'Failed to update milestone');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Progress & Header */}
      <div className="bg-surface-container-lowest border border-outline-variant/40 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1.5 flex-1">
          <div className="flex items-center justify-between sm:justify-start sm:gap-3">
            <h3 className="font-headline-sm text-on-surface">Research Milestone Track</h3>
            <span className="text-xs font-bold text-primary bg-primary-fixed px-2.5 py-0.5 rounded-full">
              {approvedCount}/{milestones.length} Approved ({pct}%)
            </span>
          </div>
          <div className="w-full max-w-md h-2 rounded-full bg-surface-container overflow-hidden">
            <div
              className="h-full bg-primary transition-all duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={() => setShowAdd((v) => !v)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-on-primary text-label-md font-semibold hover:bg-primary-container transition-colors shrink-0"
          >
            <Plus className="w-4 h-4" />
            Add Milestone
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-error/30 bg-error-container px-4 py-3 text-body-sm text-on-error-container">
          {error}
        </div>
      )}

      {showAdd && (
        <form
          onSubmit={handleCreate}
          className="bg-surface-container-lowest border border-primary/30 rounded-2xl p-5 space-y-4 shadow-sm"
        >
          <h4 className="text-label-md font-bold text-on-surface">New Research Milestone</h4>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                Milestone Title *
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                placeholder="e.g. Dataset Benchmarking & Ablation Study"
                className="w-full rounded-xl border border-outline-variant px-3 py-2 text-body-md focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                Target Due Date
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full rounded-xl border border-outline-variant px-3 py-2 text-body-md focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-on-surface-variant mb-1">
              Deliverables &amp; Scope
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe expected artifacts, evaluation metrics, or review notes..."
              className="w-full rounded-xl border border-outline-variant px-3 py-2 text-body-md focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="px-3.5 py-1.5 rounded-lg border border-outline-variant text-xs font-medium text-on-surface-variant"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submittingNew}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container disabled:opacity-60"
            >
              {submittingNew && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Save Milestone
            </button>
          </div>
        </form>
      )}

      {/* Timeline Cards */}
      {milestones.length === 0 ? (
        <div className="bg-surface-container-lowest border border-dashed border-outline-variant rounded-2xl p-10 text-center text-on-surface-variant text-body-md">
          No milestones defined yet. Add a milestone to structure your proposal, review, and defense stages.
        </div>
      ) : (
        <div className="space-y-3">
          {milestones.map((m, idx) => {
            const badge = STATUS_BADGE_MAP[m.status];
            const isBusy = busyId === m.id;
            const draft = feedbackDrafts[m.id] ?? m.facultyFeedback ?? '';

            return (
              <div
                key={m.id}
                className="bg-surface-container-lowest border border-outline-variant/40 rounded-2xl p-5 space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div
                      className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0 mt-0.5 ${
                        m.status === 'APPROVED'
                          ? 'bg-emerald-100 text-emerald-700'
                          : m.status === 'SUBMITTED'
                          ? 'bg-primary-fixed text-primary'
                          : 'bg-surface-container text-on-surface-variant'
                      }`}
                    >
                      {m.status === 'APPROVED' ? (
                        <CheckCircle2 className="w-4 h-4" />
                      ) : (
                        idx + 1
                      )}
                    </div>
                    <div>
                      <h4 className="font-semibold text-on-surface text-base">{m.title}</h4>
                      {m.description && (
                        <p className="text-body-sm text-on-surface-variant mt-1">{m.description}</p>
                      )}
                      <div className="flex flex-wrap items-center gap-3 mt-2 text-xs text-on-surface-variant">
                        {m.dueDate && (
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5" />
                            Due {m.dueDate}
                          </span>
                        )}
                        {m.completedAt && (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                            <Clock className="w-3.5 h-3.5" />
                            Approved {new Date(m.completedAt).toLocaleDateString()}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <StatusBadge label={badge.label} variant={badge.variant} />
                </div>

                {m.facultyFeedback && (
                  <div className="rounded-xl bg-surface-container-low border border-outline-variant/40 px-4 py-3 text-body-sm">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-primary mb-1">
                      <MessageSquare className="w-3.5 h-3.5" />
                      Faculty Mentor / HOD Feedback
                    </div>
                    <p className="text-on-surface whitespace-pre-wrap">{m.facultyFeedback}</p>
                  </div>
                )}

                {/* Student Author Action */}
                {canAuthorSubmit && m.status !== 'APPROVED' && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {m.status !== 'SUBMITTED' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleAction(m.id, 'SUBMITTED')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container disabled:opacity-60"
                      >
                        {isBusy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Send className="w-3.5 h-3.5" />
                        )}
                        Submit for Mentor Review
                      </button>
                    )}
                    {m.status === 'SUBMITTED' && (
                      <span className="text-xs text-primary font-medium">
                        Awaiting Faculty Mentor / HOD evaluation
                      </span>
                    )}
                  </div>
                )}

                {/* Mentor / HOD Review Controls */}
                {canFacultyReview && (
                  <div className="pt-2 border-t border-outline-variant/30 space-y-2.5">
                    <textarea
                      rows={2}
                      value={draft}
                      onChange={(e) =>
                        setFeedbackDrafts((prev) => ({ ...prev, [m.id]: e.target.value }))
                      }
                      placeholder="Enter structured faculty feedback or revision notes..."
                      className="w-full rounded-xl border border-outline-variant bg-white px-3 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/30"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleAction(m.id, 'APPROVED', true)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-60"
                      >
                        {isBusy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        )}
                        Approve Milestone
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleAction(m.id, 'REVISION_REQUIRED', true)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-100 text-amber-900 border border-amber-300 text-xs font-semibold hover:bg-amber-200 disabled:opacity-60"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Request Revision
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
