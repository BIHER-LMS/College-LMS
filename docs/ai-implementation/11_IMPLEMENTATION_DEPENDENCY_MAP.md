# 11 — Team Allocation, Conflict Prevention & Implementation Dependency Map

**Coordinator:** Team Lead — Amirthavarsshan (`develop`)  
**Feature Engineers:** Varun, Harini, Faisal, Logeshwari, Adhithi  

---

## 1. Team Allocation & Branch Strategy `[VERIFIED + PROPOSED]`

- **Verified Baseline (`2026-12-07`):** Only `main` and legacy `feature/*`/`fix/*` branches exist (`git branch -a`). **Neither `develop` nor the 5 target branches exist yet.**
- **Branch Creation Sequence (Performed by Amirthavarsshan after planning phase):**
  1. Create `develop` from `main`.
  2. Land `FOUNDATION-001`..`FOUNDATION-008` on `develop` first (or Stage 1 blockers `FOUNDATION-001..005, 007` first).
  3. All 5 developers cut their branches from `develop`:
     - **Varun:** `feature/ai-academic-copilot`
     - **Harini:** `feature/ai-coding-lab`
     - **Faisal:** `feature/ai-exam-studio`
     - **Logeshwari:** `feature/timetable-optimizer`
     - **Adhithi:** `feature/research-workspace`
  4. **Workflow Rule:** Daily `git fetch origin && git rebase origin/develop`. PRs merge into `develop` (never directly to `main`). Only full CI-verified releases merge `develop` -> `main`.

---

## 2. File Ownership & Merge Conflict Prevention Matrix `[VERIFIED + PROPOSED]`

| File / Directory | Classification | Owner | Conflict Risk | Rule for the 5 Feature Developers |
| :--- | :--- | :---: | :---: | :--- |
| `backend/src/shared/**` | Shared Platform | **Amirthavarsshan** | 🔴 Critical | **DO NOT MODIFY** in feature branches; consume via imports. Request changes via PR to `develop`. |
| `backend/src/app.ts` | Root Express App | **Amirthavarsshan** | 🔴 Critical | **DO NOT EDIT.** Amirthavarsshan wires `modules/featureRoutes.ts` once in `FOUNDATION-005` + at final merge gate. |
| `backend/src/config/env.ts`, `database.ts` | Core Config | **Amirthavarsshan** | 🔴 Critical | **DO NOT MODIFY** directly; all new env keys already registered in `FOUNDATION-001`. |
| `backend/src/middleware/*` | Auth/RBAC/Tenant | **Amirthavarsshan** | 🔴 Critical | **DO NOT MODIFY.** Use `authenticateFirebaseUser` + `requireRole` + `requireTenant` / `UnifiedAuthContext`. |
| `backend/prisma/schema.prisma` & `migrations/` | Central Schema | **Amirthavarsshan** (Gatekeeper) | 🔴 Critical | Developers write feature models in `backend/prisma/fragments/<feature>.prisma.md` & test locally; **Amirthavarsshan** merges fragments in migration order `#03`–`#07`. |
| `frontend/src/App.tsx` | Root Router | **Amirthavarsshan** | 🔴 Critical | **DO NOT EDIT.** Register lazy routes inside your module's `routeManifest` export; Amirthavarsshan hooks manifests in `FOUNDATION-007`. |
| `frontend/src/store/index.ts` | Redux Root Store | **Amirthavarsshan** | 🟡 Medium | **DO NOT EDIT.** Register slices via `reducerRegistry.ts` (`FOUNDATION-007`). |
| `frontend/src/layouts/*.tsx`, `StudentLayout.tsx` | Role Sidebars | **Amirthavarsshan** | 🔴 Critical | **DO NOT EDIT.** Register nav entries via `navigationRegistry.ts` (`FOUNDATION-007`). |
| `backend/src/modules/{hod_temp,faculty,student}/*` | Existing Modules | **Existing Teams / Amirthavarsshan** | 🔴 Critical | **DO NOT MODIFY** `hod_temp/` or existing portals unless explicitly approved (only Logeshwari touches `class_timetables`/`faculty_timetables` during transactional publish + cache purge). |
| `backend/src/modules/copilot/*` & `frontend/src/modules/copilot/*` | Feature 1 | **Varun** | 🟢 Isolated | 100% owned by Varun |
| `backend/src/modules/coding-lab/*` & `frontend/src/modules/coding-lab/*` | Feature 2 | **Harini** | 🟢 Isolated | 100% owned by Harini |
| `backend/src/modules/exam-studio/*` & `frontend/src/modules/exam-studio/*` | Feature 3 | **Faisal** | 🟢 Isolated | 100% owned by Faisal |
| `backend/src/modules/timetable-optimizer/*` & `frontend/src/modules/timetable-optimizer/*` | Feature 4 | **Logeshwari** | 🟢 Isolated | 100% owned by Logeshwari |
| `backend/src/modules/research/*` & `frontend/src/modules/research/*` | Feature 5 | **Adhithi** | 🟢 Isolated | 100% owned by Adhithi |

---

## 3. Dependency Graph & Parallel Execution Order `[PROPOSED]`

```mermaid
flowchart TD
    F["Amirthavarsshan: SHARED FOUNDATION (develop)
    • FOUNDATION-001..005: Secrets purge, Auth/Upload fix, Schema baseline, AiGateway, RouteRegistry
    • FOUNDATION-006..008: httpClient, navigationRegistry, CI workflow"]

    F --> T["Logeshwari: Intelligent Timetable Optimizer
    (Independent CSP Solver; writes to timetable_generation_runs & publishes to existing class/faculty_timetables)"]
    F --> R["Adhithi: Research & Innovation Workspace
    (Independent Research/Citation/Document entities; Crossref API)"]
    F --> E["Faisal: AI Examination & Question Studio
    (Reads Subjects/Topics & LearningContent; uses AiGateway)"]
    F --> C["Harini: AI Coding Laboratory
    (Reads ClassSubjects; uses Judge0 Sandbox & AiGateway)"]
    F --> P["Varun: AI Academic Copilot
    (Reads Student Attendance, Assignments, Subjects, Timetable, Qdrant RAG; uses AiGateway)"]

    E -.->|"Optional Read-Only: Published Practice/Topic Concepts"| P
    T -.->|"Optional Read-Only: Published Schedule & Substitutions"| P
    C -.->|"Optional Read-Only: Pending Coding Lab Deadlines"| P

    T & R & E & C & P --> INT["Stage Merge Order into develop:
    1. Timetable -> 2. Research -> 3. Exam Studio -> 4. Coding Lab -> 5. Copilot"]
    INT --> REL["E2E Staging Verification -> Merge develop to main"]
```

### 3.1 Dependency Rules & Mock Contracts
- **Zero Circular Dependencies:** None of Timetable Optimizer, Research Workspace, Exam Studio, or Coding Lab depend on each other! All 4 can build and merge independently after `FOUNDATION-001..007` land on `develop`.
- **Varun's Copilot Parallelism:** Varun does NOT have to wait for Harini/Faisal/Logeshwari to merge before starting! Varun builds against existing `studentService` (attendance, timetable, assignments, subjects) and **mocked read-only adapter interfaces** (`CodingLabDeadlinePort`, `TimetableSubstitutionPort`) until Harini and Logeshwari merge to `develop`.
- **Strict Merge Sequence into `develop` (to avoid schema/migration clashes):**
  1. `develop` baseline (`Amirthavarsshan` — Migrations `#01`, `#02`)
  2. `feature/timetable-optimizer` (`Logeshwari` — Migration `#03`) — lowest external API risk, immediately upgrades core scheduling.
  3. `feature/research-workspace` (`Adhithi` — Migration `#04`) — self-contained tables + Cloudinary reuse.
  4. `feature/ai-exam-studio` (`Faisal` — Migration `#05`) — consumes `AiGatewayService` + `subjects`/`topics`.
  5. `feature/ai-coding-lab` (`Harini` — Migration `#06`) — consumes `AiGatewayService` + external Judge0 sandbox.
  6. `feature/ai-academic-copilot` (`Varun` — Migration `#07`) — merges last so live tool adapters can optionally query Coding Lab deadlines & Timetable substitutions alongside existing Student LMS tables.
