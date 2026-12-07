# 00 — Master Architecture & Complete Repository Investigation

**Project:** Aura Academia (College LMS)  
**Scope:** Complete Repository Discovery, Target Multi-Feature Architecture, Tradeoffs & System Diagrams  
**Evidence Status Legend:**  
- `[VERIFIED]` Confirmed directly from repository source files, configs, or command output.  
- `[INFERRED]` Derived logically from verified code without runtime execution proof.  
- `[PROPOSED]` New architectural design or implementation specification for upcoming features.  
- `[UNKNOWN]` Inaccessible live infrastructure or unexecuted runtime state during this audit.  

---

## 1. Repository & Git Branch Discovery

### 1.1 Existing Git Branches `[VERIFIED]`
Checked via `git branch -a --format="%(refname:short)"` on `2026-12-07`:
- **Active local branch:** `main`
- **Local feature/fix branches:** `feature/cloudinary-cloud-storage`, `feature/faculty-ai-orchestrator`, `feature/faculty-chat-ui`, `feature/faculty-rag`, `feature/faculty-tools`, `feature/hod-ai-orchestrator`, `fix/faculty-timetables-relation-error`, `fix/student-dashboard-remove-curriculum-progression`
- **Remote tracking branches (`origin/*`):** `origin/FAC`, `origin/HOD`, `origin/STUD`, `origin/copilot/student-ai-chatbot-module-setup`, `origin/feature/cloudinary-cloud-storage`, `origin/feature/faculty-ai-orchestrator`, `origin/feature/faculty-chat-ui`, `origin/feature/faculty-integration`, `origin/feature/faculty-rag`, `origin/feature/faculty-tools`, `origin/feature/hod-ai-orchestrator`, `origin/feature/hod-analytics-tools`, `origin/feature/hod-chat-ui`, `origin/feature/hod-integration`, `origin/feature/hod-rag`, `origin/feature/student-integration`, `origin/feature/student-rag`, `origin/feature/student-tools`, `origin/fix/faculty-timetables-relation-error`, `origin/fix/student-dashboard-remove-curriculum-progression`, `origin/main`, `origin/vercel/install-and-configure-vercel-s-1k2z3x`, `origin/vercel/install-vercel-speed-insights-uanyq2`
- **Missing branches `[VERIFIED]`:** Neither `develop` nor the five upcoming feature branches (`feature/ai-academic-copilot`, `feature/ai-coding-lab`, `feature/ai-exam-studio`, `feature/timetable-optimizer`, `feature/research-workspace`) exist yet. Amirthavarsshan must initialize `develop` from `main` before the 5 feature branches are cut.

### 1.2 Root & Deployment Topology `[VERIFIED]`
- **Monorepo Layout (no npm workspaces):** Independent packages in `backend/`, `frontend/`, and `functions/`, deployed together via root `vercel.json`:
  - `vercel.json` pins execution region to `["hnd1"]` (Tokyo, co-located near `ap-northeast-1` Supabase DB), routes `/api/(.*)` to `backend/src/server.ts` (`@vercel/node`), and builds `frontend/package.json` (`@vercel/static-build` -> `dist`) with immutable 1-year caching on `/assets/(.*)`.
  - `backend/Dockerfile` defines a two-stage `node:20-alpine` container executing `npx prisma migrate deploy && node dist/server.js`.
  - `functions/src/index.ts` defines a Firebase Cloud Function (`syncUserDeletion`) that listens to `functions.auth.user().onDelete` and deletes from Supabase `authed_users` via `@supabase/supabase-js` anon key.
  - **CI/CD Pipelines:** Zero files exist under `.github/` `[VERIFIED]`. Automated PR checks do not currently exist.
  - **Test Runner:** `backend/vitest.config.ts` runs `vitest run` (`environment: 'node'`, `setupFiles: ['./tests/setup.ts']`) with mocked Prisma and Firebase Admin SDK across 20 test files in `backend/tests/`. Frontend has no Vitest/Jest test suite configured (`frontend/package.json` scripts: `dev`, `build`, `lint`, `preview`).
  - **Baseline Static Checks `[VERIFIED]`:** `cd backend && npx tsc --noEmit` passes (exit `0`); `cd frontend && npm run lint` (`oxlint`) passes with `0` errors and `130` warnings across `173` files.

### 1.3 Active Production vs. Legacy / Abandoned Code `[VERIFIED]`

| Area | Active Production Code (`[VERIFIED]`) | Legacy / Unmounted / Ad-hoc Code (`[VERIFIED]`) |
| :--- | :--- | :--- |
| **Backend Entry** | `backend/src/server.ts` -> `backend/src/app.ts` | `backend/src/modules/hod_temp/app.ts`, `hod_temp/server.ts` (unmounted standalone app) |
| **HOD Routes** | Mounted in `app.ts:98` via `hod_temp/routes/index.ts` -> `/api/hod/*` (`hodRoutes.ts`), `/api/hod/ai/*` (`hodAi.routes.ts`), plus `/api/departments`, `/api/faculty`, `/api/classes`, `/api/programs`, `/api/batches`, `/api/students`, `/api/subjects`, `/api/academic-years`, `/api/semesters` | 13 unmounted route files in `hod_temp/routes/` (`attendanceRoutes.ts`, `curriculumRoutes.ts`, `alertRoutes.ts`, `announcementRoutes.ts`, `authRoutes.ts`, etc.) and 12 unmounted service files returning hardcoded/unscoped mock data (`attendanceService.ts` returns `[95.2, 91.8, 89.4, 94.1]`) |
| **Frontend Routing** | `frontend/src/App.tsx` (Routes for `/`, `/login`, `/super-admin`, `/college-admin`, `/waiting-approval`, `/hod/*` (`HodLayout`), `/faculty/*` (`FacultyLayout`), `/student/*` (`StudentLayout`)) | `frontend/src/landing/App.tsx` (standalone landing preview), `frontend/src/modules/hod/components/layout/Layout.tsx` (legacy button-tab sidebar, unused in `App.tsx`) |
| **Frontend Redux** | `frontend/src/store/index.ts` (`faculty`, `hod`, `student` slices) | `frontend/src/modules/hod/store/store.ts` (standalone unmounted store; HOD pages import *types* `RootState`/`AppDispatch` from it while `HodLayout.tsx` imports from `store/index.ts`) |
| **DB Scratch Scripts** | `backend/src/scripts/init_faculty_tables.ts`, `init_leaves_table.ts`, `create_performance_indexes.ts` | Root scratch files (`debug.js`, `patch.js`, `patch_types.js`, `backend/test-db.js`, `backend/test-upsert.js`, `backend/test_student.ts`, `backend/update_user.js`, `backend/verify_email.js`, `frontend/scratch/*`, `frontend/create_user.cjs`, `frontend/fix-imports.cjs`) |

---

## 2. Existing Architecture & Technical Reality

### 2.1 Existing System Architecture Diagram `[VERIFIED]`

```mermaid
flowchart TB
    subgraph ClientSPA["Frontend SPA (React 19.2.8 + Vite 8.3 + Redux Toolkit 2.13 + Tailwind 3.4.19)"]
        PublicPages["/ /login /waiting-approval /super-admin /college-admin"]
        HodPortal["/hod/* (HodLayout + 14 pages + hodSlice)"]
        FacPortal["/faculty/* (FacultyLayout + 17 pages + facultySlice)"]
        StudPortal["/student/* (StudentLayout + 16 pages + studentSlice)"]
        FBClient["Firebase Auth Client SDK 12.19.0"]
    end

    subgraph EdgeLayer["Vercel Edge (hnd1 Tokyo)"]
        StaticCDN["Immutable /assets/* + SPA HTML"]
        ServerlessAPI["/api/(.*) -> @vercel/node (backend/src/server.ts)"]
    end

    subgraph ExpressBackend["Express 4.22.3 + TypeScript 5.9.3"]
        AppTS["app.ts (compression, helmet, cors, global rateLimit, BigInt.toJSON)"]
        AuthLayer["4 Divergent Auth Middlewares (authenticateFirebaseUser / facultyAuthMiddleware / hod requireAuth / secureData verify)"]
        CacheRAM["memoryCache (node-less Map, 5000 cap, single-flight getOrSet)"]
        AILayers["3 Siloed AI Stacks (faculty/ai, student/ai, hod_temp/ai)"]
        UploadSvc["StorageService (Cloudinary v2) & Multer"]
    end

    subgraph DataStores["External & Persistence Infrastructure"]
        PrismaMain["PrismaClient 5.22 (config/database.ts - pgbouncer=true, limit=1 on Vercel)"]
        PrismaHod["2nd PrismaClient (hod_temp/config/db.ts - NO pgbouncer params!)"]
        SupaPG[("Supabase PostgreSQL (23 Prisma models + 6 raw-SQL tables + classes.class_rep_uid)")]
        Qdrant[("Qdrant Cloud REST (student_knowledge_base, hod_knowledge_base - 128d hash vectors)")]
        GroqAPI["Groq REST API (studentAi synthesis & unused hodRag method)"]
        CloudinaryCDN["Cloudinary CDN"]
    end

    ClientSPA -->|Bearer ID Token| EdgeLayer --> ServerlessAPI --> AppTS
    ClientSPA --> FBClient
    AppTS --> AuthLayer --> CacheRAM
    ExpressBackend --> PrismaMain --> SupaPG
    ExpressBackend --> PrismaHod --> SupaPG
    AILayers -->|fetch()| Qdrant
    AILayers -->|fetch()| GroqAPI
    UploadSvc --> CloudinaryCDN
```

### 2.2 Documentation Reconciliation — Verified Contradictions `[VERIFIED]`

| Historical Doc & Claim | Actual Verified Repository State |
| :--- | :--- |
| `MASTER_DOCUMENTATION.md` §3: Claims Tailwind CSS `4` and TypeScript `7`. | `frontend/package.json` uses `"tailwindcss": "^3.4.19"` and `"typescript": "~6.0.2"`; `backend/package.json` uses `"typescript": "^5.9.3"`. |
| `PERFORMANCE_OPTIMIZATION_REPORT.md` §3E & `Cache-Control`: Claims `private, no-cache, no-store, must-revalidate` and `MemoryCache maxEntries: 2000`. | `backend/src/middleware/auth.middleware.ts:266` sets `Cache-Control: private, no-cache` (allows ETag revalidation). `backend/src/lib/cache.ts:21` sets `maxEntries = 5000`. |
| `FRONTEND_FETCH_AUDIT.md` §1/§2/§4: Claims duplicate `fetchFacultyDashboard()`, missing GET deduplication, and unconditional `authStateReady()` in `facultyApi.ts`/`studentApi.ts`. | Already remediated: `FacultyDashboard.tsx:24-26` guards mount dispatch, `facultyApi.ts` (`inFlightFacultyGets`) & `studentApi.ts` (`inFlightStudentGets`) coalesce GETs and guard `if (!auth.currentUser) await auth.authStateReady()`. Unconditional `authStateReady()` *does* still exist in `facultyContentApi.ts`, `secureDataApi.ts`, `collegeAdminRagVault.ts`, `hodApi.ts`, and `hodAiApi.ts`. |
| `API_LATENCY_AUDIT.md` §1: States Vercel runs in `iad1` and suggests adding `regions: ["hnd1"]`. | `vercel.json:3,9` already pins `regions: ["hnd1"]`. |
| `DATABASE_QUERY_AUDIT.md` §4 Pattern A: Claims `FacultyRepository.getTodayReminders` runs N+1 loop queries on `attendance_sessions`. | `backend/src/modules/faculty/faculty.repository.ts:1523+` already batches attendance session checks across all relevant `class_id`s. |
| `COMPLETE_FEATURE_CATALOG_AND_ANALYSIS.md` §13.2/§16: Claims snake_case AI tool names (`get_faculty_profile`) and Groq Cloud LLM across portals. | Tools use dot-namespaced camelCase (`faculty.getDashboard`, `student.getAttendance`, `hod.getAttendanceSummary`). Only `studentAi.service.ts` calls Groq; `facultyAi.service.ts` and `hodAi.service.ts` use local regex intent detection + template synthesis (`lms-faculty-ai-orchestrator-v1`, `hod-ai-orchestrator-v1`). |
| `COMPLETE_FEATURE_CATALOG_AND_ANALYSIS.md` §10.1: Lists `POST /api/leaves/apply` and `GET /api/leaves/my-leaves`. | Actual `leave.routes.ts` & `leaveService.ts` mount `POST /api/leaves` and `GET /api/leaves/my`. |
| `PERFORMANCE_OPTIMIZATION_REPORT.md` §9: Claims `ManageStudents` and `CollegeLogsModal` still use `supabase.from(...)`. | Zero `.from(` or `.rpc(` calls exist anywhere in `frontend/src/` (only `config/supabase.ts` client init and landing/alert copy remain). |
| `MASTER_DOCUMENTATION.md` §5 vs `DATABASE_QUERY_AUDIT.md` §2: Claims 24 tables vs 29 tables vs missing 5 raw-SQL tables. | `schema.prisma` defines 23 models; `init_faculty_tables.ts` + `init_leaves_table.ts` define 6 additional tables (`faculty_timetables`, `faculty_reminders`, `class_timetables`, `attendance_sessions`, `attendance_records`, `student_leaves`). Live DB state is currently `[UNKNOWN]` due to unreachable pooler (`FATAL: (ENOTFOUND) tenant/user postgres.lmnbsauvjqursjxocsgf not found`). |

---

## 3. Target Architecture for the 5 Upcoming Features `[PROPOSED]`

### 3.1 Core Architectural Strategy: Modular Core + Shared Platform Foundation
Instead of letting five developers inject ad-hoc routes, AI clients, raw SQL scripts, and sidebar links into monolithic files (`app.ts`, `App.tsx`, `schema.prisma`, `Layout.tsx`), the target architecture inserts a thin **Shared Foundation (`develop` branch, owned by Team Lead Amirthavarsshan)** underneath five strictly decoupled feature modules:

```mermaid
flowchart TB
    subgraph SharedFrontend["Shared Frontend Infrastructure (src/shared/ + src/config/)"]
        FeatureReg["Feature Registry & Role Route Manifests"]
        SharedAPI["Unified apiClient (authStateReady + GET dedup + AbortSignal)"]
        SharedChatUI["Shared AI Stream / MarkdownViewer / CodeBlock / EmptyState"]
    end

    subgraph FeatureUI["5 Isolated Frontend Modules (frontend/src/modules/*)"]
        UI_Copilot["copilot/ (Varun)"]
        UI_Coding["coding-lab/ (Harini)"]
        UI_Exam["exam-studio/ (Faisal)"]
        UI_TT["timetable-optimizer/ (Logeshwari)"]
        UI_Res["research/ (Adhithi)"]
    end

    subgraph SharedBackend["Shared Backend Platform (backend/src/shared/)"]
        UnifiedAuth["Unified Auth/Context Middleware + Dual-Table Sync"]
        AIGateway["Unified AI Gateway (Groq Adapter, Circuit Breaker, Quotas, Zod JSON, SSE)"]
        RAGCore["Unified RAG / Vector Utility (Safe Tenant+Audience Filter)"]
        SolverCore["Timetable Publish Invalidation Hooks"]
        CacheKey["Namespaced Cache Keys + Per-Module Rate Limiters"]
    end

    subgraph FeatureAPI["5 Isolated Backend Modules (backend/src/modules/*)"]
        BE_Copilot["copilot/ (Varun)"]
        BE_Coding["coding-lab/ (Harini)"]
        BE_Exam["exam-studio/ (Faisal)"]
        BE_TT["timetable-optimizer/ (Logeshwari)"]
        BE_Res["research/ (Adhithi)"]
    end

    subgraph ExternalBoundary["Specialized Execution & External Services"]
        Sandbox["Isolated Container Sandbox (Judge0 CE / Self-Hosted Worker outside Vercel)"]
        GroqCloud["Groq API (Centralized Client + Fallbacks)"]
        QdrantCloud["Qdrant Cloud (Partitioned Collections & Scoped Filters)"]
        AcademicAPIs["Crossref / OpenAlex REST APIs (Read-Only DOI Metadata)"]
    end

    FeatureUI --> SharedFrontend --> SharedAPI --> UnifiedAuth
    UnifiedAuth --> FeatureAPI
    BE_Copilot & BE_Coding & BE_Exam & BE_Res --> AIGateway --> GroqCloud
    BE_Copilot --> RAGCore --> QdrantCloud
    BE_Coding -->|Signed Job / HTTP| Sandbox
    BE_Res --> AcademicAPIs
    FeatureAPI --> SupaPG[("Coordinated PostgreSQL + Prisma 5 + Mandatory RLS")]
```

### 3.2 Key Architectural Tradeoffs `[PROPOSED]`
1. **External Sandbox Worker vs. Vercel Serverless Execution (Coding Lab):**
   - *Decision:* Execute untrusted student code (Python/C/C++/Java) strictly **outside** Vercel Node.js functions and Postgres—using a dedicated container-isolated sandbox runner (self-hosted Judge0 CE on a Docker VPS/VM with `isolate`/cgroups, `--network none`, PID limits, memory caps, and CPU timeout; or managed Judge0 CE).
   - *Tradeoff:* Introduces an external infrastructure dependency and modest VM hosting cost (~$10–$20/mo for 1k–5k students on self-hosted Judge0 vs metered API fees), but eliminates catastrophic RCE, fork bombs, and Vercel 10s–60s serverless timeouts.
2. **Deterministic Constraint Solver (CPSAT / Backtracking CSP) vs. LLM Scheduling (Timetable Optimizer):**
   - *Decision:* Implement timetable generation via deterministic constraint programming (OR-Tools CP-SAT via small stateless Python worker/CLI OR pure TypeScript backtracking CSP + simulated annealing/tabu local search inside Node if zero extra runtime is required), using LLMs *only* for optional human-readable conflict explanations.
   - *Tradeoff:* Deterministic solvers guarantee 100% hard-constraint correctness (zero faculty/room/class overlaps), whereas LLMs hallucinate valid slots and fail systematically above ~4 classes.
3. **Consolidated Single AI Gateway vs. Per-Module `fetch()` Clients:**
   - *Decision:* Replace duplicated Groq/Qdrant `fetch()` blocks across `studentAi.service.ts` and `hodRagToolService.ts` with a single `AiGatewayService` providing `AbortController` timeouts, circuit breaking, Zod structured-output repair, token accounting, and prompt-injection delimiters.
   - *Tradeoff:* Blocks Varun, Harini, Faisal, and Adhithi from calling LLMs until `FOUNDATION-003` lands (~Day 1–2), but prevents 5 redundant API clients, key leaks, and unbudgeted token burn.
4. **Prisma Schema Baseline Harmonization Before New Models:**
   - *Decision:* Reconcile `authed_users`, `classes.class_rep_uid`, `"AttendanceStatus"`, and the 6 raw-SQL tables into Prisma (`prisma db pull` or SQL-matched unmanaged/managed baseline migration) plus resolve placeholder UID cascade before adding the ~19 new feature tables.
   - *Tradeoff:* Requires 1 coordinated foundation step upfront, preventing catastrophic `prisma migrate` drift or table drops later.
5. **In-Process `MemoryCache` + Supabase Storage vs. Introducing Redis Now:**
   - *Decision:* Keep `memoryCache` (upgraded with namespace quotas/prefix eviction protection so AI/Research never evicts `auth_user:*`) and PostgreSQL-persisted rate/quota/job state for 100–5,000 users; defer managed Redis (e.g., Upstash) until cross-instance rate limiting/async Coding Lab queues require sub-50ms multi-lambda coordination.
   - *Tradeoff:* Serverless instance caches remain non-authoritative across warm Vercel lambdas (short 30–60s TTLs are acceptable for dashboards; security decisions and exam locks query DB or short-TTL invalidation).
