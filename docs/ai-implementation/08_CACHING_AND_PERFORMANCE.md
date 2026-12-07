# 08 — Coordinated Caching, Performance Budgets & Scalability Analysis

**Maintainer:** Team Lead — Amirthavarsshan  
**Existing Infrastructure (`[VERIFIED]`):**  
- `backend/src/lib/cache.ts`: `MemoryCache` (`maxEntries = 5000`, FIFO eviction after expired pruning, single-flight `getOrSet`, bypassed in `NODE_ENV === 'test'`).  
- `vercel.json`: Region `hnd1`; immutable 1-year edge cache for `/assets/(.*)`; `s-maxage=60, stale-while-revalidate=300` on public `/api/colleges`.  
- `frontend`: Redux Toolkit (`facultySlice`, `studentSlice`, `hodSlice`) + `inFlightFacultyGets` / `inFlightStudentGets` / `secureDataApi.inFlightRequests` (`30s` client cache).  

---

## 1. Multi-Layer Caching Architecture & Redis Evaluation

### 1.1 Should We Introduce Redis Now? `[PROPOSED]`
- **Decision:** **Do NOT add managed Redis (e.g., Upstash) in Phase 1 (`100–5,000` registered users).**
  - *Justification:* Existing `MemoryCache.getOrSet` already coalesces 1,000 concurrent warm requests on a single lambda (`[VERIFIED]` in `backend/src/scripts/test_concurrency_coalesce.ts` / `PERFORMANCE_BASELINE.md`), and Vercel Hobby/Pro serverless deployments do not need extra network RTT (10–30ms per Redis call from Tokyo `hnd1` to external PoPs) for read-heavy 30–60s dashboard data.
  - *When Redis Becomes Justified:* Upgrade `AiQuotaService` / `RateLimiter` / `CodingLab` async status to Upstash Redis ONLY if: (a) daily active concurrency exceeds ~500 req/s across dozens of parallel Vercel containers causing per-lambda rate-limit drift, OR (b) Coding Lab moves to an asynchronous BullMQ worker queue.
- **Critical Serverless Constraint:** Treat `MemoryCache` as **instance-local and non-authoritative**. Never rely on `MemoryCache` alone for published Exam Paper access locks, Coding Lab submission scoring integrity, or cross-lambda timetable publish invalidation without short TTLs (`<= 30s`) or explicit DB timestamp checks.
- **Public CDN Ban:** Private academic endpoints MUST preserve `Cache-Control: private, no-cache` (or `private, no-store` for unpublished Exam Papers and Coding Lab hidden test cases). Never set `public` or `s-maxage` on tenant/user endpoints.

### 1.2 Coordinated Cache Partitioning (`backend/src/lib/cache.ts` Upgrade) `[PROPOSED]`
**Problem Found (`[VERIFIED]`):** Existing `MemoryCache` shares one flat 5,000-key `Map` (`backend/src/lib/cache.ts:14`). Large Copilot or Research payloads could evict critical `auth_user:{uid}` entries, triggering expensive Prisma lookups.  
**Solution (`FOUNDATION-005`):** Partition `MemoryCache` into weighted logical tiers or reserve `1,500` slots exclusively for `auth:*` / `context:*` keys, and cap serialized cached value size at `64 KB` per entry so heavy essays/PDFs never exhaust Vercel `1024 MB` lambda RAM.

---

## 2. Per-Feature Cache Specification Matrix `[PROPOSED]`

**Mandatory Key Format:** `{feature}:{collegeId}:{scope}:{identifier}:{versionOrDate}` (Tenant ID first where tenant-scoped to eliminate cross-tenant collision!).

| Cached Data | Owner | Location | Key Structure | Tenant / User Scope | TTL | Max Size | Eviction | Invalidation Triggers | Stale Tolerance & Stampede Behavior |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Auth & Actor Context** (`[VERIFIED]` upgraded) | Amirthavarsshan | Backend `MemoryCache` (reserved pool) | `auth_user:{firebaseUid}` / `faculty_context:{uid}` / `student_context:{uid}` | User-scoped | `45s` (`auth_user` lowered to `15s` on admin status check) | `1,500` entries | Reserved tier LRU | Approval/suspension/role update calls `del` | `<= 15–45s`; single-flight `getOrSet` prevents login storm |
| **Daily AI Token Quota Counter** | Amirthavarsshan | Backend `MemoryCache` + PG `ai_usage_logs` | `ai_quota:{collegeId}:{userUid}:{YYYY-MM-DD}` | College + User | `60s` | `1,000` entries | FIFO | Incremented atomically in RAM on completion + async DB insert | Soft tolerance (~60s drift across lambdas) |
| **Copilot Conversation List** | Varun | Frontend Redux (`copilotSlice`) + Backend RAM | `copilot:list:{collegeId}:{studentUid}:v1` | College + Student | `30s` | `500` entries | FIFO | New message, archive, or delete | Low; cleared on mutation |
| **Copilot Rag Citations** | Varun | Backend `MemoryCache` | `copilot:rag:{collegeId}:{subjectId}:{hash(normQuery)}` | College + Subject | `300s` | `300` entries | FIFO + `32KB` item cap | College Admin vault upload/delete for `collegeId` | Medium (5m); `getOrSet` coalesces repeated topic queries |
| **Coding Problem Public Detail** | Harini | Backend `MemoryCache` (never caches hidden tests!) | `coding:prob:{collegeId}:{problemId}` | College | `120s` | `300` entries | FIFO | Faculty `PATCH` problem or `POST/PATCH` test cases | Zero tolerance for hidden tests (excluded from cache DTO!) |
| **Exam Studio Question Bank Filters** | Faisal | Backend `MemoryCache` | `exam:qbank:{collegeId}:{subjectId}:p{page}` | College + Subject | `60s` | `300` entries | FIFO | Create/update/archive question | **NEVER cache unpublished `exam_papers` or `answer_key` in CDN/RAM!** Always `no-store` |
| **Active Department Rooms & Availability** | Logeshwari | Backend `MemoryCache` | `tt:rooms:{collegeId}:{deptId}` | College + Dept | `120s` | `200` entries | FIFO | Room or availability `PUT/PATCH`; run validation | **Must invalidate immediately before solver run & publish!** |
| **Published Class/Faculty Timetables** (`[VERIFIED]` + hook) | Logeshwari | Backend `MemoryCache` | `class_timetable:{classId}`, `faculty_timetable:{uid}` | Class / Faculty | `60s` | Existing pool | FIFO | Optimizer `publishRun` + manual slot edits + substitution create | Max `60s` on another lambda instance; immediate on active lambda |
| **Crossref / OpenAlex DOI Metadata** | Adhithi | Backend `MemoryCache` + PG `research_citations` | `res:doi:{normalizedDoi}` | Global bibliographic metadata | `3600s` (1 hr) | `500` entries | FIFO | Immutable scholarly DOI metadata | High; `getOrSet` coalesces duplicate DOI lookups |
| **Static Editor Bundles (Monaco/Recharts)** | Harini/Faisal | Browser HTTP Cache (`vercel.json`) | `/assets/vendor-monaco-[hash].js` | Public static JS | `1 year` (`immutable`) | Browser disk | Content hash | Lazy-loaded ONLY on `/coding-lab/*` or `/exam-studio/*` routes | Never loaded on Login/Dashboard! |

---

## 3. Performance Budgets (`p50`, `p95`, `p99`) `[PROPOSED + Baseline Provenance]`

### 3.1 Provenance Note `[VERIFIED]`
From `docs/PERFORMANCE_BASELINE.md` (`backend/src/scripts/benchmark.ts` against `https://college-lms-2026-ten.vercel.app` & `localhost:4000` in October 2026 — **historical measurements prior to this task; not re-measured now because live Supabase is offline**):
- Cold start `GET /api/student/dashboard`: `3,250ms` (cold DB `1,420ms` p50 -> `0.018ms` local warm RAM cache).
- Local `GET /api/health`: `1.55ms` p50, `2.17ms` p95 (Vercel remote baseline before cache: `303.9ms` p50, `356.2ms` p95).
- Single-flight coalescing (`test_concurrency_coalesce.ts`): 1,000 concurrent calls collapsed into 1 DB query.

### 3.2 Realistic Target SLO Budgets (Vercel `hnd1` + Supabase `ap-northeast-1`) `[PROPOSED]`
*(Separates cold starts, warm DB queries, external provider inference, and solver CPU time; rejects unrealistic `<10ms` cloud promises).*

| Workload Category | Warm p50 | Warm p95 | Warm p99 | Cold Start Ceiling | Max DB Queries / Req | Max Payload Size |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Initial Frontend SPA Shell (`/`, `/login`)** | `< 400ms` (FCP) | `< 1,200ms` | `< 1,800ms` | N/A | `0` (`/` static) | Entry chunk `<= 560 kB` raw |
| **Route Navigation (Lazy Feature Chunk)** | `< 150ms` | `< 450ms` | `< 800ms` | N/A | `0–2` | Feature chunk `<= 250 kB` (Monaco lazy) |
| **Standard Authenticated API (Cached Hit)** | `<= 60ms` | `<= 150ms` | `<= 250ms` | `<= 900ms` | `0` (Auth hit) | `<= 32 KB` |
| **Authenticated DB-Backed API (Cache Miss)** | `<= 220ms` | `<= 550ms` | `<= 900ms` | `<= 2,500ms` | `<= 4` (batched) | `<= 64 KB` paginated |
| **AI Time-to-First-Token (SSE Stream)** | `<= 650ms` | `<= 1,500ms` | `<= 2,500ms` | `<= 3,200ms` | `<= 3` (auth + ctx + log) | Streamed chunks |
| **Full AI Structured JSON Generation (Exam/Summary)** | `<= 2,800ms` | `<= 6,000ms` | `<= 9,500ms` | `<= 11,000ms` | `<= 4` | `<= 48 KB` |
| **Coding Lab Execution Queue + Judge0 Run** | `<= 1,200ms` | `<= 3,500ms` | `<= 6,000ms` | N/A (external) | `2` (fetch tests + save result) | `<= 32 KB` (`stdout/stderr` capped) |
| **Timetable Optimizer Solver (`<= 12` classes, `30` faculty)** | `<= 2,500ms` | `<= 6,500ms` | `<= 12,000ms` | `<= 14,000ms` | `3` load + `1` save | `<= 128 KB` |
| **Research DOI Lookup (Crossref Cache Miss)** | `<= 550ms` | `<= 1,600ms` | `<= 3,000ms` | N/A | `1` | `<= 16 KB` |
| **Document Text Extraction (PDF <= 10 MB)** | `<= 1,500ms` | `<= 4,000ms` | `<= 7,000ms` | `<= 8,000ms` | `2` | `<= 64 KB` extracted text |

---

## 4. Scalability Workload Scenarios (Not Capacity Guarantees) `[PROPOSED]`

**Concurrency Assumptions:** Academic peak occurs during morning login/attendance (`8:45–9:15 AM`, ~15% DAU active in a 5-minute window) and afternoon Coding Lab / Exam Prep (`~10%` DAU concurrent). Average active user sends `~3` API requests/min; AI user sends `~0.4` AI prompts/min.

| Scale Tier (Registered Users) | Assumed Peak Concurrent Users | Estimated Peak API RPS (General / AI / Sandbox) | Supabase Pooler & Connection Utilization (`connection_limit=1` per lambda) | AI Token Consumption & Cost Posture | Serverless Concurrency, Bottlenecks & Graceful Degradation |
| :--- | :---: | :---: | :--- | :--- | :--- |
| **100 Users** (Single Dept Pilot) | `15–25` | `~1–2 RPS` gen / `<0.1` AI / `<0.1` code | `< 5` concurrent PG connections; well under Supabase Free (`~60` pooler slots) | `~50k` tokens/day; fits comfortably in Groq free/dev tier | Zero contention; single Judge0 t3.small/docker host suffices |
| **1,000 Users** (1 Small College) | `100–150` | `~8–12 RPS` gen / `~0.5–1` AI / `~0.5` code | `10–25` active lambdas (`memoryCache.getOrSet` collapses duplicate class reads); fits Supabase Pro `~200` PgBouncer clients | `~500k` tokens/day (`~$0.50–$2/day` depending on Groq pricing tier) | Rate-limit AI to `15 req/min/user`; Coding Lab needs 2-worker Judge0 container |
| **5,000 Users** (Medium Campus) | `400–600` (during morning bell / lab batch) | `~30–45 RPS` gen / `~3–5` AI / `~2–4` code runs/s | **Risk Point:** 50+ concurrent Vercel lambdas opening `1` PG conn each = `50–80` PG pooler slots; MUST ensure short queries (`<100ms`) & no external HTTP inside PG transactions | `~2.5M` tokens/day; requires paid Groq tier + daily user quota (`30 prompts/day` Copilot, `15/day` Exam gen) | **Introduce Upstash Redis** if global rate limiting & Coding Lab job queue saturation (`>15` queued submissions) appear |
| **10,000 Users** (Multi-College SaaS) | `800–1,200` | `~60–90 RPS` gen / `~6–10` AI / `~5–8` code runs/s | **Mandatory Upgrade:** Dedicated Supabase Compute + PgBouncer pool >= 200 direct/1000 session clients; read replica for analytics/exam stats; move Timetable Solver & PDF export to dedicated worker service | `~5M+` tokens/day; per-college (`collegeId`) token budget & billing enforcement mandatory | Auto-degrade Copilot to local deterministic tools + cached RAG (`provider: 'fallback'`) if Groq `429` circuit opens; Coding Lab queues return `202 Accepted` with pollable job ID |
