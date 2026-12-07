# Aura Academia (College LMS) — Session Memory, Fixes & Architectural Context

**Last Updated:** 2026-12-07  
**Workspace:** `c:\Users\natha.HP\OneDrive\Documents\GitHub\College-LMS`  
**Active Branch:** `main`  

---

## 1. Chronological Session History & User Requests

1. **UI/UX Deep Research & Application Workflow Documentation:**
   - Analyzed existing Markdown documentation, UI/UX layouts, and pages to produce architectural workflow and UI/UX descriptions (`docs/UI_UX_AND_PAGE_DESIGN_RESEARCH.md`, `docs/APPLICATION_WORKFLOW_AND_ARCHITECTURE.md`) intended to support a motion-graphics HTML demo video of the LMS.
2. **Production Login Error Remediation (`api/auth/sync` 500 & Firebase Auth Error):**
   - **Root Cause Observed (from user screenshots):** `Invalid prisma.user.findUnique() invocation in auth.middleware.ts:53` returning `Error querying the database: FATAL: (ENOTFOUND) tenant/user postgres.lmnbsauvjqursjxocsgf not found`, plus transient Supabase PgBouncer connection failures during login/sync.
   - **Fixes Applied (prior session):** Hardened `backend/src/config/database.ts` with `connect_timeout=15` and `pool_timeout=15` (alongside `pgbouncer=true` on `:6543` and `connection_limit=1` on `VERCEL`), and added `executeWithDbRetry` exponential/stepped retry logic in `backend/src/middleware/auth.middleware.ts` for transient pooler/network errors (`tenant/user`, `ENOTFOUND`, `Can't reach database server`, `Connection terminated`, `ETIMEDOUT`, `ECONNRESET`). Note: As of `2026-12-07`, running `npx tsx src/scripts/examine_rls.ts` still receives `FATAL: (ENOTFOUND) tenant/user postgres.lmnbsauvjqursjxocsgf not found` because the remote Supabase project/pooler is offline/paused/unreachable from this environment.
3. **Complete Feature Catalog Analysis:**
   - Deep-analyzed all implemented features across Super Admin, College Admin, HOD, Faculty, and Student portals and recorded them in `docs/COMPLETE_FEATURE_CATALOG_AND_ANALYSIS.md`.
4. **Ad-Free YouTube Video Streaming in Learning Content:**
   - Implemented YouTube URL ingestion/parsing for faculty in Learning Content and ad-free/privacy-enhanced embedding (`https://www.youtube-nocookie.com/embed/...`) for students via `frontend/src/utils/youtube.ts`, `LearningContentType.YOUTUBE` in `backend/prisma/schema.prisma`, and content pages.
   - Fixed frontend TypeScript `noUnusedLocals` build error caused by unused imports (`Shield`, `getAdFreeYouTubeEmbedUrl`) in `StudentContentPage.tsx`; subsequent Vite build passed (`vite v8.3.1`).
   - Updated `docs/COMPLETE_FEATURE_CATALOG_AND_ANALYSIS.md` with the YouTube streaming feature.
5. **Initial Repository Analysis & Conflict Prevention Planning (5 Features):**
   - Created `FEATURE_IMPLEMENTATION_AND_CONFLICT_PREVENTION_PLAN.md` and standalone summaries in `docs/plans/PLAN_1_*.md` through `PLAN_5_*.md`.
6. **Memory Export (`memory.md`) & Exhaustive 12-Document Distributed Engineering Plan (`docs/ai-implementation/`):**
   - Performed a fresh, evidence-verified audit of `backend/`, `frontend/`, `functions/`, `backend/prisma/schema.prisma`, `backend/sql/`, `backend/src/scripts/`, `vercel.json`, Git branches, and existing docs (`MASTER_DOCUMENTATION.md`, `PERFORMANCE_BASELINE.md`, `PERFORMANCE_OPTIMIZATION_REPORT.md`, `DATABASE_QUERY_AUDIT.md`, `API_LATENCY_AUDIT.md`, `FRONTEND_FETCH_AUDIT.md`, `COMPLETE_FEATURE_CATALOG_AND_ANALYSIS.md`).
   - Produced 12 coordinated specifications in `docs/ai-implementation/` for Team Lead **Amirthavarsshan** (`develop`) and 5 feature developers (**Varun**, **Harini**, **Faisal**, **Logeshwari**, **Adhithi**) without modifying application source code, database schemas, or Git branches.

---

## 2. Thinking Context & Verified Architectural Truths

### 2.1 Verified Stack Versions (Reconciled Against Actual `package.json`)
- **Frontend (`frontend/package.json`):** React `^19.2.8`, TypeScript `~6.0.2`, Vite `^8.3.0`, Redux Toolkit `^2.13.0`, React Router DOM `^7.18.4`, Tailwind CSS `^3.4.19` (with Material-3-inspired semantic Daylight palette in `tailwind.config.js` — note `MASTER_DOCUMENTATION.md` inaccurately claims Tailwind 4 & TS 7), `lucide-react ^1.48.0`, `marked ^18.1.1`, `mermaid ^12.2.0`, `dompurify ^3.4.17`, `firebase ^12.19.0`, `@supabase/supabase-js ^2.117.2`, `@vercel/speed-insights ^2.0.0`, `xlsx ^0.18.5`, `oxlint ^1.81.0`.
- **Backend (`backend/package.json`):** Node `>=18`, Express `^4.22.3`, TypeScript `^5.9.3`, Prisma `^5.22.0` (`@prisma/client`), `firebase-admin ^12.7.0`, `zod ^3.25.76`, `cloudinary ^2.11.0`, `multer ^2.4.0`, `express-rate-limit ^7.5.1`, `helmet ^7.2.0`, `compression ^1.8.2`, `vitest ^2.1.9`, `supertest ^7.3.0`. **Note:** Neither `groq-sdk`, `@qdrant/js-client-rest`, `node-cache`, nor `pg` `Pool` is installed; Groq and Qdrant use native `fetch()`, and caching uses a custom `MemoryCache` class (`backend/src/lib/cache.ts`, `maxEntries = 5000`, single-flight `getOrSet`).
- **Deployment (`vercel.json`):** `regions: ["hnd1"]` (Tokyo), `/api/(.*)` -> `backend/src/server.ts` (`@vercel/node`), SPA + hashed `/assets/(.*)` immutable cache (`frontend/package.json` static build).
- **Baseline Checks (2026-12-07):** `cd backend && npx tsc --noEmit` exits `0`; `cd frontend && npm run lint` (`oxlint`) exits `0` with `130` warnings across `173` files. Live PostgreSQL check (`npx tsx src/scripts/examine_rls.ts`) failed with `FATAL: (ENOTFOUND) tenant/user postgres.lmnbsauvjqursjxocsgf not found`.

### 2.2 Critical Discovered Risks & Architectural Bottlenecks
1. **Four Incompatible Auth Context Middlewares + Route Shadowing:** `authenticateFirebaseUser` (`req.user`), `facultyAuthMiddleware` (`req.user` + `req.facultyUser`), `hod_temp/middleware/authMiddleware.ts` (`req.user` + `req.hod`), and `secureData.routes.ts` (`req.secureActor`). Furthermore, `app.ts` mounts `faculty.routes.ts` at `/api/faculty` before `hodRoutes` at `/api` (which also registers `/faculty`), shadowing HOD faculty-management endpoints when `facultyAuthMiddleware` rejects HODs/Admins without `department_id`.
2. **Unauthenticated & Cross-Tenant Endpoints:** `leave.routes.ts` and `announcement.routes.ts` use `tryAuthenticateUser`, and `upload.routes.ts` uses `optionalAuth`, which swallow auth failures and call `next()`. `CollegeAdminRagVaultService.deleteDocument` deletes Qdrant point IDs without verifying `college_id`. `studentRagToolService.ts` searches `hod_knowledge_base` with `must_not: ['HOD_ONLY', 'FACULTY_ONLY']` even though uploads store `'HOD'`/`'FACULTY'`.
3. **Hardcoded Fallback Credentials in Repo:** Fallback Qdrant URL/JWT keys, Groq API key, Cloudinary secrets, and Firebase Web API key exist in source files (`studentRagToolService.ts`, `collegeAdminRagVault.service.ts`, `seedQdrant.ts`, `seedStudentQdrant.ts`, `cloudinary.ts`, `env.ts`, `auth.routes.ts`, `functions/src/index.ts`). Must be rotated and purged in `FOUNDATION`.
4. **Dual User Tables & Placeholder UIDs:** Both `users` (UUID PK) and `authed_users` (string UID PK, with `std_*`/`fac_*` placeholders before first Firebase login) exist. `/api/auth/onboarding` and `approval.service.ts` update `users` without updating `authed_users`, while `POST /api/auth/sync` rebinds placeholders only on `faculty_timetables` and `faculty_reminders`.
5. **Schema Drift & Second Prisma Client:** `attendance_sessions`, `attendance_records`, `class_timetables`, `faculty_timetables`, `faculty_reminders`, `student_leaves`, and `classes.class_rep_uid` are managed via raw SQL (`init_faculty_tables.ts`, `init_leaves_table.ts`) and absent from `schema.prisma`. Meanwhile `hod_temp/config/db.ts` instantiates a second `PrismaClient` lacking PgBouncer/Vercel pooler params.
6. **Doc-vs-Code Discrepancies Resolved:**
   - `App.tsx` already lazy-loads Faculty/Student/Admin pages, `facultyApi.ts`/`studentApi.ts` already deduplicate GETs and conditionally await `auth.authStateReady()`, `vercel.json` already sets `hnd1`, `faculty.repository.ts` `getTodayReminders` already batches session lookups, `facultyAi.service.ts` and `hodAi.service.ts` are deterministic template orchestrators (not Groq LLM), and `auth.middleware.ts` sets `Cache-Control: private, no-cache` (not `no-store` as claimed in `PERFORMANCE_OPTIMIZATION_REPORT.md`).

### 2.3 Git Branch State (As of 2026-12-07)
- Active checked-out branch: `main`.
- Local branches: `main`, `feature/cloudinary-cloud-storage`, `feature/faculty-ai-orchestrator`, `feature/faculty-chat-ui`, `feature/faculty-rag`, `feature/faculty-tools`, `feature/hod-ai-orchestrator`, `fix/faculty-timetables-relation-error`, `fix/student-dashboard-remove-curriculum-progression`.
- `develop` and the 5 new target branches (`feature/ai-academic-copilot`, `feature/ai-coding-lab`, `feature/ai-exam-studio`, `feature/timetable-optimizer`, `feature/research-workspace`) do **not** exist yet.

---

## 3. Master Planning Deliverables Created
- `FEATURE_IMPLEMENTATION_AND_CONFLICT_PREVENTION_PLAN.md` (initial overview) + `docs/plans/PLAN_1..5_*.md`
- **Canonical 12-Part Engineering Specification (`docs/ai-implementation/`):**
  - `00_MASTER_ARCHITECTURE.md` through `11_IMPLEMENTATION_DEPENDENCY_MAP.md`
  - Designed for Team Lead **Amirthavarsshan** (`develop`) and **Varun**, **Harini**, **Faisal**, **Logeshwari**, **Adhithi** across separate branches.
