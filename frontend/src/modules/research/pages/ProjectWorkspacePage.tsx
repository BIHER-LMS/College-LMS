import React, { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  BookMarked,
  CheckCircle2,
  FileText,
  FlaskConical,
  History,
  LayoutDashboard,
  Loader2,
  NotebookPen,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react';
import type { AppDispatch } from '../../../store';
import { StatusBadge, type SharedStatusVariant } from '../../../shared/components/StatusBadge';
import { DocumentVersionModal } from '../components/DocumentVersionModal';
import { MarkdownNotesEditor } from '../components/MarkdownNotesEditor';
import { MilestoneTimeline } from '../components/MilestoneTimeline';
import { ResearchAiAssistant } from '../components/ResearchAiAssistant';
import { TeamMembersPanel } from '../components/TeamMembersPanel';
import { VerifiedCitationCard } from '../components/VerifiedCitationCard';
import { researchApi } from '../services/researchApi';
import {
  clearActiveProject,
  fetchResearchLookups,
  fetchResearchProjectDetail,
  lookupScholarlyCitations,
  type ResearchState,
} from '../store/researchSlice';
import type {
  DocumentType,
  ProjectStatus,
  ResearchDocument,
  VerifiedCitationCandidate,
} from '../types/research.types';

type WorkspaceTab = 'overview' | 'milestones' | 'documents' | 'citations' | 'notes' | 'ai';

const STATUS_BADGE: Record<ProjectStatus, { label: string; variant: SharedStatusVariant }> = {
  PROPOSAL: { label: 'Proposal', variant: 'info' },
  ACTIVE: { label: 'Active', variant: 'success' },
  UNDER_REVIEW: { label: 'Under Review', variant: 'warning' },
  COMPLETED: { label: 'Completed', variant: 'success' },
  ARCHIVED: { label: 'Archived', variant: 'neutral' },
};

function resolvePortalBase(pathname: string): string {
  if (pathname.startsWith('/hod')) return '/hod';
  if (pathname.startsWith('/faculty')) return '/faculty';
  return '/student';
}

export const ProjectWorkspacePage: React.FC = () => {
  const { projectId } = useParams<{ projectId: string }>();
  const dispatch = useDispatch<AppDispatch>();
  const navigate = useNavigate();
  const location = useLocation();
  const portalBase = resolvePortalBase(location.pathname);

  const research = useSelector((state: { research?: ResearchState }) => state.research);
  const project = research?.activeProject ?? null;
  const loadingDetail = research?.loadingDetail ?? false;
  const directoryUsers = research?.directoryUsers ?? [];
  const myClassStudents = research?.myClassStudents ?? [];
  const citationLookup = research?.citationLookup ?? null;
  const lookingUpCitations = research?.lookingUpCitations ?? false;
  const error = research?.error ?? null;

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('overview');
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);

  // Document upload state
  const [showUploadDoc, setShowUploadDoc] = useState(false);
  const [docTitle, setDocTitle] = useState('');
  const [docType, setDocType] = useState<DocumentType>('PROPOSAL');
  const [docChangelog, setDocChangelog] = useState('');
  const [docFile, setDocFile] = useState<File | null>(null);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);

  // Citation lookup & manual fallback state
  const [lookupMode, setLookupMode] = useState<'doi' | 'q'>('doi');
  const [lookupInput, setLookupInput] = useState('');
  const [attachingKey, setAttachingKey] = useState<string | null>(null);
  const [showManualForm, setShowManualForm] = useState(false);
  const [manualTitle, setManualTitle] = useState('');
  const [manualAuthors, setManualAuthors] = useState('');
  const [manualDoi, setManualDoi] = useState('');
  const [manualVenue, setManualVenue] = useState('');
  const [manualYear, setManualYear] = useState('');
  const [manualUrl, setManualUrl] = useState('');
  const [citationError, setCitationError] = useState<string | null>(null);

  useEffect(() => {
    if (!projectId) return;
    dispatch(fetchResearchProjectDetail(projectId));
    dispatch(fetchResearchLookups());
    return () => {
      dispatch(clearActiveProject());
    };
  }, [dispatch, projectId]);

  const reloadProject = async () => {
    if (!projectId) return;
    await dispatch(fetchResearchProjectDetail(projectId));
  };

  if (loadingDetail && !project) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!project) {
    return (
      <div className="max-w-2xl mx-auto p-6">
        <div className="bg-surface-container-lowest border border-outline-variant/50 rounded-2xl p-8 text-center space-y-3">
          <h2 className="font-headline-sm text-on-surface">
            {error || 'Research Project Not Found'}
          </h2>
          <button
            type="button"
            onClick={() => navigate(`${portalBase}/research`)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary text-on-primary text-sm font-semibold"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Research Projects
          </button>
        </div>
      </div>
    );
  }

  const canEditArtifacts =
    project.myRole === 'OWNER' || project.myRole === 'CO_AUTHOR' || project.myRole === 'MENTOR';
  const canUpdateStatus =
    project.myRole === 'OWNER' || project.myRole === 'MENTOR' || project.myRole === 'HOD';
  const selectedDoc: ResearchDocument | null =
    project.documents.find((d) => d.id === selectedDocId) || null;
  const st = STATUS_BADGE[project.status] || STATUS_BADGE.PROPOSAL;

  const handleStatusChange = async (status: ProjectStatus) => {
    await researchApi.updateProject(project.id, { status });
    await reloadProject();
  };

  const handleUploadNewDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docFile || docTitle.trim().length < 2) {
      setDocError('Document title and file are required.');
      return;
    }
    if (docFile.size > 25 * 1024 * 1024) {
      setDocError('File exceeds the 25 MB maximum upload size.');
      return;
    }
    setUploadingDoc(true);
    setDocError(null);
    try {
      await researchApi.uploadDocument(project.id, {
        title: docTitle.trim(),
        docType,
        changelog: docChangelog.trim() || undefined,
        file: docFile,
      });
      setDocTitle('');
      setDocChangelog('');
      setDocFile(null);
      setShowUploadDoc(false);
      await reloadProject();
    } catch (err: any) {
      setDocError(err?.message || 'Document upload failed');
    } finally {
      setUploadingDoc(false);
    }
  };

  const handleCitationLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lookupInput.trim()) return;
    setCitationError(null);
    await dispatch(
      lookupScholarlyCitations(
        lookupMode === 'doi' ? { doi: lookupInput.trim() } : { q: lookupInput.trim() },
      ),
    );
  };

  const handleAttachCandidate = async (candidate: VerifiedCitationCandidate, key: string) => {
    setAttachingKey(key);
    setCitationError(null);
    try {
      await researchApi.addCitation(project.id, {
        doi: candidate.doi,
        sourceProvider: candidate.sourceProvider,
        title: candidate.title,
        authors: candidate.authors,
        venue: candidate.venue,
        publishedYear: candidate.publishedYear,
        sourceUrl: candidate.sourceUrl,
        verifiedMetadata: candidate.verifiedMetadata,
        bibtex: candidate.bibtex,
      });
      await reloadProject();
    } catch (err: any) {
      setCitationError(err?.message || 'Failed to attach citation');
    } finally {
      setAttachingKey(null);
    }
  };

  const handleManualCitationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const authors = manualAuthors
      .split(',')
      .map((a) => a.trim())
      .filter(Boolean);
    if (manualTitle.trim().length < 3 || authors.length === 0) {
      setCitationError('Title and at least one author are required for manual entry.');
      return;
    }
    setAttachingKey('manual');
    setCitationError(null);
    try {
      await researchApi.addCitation(project.id, {
        doi: manualDoi.trim() || null,
        sourceProvider: 'MANUAL_VERIFIED',
        title: manualTitle.trim(),
        authors,
        venue: manualVenue.trim() || null,
        publishedYear: manualYear ? Number(manualYear) : null,
        sourceUrl: manualUrl.trim() || null,
        verifiedMetadata: { manualEntry: true },
      });
      setManualTitle('');
      setManualAuthors('');
      setManualDoi('');
      setManualVenue('');
      setManualYear('');
      setManualUrl('');
      setShowManualForm(false);
      await reloadProject();
    } catch (err: any) {
      setCitationError(err?.message || 'Failed to save manual citation');
    } finally {
      setAttachingKey(null);
    }
  };

  const tabs: Array<{ id: WorkspaceTab; label: string; icon: React.FC<{ className?: string }>; count?: number }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'milestones', label: 'Milestones', icon: CheckCircle2, count: project.milestones.length },
    { id: 'documents', label: 'Documents', icon: FileText, count: project.documents.length },
    { id: 'citations', label: 'Citations', icon: BookMarked, count: project.citations.length },
    { id: 'notes', label: 'Notes', icon: NotebookPen, count: project.notes.length },
    { id: 'ai', label: 'AI Studio', icon: Sparkles },
  ];

  return (
    <div className="mx-auto max-w-[1440px] p-4 sm:p-6 space-y-6 text-on-surface">
      {/* Header */}
      <div className="bg-surface-container-lowest border border-outline-variant/40 rounded-2xl p-6 space-y-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => navigate(`${portalBase}/research`)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
          >
            <ArrowLeft className="w-4 h-4" />
            All Research Projects
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {project.myRole && (
              <span className="px-2.5 py-0.5 rounded-full bg-primary-fixed text-on-primary-fixed text-xs font-bold">
                Role: {project.myRole.replace('_', ' ')}
              </span>
            )}
            <StatusBadge label={st.label} variant={st.variant} />
            {canUpdateStatus && (
              <select
                value={project.status}
                onChange={(e) => handleStatusChange(e.target.value as ProjectStatus)}
                aria-label="Update project status"
                className="rounded-lg border border-outline-variant bg-white px-2.5 py-1 text-xs font-semibold text-on-surface"
              >
                <option value="PROPOSAL">Proposal</option>
                <option value="ACTIVE">Active</option>
                <option value="UNDER_REVIEW">Under Review</option>
                <option value="COMPLETED">Completed</option>
                <option value="ARCHIVED">Archived</option>
              </select>
            )}
          </div>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-primary">
              <FlaskConical className="w-4 h-4" />
              <span>{project.departmentName || project.departmentCode || 'Department'}</span>
              <span>·</span>
              <span>{project.domain}</span>
            </div>
            <h1 className="font-headline-md text-on-surface">{project.title}</h1>
            <p className="text-body-sm text-on-surface-variant">
              Lead: <span className="font-semibold text-on-surface">{project.ownerName || 'Owner'}</span> ·
              Mentor:{' '}
              <span className="font-semibold text-on-surface">
                {project.mentorName || 'Unassigned'}
              </span>
            </p>
          </div>
        </div>

        {/* Workspace Tab Bar */}
        <div className="flex flex-wrap gap-1.5 pt-2 border-t border-outline-variant/30">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-primary text-on-primary shadow-xs'
                    : 'bg-surface-container-low/70 text-on-surface-variant hover:text-on-surface hover:bg-surface-container'
                }`}
              >
                <Icon className="w-4 h-4" />
                {t.label}
                {typeof t.count === 'number' && (
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                      active ? 'bg-white/20 text-white' : 'bg-white text-on-surface'
                    }`}
                  >
                    {t.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab Content */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-5">
            <div className="bg-surface-container-lowest border border-outline-variant/40 rounded-2xl p-5 space-y-3">
              <h3 className="font-headline-sm text-on-surface">Abstract &amp; Research Objective</h3>
              <p className="text-body-md text-on-surface whitespace-pre-wrap leading-relaxed">
                {project.abstract}
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-surface-container-lowest border border-outline-variant/40 rounded-2xl p-4">
                <span className="text-[11px] font-bold uppercase text-on-surface-variant">Milestones</span>
                <div className="font-headline-sm text-on-surface mt-1">
                  {project.completedMilestoneCount}/{project.milestoneCount}
                </div>
              </div>
              <div className="bg-surface-container-lowest border border-outline-variant/40 rounded-2xl p-4">
                <span className="text-[11px] font-bold uppercase text-on-surface-variant">Documents</span>
                <div className="font-headline-sm text-on-surface mt-1">{project.documentCount}</div>
              </div>
              <div className="bg-surface-container-lowest border border-outline-variant/40 rounded-2xl p-4">
                <span className="text-[11px] font-bold uppercase text-on-surface-variant">Citations</span>
                <div className="font-headline-sm text-on-surface mt-1">{project.citationCount}</div>
              </div>
              <div className="bg-surface-container-lowest border border-outline-variant/40 rounded-2xl p-4">
                <span className="text-[11px] font-bold uppercase text-on-surface-variant">Notes</span>
                <div className="font-headline-sm text-on-surface mt-1">{project.noteCount}</div>
              </div>
            </div>

            {/* Project Activity & Version Timeline (FR-RES-06) */}
            {(() => {
              const timelineEvents: Array<{
                id: string;
                timestamp: string;
                label: string;
                detail: string;
                tone: string;
              }> = [
                {
                  id: `proj-created-${project.id}`,
                  timestamp: project.createdAt,
                  label: 'Project Created',
                  detail: `Initialized by ${project.ownerName || 'Owner'} in ${project.departmentName || project.domain}`,
                  tone: 'bg-primary',
                },
                ...project.members.map((m) => ({
                  id: `mem-${m.id}`,
                  timestamp: m.joinedAt,
                  label: `Member Joined (${m.memberRole.replace('_', ' ')})`,
                  detail: m.displayName,
                  tone: m.memberRole === 'MENTOR' ? 'bg-emerald-600' : 'bg-sky-600',
                })),
                ...project.documents.flatMap((d) =>
                  d.versions.map((v) => ({
                    id: `ver-${v.id}`,
                    timestamp: v.createdAt,
                    label: `Document v${v.versionNumber} Uploaded`,
                    detail: `${d.title} (${d.docType})`,
                    tone: 'bg-indigo-600',
                  })),
                ),
                ...project.milestones
                  .filter((m) => m.completedAt)
                  .map((m) => ({
                    id: `ms-${m.id}`,
                    timestamp: m.completedAt!,
                    label: 'Milestone Approved',
                    detail: m.title,
                    tone: 'bg-emerald-600',
                  })),
                ...project.citations.map((c) => ({
                  id: `cit-${c.id}`,
                  timestamp: c.createdAt,
                  label: `Citation Added (${c.sourceProvider})`,
                  detail: c.title,
                  tone: c.sourceProvider === 'MANUAL_VERIFIED' ? 'bg-amber-600' : 'bg-teal-600',
                })),
                ...project.notes.map((n) => ({
                  id: `note-${n.id}`,
                  timestamp: n.updatedAt,
                  label: 'Research Note Updated',
                  detail: n.title,
                  tone: 'bg-slate-500',
                })),
              ]
                .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
                .slice(0, 10);

              return (
                <div className="bg-surface-container-lowest border border-outline-variant/40 rounded-2xl p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="font-headline-sm text-on-surface flex items-center gap-2">
                      <History className="w-4 h-4 text-primary" />
                      Project Activity &amp; Version Timeline
                    </h3>
                    <span className="text-xs text-on-surface-variant">
                      Latest {timelineEvents.length} events
                    </span>
                  </div>
                  <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
                    {timelineEvents.map((ev) => (
                      <div key={ev.id} className="flex items-start gap-3">
                        <span className={`w-2.5 h-2.5 rounded-full mt-1.5 shrink-0 ${ev.tone}`} />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <span className="text-xs font-bold text-on-surface">{ev.label}</span>
                            <span className="text-[11px] text-on-surface-variant">
                              {new Date(ev.timestamp).toLocaleString()}
                            </span>
                          </div>
                          <p className="text-xs text-on-surface-variant truncate">{ev.detail}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}
          </div>

          <div className="lg:col-span-5">
            <TeamMembersPanel
              members={project.members}
              customRoles={project.customRoles || []}
              ownerUid={project.ownerUid}
              mentorFacultyUid={project.mentorFacultyUid}
              myRole={project.myRole}
              directoryUsers={directoryUsers}
              myClassStudents={myClassStudents}
              onCreateRole={async (payload) => {
                await researchApi.createCustomRole(project.id, payload);
                await reloadProject();
              }}
              onDeleteRole={async (roleId) => {
                await researchApi.deleteCustomRole(project.id, roleId);
                await reloadProject();
              }}
              onAddMember={async (payload) => {
                await researchApi.addMember(project.id, payload);
                await reloadProject();
              }}
              onUpdateMemberRole={async (uid, role, customRoleId) => {
                await researchApi.updateMemberRole(project.id, uid, role, customRoleId);
                await reloadProject();
              }}
              onAssignMentor={async (mentorFacultyUid) => {
                await researchApi.assignMentor(project.id, mentorFacultyUid);
                await reloadProject();
              }}
              onTransferOwnership={async (newOwnerUid) => {
                await researchApi.transferOwnership(project.id, newOwnerUid);
                await reloadProject();
              }}
              onRemoveMember={async (uid) => {
                await researchApi.removeMember(project.id, uid);
                await reloadProject();
              }}
            />
          </div>
        </div>
      )}

      {activeTab === 'milestones' && (
        <MilestoneTimeline
          milestones={project.milestones}
          myRole={project.myRole}
          onCreateMilestone={async (payload) => {
            await researchApi.createMilestone(project.id, payload);
            await reloadProject();
          }}
          onUpdateMilestone={async (milestoneId, patch) => {
            await researchApi.updateMilestone(project.id, milestoneId, patch);
            await reloadProject();
          }}
        />
      )}

      {activeTab === 'documents' && (
        <div className="space-y-5">
          <div className="bg-surface-container-lowest border border-outline-variant/40 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="font-headline-sm text-on-surface">
                Versioned Document Repository
              </h3>
              <p className="text-body-sm text-on-surface-variant">
                Every upload computes a SHA-256 checksum and allocates an immutable monotonic version (v1, v2...).
              </p>
            </div>
            {canEditArtifacts && (
              <button
                type="button"
                onClick={() => setShowUploadDoc((v) => !v)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary text-on-primary text-label-md font-semibold hover:bg-primary-container"
              >
                <Upload className="w-4 h-4" />
                Upload New Document
              </button>
            )}
          </div>

          {docError && (
            <div className="rounded-xl border border-error/30 bg-error-container px-4 py-3 text-xs text-on-error-container">
              {docError}
            </div>
          )}

          {showUploadDoc && (
            <form
              onSubmit={handleUploadNewDocument}
              className="bg-surface-container-lowest border border-primary/30 rounded-2xl p-5 space-y-4"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <input
                  type="text"
                  value={docTitle}
                  onChange={(e) => setDocTitle(e.target.value)}
                  required
                  placeholder="Document title (e.g. Phase-1 Proposal)..."
                  className="sm:col-span-2 rounded-xl border border-outline-variant px-3.5 py-2 text-sm"
                />
                <select
                  value={docType}
                  onChange={(e) => setDocType(e.target.value as DocumentType)}
                  className="rounded-xl border border-outline-variant px-3 py-2 text-sm"
                >
                  <option value="PROPOSAL">Proposal</option>
                  <option value="MANUSCRIPT">Manuscript</option>
                  <option value="PRESENTATION">Presentation</option>
                  <option value="DATASET">Dataset</option>
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                <input
                  type="file"
                  accept=".pdf,.docx,.pptx,.csv,.zip,.md"
                  onChange={(e) => setDocFile(e.target.files?.[0] || null)}
                  className="text-xs text-on-surface-variant file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:bg-primary file:text-on-primary file:font-semibold"
                />
                <input
                  type="text"
                  value={docChangelog}
                  onChange={(e) => setDocChangelog(e.target.value)}
                  placeholder="Optional changelog (e.g. Initial proposal draft)..."
                  className="rounded-xl border border-outline-variant px-3 py-2 text-xs"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowUploadDoc(false)}
                  className="px-3.5 py-1.5 rounded-lg border border-outline-variant text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={uploadingDoc}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-semibold disabled:opacity-60"
                >
                  {uploadingDoc && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Upload v1
                </button>
              </div>
            </form>
          )}

          {project.documents.length === 0 ? (
            <div className="bg-surface-container-lowest border border-dashed border-outline-variant rounded-2xl p-10 text-center text-on-surface-variant text-body-md">
              No documents uploaded yet. Upload your proposal, manuscript, dataset, or defense slides.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {project.documents.map((doc) => {
                const latest = doc.versions[0];
                return (
                  <div
                    key={doc.id}
                    className="bg-surface-container-lowest border border-outline-variant/50 rounded-2xl p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="px-2.5 py-0.5 rounded-md bg-surface-container-low text-[11px] font-bold text-primary">
                          {doc.docType}
                        </span>
                        <span className="px-2.5 py-0.5 rounded-full bg-primary-fixed text-primary text-xs font-bold">
                          v{doc.currentVersion}
                        </span>
                      </div>
                      <h4 className="font-semibold text-base text-on-surface">{doc.title}</h4>
                      {latest && (
                        <div className="text-[11px] font-mono text-on-surface-variant truncate flex items-center gap-1">
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          SHA-256: {latest.sha256Checksum}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between pt-3 border-t border-outline-variant/30 text-xs">
                      <span className="text-on-surface-variant">
                        Updated {new Date(doc.updatedAt).toLocaleDateString()}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedDocId(doc.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-container-low text-primary font-semibold hover:bg-primary-fixed/60"
                      >
                        <History className="w-3.5 h-3.5" />
                        Versions &amp; Upload
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <DocumentVersionModal
            document={selectedDoc}
            canEdit={canEditArtifacts}
            onClose={() => setSelectedDocId(null)}
            onUploadVersion={async (docId, payload) => {
              await researchApi.uploadDocumentVersion(docId, payload);
              await reloadProject();
            }}
          />
        </div>
      )}

      {activeTab === 'citations' && (
        <div className="space-y-5">
          {canEditArtifacts && (
            <div className="bg-surface-container-lowest border border-outline-variant/40 rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-headline-sm text-on-surface">
                    Add Verified Citation (Crossref &amp; OpenAlex)
                  </h3>
                  <p className="text-xs text-on-surface-variant">
                    Lookup real DOIs or titles via live scholarly registries. Zero fabricated references.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowManualForm((v) => !v)}
                  className="text-xs font-semibold text-primary hover:underline"
                >
                  {showManualForm ? 'Hide Manual Entry' : 'Manual Entry Fallback'}
                </button>
              </div>

              <form onSubmit={handleCitationLookup} className="flex flex-col sm:flex-row gap-2.5">
                <select
                  value={lookupMode}
                  onChange={(e) => setLookupMode(e.target.value as 'doi' | 'q')}
                  className="rounded-xl border border-outline-variant bg-white px-3 py-2 text-xs font-semibold"
                >
                  <option value="doi">DOI Lookup</option>
                  <option value="q">Title / Keyword</option>
                </select>
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-on-surface-variant absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={lookupInput}
                    onChange={(e) => setLookupInput(e.target.value)}
                    placeholder={
                      lookupMode === 'doi'
                        ? 'Paste DOI e.g. 10.1109/CVPR.2016.90'
                        : 'Search e.g. Deep Residual Learning for Image Recognition'
                    }
                    className="w-full rounded-xl border border-outline-variant bg-white pl-9 pr-3 py-2 text-xs"
                  />
                </div>
                <button
                  type="submit"
                  disabled={lookingUpCitations}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container disabled:opacity-60"
                >
                  {lookingUpCitations ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Search className="w-3.5 h-3.5" />
                  )}
                  Verify &amp; Search
                </button>
              </form>

              {citationError && (
                <div className="rounded-xl border border-error/30 bg-error-container px-4 py-2.5 text-xs text-on-error-container">
                  {citationError}
                </div>
              )}

              {citationLookup && (
                <div className="space-y-2.5">
                  {citationLookup.message && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
                      {citationLookup.message}
                      {citationLookup.fallbackRecommended && (
                        <button
                          type="button"
                          onClick={() => setShowManualForm(true)}
                          className="ml-2 font-bold underline"
                        >
                          Open Manual Entry
                        </button>
                      )}
                    </div>
                  )}

                  {citationLookup.results.map((cand, idx) => {
                    const key = cand.doi || `cand-${idx}`;
                    return (
                      <div
                        key={key}
                        className="rounded-xl border border-outline-variant/50 bg-surface-container-low/40 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                              {cand.sourceProvider}
                            </span>
                            {cand.publishedYear && (
                              <span className="text-xs font-semibold text-on-surface-variant">
                                {cand.publishedYear}
                              </span>
                            )}
                            {cand.doi && (
                              <span className="text-[11px] font-mono text-on-surface-variant truncate">
                                {cand.doi}
                              </span>
                            )}
                          </div>
                          <h4 className="text-sm font-semibold text-on-surface">{cand.title}</h4>
                          <p className="text-xs text-on-surface-variant truncate">
                            {cand.authors.join(', ')}
                            {cand.venue ? ` · ${cand.venue}` : ''}
                          </p>
                        </div>

                        <button
                          type="button"
                          disabled={attachingKey === key}
                          onClick={() => handleAttachCandidate(cand, key)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-primary text-on-primary text-xs font-semibold shrink-0 hover:bg-primary-container disabled:opacity-60"
                        >
                          {attachingKey === key ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Plus className="w-3.5 h-3.5" />
                          )}
                          Attach
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {showManualForm && (
                <form
                  onSubmit={handleManualCitationSubmit}
                  className="rounded-xl border border-amber-300 bg-amber-50/40 p-4 space-y-3"
                >
                  <div className="text-xs font-bold text-amber-900">
                    Manual Entry — Marked &ldquo;Unverified External DOI — Manual Entry&rdquo;
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      value={manualTitle}
                      onChange={(e) => setManualTitle(e.target.value)}
                      required
                      placeholder="Paper / Source Title *"
                      className="rounded-lg border border-outline-variant bg-white px-3 py-2 text-xs"
                    />
                    <input
                      type="text"
                      value={manualAuthors}
                      onChange={(e) => setManualAuthors(e.target.value)}
                      required
                      placeholder="Authors (comma separated) *"
                      className="rounded-lg border border-outline-variant bg-white px-3 py-2 text-xs"
                    />
                    <input
                      type="text"
                      value={manualDoi}
                      onChange={(e) => setManualDoi(e.target.value)}
                      placeholder="DOI (optional)"
                      className="rounded-lg border border-outline-variant bg-white px-3 py-2 text-xs"
                    />
                    <input
                      type="text"
                      value={manualVenue}
                      onChange={(e) => setManualVenue(e.target.value)}
                      placeholder="Journal / Conference Venue (optional)"
                      className="rounded-lg border border-outline-variant bg-white px-3 py-2 text-xs"
                    />
                    <input
                      type="number"
                      value={manualYear}
                      onChange={(e) => setManualYear(e.target.value)}
                      min={1900}
                      max={2030}
                      placeholder="Year (e.g. 2025)"
                      className="rounded-lg border border-outline-variant bg-white px-3 py-2 text-xs"
                    />
                    <input
                      type="url"
                      value={manualUrl}
                      onChange={(e) => setManualUrl(e.target.value)}
                      placeholder="Source URL (optional)"
                      className="rounded-lg border border-outline-variant bg-white px-3 py-2 text-xs"
                    />
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={attachingKey === 'manual'}
                      className="px-4 py-1.5 rounded-lg bg-amber-700 text-white text-xs font-semibold hover:bg-amber-800"
                    >
                      Save Manual Citation
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {project.citations.length === 0 ? (
            <div className="bg-surface-container-lowest border border-dashed border-outline-variant rounded-2xl p-10 text-center text-on-surface-variant text-body-md">
              No citations attached yet. Use the Crossref/OpenAlex lookup bar above to verify and attach references.
            </div>
          ) : (
            <div className="space-y-3">
              {project.citations.map((cit) => (
                <VerifiedCitationCard
                  key={cit.id}
                  citation={cit}
                  canDelete={canEditArtifacts}
                  onDelete={async (cid) => {
                    await researchApi.deleteCitation(project.id, cid);
                    await reloadProject();
                  }}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'notes' && (
        <MarkdownNotesEditor
          notes={project.notes}
          canEdit={canEditArtifacts}
          onCreateNote={async (payload) => {
            await researchApi.createNote(project.id, payload);
            await reloadProject();
          }}
          onUpdateNote={async (noteId, patch) => {
            await researchApi.updateNote(project.id, noteId, patch);
            await reloadProject();
          }}
          onDeleteNote={async (noteId) => {
            await researchApi.deleteNote(project.id, noteId);
            await reloadProject();
          }}
        />
      )}

      {activeTab === 'ai' && (
        <ResearchAiAssistant
          projectAbstract={project.abstract}
          citationCount={project.citations.length}
          canSaveNote={canEditArtifacts}
          onRunAssist={(payload) => researchApi.runAiAssist(project.id, payload)}
          onSaveAsNote={async (payload) => {
            await researchApi.createNote(project.id, payload);
            await reloadProject();
          }}
        />
      )}
    </div>
  );
};
