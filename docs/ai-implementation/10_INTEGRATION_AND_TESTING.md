# 10 — Integration, Testing Strategy, CI/CD & Production Readiness

**Maintainer:** Team Lead — Amirthavarsshan (Quality Gates enforced for all 6 engineers)  
**Verified Baseline Test Tooling (`[VERIFIED]`):**  
- Backend: `vitest ^2.1.9` + `supertest ^7.3.0` (`backend/vitest.config.ts`, `backend/tests/setup.ts`, `20` existing `.test.ts` suites).  
- Frontend: `oxlint ^1.81.0` + `tsc -b` + `vite build` (`frontend/package.json`). Currently **zero** frontend unit/E2E test runner is installed.

---

## 1. Comprehensive Testing Pyramid `[PROPOSED]`

### 1.1 Backend Automated Suites (`backend/tests/`)
Extend existing Vitest harness (mocking Prisma, Firebase Auth, Groq HTTP, Qdrant HTTP, Judge0 HTTP, and Crossref HTTP in `setup.ts` / per-suite mocks so CI runs offline with zero production DB mutation):

1. **Unit & Pure Logic Tests:**
   - `ai-gateway.test.ts`: Prompt delimiter wrapping, `role: 'system'` rejection, `429`/`503` backoff retries, circuit breaker trip/reset, Zod JSON schema repair, `AbortSignal` cancellation.
   - `exam-blueprint-validator.test.ts`: Total marks checksum, section math, Bloom balance bounds, duplicate SHA-256 + similarity detector, Set A vs Set B overlap limits.
   - `timetable-solver.test.ts`: Hard constraints (no teacher/room/class overlap, contiguous 2-3 period lab blocks, faculty `max_periods_per_day`, locked slot preservation), Pigeonhole infeasibility detector returning conflict causes, substitution conflict detector.
   - `coding-evaluator.test.ts`: Output normalization (`\r\n` vs `\n`, trailing whitespace), hidden test case DTO redaction, compiler error vs TLE vs MLE status mapping.
   - `research-citation.test.ts`: Crossref/OpenAlex JSON parser, rejection of unverified fabricated DOIs, SHA-256 document checksum verification.
2. **Repository & Database Constraint Tests (Synthetic Test DB / Staging Integration):**
   - Run against an isolated ephemeral PostgreSQL/Docker DB (NOT production Supabase!):
     - Verify `UNIQUE` constraints (`(department_id, semester_number, version_number)`, `(paper_id, version_number)`, `(subject_id, content_hash)`).
     - Verify atomic `$transaction` rollback on Timetable publish failure and Exam version contention (`409`).
     - Verify `ON UPDATE CASCADE` if placeholder `std_*` UID rebinds during `/api/auth/sync`.
3. **API Integration, RBAC & Multi-Tenant IDOR Tests (`supertest`):**
   - Every new module MUST pass a standardized **Security Matrix Test**:
     - Missing token -> `401`
     - Expired/invalid token -> `401`
     - `PENDING` / `SUSPENDED` account -> `403`
     - Cross-college IDOR (`college-B` user accesses `college-A` resource UUID) -> `403` / `404`
     - Cross-role escalation (`STUDENT` calls `POST /api/exam-studio/papers`, `POST /api/timetable-optimizer/runs`, `POST /api/coding-lab/assignments`, or `GET /api/exam-studio/...` draft) -> `403`
     - Manipulated `collegeId` / `studentUid` in `req.body` ignored in favor of `req.user`.
4. **AI Mock, Failure Simulation & Cache Tests:**
   - Deterministic mock Groq server returning: (a) valid SSE stream, (b) malformed JSON -> valid repair, (c) permanent invalid JSON -> `502`, (d) `429` rate limit -> fallback mode.
   - `cache-invalidation.test.ts`: Timetable publish purges `class_timetable:*` and `faculty_timetable:*`; Exam paper edit leaves nothing cached; heavy RAG keys never evict `auth_user:*`.
5. **Concurrency & Race Condition Tests:**
   - Concurrent `POST /api/research/documents/:id/versions` (`Promise.all` of 3 uploads) -> strictly serial version numbers `v2, v3, v4` or clean retry without duplicate `(document_id, version_number)` failure.
   - Concurrent `POST /api/coding-lab/assignments/:id/submit` -> rate limited / bounded without exhausting Prisma connections.
6. **Mandatory Regression Suite (Existing 20 Vitest Files):**
   - `auth*.test.ts`, `onboarding.test.ts`, `portal-auth.test.ts`, `rbac.test.ts`, `secure-data.test.ts`, `faculty-*.test.ts`, `student-*.test.ts`, `hod-*.test.ts`, `learning-content-analytics.test.ts`, `college-admin-rag-vault.test.ts` MUST all stay 100% green on every PR.

### 1.2 Frontend Component & E2E Tests `[PROPOSED]`
- **Phase 1 (Lightweight CI):** Keep `tsc -b` + `oxlint` + `vite build` mandatory; add `@testing-library/react` + `vitest` (`jsdom`) for critical pure/state components (`copilotSlice`, `codingLabSlice` test redaction UI, `BlueprintConfigurator` sum validation, `InteractiveTimetableGrid` conflict highlight).
- **Phase 2 (Staging E2E with Playwright against synthetic seeded data):**
  1. Student Copilot chat + Tamil/Tanglish query + citation verification + study plan view.
  2. Student opens Coding Assignment, runs code with custom stdin, submits, sees pass/fail counts without hidden test input leakage.
  3. Faculty authors Blueprint -> AI generates Paper -> HOD approves -> Admin exports PDF.
  4. HOD runs Timetable Optimizer -> tweaks unlocked slot -> resolves conflict -> publishes -> Student/Faculty portals immediately reflect updated schedule.
  5. Student/Faculty creates Research Project -> fetches real DOI via Crossref mock -> uploads v1 & v2 document -> Faculty reviews milestone.

### 1.3 Synthetic Load Testing (Staging Only!)
- **NEVER run load tests against production `vercel.app` or live Supabase!**
- Use `k6` or a `tsx` script targeting local Express + staging PostgreSQL + mocked Groq/Judge0:
  - Scenario A: 100 virtual users hitting Copilot chat + Coding status polling for 5 min (verify connection count stays bounded and rate limiters return structured `429`).
  - Scenario B: 500 concurrent requests to cached timetable/dashboard endpoints verifying `MemoryCache.getOrSet` coalescing.

---

## 2. CI/CD Pipeline Gates (`.github/workflows/ci.yml`) `[PROPOSED]`

Trigger on `pull_request` to `develop` or `main` and `push` to `develop`/`main`:
1. **Job 1 (`backend-verify`):** `npm ci` -> `npx prisma validate` -> `npx prisma generate` -> `npx tsc --noEmit` -> `npm test` (Vitest).
2. **Job 2 (`frontend-verify`):** `npm ci` -> `npx tsc -b` -> `npm run lint` (`oxlint --deny-warnings` target for *new* files) -> `npm run build` + bundle-size check (warn if initial entry chunk `index-*.js` exceeds `600 kB`).
3. **Job 3 (`security-static-scan`):** Regex check banning new hardcoded secret literals (`gsk_`, `eyJhbGci`, `AIzaSy`) and requiring `ENABLE ROW LEVEL SECURITY` in any new `.sql` migration file.

---

## 3. Production Deployment & Rollback Playbook `[PROPOSED]`

### 3.1 Infrastructure Prerequisites
- **Vercel (`develop` preview -> `main` prod):** Configure env vars (`GROQ_API_KEY`, `QDRANT_URL`, `QDRANT_API_KEY`, `JUDGE0_API_URL`, `JUDGE0_API_KEY`, feature flags `FEATURE_*=false` initially). Note Vercel Serverless timeout limits (`10s` Hobby / `60s` Pro) — Coding Lab execution (`Judge0`) MUST run on an external container VM/VPS (`t3.medium` / `4 vCPU, 8 GB RAM` Docker host with `isolate`), and Timetable Solver defaults to `< 12s` synchronous or `202` async polling if needed.
- **Database Migration Step:** Before enabling feature flags in production, run `npx prisma migrate deploy` against Supabase Direct URL (`:5432`, NOT `:6543` pooler!) followed by verifying `pg_policies` RLS via `examine_rls.ts`.

### 3.2 Zero-Downtime Feature-Flagged Rollout & Rollback
1. **Deploy Migrations First** (additive tables only; zero destructive column drops).
2. **Deploy Backend & Frontend with Feature Flags `false`:** Existing LMS functionality continues untouched.
3. **Enable Sequentially in Staging -> Production:** `TIMETABLE` -> `RESEARCH` -> `EXAM_STUDIO` -> `CODING_LAB` -> `COPILOT`.
4. **Instant Rollback:** Toggle `FEATURE_<MODULE>_ENABLED=false` (backend `404`/`503` + hidden frontend route/nav) in Vercel env vars and redeploy instant alias if a bug emerges; run feature-specific `DROP TABLE` rollback SQL only if unrecoverable schema failure occurs prior to user data creation.
