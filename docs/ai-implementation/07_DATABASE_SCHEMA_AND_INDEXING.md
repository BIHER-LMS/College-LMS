# 07 — Consolidated Database Schema, Migration Order & Indexing Strategy

**Maintainer:** Team Lead — Amirthavarsshan (with schema contributions from Varun, Harini, Faisal, Logeshwari, Adhithi)  
**Target Engine:** Supabase PostgreSQL (Transaction Pooler `:6543`, Direct `:5432`) via Prisma ORM `5.22.0`  

---

## 1. Existing Database Inventory & Schema Drift Analysis

### 1.1 Verified Live Inspection Limitation (`[UNKNOWN]`)
Running `cd backend && npx tsx src/scripts/examine_rls.ts` on `2026-12-07` failed with:
> `Error querying the database: FATAL: (ENOTFOUND) tenant/user postgres.lmnbsauvjqursjxocsgf not found`

Therefore, live `pg_tables`, `pg_indexes`, `pg_policies`, and live row-volume telemetry in Supabase are currently `[UNKNOWN]`. Before executing Phase F3 (`FOUNDATION-003`), run the verification procedure below once Supabase is active:
```bash
cd backend
npx tsx src/scripts/examine_rls.ts
npx prisma db pull --print > prisma_live_introspection.txt
```

### 1.2 Verified Checked-In Models (`backend/prisma/schema.prisma` — 23 Models) `[VERIFIED]`
- **Core Auth/Tenant (10 models):** `College`, `Role`, `Permission`, `RolePermission`, `User`, `UserRole`, `Profile`, `AccountApproval`, `Session`, `AuditLog` (UUID PKs, mapped camelCase/snake_case mix; enums `AccountStatus`, `ApprovalStatus`, `RoleName`, `AuditAction`).
- **Supabase Academic & LMS Models (13 models):** `AuthedUser` (`uid` String PK), `Department`, `AcademicYear`, `Program`, `Batch`, `Class`, `Semester`, `Subject`, `ClassSubject`, `Assignment`, `StudentSubmission`, `Topic`, `LearningContent` (`BigInt? file_size_bytes`), `LearningEvent`, `StudentContentProgress`, `StudentSubjectFeature`, `SubmissionVersion`, `Announcement` (enums `LearningContentType`, `LearningEventType`).

### 1.3 Verified Raw-SQL Tables & Drift Not in `schema.prisma` `[VERIFIED]`
From `backend/src/scripts/init_faculty_tables.ts`, `init_leaves_table.ts`, `create_performance_indexes.ts`, `faculty.repository.ts`, and `sql/*.sql`:
1. `faculty_timetables` (`id UUID PK`, `faculty_uid`, `day_of_week`, `period`, `start_time`, `end_time`, `class_id`, `class_name`, `subject_id`, `subject_name`, `room`, timestamps; no FKs)
2. `faculty_reminders` (`id UUID PK`, `faculty_uid`, `title`, `type`, `class_id`, `class_name`, `subject_name`, `due_date`, `due_time`, `priority`, `description`, `status`, timestamps; no FKs)
3. `class_timetables` (`id UUID PK`, `class_id`, `day_of_week`, `period`, `start_time`, `end_time`, `subject_name`, `subject_code`, `faculty_name`, `room`, timestamps; no FKs)
4. `attendance_sessions` (`id UUID PK`, `class_id`, `faculty_uid`, `subject_id`, `date`, `period`, `remarks`, timestamps; `UNIQUE(class_id, date, period)`)
5. `attendance_records` (`id UUID PK`, `attendance_session_id -> attendance_sessions(id) ON DELETE CASCADE`, `student_uid`, `status "AttendanceStatus"`, `remarks`, timestamps; `UNIQUE(attendance_session_id, student_uid)`)
6. `student_leaves` (`id UUID PK`, `college_id`, `class_id`, `student_uid`, `student_name`, `register_number`, `reason_category`, `explanation`, `from_date`, `to_date`, `status`, `reviewed_by_uid`, `reviewed_by_name`, `review_remarks`, `reviewed_at`, timestamps; no FKs)
7. `classes.class_rep_uid` column (queried/updated in `faculty.repository.ts`, omitted from `schema.prisma` `Class`).
8. **Migration Drift `[VERIFIED]`:** `backend/prisma/migrations/20260929031542_add_college_profile_fields/migration.sql` contains an outdated `colleges` schema (`addressLine1` vs `address`, `UUID` vs `String`) and omits `authed_users` and all 13 Supabase LMS tables. Never blindly run `prisma migrate reset` on production!
9. **Uncovered RLS Gap `[VERIFIED]`:** `rls_phase1_private_tables.sql` (15 tables) and `rls_phase2_browser_tables.sql` (9 tables) omit 11 tables (`class_subjects`, `assignments`, `student_submissions`, `submission_versions`, `topics`, `learning_contents`, `learning_events`, `student_content_progress`, `student_subject_features`, `announcements`, `student_leaves`).

---

## 2. Consolidated Schema Design Across All 5 Features `[PROPOSED]`

### 2.1 Existing Table Reuse & Identity Rule
- **Identity Key Convention:** Every active LMS entity (`Department`, `Class`, `ClassSubject`, `Assignment`, `StudentSubmission`, `LearningContent`, `attendance_sessions`, `student_leaves`) anchors user foreign keys on **`authed_users.uid` (`String`)** rather than `users.id`, while `college_id` anchors on **`colleges.id` (`String`)**. **Rule:** All new feature tables MUST reference `colleges(id)` for tenant isolation and `authed_users(uid)` (`ON UPDATE CASCADE`) for user ownership/mentorship—never mixing `users.id` and `authed_users.uid` arbitrarily! (Until placeholder `std_*`/`fac_*` UIDs are phased out or updated with `ON UPDATE CASCADE`, `/api/auth/sync` rebinding must also cascade cleanly).
- **Reuse:** Reuses `colleges`, `departments`, `academic_years`, `semesters`, `programs`, `batches`, `classes`, `subjects`, `class_subjects`, `topics`, `learning_contents`, `authed_users`, `student_subject_features`, `class_timetables`, `faculty_timetables`, `attendance_sessions`.

### 2.2 Consolidated ER Diagram

```mermaid
erDiagram
    colleges ||--o{ ai_usage_logs : "meters"
    colleges ||--o{ copilot_conversations : "scopes"
    authed_users ||--o{ copilot_conversations : "owns"
    copilot_conversations ||--o{ copilot_messages : "contains"
    authed_users ||--o{ student_study_plans : "follows"

    class_subjects ||--o{ coding_assignments : "assigns"
    coding_assignments ||--o{ coding_test_cases : "evaluates_with"
    coding_assignments ||--o{ coding_submissions : "receives"
    authed_users ||--o{ coding_submissions : "submits"

    subjects ||--o{ question_bank_items : "categorizes"
    topics ||--o{ question_bank_items : "covers"
    colleges ||--o{ exam_blueprints : "defines"
    exam_blueprints ||--o{ exam_papers : "generates"
    exam_papers ||--o{ exam_paper_versions : "snapshots"
    exam_papers ||--o{ exam_paper_questions : "maps"
    question_bank_items ||--o{ exam_paper_questions : "included_in"

    colleges ||--o{ academic_rooms : "owns"
    departments ||--o{ faculty_availability : "schedules"
    departments ||--o{ timetable_generation_runs : "optimizes"
    timetable_generation_runs ||--o{ timetable_version_slots : "contains"
    departments ||--o{ faculty_substitutions : "covers"

    departments ||--o{ research_projects : "hosts"
    research_projects ||--o{ research_project_members : "collaborates"
    research_projects ||--o{ research_milestones : "tracks"
    research_projects ||--o{ research_documents : "stores"
    research_documents ||--o{ research_document_versions : "versions"
    research_projects ||--o{ research_citations : "cites"
    research_projects ||--o{ research_notes : "documents"
```

### 2.3 Complete Proposed Table Inventory (19 New Tables + RLS)

| Owning Dev | Table Name | Purpose & Tenant Key | Key Columns, Types & Constraints | Lifecycle / Deletion |
| :--- | :--- | :--- | :--- | :--- |
| **Amirthavarsshan** (`shared`) | `ai_usage_logs` | Token/cost telemetry & quota audit (`college_id`) | `id UUID PK`, `college_id TEXT FK`, `user_uid TEXT`, `feature VARCHAR(40)`, `model VARCHAR(80)`, `prompt_tokens INT`, `completion_tokens INT`, `latency_ms INT`, `status VARCHAR(20)`, `created_at TIMESTAMPTZ` | 90-day retention purge; anonymized if user deleted |
| **Varun** (`copilot`) | `copilot_conversations` | Student tutoring chat sessions (`college_id`, `student_uid`) | `id UUID PK`, `college_id TEXT FK`, `student_uid TEXT FK`, `class_subject_id UUID? FK`, `title VARCHAR(200)`, `language_pref VARCHAR(16) DEFAULT 'en'`, `is_archived BOOLEAN DEFAULT false`, `created_at`, `updated_at` | Cascade on student/college delete |
| **Varun** (`copilot`) | `copilot_messages` | Chat messages, tool calls & verified citations (`conversation_id`) | `id UUID PK`, `conversation_id UUID FK`, `role VARCHAR(16)` (`'user'|'assistant'` check), `content TEXT`, `tools_executed JSONB`, `citations JSONB`, `verified_data_flags JSONB`, `created_at` | Cascade on conversation delete |
| **Varun** (`copilot`) | `student_study_plans` | Personalized revision schedules & weak topics (`college_id`, `student_uid`) | `id UUID PK`, `college_id TEXT FK`, `student_uid TEXT FK`, `class_subject_id UUID? FK`, `title VARCHAR(200)`, `target_exam_date DATE?`, `weak_topics JSONB`, `schedule_items JSONB`, `ai_generated BOOLEAN DEFAULT true`, `status VARCHAR(20) DEFAULT 'ACTIVE'`, timestamps | Cascade on student/college delete |
| **Harini** (`coding-lab`) | `coding_assignments` | Programming problems & labs (`college_id`, `class_subject_id`) | `id UUID PK`, `college_id TEXT FK`, `class_subject_id UUID? FK`, `faculty_uid TEXT FK`, `title VARCHAR(200)`, `slug VARCHAR(120)`, `difficulty VARCHAR(16)`, `problem_markdown TEXT`, `allowed_languages TEXT[]`, `starter_code JSONB`, `time_limit_ms INT DEFAULT 2000`, `memory_limit_kb INT DEFAULT 262144`, `max_score INT DEFAULT 100`, `due_date TIMESTAMPTZ?`, `is_published BOOLEAN DEFAULT false`, timestamps; `UNIQUE(college_id, slug)` | Cascade on college; soft archive if submissions exist |
| **Harini** (`coding-lab`) | `coding_test_cases` | Public & hidden test cases (`assignment_id`) | `id UUID PK`, `assignment_id UUID FK`, `ordinal INT`, `stdin TEXT`, `expected_stdout TEXT`, `is_hidden BOOLEAN DEFAULT false`, `points INT DEFAULT 10`, `explanation TEXT?` | Cascade on assignment delete |
| **Harini** (`coding-lab`) | `coding_submissions` | Student code executions & AI debug logs (`college_id`, `student_uid`) | `id UUID PK`, `college_id TEXT FK`, `assignment_id UUID FK`, `student_uid TEXT FK`, `language VARCHAR(20)`, `source_code TEXT`, `custom_stdin TEXT?`, `is_practice BOOLEAN DEFAULT false`, `status VARCHAR(32)`, `passed_tests INT DEFAULT 0`, `total_tests INT DEFAULT 0`, `score DOUBLE PRECISION DEFAULT 0`, `exec_time_ms INT?`, `memory_kb INT?`, `stdout TEXT?`, `stderr TEXT?`, `ai_debug_hint TEXT?`, `created_at TIMESTAMPTZ`; `CHECK(language IN ('python','c','cpp','java'))` | Cascade on assignment/student; keep latest + graded history |
| **Faisal** (`exam-studio`) | `question_bank_items` | Reusable syllabus-aligned question bank (`college_id`, `subject_id`) | `id UUID PK`, `college_id TEXT FK`, `department_id UUID FK`, `subject_id UUID FK`, `topic_id UUID? FK`, `created_by_uid TEXT FK`, `unit_number INT`, `bloom_level VARCHAR(20)` (`L1_REMEMBER`..`L6_CREATE`), `difficulty VARCHAR(16)`, `question_type VARCHAR(24)`, `marks INT`, `question_text TEXT`, `options JSONB?`, `answer_key TEXT`, `marking_scheme TEXT`, `rubric JSONB?`, `content_hash CHAR(64)`, `is_ai_generated BOOLEAN DEFAULT false`, `is_archived BOOLEAN DEFAULT false`, timestamps; `UNIQUE(subject_id, content_hash)` | Soft-archive (`is_archived=true`) when referenced by historical papers |
| **Faisal** (`exam-studio`) | `exam_blueprints` | Reusable exam paper structure templates (`college_id`, `subject_id`) | `id UUID PK`, `college_id TEXT FK`, `department_id UUID FK`, `subject_id UUID FK`, `created_by_uid TEXT FK`, `title VARCHAR(200)`, `total_marks INT`, `duration_minutes INT`, `sections_config JSONB`, `unit_distribution JSONB`, `bloom_distribution JSONB`, `difficulty_distribution JSONB`, timestamps | Restrict delete if active papers exist |
| **Faisal** (`exam-studio`) | `exam_papers` | Draft, reviewed & approved exam papers (`college_id`) | `id UUID PK`, `college_id TEXT FK`, `department_id UUID FK`, `subject_id UUID FK`, `blueprint_id UUID? FK`, `created_by_uid TEXT FK`, `approved_by_uid TEXT?`, `title VARCHAR(200)`, `exam_code VARCHAR(60)`, `set_label VARCHAR(16) DEFAULT 'SET-A'`, `status VARCHAR(24) DEFAULT 'DRAFT'` (`DRAFT|UNDER_REVIEW|APPROVED|PUBLISHED|ARCHIVED`), `total_marks INT`, `validation_report JSONB`, `published_at TIMESTAMPTZ?`, `approved_at TIMESTAMPTZ?`, timestamps; `UNIQUE(college_id, exam_code, set_label)` | Strict audit retention; never exposed to students until `PUBLISHED` |
| **Faisal** (`exam-studio`) | `exam_paper_questions` | Ordered paper sections + marks snapshot (`paper_id`) | `id UUID PK`, `paper_id UUID FK`, `question_id UUID FK`, `section_name VARCHAR(60)`, `question_number INT`, `choice_group VARCHAR(16)?`, `allocated_marks INT`, `snapshot_text TEXT`, `snapshot_answer_key TEXT`, `snapshot_rubric JSONB?` | Cascade on paper delete |
| **Faisal** (`exam-studio`) | `exam_paper_versions` | Immutable edit/approval version snapshots (`paper_id`) | `id UUID PK`, `paper_id UUID FK`, `version_number INT`, `edited_by_uid TEXT`, `change_summary VARCHAR(255)`, `snapshot_json JSONB`, `created_at TIMESTAMPTZ`; `UNIQUE(paper_id, version_number)` | Immutable append-only audit trail |
| **Logeshwari** (`timetable`) | `academic_rooms` | Physical classrooms & specialized labs (`college_id`) | `id UUID PK`, `college_id TEXT FK`, `department_id UUID? FK`, `room_code VARCHAR(40)`, `building VARCHAR(100)`, `room_type VARCHAR(20)` (`LECTURE|LAB|SEMINAR`), `capacity INT`, `equipment_tags TEXT[]`, `is_active BOOLEAN DEFAULT true`, timestamps; `UNIQUE(college_id, room_code)` | Soft deactivate (`is_active=false`) |
| **Logeshwari** (`timetable`) | `faculty_availability` | Faculty teaching constraints & daily caps (`college_id`, `faculty_uid`) | `id UUID PK`, `college_id TEXT FK`, `department_id UUID FK`, `faculty_uid TEXT FK`, `max_periods_per_day INT DEFAULT 4`, `max_periods_per_week INT DEFAULT 18`, `max_consecutive INT DEFAULT 2`, `unavailable_slots JSONB`, `preferred_slots JSONB`, timestamps; `UNIQUE(college_id, faculty_uid)` | Cascade on faculty/college |
| **Logeshwari** (`timetable`) | `timetable_generation_runs` | Solver runs, status, feasibility report & versions (`college_id`, `department_id`) | `id UUID PK`, `college_id TEXT FK`, `department_id UUID FK`, `academic_year_id UUID? FK`, `semester_number INT`, `version_number INT`, `status VARCHAR(24)` (`DRAFT|INFEASIBLE|VALIDATED|PUBLISHED|SUPERSEDED`), `fitness_score DOUBLE PRECISION?`, `hard_conflict_count INT DEFAULT 0`, `soft_penalty_score INT DEFAULT 0`, `conflict_diagnostics JSONB?`, `solver_config JSONB`, `created_by_uid TEXT`, `approved_by_uid TEXT?`, `published_at TIMESTAMPTZ?`, timestamps; `UNIQUE(department_id, semester_number, version_number)` | Preserve published history (`SUPERSEDED`) |
| **Logeshwari** (`timetable`) | `timetable_version_slots` | Normalized slots inside a run (`run_id`) | `id UUID PK`, `run_id UUID FK`, `class_id UUID FK`, `class_subject_id UUID FK`, `subject_id UUID FK`, `faculty_uid TEXT FK`, `room_id UUID FK`, `day_of_week INT`, `period_number INT`, `is_locked BOOLEAN DEFAULT false`, `is_lab_block BOOLEAN DEFAULT false`; `CHECK(day_of_week BETWEEN 1 AND 7)`, `UNIQUE(run_id, class_id, day_of_week, period_number)` | Cascade on draft run delete; locked after publish |
| **Logeshwari** (`timetable`) | `faculty_substitutions` | Date-specific substitution overrides (`college_id`) | `id UUID PK`, `college_id TEXT FK`, `department_id UUID FK`, `class_id UUID FK`, `subject_id UUID FK`, `substitution_date DATE`, `period_number INT`, `absent_faculty_uid TEXT`, `substitute_faculty_uid TEXT`, `status VARCHAR(20) DEFAULT 'ASSIGNED'`, `created_by_uid TEXT`, timestamps; `UNIQUE(class_id, substitution_date, period_number)` | Retain 1 academic year |
| **Adhithi** (`research`) | `research_projects` | Student/faculty research & capstone projects (`college_id`, `department_id`) | `id UUID PK`, `college_id TEXT FK`, `department_id UUID FK`, `owner_uid TEXT FK`, `mentor_faculty_uid TEXT? FK`, `title VARCHAR(255)`, `abstract TEXT`, `domain VARCHAR(100)`, `status VARCHAR(24) DEFAULT 'PROPOSAL'`, `current_version INT DEFAULT 1`, timestamps | Cascade on college; protect archived published work |
| **Adhithi** (`research`) | `research_project_members` | Team & permission roles (`project_id`) | `id UUID PK`, `project_id UUID FK`, `user_uid TEXT FK`, `member_role VARCHAR(20)` (`OWNER|CO_AUTHOR|MENTOR|REVIEWER`), `joined_at TIMESTAMPTZ`; `UNIQUE(project_id, user_uid)` | Cascade on project delete |
| **Adhithi** (`research`) | `research_milestones` | Proposals, milestone progress & deadlines (`project_id`) | `id UUID PK`, `project_id UUID FK`, `title VARCHAR(200)`, `description TEXT?`, `due_date DATE?`, `status VARCHAR(20) DEFAULT 'PENDING'`, `faculty_feedback TEXT?`, `completed_at TIMESTAMPTZ?`, timestamps | Cascade on project delete |
| **Adhithi** (`research`) | `research_documents` | Metadata for uploaded papers/presentations (`project_id`) | `id UUID PK`, `project_id UUID FK`, `uploaded_by_uid TEXT`, `title VARCHAR(200)`, `doc_type VARCHAR(30)` (`PROPOSAL|MANUSCRIPT|PRESENTATION|DATASET`), `current_version INT DEFAULT 1`, `retention_until DATE?`, timestamps | Cascade + Cloudinary cleanup job |
| **Adhithi** (`research`) | `research_document_versions` | Versioned Cloudinary artifacts & hashes (`document_id`) | `id UUID PK`, `document_id UUID FK`, `version_number INT`, `file_url TEXT`, `public_id VARCHAR(255)`, `file_size_bytes BIGINT`, `sha256_checksum CHAR(64)`, `changelog TEXT?`, `uploaded_by_uid TEXT`, `created_at TIMESTAMPTZ`; `UNIQUE(document_id, version_number)` | Immutable version chain |
| **Adhithi** (`research`) | `research_citations` | Verified Crossref/OpenAlex bibliographic refs (`project_id`) | `id UUID PK`, `project_id UUID FK`, `doi VARCHAR(150)?`, `source_provider VARCHAR(30)` (`CROSSREF|OPENALEX|MANUAL_VERIFIED`), `title TEXT`, `authors JSONB`, `venue VARCHAR(255)?`, `published_year INT?`, `source_url TEXT?`, `verified_metadata JSONB`, `bibtex TEXT?`, `ai_summary TEXT?`, `created_at TIMESTAMPTZ` | Cascade on project delete; never fabricate DOI |
| **Adhithi** (`research`) | `research_notes` | Collaborative literature & methodology notes (`project_id`) | `id UUID PK`, `project_id UUID FK`, `author_uid TEXT`, `title VARCHAR(200)`, `markdown_body TEXT`, `tags TEXT[]`, timestamps | Cascade on project delete |

*(Note: Total new feature tables = 23 normalized tables + 1 `ai_usage_logs` table; existing `schema.prisma` tables remain untouched except additive relation fields).*

---

## 3. Migration Execution Sequence & Rollback Rules `[PROPOSED]`

All migrations MUST be compiled onto `develop` sequentially by **Amirthavarsshan** (`prisma migrate dev --create-only` locally, `prisma migrate deploy` in staging/production). Every migration SQL file MUST append `ALTER TABLE ... ENABLE ROW LEVEL SECURITY; REVOKE ALL ...; CREATE POLICY deny_anon_...; CREATE POLICY deny_auth_...;`.

| Order | Migration Name | Feature Owner | Dependency | Rollback Procedure |
| :--- | :--- | :--- | :--- | :--- |
| **01** | `20261208_01_baseline_raw_sql_and_rls_fix` | Amirthavarsshan | None | Revert added constraints; do NOT drop raw tables (`attendance_*`, `*_timetables`, `student_leaves`) |
| **02** | `20261208_02_add_ai_usage_logs` | Amirthavarsshan | `#01` | `DROP TABLE IF EXISTS ai_usage_logs;` |
| **03** | `20261208_03_add_timetable_optimizer` | Logeshwari | `#01` | Drop `faculty_substitutions`, `timetable_version_slots`, `timetable_generation_runs`, `faculty_availability`, `academic_rooms` |
| **04** | `20261208_04_add_research_workspace` | Adhithi | `#01` | Drop `research_*` tables in reverse FK order |
| **05** | `20261208_05_add_exam_studio` | Faisal | `#01` | Drop `exam_paper_versions`, `exam_paper_questions`, `exam_papers`, `exam_blueprints`, `question_bank_items` |
| **06** | `20261208_06_add_coding_lab` | Harini | `#01` | Drop `coding_submissions`, `coding_test_cases`, `coding_assignments` |
| **07** | `20261208_07_add_academic_copilot` | Varun | `#02` | Drop `student_study_plans`, `copilot_messages`, `copilot_conversations` |

---

## 4. Database Indexing Strategy `[PROPOSED]`

**Anti-Bloat Principle:** Do NOT index low-cardinality booleans/enums alone or duplicate left-prefix columns already covered by `UNIQUE` constraints. Every index below serves an identified high-frequency workload.

| Index Name | Table & Columns (Order) | Type | Supported Query Pattern | Selectivity & Tradeoff |
| :--- | :--- | :--- | :--- | :--- |
| `idx_ai_usage_college_day` | `ai_usage_logs(college_id, user_uid, created_at DESC)` | B-Tree Composite | Daily token/rate quota lookup & admin cost reports | High selectivity; append-only table (acceptable write cost) |
| `idx_copilot_conv_student_upd` | `copilot_conversations(student_uid, is_archived, updated_at DESC)` | B-Tree Partial (`WHERE is_archived = false`) | Student sidebar recent conversations list | Partial index shrinks size & avoids sorting archived threads |
| `idx_copilot_msg_conv_created` | `copilot_messages(conversation_id, created_at ASC)` | B-Tree Composite | Ordered paginated chat history load | High selectivity per session; covers `ORDER BY created_at` |
| `idx_coding_assign_cs_pub` | `coding_assignments(class_subject_id, due_date ASC) WHERE is_published = true` | B-Tree Partial | Student active lab listing ordered by deadline | Excludes unpublished drafts; avoids full scans |
| `idx_coding_sub_student_assign` | `coding_submissions(student_uid, assignment_id, created_at DESC)` | B-Tree Composite | Student latest submission & history lookup | Supports index-only sort for `LIMIT 20` |
| `idx_qbank_subject_unit_bloom` | `question_bank_items(subject_id, unit_number, bloom_level) WHERE is_archived = false` | B-Tree Partial | Exam Studio blueprint filter during paper assembly | Covers multi-filter question selection cleanly; omits redundant single-col indexes |
| `idx_qbank_search_gin` | `question_bank_items USING GIN (to_tsvector('english', question_text))` | GIN Full-Text | Keyword duplicate check & faculty search | High read speedup; justify only on ~1k–50k question rows (higher write amplification on bulk import) |
| `idx_exam_paper_status_dept` | `exam_papers(college_id, department_id, status, updated_at DESC)` | B-Tree Composite | HOD review queue & faculty draft listing | Strict tenant-first prefix |
| `idx_tt_slots_run_faculty` | `timetable_version_slots(run_id, faculty_uid, day_of_week, period_number)` | B-Tree Unique/Composite | Solver/UI conflict detection for teacher double-booking | Enforces hard teacher constraint at DB level! |
| `idx_tt_slots_run_room` | `timetable_version_slots(run_id, room_id, day_of_week, period_number)` | B-Tree Unique/Composite | Solver/UI conflict detection for room double-booking | Enforces hard room constraint at DB level! |
| `idx_research_proj_dept_status` | `research_projects(college_id, department_id, status, updated_at DESC)` | B-Tree Composite | Departmental project & capstone gallery | Tenant-first prefix prevents cross-college scan |
| `idx_research_cit_doi` | `research_citations(doi) WHERE doi IS NOT NULL` | B-Tree Partial | Cross-project DOI deduplication & metadata cache check | Compact partial index |

> **Validation Procedure (`[PROPOSED]` — once Supabase is online):** Run `EXPLAIN (ANALYZE, BUFFERS) SELECT ...` on seeded synthetic datasets (`N=5,000` rows) in staging before production cutover; do **not** claim empirical plan costs prior to live execution.

---

## 5. Query Optimization Rules Across All Modules `[PROPOSED]`

1. **Eliminate N+1 Queries:** Use batched `IN (...)` / `ANY($1::uuid[])` or single Prisma `select` projections (never inside `for` loops, e.g., batch-fetch test cases per assignment, batch-fetch `authed_users` profiles for project members).
2. **Enforce Pagination & Explicit `select`:** Every list endpoint (`copilot_messages`, `coding_submissions`, `question_bank_items`, `research_projects`) MUST use cursor or bounded `take: Math.min(limit, 50)` + `select` (never load unbounded `source_code`, `snapshot_json`, or `markdown_body` columns in list endpoints!).
3. **Single-Round-Trip Transactions (`$transaction`):**
   - Publishing a timetable (`timetableOptimizer.service.ts`) MUST execute inside one `prisma.$transaction` with `FOR UPDATE` on `timetable_generation_runs`, flipping old published runs to `SUPERSEDED` and atomically replacing `class_timetables` + `faculty_timetables`.
   - Finalizing an exam paper version (`examStudio.service.ts`) MUST atomically insert `exam_paper_versions` and update `exam_papers.status`.
   - Coding Lab submissions MUST guard `is_practice` vs graded scores without long-held DB transactions while waiting on external sandbox HTTP! (Create/update submission row *after* sandbox response returns—never hold a PostgreSQL connection open during a 5s Judge0 execution!).
