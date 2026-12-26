import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  FlaskConical,
  Loader2,
  Search,
  Sparkles,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  CreateResearchProjectPayload,
  ResearchDepartmentOption,
  ResearchDirectoryUser,
} from '../types/research.types';

interface CreateProjectModalProps {
  isOpen: boolean;
  onClose: () => void;
  departments: ResearchDepartmentOption[];
  defaultDepartmentId: string | null;
  directoryUsers: ResearchDirectoryUser[];
  myClassStudents?: ResearchDirectoryUser[];
  isSubmitting: boolean;
  onSubmit: (payload: CreateResearchProjectPayload) => Promise<void>;
}

const DOMAIN_SUGGESTIONS = [
  'Artificial Intelligence & ML',
  'Computer Vision & IoT',
  'Cybersecurity & Networks',
  'Cloud & Distributed Systems',
  'Data Science & NLP',
  'Renewable Energy & Embedded',
  'Biomedical Engineering',
  'VLSI & Signal Processing',
];

export const CreateProjectModal: React.FC<CreateProjectModalProps> = ({
  isOpen,
  onClose,
  departments,
  defaultDepartmentId,
  directoryUsers,
  myClassStudents = [],
  isSubmitting,
  onSubmit,
}) => {
  const [title, setTitle] = useState('');
  const [domain, setDomain] = useState('');
  const [abstract, setAbstract] = useState('');
  const [departmentId, setDepartmentId] = useState<string>('');
  const [mentorFacultyUid, setMentorFacultyUid] = useState<string>('');
  const [coAuthorUids, setCoAuthorUids] = useState<string[]>([]);
  const [seedDefaultMilestones, setSeedDefaultMilestones] = useState(true);
  const [peerSearch, setPeerSearch] = useState('');
  const [mentorSearch, setMentorSearch] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [localSubmitting, setLocalSubmitting] = useState(false);
  const busy = isSubmitting || localSubmitting;

  useEffect(() => {
    if (isOpen) {
      setDepartmentId(defaultDepartmentId || departments[0]?.id || '');
      setLocalError(null);
    }
  }, [isOpen, defaultDepartmentId, departments]);

  const mentors = useMemo(() => {
    const q = mentorSearch.trim().toLowerCase();
    return directoryUsers
      .filter((u) => u.role === 'FACULTY' || u.role === 'HOD')
      .filter(
        (u) =>
          !q ||
          u.displayName.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q),
      );
  }, [directoryUsers, mentorSearch]);

  const candidatePeers = useMemo(() => {
    const q = peerSearch.trim().toLowerCase();
    // Prioritize Class Incharge's own class students when available
    const sourcePool =
      myClassStudents.length > 0
        ? myClassStudents
        : directoryUsers;
    return sourcePool
      .filter((u) => u.uid !== mentorFacultyUid)
      .filter(
        (u) =>
          !q ||
          u.displayName.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q) ||
          (u.registerNumber || '').toLowerCase().includes(q),
      )
      .slice(0, 25);
  }, [directoryUsers, myClassStudents, mentorFacultyUid, peerSearch]);

  const selectedPeerObjects = useMemo(() => {
    const combined = [...myClassStudents, ...directoryUsers];
    const seen = new Set<string>();
    return combined.filter((u) => {
      if (!coAuthorUids.includes(u.uid) || seen.has(u.uid)) return false;
      seen.add(u.uid);
      return true;
    });
  }, [directoryUsers, myClassStudents, coAuthorUids]);

  if (!isOpen) return null;

  const toggleCoAuthor = (uid: string) => {
    setCoAuthorUids((prev) =>
      prev.includes(uid)
        ? prev.filter((id) => id !== uid)
        : prev.length < 10
        ? [...prev, uid]
        : prev,
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    if (title.trim().length < 3) {
      setLocalError('Project title must be at least 3 characters.');
      return;
    }
    if (domain.trim().length < 2) {
      setLocalError('Please choose or enter a research domain.');
      return;
    }
    if (abstract.trim().length < 10) {
      setLocalError('Abstract must be at least 10 characters.');
      return;
    }
    if (!departmentId) {
      setLocalError('Please select a department.');
      return;
    }

    setLocalSubmitting(true);
    try {
      await onSubmit({
        title: title.trim(),
        domain: domain.trim(),
        abstract: abstract.trim(),
        departmentId,
        mentorFacultyUid: mentorFacultyUid || null,
        coAuthorUids,
        seedDefaultMilestones,
      });
      setTitle('');
      setDomain('');
      setAbstract('');
      setMentorFacultyUid('');
      setCoAuthorUids([]);
      setPeerSearch('');
      setMentorSearch('');
    } catch (err: any) {
      setLocalError(err?.message || 'Unable to create research project.');
    } finally {
      setLocalSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-research-project-title"
    >
      <div className="bg-surface-container-lowest border border-outline-variant/40 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-outline-variant/30 bg-surface-container-low/70">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary text-on-primary flex items-center justify-center shadow-sm">
              <FlaskConical className="w-5 h-5" />
            </div>
            <div>
              <h2
                id="create-research-project-title"
                className="font-headline-sm text-on-surface"
              >
                Create Research &amp; Innovation Project
              </h2>
              <p className="text-body-sm text-on-surface-variant">
                Initialize a scoped workspace with verified citations, versioned documents, and mentor review.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-colors"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="overflow-y-auto px-6 py-5 space-y-5">
          {localError && (
            <div className="rounded-xl border border-error/30 bg-error-container px-4 py-3 text-body-sm text-on-error-container font-medium">
              {localError}
            </div>
          )}

          {/* Title & Department */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2">
              <label className="block text-label-sm font-semibold text-on-surface mb-1.5">
                Project Title <span className="text-error">*</span>
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Edge-AI Crop Disease Detector"
                maxLength={255}
                required
                className="w-full rounded-xl border border-outline-variant bg-white px-3.5 py-2.5 text-body-md text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
              />
            </div>

            <div>
              <label className="block text-label-sm font-semibold text-on-surface mb-1.5">
                Department <span className="text-error">*</span>
              </label>
              <select
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
                required
                className="w-full rounded-xl border border-outline-variant bg-white px-3 py-2.5 text-body-md text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
              >
                {departments.length === 0 ? (
                  <option value="">No departments loaded</option>
                ) : (
                  departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.code} — {d.name}
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>

          {/* Domain */}
          <div>
            <label className="block text-label-sm font-semibold text-on-surface mb-1.5">
              Research Domain <span className="text-error">*</span>
            </label>
            <input
              type="text"
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
              placeholder="Select a chip below or type your research area..."
              maxLength={100}
              required
              className="w-full rounded-xl border border-outline-variant bg-white px-3.5 py-2 text-body-md text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary mb-2"
            />
            <div className="flex flex-wrap gap-1.5">
              {DOMAIN_SUGGESTIONS.map((s) => {
                const active = domain === s;
                return (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setDomain(s)}
                    className={`px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
                      active
                        ? 'bg-primary text-on-primary border-primary'
                        : 'bg-surface-container-low text-on-surface-variant border-outline-variant/60 hover:border-primary/40 hover:text-primary'
                    }`}
                  >
                    {s}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Abstract */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-label-sm font-semibold text-on-surface">
                Abstract / Research Objective <span className="text-error">*</span>
              </label>
              <span className="text-xs text-on-surface-variant">
                {abstract.trim().length} / 10,000 chars
              </span>
            </div>
            <textarea
              value={abstract}
              onChange={(e) => setAbstract(e.target.value)}
              rows={4}
              maxLength={10000}
              required
              placeholder="Summarize the problem statement, proposed methodology, expected outcomes, and validation criteria..."
              className="w-full rounded-xl border border-outline-variant bg-white px-3.5 py-2.5 text-body-md text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary resize-y"
            />
          </div>

          {/* Mentor & Co-Authors Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Mentor Picker */}
            <div className="rounded-xl border border-outline-variant/60 bg-surface-container-low/40 p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="text-label-sm font-semibold text-on-surface flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-primary" />
                  Faculty Mentor (Optional)
                </label>
                {mentorFacultyUid && (
                  <button
                    type="button"
                    onClick={() => setMentorFacultyUid('')}
                    className="text-xs text-primary hover:underline"
                  >
                    Clear
                  </button>
                )}
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-on-surface-variant absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={mentorSearch}
                  onChange={(e) => setMentorSearch(e.target.value)}
                  placeholder="Filter faculty by name or email..."
                  className="w-full rounded-lg border border-outline-variant bg-white pl-8 pr-3 py-1.5 text-xs text-on-surface focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
              <div className="max-h-36 overflow-y-auto space-y-1 pr-1">
                {mentors.length === 0 ? (
                  <p className="text-xs text-on-surface-variant py-2">
                    No faculty mentors found in college directory.
                  </p>
                ) : (
                  mentors.map((m) => {
                    const selected = mentorFacultyUid === m.uid;
                    return (
                      <button
                        key={m.uid}
                        type="button"
                        onClick={() => setMentorFacultyUid(selected ? '' : m.uid)}
                        className={`w-full text-left px-2.5 py-2 rounded-lg border text-xs flex items-center justify-between transition-colors ${
                          selected
                            ? 'bg-primary-fixed border-primary text-on-primary-fixed'
                            : 'bg-white border-outline-variant/40 hover:bg-surface-container-low text-on-surface'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-semibold truncate">{m.displayName}</div>
                          <div className="text-[11px] text-on-surface-variant truncate">
                            {m.role} · {m.email}
                          </div>
                        </div>
                        {selected && <Check className="w-4 h-4 text-primary shrink-0 ml-2" />}
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Co-Authors Picker */}
            <div className="rounded-xl border border-outline-variant/60 bg-surface-container-low/40 p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="text-label-sm font-semibold text-on-surface flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-primary" />
                  Invite Co-Authors ({coAuthorUids.length}/10)
                </label>
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-on-surface-variant absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={peerSearch}
                  onChange={(e) => setPeerSearch(e.target.value)}
                  placeholder="Search peers by name, email, or reg no..."
                  className="w-full rounded-lg border border-outline-variant bg-white pl-8 pr-3 py-1.5 text-xs text-on-surface focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>

              {selectedPeerObjects.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {selectedPeerObjects.map((p) => (
                    <span
                      key={p.uid}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-primary text-on-primary text-[11px] font-medium"
                    >
                      {p.displayName}
                      <button
                        type="button"
                        onClick={() => toggleCoAuthor(p.uid)}
                        className="hover:opacity-80"
                        aria-label={`Remove ${p.displayName}`}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <div className="max-h-36 overflow-y-auto space-y-1 pr-1">
                {candidatePeers.length === 0 ? (
                  <p className="text-xs text-on-surface-variant py-2">
                    No matching peers found in college directory.
                  </p>
                ) : (
                  candidatePeers.map((u) => {
                    const selected = coAuthorUids.includes(u.uid);
                    return (
                      <button
                        key={u.uid}
                        type="button"
                        onClick={() => toggleCoAuthor(u.uid)}
                        className={`w-full text-left px-2.5 py-1.5 rounded-lg border text-xs flex items-center justify-between transition-colors ${
                          selected
                            ? 'bg-primary-fixed border-primary text-on-primary-fixed'
                            : 'bg-white border-outline-variant/40 hover:bg-surface-container-low text-on-surface'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-medium truncate">{u.displayName}</div>
                          <div className="text-[11px] text-on-surface-variant truncate">
                            {u.registerNumber ? `${u.registerNumber} · ` : ''}
                            {u.email}
                          </div>
                        </div>
                        {selected ? (
                          <Check className="w-4 h-4 text-primary shrink-0 ml-2" />
                        ) : (
                          <UserPlus className="w-3.5 h-3.5 text-on-surface-variant shrink-0 ml-2" />
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* Seed Milestones Toggle */}
          <label className="flex items-start gap-3 rounded-xl border border-outline-variant/50 bg-surface-container-low/50 p-3.5 cursor-pointer">
            <input
              type="checkbox"
              checked={seedDefaultMilestones}
              onChange={(e) => setSeedDefaultMilestones(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-outline-variant text-primary focus:ring-primary"
            />
            <div>
              <div className="text-label-sm font-semibold text-on-surface">
                Initialize Standard 5-Stage Academic Milestone Track
              </div>
              <p className="text-xs text-on-surface-variant mt-0.5">
                Automatically creates Proposal, Literature Review, Prototype &amp; Experimentation, Final Manuscript, and Defense Presentation milestones.
              </p>
            </div>
          </label>

          {localError && (
            <div className="rounded-xl border border-error/30 bg-error-container px-4 py-2.5 text-xs font-medium text-on-error-container">
              {localError}
            </div>
          )}

          {/* Footer Actions */}
          <div className="flex items-center justify-end gap-3 pt-2 border-t border-outline-variant/30">
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="px-4 py-2 rounded-xl border border-outline-variant text-label-md text-on-surface hover:bg-surface-container-low transition-colors disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-on-primary text-label-md font-semibold hover:bg-primary-container transition-colors disabled:opacity-60 shadow-sm"
            >
              {busy ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Creating Workspace...
                </>
              ) : (
                <>
                  <FlaskConical className="w-4 h-4" />
                  Create Research Project
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
