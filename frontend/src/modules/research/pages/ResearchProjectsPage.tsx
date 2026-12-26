import React, { useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  BookMarked,
  CheckCircle2,
  FileText,
  FlaskConical,
  FolderGit2,
  Loader2,
  Plus,
  Search,
  Sparkles,
  Users,
} from 'lucide-react';
import type { AppDispatch } from '../../../store';
import { StatusBadge, type SharedStatusVariant } from '../../../shared/components/StatusBadge';
import { CreateProjectModal } from '../components/CreateProjectModal';
import {
  createResearchProject,
  fetchDepartmentResearchOverview,
  fetchResearchLookups,
  fetchResearchProjects,
  type ResearchState,
} from '../store/researchSlice';
import type {
  CreateResearchProjectPayload,
  ProjectScope,
  ProjectStatus,
} from '../types/research.types';

const STATUS_STYLE: Record<ProjectStatus, { label: string; variant: SharedStatusVariant }> = {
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

function readCurrentRole(): string {
  try {
    const raw = localStorage.getItem('lms_user');
    return raw ? JSON.parse(raw)?.role || 'STUDENT' : 'STUDENT';
  } catch {
    return 'STUDENT';
  }
}

export const ResearchProjectsPage: React.FC = () => {
  const dispatch = useDispatch<AppDispatch>();
  const navigate = useNavigate();
  const location = useLocation();
  const portalBase = resolvePortalBase(location.pathname);
  const userRole = useMemo(() => readCurrentRole(), []);
  const isFacultyOrHod = ['FACULTY', 'HOD', 'COLLEGE_ADMIN', 'SUPER_ADMIN'].includes(userRole);

  const research = useSelector((state: { research?: ResearchState }) => state.research);
  const projects = research?.projects ?? [];
  const departments = research?.departments ?? [];
  const defaultDepartmentId = research?.defaultDepartmentId ?? null;
  const directoryUsers = research?.directoryUsers ?? [];
  const myClassStudents = research?.myClassStudents ?? [];
  const departmentOverview = research?.departmentOverview ?? null;
  const loadingProjects = research?.loadingProjects ?? false;
  const creatingProject = research?.creatingProject ?? false;
  const error = research?.error ?? null;

  const [scope, setScope] = useState<ProjectScope>(
    portalBase === '/hod' ? 'department' : portalBase === '/faculty' ? 'mentored' : 'my',
  );
  const [statusFilter, setStatusFilter] = useState<ProjectStatus | ''>('');
  const [search, setSearch] = useState('');
  const [isCreateOpen, setIsCreateOpen] = useState(false);

  useEffect(() => {
    dispatch(fetchResearchLookups());
    if (isFacultyOrHod) {
      dispatch(fetchDepartmentResearchOverview());
    }
  }, [dispatch, isFacultyOrHod]);

  useEffect(() => {
    const timer = setTimeout(() => {
      dispatch(
        fetchResearchProjects({
          scope,
          status: statusFilter,
          search: search.trim() || undefined,
        }),
      );
    }, 180);
    return () => clearTimeout(timer);
  }, [dispatch, scope, statusFilter, search]);

  const handleCreateProject = async (payload: CreateResearchProjectPayload) => {
    const created = await dispatch(createResearchProject(payload)).unwrap();
    setIsCreateOpen(false);
    navigate(`${portalBase}/research/${created.id}`);
  };

  return (
    <div className="mx-auto max-w-[1440px] p-4 sm:p-6 space-y-6 text-on-surface">
      {/* Page Header */}
      <div className="bg-surface-container-lowest border border-outline-variant/40 rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-2xs">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-primary text-on-primary flex items-center justify-center shadow-sm">
              <FlaskConical className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-headline-md text-on-surface">
                Research &amp; Innovation Workspace
              </h1>
              <p className="text-body-sm text-on-surface-variant">
                Collaborate on academic capstones, version manuscripts with SHA-256 integrity, and curate verified Crossref/OpenAlex citations.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => navigate(`${portalBase}/research/citations`)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-outline-variant bg-white text-label-md font-semibold text-on-surface hover:bg-surface-container-low transition-colors"
          >
            <BookMarked className="w-4 h-4 text-primary" />
            Citation Explorer
          </button>

          {isFacultyOrHod && (
            <button
              type="button"
              onClick={() => setIsCreateOpen(true)}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-on-primary text-label-md font-semibold hover:bg-primary-container transition-colors shadow-sm"
            >
              <Plus className="w-4 h-4" />
              New Research Project
            </button>
          )}
        </div>
      </div>

      {/* HOD / Faculty Department Governance Overview */}
      {isFacultyOrHod && departmentOverview && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-surface-container-lowest border border-outline-variant/40 rounded-2xl p-4">
            <span className="text-label-caps uppercase text-on-surface-variant">
              Department Projects
            </span>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="font-headline-md text-on-surface">
                {departmentOverview.totalProjects}
              </span>
              <span className="text-xs text-primary font-semibold">
                {(departmentOverview.byStatus.ACTIVE || 0) +
                  (departmentOverview.byStatus.PROPOSAL || 0)}{' '}
                In Progress
              </span>
            </div>
          </div>

          <div className="bg-surface-container-lowest border border-outline-variant/40 rounded-2xl p-4">
            <span className="text-label-caps uppercase text-on-surface-variant">
              Milestone Completion Rate
            </span>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="font-headline-md text-emerald-700">
                {departmentOverview.milestoneCompletionRate}%
              </span>
              <span className="text-xs text-on-surface-variant">Approved vs Total</span>
            </div>
          </div>

          <div className="bg-surface-container-lowest border border-outline-variant/40 rounded-2xl p-4">
            <span className="text-label-caps uppercase text-on-surface-variant">
              Under Faculty Review
            </span>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="font-headline-md text-amber-700">
                {departmentOverview.byStatus.UNDER_REVIEW || 0}
              </span>
              <span className="text-xs text-on-surface-variant">Awaiting Evaluation</span>
            </div>
          </div>

          <div className="bg-surface-container-lowest border border-outline-variant/40 rounded-2xl p-4">
            <span className="text-label-caps uppercase text-on-surface-variant">
              Active Faculty Mentors
            </span>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="font-headline-md text-on-surface">
                {departmentOverview.mentorLoad.length}
              </span>
              <span className="text-xs text-on-surface-variant truncate max-w-[140px]">
                {departmentOverview.mentorLoad[0]
                  ? `Top: ${departmentOverview.mentorLoad[0].mentorName}`
                  : 'No assignments yet'}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Scope Tabs & Filters */}
      <div className="bg-surface-container-lowest border border-outline-variant/40 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="inline-flex flex-wrap gap-1.5 bg-surface-container-low p-1 rounded-xl">
          <button
            type="button"
            onClick={() => setScope('my')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
              scope === 'my'
                ? 'bg-white text-primary shadow-2xs'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            My Projects
          </button>
          {isFacultyOrHod && (
            <button
              type="button"
              onClick={() => setScope('mentored')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                scope === 'mentored'
                  ? 'bg-white text-primary shadow-2xs'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              Mentored Projects
            </button>
          )}
          <button
            type="button"
            onClick={() => setScope('department')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
              scope === 'department'
                ? 'bg-white text-primary shadow-2xs'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            Department Showcase
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-on-surface-variant absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title or domain..."
              className="rounded-xl border border-outline-variant bg-white pl-9 pr-3 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/30 w-56"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as ProjectStatus | '')}
            className="rounded-xl border border-outline-variant bg-white px-3 py-2 text-xs font-medium text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/30"
          >
            <option value="">All Statuses</option>
            <option value="PROPOSAL">Proposal</option>
            <option value="ACTIVE">Active</option>
            <option value="UNDER_REVIEW">Under Review</option>
            <option value="COMPLETED">Completed</option>
            <option value="ARCHIVED">Archived</option>
          </select>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-error/30 bg-error-container px-4 py-3 text-body-sm text-on-error-container">
          {error}
        </div>
      )}

      {/* Projects Grid */}
      {loadingProjects ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      ) : projects.length === 0 ? (
        <div className="bg-surface-container-lowest border border-dashed border-outline-variant rounded-2xl p-12 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-primary-fixed text-primary flex items-center justify-center mx-auto">
            <FolderGit2 className="w-6 h-6" />
          </div>
          <h3 className="font-headline-sm text-on-surface">
            {isFacultyOrHod ? 'No Research Projects Found' : 'No Research Projects Assigned Yet'}
          </h3>
          <p className="text-body-sm text-on-surface-variant max-w-md mx-auto">
            {!isFacultyOrHod
              ? 'Your Class Incharge can create a research project, add you to the team, and assign your project role.'
              : scope === 'my'
              ? 'Create a research or capstone project, add students from your class, and assign project roles.'
              : 'No matching projects appear in this view yet.'}
          </p>
          {isFacultyOrHod && (
            <button
              type="button"
              onClick={() => setIsCreateOpen(true)}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-on-primary text-label-md font-semibold hover:bg-primary-container"
            >
              <Plus className="w-4 h-4" />
              Create First Project
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {projects.map((proj) => {
            const st = STATUS_STYLE[proj.status] || STATUS_STYLE.PROPOSAL;
            const milestonePct =
              proj.milestoneCount > 0
                ? Math.round((proj.completedMilestoneCount / proj.milestoneCount) * 100)
                : 0;

            return (
              <div
                key={proj.id}
                onClick={() => navigate(`${portalBase}/research/${proj.id}`)}
                className="group cursor-pointer bg-surface-container-lowest border border-outline-variant/45 rounded-2xl p-5 flex flex-col justify-between gap-4 hover:border-primary/50 hover:shadow-md transition-all"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <span className="px-2.5 py-0.5 rounded-md bg-surface-container-low text-[11px] font-bold text-primary uppercase tracking-wider">
                      {proj.departmentCode || 'DEPT'} · {proj.domain}
                    </span>
                    <StatusBadge label={st.label} variant={st.variant} />
                  </div>

                  <h3 className="font-headline-sm text-on-surface group-hover:text-primary transition-colors line-clamp-2">
                    {proj.title}
                  </h3>

                  <div className="text-xs text-on-surface-variant space-y-1">
                    <div>
                      <span className="font-semibold text-on-surface">Lead:</span>{' '}
                      {proj.ownerName || 'Project Owner'}
                    </div>
                    <div className="flex items-center gap-1">
                      <Sparkles className="w-3.5 h-3.5 text-primary shrink-0" />
                      <span className="font-semibold text-on-surface">Mentor:</span>{' '}
                      {proj.mentorName || 'Unassigned'}
                    </div>
                  </div>
                </div>

                <div className="space-y-3 pt-3 border-t border-outline-variant/30">
                  {/* Milestone Progress */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-on-surface-variant">
                      <span className="inline-flex items-center gap-1 font-medium">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        Milestones ({proj.completedMilestoneCount}/{proj.milestoneCount})
                      </span>
                      <span className="font-bold text-on-surface">{milestonePct}%</span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-surface-container overflow-hidden">
                      <div
                        className="h-full bg-primary transition-all"
                        style={{ width: `${milestonePct}%` }}
                      />
                    </div>
                  </div>

                  {/* Stats Row */}
                  <div className="flex items-center justify-between text-xs text-on-surface-variant">
                    <div className="flex items-center gap-3">
                      <span className="inline-flex items-center gap-1">
                        <Users className="w-3.5 h-3.5" />
                        {proj.memberCount}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <FileText className="w-3.5 h-3.5" />
                        {proj.documentCount}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <BookMarked className="w-3.5 h-3.5" />
                        {proj.citationCount}
                      </span>
                    </div>
                    {proj.myRole && (
                      <span className="px-2 py-0.5 rounded bg-primary-fixed/70 text-on-primary-fixed text-[10px] font-bold">
                        {proj.myRole.replace('_', ' ')}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Project Creation Modal (Class Incharge / Faculty / HOD only) */}
      {isFacultyOrHod && (
        <CreateProjectModal
          isOpen={isCreateOpen}
          onClose={() => setIsCreateOpen(false)}
          departments={departments}
          defaultDepartmentId={defaultDepartmentId}
          directoryUsers={directoryUsers}
          myClassStudents={myClassStudents}
          isSubmitting={creatingProject}
          onSubmit={handleCreateProject}
        />
      )}
    </div>
  );
};
