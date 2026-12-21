-- ============================================================================
-- Research & Innovation Workspace Migration + Custom Roles + RLS Hardening
-- Idempotent DDL safe for repeated execution on live Supabase PostgreSQL
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.research_projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  college_id TEXT NOT NULL REFERENCES public.colleges(id) ON DELETE CASCADE,
  department_id UUID NOT NULL REFERENCES public.departments(id) ON DELETE CASCADE,
  class_id UUID REFERENCES public.classes(id) ON DELETE SET NULL,
  owner_uid TEXT NOT NULL REFERENCES public.authed_users(uid) ON UPDATE CASCADE,
  mentor_faculty_uid TEXT REFERENCES public.authed_users(uid) ON UPDATE CASCADE,
  title VARCHAR(255) NOT NULL,
  abstract TEXT NOT NULL,
  domain VARCHAR(100) NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'PROPOSAL'
    CHECK (status IN ('PROPOSAL', 'ACTIVE', 'UNDER_REVIEW', 'COMPLETED', 'ARCHIVED')),
  current_version INT NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.research_projects
  ADD COLUMN IF NOT EXISTS class_id UUID REFERENCES public.classes(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS public.research_project_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.research_projects(id) ON DELETE CASCADE,
  name VARCHAR(60) NOT NULL,
  description VARCHAR(200),
  permissions_level VARCHAR(20) NOT NULL DEFAULT 'CO_AUTHOR'
    CHECK (permissions_level IN ('CO_AUTHOR', 'REVIEWER')),
  created_by_uid TEXT NOT NULL REFERENCES public.authed_users(uid) ON UPDATE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (project_id, name)
);

CREATE TABLE IF NOT EXISTS public.research_project_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.research_projects(id) ON DELETE CASCADE,
  user_uid TEXT NOT NULL REFERENCES public.authed_users(uid) ON UPDATE CASCADE,
  member_role VARCHAR(20) NOT NULL
    CHECK (member_role IN ('OWNER', 'CO_AUTHOR', 'MENTOR', 'REVIEWER')),
  custom_role_id UUID REFERENCES public.research_project_roles(id) ON DELETE SET NULL,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (project_id, user_uid)
);

ALTER TABLE public.research_project_members
  ADD COLUMN IF NOT EXISTS custom_role_id UUID REFERENCES public.research_project_roles(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS public.research_milestones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.research_projects(id) ON DELETE CASCADE,
  title VARCHAR(200) NOT NULL,
  description TEXT,
  due_date DATE,
  status VARCHAR(20) NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'SUBMITTED', 'APPROVED', 'REVISION_REQUIRED')),
  faculty_feedback TEXT,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.research_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.research_projects(id) ON DELETE CASCADE,
  uploaded_by_uid TEXT NOT NULL REFERENCES public.authed_users(uid) ON UPDATE CASCADE,
  title VARCHAR(200) NOT NULL,
  doc_type VARCHAR(30) NOT NULL
    CHECK (doc_type IN ('PROPOSAL', 'MANUSCRIPT', 'PRESENTATION', 'DATASET')),
  current_version INT NOT NULL DEFAULT 1,
  retention_until DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.research_document_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID NOT NULL REFERENCES public.research_documents(id) ON DELETE CASCADE,
  version_number INT NOT NULL,
  file_url TEXT NOT NULL,
  public_id VARCHAR(255) NOT NULL,
  file_size_bytes BIGINT NOT NULL,
  sha256_checksum CHAR(64) NOT NULL,
  changelog TEXT,
  uploaded_by_uid TEXT NOT NULL REFERENCES public.authed_users(uid) ON UPDATE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (document_id, version_number)
);

CREATE TABLE IF NOT EXISTS public.research_citations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.research_projects(id) ON DELETE CASCADE,
  doi VARCHAR(150),
  source_provider VARCHAR(30) NOT NULL
    CHECK (source_provider IN ('CROSSREF', 'OPENALEX', 'MANUAL_VERIFIED')),
  title TEXT NOT NULL,
  authors JSONB NOT NULL,
  venue VARCHAR(255),
  published_year INT,
  source_url TEXT,
  verified_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  bibtex TEXT,
  ai_summary TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.research_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.research_projects(id) ON DELETE CASCADE,
  author_uid TEXT NOT NULL REFERENCES public.authed_users(uid) ON UPDATE CASCADE,
  title VARCHAR(200) NOT NULL,
  markdown_body TEXT NOT NULL,
  tags TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_research_proj_dept_status
  ON public.research_projects(college_id, department_id, status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_research_proj_college_updated
  ON public.research_projects(college_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_research_proj_owner
  ON public.research_projects(owner_uid, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_research_proj_mentor
  ON public.research_projects(mentor_faculty_uid, updated_at DESC) WHERE mentor_faculty_uid IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_research_proj_class
  ON public.research_projects(class_id) WHERE class_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_research_roles_proj
  ON public.research_project_roles(project_id);
CREATE INDEX IF NOT EXISTS idx_research_mem_user
  ON public.research_project_members(user_uid, project_id);
CREATE INDEX IF NOT EXISTS idx_research_milestone_proj
  ON public.research_milestones(project_id, due_date ASC);
CREATE INDEX IF NOT EXISTS idx_research_doc_proj
  ON public.research_documents(project_id, doc_type);
CREATE INDEX IF NOT EXISTS idx_research_cit_proj
  ON public.research_citations(project_id, published_year DESC);
CREATE INDEX IF NOT EXISTS idx_research_cit_doi
  ON public.research_citations(doi) WHERE doi IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_research_note_proj
  ON public.research_notes(project_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_authed_users_college_class_role
  ON public.authed_users(college_id, class_id, role, approval_status);
CREATE INDEX IF NOT EXISTS idx_classes_faculty_active
  ON public.classes(faculty_uid) WHERE is_active IS NOT FALSE;

-- Mandatory Supabase RLS Lockdown on all 8 tables
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'research_projects',
    'research_project_roles',
    'research_project_members',
    'research_milestones',
    'research_documents',
    'research_document_versions',
    'research_citations',
    'research_notes'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM anon, authenticated, PUBLIC;', tbl);
    EXECUTE format('DROP POLICY IF EXISTS deny_anon_all_%I ON public.%I;', tbl, tbl);
    EXECUTE format('DROP POLICY IF EXISTS deny_auth_all_%I ON public.%I;', tbl, tbl);
    EXECUTE format('CREATE POLICY deny_anon_all_%I ON public.%I FOR ALL TO anon USING (false) WITH CHECK (false);', tbl, tbl);
    EXECUTE format('CREATE POLICY deny_auth_all_%I ON public.%I FOR ALL TO authenticated USING (false) WITH CHECK (false);', tbl, tbl);
  END LOOP;
END $$;
