# 03 — AI Coding Laboratory Implementation Plan

## 1. Executive Summary
The **AI Coding Laboratory** delivers an interactive, browser-based programming environment (supporting **Python, C, C++, and Java**) inside Aura Academia, backed by a strictly isolated external execution sandbox, automated public & hidden test suites, custom `stdin` runner, execution time/memory telemetry, and a Socratic AI debugging & code-explanation assistant via the shared AI Gateway. **Untrusted student code NEVER executes inside Express, Vercel serverless functions, or PostgreSQL.**

## 2. Developer Name & Assigned Git Branch
- **Owning Developer:** Harini
- **Assigned Branch:** `feature/ai-coding-lab` (branched from `develop` after `FOUNDATION-001..007`)
- **Integration Target:** `develop`

## 3. Feature Objectives
1. Provide a fast split-pane code editor in the browser (CodeMirror 6 or lazy-loaded Monaco Editor).
2. Compile and execute **Python 3, C (GCC), C++ (G++), and Java (OpenJDK)** securely inside an external sandbox boundary.
3. Support custom `stdin` playground runs AND automated test-suite submissions (separating visible sample tests from confidential hidden test cases).
4. Record submission history, execution runtime (`ms`), memory (`KB`), stdout/stderr, and student programming progress analytics.
5. Offer non-spoiling AI debugging hints and line-by-line code explanations through `AiGatewayService`.

## 4. Complete Functional Requirements
- **FR-COD-01:** Faculty create coding assignments/challenges bound to `class_subject_id` (or department challenge bank) with Markdown descriptions, starter templates per language, CPU time limits (`default 2000ms`), memory limits (`default 262144 KB`), and max score.
- **FR-COD-02:** Faculty attach ordered `coding_test_cases` marked `is_hidden: true | false` with weights (`points`).
- **FR-COD-03:** Students open enrolled lab challenges, edit code per language (auto-saved draft in `localStorage` keyed by `uid + assignmentId + lang`), run against custom `stdin` or public test cases (`is_practice: true`), and submit for grading (`POST /api/coding-lab/assignments/:id/submit`).
- **FR-COD-04:** Hidden test case inputs/expected outputs are NEVER returned in student API responses; only `{ ordinal, isHidden: true, passed: boolean, runtimeMs, memoryKb }`.
- **FR-COD-05:** Students view submission history (`coding_submissions`), compile/runtime errors (`stderr`), and request AI Debugging Hints or Code Explanations (`AiGatewayService`, Socratic guardrails blocking full solution dumps).
- **FR-COD-06:** Faculty view per-assignment completion rates, language breakdown, average runtime, and individual student submissions.

## 5. Non-Functional Requirements
- **Security Boundary:** Zero shell/FS/network egress from student code (`--network none`, cgroup PID limits, non-root sandbox user).
- **Latency (`[PROPOSED]`):** Practice run queue+execution `<= 1,200ms` p50 / `<= 3,500ms` p95 (governed by external Judge0 worker); frontend IDE chunk strictly lazy-loaded on `/coding-lab/*` routes only.
- **Payload Caps:** `source_code <= 64 KB`, `custom_stdin <= 32 KB`, stored `stdout`/`stderr` truncated cleanly at `16 KB`.

## 6. Existing Codebase Investigation `[VERIFIED]`
- **No coding editor or sandbox exists** anywhere in `frontend/package.json` or `backend/package.json`.
- `backend/src/app.ts:67` limits JSON bodies globally to `1mb` (`express.json({ limit: '1mb' })`) — sufficient for source code (`<= 64 KB`), and `vercel.json` runs backend on `@vercel/node` (`hnd1`), which **cannot** spawn native `gcc`/`g++`/`javac`/`python3` compilers reliably or safely inside serverless lambdas!
- Existing `class_subjects`, `authed_users`, and `student_subject_features` (`AnalyticsFeatureEngine.ts`) track coursework in `backend/prisma/schema.prisma`.

## 7. Existing Function and Dependency Inventory `[VERIFIED]`
| Existing Symbol | File Path | Integration Plan |
| :--- | :--- | :--- |
| `authenticateFirebaseUser`, `requireTenant`, `requireRole` | `backend/src/middleware/*` | **REUSE** route security |
| `facultyMiddleware` / `buildStudentContext` | `backend/src/modules/{faculty,student}/*` | **REUSE** class enrollment & subject assignment checks |
| `AiGatewayService` | `backend/src/shared/ai/aiGateway.service.ts` (`FOUNDATION-004`) | **CONSUME** for Socratic debug hints & code explanation |
| `MarkdownViewer` | `frontend/src/components/MarkdownViewer.tsx` | **REUSE** for problem statement rendering |
| `EmptyState`, `LoadingSkeleton` | `frontend/src/modules/student/components/*` | **REUSE** UI states |

## 8. User Roles and Permission Matrix
| Capability | `STUDENT` | `FACULTY` / `TRAINER` | `HOD` | `COLLEGE_ADMIN` |
| :--- | :---: | :---: | :---: | :---: |
| View published assignments for own `class_id` | ✅ | ✅ Own/dept subjects | ✅ Dept | ❌ Read analytics |
| View/Edit `is_hidden = true` test cases | ❌ **Never** | ✅ Assigned `class_subject_id` | ✅ Dept | ❌ |
| Execute practice run / submit code | ✅ | ✅ Preview/Test | ❌ | ❌ |
| Create/Publish coding assignments & view all submissions | ❌ | ✅ Own/dept subjects | ✅ Dept analytics | ❌ |
| Request AI Debug Hint / Explanation | ✅ Own code | ✅ | ❌ | ❌ |

## 9. Recommended Technology Stack With Justification
- **Code Editor (Frontend):** **`@uiw/react-codemirror` + `@codemirror/lang-{python,cpp,java}`** OR lazy-loaded `@monaco-editor/react`. *Recommendation:* **CodeMirror 6** (~180 KB gzip vs Monaco ~2.5 MB asset footprint + worker config complexity in Vite 8), lazy-loaded solely on workspace routes so `index-*.js` stays `< 560 kB`.
- **Execution Sandbox Comparison `[PROPOSED]`:**
  1. *Self-Hosted Judge0 CE on Dedicated Docker VM (Recommended for Production):* Uses battle-tested `isolate` sandbox (`cgroups`, chroot, seccomp, `--network none`, CPU/wall-time/memory/PID enforcement). Predictable flat infrastructure cost (~`$12–$24/mo` for 4 vCPU Docker host near `ap-northeast-1` / `ap-south-1`). **Requires external infra outside Vercel.**
  2. *Managed RapidAPI Judge0 / Piston SaaS:* Zero VM ops for pilot (100 users), per-execution metered cost (`~$0.001–$0.003`/run) and potential rate limits at 5,000+ users.
  - **Architectural Decision:** Build a clean `SandboxProvider` interface supporting **`Judge0Adapter` (HTTP REST)** configured via `JUDGE0_API_URL` + `JUDGE0_API_KEY`, plus a **`MockSandboxAdapter`** (`SANDBOX_PROVIDER=mock`) for offline CI/Vitest tests. **Never** execute code locally on Express/Vercel.

## 10. System Architecture
Client loads lazy CodeMirror editor -> sends submission over HTTPS -> Express validates enrollment, length, and per-user rate limit (`10 runs/min`) -> fetches test cases from Prisma (without holding open a DB transaction!) -> dispatches batched/sequential runs to external Judge0 CE over HTTPS with `3s` CPU / `256 MB` RAM / `64` max PIDs -> evaluates normalized `stdout` deterministically -> persists `coding_submissions` -> returns redacted test results.

## 11. Mermaid Architecture Diagram
```mermaid
flowchart LR
    IDE["CodeMirror 6 IDE (Lazy Chunk)"] -->|Code + Lang + Stdin| API["/api/coding-lab/*"]
    API --> Auth["Auth + Class Enrollment Guard"]
    Auth --> Rate["codingRunRateLimiter (10/min/user)"]
    Rate --> Svc["codingLab.service.ts"]
    
    Svc -->|Fetch assignment & tests| PG[("Supabase PostgreSQL")]
    Svc -->|HTTPS POST (Outside DB Transaction!)| Judge0["External Judge0 CE / Isolate Docker Host"]
    
    subgraph Sandbox["Zero-Trust Sandbox Boundary"]
        Isolate["isolate cgroup: No Network, 256MB RAM, 2s CPU, Pids=64"]
        Runtimes["Python 3 | GCC C | G++ C++ | OpenJDK Java"]
        Isolate --> Runtimes
    end
    
    Judge0 --> Sandbox --> Eval["Deterministic Output Evaluator"]
    Eval -->|Save Score + Redact Hidden I/O| PG
    Svc -->|Optional Hint Request| AIGW["AiGatewayService (Socratic Debug Coach)"]
```

## 12. End-to-End User Workflows
1. **Practice & Custom Stdin Run:** Student writes Python code, enters custom input `"5\n1 2 3 4 5"`, clicks **Run Custom Input**, receives `stdout`, `stderr`, `execTimeMs`, `memoryKb` without affecting assignment grade.
2. **Graded Test-Suite Submission:** Student clicks **Submit**. Backend runs code against all `coding_test_cases` (public + hidden). Public tests display `stdin`/`expected`/`actual`; hidden tests show only green/red lock badge (`Test #4 (Hidden): Passed, 14ms`). Score saves to `coding_submissions`.
3. **AI Debugging Flow:** Compilation fails or hidden test #3 fails. Student clicks **Explain Error / Get Debug Hint**. Backend passes problem spec + student code + truncated `stderr` (never hidden test inputs!) to `AiGatewayService` with Socratic system prompt returning conceptual hint without full replacement code.

## 13. Backend Architecture
```
backend/src/modules/coding-lab/
├── codingLab.routes.ts
├── codingLab.controller.ts
├── codingLab.service.ts
├── codingLab.repository.ts
├── codingLab.validation.ts
├── sandbox/
│   ├── sandbox.interface.ts
│   ├── judge0.adapter.ts        # HTTP REST client with AbortSignal timeout & base64 encoding
│   ├── mockSandbox.adapter.ts   # Deterministic test adapter
│   └── outputEvaluator.ts       # Whitespace-safe diff & verdict classifier
└── ai/
    └── codingCoach.service.ts   # Prompt builder (strips hidden tests, blocks full solutions)
```

## 14. Frontend Architecture
```
frontend/src/modules/coding-lab/
├── index.ts                     # Route manifest, lazy imports, nav entry, codingLabSlice
├── pages/
│   ├── CodingLabListPage.tsx    # Assignments & difficulty filters
│   ├── CodingWorkspacePage.tsx  # Split-pane IDE + Terminal + AI Coach
│   └── FacultyCodingManagerPage.tsx # Author problems, starter templates & public/hidden tests
├── components/
│   ├── CodeMirrorPane.tsx       # Lazy-loaded editor + language switcher (py/c/cpp/java)
│   ├── ConsoleTestRunner.tsx    # Custom Stdin + Public/Hidden redacted test pills
│   ├── AiDebugPanel.tsx         # Socratic hints + "Explain My Code" trigger
│   └── SubmissionHistoryTab.tsx
├── store/
│   └── codingLabSlice.ts
└── services/
    └── codingLabApi.ts
```

## 15. Database Schema and Relationships `[PROPOSED]`
Migration `#06` (compiled by Amirthavarsshan):
- **`coding_assignments`:** `id UUID PK`, `college_id TEXT FK -> colleges(id)`, `class_subject_id UUID? FK -> class_subjects(id) ON DELETE SET NULL`, `faculty_uid TEXT FK -> authed_users(uid) ON UPDATE CASCADE`, `title VARCHAR(200)`, `slug VARCHAR(120)`, `difficulty VARCHAR(16)`, `problem_markdown TEXT`, `allowed_languages TEXT[]`, `starter_code JSONB`, `time_limit_ms INT DEFAULT 2000`, `memory_limit_kb INT DEFAULT 262144`, `max_score INT DEFAULT 100`, `due_date TIMESTAMPTZ?`, `is_published BOOLEAN DEFAULT false`, `created_at TIMESTAMPTZ`, `updated_at TIMESTAMPTZ`, `UNIQUE(college_id, slug)`.
- **`coding_test_cases`:** `id UUID PK`, `assignment_id UUID FK -> coding_assignments(id) ON DELETE CASCADE`, `ordinal INT`, `stdin TEXT`, `expected_stdout TEXT`, `is_hidden BOOLEAN DEFAULT false`, `points INT DEFAULT 10`, `explanation TEXT?`.
- **`coding_submissions`:** `id UUID PK`, `college_id TEXT FK -> colleges(id)`, `assignment_id UUID FK -> coding_assignments(id) ON DELETE CASCADE`, `student_uid TEXT FK -> authed_users(uid) ON UPDATE CASCADE`, `language VARCHAR(20) CHECK(language IN ('python','c','cpp','java'))`, `source_code TEXT`, `custom_stdin TEXT?`, `is_practice BOOLEAN DEFAULT false`, `status VARCHAR(32)`, `passed_tests INT DEFAULT 0`, `total_tests INT DEFAULT 0`, `score DOUBLE PRECISION DEFAULT 0`, `exec_time_ms INT?`, `memory_kb INT?`, `stdout TEXT?`, `stderr TEXT?`, `ai_debug_hint TEXT?`, `created_at TIMESTAMPTZ`.

## 16. Indexing Requirements
- `CREATE INDEX idx_coding_assign_cs_pub ON coding_assignments(class_subject_id, due_date ASC) WHERE is_published = true;`
- `CREATE INDEX idx_coding_tc_assign_ord ON coding_test_cases(assignment_id, ordinal ASC);`
- `CREATE INDEX idx_coding_sub_student_assign ON coding_submissions(student_uid, assignment_id, created_at DESC);`
- `CREATE INDEX idx_coding_sub_assign_status ON coding_submissions(assignment_id, status) WHERE is_practice = false;` (faculty grading analytics)

## 17. Optimized Query Patterns
- **Student Load Assignment:** Single query loading `coding_assignments` + `coding_test_cases` (`WHERE is_hidden = false`, ordered by `ordinal`) — hidden tests are never even queried into the DTO for initial load!
- **Pool Conservation:** Fetch test cases -> **close DB read** -> invoke Judge0 HTTP batch -> single `INSERT` into `coding_submissions`. Never hold a Postgres connection across external Judge0 latency.
- **History List:** Explicit `select` omitting `source_code` and `stdout/stderr` on list endpoint (`take: 20`); fetch full code only on single-submission detail `GET /submissions/:id`.

## 18. API Endpoint Specifications (`MOUNTED UNDER /api/coding-lab`)
- `GET /api/coding-lab/assignments` — List accessible challenges (`STUDENT` sees `is_published = true` & matching `class_id`; `FACULTY` sees owned/dept).
- `POST /api/coding-lab/assignments` — Faculty create challenge + test cases atomically (`FACULTY`/`HOD`).
- `PATCH /api/coding-lab/assignments/:id` — Faculty update problem or toggle publish (invalidates `coding:prob:{collegeId}:{id}`).
- `GET /api/coding-lab/assignments/:id` — Problem statement + public test cases only (or all tests if verified author/faculty).
- `POST /api/coding-lab/run` — Execute practice/custom `stdin` or public tests (`10 req/min/user`).
- `POST /api/coding-lab/assignments/:id/submit` — Execute all tests & save graded `coding_submissions` (`6 req/min/user`).
- `GET /api/coding-lab/assignments/:id/submissions` — Paginated history (`STUDENT` sees own; `FACULTY` sees class submissions).
- `POST /api/coding-lab/ai/debug` — Request Socratic debug hint or explanation (`10 req/min/user`).
- `GET /api/coding-lab/assignments/:id/analytics` — Faculty completion & runtime summary (`FACULTY`/`HOD`).

## 19. Request and Response Contracts
```typescript
export const codingRunSchema = z.object({
  assignmentId: z.string().uuid(),
  language: z.enum(['python', 'c', 'cpp', 'java']),
  sourceCode: z.string().min(1).max(65536),
  customStdin: z.string().max(32768).optional(),
}).strict();

// Response (Hidden tests strictly redacted!)
export interface CodingSubmissionResultDTO {
  submissionId?: string;
  status: 'ACCEPTED' | 'WRONG_ANSWER' | 'TIME_LIMIT_EXCEEDED' | 'MEMORY_LIMIT_EXCEEDED' | 'COMPILATION_ERROR' | 'RUNTIME_ERROR' | 'SANDBOX_BUSY';
  passedTests: number;
  totalTests: number;
  score: number;
  execTimeMs: number | null;
  memoryKb: number | null;
  stderr: string | null; // Truncated <= 16KB
  results: Array<{
    ordinal: number;
    isHidden: boolean;
    passed: boolean;
    runtimeMs: number;
    stdin?: string;       // Omitted when isHidden === true
    expected?: string;    // Omitted when isHidden === true
    actual?: string;      // Omitted when isHidden === true
  }>;
}
```

## 20. AI Architecture
- `codingCoach.service.ts` calls `AiGatewayService` (`task: 'coding_hint'`).
- **Inputs sent to LLM:** Problem title/markdown, student `language`, `sourceCode`, truncated `stderr` (and count of failed hidden tests *only*—never hidden test `stdin`/`expected_stdout`).
- **Guardrail:** Prompt enforces Socratic guidance and forbids emitting full solution code; response validated and cached `60s` per `(assignmentId, sha256(sourceCode), mode)` to prevent double-billing identical clicks.

## 21. Caching Strategy
- Cache public assignment metadata `coding:prob:{collegeId}:{assignmentId}` (`120s`, **never** containing `is_hidden = true` rows!).
- Cache assignment analytics `coding:stats:{collegeId}:{assignmentId}` (`60s`), invalidated on formal `submit`.
- Never cache student `submissions` in shared CDN (`Cache-Control: private, no-store`).

## 22. Security Architecture & Infrastructure Boundary
- **Sandbox Escape Controls (Judge0 CE / `isolate`):** `enable_network: false`, `cpu_time_limit <= 5`, `wall_time_limit <= 10`, `memory_limit <= 262144` (256 MB), `max_processes_and_or_threads: 64` (blocks fork bombs!), `max_file_size: 4096` (4 MB, blocks disk fill!).
- **SSR & XSS Prevention:** Render `stderr` and `actual` outputs solely as React text nodes inside `<pre>` (`DOMPurify` on Markdown problem text via `MarkdownViewer.tsx`).
- **Deployment Requirement:** Vercel Serverless cannot host Docker/Judge0; provision a dedicated external Docker VM (`JUDGE0_API_URL` behind shared secret `X-Auth-Token`) with private ingress or TLS + token auth.

## 23. Comprehensive Edge Case Registry
- **Fork Bomb / Infinite Loop (`while(true);` / `fork()`):** Caught by `max_processes_and_or_threads=64` + `cpu_time_limit=2s`; returns `TIME_LIMIT_EXCEEDED` / `RUNTIME_ERROR` cleanly without hurting Vercel or Express.
- **Hidden Test Extraction Attempt:** Student prints args/env or inspects Network tab -> env sanitized inside container & API response strips `stdin`/`expected`/`actual` whenever `isHidden === true`.
- **Judge0 Queue Saturation / Outage (`429`/`503`/Timeout):** Express returns `503 SANDBOX_BUSY` with `Retry-After` header; frontend preserves editor code in `localStorage` so zero student code is lost!
- **Java Class Name Mismatch:** Java compiler enforces `Main.java` / `public class Main`; starter template and UI hint pre-configure `public class Main` and normalize submission filename in `judge0.adapter.ts`.
- **Huge `stdout` Loop (`print("x"*10000000)`):** Sandbox truncates buffer and backend caps stored text at `16 KB`.

## 24. Failure Recovery Mechanisms
- Frontend persists unsaved buffer per `(uid, assignmentId, language)` in `localStorage` on every keystroke debounce (`500ms`), surviving token expiry, refresh, or sandbox downtime.
- Backend `Judge0Adapter` handles stale HTTP timeouts cleanly via `AbortController` without leaving open DB transactions.

## 25. Exact File Creation and Modification Plan
- **Create (Harini-owned):** `backend/src/modules/coding-lab/*`, `backend/prisma/fragments/codingLab.prisma.md`, `frontend/src/modules/coding-lab/*`, `backend/tests/coding-lab-*.test.ts`.
- **Do Not Modify:** `app.ts`, `App.tsx`, `studentContent.service.ts`, `AnalyticsFeatureEngine.ts` (if Coding Lab grades feed analytics later, publish via an explicit Phase 2 hook approved by Amirthavarsshan!).

## 26. Shared Dependencies
- **Hard Blockers:** `FOUNDATION-003..007`; external Judge0 CE endpoint (`SANDBOX_PROVIDER=mock` unblocks dev/CI before VM provisioning).

## 27. Step-by-Step Micro-Task Implementation Phases
- **`CODING-001` (Schema & Contracts):** Author `codingLab.prisma.md` fragment & `codingLab.validation.ts`.
- **`CODING-002` (Sandbox Boundary & Output Evaluator):** Implement `sandbox.interface.ts`, `judge0.adapter.ts`, `mockSandbox.adapter.ts`, and `outputEvaluator.ts` (including fork-bomb/timeout status mapping and `16KB` truncation). *Tests:* `coding-evaluator.test.ts`.
- **`CODING-003` (Repository & Hidden-Test Guard):** Implement `codingLab.repository.ts` ensuring public problem fetch excludes `is_hidden` rows & enforces `college_id`. *Tests:* Hidden-test leakage & cross-college IDOR `supertest` suite.
- **`CODING-004` (Execution Service & Socratic AI Coach):** Implement `codingLab.service.ts` (non-transactional DB read -> external Judge0 -> save submission) + `codingCoach.service.ts` via `AiGatewayService`. *Tests:* `coding-coach.test.ts` verifying hidden tests are never injected into LLM prompt.
- **`CODING-005` (Controller, Routes & Rate Limiters):** Create `codingLab.controller.ts` & `codingLab.routes.ts` (`10/min` run, `6/min` submit).
- **`CODING-006` (Frontend Lazy IDE & State):** Build `codingLabSlice.ts`, `codingLabApi.ts`, and lazy `CodeMirrorPane.tsx` (CodeMirror 6) + `localStorage` draft persistence.
- **`CODING-007` (Workspace, Faculty Manager & Test Runner UI):** Build `CodingWorkspacePage.tsx`, `ConsoleTestRunner.tsx`, `AiDebugPanel.tsx`, `FacultyCodingManagerPage.tsx`. *Checkpoint:* `vite build` confirms CodeMirror sits in a separate lazy chunk (`entry <= 560 kB`).

## 28. Testing Strategy
- Unit tests (`outputEvaluator`, `judge0.adapter` mock HTTP), Vitest RBAC + hidden-test redaction suite, simulated Judge0 `503`/timeout recovery, Socratic hint prompt audit, existing regression suite.

## 29. Performance Benchmarks & Acceptance Targets
- Practice/submit API overhead (excluding Judge0 compile runtime) `<= 150ms` p95; lazy IDE chunk `<= 250 kB` gzip; 0 SQL connections held during sandbox execution.

## 30. Deployment Requirements
- Provision Docker Judge0 CE (`isolate`) outside Vercel (e.g., dedicated Linux VM with `--privileged` only for `isolate` container cgroups, private firewall / TLS + `X-Auth-Token`); set `SANDBOX_PROVIDER=judge0`, `JUDGE0_API_URL`, `JUDGE0_API_KEY`.

## 31. Rollback Strategy
- Toggle `FEATURE_CODING_LAB_ENABLED=false`; disable Judge0 worker or revoke API token; schema drops independently without touching `assignments`/`student_submissions`.

## 32. Known Risks and Blockers
- Judge0 container setup latency or Vercel Hobby `10s` function timeout if running 15 C++/Java test cases sequentially -> mitigate by sending Judge0 batch submissions (`/submissions/batch`) or bounded concurrency (`3` parallel cases) so total run finishes `< 5s`.

## 33. Definition of Done
`CODING-001..007` merged, all 4 languages execute against Judge0 sandbox in staging, hidden tests verified invisible in network/prompt payloads, CodeMirror lazy-loaded, CI green.

## 34. Developer Implementation Checklist
- [ ] Code never executes in Node/Vercel (`child_process` strictly banned!)
- [ ] Hidden test cases stripped in both API DTO and AI Coach prompt
- [ ] `source_code` `localStorage` autosave verified on refresh
- [ ] `SANDBOX_PROVIDER=mock` passes all Vitest CI suites offline

## 35. Pull Request Acceptance Checklist
- [ ] Migration SQL reviewed with RLS deny policies
- [ ] Judge0 batch timeout `<= 8s` & `AbortSignal` verified
- [ ] Bundle check confirms zero CodeMirror bloat on Login/Dashboard

## 36. Explicit List of Files and Modules That Must Not Be Modified
- `backend/src/app.ts`, `backend/prisma/schema.prisma`, `backend/src/modules/faculty/services/analyticsFeatureEngine.ts`
- `frontend/src/App.tsx`, `frontend/src/modules/student/components/StudentLayout.tsx`, `frontend/src/layouts/*`
