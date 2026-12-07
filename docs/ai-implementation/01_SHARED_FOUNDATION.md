# 01 — Shared Foundation Implementation Plan (Team Lead)

**Owner:** Team Lead — Amirthavarsshan  
**Target Branch:** `develop` (created from verified `main`)  
**Role:** Platform Foundation, Shared AI Gateway, Unified Auth/Security Remediation, Caching Governance, DB Migration Coordination, and Pluggable Integration Contracts  

---

## 1. Objectives & Critical Blockers Resolved

Before Varun, Harini, Faisal, Logeshwari, and Adhithi implement the five new modules concurrently on separate branches, **Amirthavarsshan** must eliminate existing security gaps, schema drift, hardcoded secrets, and shared-file merge magnets on `develop`.

### Mandatory Remediation Findings From Codebase Audit `[VERIFIED]`
1. **Four incompatible auth middlewares & shadowed routes:** Unify `authenticateFirebaseUser` (`auth.middleware.ts`), `facultyAuthMiddleware`, `hod_temp/middleware/authMiddleware.ts`, and `secureData` `verify` into a clean context contract; resolve `/api/faculty` shadowing `hod_temp`'s `facultyRouter` (`app.ts:91,98`).
2. **Unauthenticated/spoofable routes:** Replace `tryAuthenticateUser` (`leave.routes.ts`, `announcement.routes.ts`) and `optionalAuth` (`upload.routes.ts`) with strict authentication + role/tenant enforcement, and fix cross-tenant delete IDOR in `collegeAdminRagVault.service.ts:263-293`.
3. **Hardcoded credential fallbacks:** Purge hardcoded Qdrant URL/JWT keys, Groq keys, Cloudinary keys, and Firebase Web API key fallbacks in `studentRagToolService.ts`, `collegeAdminRagVault.service.ts`, `cloudinary.ts`, `env.ts`, `auth.routes.ts`, `seedQdrant.ts`, `seedStudentQdrant.ts`.
4. **Dual `PrismaClient` & raw-SQL schema drift:** Eliminate the second unoptimized `PrismaClient` in `hod_temp/config/db.ts`, absorb raw-SQL tables into Prisma baseline, and unify `users` vs `authed_users` sync in onboarding/approval.
5. **Merge-conflict bottlenecks:** Refactor `app.ts`, `App.tsx`, `store/index.ts`, and sidebar layouts (`StudentLayout.tsx`, `FacultyLayout.tsx`, `HodLayout.tsx`) to consume feature manifests/registries.

---

## 2. Shared Backend Architecture (`backend/src/shared/`)

### 2.1 Directory Layout `[PROPOSED]`
```
backend/src/shared/
├── ai/
│   ├── aiGateway.service.ts       # Provider abstraction, timeouts, retries, circuit breaker, streaming
│   ├── groq.adapter.ts            # Centralized Groq REST fetch adapter (replaces duplicated code)
│   ├── rag.service.ts             # Shared Qdrant REST client, collection manager, fixed audience/dept/college filters
│   ├── promptRegistry.ts          # Versioned prompt templates & untrusted-data delimiter wrapper
│   ├── moderation.service.ts      # Prompt-injection & academic integrity safety filter
│   └── aiQuota.service.ts         # DB + RAM token/request budget tracking per user & collegeId
├── auth/
│   └── unifiedContext.ts          # Helper reading req.user / authedUser consistently + cache invalidation
├── http/
│   ├── apiContract.ts             # Standardized envelope extending utils/response.ts + pagination helpers
│   ├── rateLimiters.ts            # Per-module rate limit factories (AI, Coding Execution, Timetable, General)
│   └── moduleRegistry.ts          # Declarative mount interface so devs don't edit app.ts repeatedly
└── db/
    └── rlsTemplate.sql            # Canonical RLS + REVOKE SQL snippet required in every new migration
```

### 2.2 Unified AI Gateway Design (`aiGateway.service.ts`) `[PROPOSED]`
Reuses existing Groq Cloud REST integration (`https://api.groq.com/openai/v1/chat/completions`, default `openai/gpt-oss-120b` matching `studentAi.service.ts:344` + fallback `llama-3.3-70b-versatile` from `hodRagToolService.ts:722`) without adding heavy paid frameworks unless justified.

```typescript
// backend/src/shared/ai/aiGateway.types.ts
export type AiTaskCategory =
  | 'copilot_chat'
  | 'copilot_summarize'
  | 'coding_hint'
  | 'exam_question_gen'
  | 'research_summarize'
  | 'research_review';

export interface AiCompletionRequest<T = string> {
  task: AiTaskCategory;
  tenantId: string;        // Verified req.user.collegeId (NEVER from req.body)
  userId: string;          // Verified Firebase UID
  role: string;
  systemPrompt: string;
  userPrompt: string;      // Wrapped with untrusted-input delimiters
  history?: Array<{ role: 'user' | 'assistant'; content: string }>; // 'system' forbidden!
  jsonSchema?: z.ZodType<T>;
  modelOverride?: string;
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;      // Default 15_000ms (streaming uses 25_000ms)
  stream?: boolean;
  signal?: AbortSignal;
}

export interface AiCompletionResult<T = string> {
  content: string;
  parsed?: T;
  provider: 'groq' | 'fallback';
  model: string;
  usage: { promptTokens: number; completionTokens: number; totalTokens: number };
  latencyMs: number;
  cached: boolean;
}
```

#### Key Capabilities Built Into `AiGatewayService`:
1. **Timeout & Cancellation:** `AbortController` linked to caller `req.on('close', ...)` + `AbortSignal.timeout(timeoutMs)` (prevents hung Vercel lambdas).
2. **Retry & Circuit Breaker:** Retries `429` / `502` / `503` up to 2 times with exponential jitter (`400ms`, `1200ms`); opens a module-level circuit breaker for 30s after 5 consecutive upstream failures, returning typed `AI_PROVIDER_UNAVAILABLE` so feature fallbacks engage gracefully.
3. **Structured JSON + Zod Validation:** Sets `response_format: { type: 'json_object' }`, strips markdown code fences if emitted, runs `jsonSchema.safeParse()`, and attempts 1 deterministic repair pass on malformed JSON before throwing `AppError(502, 'AI_INVALID_OUTPUT', ...)`.
4. **Prompt Injection Defense:** Strips/neutralizes `"system:"` / `"ignore previous instructions"` patterns via shared detector (`moderation.service.ts`), wraps user inputs & ingested PDFs/DB text inside `<untrusted_student_input>` / `<retrieved_document>` XML fences, and forbids `role: 'system'` inside `history`.
5. **Quota & Auditing:** Logs metadata (`userId`, `collegeId`, `feature`, `model`, `promptTokens`, `completionTokens`, `latencyMs`, `status`) into `ai_usage_logs` (PostgreSQL) — **never** logging raw sensitive PII or unpublished exam paper text — and checks daily per-user and per-college token/request limits.
6. **SSE Streaming Helper:** `streamToResponse(res, iterator)` sets `Content-Type: text/event-stream`, `Cache-Control: no-cache, no-transform`, `X-Accel-Buffering: no`, and flushes chunks (`data: {"type":"delta","text":"..."}\n\n`).

### 2.3 Unified RAG & Qdrant Remediation (`rag.service.ts`) `[PROPOSED]`
- Fixes verified security bugs in `studentRagToolService.ts` and `collegeAdminRagVault.service.ts`:
  - Enforce **mandatory** Qdrant `filter.must` matching `{ key: 'college_id', match: { value: verifiedCollegeId } }` on ALL searches, scrolls, and **deletes** (fixing cross-tenant deletion IDOR in `collegeAdminRagVault.service.ts:263`).
  - Fix audience filtering bug: `collegeAdminRagVault.schema.ts` stores `'STUDENT' | 'FACULTY' | 'HOD' | 'ALL'`, so student queries MUST filter `audience` `should: ['STUDENT', 'ALL']` (instead of `must_not: ['HOD_ONLY', 'FACULTY_ONLY']`), and faculty queries `should: ['FACULTY', 'STUDENT', 'ALL']`.
  - Fix `'FACULTY'` upload routing bug in `collegeAdminRagVault.service.ts:119` (`'FACULTY'` previously mapped to `[]`, dropping uploads).
  - Unify the 5 duplicated 128-dim hash+bigram vector functions into **one** module (`shared/ai/vectorizer.ts`)—keeping dimensionality `128` compatible with existing `hod_knowledge_base` and `student_knowledge_base` collections unless a deliberate Qdrant re-indexing migration is scheduled for a real embedding API (Note: no paid embedding provider key exists in `env.ts`; keep deterministic hybrid keyword+vector scoring with `pg_trgm` PostgreSQL full-text search for structured LMS notes/materials).

### 2.4 Pluggable Backend Route Registration (`moduleRegistry.ts`) `[PROPOSED]`
Instead of 5 developers editing `backend/src/app.ts` and fighting over lines 85–103:
- Amirthavarsshan adds ONE registration array in `backend/src/modules/featureRoutes.ts` (imported once in `app.ts` before `notFoundHandler`), OR feature flags env guard:
  ```typescript
  // backend/src/modules/featureRoutes.ts
  import { Router } from 'express';
  export interface FeatureMount {
    prefix: string;
    envFlag: string;
    router: Router;
  }
  // Phase 1 integration mounts features conditionally via process.env
  ```
- During isolated development, each developer validates their router with `supertest` mounting their standalone module router + middleware directly, avoiding edits to `app.ts` until their PR merges to `develop`.

---

## 3. Shared Frontend Architecture (`frontend/src/shared/`)

### 3.1 Directory Layout & Reusable Infrastructure `[PROPOSED + VERIFIED]`
Reuse verified existing components rather than duplicating them:
- Existing `[MarkdownViewer.tsx](file:///c:/Users/natha.HP/OneDrive/Documents/GitHub/College-LMS/frontend/src/components/MarkdownViewer.tsx)` (`marked` + `DOMPurify` + `mermaid`)
- Existing `[EmptyState.tsx](file:///c:/Users/natha.HP/OneDrive/Documents/GitHub/College-LMS/frontend/src/modules/student/components/EmptyState.tsx)` & `[LoadingSkeleton.tsx](file:///c:/Users/natha.HP/OneDrive/Documents/GitHub/College-LMS/frontend/src/modules/student/components/LoadingSkeleton.tsx)` (`ErrorState`) — promote copies or re-export cleanly into `frontend/src/shared/components/` so Copilot, Coding Lab, Exam Studio, Timetable, and Research reuse the exact Daylight design tokens (`#004ac6`, `#2563eb`, `#f8f9ff`, `#0b1c30`, `Plus Jakarta Sans`, `Inter`, `Material Symbols Outlined`).
- Existing `[fileDownload.ts](file:///c:/Users/natha.HP/OneDrive/Documents/GitHub/College-LMS/frontend/src/utils/fileDownload.ts)` and `[youtube.ts](file:///c:/Users/natha.HP/OneDrive/Documents/GitHub/College-LMS/frontend/src/utils/youtube.ts)`.

New shared frontend utilities owned by Amirthavarsshan:
```
frontend/src/shared/
├── api/
│   └── httpClient.ts              # Unified fetch/SSE client: conditional authStateReady(), in-flight GET dedup, AbortController, standard envelope unwrap
├── components/
│   ├── FeatureRouteGuard.tsx      # Role-checked route wrapper reading verified auth state (beyond raw localStorage)
│   ├── SharedChatShell.tsx        # Reusable chat thread, prompt chips, tool-pill display, MarkdownViewer integration
│   ├── StatusBadge.tsx            # Consolidated Daylight status badge (replaces HOD-only copy)
│   └── ErrorBoundary.tsx          # React ErrorBoundary wrapping lazy feature modules
├── config/
│   ├── featureFlags.ts            # VITE_FEATURE_* compile/runtime toggles
│   └── navigationRegistry.ts      # Role-scoped sidebar item registry consumed by StudentLayout, FacultyLayout, HodLayout
└── store/
    └── reducerRegistry.ts         # Allows Redux root store to register feature slices cleanly
```

---

## 4. Database Coordination & Environment Changes

### 4.1 Environment Variables Consolidation (`backend/src/config/env.ts`) `[PROPOSED]`
Add optional/validated keys in `env.ts` (never hardcode secrets as defaults!):
- `GROQ_API_KEY` (`z.string().optional()`)
- `GROQ_MODEL` (`z.string().default('openai/gpt-oss-120b')`)
- `QDRANT_URL` (`z.string().url().optional()`)
- `QDRANT_API_KEY` (`z.string().optional()`)
- `SANDBOX_PROVIDER` (`z.enum(['judge0', 'mock']).default('mock')`)
- `JUDGE0_API_URL`, `JUDGE0_API_KEY` (Coding Lab)
- `TIMETABLE_SOLVER_TIMEOUT_MS` (`z.coerce.number().default(15000)`)
- `CROSSREF_MAILTO` (`z.string().email().optional()`) (Research)
- `FEATURE_COPILOT_ENABLED`, `FEATURE_CODING_LAB_ENABLED`, `FEATURE_EXAM_STUDIO_ENABLED`, `FEATURE_TIMETABLE_OPT_ENABLED`, `FEATURE_RESEARCH_ENABLED` (`z.coerce.boolean().default(false)`)

### 4.2 Database Foundation Owned by Amirthavarsshan
- Create `ai_usage_logs` and `shared_feature_migrations_audit` (or standard `_prisma_migrations`).
- Sync the 6 raw-SQL tables + `classes.class_rep_uid` + `"AttendanceStatus"` into `schema.prisma` baseline without breaking existing data.
- Ensure `POST /api/auth/sync` and `approval.service.ts` keep `users` and `authed_users` synchronized and handle `std_*`/`fac_*` placeholder UIDs consistently (see Doc `07_DATABASE_SCHEMA_AND_INDEXING.md`).

---

## 5. Micro-Task Breakdown (FOUNDATION-001 to FOUNDATION-009)

> **Instructions for AI Coding Agents:** Before executing any task below, inspect the live `backend/src/app.ts`, `backend/src/config/env.ts`, `backend/src/middleware/auth.middleware.ts`, and `frontend/src/App.tsx` to verify recent commits on `develop`.

### Phase F1 — Security & Infrastructure Cleanup
- **`FOUNDATION-001`: Cut `develop` Branch & Purge Hardcoded Secrets**
  - **Objective:** Initialize `develop` from `main`, remove all hardcoded Qdrant/Groq/Cloudinary/Firebase API keys from source defaults, and add typed optional env vars to `backend/src/config/env.ts`.
  - **Priority:** P0 Critical | **Owner:** Amirthavarsshan | **Prerequisites:** Clean `main` working tree.
  - **Inspect:** `backend/src/config/env.ts`, `backend/src/config/cloudinary.ts`, `backend/src/modules/student/services/studentRagToolService.ts`, `backend/src/modules/college-admin/collegeAdminRagVault.service.ts`, `backend/src/modules/auth/auth.routes.ts`, `backend/src/scripts/seedQdrant.ts`, `seedStudentQdrant.ts`.
  - **Modify:** `env.ts`, `cloudinary.ts`, `studentRagToolService.ts`, `collegeAdminRagVault.service.ts`, `auth.routes.ts`, `.env.example`.
  - **Steps:** Replace literal fallback strings with strict `env.*` reads; return structured `503 Service Unavailable` or graceful local fallback when optional AI keys are unset; rotate exposed credentials out-of-band.
  - **Required Tests:** `tests/schemas.test.ts` validating `envSchema` without hardcoded keys in test/prod modes.
  - **Completion Checkpoint:** `rg -n "gsk_|sb_publishable|d7v6ykai|AIzaSy|eyJhbGciOi" backend/src` returns zero secret literals.

- **`FOUNDATION-002`: Remediate Auth/Upload/Leave/Announcement Security Holes & Dual-Prisma Split**
  - **Objective:** Fix unauthenticated endpoints and cross-tenant IDORs, consolidate `hod_temp/config/db.ts` onto `config/database.ts`, and resolve `/api/faculty` route shadowing.
  - **Priority:** P0 Critical | **Owner:** Amirthavarsshan | **Prerequisites:** `FOUNDATION-001`.
  - **Inspect:** `backend/src/modules/upload/upload.routes.ts`, `leaves/leave.routes.ts`, `leaves/leave.controller.ts`, `announcements/announcement.routes.ts`, `hod_temp/config/db.ts`, `hod_temp/routes/index.ts`, `app.ts`.
  - **Modify:** Above files + `collegeAdminRagVault.service.ts`.
  - **Steps:** (1) Replace `optionalAuth`/`tryAuthenticateUser` with `authenticateFirebaseUser` + role checks on writes (`upload.routes.ts`, `leave.routes.ts`, `announcement.routes.ts`); (2) Validate Cloudinary `folder` prefixes against allowlist (`college_lms/${tenantId}/...`) and use `uploadImageOnly` on `/api/upload/image`; (3) Enforce `WHERE id = $1::uuid AND college_id = $2` in `announcement.service.ts`; (4) Verify Qdrant point `payload.college_id === collegeId` before deleting in `collegeAdminRagVault.service.ts`; (5) Re-export `prisma` from `config/database.ts` inside `hod_temp/config/db.ts`; (6) Reorder/disambiguate `hod_temp` `/faculty` mount vs `faculty.routes.ts`.
  - **Required Tests:** Expand `tests/secure-data.test.ts` and new `tests/security-remediation.test.ts` testing unauth `POST /api/upload`, cross-college `DELETE /api/announcements/:id`, cross-college Qdrant vault delete -> expect `401`/`403`/`404`.

### Phase F2 — Database Baseline & Shared Platform Modules
- **`FOUNDATION-003`: Harmonize Prisma Schema Baseline & Missing RLS**
  - **Objective:** Align `backend/prisma/schema.prisma` with all existing tables (`faculty_timetables`, `faculty_reminders`, `class_timetables`, `attendance_sessions`, `attendance_records`, `student_leaves`, `classes.class_rep_uid`), add `ai_usage_logs` table, and generate SQL enabling RLS + `REVOKE ALL` on uncovered LMS tables (`announcements`, `assignments`, `topics`, `learning_contents`, `learning_events`, `student_content_progress`, `student_subject_features`, `submission_versions`, `class_subjects`, `student_leaves`, `ai_usage_logs`).
  - **Priority:** P0 Critical | **Owner:** Amirthavarsshan | **Prerequisites:** `FOUNDATION-001`.
  - **Inspect:** `backend/prisma/schema.prisma`, `backend/src/scripts/init_faculty_tables.ts`, `init_leaves_table.ts`, `backend/sql/rls_phase1_private_tables.sql`, `rls_phase2_browser_tables.sql`.
  - **Modify:** `backend/prisma/schema.prisma`, new migration SQL, new `backend/sql/rls_phase3_lms_tables.sql`.
  - **Completion Checkpoint:** `npx prisma validate` exits `0`; `npx prisma generate` generates client cleanly without breaking existing 20 Vitest suites.

- **`FOUNDATION-004`: Build Unified `AiGatewayService`, `SharedRagService`, and `vectorizer.ts`**
  - **Objective:** Centralize Groq HTTP calls, streaming SSE helpers, prompt-injection sanitization, circuit breaking, Zod structured output validation, token metering, and deduplicated Qdrant RAG querying.
  - **Priority:** P0 Critical | **Owner:** Amirthavarsshan | **Prerequisites:** `FOUNDATION-001`, `FOUNDATION-003`.
  - **Create:** `backend/src/shared/ai/aiGateway.service.ts`, `groq.adapter.ts`, `rag.service.ts`, `vectorizer.ts`, `promptRegistry.ts`, `moderation.service.ts`, `aiQuota.service.ts`.
  - **Required Tests:** `tests/ai-gateway.test.ts` covering mock streaming, retry on `429`/`503`, circuit breaker opening/recovery, malformed JSON recovery, `<untrusted_student_input>` framing, and quota enforcement.

- **`FOUNDATION-005`: Build Shared Backend Envelope, Per-Module Rate Limiters & Route Registry**
  - **Objective:** Add pagination types to `utils/response.ts`, per-feature `express-rate-limit` factories, and `modules/featureRoutes.ts` mount point in `app.ts`, plus `memoryCache` namespace reserve protection (`auth_user:*` never evicted by feature payloads).
  - **Priority:** P1 High | **Owner:** Amirthavarsshan | **Prerequisites:** `FOUNDATION-002`.
  - **Create:** `backend/src/shared/http/apiContract.ts`, `rateLimiters.ts`, `backend/src/modules/featureRoutes.ts`. Modify `backend/src/lib/cache.ts`, `backend/src/app.ts`.
  - **Required Tests:** `tests/cache-namespace.test.ts`, `tests/rate-limiter.test.ts`.

### Phase F3 — Shared Frontend Registries & CI/CD Gates
- **`FOUNDATION-006`: Implement Shared `httpClient.ts` & `SharedChatShell.tsx`**
  - **Objective:** Consolidate Firebase `authStateReady()` conditional waiting, GET request deduplication, SSE streaming consumption, and shared chat UI (using `MarkdownViewer.tsx`) into `frontend/src/shared/`.
  - **Priority:** P1 High | **Owner:** Amirthavarsshan | **Prerequisites:** `FOUNDATION-005`.
  - **Create:** `frontend/src/shared/api/httpClient.ts`, `frontend/src/shared/components/SharedChatShell.tsx`, `ErrorBoundary.tsx`, `StatusBadge.tsx`.

- **`FOUNDATION-007`: Implement Pluggable `navigationRegistry.ts`, Route Manifest & Redux `reducerRegistry.ts`**
  - **Objective:** Eliminate future conflicts in `App.tsx`, `store/index.ts`, `StudentLayout.tsx`, `FacultyLayout.tsx`, `HodLayout.tsx` (also fix `font-headline`/`font-body` Tailwind class typo in `HodLayout.tsx` if approved).
  - **Priority:** P0 Critical (unblocks independent feature PR merges) | **Owner:** Amirthavarsshan.
  - **Modify:** `frontend/src/App.tsx`, `frontend/src/store/index.ts`, `StudentLayout.tsx`, `FacultyLayout.tsx`, `HodLayout.tsx` (one-time structural refactor).
  - **Create:** `frontend/src/shared/config/navigationRegistry.ts`, `featureFlags.ts`, `routeManifest.ts`, `frontend/src/shared/store/reducerRegistry.ts`.
  - **Completion Checkpoint:** All existing portals render identical navigation items and pass `npm run build` + `npm run lint`.

- **`FOUNDATION-008`: Configure GitHub Actions CI Workflow (`.github/workflows/ci.yml`)**
  - **Objective:** Automate `backend tsc --noEmit`, `backend vitest run`, `prisma validate`, `frontend tsc -b`, `frontend oxlint`, and `frontend vite build` on every PR targeting `develop` or `main`.
  - **Priority:** P1 High | **Owner:** Amirthavarsshan.
  - **Create:** `.github/workflows/ci.yml`.
