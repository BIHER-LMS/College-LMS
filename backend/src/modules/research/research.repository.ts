import prisma from '../../config/database';
import { AppError } from '../../utils/errors';
import { ErrorCodes } from '../../utils/response';
import type { UnifiedActorContext } from '../../shared/auth/unifiedContext';
import type {
  CitationProvider,
  MemberRole,
  MilestoneStatus,
  ProjectStatus,
  ResearchCitationDTO,
  ResearchCustomRoleDTO,
  ResearchDocumentDTO,
  ResearchDocumentVersionDTO,
  ResearchMilestoneDTO,
  ResearchNoteDTO,
  ResearchProjectDetailDTO,
  ResearchProjectMemberDTO,
  ResearchProjectSummaryDTO,
} from './research.validation';

export interface ActorProfile {
  uid: string;
  collegeId: string | null;
  departmentId: string | null;
  displayName: string;
  email: string;
  role: string | null;
}

export interface ProjectAccessContext {
  project: {
    id: string;
    collegeId: string;
    departmentId: string;
    departmentName: string | null;
    departmentCode: string | null;
    ownerUid: string;
    mentorFacultyUid: string | null;
    title: string;
    abstract: string;
    domain: string;
    status: ProjectStatus;
    currentVersion: number;
    createdAt: string;
    updatedAt: string;
  };
  memberRole: MemberRole | null;
  isHodOfDept: boolean;
  effectiveRole: MemberRole | 'HOD' | null;
}

const DEFAULT_MILESTONES: Array<{ title: string; description: string }> = [
  {
    title: 'Proposal & Problem Statement',
    description: 'Define research problem, objectives, and initial scope for mentor approval.',
  },
  {
    title: 'Literature Review',
    description: 'Curate Crossref/OpenAlex verified citations and synthesize prior art.',
  },
  {
    title: 'Prototype & Experimentation',
    description: 'Develop core implementation, datasets, and reproducible benchmarks.',
  },
  {
    title: 'Final Manuscript',
    description: 'Upload camera-ready manuscript with SHA-256 verification.',
  },
  {
    title: 'Defense Presentation',
    description: 'Prepare final slide deck and complete oral defense review.',
  },
];

function mapProjectRow(row: any, myRole: MemberRole | 'HOD' | null = null): ResearchProjectSummaryDTO {
  return {
    id: row.id,
    collegeId: row.college_id,
    departmentId: row.department_id,
    departmentName: row.department_name ?? undefined,
    departmentCode: row.department_code ?? undefined,
    ownerUid: row.owner_uid,
    ownerName: row.owner_name ?? undefined,
    mentorFacultyUid: row.mentor_faculty_uid ?? null,
    mentorName: row.mentor_name ?? null,
    title: row.title,
    domain: row.domain,
    status: row.status as ProjectStatus,
    currentVersion: Number(row.current_version ?? 1),
    myRole: (row.my_role ?? myRole ?? null) as MemberRole | 'HOD' | null,
    memberCount: Number(row.member_count ?? 0),
    milestoneCount: Number(row.milestone_count ?? 0),
    completedMilestoneCount: Number(row.completed_milestone_count ?? 0),
    documentCount: Number(row.document_count ?? 0),
    citationCount: Number(row.citation_count ?? 0),
    noteCount: Number(row.note_count ?? 0),
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

function mapMilestoneRow(row: any): ResearchMilestoneDTO {
  return {
    id: row.id,
    projectId: row.project_id,
    title: row.title,
    description: row.description ?? null,
    dueDate: row.due_date ? new Date(row.due_date).toISOString().slice(0, 10) : null,
    status: row.status as MilestoneStatus,
    facultyFeedback: row.faculty_feedback ?? null,
    completedAt: row.completed_at ? new Date(row.completed_at).toISOString() : null,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

function mapCitationRow(row: any): ResearchCitationDTO {
  const parsedAuthors = Array.isArray(row.authors)
    ? row.authors.map(String)
    : typeof row.authors === 'string'
    ? JSON.parse(row.authors)
    : [];
  const parsedMeta =
    row.verified_metadata && typeof row.verified_metadata === 'object'
      ? row.verified_metadata
      : typeof row.verified_metadata === 'string'
      ? JSON.parse(row.verified_metadata)
      : {};

  return {
    id: row.id,
    projectId: row.project_id,
    doi: row.doi ?? null,
    sourceProvider: row.source_provider as CitationProvider,
    title: row.title,
    authors: parsedAuthors,
    venue: row.venue ?? null,
    publishedYear: row.published_year != null ? Number(row.published_year) : null,
    sourceUrl: row.source_url ?? null,
    verifiedMetadata: parsedMeta,
    bibtex: row.bibtex ?? null,
    aiSummary: row.ai_summary ?? null,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

function mapNoteRow(row: any): ResearchNoteDTO {
  return {
    id: row.id,
    projectId: row.project_id,
    authorUid: row.author_uid,
    authorName: row.author_name ?? undefined,
    title: row.title,
    markdownBody: row.markdown_body,
    tags: Array.isArray(row.tags) ? row.tags.map(String) : [],
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

export class ResearchRepository {
  async resolveActorProfile(actor: UnifiedActorContext): Promise<ActorProfile> {
    const authed = await prisma.authedUser.findUnique({
      where: { uid: actor.firebaseUid },
      select: {
        uid: true,
        college_id: true,
        department_id: true,
        display_name: true,
        email: true,
        role: true,
      },
    });

    let departmentId = authed?.department_id ?? null;
    const collegeId = authed?.college_id ?? actor.collegeId;

    // HODs might be linked via departments.hod_uid even if authed_users.department_id is null
    if (!departmentId && actor.roles.includes('HOD') && collegeId) {
      const hodDept = await prisma.department.findFirst({
        where: { college_id: collegeId, hod_uid: actor.firebaseUid, is_active: true },
        select: { id: true },
      });
      departmentId = hodDept?.id ?? null;
    }

    return {
      uid: actor.firebaseUid,
      collegeId,
      departmentId,
      displayName: authed?.display_name || actor.email.split('@')[0],
      email: authed?.email || actor.email,
      role: authed?.role ?? actor.primaryRole,
    };
  }

  async listCollegeDepartments(collegeId: string) {
    return prisma.department.findMany({
      where: { college_id: collegeId, is_active: true },
      orderBy: { name: 'asc' },
      select: { id: true, name: true, code: true, hod_uid: true },
    });
  }

  async searchCollegeDirectory(
    collegeId: string,
    filters: {
      role?: 'STUDENT' | 'FACULTY' | 'HOD' | 'ALL';
      departmentId?: string;
      myClassOnly?: boolean;
      actorUid?: string;
      q?: string;
    },
  ) {
    const where: any = {
      college_id: collegeId,
      approval_status: 'APPROVED',
    };

    if (filters.myClassOnly && filters.actorUid) {
      const classRows: any[] = await prisma.$queryRawUnsafe(
        `SELECT id FROM classes WHERE faculty_uid = $1 AND is_active IS NOT FALSE`,
        filters.actorUid,
      );
      const classIds = Array.isArray(classRows) ? classRows.map((c) => c.id).filter(Boolean) : [];
      if (classIds.length === 0) {
        return [];
      }
      where.class_id = { in: classIds };
      where.role = 'STUDENT';
    } else if (filters.role && filters.role !== 'ALL') {
      where.role = filters.role;
    } else {
      where.role = { in: ['STUDENT', 'FACULTY', 'HOD'] };
    }

    if (filters.departmentId) {
      where.department_id = filters.departmentId;
    }

    if (filters.q) {
      where.OR = [
        { display_name: { contains: filters.q, mode: 'insensitive' } },
        { email: { contains: filters.q, mode: 'insensitive' } },
        { register_number: { contains: filters.q, mode: 'insensitive' } },
      ];
    }

    return prisma.authedUser.findMany({
      where,
      take: 30,
      orderBy: [{ role: 'asc' }, { display_name: 'asc' }],
      select: {
        uid: true,
        email: true,
        display_name: true,
        role: true,
        department_id: true,
        register_number: true,
      },
    });
  }

  async createProject(params: {
    collegeId: string;
    ownerUid: string;
    departmentId: string;
    classId?: string | null;
    title: string;
    abstract: string;
    domain: string;
    mentorFacultyUid?: string | null;
    coAuthorUids: string[];
    seedDefaultMilestones: boolean;
  }): Promise<ResearchProjectSummaryDTO> {
    // Deduplicate co-authors before parallel verification
    const uniqueCoAuthors = Array.from(
      new Set(
        params.coAuthorUids.filter(
          (uid) => uid !== params.ownerUid && uid !== params.mentorFacultyUid,
        ),
      ),
    );

    // Run department, mentor, and co-author checks concurrently
    const [dept, mentor, matchedCoAuthors] = await Promise.all([
      prisma.department.findFirst({
        where: { id: params.departmentId, college_id: params.collegeId, is_active: true },
        select: { id: true, name: true, code: true },
      }),
      params.mentorFacultyUid
        ? prisma.authedUser.findFirst({
            where: {
              uid: params.mentorFacultyUid,
              college_id: params.collegeId,
              role: { in: ['FACULTY', 'HOD'] },
            },
            select: { uid: true },
          })
        : Promise.resolve(null),
      uniqueCoAuthors.length > 0
        ? prisma.authedUser.findMany({
            where: {
              uid: { in: uniqueCoAuthors },
              college_id: params.collegeId,
            },
            select: { uid: true },
          })
        : Promise.resolve([]),
    ]);

    if (!dept) {
      throw new AppError(400, ErrorCodes.VALIDATION_ERROR, 'Selected department does not belong to your college');
    }
    if (params.mentorFacultyUid && !mentor) {
      throw new AppError(400, ErrorCodes.VALIDATION_ERROR, 'Selected mentor must be an active Faculty/HOD in your college');
    }
    if (uniqueCoAuthors.length > 0 && matchedCoAuthors.length !== uniqueCoAuthors.length) {
      throw new AppError(
        400,
        ErrorCodes.VALIDATION_ERROR,
        'One or more invited co-authors do not belong to your college',
      );
    }

    const createdProject = await prisma.$transaction(async (tx: any) => {
      const rows: any[] = await tx.$queryRawUnsafe(
        `
        INSERT INTO research_projects (
          college_id, department_id, class_id, owner_uid, mentor_faculty_uid,
          title, abstract, domain, status, current_version, created_at, updated_at
        )
        VALUES ($1, $2::uuid, $3::uuid, $4, $5, $6, $7, $8, 'PROPOSAL', 1, NOW(), NOW())
        RETURNING id, college_id, department_id, class_id, owner_uid, mentor_faculty_uid, title, domain, status, current_version, created_at, updated_at
        `,
        params.collegeId,
        params.departmentId,
        params.classId ?? null,
        params.ownerUid,
        params.mentorFacultyUid ?? null,
        params.title,
        params.abstract,
        params.domain,
      );

      const proj = rows[0];
      if (!proj) {
        throw new AppError(500, ErrorCodes.INTERNAL_ERROR, 'Failed to create research project');
      }

      // Batch insert OWNER, MENTOR, and CO_AUTHOR members in 1 round-trip
      const memberRows: Array<{ uid: string; role: string }> = [
        { uid: params.ownerUid, role: 'OWNER' },
      ];
      if (params.mentorFacultyUid && params.mentorFacultyUid !== params.ownerUid) {
        memberRows.push({ uid: params.mentorFacultyUid, role: 'MENTOR' });
      }
      for (const coUid of uniqueCoAuthors) {
        memberRows.push({ uid: coUid, role: 'CO_AUTHOR' });
      }

      const memberPlaceholders: string[] = [];
      const memberArgs: any[] = [proj.id];
      memberRows.forEach((m, i) => {
        const base = i * 2 + 2;
        memberPlaceholders.push(`($1::uuid, $${base}, $${base + 1}, NOW())`);
        memberArgs.push(m.uid, m.role);
      });

      await tx.$executeRawUnsafe(
        `
        INSERT INTO research_project_members (project_id, user_uid, member_role, joined_at)
        VALUES ${memberPlaceholders.join(', ')}
        ON CONFLICT (project_id, user_uid) DO NOTHING
        `,
        ...memberArgs,
      );

      // Batch insert all 5 academic milestones in 1 round-trip
      if (params.seedDefaultMilestones && DEFAULT_MILESTONES.length > 0) {
        const msPlaceholders: string[] = [];
        const msArgs: any[] = [proj.id];
        DEFAULT_MILESTONES.forEach((m, i) => {
          const base = i * 2 + 2;
          msPlaceholders.push(`($1::uuid, $${base}, $${base + 1}, 'PENDING', NOW(), NOW())`);
          msArgs.push(m.title, m.description);
        });

        await tx.$executeRawUnsafe(
          `
          INSERT INTO research_milestones (
            project_id, title, description, status, created_at, updated_at
          )
          VALUES ${msPlaceholders.join(', ')}
          `,
          ...msArgs,
        );
      }

      return proj;
    });

    const memberCount =
      1 +
      (params.mentorFacultyUid && params.mentorFacultyUid !== params.ownerUid ? 1 : 0) +
      uniqueCoAuthors.length;

    return {
      ...mapProjectRow(createdProject, 'OWNER'),
      departmentName: dept.name,
      departmentCode: dept.code,
      memberCount,
      milestoneCount: params.seedDefaultMilestones ? DEFAULT_MILESTONES.length : 0,
      completedMilestoneCount: 0,
    };
  }

  async listProjects(params: {
    collegeId: string;
    actorUid: string;
    actorDeptId: string | null;
    isHod: boolean;
    isFacultyOrHod: boolean;
    scope: 'my' | 'mentored' | 'department';
    status?: ProjectStatus;
    search?: string;
    skip: number;
    limit: number;
  }): Promise<{ items: ResearchProjectSummaryDTO[]; total: number }> {
    const conditions: string[] = ['p.college_id = $1'];
    const args: any[] = [params.collegeId];
    let idx = 2;

    if (params.scope === 'my') {
      conditions.push(`EXISTS (SELECT 1 FROM research_project_members m_self WHERE m_self.project_id = p.id AND m_self.user_uid = $${idx})`);
      args.push(params.actorUid);
      idx++;
    } else if (params.scope === 'mentored') {
      conditions.push(`(p.mentor_faculty_uid = $${idx} OR EXISTS (SELECT 1 FROM research_project_members m_ment WHERE m_ment.project_id = p.id AND m_ment.user_uid = $${idx} AND m_ment.member_role = 'MENTOR'))`);
      args.push(params.actorUid);
      idx++;
    } else if (params.scope === 'department') {
      if (!params.actorDeptId) {
        return { items: [], total: 0 };
      }
      conditions.push(`p.department_id = $${idx}::uuid`);
      args.push(params.actorDeptId);
      idx++;
      if (!params.isFacultyOrHod) {
        // Students in department showcase only see active/completed showcase or own projects
        conditions.push(`(p.status IN ('ACTIVE', 'COMPLETED') OR EXISTS (SELECT 1 FROM research_project_members m_vis WHERE m_vis.project_id = p.id AND m_vis.user_uid = $${idx}))`);
        args.push(params.actorUid);
        idx++;
      }
    }

    if (params.status) {
      conditions.push(`p.status = $${idx}`);
      args.push(params.status);
      idx++;
    }

    if (params.search) {
      conditions.push(`(p.title ILIKE $${idx} OR p.domain ILIKE $${idx})`);
      args.push(`%${params.search}%`);
      idx++;
    }

    const whereClause = conditions.join(' AND ');

    const countRows: any[] = await prisma.$queryRawUnsafe(
      `SELECT COUNT(*)::int AS total FROM research_projects p WHERE ${whereClause}`,
      ...args,
    );
    const total = Number(countRows[0]?.total ?? 0);
    if (total === 0) {
      return { items: [], total: 0 };
    }

    const actorUidParamIdx = idx;
    const limitParamIdx = idx + 1;
    const offsetParamIdx = idx + 2;

    const rows: any[] = await prisma.$queryRawUnsafe(
      `
      SELECT
        p.id, p.college_id, p.department_id, p.owner_uid, p.mentor_faculty_uid,
        p.title, p.domain, p.status, p.current_version, p.created_at, p.updated_at,
        d.name AS department_name, d.code AS department_code,
        u_own.display_name AS owner_name,
        u_men.display_name AS mentor_name,
        (SELECT m.member_role FROM research_project_members m WHERE m.project_id = p.id AND m.user_uid = $${actorUidParamIdx} LIMIT 1) AS my_role,
        (SELECT COUNT(*)::int FROM research_project_members m WHERE m.project_id = p.id) AS member_count,
        (SELECT COUNT(*)::int FROM research_milestones ms WHERE ms.project_id = p.id) AS milestone_count,
        (SELECT COUNT(*)::int FROM research_milestones ms WHERE ms.project_id = p.id AND ms.status = 'APPROVED') AS completed_milestone_count,
        (SELECT COUNT(*)::int FROM research_documents rd WHERE rd.project_id = p.id) AS document_count,
        (SELECT COUNT(*)::int FROM research_citations rc WHERE rc.project_id = p.id) AS citation_count,
        (SELECT COUNT(*)::int FROM research_notes rn WHERE rn.project_id = p.id) AS note_count
      FROM research_projects p
      LEFT JOIN departments d ON d.id = p.department_id
      LEFT JOIN authed_users u_own ON u_own.uid = p.owner_uid
      LEFT JOIN authed_users u_men ON u_men.uid = p.mentor_faculty_uid
      WHERE ${whereClause}
      ORDER BY p.updated_at DESC
      LIMIT $${limitParamIdx} OFFSET $${offsetParamIdx}
      `,
      ...args,
      params.actorUid,
      params.limit,
      params.skip,
    );

    const items = rows.map((row) =>
      mapProjectRow(
        row,
        row.my_role ?? (params.isHod && row.department_id === params.actorDeptId ? 'HOD' : null),
      ),
    );

    return { items, total };
  }

  async getProjectAccess(
    projectId: string,
    actor: UnifiedActorContext,
    actorProfile?: ActorProfile,
  ): Promise<ProjectAccessContext> {
    const profile = actorProfile || (await this.resolveActorProfile(actor));

    const rows: any[] = await prisma.$queryRawUnsafe(
      `
      SELECT
        p.id, p.college_id, p.department_id, p.owner_uid, p.mentor_faculty_uid,
        p.title, p.abstract, p.domain, p.status, p.current_version, p.created_at, p.updated_at,
        d.name AS department_name, d.code AS department_code,
        m.member_role AS member_role
      FROM research_projects p
      LEFT JOIN departments d ON d.id = p.department_id
      LEFT JOIN research_project_members m ON m.project_id = p.id AND m.user_uid = $2
      WHERE p.id = $1::uuid
      LIMIT 1
      `,
      projectId,
      actor.firebaseUid,
    );

    const row = rows[0];
    if (!row) {
      throw new AppError(404, ErrorCodes.NOT_FOUND, 'Research project not found');
    }

    if (!actor.isSuperAdmin && row.college_id !== actor.collegeId) {
      throw new AppError(404, ErrorCodes.NOT_FOUND, 'Research project not found');
    }

    const memberRole = (row.member_role ?? null) as MemberRole | null;
    const isHodOfDept =
      actor.roles.includes('HOD') &&
      Boolean(profile.departmentId && profile.departmentId === row.department_id);

    if (!memberRole && !isHodOfDept && !actor.isSuperAdmin) {
      throw new AppError(403, ErrorCodes.FORBIDDEN, 'You are not a member of this research project');
    }

    return {
      project: {
        id: row.id,
        collegeId: row.college_id,
        departmentId: row.department_id,
        departmentName: row.department_name ?? null,
        departmentCode: row.department_code ?? null,
        ownerUid: row.owner_uid,
        mentorFacultyUid: row.mentor_faculty_uid ?? null,
        title: row.title,
        abstract: row.abstract,
        domain: row.domain,
        status: row.status as ProjectStatus,
        currentVersion: Number(row.current_version ?? 1),
        createdAt: new Date(row.created_at).toISOString(),
        updatedAt: new Date(row.updated_at).toISOString(),
      },
      memberRole,
      isHodOfDept,
      effectiveRole: memberRole ?? (isHodOfDept ? 'HOD' : null),
    };
  }

  async getProjectDetail(projectId: string, access: ProjectAccessContext): Promise<ResearchProjectDetailDTO> {
    const [memberRows, milestoneRows, docRows, citationRows, noteRows, roleRows] = (await Promise.all([
      prisma.$queryRawUnsafe(
        `
        SELECT
          m.id, m.project_id, m.user_uid, m.member_role, m.custom_role_id, m.joined_at,
          r.name AS custom_role_name,
          COALESCE(u.display_name, split_part(u.email, '@', 1)) AS display_name,
          COALESCE(u.email, '') AS email,
          u.role AS user_role,
          u.register_number
        FROM research_project_members m
        LEFT JOIN research_project_roles r ON r.id = m.custom_role_id
        LEFT JOIN authed_users u ON u.uid = m.user_uid
        WHERE m.project_id = $1::uuid
        ORDER BY
          CASE m.member_role
            WHEN 'OWNER' THEN 1
            WHEN 'MENTOR' THEN 2
            WHEN 'CO_AUTHOR' THEN 3
            ELSE 4
          END,
          m.joined_at ASC
        `,
        projectId,
      ),
      prisma.$queryRawUnsafe(
        `
        SELECT id, project_id, title, description, due_date, status, faculty_feedback, completed_at, created_at, updated_at
        FROM research_milestones
        WHERE project_id = $1::uuid
        ORDER BY due_date ASC NULLS LAST, created_at ASC
        `,
        projectId,
      ),
      prisma.$queryRawUnsafe(
        `
        SELECT
          d.id, d.project_id, d.uploaded_by_uid, d.title, d.doc_type, d.current_version,
          d.retention_until, d.created_at, d.updated_at,
          COALESCE(u.display_name, split_part(u.email, '@', 1)) AS uploaded_by_name
        FROM research_documents d
        LEFT JOIN authed_users u ON u.uid = d.uploaded_by_uid
        WHERE d.project_id = $1::uuid
        ORDER BY d.updated_at DESC
        `,
        projectId,
      ),
      prisma.$queryRawUnsafe(
        `
        SELECT id, project_id, doi, source_provider, title, authors, venue, published_year, source_url, verified_metadata, bibtex, ai_summary, created_at
        FROM research_citations
        WHERE project_id = $1::uuid
        ORDER BY published_year DESC NULLS LAST, created_at DESC
        `,
        projectId,
      ),
      prisma.$queryRawUnsafe(
        `
        SELECT
          n.id, n.project_id, n.author_uid, n.title, n.markdown_body, n.tags, n.created_at, n.updated_at,
          COALESCE(u.display_name, split_part(u.email, '@', 1)) AS author_name
        FROM research_notes n
        LEFT JOIN authed_users u ON u.uid = n.author_uid
        WHERE n.project_id = $1::uuid
        ORDER BY n.updated_at DESC
        `,
        projectId,
      ),
      prisma.$queryRawUnsafe(
        `
        SELECT id, project_id, name, description, permissions_level, created_by_uid, created_at
        FROM research_project_roles
        WHERE project_id = $1::uuid
        ORDER BY created_at ASC
        `,
        projectId,
      ),
    ])) as [any[], any[], any[], any[], any[], any[]];

    const docIds = docRows.map((d) => d.id);
    const versionRows: any[] =
      docIds.length > 0
        ? await prisma.$queryRawUnsafe(
            `
            SELECT
              v.id, v.document_id, v.version_number, v.file_url, v.public_id,
              v.file_size_bytes, v.sha256_checksum, v.changelog, v.uploaded_by_uid, v.created_at,
              COALESCE(u.display_name, split_part(u.email, '@', 1)) AS uploaded_by_name
            FROM research_document_versions v
            LEFT JOIN authed_users u ON u.uid = v.uploaded_by_uid
            WHERE v.document_id = ANY($1::uuid[])
            ORDER BY v.version_number DESC
            `,
            docIds,
          )
        : [];

    const versionsByDoc = new Map<string, ResearchDocumentVersionDTO[]>();
    for (const v of versionRows) {
      const list = versionsByDoc.get(v.document_id) || [];
      list.push({
        id: v.id,
        documentId: v.document_id,
        versionNumber: Number(v.version_number),
        fileUrl: v.file_url,
        publicId: v.public_id,
        fileSizeBytes: Number(v.file_size_bytes),
        sha256Checksum: String(v.sha256_checksum).trim(),
        changelog: v.changelog ?? null,
        uploadedByUid: v.uploaded_by_uid,
        uploadedByName: v.uploaded_by_name ?? undefined,
        createdAt: new Date(v.created_at).toISOString(),
      });
      versionsByDoc.set(v.document_id, list);
    }

    const customRoles: ResearchCustomRoleDTO[] = (Array.isArray(roleRows) ? roleRows : []).map((r) => ({
      id: r.id,
      projectId: r.project_id,
      name: r.name,
      description: r.description ?? null,
      permissionsLevel: (r.permissions_level === 'REVIEWER' ? 'REVIEWER' : 'CO_AUTHOR') as 'CO_AUTHOR' | 'REVIEWER',
      createdByUid: r.created_by_uid,
      createdAt: new Date(r.created_at).toISOString(),
    }));

    const members: ResearchProjectMemberDTO[] = memberRows.map((m) => ({
      id: m.id,
      projectId: m.project_id,
      userUid: m.user_uid,
      memberRole: m.member_role as MemberRole,
      customRoleId: m.custom_role_id ?? null,
      customRoleName: m.custom_role_name ?? null,
      joinedAt: new Date(m.joined_at).toISOString(),
      displayName: m.display_name,
      email: m.email,
      userRole: m.user_role ?? null,
      registerNumber: m.register_number ?? null,
    }));

    const milestones = milestoneRows.map(mapMilestoneRow);
    const documents: ResearchDocumentDTO[] = docRows.map((d) => ({
      id: d.id,
      projectId: d.project_id,
      uploadedByUid: d.uploaded_by_uid,
      uploadedByName: d.uploaded_by_name ?? undefined,
      title: d.title,
      docType: d.doc_type,
      currentVersion: Number(d.current_version),
      retentionUntil: d.retention_until
        ? new Date(d.retention_until).toISOString().slice(0, 10)
        : null,
      createdAt: new Date(d.created_at).toISOString(),
      updatedAt: new Date(d.updated_at).toISOString(),
      versions: versionsByDoc.get(d.id) || [],
    }));
    const citations = citationRows.map(mapCitationRow);
    const notes = noteRows.map(mapNoteRow);

    const owner = members.find((m) => m.userUid === access.project.ownerUid);
    const mentor = access.project.mentorFacultyUid
      ? members.find((m) => m.userUid === access.project.mentorFacultyUid)
      : undefined;

    return {
      id: access.project.id,
      collegeId: access.project.collegeId,
      departmentId: access.project.departmentId,
      departmentName: access.project.departmentName ?? undefined,
      departmentCode: access.project.departmentCode ?? undefined,
      ownerUid: access.project.ownerUid,
      ownerName: owner?.displayName,
      mentorFacultyUid: access.project.mentorFacultyUid,
      mentorName: mentor?.displayName ?? null,
      title: access.project.title,
      abstract: access.project.abstract,
      domain: access.project.domain,
      status: access.project.status,
      currentVersion: access.project.currentVersion,
      myRole: access.effectiveRole,
      memberCount: members.length,
      milestoneCount: milestones.length,
      completedMilestoneCount: milestones.filter((m) => m.status === 'APPROVED').length,
      documentCount: documents.length,
      citationCount: citations.length,
      noteCount: notes.length,
      createdAt: access.project.createdAt,
      updatedAt: access.project.updatedAt,
      customRoles,
      members,
      milestones,
      documents,
      citations,
      notes,
    };
  }

  async updateProject(
    projectId: string,
    collegeId: string,
    patch: {
      title?: string;
      abstract?: string;
      domain?: string;
      status?: ProjectStatus;
      mentorFacultyUid?: string | null;
    },
  ) {
    if (patch.mentorFacultyUid) {
      const mentor = await prisma.authedUser.findFirst({
        where: {
          uid: patch.mentorFacultyUid,
          college_id: collegeId,
          role: { in: ['FACULTY', 'HOD'] },
        },
        select: { uid: true },
      });
      if (!mentor) {
        throw new AppError(400, ErrorCodes.VALIDATION_ERROR, 'Selected mentor must be Faculty/HOD in your college');
      }
    }

    const sets: string[] = ['updated_at = NOW()'];
    const args: any[] = [projectId];
    let idx = 2;

    if (patch.title !== undefined) {
      sets.push(`title = $${idx++}`);
      args.push(patch.title);
    }
    if (patch.abstract !== undefined) {
      sets.push(`abstract = $${idx++}`);
      args.push(patch.abstract);
    }
    if (patch.domain !== undefined) {
      sets.push(`domain = $${idx++}`);
      args.push(patch.domain);
    }
    if (patch.status !== undefined) {
      sets.push(`status = $${idx++}`);
      args.push(patch.status);
    }
    if (patch.mentorFacultyUid !== undefined) {
      sets.push(`mentor_faculty_uid = $${idx++}`);
      args.push(patch.mentorFacultyUid);
    }

    await prisma.$transaction(async (tx: any) => {
      await tx.$executeRawUnsafe(
        `UPDATE research_projects SET ${sets.join(', ')} WHERE id = $1::uuid`,
        ...args,
      );
      if (patch.mentorFacultyUid !== undefined) {
        if (patch.mentorFacultyUid) {
          await tx.$executeRawUnsafe(
            `DELETE FROM research_project_members WHERE project_id = $1::uuid AND member_role = 'MENTOR' AND user_uid <> $2`,
            projectId,
            patch.mentorFacultyUid,
          );
          await tx.$executeRawUnsafe(
            `
            INSERT INTO research_project_members (project_id, user_uid, member_role, joined_at)
            VALUES ($1::uuid, $2, 'MENTOR', NOW())
            ON CONFLICT (project_id, user_uid) DO UPDATE SET member_role = 'MENTOR'
            `,
            projectId,
            patch.mentorFacultyUid,
          );
        } else {
          await tx.$executeRawUnsafe(
            `DELETE FROM research_project_members WHERE project_id = $1::uuid AND member_role = 'MENTOR'`,
            projectId,
          );
        }
      }
    });
  }

  async createCustomRole(
    projectId: string,
    createdByUid: string,
    input: { name: string; description?: string; permissionsLevel: 'CO_AUTHOR' | 'REVIEWER' },
  ): Promise<ResearchCustomRoleDTO> {
    const rows: any[] = await prisma.$queryRawUnsafe(
      `
      INSERT INTO research_project_roles (project_id, name, description, permissions_level, created_by_uid, created_at)
      VALUES ($1::uuid, $2, $3, $4, $5, NOW())
      ON CONFLICT (project_id, name) DO UPDATE
        SET description = EXCLUDED.description,
            permissions_level = EXCLUDED.permissions_level
      RETURNING id, project_id, name, description, permissions_level, created_by_uid, created_at
      `,
      projectId,
      input.name,
      input.description ?? null,
      input.permissionsLevel,
      createdByUid,
    );
    const r = rows[0];
    return {
      id: r.id,
      projectId: r.project_id,
      name: r.name,
      description: r.description ?? null,
      permissionsLevel: r.permissions_level,
      createdByUid: r.created_by_uid,
      createdAt: new Date(r.created_at).toISOString(),
    };
  }

  async deleteCustomRole(projectId: string, roleId: string): Promise<void> {
    await prisma.$executeRawUnsafe(
      `DELETE FROM research_project_roles WHERE id = $1::uuid AND project_id = $2::uuid`,
      roleId,
      projectId,
    );
  }

  async addMember(
    projectId: string,
    collegeId: string,
    userUid: string,
    memberRole: 'CO_AUTHOR' | 'MENTOR' | 'REVIEWER',
    customRoleId: string | null = null,
  ): Promise<ResearchProjectMemberDTO> {
    const user = await prisma.authedUser.findFirst({
      where: { uid: userUid, college_id: collegeId },
      select: { uid: true, display_name: true, email: true, role: true, register_number: true },
    });
    if (!user) {
      throw new AppError(404, ErrorCodes.NOT_FOUND, 'User not found in your college');
    }
    if (memberRole === 'MENTOR' && !['FACULTY', 'HOD'].includes(user.role || '')) {
      throw new AppError(400, ErrorCodes.VALIDATION_ERROR, 'Only Faculty or HOD users can be assigned as Mentor');
    }

    let resolvedMemberRole = memberRole;
    let resolvedCustomRoleId: string | null = null;
    let resolvedCustomRoleName: string | null = null;

    if (customRoleId && memberRole !== 'MENTOR') {
      const roleRows: any[] = await prisma.$queryRawUnsafe(
        `SELECT id, name, permissions_level FROM research_project_roles WHERE id = $1::uuid AND project_id = $2::uuid`,
        customRoleId,
        projectId,
      );
      if (!roleRows[0]) {
        throw new AppError(404, ErrorCodes.NOT_FOUND, 'Custom project role not found');
      }
      resolvedCustomRoleId = roleRows[0].id;
      resolvedCustomRoleName = roleRows[0].name;
      resolvedMemberRole = roleRows[0].permissions_level;
    }

    const rows: any[] = await prisma.$transaction(async (tx: any) => {
      const res = await tx.$queryRawUnsafe(
        `
        INSERT INTO research_project_members (project_id, user_uid, member_role, custom_role_id, joined_at)
        VALUES ($1::uuid, $2, $3, $4::uuid, NOW())
        ON CONFLICT (project_id, user_uid) DO UPDATE
          SET member_role = EXCLUDED.member_role,
              custom_role_id = EXCLUDED.custom_role_id
        RETURNING id, project_id, user_uid, member_role, custom_role_id, joined_at
        `,
        projectId,
        userUid,
        resolvedMemberRole,
        resolvedCustomRoleId,
      );
      if (resolvedMemberRole === 'MENTOR') {
        await tx.$executeRawUnsafe(
          `DELETE FROM research_project_members WHERE project_id = $1::uuid AND member_role = 'MENTOR' AND user_uid <> $2`,
          projectId,
          userUid,
        );
        await tx.$executeRawUnsafe(
          `UPDATE research_projects SET mentor_faculty_uid = $2, updated_at = NOW() WHERE id = $1::uuid`,
          projectId,
          userUid,
        );
      }
      return res;
    });

    const m = rows[0];
    return {
      id: m.id,
      projectId: m.project_id,
      userUid: m.user_uid,
      memberRole: m.member_role,
      customRoleId: m.custom_role_id ?? resolvedCustomRoleId,
      customRoleName: resolvedCustomRoleName,
      joinedAt: new Date(m.joined_at).toISOString(),
      displayName: user.display_name || user.email.split('@')[0],
      email: user.email,
      userRole: user.role,
      registerNumber: user.register_number,
    };
  }

  async removeMember(projectId: string, userUid: string, ownerUid: string): Promise<void> {
    if (userUid === ownerUid) {
      throw new AppError(400, ErrorCodes.VALIDATION_ERROR, 'Project owner cannot be removed');
    }
    await prisma.$transaction(async (tx: any) => {
      await tx.$executeRawUnsafe(
        `DELETE FROM research_project_members WHERE project_id = $1::uuid AND user_uid = $2`,
        projectId,
        userUid,
      );
      await tx.$executeRawUnsafe(
        `UPDATE research_projects SET mentor_faculty_uid = NULL, updated_at = NOW() WHERE id = $1::uuid AND mentor_faculty_uid = $2`,
        projectId,
        userUid,
      );
    });
  }

  async updateMemberRole(
    projectId: string,
    targetUserUid: string,
    ownerUid: string,
    newRole: 'CO_AUTHOR' | 'REVIEWER',
    customRoleId: string | null = null,
  ): Promise<ResearchProjectMemberDTO> {
    if (targetUserUid === ownerUid) {
      throw new AppError(400, ErrorCodes.VALIDATION_ERROR, 'Use ownership transfer to change the project owner role');
    }

    let resolvedMemberRole = newRole;
    let resolvedCustomRoleId: string | null = null;
    let resolvedCustomRoleName: string | null = null;

    if (customRoleId) {
      const roleRows: any[] = await prisma.$queryRawUnsafe(
        `SELECT id, name, permissions_level FROM research_project_roles WHERE id = $1::uuid AND project_id = $2::uuid`,
        customRoleId,
        projectId,
      );
      if (!roleRows[0]) {
        throw new AppError(404, ErrorCodes.NOT_FOUND, 'Custom project role not found');
      }
      resolvedCustomRoleId = roleRows[0].id;
      resolvedCustomRoleName = roleRows[0].name;
      resolvedMemberRole = roleRows[0].permissions_level;
    }

    const rows: any[] = await prisma.$transaction(async (tx: any) => {
      const updated = await tx.$queryRawUnsafe(
        `
        UPDATE research_project_members
        SET member_role = $3,
            custom_role_id = $4::uuid
        WHERE project_id = $1::uuid AND user_uid = $2
        RETURNING id, project_id, user_uid, member_role, custom_role_id, joined_at
        `,
        projectId,
        targetUserUid,
        resolvedMemberRole,
        resolvedCustomRoleId,
      );
      if (!updated[0]) {
        throw new AppError(404, ErrorCodes.NOT_FOUND, 'Project member not found');
      }
      await tx.$executeRawUnsafe(
        `UPDATE research_projects SET mentor_faculty_uid = NULL, updated_at = NOW() WHERE id = $1::uuid AND mentor_faculty_uid = $2`,
        projectId,
        targetUserUid,
      );
      return updated;
    });

    const user = await prisma.authedUser.findUnique({
      where: { uid: targetUserUid },
      select: { display_name: true, email: true, role: true, register_number: true },
    });

    const m = rows[0];
    return {
      id: m.id,
      projectId: m.project_id,
      userUid: m.user_uid,
      memberRole: m.member_role as MemberRole,
      customRoleId: m.custom_role_id ?? resolvedCustomRoleId,
      customRoleName: resolvedCustomRoleName,
      joinedAt: new Date(m.joined_at).toISOString(),
      displayName: user?.display_name || user?.email?.split('@')[0] || targetUserUid,
      email: user?.email || '',
      userRole: user?.role ?? null,
      registerNumber: user?.register_number ?? null,
    };
  }

  async assignMentor(
    projectId: string,
    collegeId: string,
    mentorFacultyUid: string | null,
    ownerUid: string,
  ): Promise<void> {
    if (mentorFacultyUid) {
      if (mentorFacultyUid === ownerUid) {
        throw new AppError(
          400,
          ErrorCodes.VALIDATION_ERROR,
          'Project owner cannot also be assigned as a separate mentor',
        );
      }
      const mentor = await prisma.authedUser.findFirst({
        where: {
          uid: mentorFacultyUid,
          college_id: collegeId,
          role: { in: ['FACULTY', 'HOD'] },
        },
        select: { uid: true },
      });
      if (!mentor) {
        throw new AppError(
          400,
          ErrorCodes.VALIDATION_ERROR,
          'Selected mentor must be an active Faculty or HOD in your college',
        );
      }
    }

    await prisma.$transaction(async (tx: any) => {
      if (mentorFacultyUid) {
        await tx.$executeRawUnsafe(
          `DELETE FROM research_project_members WHERE project_id = $1::uuid AND member_role = 'MENTOR' AND user_uid <> $2`,
          projectId,
          mentorFacultyUid,
        );
        await tx.$executeRawUnsafe(
          `
          INSERT INTO research_project_members (project_id, user_uid, member_role, joined_at)
          VALUES ($1::uuid, $2, 'MENTOR', NOW())
          ON CONFLICT (project_id, user_uid) DO UPDATE SET member_role = 'MENTOR'
          `,
          projectId,
          mentorFacultyUid,
        );
      } else {
        await tx.$executeRawUnsafe(
          `DELETE FROM research_project_members WHERE project_id = $1::uuid AND member_role = 'MENTOR'`,
          projectId,
        );
      }

      await tx.$executeRawUnsafe(
        `UPDATE research_projects SET mentor_faculty_uid = $2, updated_at = NOW() WHERE id = $1::uuid`,
        projectId,
        mentorFacultyUid,
      );
    });
  }

  async transferOwnership(
    projectId: string,
    currentOwnerUid: string,
    newOwnerUid: string,
  ): Promise<void> {
    if (newOwnerUid === currentOwnerUid) {
      throw new AppError(400, ErrorCodes.VALIDATION_ERROR, 'Selected user is already the project owner');
    }

    await prisma.$transaction(async (tx: any) => {
      const targetRows: any[] = await tx.$queryRawUnsafe(
        `SELECT user_uid, member_role FROM research_project_members WHERE project_id = $1::uuid AND user_uid = $2 LIMIT 1`,
        projectId,
        newOwnerUid,
      );
      if (!targetRows[0]) {
        throw new AppError(
          404,
          ErrorCodes.NOT_FOUND,
          'New owner must already be a member of the research project',
        );
      }
      if (targetRows[0].member_role === 'MENTOR') {
        throw new AppError(
          400,
          ErrorCodes.VALIDATION_ERROR,
          'Reassign the faculty mentor before transferring project ownership to them',
        );
      }

      await tx.$executeRawUnsafe(
        `UPDATE research_project_members SET member_role = 'CO_AUTHOR' WHERE project_id = $1::uuid AND user_uid = $2`,
        projectId,
        currentOwnerUid,
      );
      await tx.$executeRawUnsafe(
        `UPDATE research_project_members SET member_role = 'OWNER' WHERE project_id = $1::uuid AND user_uid = $2`,
        projectId,
        newOwnerUid,
      );
      await tx.$executeRawUnsafe(
        `UPDATE research_projects SET owner_uid = $2, updated_at = NOW() WHERE id = $1::uuid`,
        projectId,
        newOwnerUid,
      );
    });
  }

  async listMilestones(projectId: string): Promise<ResearchMilestoneDTO[]> {
    const rows: any[] = await prisma.$queryRawUnsafe(
      `
      SELECT id, project_id, title, description, due_date, status, faculty_feedback, completed_at, created_at, updated_at
      FROM research_milestones
      WHERE project_id = $1::uuid
      ORDER BY due_date ASC NULLS LAST, created_at ASC
      `,
      projectId,
    );
    return rows.map(mapMilestoneRow);
  }

  async createMilestone(
    projectId: string,
    input: { title: string; description?: string; dueDate?: string },
  ): Promise<ResearchMilestoneDTO> {
    const rows: any[] = await prisma.$queryRawUnsafe(
      `
      INSERT INTO research_milestones (
        project_id, title, description, due_date, status, created_at, updated_at
      )
      VALUES ($1::uuid, $2, $3, $4::date, 'PENDING', NOW(), NOW())
      RETURNING id, project_id, title, description, due_date, status, faculty_feedback, completed_at, created_at, updated_at
      `,
      projectId,
      input.title,
      input.description ?? null,
      input.dueDate ?? null,
    );
    await prisma.$executeRawUnsafe(
      `UPDATE research_projects SET updated_at = NOW() WHERE id = $1::uuid`,
      projectId,
    );
    return mapMilestoneRow(rows[0]);
  }

  async updateMilestone(
    projectId: string,
    milestoneId: string,
    patch: {
      title?: string;
      description?: string | null;
      dueDate?: string | null;
      status?: MilestoneStatus;
      facultyFeedback?: string | null;
    },
  ): Promise<ResearchMilestoneDTO> {
    const sets: string[] = ['updated_at = NOW()'];
    const args: any[] = [milestoneId, projectId];
    let idx = 3;

    if (patch.title !== undefined) {
      sets.push(`title = $${idx++}`);
      args.push(patch.title);
    }
    if (patch.description !== undefined) {
      sets.push(`description = $${idx++}`);
      args.push(patch.description);
    }
    if (patch.dueDate !== undefined) {
      sets.push(`due_date = $${idx++}::date`);
      args.push(patch.dueDate);
    }
    if (patch.status !== undefined) {
      sets.push(`status = $${idx++}`);
      args.push(patch.status);
      if (patch.status === 'APPROVED') {
        sets.push('completed_at = NOW()');
      } else {
        sets.push('completed_at = NULL');
      }
    }
    if (patch.facultyFeedback !== undefined) {
      sets.push(`faculty_feedback = $${idx++}`);
      args.push(patch.facultyFeedback);
    }

    const rows: any[] = await prisma.$queryRawUnsafe(
      `
      UPDATE research_milestones
      SET ${sets.join(', ')}
      WHERE id = $1::uuid AND project_id = $2::uuid
      RETURNING id, project_id, title, description, due_date, status, faculty_feedback, completed_at, created_at, updated_at
      `,
      ...args,
    );
    if (!rows[0]) {
      throw new AppError(404, ErrorCodes.NOT_FOUND, 'Milestone not found');
    }
    await prisma.$executeRawUnsafe(
      `UPDATE research_projects SET updated_at = NOW() WHERE id = $1::uuid`,
      projectId,
    );
    return mapMilestoneRow(rows[0]);
  }

  async getDocumentProjectId(documentId: string): Promise<string | null> {
    const rows: any[] = await prisma.$queryRawUnsafe(
      `SELECT project_id FROM research_documents WHERE id = $1::uuid LIMIT 1`,
      documentId,
    );
    return rows[0]?.project_id ?? null;
  }

  async listCitations(projectId: string): Promise<ResearchCitationDTO[]> {
    const rows: any[] = await prisma.$queryRawUnsafe(
      `
      SELECT id, project_id, doi, source_provider, title, authors, venue, published_year, source_url, verified_metadata, bibtex, ai_summary, created_at
      FROM research_citations
      WHERE project_id = $1::uuid
      ORDER BY published_year DESC NULLS LAST, created_at DESC
      `,
      projectId,
    );
    return rows.map(mapCitationRow);
  }

  async addCitation(
    projectId: string,
    input: {
      doi?: string | null;
      sourceProvider: CitationProvider;
      title: string;
      authors: string[];
      venue?: string | null;
      publishedYear?: number | null;
      sourceUrl?: string | null;
      verifiedMetadata: Record<string, unknown>;
      bibtex?: string | null;
      aiSummary?: string | null;
    },
  ): Promise<ResearchCitationDTO> {
    const rows: any[] = await prisma.$queryRawUnsafe(
      `
      INSERT INTO research_citations (
        project_id, doi, source_provider, title, authors, venue,
        published_year, source_url, verified_metadata, bibtex, ai_summary, created_at
      )
      VALUES ($1::uuid, $2, $3, $4, $5::jsonb, $6, $7, $8, $9::jsonb, $10, $11, NOW())
      RETURNING id, project_id, doi, source_provider, title, authors, venue, published_year, source_url, verified_metadata, bibtex, ai_summary, created_at
      `,
      projectId,
      input.doi ?? null,
      input.sourceProvider,
      input.title,
      JSON.stringify(input.authors),
      input.venue ?? null,
      input.publishedYear ?? null,
      input.sourceUrl ?? null,
      JSON.stringify(input.verifiedMetadata || {}),
      input.bibtex ?? null,
      input.aiSummary ?? null,
    );
    await prisma.$executeRawUnsafe(
      `UPDATE research_projects SET updated_at = NOW() WHERE id = $1::uuid`,
      projectId,
    );
    return mapCitationRow(rows[0]);
  }

  async deleteCitation(projectId: string, citationId: string): Promise<void> {
    const count = await prisma.$executeRawUnsafe(
      `DELETE FROM research_citations WHERE id = $1::uuid AND project_id = $2::uuid`,
      citationId,
      projectId,
    );
    if (count === 0) {
      throw new AppError(404, ErrorCodes.NOT_FOUND, 'Citation not found');
    }
  }

  async listNotes(projectId: string): Promise<ResearchNoteDTO[]> {
    const rows: any[] = await prisma.$queryRawUnsafe(
      `
      SELECT
        n.id, n.project_id, n.author_uid, n.title, n.markdown_body, n.tags, n.created_at, n.updated_at,
        COALESCE(u.display_name, split_part(u.email, '@', 1)) AS author_name
      FROM research_notes n
      LEFT JOIN authed_users u ON u.uid = n.author_uid
      WHERE n.project_id = $1::uuid
      ORDER BY n.updated_at DESC
      `,
      projectId,
    );
    return rows.map(mapNoteRow);
  }

  async createNote(
    projectId: string,
    authorUid: string,
    input: { title: string; markdownBody: string; tags: string[] },
  ): Promise<ResearchNoteDTO> {
    const rows: any[] = await prisma.$queryRawUnsafe(
      `
      INSERT INTO research_notes (
        project_id, author_uid, title, markdown_body, tags, created_at, updated_at
      )
      VALUES ($1::uuid, $2, $3, $4, $5::text[], NOW(), NOW())
      RETURNING id, project_id, author_uid, title, markdown_body, tags, created_at, updated_at
      `,
      projectId,
      authorUid,
      input.title,
      input.markdownBody,
      input.tags,
    );
    await prisma.$executeRawUnsafe(
      `UPDATE research_projects SET updated_at = NOW() WHERE id = $1::uuid`,
      projectId,
    );
    return mapNoteRow(rows[0]);
  }

  async updateNote(
    projectId: string,
    noteId: string,
    patch: { title?: string; markdownBody?: string; tags?: string[] },
  ): Promise<ResearchNoteDTO> {
    const sets: string[] = ['updated_at = NOW()'];
    const args: any[] = [noteId, projectId];
    let idx = 3;

    if (patch.title !== undefined) {
      sets.push(`title = $${idx++}`);
      args.push(patch.title);
    }
    if (patch.markdownBody !== undefined) {
      sets.push(`markdown_body = $${idx++}`);
      args.push(patch.markdownBody);
    }
    if (patch.tags !== undefined) {
      sets.push(`tags = $${idx++}::text[]`);
      args.push(patch.tags);
    }

    const rows: any[] = await prisma.$queryRawUnsafe(
      `
      UPDATE research_notes
      SET ${sets.join(', ')}
      WHERE id = $1::uuid AND project_id = $2::uuid
      RETURNING id, project_id, author_uid, title, markdown_body, tags, created_at, updated_at
      `,
      ...args,
    );
    if (!rows[0]) {
      throw new AppError(404, ErrorCodes.NOT_FOUND, 'Research note not found');
    }
    return mapNoteRow(rows[0]);
  }

  async deleteNote(projectId: string, noteId: string): Promise<void> {
    const count = await prisma.$executeRawUnsafe(
      `DELETE FROM research_notes WHERE id = $1::uuid AND project_id = $2::uuid`,
      noteId,
      projectId,
    );
    if (count === 0) {
      throw new AppError(404, ErrorCodes.NOT_FOUND, 'Research note not found');
    }
  }

  async getDepartmentOverview(collegeId: string, departmentId: string | null) {
    if (!departmentId) {
      return {
        totalProjects: 0,
        byStatus: {},
        milestoneCompletionRate: 0,
        mentorLoad: [],
      };
    }

    const [statusRows, milestoneRows, mentorRows] = (await Promise.all([
      prisma.$queryRawUnsafe(
        `
        SELECT status, COUNT(*)::int AS count
        FROM research_projects
        WHERE college_id = $1 AND department_id = $2::uuid
        GROUP BY status
        `,
        collegeId,
        departmentId,
      ),
      prisma.$queryRawUnsafe(
        `
        SELECT
          COUNT(*)::int AS total_milestones,
          COUNT(*) FILTER (WHERE ms.status = 'APPROVED')::int AS approved_milestones
        FROM research_milestones ms
        INNER JOIN research_projects p ON p.id = ms.project_id
        WHERE p.college_id = $1 AND p.department_id = $2::uuid
        `,
        collegeId,
        departmentId,
      ),
      prisma.$queryRawUnsafe(
        `
        SELECT
          p.mentor_faculty_uid AS mentor_uid,
          COALESCE(u.display_name, split_part(u.email, '@', 1)) AS mentor_name,
          COUNT(*)::int AS project_count
        FROM research_projects p
        LEFT JOIN authed_users u ON u.uid = p.mentor_faculty_uid
        WHERE p.college_id = $1 AND p.department_id = $2::uuid AND p.mentor_faculty_uid IS NOT NULL
        GROUP BY p.mentor_faculty_uid, u.display_name, u.email
        ORDER BY project_count DESC
        LIMIT 12
        `,
        collegeId,
        departmentId,
      ),
    ])) as [any[], any[], any[]];

    const byStatus: Record<string, number> = {};
    let totalProjects = 0;
    for (const r of statusRows) {
      const c = Number(r.count ?? 0);
      byStatus[r.status] = c;
      totalProjects += c;
    }

    const totalMs = Number(milestoneRows[0]?.total_milestones ?? 0);
    const approvedMs = Number(milestoneRows[0]?.approved_milestones ?? 0);
    const milestoneCompletionRate = totalMs > 0 ? Math.round((approvedMs / totalMs) * 100) : 0;

    return {
      totalProjects,
      byStatus,
      milestoneCompletionRate,
      mentorLoad: mentorRows.map((m) => ({
        mentorUid: m.mentor_uid,
        mentorName: m.mentor_name,
        projectCount: Number(m.project_count),
      })),
    };
  }
}

export const researchRepository = new ResearchRepository();
