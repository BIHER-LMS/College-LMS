# Coding Lab Prisma Schema Fragment (Migration #06 — Harini)

> **Do not edit `backend/prisma/schema.prisma` directly during parallel development.**
> Team Lead (`Amirthavarsshan`) compiles this fragment into `schema.prisma` as Migration `#06`.

## Prisma Models

```prisma
// ─── CODING LABORATORY ──────────────────────────────────────

model CodingAssignment {
  id                String   @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  college_id        String
  class_subject_id  String?  @db.Uuid
  faculty_uid       String
  title             String   @db.VarChar(200)
  slug              String   @db.VarChar(120)
  difficulty        String   @default("MEDIUM") @db.VarChar(16)
  problem_markdown  String
  allowed_languages String[] @default(["python", "c", "cpp", "java"])
  starter_code      Json     @default("{}")
  time_limit_ms     Int      @default(2000)
  memory_limit_kb   Int      @default(262144)
  max_score         Int      @default(100)
  due_date          DateTime? @db.Timestamptz(6)
  is_published      Boolean  @default(false)
  created_at        DateTime @default(now()) @db.Timestamptz(6)
  updated_at        DateTime @default(now()) @updatedAt @db.Timestamptz(6)

  college           College            @relation(fields: [college_id], references: [id], onDelete: Cascade)
  classSubject      ClassSubject?      @relation(fields: [class_subject_id], references: [id], onDelete: SetNull)
  faculty           AuthedUser         @relation("CodingAssignmentFaculty", fields: [faculty_uid], references: [uid], onUpdate: Cascade)
  testCases         CodingTestCase[]
  submissions       CodingSubmission[]

  @@unique([college_id, slug])
  @@index([class_subject_id, due_date(sort: Asc)], map: "idx_coding_assign_cs_pub")
  @@map("coding_assignments")
}

model CodingTestCase {
  id              String   @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  assignment_id   String   @db.Uuid
  ordinal         Int
  stdin           String   @default("")
  expected_stdout String   @default("")
  is_hidden       Boolean  @default(false)
  points          Int      @default(10)
  explanation     String?

  assignment      CodingAssignment @relation(fields: [assignment_id], references: [id], onDelete: Cascade)

  @@index([assignment_id, ordinal(sort: Asc)], map: "idx_coding_tc_assign_ord")
  @@map("coding_test_cases")
}

model CodingSubmission {
  id            String   @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  college_id    String
  assignment_id String   @db.Uuid
  student_uid   String
  language      String   @db.VarChar(20)
  source_code   String
  custom_stdin  String?
  is_practice   Boolean  @default(false)
  status        String   @db.VarChar(32)
  passed_tests  Int      @default(0)
  total_tests   Int      @default(0)
  score         Float    @default(0)
  exec_time_ms  Int?
  memory_kb     Int?
  stdout        String?
  stderr        String?
  ai_debug_hint String?
  created_at    DateTime @default(now()) @db.Timestamptz(6)

  college       College          @relation(fields: [college_id], references: [id], onDelete: Cascade)
  assignment    CodingAssignment @relation(fields: [assignment_id], references: [id], onDelete: Cascade)
  student       AuthedUser       @relation("CodingSubmissionStudent", fields: [student_uid], references: [uid], onUpdate: Cascade)

  @@index([student_uid, assignment_id, created_at(sort: Desc)], map: "idx_coding_sub_student_assign")
  @@index([assignment_id, status], map: "idx_coding_sub_assign_status")
  @@map("coding_submissions")
}
```

### Required Back-Relations to Add During Schema Compilation
- On `College`:
  - `codingAssignments CodingAssignment[]`
  - `codingSubmissions CodingSubmission[]`
- On `ClassSubject`:
  - `codingAssignments CodingAssignment[]`
- On `AuthedUser`:
  - `codingAssignments CodingAssignment[] @relation("CodingAssignmentFaculty")`
  - `codingSubmissions CodingSubmission[] @relation("CodingSubmissionStudent")`

## Migration SQL (with Indexes & Canonical RLS Policies)

```sql
CREATE TABLE IF NOT EXISTS public.coding_assignments (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  college_id        TEXT NOT NULL REFERENCES public.colleges(id) ON DELETE CASCADE,
  class_subject_id  UUID NULL REFERENCES public.class_subjects(id) ON DELETE SET NULL,
  faculty_uid       TEXT NOT NULL REFERENCES public.authed_users(uid) ON UPDATE CASCADE,
  title             VARCHAR(200) NOT NULL,
  slug              VARCHAR(120) NOT NULL,
  difficulty        VARCHAR(16) NOT NULL DEFAULT 'MEDIUM'
                    CHECK (difficulty IN ('EASY', 'MEDIUM', 'HARD')),
  problem_markdown  TEXT NOT NULL,
  allowed_languages TEXT[] NOT NULL DEFAULT ARRAY['python', 'c', 'cpp', 'java']::TEXT[],
  starter_code      JSONB NOT NULL DEFAULT '{}'::JSONB,
  time_limit_ms     INT NOT NULL DEFAULT 2000 CHECK (time_limit_ms BETWEEN 200 AND 5000),
  memory_limit_kb   INT NOT NULL DEFAULT 262144 CHECK (memory_limit_kb BETWEEN 16384 AND 262144),
  max_score         INT NOT NULL DEFAULT 100 CHECK (max_score > 0),
  due_date          TIMESTAMPTZ NULL,
  is_published      BOOLEAN NOT NULL DEFAULT false,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (college_id, slug)
);

CREATE TABLE IF NOT EXISTS public.coding_test_cases (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id   UUID NOT NULL REFERENCES public.coding_assignments(id) ON DELETE CASCADE,
  ordinal         INT NOT NULL CHECK (ordinal >= 1),
  stdin           TEXT NOT NULL DEFAULT '',
  expected_stdout TEXT NOT NULL DEFAULT '',
  is_hidden       BOOLEAN NOT NULL DEFAULT false,
  points          INT NOT NULL DEFAULT 10 CHECK (points >= 0),
  explanation     TEXT NULL,
  UNIQUE (assignment_id, ordinal)
);

CREATE TABLE IF NOT EXISTS public.coding_submissions (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  college_id    TEXT NOT NULL REFERENCES public.colleges(id) ON DELETE CASCADE,
  assignment_id UUID NOT NULL REFERENCES public.coding_assignments(id) ON DELETE CASCADE,
  student_uid   TEXT NOT NULL REFERENCES public.authed_users(uid) ON UPDATE CASCADE,
  language      VARCHAR(20) NOT NULL CHECK (language IN ('python', 'c', 'cpp', 'java')),
  source_code   TEXT NOT NULL,
  custom_stdin  TEXT NULL,
  is_practice   BOOLEAN NOT NULL DEFAULT false,
  status        VARCHAR(32) NOT NULL CHECK (
                  status IN (
                    'ACCEPTED',
                    'WRONG_ANSWER',
                    'TIME_LIMIT_EXCEEDED',
                    'MEMORY_LIMIT_EXCEEDED',
                    'COMPILATION_ERROR',
                    'RUNTIME_ERROR',
                    'SANDBOX_BUSY'
                  )
                ),
  passed_tests  INT NOT NULL DEFAULT 0,
  total_tests   INT NOT NULL DEFAULT 0,
  score         DOUBLE PRECISION NOT NULL DEFAULT 0,
  exec_time_ms  INT NULL,
  memory_kb     INT NULL,
  stdout        TEXT NULL,
  stderr        TEXT NULL,
  ai_debug_hint TEXT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes (Section 16)
CREATE INDEX IF NOT EXISTS idx_coding_assign_cs_pub
  ON public.coding_assignments (class_subject_id, due_date ASC)
  WHERE is_published = true;

CREATE INDEX IF NOT EXISTS idx_coding_tc_assign_ord
  ON public.coding_test_cases (assignment_id, ordinal ASC);

CREATE INDEX IF NOT EXISTS idx_coding_sub_student_assign
  ON public.coding_submissions (student_uid, assignment_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_coding_sub_assign_status
  ON public.coding_submissions (assignment_id, status)
  WHERE is_practice = false;

-- Canonical RLS Deny Policies (from backend/sql/rls_template.sql)
ALTER TABLE public.coding_assignments ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.coding_assignments FROM anon, authenticated, PUBLIC;

CREATE POLICY "deny_anon_all_coding_assignments"
  ON public.coding_assignments
  FOR ALL
  TO anon
  USING (false)
  WITH CHECK (false);

CREATE POLICY "deny_auth_all_coding_assignments"
  ON public.coding_assignments
  FOR ALL
  TO authenticated
  USING (false)
  WITH CHECK (false);

ALTER TABLE public.coding_test_cases ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.coding_test_cases FROM anon, authenticated, PUBLIC;

CREATE POLICY "deny_anon_all_coding_test_cases"
  ON public.coding_test_cases
  FOR ALL
  TO anon
  USING (false)
  WITH CHECK (false);

CREATE POLICY "deny_auth_all_coding_test_cases"
  ON public.coding_test_cases
  FOR ALL
  TO authenticated
  USING (false)
  WITH CHECK (false);

ALTER TABLE public.coding_submissions ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.coding_submissions FROM anon, authenticated, PUBLIC;

CREATE POLICY "deny_anon_all_coding_submissions"
  ON public.coding_submissions
  FOR ALL
  TO anon
  USING (false)
  WITH CHECK (false);

CREATE POLICY "deny_auth_all_coding_submissions"
  ON public.coding_submissions
  FOR ALL
  TO authenticated
  USING (false)
  WITH CHECK (false);
```
