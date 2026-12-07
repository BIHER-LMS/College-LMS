# 05 — Intelligent Timetable Optimizer Implementation Plan

## 1. Executive Summary
The **Intelligent Timetable Optimizer** replaces manual, clash-prone period entry with a **deterministic constraint-programming & heuristic local-search optimization engine** for Aura Academia HODs and College Admins. It manages classroom/laboratory capacities, faculty availability & workload caps, locked timetable slots, multi-period contiguous lab blocks, conflict-highlighted manual adjustments, date-specific faculty substitutions, preview/approval version history, and **atomic transactional publishing** to the existing production `class_timetables` and `faculty_timetables` tables (with synchronized `memoryCache` purge). **LLMs are NEVER used to generate schedules**; all slot assignments satisfy deterministic hard constraints or output structured infeasibility diagnostics.

## 2. Developer Name & Assigned Git Branch
- **Owning Developer:** Logeshwari
- **Assigned Branch:** `feature/timetable-optimizer` (branched from `develop` after `FOUNDATION-001..007`)
- **Integration Target:** `develop`

## 3. Feature Objectives
1. Replace manual `class_timetables` / `faculty_timetables` double-booking risks with deterministic constraint satisfaction.
2. Separate strict **Hard Constraints** (0 overlaps, availability, required subject hours, lab contiguity, room type/capacity, valid periods, locked slots) from weighted **Soft Constraints** (balanced workload, gap minimization, consecutive-period limits, room utilization, preferred slots).
3. Maintain draft/validated/published timetable version history (`timetable_generation_runs`) without overwriting live schedules until explicitly approved.
4. Provide interactive manual drag/slot edits with real-time clash validation, alternative slot suggestions, and faculty substitutions (`faculty_substitutions`).

## 4. Complete Functional Requirements
- **FR-TT-01:** Manage physical `academic_rooms` (`LECTURE|LAB|SEMINAR`, capacity, equipment tags) scoped per `college_id`.
- **FR-TT-02:** Manage `faculty_availability` per faculty (`max_periods_per_day`, `max_periods_per_week`, `max_consecutive`, `unavailable_slots`, `preferred_slots`).
- **FR-TT-03:** Configure solver runs per `(department_id, semester_number)` allowing locked seed slots (`is_locked: true` preserved verbatim) and subject credit/lab-block rules (`ClassSubject`).
- **FR-TT-04:** Pre-flight Pigeonhole feasibility checker detects mathematical impossibilities before search and lists conflicting constraints + alternative suggestions.
- **FR-TT-05:** Deterministic CSP Backtracking (Minimum Remaining Values + Forward Checking) + Simulated Annealing / Tabu local search optimizes soft penalties within `12s` budget.
- **FR-TT-06:** Interactive Grid Editor displays generated run slots (`DRAFT`/`VALIDATED`), validates manual swaps in real time via `/validate-slot`, and suggests top-3 valid alternative slots.
- **FR-TT-07:** HOD / Admin approves & publishes a validated run (`POST .../publish`), atomically updating `timetable_generation_runs` -> `PUBLISHED` (marking prior run `SUPERSEDED`), and regenerating `class_timetables` & `faculty_timetables` inside a single `prisma.$transaction`, followed by `memoryCache` invalidation.
- **FR-TT-08:** Faculty Substitutions manager (`POST /api/timetable-optimizer/substitutions`) suggests qualified free faculty when someone is absent or on approved `student_leaves`/faculty leave and checks zero clash on that date/period.

## 5. Non-Functional Requirements
- **Correctness:** 100% hard-constraint compliance enforced both in solver AND database unique constraints (`(run_id, faculty_uid, day_of_week, period_number)` & `(run_id, room_id, day_of_week, period_number)`).
- **Latency (`[PROPOSED]`):** Solver run `<= 2,500ms` p50 / `<= 6,500ms` p95 for standard department (`<= 12` classes, `30` faculty), hard deadline `< 12,000ms` inside Vercel serverless limit; UI slot conflict check `< 80ms`.
- **Zero Disruption:** Never drops or modifies live `class_timetables` / `faculty_timetables` until `publish` succeeds atomically.

## 6. Existing Codebase Investigation `[VERIFIED]`
- **Existing Timetable Tables (Raw SQL in `init_faculty_tables.ts`):**
  - `class_timetables(id, class_id, day_of_week VARCHAR(50), period VARCHAR(50), start_time, end_time, subject_name, subject_code, faculty_name, room)` — **no FKs, no uniqueness on `(class_id, day_of_week, period)`**.
  - `faculty_timetables(id, faculty_uid, day_of_week VARCHAR(50), period VARCHAR(50), start_time, end_time, class_id, class_name, subject_id, subject_name, room)` — **no FKs, no uniqueness on `(faculty_uid, day_of_week, period)`**.
- **Existing Cache Keys (`faculty.repository.ts`, `student.repository.ts`):**
  - `faculty_timetable:{uid}` (`30s`), `faculty_class_timetable:{classId}` (`30s`), `class_timetable:{classId}` (`60s`), `today_reminders:{uid}:{date}` (`30s`).
- **Existing Mutators (`faculty.repository.ts`):**
  - `saveTimetableSlot`, `bulkSaveTimetable` (deletes & inserts `faculty_timetables` outside a `$transaction`!), `saveClassTimetableSlot`, `bulkSaveClassTimetable` (also broadcasts `aura_timetable_sync` `BroadcastChannel` on frontend).
  - `facultyBackendToolService.ts` maps `DAY_NAME_TO_NUMBER` (`1`..`7`) and parses `period` strings (`"Period 1"` -> `1`).
- **Existing Academic Entities:** `classes` (`batch->program->department_id`), `class_subjects` (`class_id, subject_id, faculty_uid`), `subjects` (`credits`, `semester_number`), `authed_users`, `attendance_sessions` (references `class_id, date, period`).

## 7. Existing Function and Dependency Inventory `[VERIFIED]`
| Existing Symbol | File Path | Integration Plan |
| :--- | :--- | :--- |
| `prisma.class`, `prisma.classSubject`, `prisma.subject`, `prisma.authedUser` | `backend/src/config/database.ts` | **REUSE** to load class sizes, subject credits, and faculty mappings |
| `class_timetables`, `faculty_timetables` | `backend/src/scripts/init_faculty_tables.ts` | **WRITE TARGET** solely inside atomic `publishRun` transaction (mapping `day_of_week` `"Monday"`..`"Friday"`, `period` `"1"`..`"7"`) |
| `memoryCache.del` / `delPattern` | `backend/src/lib/cache.ts` | **MUST CALL** after `publishRun` commits to purge `faculty_timetable:*`, `class_timetable:*`, `faculty_class_timetable:*`, `today_reminders:*` |
| `BroadcastChannel('aura_timetable_sync')` | `frontend/src/modules/faculty/api/facultyApi.ts` | **REUSE** post-publish browser notification so open faculty tabs refresh |

## 8. User Roles and Permission Matrix
| Capability | `STUDENT` | `FACULTY` | `HOD` | `COLLEGE_ADMIN` |
| :--- | :---: | :---: | :---: | :---: |
| Manage `academic_rooms` | ❌ | ❌ | ✅ Own dept/view college | ✅ All college rooms |
| Set own `faculty_availability` preferences | ❌ | ✅ Own preferences | ✅ Any dept faculty | ✅ Any college faculty |
| Create/Run/Edit/Publish Optimizer Runs | ❌ **403** | ❌ **403** | ✅ Own `department_id` | ✅ College-wide / cross-dept |
| Create/View `faculty_substitutions` | ❌ | ✅ View own substitutions | ✅ Assign/approve dept | ✅ Assign/approve college |
| View Published Timetable | ✅ Own class (`studentApi`) | ✅ Own (`facultyApi`) | ✅ Dept classes | ✅ College |

## 9. Recommended Technology Stack With Justification
- **Solver Technology Evaluation (`OR-Tools CP-SAT` vs Pure TypeScript CSP+Local Search) `[PROPOSED]`:**
  - *Option A (Google OR-Tools CP-SAT via Python microservice):* Optimal for massive university-wide `50+` classes with complex nonlinear constraints, **but** Vercel `@vercel/node` cannot execute Python C++ `ortools` binaries cleanly, forcing an extra external Python container service + cold-start latency.
  - *Option B (Pure TypeScript MRV/Forward-Checking CSP + Simulated Annealing Optimizer — **Recommended for Aura Academia**):* Runs natively in Node.js inside Express with **0 extra servers**, deterministic `< 2–5s` execution for departmental workloads (`6–15` classes, `20–50` faculty, `35` weekly periods), full Vitest testability, and clean typed `SolverInterface` allowing future swap to an OR-Tools HTTP microservice if multi-hundred-class campus-wide scheduling is later needed.

## 10. System Architecture
HOD opens Optimizer -> Backend loads `classes`, `class_subjects`, `subjects`, `academic_rooms`, `faculty_availability`, and locked slots -> runs **Pigeonhole Pre-Flight Check** -> executes **CSP Backtracker + Soft-Penalty Local Search** (max `10s` CPU budget) -> persists `timetable_generation_runs` + normalized `timetable_version_slots` -> HOD reviews visual grid, drags unlocked slots (calling stateless `clashDetector.checkMove` + `suggestAlternatives`), adds substitutions -> clicks **Publish Version**, which atomically updates production `class_timetables` and `faculty_timetables` and invalidates `MemoryCache`.

## 11. Mermaid Architecture Diagram
```mermaid
flowchart TD
    HodUI["Timetable Optimizer Grid (HOD / Admin)"] --> API["/api/timetable-optimizer/*"]
    API --> Auth["RBAC Guard: HOD / COLLEGE_ADMIN"]
    Auth --> Svc["timetableOptimizer.service.ts"]
    
    Svc --> Loader["Load Classes, ClassSubjects, Rooms, Availability, Locked Slots (Prisma)"]
    Loader --> Preflight["1. Pigeonhole Feasibility Checker (Detects Impossible Constraints Early)"]
    Preflight -->|Infeasible| Diag["Return status=INFEASIBLE + Conflict Explanations + Alternatives"]
    Preflight -->|Feasible| CSP["2. MRV + Forward-Checking CSP Solver + Local Search"]
    
    CSP --> DraftDB[("timetable_generation_runs + timetable_version_slots")]
    DraftDB --> GridEdit["Manual Slot Swap & Alternative Finder (<80ms)"]
    GridEdit --> PublishTx["Atomic Publish Transaction (FOR UPDATE)"]
    PublishTx --> LiveTables[("class_timetables & faculty_timetables")]
    PublishTx --> Purge["memoryCache.del(class_timetable:*, faculty_timetable:*)"]
```

## 12. End-to-End User Workflows
1. **Room & Availability Setup:** Admin registers classrooms (`capacity: 60`, `LECTURE`) and Computer Labs (`capacity: 30`, `LAB`). Faculty submits unavailable morning periods (`Tuesday Period 1-2`) and `max_periods_per_day = 4`.
2. **Automated Generation & Infeasibility Recovery:** HOD locks Friday Period 5 `"Seminar"` for Class 3A, clicks **Generate Draft v3**. Suppose Class 3A needs 30 periods + Lab slots exceed available lab rooms -> Solver pre-flight immediately returns `"Infeasible: Lab-1 & Lab-2 only offer 10 afternoon 3-hr blocks/wk, but 12 lab blocks required"` with suggestions (`Enable morning lab blocks` or `Add Lab-3`). HOD enables morning lab blocks -> Solver produces v3 (`0` hard clashes, `94.5%` soft score).
3. **Preview, Compare, Approve & Publish:** HOD inspects teacher workload bar chart, checks diff vs currently published v2, clicks **Publish v3**. Production `class_timetables` & `faculty_timetables` update atomically; v2 transitions to `SUPERSEDED` for rollback audit.
4. **Day-of Substitution:** Dr. Arun applies for leave; HOD opens Substitutions -> clicks Period 3 CS304 -> sees ranked list of free CSE faculty sorted by lowest weekly load -> assigns Dr. Meena.

## 13. Backend Architecture
```
backend/src/modules/timetable-optimizer/
├── timetableOptimizer.routes.ts
├── timetableOptimizer.controller.ts
├── timetableOptimizer.service.ts
├── timetableOptimizer.repository.ts
├── timetableOptimizer.validation.ts
└── engine/
    ├── feasibilityChecker.ts        # Pre-flight capacity, teacher hour cap, locked-slot collision checks
    ├── cspSolver.ts                 # MRV variable ordering, AC-3 forward checking, lab contiguity
    ├── softOptimizer.ts             # Simulated annealing / swap hill-climber for gaps & workload balance
    ├── clashDetector.ts             # Real-time slot move validator + top-K alternative slot generator
    └── publisher.ts                 # Atomic $transaction sync to class_timetables & faculty_timetables + cache purge
```

## 14. Frontend Architecture
```
frontend/src/modules/timetable-optimizer/
├── index.ts
├── pages/
│   ├── OptimizerDashboardPage.tsx   # Run history, version list, feasibility summary
│   ├── ScheduleWorkbenchPage.tsx    # Interactive Days x Periods grid + side conflict inspector
│   ├── RoomsAndAvailabilityPage.tsx # Room inventory & faculty constraint matrix
│   └── SubstitutionsPage.tsx        # Daily substitution finder & assignment
├── components/
│   ├── InteractiveTimetableGrid.tsx # Click-to-swap / drag slots with live red/green conflict glow
│   ├── AlternativeSlotsDrawer.tsx   # Displays conflict-free swap options
│   ├── FeasibilityErrorModal.tsx    # Actionable explanation when constraints conflict
│   ├── WorkloadBalanceChart.tsx     # Periods per faculty & room utilization bars
│   └── VersionDiffModal.tsx         # Compare Draft vs Currently Published before commit
├── store/
│   └── timetableOptimizerSlice.ts
└── services/
    └── timetableOptimizerApi.ts
```

## 15. Database Schema and Relationships `[PROPOSED]`
Migration `#03` (compiled by Amirthavarsshan — **first feature migration after baseline!**):
- **`academic_rooms`:** `id UUID PK`, `college_id TEXT FK -> colleges(id)`, `department_id UUID? FK -> departments(id)`, `room_code VARCHAR(40)`, `building VARCHAR(100)`, `room_type VARCHAR(20)`, `capacity INT`, `equipment_tags TEXT[]`, `is_active BOOLEAN DEFAULT true`, timestamps; `UNIQUE(college_id, room_code)`.
- **`faculty_availability`:** `id UUID PK`, `college_id TEXT FK`, `department_id UUID FK`, `faculty_uid TEXT FK -> authed_users(uid) ON UPDATE CASCADE`, `max_periods_per_day INT DEFAULT 4`, `max_periods_per_week INT DEFAULT 18`, `max_consecutive INT DEFAULT 2`, `unavailable_slots JSONB`, `preferred_slots JSONB`, timestamps; `UNIQUE(college_id, faculty_uid)`.
- **`timetable_generation_runs`:** `id UUID PK`, `college_id TEXT FK`, `department_id UUID FK`, `academic_year_id UUID? FK`, `semester_number INT`, `version_number INT`, `status VARCHAR(24)` (`DRAFT|INFEASIBLE|VALIDATED|PUBLISHED|SUPERSEDED`), `fitness_score DOUBLE PRECISION?`, `hard_conflict_count INT DEFAULT 0`, `soft_penalty_score INT DEFAULT 0`, `conflict_diagnostics JSONB?`, `solver_config JSONB`, `created_by_uid TEXT`, `approved_by_uid TEXT?`, `published_at TIMESTAMPTZ?`, timestamps; `UNIQUE(department_id, semester_number, version_number)`.
- **`timetable_version_slots`:** `id UUID PK`, `run_id UUID FK -> timetable_generation_runs(id) ON DELETE CASCADE`, `class_id UUID FK`, `class_subject_id UUID FK`, `subject_id UUID FK`, `faculty_uid TEXT FK`, `room_id UUID FK -> academic_rooms(id)`, `day_of_week INT CHECK(day_of_week BETWEEN 1 AND 7)`, `period_number INT CHECK(period_number BETWEEN 1 AND 12)`, `is_locked BOOLEAN DEFAULT false`, `is_lab_block BOOLEAN DEFAULT false`.
  - **DB-Level Hard Constraints:** `UNIQUE(run_id, class_id, day_of_week, period_number)`, `UNIQUE(run_id, faculty_uid, day_of_week, period_number)`, `UNIQUE(run_id, room_id, day_of_week, period_number)`.
- **`faculty_substitutions`:** `id UUID PK`, `college_id TEXT FK`, `department_id UUID FK`, `class_id UUID FK`, `subject_id UUID FK`, `substitution_date DATE`, `period_number INT`, `absent_faculty_uid TEXT`, `substitute_faculty_uid TEXT`, `status VARCHAR(20) DEFAULT 'ASSIGNED'`, `created_by_uid TEXT`, timestamps; `UNIQUE(class_id, substitution_date, period_number)`.

## 16. Indexing Requirements
- Unique indexes on `(run_id, class_id, day_of_week, period_number)`, `(run_id, faculty_uid, day_of_week, period_number)`, and `(run_id, room_id, day_of_week, period_number)` enforce hard non-overlap guarantees directly inside PostgreSQL!
- `CREATE INDEX idx_tt_runs_dept_sem ON timetable_generation_runs(college_id, department_id, semester_number, version_number DESC);`
- `CREATE INDEX idx_fac_sub_date ON faculty_substitutions(college_id, substitution_date, substitute_faculty_uid);`

## 17. Optimized Query Patterns
- **Single-Pass Data Loader:** Fetch classes, `class_subjects` (joined with `subjects` + `authed_users`), `academic_rooms`, and `faculty_availability` in 4 parallel Prisma queries (`Promise.all`) prior to running in-memory CSP solver.
- **Batch Slot Persist:** Use single `prisma.timetableVersionSlot.createMany({ data: slots })` (1 SQL `INSERT` instead of 180 loop queries!).
- **Atomic Publish Transaction:** `prisma.$transaction`: lock `timetable_generation_runs` (`FOR UPDATE`), verify `hard_conflict_count === 0`, update prior `PUBLISHED` run to `SUPERSEDED`, update target run to `PUBLISHED`, `DELETE` affected `class_id` rows from `class_timetables` & affected `faculty_uid` rows from `faculty_timetables`, batch multi-row insert, commit -> synchronously call `memoryCache.del(...)`!

## 18. API Endpoint Specifications (`MOUNTED UNDER /api/timetable-optimizer`)
- `GET / POST / PATCH /api/timetable-optimizer/rooms`
- `GET / PUT /api/timetable-optimizer/availability` & `/availability/:facultyUid`
- `POST /api/timetable-optimizer/runs` (`HOD` / `COLLEGE_ADMIN`, `5 req/min`, runs pre-flight + solver)
- `GET /api/timetable-optimizer/runs` & `GET /api/timetable-optimizer/runs/:runId`
- `POST /api/timetable-optimizer/runs/:runId/validate-move` & `PATCH /runs/:runId/slots/:slotId` (updates slot + toggle lock + recalculates fitness/conflicts)
- `GET /api/timetable-optimizer/runs/:runId/alternatives?slotId=...` (suggests valid swap slots)
- `POST /api/timetable-optimizer/runs/:runId/publish` (atomic live write + cache purge + `createAuditLog`)
- `POST /api/timetable-optimizer/runs/:runId/rollback` (re-publishes a prior `SUPERSEDED` version!)
- `GET / POST / DELETE /api/timetable-optimizer/substitutions`

## 19. Request and Response Contracts
```typescript
export const createTimetableRunSchema = z.object({
  departmentId: z.string().uuid(),
  semesterNumber: z.number().int().min(1).max(12),
  workingDays: z.number().int().min(5).max(6).default(5),
  periodsPerDay: z.number().int().min(5).max(10).default(7),
  labBlockLength: z.number().int().min(2).max(4).default(3),
  lockedSlots: z.array(z.object({
    classId: z.string().uuid(),
    subjectId: z.string().uuid(),
    facultyUid: z.string().min(1),
    roomId: z.string().uuid(),
    dayOfWeek: z.number().int().min(1).max(7),
    periodNumber: z.number().int().min(1).max(12),
  })).default([]),
  softWeights: z.object({
    minimizeGaps: z.number().min(0).max(10).default(5),
    balanceDailyLoad: z.number().min(0).max(10).default(4),
    respectPreferredSlots: z.number().min(0).max(10).default(3),
  }).optional(),
}).strict();
```

## 20. AI Architecture
- **Deterministic First Rule:** **NO LLM** assigns slots, checks room conflicts, or approves timetables! All scheduling relies 100% on `feasibilityChecker.ts` + `cspSolver.ts` + `clashDetector.ts` + PostgreSQL unique constraints.
- (Optional Phase 2 enhancement: pass structured `conflict_diagnostics` JSON to `AiGatewayService` purely to phrase a human-friendly email/explanation, never altering schedule state).

## 21. Caching Strategy
- Cache `tt:rooms:{collegeId}:{deptId}` (`120s`), invalidated on room/availability edits and immediately prior to solver run.
- **Crucial Cross-Module Cache Invalidation:** `publisher.ts` MUST delete `class_timetable:{classId}`, `faculty_timetable:{uid}`, `faculty_class_timetable:{classId}`, and `today_reminders:{uid}:*` for every touched class & faculty UID upon commit.

## 22. Security Architecture
- Strict `requireRole('HOD', 'COLLEGE_ADMIN')` on run creation, editing, publishing, and substitutions (`FACULTY` limited to own availability preferences; `STUDENT` gets `403`).
- Verify `departmentId` belongs to `req.user.collegeId`, and HOD's own `department_id` matches `departmentId`.
- **Overwrite Protection:** Published `class_timetables` and `faculty_timetables` cannot be overwritten if `hard_conflict_count > 0` or `status === 'INFEASIBLE'`; previous version remains recoverable as `SUPERSEDED` for 1-click rollback.

## 23. Comprehensive Edge Case Registry
- **Locked Slots Conflict:** Two locked seed slots share a faculty/room -> `feasibilityChecker` catches immediately before backtracking and returns exact `422 INFEASIBLE` diagnostic.
- **Faculty Without Assigned `faculty_uid` on `class_subjects`:** `ClassSubject.faculty_uid` is nullable in `schema.prisma` `[VERIFIED]`! Pre-flight flags unassigned subjects cleanly (`"Assign faculty to CS305 before scheduling"`) instead of throwing null pointer error.
- **Legacy `faculty.repository.ts` Concurrent Manual Edit:** While HOD prepares a `DRAFT` run, faculty manually saves a slot in `FacultyTimetablePage`. Mitigation: `publish` transaction logs version checksum, warns in `VersionDiffModal`, and atomically owns the canonical department schedule once published; recommend warning faculty UI when an optimizer-managed timetable is active.
- **Solver Time Budget Exceeded (`> 10s`):** Soft local search stops cleanly at `8.5s` deadline and saves best valid conflict-free solution found so far.

## 24. Failure Recovery Mechanisms
- Atomic rollback on `publish` SQL error preserves live `class_timetables`/`faculty_timetables`.
- `POST .../rollback` re-commits any `SUPERSEDED` version cleanly in < 500ms if HOD spots an operational issue post-publish.

## 25. Exact File Creation and Modification Plan
- **Create (Logeshwari-owned):** `backend/src/modules/timetable-optimizer/*`, `backend/prisma/fragments/timetableOptimizer.prisma.md`, `frontend/src/modules/timetable-optimizer/*`, `backend/tests/timetable-optimizer-*.test.ts`.
- **Read/Write Boundary:** Only `publisher.ts` writes to existing `class_timetables` & `faculty_timetables` inside a `$transaction` and calls `memoryCache.del(...)`. Do NOT modify `faculty.repository.ts`, `student.repository.ts`, or `hod_temp/*`.

## 26. Shared Dependencies
- **Hard Blockers:** `FOUNDATION-003` (baseline schema), `FOUNDATION-005`, `FOUNDATION-006`, `FOUNDATION-007`. Zero dependency on `AiGatewayService` or external Judge0! (Logeshwari can start immediately after Foundation schema!)

## 27. Step-by-Step Micro-Task Implementation Phases
- **`TIMETABLE-001` (Schema & Validation):** Author `timetableOptimizer.prisma.md` (with DB unique hard-constraint indexes!) & `timetableOptimizer.validation.ts`.
- **`TIMETABLE-002` (Feasibility Checker & CSP Solver):** Build `feasibilityChecker.ts`, `cspSolver.ts` (lab contiguity, teacher/room/class/availability checks, locked slots), and `softOptimizer.ts`. *Tests:* `timetable-solver.test.ts` testing 12-class solve (`0` hard clashes), locked slots, and infeasible Pigeonhole detection.
- **`TIMETABLE-003` (Real-Time Clash Detector & Alternatives Engine):** Build `clashDetector.ts` for slot move validation + top-3 swap suggestions + daily `faculty_substitutions`.
- **`TIMETABLE-004` (Repository & Atomic Publisher):** Build `timetableOptimizer.repository.ts` & `publisher.ts` (`$transaction` writing `class_timetables`/`faculty_timetables` + `memoryCache` purge + rollback). *Tests:* Atomic rollback on simulated failure + cache key deletion verification.
- **`TIMETABLE-005` (Controller & Routes):** Create `timetableOptimizer.controller.ts` & `timetableOptimizer.routes.ts`.
- **`TIMETABLE-006` (Frontend Rooms, Availability & Dashboard):** Build `RoomsAndAvailabilityPage.tsx`, `OptimizerDashboardPage.tsx`, `FeasibilityErrorModal.tsx`, `timetableOptimizerSlice.ts`.
- **`TIMETABLE-007` (Interactive Grid, Alternatives, Diff & Substitutions UI):** Build `ScheduleWorkbenchPage.tsx`, `InteractiveTimetableGrid.tsx`, `VersionDiffModal.tsx`, `SubstitutionsPage.tsx`.

## 28. Testing Strategy
- Solver stress/property tests (`0` overlaps across 20 randomized seeds), Pigeonhole infeasibility tests, transaction rollback tests, RBAC/tenant `supertest` suite (`STUDENT` & cross-dept HOD -> `403`), cache purge tests.

## 29. Performance Benchmarks & Acceptance Targets
- Solve `<= 12` classes x `30` faculty in `<= 2,500ms` p50 / `<= 6,500ms` p95 (hard cutoff `10s`); UI clash check `< 80ms`; single `createMany` insert (`1` round trip).

## 30. Deployment Requirements
- Runs 100% inside Node.js Express (`@vercel/node`, `maxDuration` within Vercel limits because solver budget capped `< 10s`); zero extra VM/Python services required in Phase 1.

## 31. Rollback Strategy
- `FEATURE_TIMETABLE_OPT_ENABLED=false` disables UI/API; any published timetable can instantaneously revert to prior `SUPERSEDED` version via `publisher.ts` rollback or `faculty` bulk editor.

## 32. Known Risks and Blockers
- Nullable `ClassSubject.faculty_uid` or missing room records in existing colleges -> handled gracefully by pre-flight `feasibilityChecker.ts` guiding the HOD before solver starts.

## 33. Definition of Done
`TIMETABLE-001..007` complete, zero hard overlaps proved by property tests + DB unique indexes, atomic publish & rollback tested, `memoryCache` invalidation verified, CI green.

## 34. Developer Implementation Checklist
- [ ] Zero LLM dependency in solver path
- [ ] `UNIQUE(run_id, faculty_uid, day_of_week, period_number)` & room/class uniques verified
- [ ] Atomic `$transaction` + cache purge verified on publish & rollback
- [ ] Nullable `faculty_uid` / empty rooms handled cleanly

## 35. Pull Request Acceptance Checklist
- [ ] Migration SQL reviewed (#03 — first feature migration!) with RLS deny policies
- [ ] Solver benchmark confirms `< 6.5s` on 12-class synthetic dataset
- [ ] Existing student/faculty timetable routes remain unbroken

## 36. Explicit List of Files and Modules That Must Not Be Modified
- `backend/src/modules/faculty/faculty.repository.ts`, `backend/src/modules/student/student.repository.ts`, `backend/src/modules/hod_temp/**`
- `backend/src/app.ts`, `backend/prisma/schema.prisma`, `frontend/src/App.tsx`, `frontend/src/layouts/*`
