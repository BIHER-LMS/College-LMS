# Timetable Optimizer Prisma Schema Fragment (Migration #03 — Logeshwari)

> Proposed models for sequential compilation into `backend/prisma/schema.prisma` by the Team Lead.
> Includes hard-constraint unique indexes, performance indexes, and canonical Supabase RLS deny-all policies for ALL 5 tables.

```prisma
model AcademicRoom {
  id             String   @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  college_id     String
  department_id  String?  @db.Uuid
  room_code      String   @db.VarChar(40)
  building       String   @db.VarChar(100)
  room_type      String   @db.VarChar(20) // LECTURE | LAB | SEMINAR
  capacity       Int
  equipment_tags String[] @default([])
  is_active      Boolean  @default(true)
  created_at     DateTime @default(now()) @db.Timestamptz(6)
  updated_at     DateTime @updatedAt @db.Timestamptz(6)

  college    College                 @relation(fields: [college_id], references: [id], onDelete: Cascade)
  department Department?             @relation(fields: [department_id], references: [id], onDelete: SetNull)
  slots      TimetableVersionSlot[]

  @@unique([college_id, room_code])
  @@index([college_id, department_id])
  @@map("academic_rooms")
}

model FacultyAvailability {
  id                   String   @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  college_id           String
  department_id        String   @db.Uuid
  faculty_uid          String
  max_periods_per_day  Int      @default(4)
  max_periods_per_week Int      @default(18)
  max_consecutive      Int      @default(2)
  unavailable_slots    Json     @default("[]")
  preferred_slots      Json     @default("[]")
  created_at           DateTime @default(now()) @db.Timestamptz(6)
  updated_at           DateTime @updatedAt @db.Timestamptz(6)

  college    College    @relation(fields: [college_id], references: [id], onDelete: Cascade)
  department Department @relation(fields: [department_id], references: [id], onDelete: Cascade)
  faculty    AuthedUser @relation(fields: [faculty_uid], references: [uid], onUpdate: Cascade, onDelete: Cascade)

  @@unique([college_id, faculty_uid])
  @@index([college_id, department_id])
  @@map("faculty_availability")
}

model TimetableGenerationRun {
  id                   String    @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  college_id           String
  department_id        String    @db.Uuid
  academic_year_id     String?   @db.Uuid
  semester_number      Int
  version_number       Int
  status               String    @db.VarChar(24) // DRAFT | INFEASIBLE | VALIDATED | PUBLISHED | SUPERSEDED
  fitness_score        Float?
  hard_conflict_count  Int       @default(0)
  soft_penalty_score   Int       @default(0)
  conflict_diagnostics Json?
  solver_config        Json
  created_by_uid       String
  approved_by_uid      String?
  published_at         DateTime? @db.Timestamptz(6)
  created_at           DateTime  @default(now()) @db.Timestamptz(6)
  updated_at           DateTime  @updatedAt @db.Timestamptz(6)

  slots TimetableVersionSlot[]

  @@unique([department_id, semester_number, version_number])
  @@index([college_id, department_id, semester_number, version_number(sort: Desc)], map: "idx_tt_runs_dept_sem")
  @@map("timetable_generation_runs")
}

model TimetableVersionSlot {
  id               String  @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  run_id           String  @db.Uuid
  class_id         String  @db.Uuid
  class_subject_id String  @db.Uuid
  subject_id       String  @db.Uuid
  faculty_uid      String
  room_id          String  @db.Uuid
  day_of_week      Int
  period_number    Int
  is_locked        Boolean @default(false)
  is_lab_block     Boolean @default(false)

  run  TimetableGenerationRun @relation(fields: [run_id], references: [id], onDelete: Cascade)
  room AcademicRoom           @relation(fields: [room_id], references: [id])

  @@unique([run_id, class_id, day_of_week, period_number])
  @@unique([run_id, faculty_uid, day_of_week, period_number])
  @@unique([run_id, room_id, day_of_week, period_number])
  @@map("timetable_version_slots")
}

model FacultySubstitution {
  id                     String   @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  college_id             String
  department_id          String   @db.Uuid
  class_id               String   @db.Uuid
  subject_id             String   @db.Uuid
  substitution_date      DateTime @db.Date
  period_number          Int
  absent_faculty_uid     String
  substitute_faculty_uid String
  status                 String   @default("ASSIGNED") @db.VarChar(20)
  created_by_uid         String
  created_at             DateTime @default(now()) @db.Timestamptz(6)
  updated_at             DateTime @updatedAt @db.Timestamptz(6)

  @@unique([class_id, substitution_date, period_number])
  @@index([college_id, substitution_date, substitute_faculty_uid], map: "idx_fac_sub_date")
  @@map("faculty_substitutions")
}
```

## Migration SQL + Canonical RLS Policies (`#03_timetable_optimizer.sql`)

```sql
-- 1. Academic Rooms
CREATE TABLE IF NOT EXISTS public.academic_rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  college_id TEXT NOT NULL REFERENCES public.colleges(id) ON DELETE CASCADE,
  department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  room_code VARCHAR(40) NOT NULL,
  building VARCHAR(100) NOT NULL,
  room_type VARCHAR(20) NOT NULL CHECK (room_type IN ('LECTURE', 'LAB', 'SEMINAR')),
  capacity INT NOT NULL CHECK (capacity > 0),
  equipment_tags TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_academic_rooms_college_code UNIQUE (college_id, room_code)
);

CREATE INDEX IF NOT EXISTS idx_academic_rooms_college_dept
  ON public.academic_rooms(college_id, department_id);

ALTER TABLE public.academic_rooms ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.academic_rooms FROM anon, authenticated, PUBLIC;

CREATE POLICY "deny_anon_all_academic_rooms"
  ON public.academic_rooms FOR ALL TO anon USING (false) WITH CHECK (false);
CREATE POLICY "deny_auth_all_academic_rooms"
  ON public.academic_rooms FOR ALL TO authenticated USING (false) WITH CHECK (false);

-- 2. Faculty Availability
CREATE TABLE IF NOT EXISTS public.faculty_availability (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  college_id TEXT NOT NULL REFERENCES public.colleges(id) ON DELETE CASCADE,
  department_id UUID NOT NULL REFERENCES public.departments(id) ON DELETE CASCADE,
  faculty_uid TEXT NOT NULL REFERENCES public.authed_users(uid) ON UPDATE CASCADE ON DELETE CASCADE,
  max_periods_per_day INT NOT NULL DEFAULT 4 CHECK (max_periods_per_day BETWEEN 1 AND 10),
  max_periods_per_week INT NOT NULL DEFAULT 18 CHECK (max_periods_per_week BETWEEN 1 AND 42),
  max_consecutive INT NOT NULL DEFAULT 2 CHECK (max_consecutive BETWEEN 1 AND 6),
  unavailable_slots JSONB NOT NULL DEFAULT '[]'::jsonb,
  preferred_slots JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_faculty_availability_college_uid UNIQUE (college_id, faculty_uid)
);

CREATE INDEX IF NOT EXISTS idx_faculty_availability_college_dept
  ON public.faculty_availability(college_id, department_id);

ALTER TABLE public.faculty_availability ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.faculty_availability FROM anon, authenticated, PUBLIC;

CREATE POLICY "deny_anon_all_faculty_availability"
  ON public.faculty_availability FOR ALL TO anon USING (false) WITH CHECK (false);
CREATE POLICY "deny_auth_all_faculty_availability"
  ON public.faculty_availability FOR ALL TO authenticated USING (false) WITH CHECK (false);

-- 3. Timetable Generation Runs (version history & status lifecycle)
CREATE TABLE IF NOT EXISTS public.timetable_generation_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  college_id TEXT NOT NULL REFERENCES public.colleges(id) ON DELETE CASCADE,
  department_id UUID NOT NULL REFERENCES public.departments(id) ON DELETE CASCADE,
  academic_year_id UUID REFERENCES public.academic_years(id) ON DELETE SET NULL,
  semester_number INT NOT NULL CHECK (semester_number BETWEEN 1 AND 12),
  version_number INT NOT NULL CHECK (version_number >= 1),
  status VARCHAR(24) NOT NULL CHECK (status IN ('DRAFT', 'INFEASIBLE', 'VALIDATED', 'PUBLISHED', 'SUPERSEDED')),
  fitness_score DOUBLE PRECISION,
  hard_conflict_count INT NOT NULL DEFAULT 0,
  soft_penalty_score INT NOT NULL DEFAULT 0,
  conflict_diagnostics JSONB,
  solver_config JSONB NOT NULL,
  created_by_uid TEXT NOT NULL,
  approved_by_uid TEXT,
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_tt_runs_dept_sem_version UNIQUE (department_id, semester_number, version_number)
);

CREATE INDEX IF NOT EXISTS idx_tt_runs_dept_sem
  ON public.timetable_generation_runs(college_id, department_id, semester_number, version_number DESC);

ALTER TABLE public.timetable_generation_runs ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.timetable_generation_runs FROM anon, authenticated, PUBLIC;

CREATE POLICY "deny_anon_all_tt_runs"
  ON public.timetable_generation_runs FOR ALL TO anon USING (false) WITH CHECK (false);
CREATE POLICY "deny_auth_all_tt_runs"
  ON public.timetable_generation_runs FOR ALL TO authenticated USING (false) WITH CHECK (false);

-- 4. Timetable Version Slots (DB-level hard non-overlap guarantees)
CREATE TABLE IF NOT EXISTS public.timetable_version_slots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id UUID NOT NULL REFERENCES public.timetable_generation_runs(id) ON DELETE CASCADE,
  class_id UUID NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  class_subject_id UUID NOT NULL REFERENCES public.class_subjects(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  faculty_uid TEXT NOT NULL REFERENCES public.authed_users(uid) ON UPDATE CASCADE ON DELETE CASCADE,
  room_id UUID NOT NULL REFERENCES public.academic_rooms(id) ON DELETE RESTRICT,
  day_of_week INT NOT NULL CHECK (day_of_week BETWEEN 1 AND 7),
  period_number INT NOT NULL CHECK (period_number BETWEEN 1 AND 12),
  is_locked BOOLEAN NOT NULL DEFAULT false,
  is_lab_block BOOLEAN NOT NULL DEFAULT false,
  CONSTRAINT uq_tt_slots_run_class_day_period UNIQUE (run_id, class_id, day_of_week, period_number),
  CONSTRAINT uq_tt_slots_run_faculty_day_period UNIQUE (run_id, faculty_uid, day_of_week, period_number),
  CONSTRAINT uq_tt_slots_run_room_day_period UNIQUE (run_id, room_id, day_of_week, period_number)
);

CREATE INDEX IF NOT EXISTS idx_tt_slots_run_id
  ON public.timetable_version_slots(run_id);

ALTER TABLE public.timetable_version_slots ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.timetable_version_slots FROM anon, authenticated, PUBLIC;

CREATE POLICY "deny_anon_all_tt_slots"
  ON public.timetable_version_slots FOR ALL TO anon USING (false) WITH CHECK (false);
CREATE POLICY "deny_auth_all_tt_slots"
  ON public.timetable_version_slots FOR ALL TO authenticated USING (false) WITH CHECK (false);

-- 5. Faculty Substitutions
CREATE TABLE IF NOT EXISTS public.faculty_substitutions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  college_id TEXT NOT NULL REFERENCES public.colleges(id) ON DELETE CASCADE,
  department_id UUID NOT NULL REFERENCES public.departments(id) ON DELETE CASCADE,
  class_id UUID NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  substitution_date DATE NOT NULL,
  period_number INT NOT NULL CHECK (period_number BETWEEN 1 AND 12),
  absent_faculty_uid TEXT NOT NULL REFERENCES public.authed_users(uid) ON UPDATE CASCADE ON DELETE CASCADE,
  substitute_faculty_uid TEXT NOT NULL REFERENCES public.authed_users(uid) ON UPDATE CASCADE ON DELETE CASCADE,
  status VARCHAR(20) NOT NULL DEFAULT 'ASSIGNED' CHECK (status IN ('ASSIGNED', 'COMPLETED', 'CANCELLED')),
  created_by_uid TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_fac_sub_class_date_period UNIQUE (class_id, substitution_date, period_number)
);

CREATE INDEX IF NOT EXISTS idx_fac_sub_date
  ON public.faculty_substitutions(college_id, substitution_date, substitute_faculty_uid);

ALTER TABLE public.faculty_substitutions ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.faculty_substitutions FROM anon, authenticated, PUBLIC;

CREATE POLICY "deny_anon_all_faculty_substitutions"
  ON public.faculty_substitutions FOR ALL TO anon USING (false) WITH CHECK (false);
CREATE POLICY "deny_auth_all_faculty_substitutions"
  ON public.faculty_substitutions FOR ALL TO authenticated USING (false) WITH CHECK (false);
```
