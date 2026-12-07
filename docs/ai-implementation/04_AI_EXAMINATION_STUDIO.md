# 04 — AI Examination & Question Paper Studio Implementation Plan

## 1. Executive Summary
The **AI Examination & Question Paper Studio** empowers faculty and Heads of Department to curate syllabus-aligned Question Banks (`subjects` + `topics` + published `learning_contents`), configure unit-wise & Bloom's-Taxonomy blueprints, synthesize novel non-duplicate questions with answer keys, marking schemes, and evaluation rubrics via `AiGatewayService`, generate multiple balanced question paper sets (`SET-A`, `SET-B`, `SET-C`), enforce **deterministic marks/distribution/duplicate validation**, require **human approval** before publication, and export print-ready institutional PDF/DOCX/Markdown documents while keeping unpublished papers completely sealed from students.

## 2. Developer Name & Assigned Git Branch
- **Owning Developer:** Faisal
- **Assigned Branch:** `feature/ai-exam-studio` (branched from `develop` after `FOUNDATION-001..007`)
- **Integration Target:** `develop`

## 3. Feature Objectives
1. Faculty-controlled question bank & examination studio aligned with existing `subjects`, `topics`, and `learning_contents`.
2. Automated syllabus/material ingestion (`MARKDOWN` notes & uploaded PDF text excerpts) to ground AI-generated questions.
3. Deterministic validation of total marks, section marks, question counts, unit coverage, difficulty mix, and SHA-256 + Jaccard duplicate detection.
4. Multiple parallel set generation (`SET-A` vs `SET-B`) with bounded overlap.
5. Mandatory human review & approval workflow (`DRAFT` -> `UNDER_REVIEW` -> `APPROVED` -> `PUBLISHED`) with immutable version history (`exam_paper_versions`).
6. Zero unauthorized disclosure of unpublished papers, drafts, or answer keys to students or unrelated departments.

## 4. Complete Functional Requirements
- **FR-EXM-01:** Manage subject Question Banks (`question_bank_items`) tagged with `unit_number`, `bloom_level` (`L1_REMEMBER`..`L6_CREATE`), `difficulty` (`EASY|MEDIUM|HARD`), `question_type` (`MCQ|SHORT|ESSAY|NUMERICAL`), `marks`, `answer_key`, `marking_scheme`, and `rubric`.
- **FR-EXM-02:** Ingest existing faculty-published `learning_contents` (`MARKDOWN` or text extracted from PDF uploads) as context for AI question drafting.
- **FR-EXM-03:** Create reusable `exam_blueprints` specifying total marks, duration, sections (`Part A: 10 x 2m`, `Part B: 5 x 16m Either/Or`), unit percentages, Bloom weights, and difficulty weights.
- **FR-EXM-04:** Generate 1 or multiple paper sets (`SET-A`, `SET-B`) combining verified Question Bank items with AI-drafted fill-in questions (all AI questions stored as editable drafts requiring faculty acceptance).
- **FR-EXM-05:** Enforce deterministic `BlueprintValidator` rejecting/flagging any paper whose sum of marks, section counts, unit coverage, or duplicate check fails.
- **FR-EXM-06:** Full faculty editing (swap/regenerate question, edit rubric/answer key) saving immutable snapshots to `exam_paper_versions`.
- **FR-EXM-07:** Lifecycle approval (`DRAFT` -> `UNDER_REVIEW` by Faculty -> `APPROVED` by HOD/COE -> `PUBLISHED` exam archive or locked official print).
- **FR-EXM-08:** Export clean HTML-to-print/PDF & structured Markdown/DOCX payloads (with separate Question Paper vs Answer Key & Rubric exports).

## 5. Non-Functional Requirements
- **Confidentiality:** Unpublished/draft papers and answer keys MUST emit `Cache-Control: private, no-store`, never enter `MemoryCache` or Qdrant `student_knowledge_base`, and block `STUDENT` role at router level (`requireRole('FACULTY', 'HOD', 'COLLEGE_ADMIN')`).
- **Latency (`[PROPOSED]`):** Bank CRUD `<= 180ms` p50; AI question batch synthesis `<= 3,500ms` p50 / `<= 7,500ms` p95; deterministic blueprint assembly `< 80ms`.
- **Reliability:** Marks validation is 100% deterministic TypeScript—never delegated to an LLM!

## 6. Existing Codebase Investigation `[VERIFIED]`
- `backend/prisma/schema.prisma`: `Subject` (`department_id`, `credits`, `semester_number`), `Topic` (`class_subject_id`, `order_index`), `LearningContent` (`markdown_content`, `file_url`, `content_type`), `ClassSubject`, `Department` (`hod_uid`), and `AcademicYear`/`Semester` exist.
- **No exam studio, question bank, or PDF export libraries** exist in `backend/package.json` or `frontend/package.json`.
- `backend/src/modules/faculty/faculty.middleware.ts` enforces `facultyAuthMiddleware` + `requireFaculty`. `hod_temp/middleware/authMiddleware.ts` checks `requireHODOrAdmin`.
- `frontend/src/utils/fileDownload.ts` provides `downloadFileWithGuaranteedName` for blob downloads.

## 7. Existing Function and Dependency Inventory `[VERIFIED]`
| Existing Symbol | File Path | Integration Plan |
| :--- | :--- | :--- |
| `prisma.subject`, `prisma.topic`, `prisma.learningContent` | `backend/src/config/database.ts` | **REUSE** curriculum hierarchy & published notes for syllabus grounding |
| `authenticateFirebaseUser`, `requireRole`, `requireTenant` | `backend/src/middleware/*` | **REUSE** strict RBAC (`FACULTY`, `HOD`, `COLLEGE_ADMIN` only) |
| `AiGatewayService` (JSON + Zod repair) | `backend/src/shared/ai/aiGateway.service.ts` (`FOUNDATION-004`) | **CONSUME** for structured question + answer key + rubric synthesis |
| `MarkdownViewer` | `frontend/src/components/MarkdownViewer.tsx` | **REUSE** for math/table/code question rendering |
| `downloadFileWithGuaranteedName` | `frontend/src/utils/fileDownload.ts` | **REUSE** for downloadable paper/answer-key exports |

## 8. User Roles and Permission Matrix
| Capability | `STUDENT` | `FACULTY` / `TRAINER` | `HOD` | `COLLEGE_ADMIN` |
| :--- | :---: | :---: | :---: | :---: |
| Question Bank CRUD (own/dept subjects) | ❌ **403** | ✅ Dept/assigned subjects | ✅ Dept subjects | ❌ Read-only audit |
| Generate Blueprint / AI Questions / Draft Paper | ❌ **403** | ✅ Own/assigned subjects | ✅ Dept subjects | ❌ |
| Review & `APPROVE` / `REJECT` Submitted Papers | ❌ **403** | ❌ Cannot self-approve! | ✅ Same `department_id` | ✅ College COE override |
| Export Official Question Paper & Answer Key | ❌ **403** | ✅ Own `DRAFT` preview only | ✅ `APPROVED` dept papers | ✅ College `APPROVED` papers |

## 9. Recommended Technology Stack With Justification
- **Backend:** Express + TypeScript + Prisma `5.22.0` + `AiGatewayService` (Groq JSON schema mode). For PDF/print export without heavy headless Chromium (`puppeteer` exceeds Vercel 250 MB serverless bundle limit `[VERIFIED]`!): generate structured **Print-Ready HTML + `@media print` CSS** on frontend (`window.print()` / clean A4 stylesheet) AND lightweight pure-JS DOCX/PDF/JSON-export stream via `docx` or `pdfkit` (`< 2 MB`, Vercel-compatible!). *Do NOT install `puppeteer` on Vercel backend!*
- **Frontend:** React `19.2.8`, Redux Toolkit (`examStudioSlice`), Tailwind Daylight palette, `MarkdownViewer.tsx` (tables + code blocks).

## 10. System Architecture
Faculty configures a `Blueprint` -> Backend queries matching `question_bank_items` (`WHERE is_archived = false` & `college_id`) -> if missing slots remain and `allowAiSynthesis = true`, pulls syllabus context from `topics` + `learning_contents.markdown_content` and calls `AiGatewayService` with strict Zod output schema (`questionText`, `answerKey`, `markingScheme`, `rubric`) -> `BlueprintValidator` runs exact marks/unit/Bloom/duplicate checks -> saves `DRAFT` + `exam_paper_versions` v1 -> Faculty reviews & submits `UNDER_REVIEW` -> HOD approves (`APPROVED`) -> locks snapshot (`exam_paper_questions`).

## 11. Mermaid Architecture Diagram
```mermaid
flowchart TD
    FacUI["Exam Studio UI (Blueprint + Paper Editor)"] --> Auth["RBAC Guard: FACULTY / HOD / COLLEGE_ADMIN ONLY (403 for STUDENT)"]
    Auth --> Svc["examStudio.service.ts"]
    
    Svc --> Bank["question_bank_items (Prisma + SHA256 Hash + PG FTS)"]
    Svc --> Syllabus["topics & learning_contents (Published Syllabus Context)"]
    Svc --> AIGW["AiGatewayService (Strict Zod Structured JSON Questions)"]
    
    Bank & AIGW --> Validator["Deterministic Blueprint & Multi-Set Validator
    (Marks Sum, Sections, Unit Coverage, Bloom %, Similarity Check)"]
    
    Validator -->|Valid| SaveDraft["exam_papers (DRAFT) + exam_paper_versions (v1)"]
    SaveDraft --> FacEdit["Faculty Swap/Edit -> v2, v3"]
    FacEdit --> Review["SUBMIT -> UNDER_REVIEW -> HOD/Admin APPROVED -> Export PDF/DOCX/Print"]
```

## 12. End-to-End User Workflows
1. **Material Ingestion & Bank Creation:** Faculty picks Subject `CS304`, imports Topic notes from `learning_contents`, clicks **AI Suggest 10 Bank Questions**, edits two stems/rubrics, and saves verified items to `question_bank_items` (system computes normalized `content_hash` to block exact duplicates).
2. **Multi-Set Blueprint Paper Assembly:** Faculty builds Blueprint (`100` marks: Part A `10x2`, Part B `5x16 Either/Or`), requests `2` sets (`SET-A`, `SET-B`). Deterministic selector + AI synthesizer builds both sets with `<= 15%` question overlap, equal unit coverage, and outputs `validation_report` confirming `100 === 100`.
3. **Human Approval & Export:** Faculty clicks **Submit for HOD Review** (paper edits locked while `UNDER_REVIEW`). HOD inspects unit/Bloom coverage bars and clicks **Approve**. Answer key export remains strictly gated to authorized faculty/HOD/admin.

## 13. Backend Architecture
```
backend/src/modules/exam-studio/
├── examStudio.routes.ts
├── examStudio.controller.ts
├── examStudio.service.ts
├── examStudio.repository.ts
├── examStudio.validation.ts
└── services/
    ├── blueprintValidator.ts      # Deterministic marks, section, Bloom, unit, multi-set overlap checks
    ├── duplicateDetector.ts       # Normalized SHA-256 + trigram/Jaccard similarity checker
    ├── materialIngestor.ts        # Safe truncated extractor from topics + learning_contents
    ├── questionSynthesizer.ts     # AiGatewayService wrapper with Zod question/rubric validation
    └── exportFormatter.ts         # Question Paper & Answer Key/Rubric export builder (JSON/MD/PDF-HTML)
```

## 14. Frontend Architecture
```
frontend/src/modules/exam-studio/
├── index.ts                       # Route manifest (/faculty/exam-studio/*, /hod/exam-studio/*) + slice
├── pages/
│   ├── QuestionBankPage.tsx
│   ├── BlueprintsPage.tsx
│   ├── PaperGeneratorPage.tsx
│   └── PaperReviewEditorPage.tsx  # Edit, swap, compare Set A vs B, submit/approve, print/export
├── components/
│   ├── BlueprintMatrixForm.tsx
│   ├── ValidationReportBanner.tsx # Visual green/red marks & unit coverage verification
│   ├── BloomDistributionBars.tsx  # Pure Tailwind SVG/div bars (zero bloated charting deps needed)
│   ├── PaperPrintSheet.tsx        # A4 CSS print layout (Question Paper mode vs Answer Key mode)
│   └── VersionHistoryDrawer.tsx
├── store/
│   └── examStudioSlice.ts
└── services/
    └── examStudioApi.ts
```

## 15. Database Schema and Relationships `[PROPOSED]`
Migration `#05` (compiled by Amirthavarsshan):
- **`question_bank_items`:** `id UUID PK`, `college_id TEXT FK -> colleges(id)`, `department_id UUID FK -> departments(id)`, `subject_id UUID FK -> subjects(id)`, `topic_id UUID? FK -> topics(id) ON DELETE SET NULL`, `created_by_uid TEXT FK -> authed_users(uid) ON UPDATE CASCADE`, `unit_number INT`, `bloom_level VARCHAR(20)`, `difficulty VARCHAR(16)`, `question_type VARCHAR(24)`, `marks INT`, `question_text TEXT`, `options JSONB?`, `answer_key TEXT`, `marking_scheme TEXT`, `rubric JSONB?`, `content_hash CHAR(64)`, `is_ai_generated BOOLEAN DEFAULT false`, `is_archived BOOLEAN DEFAULT false`, timestamps; `UNIQUE(subject_id, content_hash)`.
- **`exam_blueprints`:** `id UUID PK`, `college_id TEXT FK`, `department_id UUID FK`, `subject_id UUID FK`, `created_by_uid TEXT FK`, `title VARCHAR(200)`, `total_marks INT`, `duration_minutes INT`, `sections_config JSONB`, `unit_distribution JSONB`, `bloom_distribution JSONB`, `difficulty_distribution JSONB`, timestamps.
- **`exam_papers`:** `id UUID PK`, `college_id TEXT FK`, `department_id UUID FK`, `subject_id UUID FK`, `blueprint_id UUID? FK -> exam_blueprints(id)`, `created_by_uid TEXT FK`, `approved_by_uid TEXT? FK`, `title VARCHAR(200)`, `exam_code VARCHAR(60)`, `set_label VARCHAR(16) DEFAULT 'SET-A'`, `status VARCHAR(24) DEFAULT 'DRAFT'`, `total_marks INT`, `validation_report JSONB`, `approved_at TIMESTAMPTZ?`, `published_at TIMESTAMPTZ?`, timestamps; `UNIQUE(college_id, exam_code, set_label)`.
- **`exam_paper_questions`:** `id UUID PK`, `paper_id UUID FK -> exam_papers(id) ON DELETE CASCADE`, `question_id UUID FK -> question_bank_items(id)`, `section_name VARCHAR(60)`, `question_number INT`, `choice_group VARCHAR(16)?`, `allocated_marks INT`, `snapshot_text TEXT`, `snapshot_answer_key TEXT`, `snapshot_rubric JSONB?`.
- **`exam_paper_versions`:** `id UUID PK`, `paper_id UUID FK -> exam_papers(id) ON DELETE CASCADE`, `version_number INT`, `edited_by_uid TEXT`, `change_summary VARCHAR(255)`, `snapshot_json JSONB`, `created_at TIMESTAMPTZ`, `UNIQUE(paper_id, version_number)`.

## 16. Indexing Requirements
- `CREATE INDEX idx_qbank_subject_unit_bloom ON question_bank_items(subject_id, unit_number, bloom_level) WHERE is_archived = false;`
- `CREATE INDEX idx_qbank_search_gin ON question_bank_items USING GIN (to_tsvector('english', question_text));`
- `CREATE INDEX idx_exam_paper_status_dept ON exam_papers(college_id, department_id, status, updated_at DESC);`
- `CREATE INDEX idx_epq_paper_sec_num ON exam_paper_questions(paper_id, section_name, question_number);`

## 17. Optimized Query Patterns
- **Paper Assembly Query:** Load matching bank items in 1 query (`WHERE subject_id = $1 AND college_id = $2 AND is_archived = false` + `select` only needed fields), never running per-question queries in a loop.
- **Transactional Versioning:** `prisma.$transaction` with `FOR UPDATE` on `exam_papers` checks current `status === 'DRAFT'`, calculates `nextVersion`, writes `exam_paper_questions` + `exam_paper_versions` atomically.

## 18. API Endpoint Specifications (`MOUNTED UNDER /api/exam-studio`)
- `GET / POST / PATCH / DELETE /api/exam-studio/question-bank` (paginated, scoped by `subjectId`, `unit`, `bloomLevel`, full-text `q`)
- `POST /api/exam-studio/question-bank/ai-draft` (`10 req/min/user`, ingests subject/topic notes)
- `GET / POST /api/exam-studio/blueprints`
- `POST /api/exam-studio/papers/generate` (`5 req/min/user`, creates `1..3` sets atomically after deterministic validation)
- `GET /api/exam-studio/papers` & `GET /api/exam-studio/papers/:id` (`Cache-Control: private, no-store`)
- `PATCH /api/exam-studio/papers/:id` (edit/swap questions, increments `exam_paper_versions`, rejected if not `DRAFT`)
- `POST /api/exam-studio/papers/:id/submit` (`FACULTY` -> `UNDER_REVIEW`)
- `POST /api/exam-studio/papers/:id/review` (`HOD` / `COLLEGE_ADMIN` only; cannot self-approve own `created_by_uid`!)
- `GET /api/exam-studio/papers/:id/versions`
- `GET /api/exam-studio/papers/:id/export?mode=paper|answer_key&format=json|markdown` (`no-store`)

## 19. Request and Response Contracts
```typescript
export const examBlueprintSchema = z.object({
  subjectId: z.string().uuid(),
  title: z.string().trim().min(3).max(200),
  totalMarks: z.number().int().min(10).max(200),
  durationMinutes: z.number().int().min(30).max(240),
  sectionsConfig: z.array(z.object({
    name: z.string().min(1).max(60),
    questionCount: z.number().int().min(1).max(50),
    marksEach: z.number().int().min(1).max(50),
    hasEitherOrChoice: z.boolean().default(false),
    allowedBloomLevels: z.array(z.enum(['L1_REMEMBER','L2_UNDERSTAND','L3_APPLY','L4_ANALYZE','L5_EVALUATE','L6_CREATE'])).min(1),
  })).min(1),
  unitDistribution: z.record(z.string(), z.number().min(0).max(100)), // Sum validated === 100
}).strict();
```

## 20. AI Architecture
- `questionSynthesizer.ts` calls `AiGatewayService` (`task: 'exam_question_gen'`) with temperature `0.25` and strict `jsonSchema`.
- Ingests truncated published `learning_contents.markdown_content` wrapped inside `<retrieved_syllabus_material>` fences (prevents indirect prompt injection from uploaded notes!).
- **Strict Separation:** AI generates candidate question items ONLY; marks math, blueprint completeness, duplicate hashing, and approval locks are 100% deterministic TypeScript.

## 21. Caching Strategy
- Cache ONLY non-confidential question-bank filter counts/lists (`exam:qbank:{collegeId}:{subjectId}:p{page}`, TTL `60s`).
- **Strictly Forbidden:** NEVER cache `exam_papers`, `exam_paper_questions`, `answer_key`, or exports in `MemoryCache`, `localStorage`, or Edge CDN (`Cache-Control: private, no-store`).

## 22. Security Architecture
- Router-wide `requireRole('FACULTY', 'HOD', 'COLLEGE_ADMIN')` — `STUDENT` unconditionally gets `403`.
- **Self-Approval Prevention:** `reviewPaper()` rejects `paper.created_by_uid === actor.uid` unless explicitly `COLLEGE_ADMIN` emergency override (audit-logged via `createAuditLog`).
- **Department Segregation:** Faculty/HOD can only access `subjects` belonging to their verified `college_id` and `department_id`.
- **Anti-Leakage Rule:** `exam_papers` & `question_bank_items` are strictly excluded from Qdrant `student_knowledge_base` and Copilot adapters.

## 23. Comprehensive Edge Case Registry
- **Marks Math Mismatch in Blueprint:** Section sum (`10*2 + 5*16 = 100`) vs `totalMarks` validated on blueprint `POST` (`400 VALIDATION_ERROR`) AND paper `approve` (`409`). Note: Either/Or pair (`11A OR 11B`) counts `1 * 16` marks toward `totalMarks` while validating `11A` and `11B` have identical marks!
- **Near-Duplicate Question Detection:** Normalization lowercases + strips punctuation before `SHA-256` `content_hash`, plus Jaccard word-shingle similarity (`>= 0.80`) warns faculty before insert.
- **Insufficient Bank Items + Groq Unavailable:** Paper assembly returns `422 INSUFFICIENT_QUESTIONS` with exact missing count per section/unit/Bloom instead of silently dropping marks!
- **Concurrent Edit During Approval:** Optimistic check + `FOR UPDATE` rejects Faculty edits (`409 CONFLICT`) once HOD locks status to `APPROVED`.

## 24. Failure Recovery Mechanisms
- Versioned snapshots in `exam_paper_versions` permit 1-click rollback to any prior `DRAFT` state.
- Failed AI synthesis leaves existing Question Bank & blueprint intact without partial paper rows.

## 25. Exact File Creation and Modification Plan
- **Create (Faisal-owned):** `backend/src/modules/exam-studio/*`, `backend/prisma/fragments/examStudio.prisma.md`, `frontend/src/modules/exam-studio/*`, `backend/tests/exam-studio-*.test.ts`.
- **Do Not Modify:** `app.ts`, `App.tsx`, `student/*`, `hod_temp/*`.

## 26. Shared Dependencies
- **Hard Blockers:** `FOUNDATION-003..007` (schema baseline, `AiGatewayService`, `httpClient`, `navigationRegistry`).

## 27. Step-by-Step Micro-Task Implementation Phases
- **`EXAM-001` (Schema & Validation):** Write `examStudio.prisma.md` & `examStudio.validation.ts` (including section-sum refinement check).
- **`EXAM-002` (Deterministic Blueprint Validator & Duplicate Detector):** Build `blueprintValidator.ts` (handles Either/Or choice math, unit weights, Set A/B overlap `<= 15%`) and `duplicateDetector.ts`. *Tests:* `exam-blueprint-validator.test.ts`.
- **`EXAM-003` (Repository & Transactional Versioning):** Build `examStudio.repository.ts` with `college_id`/`department_id` scoping and `exam_paper_versions` snapshots. *Tests:* Concurrent edit `409` & student `403` isolation.
- **`EXAM-004` (Material Ingestor & AI Synthesizer):** Implement `materialIngestor.ts` (reading published `learning_contents`) + `questionSynthesizer.ts` (`AiGatewayService`). *Tests:* `exam-synthesizer.test.ts` testing malformed LLM JSON & prompt injection framing.
- **`EXAM-005` (Controller, Lifecycle Approval & Export):** Implement `examStudio.controller.ts`, `exportFormatter.ts`, and `examStudio.routes.ts` enforcing `no-store` & non-self-approval rule.
- **`EXAM-006` (Frontend Question Bank & Blueprint Builder):** Build `QuestionBankPage.tsx`, `BlueprintsPage.tsx`, `BlueprintMatrixForm.tsx`, `examStudioSlice.ts`.
- **`EXAM-007` (Paper Generator, Review Editor & A4 Print UI):** Build `PaperGeneratorPage.tsx`, `PaperReviewEditorPage.tsx`, `PaperPrintSheet.tsx`, `ValidationReportBanner.tsx`.

## 28. Testing Strategy
- Deterministic marks/choice/overlap unit tests, `supertest` RBAC (`STUDENT` strictly `403`, cross-college `404`, self-approval `403`), mock Groq invalid JSON tests, version rollback test.

## 29. Performance Benchmarks & Acceptance Targets
- Blueprint validation `< 25ms`; bank query `<= 150ms` p95; AI paper synthesis `<= 7,500ms` p95; zero `puppeteer` dependencies in Vercel bundle.

## 30. Deployment Requirements
- Requires `GROQ_API_KEY` + `FEATURE_EXAM_STUDIO_ENABLED=true`. Pure TypeScript/CSS A4 print avoids native binary/Chromium issues on `@vercel/node`.

## 31. Rollback Strategy
- Set `FEATURE_EXAM_STUDIO_ENABLED=false`; zero changes to existing `assignments` or `subjects` data.

## 32. Known Risks and Blockers
- PDF equation rendering complexity -> reuse standard KaTeX CSS/HTML or client print stylesheet (`PaperPrintSheet.tsx`) cleanly without heavy backend rendering binaries.

## 33. Definition of Done
`EXAM-001..007` complete, zero student leakage verified, multi-set marks math 100% deterministic, human approval gate enforced, CI passes cleanly.

## 34. Developer Implementation Checklist
- [ ] `STUDENT` blocked on every `/api/exam-studio/*` route
- [ ] `Cache-Control: private, no-store` verified on all paper/answer-key responses
- [ ] Either/Or choice marks & Set A/B overlap tests pass
- [ ] Self-approval prevented (`created_by_uid !== approved_by_uid`)

## 35. Pull Request Acceptance Checklist
- [ ] Migration SQL includes RLS deny policies on all 5 tables
- [ ] Zero edits to `student/` or `hod_temp/`
- [ ] Full Vitest regression passes

## 36. Explicit List of Files and Modules That Must Not Be Modified
- `backend/src/modules/student/**`, `backend/src/modules/hod_temp/**`, `backend/src/app.ts`, `backend/prisma/schema.prisma`, `frontend/src/App.tsx`, `frontend/src/layouts/*`
