# Research & Innovation Workspace — Prisma Fragment (Migration #04)

**Owner:** Adhithi (`feature/research-workspace`)  
**Merge Target:** Compiled sequentially into `backend/prisma/schema.prisma` as Migration `#04` (`20261208_04_add_research_workspace`) by Team Lead (`Amirthavarsshan`).

---

## 1. Proposed Prisma Models

```prisma
model ResearchProject {
  id                 String   @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  college_id         String
  department_id      String   @db.Uuid
  owner_uid          String
  mentor_faculty_uid String?
  title              String   @db.VarChar(255)
  abstract           String   @db.Text
  domain             String   @db.VarChar(100)
  status             String   @default("PROPOSAL") @db.VarChar(24)
  current_version    Int      @default(1)
  created_at         DateTime @default(now()) @db.Timestamptz(6)
  updated_at         DateTime @default(now()) @updatedAt @db.Timestamptz(6)

  college    College                 @relation(fields: [college_id], references: [id], onDelete: Cascade, onUpdate: NoAction)
  department Department              @relation(fields: [department_id], references: [id], onDelete: Cascade, onUpdate: NoAction)
  owner      AuthedUser              @relation("ResearchProjectOwner", fields: [owner_uid], references: [uid], onUpdate: Cascade)
  mentor     AuthedUser?             @relation("ResearchProjectMentor", fields: [mentor_faculty_uid], references: [uid], onUpdate: Cascade)
  members    ResearchProjectMember[]
  milestones ResearchMilestone[]
  documents  ResearchDocument[]
  citations  ResearchCitation[]
  notes      ResearchNote[]

  @@index([college_id, department_id, status, updated_at(sort: Desc)], map: "idx_research_proj_dept_status")
  @@map("research_projects")
}

model ResearchProjectMember {
  id          String   @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  project_id  String   @db.Uuid
  user_uid    String
  member_role String   @db.VarChar(20)
  joined_at   DateTime @default(now()) @db.Timestamptz(6)

  project ResearchProject @relation(fields: [project_id], references: [id], onDelete: Cascade, onUpdate: NoAction)
  user    AuthedUser      @relation("ResearchProjectMemberships", fields: [user_uid], references: [uid], onUpdate: Cascade)

  @@unique([project_id, user_uid])
  @@index([user_uid, project_id], map: "idx_research_mem_user")
  @@map("research_project_members")
}

model ResearchMilestone {
  id               String    @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  project_id       String    @db.Uuid
  title            String    @db.VarChar(200)
  description      String?   @db.Text
  due_date         DateTime? @db.Date
  status           String    @default("PENDING") @db.VarChar(20)
  faculty_feedback String?   @db.Text
  completed_at     DateTime? @db.Timestamptz(6)
  created_at       DateTime  @default(now()) @db.Timestamptz(6)
  updated_at       DateTime  @default(now()) @updatedAt @db.Timestamptz(6)

  project ResearchProject @relation(fields: [project_id], references: [id], onDelete: Cascade, onUpdate: NoAction)

  @@index([project_id, due_date(sort: Asc)], map: "idx_research_milestone_proj")
  @@map("research_milestones")
}

model ResearchDocument {
  id              String    @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  project_id      String    @db.Uuid
  uploaded_by_uid String
  title           String    @db.VarChar(200)
  doc_type        String    @db.VarChar(30)
  current_version Int       @default(1)
  retention_until DateTime? @db.Date
  created_at      DateTime  @default(now()) @db.Timestamptz(6)
  updated_at      DateTime  @default(now()) @updatedAt @db.Timestamptz(6)

  project  ResearchProject           @relation(fields: [project_id], references: [id], onDelete: Cascade, onUpdate: NoAction)
  versions ResearchDocumentVersion[]

  @@index([project_id, doc_type], map: "idx_research_doc_proj")
  @@map("research_documents")
}

model ResearchDocumentVersion {
  id              String   @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  document_id     String   @db.Uuid
  version_number  Int
  file_url        String   @db.Text
  public_id       String   @db.VarChar(255)
  file_size_bytes BigInt
  sha256_checksum String   @db.Char(64)
  changelog       String?  @db.Text
  uploaded_by_uid String
  created_at      DateTime @default(now()) @db.Timestamptz(6)

  document ResearchDocument @relation(fields: [document_id], references: [id], onDelete: Cascade, onUpdate: NoAction)

  @@unique([document_id, version_number])
  @@map("research_document_versions")
}

model ResearchCitation {
  id                String   @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  project_id        String   @db.Uuid
  doi               String?  @db.VarChar(150)
  source_provider   String   @db.VarChar(30)
  title             String   @db.Text
  authors           Json
  venue             String?  @db.VarChar(255)
  published_year    Int?
  source_url        String?  @db.Text
  verified_metadata Json
  bibtex            String?  @db.Text
  ai_summary        String?  @db.Text
  created_at        DateTime @default(now()) @db.Timestamptz(6)

  project ResearchProject @relation(fields: [project_id], references: [id], onDelete: Cascade, onUpdate: NoAction)

  @@index([project_id, published_year(sort: Desc)], map: "idx_research_cit_proj")
  @@map("research_citations")
}

model ResearchNote {
  id            String   @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  project_id    String   @db.Uuid
  author_uid    String
  title         String   @db.VarChar(200)
  markdown_body String   @db.Text
  tags          String[] @default([])
  created_at    DateTime @default(now()) @db.Timestamptz(6)
  updated_at    DateTime @default(now()) @updatedAt @db.Timestamptz(6)

  project ResearchProject @relation(fields: [project_id], references: [id], onDelete: Cascade, onUpdate: NoAction)

  @@index([project_id, updated_at(sort: Desc)], map: "idx_research_note_proj")
  @@map("research_notes")
}
```

---

## 2. Migration SQL (`20261208_04_add_research_workspace.sql`) & Mandatory RLS Policies

```sql
CREATE TABLE IF NOT EXISTS research_projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  college_id TEXT NOT NULL REFERENCES colleges(id) ON DELETE CASCADE,
  department_id UUID NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  owner_uid TEXT NOT NULL REFERENCES authed_users(uid) ON UPDATE CASCADE,
  mentor_faculty_uid TEXT REFERENCES authed_users(uid) ON UPDATE CASCADE,
  title VARCHAR(255) NOT NULL,
  abstract TEXT NOT NULL,
  domain VARCHAR(100) NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'PROPOSAL'
    CHECK (status IN ('PROPOSAL', 'ACTIVE', 'UNDER_REVIEW', 'COMPLETED', 'ARCHIVED')),
  current_version INT NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS research_project_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES research_projects(id) ON DELETE CASCADE,
  user_uid TEXT NOT NULL REFERENCES authed_users(uid) ON UPDATE CASCADE,
  member_role VARCHAR(20) NOT NULL
    CHECK (member_role IN ('OWNER', 'CO_AUTHOR', 'MENTOR', 'REVIEWER')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (project_id, user_uid)
);

CREATE TABLE IF NOT EXISTS research_milestones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES research_projects(id) ON DELETE CASCADE,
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

CREATE TABLE IF NOT EXISTS research_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES research_projects(id) ON DELETE CASCADE,
  uploaded_by_uid TEXT NOT NULL REFERENCES authed_users(uid) ON UPDATE CASCADE,
  title VARCHAR(200) NOT NULL,
  doc_type VARCHAR(30) NOT NULL
    CHECK (doc_type IN ('PROPOSAL', 'MANUSCRIPT', 'PRESENTATION', 'DATASET')),
  current_version INT NOT NULL DEFAULT 1,
  retention_until DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS research_document_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID NOT NULL REFERENCES research_documents(id) ON DELETE CASCADE,
  version_number INT NOT NULL,
  file_url TEXT NOT NULL,
  public_id VARCHAR(255) NOT NULL,
  file_size_bytes BIGINT NOT NULL,
  sha256_checksum CHAR(64) NOT NULL,
  changelog TEXT,
  uploaded_by_uid TEXT NOT NULL REFERENCES authed_users(uid) ON UPDATE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (document_id, version_number)
);

CREATE TABLE IF NOT EXISTS research_citations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES research_projects(id) ON DELETE CASCADE,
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

CREATE TABLE IF NOT EXISTS research_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES research_projects(id) ON DELETE CASCADE,
  author_uid TEXT NOT NULL REFERENCES authed_users(uid) ON UPDATE CASCADE,
  title VARCHAR(200) NOT NULL,
  markdown_body TEXT NOT NULL,
  tags TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes (Section 16)
CREATE INDEX IF NOT EXISTS idx_research_proj_dept_status
  ON research_projects(college_id, department_id, status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_research_mem_user
  ON research_project_members(user_uid, project_id);
CREATE INDEX IF NOT EXISTS idx_research_milestone_proj
  ON research_milestones(project_id, due_date ASC);
CREATE INDEX IF NOT EXISTS idx_research_doc_proj
  ON research_documents(project_id, doc_type);
CREATE INDEX IF NOT EXISTS idx_research_cit_proj
  ON research_citations(project_id, published_year DESC);
CREATE INDEX IF NOT EXISTS idx_research_cit_doi
  ON research_citations(doi) WHERE doi IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_research_note_proj
  ON research_notes(project_id, updated_at DESC);

-- Mandatory Supabase RLS Lockdown on all 7 tables
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'research_projects',
    'research_project_members',
    'research_milestones',
    'research_documents',
    'research_document_versions',
    'research_citations',
    'research_notes'
  ]
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('REVOKE ALL ON TABLE %I FROM anon, authenticated;', tbl);
    EXECUTE format('DROP POLICY IF EXISTS deny_anon_%s ON %I;', tbl, tbl);
    EXECUTE format('CREATE POLICY deny_anon_%s ON %I FOR ALL TO anon USING (false) WITH CHECK (false);', tbl, tbl);
    EXECUTE format('DROP POLICY IF EXISTS deny_auth_%s ON %I;', tbl, tbl);
    EXECUTE format('CREATE POLICY deny_auth_%s ON %I FOR ALL TO authenticated USING (false) WITH CHECK (false);', tbl, tbl);
  END LOOP;
END $$;
```
