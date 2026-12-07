# 02 — AI Academic Copilot Implementation Plan

## 1. Executive Summary
The **AI Academic Copilot** is a multilingual (English, Tamil, and Tanglish), context-aware academic mentor integrated directly into the Aura Academia Student portal. Unlike the existing single-turn stateless `studentAi.service.ts`, the Copilot provides persistent multi-turn conversation history, SSE token streaming, curriculum-aware personalized study plans, weak-topic diagnostics derived deterministically from real LMS telemetry (`student_subject_features`, `attendance_records`, `student_submissions`), adaptive revision schedules, AI-generated practice drills, and faculty-approved learning-material summarization citing verified Qdrant RAG and `learning_contents` records.

## 2. Developer Name & Assigned Git Branch
- **Owning Developer:** Varun
- **Assigned Branch:** `feature/ai-academic-copilot` (branched from `develop` after `FOUNDATION-001..007`)
- **Integration Target:** `develop`

## 3. Feature Objectives
1. Deliver a role-restricted, student-facing Copilot workspace and global slide-over drawer.
2. Provide deterministic academic telemetry tools (attendance, deadlines, subjects, learning progress) cleanly separated from LLM synthesis.
3. Generate weekly study plans, weak-topic remediation checklists, and practice questions anchored to real syllabus `topics` and `learning_contents`.
4. Support seamless switching and mixed-script understanding across **English (`en`)**, **Tamil (`ta`)**, and **Tanglish (`ta-Latn`)**.
5. Eliminate all cross-tenant leakage, prompt injection, and unverified academic fabrications.

## 4. Complete Functional Requirements
- **FR-COP-01:** Multi-turn persistent conversations (`copilot_conversations`, `copilot_messages`) scoped exclusively to authenticated `student_uid` and `college_id`.
- **FR-COP-02:** SSE streaming responses (`POST /api/copilot/conversations/:id/messages/stream`) with graceful abort handling on navigation/reload.
- **FR-COP-03:** Deterministic academic context injection—reads student's real attendance %, assignments due, `student_content_progress`, and `student_subject_features.risk_level`.
- **FR-COP-04:** Weak-topic identification—computes low completion rate, high `rewind_count`/`seek_count`, low assignment grades, and attendance deficits deterministically before LLM phrasing.
- **FR-COP-05:** Personalized study plan & revision schedule generator persisted in `student_study_plans` with user-editable checkboxes/status.
- **FR-COP-06:** Practice question generator (MCQ/short-answer with explanations) generated purely for student self-practice (never accessing `exam_papers` or unpublished Faculty Question Banks!).
- **FR-COP-07:** Summarization of faculty-approved/published `learning_contents` (`MARKDOWN`, `YOUTUBE` metadata, uploaded PDF extracts) with explicit source citations.
- **FR-COP-08:** Multilingual prompt support (`en` / `ta` / `ta-Latn`), preserving Tamil Unicode `\u0B80-\u0BFF` and keeping verified numerical facts (dates, percentages, marks) strictly intact.
- **FR-COP-09:** UI distinction badge separating **Verified LMS Record** blocks from **AI Study Suggestion** prose.

## 5. Non-Functional Requirements
- **Latency (`[PROPOSED]`):** Streaming TTFT `<= 650ms` warm p50 / `<= 1,500ms` p95; deterministic context bundle `<= 220ms` p50.
- **Availability:** Automatic graceful degradation to deterministic tool summaries (`provider: 'fallback'`) if Groq API returns `429`/`503` or trips circuit breaker.
- **Accessibility:** Full keyboard navigation, `aria-live="polite"` on streamed responses, Daylight palette contrast compliance.

## 6. Existing Codebase Investigation `[VERIFIED]`
- **`backend/src/modules/student/ai/studentAi.service.ts`:** Implements 14-tool `StudentToolRegistry` (`student.getDashboard`..`student.getKnowledgeContext`), `INJECTION_PATTERNS`, raw Groq `fetch()` (`openai/gpt-oss-120b`), and `formatLocalResponse` deterministic fallback. Does **not** persist conversations, stream SSE, generate study plans, or enforce Tamil/Tanglish preferences.
- **`backend/src/modules/student/services/studentRagToolService.ts`:** Queries Qdrant collections `student_knowledge_base` & `hod_knowledge_base` using 128-dim hash+bigram vectors. **Confirmed bug:** excludes `['HOD_ONLY', 'FACULTY_ONLY']` instead of filtering `audience IN ['STUDENT', 'ALL']`, and lacks `department_id` filtering.
- **`backend/src/modules/student/services/studentService.ts` & `studentContent.service.ts`:** Already provide tenant/class-scoped queries for dashboard, subjects, timetable, attendance, assignments, and published `learning_contents` (`is_published = true`).
- **`frontend/src/modules/student/pages/StudentChatPage.tsx`:** Uses local React component state only (resets on reload) with `StudentChatInput.tsx` and `StudentChatMessageItem.tsx` (custom block markdown parser instead of `MarkdownViewer.tsx`).

## 7. Existing Function and Dependency Inventory `[VERIFIED]`
| Existing Symbol | File Path | Reuse / Modification Plan |
| :--- | :--- | :--- |
| `studentService.getDashboard/getAttendance/getClassTimetable/getAssignments/getSubjects` | `backend/src/modules/student/student.service.ts` | **REUSE** read-only via Copilot tool adapter (zero edits to `student.service.ts`) |
| `studentContentService.getStudentSubjectsAndContents` | `backend/src/modules/student/services/studentContent.service.ts` | **REUSE** for listing faculty-published `learning_contents` (`is_published = true`) |
| `authenticateFirebaseUser`, `requireTenant` | `backend/src/middleware/auth.middleware.ts`, `tenant.middleware.ts` | **REUSE** + `buildStudentContext` pattern |
| `AiGatewayService`, `SharedRagService`, `PromptRegistry` | `backend/src/shared/ai/*` (`FOUNDATION-004`) | **CONSUME** unified Groq streaming, circuit breaker, fixed Qdrant filter |
| `memoryCache` | `backend/src/lib/cache.ts` | **REUSE** with `copilot:{collegeId}:...` keys |
| `MarkdownViewer` | `frontend/src/components/MarkdownViewer.tsx` | **REUSE** directly (no custom markdown parser duplication) |

## 8. User Roles and Permission Matrix
| Capability | `STUDENT` | `FACULTY` | `HOD` / `COLLEGE_ADMIN` | `SUPER_ADMIN` |
| :--- | :---: | :---: | :---: | :---: |
| Create/Read/Archive own Copilot conversations & study plans | ✅ Own `student_uid` only | ❌ | ❌ | ❌ |
| Summarize published `learning_contents` (`is_published = true`) | ✅ Enrolled `class_id` only | ❌ (uses `faculty/ai`) | ❌ (uses `hod_temp/ai`) | ❌ |
| View aggregate Copilot usage quota metrics | Own daily remaining count | ❌ | ✅ College/Dept metrics via `ai_usage_logs` | ✅ |

## 9. Recommended Technology Stack With Justification
- **Backend:** Express + TypeScript + Prisma `5.22.0` + `AiGatewayService` (Groq SSE REST streaming) + `SharedRagService` (Qdrant REST with fixed tenant/audience filters). Zero extra vector/agent frameworks (e.g., LangChain avoided to prevent Vercel cold-start bloat).
- **Frontend:** React `19.2.8`, Redux Toolkit (`copilotSlice`), Tailwind `3.4.19` Daylight tokens (`#004ac6`, `#f8f9ff`, `#0b1c30`), `lucide-react` / `Material Symbols`, `MarkdownViewer.tsx`.

## 10. System Architecture
A unified **Copilot Context Assembler** pulls deterministic student records (`attendance`, `assignments`, `learning_contents`, `student_subject_features`) + optional filtered Qdrant snippets (`SharedRagService`), constructs an untrusted-delimiter prompt honoring language preference (`en`/`ta`/`ta-Latn`), streams tokens via SSE through `AiGatewayService`, persists both turns atomically in `copilot_messages`, and emits structured verified-data badges alongside prose.

## 11. Mermaid Architecture Diagram
```mermaid
flowchart LR
    StudUI["Student UI (CopilotWorkspacePage + CopilotDrawer)"] -->|POST SSE + Bearer Token| Auth["authenticateFirebaseUser + StudentContextGuard"]
    Auth --> Rate["copilotRateLimiter (15 req/min/user)"]
    Rate --> Ctrl["copilot.controller.ts"]
    Ctrl --> Svc["copilot.service.ts"]
    
    Svc --> CtxBuilder["Deterministic Context & Weak-Topic Engine"]
    CtxBuilder --> StudRepo["studentService / studentContentService (Verified DB)"]
    CtxBuilder --> RAG["SharedRagService (Qdrant: college_id + audience IN STUDENT/ALL)"]
    
    Svc --> Gateway["AiGatewayService (Groq SSE + Fallback + Quota)"]
    Gateway -->|SSE delta| StudUI
    Svc --> DB[("copilot_conversations / copilot_messages / student_study_plans")]
```

## 12. End-to-End User Workflows
1. **Multilingual Concept Tutoring (Tanglish/Tamil/English):** Student chooses language pill `Tanglish` (`ta-Latn`), opens "Operating Systems — Deadlocks", asks *"Deadlock avoidance-la Banker's algorithm eppadi work aagudhu? Exam-ku important points sollu"*. Copilot cites uploaded topic notes, explains in Tanglish while keeping algorithm terms accurate in English, and appends `"Verified Source: Unit 3 Notes"` pill.
2. **Weak-Topic & Study Plan Flow:** Student clicks **Analyze Weak Topics & Build 7-Day Plan**. Backend deterministically inspects `student_subject_features` (`rewind_frequency`, `overall_completion_rate`, `avg_assignment_grade`) + upcoming `assignments.due_date` + `semesters.end_date`, computes top weak units, passes verified facts to `AiGatewayService` structured JSON output, validates via Zod, stores in `student_study_plans`, and renders interactive checkboxes.
3. **Practice Quiz Mode:** Student selects Subject + Topic -> **Generate 5 Practice MCQs**. Answers are checked client/server-side for self-study with explanations (strictly isolated from Exam Studio tables).

## 13. Backend Architecture
```
backend/src/modules/copilot/
├── copilot.routes.ts
├── copilot.controller.ts
├── copilot.service.ts
├── copilot.repository.ts
├── copilot.validation.ts        # Zod schemas for chat, stream, studyPlan, practiceQuiz
├── copilot.prompts.ts           # en / ta / ta-Latn system prompt templates
└── services/
    ├── weakTopicAnalyzer.ts     # Pure deterministic scoring (no LLM!)
    └── copilotAdapter.ts        # Safe adapter wrapping studentService + optional Timetable/CodingLab ports
```

## 14. Frontend Architecture
```
frontend/src/modules/copilot/
├── index.ts                     # Route manifest + nav entry ('AI Copilot' in StudentLayout) + reducer registration
├── pages/
│   ├── CopilotWorkspacePage.tsx # Full-page 3-column layout: Sessions | Stream Chat | Context & Study Plan
│   └── StudyPlansPage.tsx       # Revision schedules + progress tracker
├── components/
│   ├── CopilotDrawer.tsx        # Quick-launch drawer on /student/*
│   ├── CopilotMessageItem.tsx   # Renders MarkdownViewer + "Verified LMS Data" vs "AI Suggestion" badges
│   ├── LanguageToggle.tsx       # English | தமிழ் | Tanglish selector
│   ├── WeakTopicPanel.tsx       # Deterministic risk/completion bar + 1-click plan CTA
│   └── PracticeQuizModal.tsx    # Interactive MCQ practice runner
├── store/
│   └── copilotSlice.ts
└── services/
    └── copilotApi.ts            # SSE EventSource/fetch reader + REST methods via httpClient
```

## 15. Database Schema and Relationships `[PROPOSED]`
Reuses `colleges`, `authed_users`, `class_subjects`, `topics`, `learning_contents`, `student_subject_features`. Adds 3 tables owned by Varun (compiled in Migration `#07` by Amirthavarsshan):
- **`copilot_conversations`:** `id UUID PK`, `college_id TEXT FK -> colleges(id)`, `student_uid TEXT FK -> authed_users(uid) ON UPDATE CASCADE ON DELETE CASCADE`, `class_subject_id UUID? FK -> class_subjects(id) ON DELETE SET NULL`, `title VARCHAR(200)`, `language_pref VARCHAR(16) DEFAULT 'en'`, `is_archived BOOLEAN DEFAULT false`, `created_at TIMESTAMPTZ`, `updated_at TIMESTAMPTZ`.
- **`copilot_messages`:** `id UUID PK`, `conversation_id UUID FK -> copilot_conversations(id) ON DELETE CASCADE`, `role VARCHAR(16) CHECK (role IN ('user','assistant'))`, `content TEXT`, `tools_executed JSONB`, `citations JSONB`, `verified_data_flags JSONB`, `created_at TIMESTAMPTZ`.
- **`student_study_plans`:** `id UUID PK`, `college_id TEXT FK -> colleges(id)`, `student_uid TEXT FK -> authed_users(uid) ON UPDATE CASCADE ON DELETE CASCADE`, `class_subject_id UUID? FK`, `title VARCHAR(200)`, `target_exam_date DATE?`, `weak_topics JSONB`, `schedule_items JSONB`, `status VARCHAR(20) DEFAULT 'ACTIVE'`, `created_at TIMESTAMPTZ`, `updated_at TIMESTAMPTZ`.

## 16. Indexing Requirements
- `CREATE INDEX idx_copilot_conv_student_upd ON copilot_conversations(student_uid, is_archived, updated_at DESC) WHERE is_archived = false;`
- `CREATE INDEX idx_copilot_msg_conv_created ON copilot_messages(conversation_id, created_at ASC);`
- `CREATE INDEX idx_study_plan_student_status ON student_study_plans(student_uid, status, updated_at DESC);`

## 17. Optimized Query Patterns
- **Conversation List:** `prisma.copilotConversation.findMany({ where: { student_uid, college_id, is_archived: false }, orderBy: { updated_at: 'desc' }, take: 25, select: { id: true, title: true, language_pref: true, updated_at: true } })` — 1 query, index-only filter.
- **Turn Context Load:** Fetch student context (`memoryCache` `45s`) + latest `10` messages from `copilot_messages` + active subject progress in `Promise.all` (`<= 3` queries total, zero loops).

## 18. API Endpoint Specifications (`MOUNTED UNDER /api/copilot`)
| Method & Path | Purpose | Role / Tenant Scope | Rate Limit & Cache |
| :--- | :--- | :--- | :--- |
| `GET /api/copilot/conversations` | Paginated session list | `STUDENT` + `college_id` | `60/min`; RAM `30s` |
| `POST /api/copilot/conversations` | Start new scoped session | `STUDENT` + `college_id` | `30/min`; invalidates list |
| `GET /api/copilot/conversations/:id/messages` | Paginated message history | `STUDENT` + owner check | `60/min`; `private, no-cache` |
| `POST /api/copilot/conversations/:id/messages/stream` | Streamed SSE AI reply | `STUDENT` + owner check | **`15/min/user`** + daily token quota |
| `DELETE /api/copilot/conversations/:id` | Archive/delete session | `STUDENT` + owner check | Invalidates list |
| `GET /api/copilot/weak-topics` | Deterministic weak-topic analysis | `STUDENT` + `college_id` | `30/min`; RAM `60s` |
| `POST /api/copilot/study-plans/generate` | Build persisted revision plan | `STUDENT` + `college_id` | **`10/min/user`** |
| `GET /api/copilot/study-plans` & `PATCH /:id` | View / update task completion | `STUDENT` + owner check | `private, no-cache` |
| `POST /api/copilot/practice-quiz` | Ephemeral topic practice MCQs | `STUDENT` + `college_id` | **`10/min/user`** |
| `POST /api/copilot/summarize-content/:contentId` | Summarize published `learning_contents` | `STUDENT` enrolled in `class_id` | `15/min`; RAM cached by `contentId + lang` (`300s`) |

## 19. Request and Response Contracts
```typescript
// POST /api/copilot/conversations/:id/messages/stream body (Zod validated)
export const copilotMessageInputSchema = z.object({
  message: z.string().trim().min(1).max(2000),
  language: z.enum(['en', 'ta', 'ta-Latn']).default('en'),
  classSubjectId: z.string().uuid().optional(),
  contentId: z.string().uuid().optional(),
}).strict();

// POST /api/copilot/study-plans/generate response
export interface StudyPlanResponse {
  success: true;
  data: {
    id: string;
    title: string;
    targetExamDate: string | null;
    weakTopics: Array<{ topicId: string; title: string; masteryScore: number; reason: string }>;
    scheduleItems: Array<{ dayOffset: number; title: string; durationMin: number; completed: boolean }>;
    verifiedBasis: { attendancePct: number; evaluatedContents: number };
  };
}
```

## 20. AI Architecture
- Consumes `AiGatewayService` (`FOUNDATION-004`).
- **Deterministic Tool Execution First:** Never let the LLM invent attendance %, deadlines, or marks. Tools execute server-side using `req.user` / `studentContext` only, returning verified JSON blocks rendered distinctly in the UI (`verifiedDataFlags`).
- **RAG Policy:** Uses `SharedRagService` scoped strictly to `{ college_id, audience: ['STUDENT', 'ALL'] }` plus published `learning_contents.markdown_content` for `is_published = true` & student's `class_id`.
- **Tamil/Tanglish Rule:** Prompt templates (`copilot.prompts.ts`) instruct the model: respond in natural Tamil script (`ta`) or conversational Tanglish (`ta-Latn`), retain technical CS/Engineering identifiers (`Mutex`, `Binary Tree`, `Normalization`) and exact dates/percentages unmodified in ASCII numerals.

## 21. Caching Strategy
- Uses `MemoryCache` keys `copilot:list:{collegeId}:{uid}:v1` (`30s`), `copilot:summary:{collegeId}:{contentId}:{lang}` (`300s`), `copilot:rag:{collegeId}:{subjectId}:{hash}` (`300s`). Never caches unpublished or cross-student data.

## 22. Security Architecture
- Reuses `authenticateFirebaseUser` + `buildStudentContext` check ensuring `role === 'STUDENT'` and active college/class enrollment.
- Every `conversationId`, `studyPlanId`, and `contentId` query verifies `student_uid = ctx.uid` AND `college_id = ctx.collegeId` (returns `404` on mismatch).
- Explicitly excludes `exam_papers`, `question_bank_items`, and `coding_test_cases` (`is_hidden = true`) from all Copilot tools and RAG lookups.

## 23. Comprehensive Edge Case Registry
- **Tanglish/Tamil Encoding & Sanitizer:** Preserve Tamil Unicode block `\u0B80-\u0BFF` (must NOT strip non-ASCII!).
- **Zero Academic Telemetry (Brand-New Student):** `weakTopicAnalyzer.ts` returns `"No quizzes or video progress yet"` cleanly without `NaN` division-by-zero (`0/0`).
- **Mid-Stream Browser Reload / Cancel:** `AbortController` triggers backend stream cancellation and skips inserting incomplete assistant text into `copilot_messages`.
- **Groq `429`/`503` Outage:** Returns deterministic `Verified LMS Snapshot` (`attendance` + `upcoming assignments`) with `provider: 'fallback'` banner instead of 500 error.
- **Unauthorized Content ID (`is_published = false` or another class):** `summarize-content/:contentId` returns `404`.

## 24. Failure Recovery Mechanisms
- Optimistic user message bubbles revert or show `"Retry"` chip on SSE error.
- DB write failure after LLM synthesis logs error via `logger.error` and returns partial non-persisted response flag so student doesn't lose the answer.

## 25. Exact File Creation and Modification Plan
- **Create (100% Varun-owned):**
  - `backend/src/modules/copilot/*` (routes, controller, service, repository, validation, prompts, `weakTopicAnalyzer.ts`, `copilotAdapter.ts`)
  - `backend/prisma/fragments/copilot.prisma.md`
  - `frontend/src/modules/copilot/*` (pages, components, slice, api, `index.ts`)
  - `backend/tests/copilot-*.test.ts`
- **Reuse (Read-Only):** `student.service.ts`, `studentContent.service.ts`, `AiGatewayService`, `SharedRagService`, `MarkdownViewer.tsx`, `EmptyState.tsx`, `LoadingSkeleton.tsx`.
- **Modify (Amirthavarsshan-gated only at integration):** Register `copilotRoutes` inside `modules/featureRoutes.ts`; register nav/route manifest.

## 26. Shared Dependencies
- **Hard Blockers:** `FOUNDATION-003` (DB schema), `FOUNDATION-004` (`AiGatewayService` + `SharedRagService`), `FOUNDATION-005` (rate limiters), `FOUNDATION-006` (`httpClient`), `FOUNDATION-007` (navigation/route manifests).
- **Optional Adapters (Mockable):** Timetable substitutions (`Logeshwari`), Coding Lab deadlines (`Harini`).

## 27. Step-by-Step Micro-Task Implementation Phases
> **Agent Instruction:** Before executing any task, inspect `backend/src/shared/ai/`, `backend/src/modules/student/student.service.ts`, and `frontend/src/components/MarkdownViewer.tsx`.

- **`COPILOT-001` (Foundation/Schema):** Author `backend/prisma/fragments/copilot.prisma.md` + `copilot.validation.ts` (`zod` strict schemas). *Verify:* `tsc --noEmit` & schema review by Amirthavarsshan.
- **`COPILOT-002` (Deterministic Context & Weak-Topic Engine):** Create `weakTopicAnalyzer.ts` and `copilotAdapter.ts` querying `studentService` & `studentContentService` (`is_published = true` guard). *Tests:* `copilot-weak-topics.test.ts` covering zero-activity students & `is_published=false` denial.
- **`COPILOT-003` (Repository & Conversation CRUD):** Create `copilot.repository.ts` enforcing `student_uid` + `college_id` ownership on every query + cursor/limit pagination. *Tests:* Cross-student IDOR tests returning `404`.
- **`COPILOT-004` (Multilingual Prompts & SSE Streaming Service):** Implement `copilot.prompts.ts` (`en`/`ta`/`ta-Latn`) and `copilot.service.ts` integrating `AiGatewayService` streaming, fallback formatter, study-plan JSON validation, and practice quiz generator. *Tests:* `copilot-ai.test.ts` testing mock Groq SSE stream, Tamil text preservation, prompt-injection framing, and fallback on `503`.
- **`COPILOT-005` (Controller, Routes & Rate Limiters):** Create `copilot.controller.ts` & `copilot.routes.ts` mounted with `15/min` AI limiter. *Tests:* `supertest` RBAC checks (`FACULTY`/`PENDING` blocked, `STUDENT` allowed).
- **`COPILOT-006` (Frontend Redux & SSE API Client):** Create `copilotApi.ts` (using `httpClient` + `AbortController` streaming) & `copilotSlice.ts`.
- **`COPILOT-007` (Frontend UI & Daylight Components):** Build `CopilotWorkspacePage.tsx`, `CopilotDrawer.tsx`, `StudyPlansPage.tsx`, `LanguageToggle.tsx`, `WeakTopicPanel.tsx`, reusing `MarkdownViewer.tsx` and `EmptyState.tsx`. *Checkpoint:* `frontend npm run lint && npm run build` passes cleanly.
- **`COPILOT-008` (Security & Acceptance Audit):** Run all Vitest unit + IDOR + fallback tests against mocked providers.

## 28. Testing Strategy
- Unit tests (`weakTopicAnalyzer`), mock SSE stream tests, RBAC/IDOR `supertest` suite (`copilot-security.test.ts`), cache invalidation tests, fallback simulation on Groq failure.

## 29. Performance Benchmarks & Acceptance Targets
- Context bundle `<= 220ms` p50 (`<= 4` DB queries); SSE TTFT `<= 650ms` p50; frontend chunk `<= 120 kB` gzip.

## 30. Deployment Requirements
- `GROQ_API_KEY`, `QDRANT_URL`, `QDRANT_API_KEY`, `FEATURE_COPILOT_ENABLED=true`. No extra external workers required beyond existing Vercel + Qdrant + Groq.

## 31. Rollback Strategy
- Set `FEATURE_COPILOT_ENABLED=false` (hides UI route/nav + disables endpoint instantly); DB tables can drop cleanly without affecting existing `student_content_progress` or `authed_users`.

## 32. Known Risks and Blockers
- Over-reliance on 128-dim Qdrant hash vectors for semantic Tamil queries -> mitigated by prioritizing exact `topic_id`/`subject_id` curriculum SQL retrieval + deterministic keyword fallback alongside Qdrant.

## 33. Definition of Done
All `COPILOT-001..008` complete, `<= 4` DB queries/turn, 100% Vitest pass (including IDOR + Groq failure fallback), Tamil/Tanglish verified, `frontend build` & `oxlint` pass with 0 errors.

## 34. Developer Implementation Checklist
- [ ] Rebase against `develop` (`FOUNDATION-001..007` present)
- [ ] Zero edits to `studentAi.service.ts` or `app.ts`
- [ ] All prompts use `AiGatewayService` untrusted delimiters
- [ ] All queries scope by `college_id` + `student_uid`

## 35. Pull Request Acceptance Checklist
- [ ] Migration SQL reviewed by Amirthavarsshan with `ENABLE ROW LEVEL SECURITY` + `deny_*` policies
- [ ] Verified/Fallback badges confirmed in UI screenshot
- [ ] Existing 20 backend Vitest suites pass cleanly

## 36. Explicit List of Files and Modules That Must Not Be Modified
- `backend/src/modules/student/student.service.ts`, `student.repository.ts`, `studentAi.service.ts`
- `backend/src/modules/hod_temp/**`, `backend/src/modules/faculty/**`, `backend/src/modules/exam-studio/**`
- `backend/src/app.ts`, `backend/prisma/schema.prisma` (fragments go through Amirthavarsshan), `frontend/src/App.tsx`, `frontend/src/modules/student/components/StudentLayout.tsx`
