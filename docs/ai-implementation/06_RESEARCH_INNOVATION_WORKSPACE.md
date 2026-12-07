# 06 — Research & Innovation Workspace Implementation Plan

## 1. Executive Summary
The **Research & Innovation Workspace** establishes a collaborative academic research hub inside Aura Academia where students form project teams, pair with faculty mentors, manage proposals and milestones, maintain versioned document repositories (via Cloudinary + SHA-256 checksums), draft collaborative Markdown research notes, track genuine bibliographic references verified exclusively via **Crossref** and **OpenAlex** REST APIs (**zero fabricated DOIs, authors, or findings**), and leverage `AiGatewayService` strictly for summarizing uploaded/verified text, brainstorming research directions (clearly flagged as exploratory suggestions), and structuring presentation outlines.

## 2. Developer Name & Assigned Git Branch
- **Owning Developer:** Adhithi
- **Assigned Branch:** `feature/research-workspace` (branched from `develop` after `FOUNDATION-001..007`)
- **Integration Target:** `develop`

## 3. Feature Objectives
1. Support end-to-end student/faculty research lifecycle: proposal -> team formation -> mentorship -> milestones -> submissions -> faculty feedback -> presentation prep.
2. Provide project-level RBAC (`OWNER`, `CO_AUTHOR`, `MENTOR`, `REVIEWER`) preventing unauthorized edits or peer plagiarism across teams.
3. Enforce immutable document versioning (`research_document_versions`) with cryptographic integrity (`sha256_checksum`).
4. Ensure bibliographic rigor: integrate live Crossref/OpenAlex metadata resolvers (`citationVerifier.ts`) so every indexed citation is traceable to a verified external URL/DOI or explicitly marked `MANUAL_VERIFIED` user-entered source.

## 4. Complete Functional Requirements
- **FR-RES-01:** Create research/capstone projects (`research_projects`) linked to `college_id` + `department_id`, invite peers (`research_project_members`), and assign/request faculty `MENTOR`.
- **FR-RES-02:** Track structured milestones (`PROPOSAL`, `LITERATURE_REVIEW`, `PROTOTYPE`, `FINAL_SUBMISSION`, `PRESENTATION`) with due dates, submission links, and faculty mentor feedback.
- **FR-RES-03:** Upload project documents (`PROPOSAL|MANUSCRIPT|PRESENTATION|DATASET`) via existing Cloudinary pipeline (`StorageService`), creating monotonic versions (`v1, v2...`) with `sha256_checksum` and changelogs.
- **FR-RES-04:** Verified Citation Manager: lookup DOI/title via **Crossref (`api.crossref.org`)** or **OpenAlex (`api.openalex.org`)** REST APIs, extract real authors/venue/year/BibTeX, and save `verified_metadata` snapshot. **AI MUST NEVER synthesize citations or DOIs.**
- **FR-RES-05:** AI Literature Review & Summarization Assistant (`AiGatewayService`): summarizes user-uploaded document text / verified abstract, generates research methodology brainstorms, and outlines slide decks for defense presentations—explicitly tagging outputs as AI-assisted drafts.
- **FR-RES-06:** Collaborative Markdown Research Notes (`research_notes`) rendered with `MarkdownViewer.tsx` + project version/activity timeline.
- **FR-RES-07:** HOD / Department dashboard view of active projects, milestone completion rates, and mentor load.

## 5. Non-Functional Requirements
- **Academic Integrity:** Zero fabricated citations; clear separation between verified metadata (`CROSSREF`/`OPENALEX`) and AI-generated summaries/ideas.
- **File Security & Quotas:** Max upload `25 MB` per document version (via existing `uploadContentMemory` / Multer), strict MIME + extension allowlist (`.pdf`, `.docx`, `.pptx`, `.csv`, `.zip`, `.md`), tenant-scoped Cloudinary folders (`college_lms/${collegeId}/research/${projectId}/`).
- **Latency (`[PROPOSED]`):** Project/notes CRUD `<= 180ms` p50; Crossref/OpenAlex lookup `<= 550ms` p50 (cached `1 hr`); AI paper summarization `<= 3,000ms` p50 / `<= 6,500ms` p95.

## 6. Existing Codebase Investigation `[VERIFIED]`
- **No research, publication, patent, or citation models/routes** exist in `backend/` or `frontend/`.
- **`backend/src/services/storage.service.ts`:** `StorageService.uploadBuffer()` already handles Cloudinary streams cleanly—including the critical rule on lines 30–52 that appends extensions onto `publicId` and sets `resourceType: 'raw'` for `.ppt/.pptx/.doc/.docx/.xls/.xlsx/.zip` so Office/Google viewers do not return `400`!
- **`backend/src/middleware/upload.middleware.ts`:** `uploadContentMemory` supports up to `100 MB` buffers; can be reused or paired with a `25 MB` research multer guard.
- **`frontend/src/utils/fileDownload.ts`:** `downloadFileWithGuaranteedName()` forces clean filenames for cross-origin Cloudinary URLs.

## 7. Existing Function and Dependency Inventory `[VERIFIED]`
| Existing Symbol | File Path | Integration Plan |
| :--- | :--- | :--- |
| `storageService.uploadBuffer`, `deleteFile` | `backend/src/services/storage.service.ts` | **REUSE** directly (passing `folder: 'college_lms/${collegeId}/research/${projectId}'`!) |
| `uploadContentMemory` | `backend/src/middleware/upload.middleware.ts` | **REUSE** or clone with `25 MB` cap for research documents |
| `AiGatewayService` | `backend/src/shared/ai/aiGateway.service.ts` (`FOUNDATION-004`) | **CONSUME** for paper summarization, idea generation & presentation outline |
| `MarkdownViewer` | `frontend/src/components/MarkdownViewer.tsx` | **REUSE** for collaborative research notes & AI summaries |
| `downloadFileWithGuaranteedName` | `frontend/src/utils/fileDownload.ts` | **REUSE** for versioned manuscript downloads |

## 8. User Roles and Permission Matrix
| Capability | Project `OWNER` / `CO_AUTHOR` (Student/Faculty) | `MENTOR` (Faculty) | `REVIEWER` / Dept `HOD` | Non-Member (Same/Other College) |
| :--- | :---: | :---: | :---: | :---: |
| Read project, milestones, notes, citations, docs | ✅ | ✅ | ✅ Own `department_id` / `college_id` | ❌ **403 / 404** |
| Add/Invite Team Members or Change Ownership | ✅ `OWNER` only | ✅ Approve mentor request | ❌ | ❌ |
| Upload Document Versions, Edit Notes & Citations | ✅ (`OWNER`, `CO_AUTHOR`) | ✅ | ❌ (`REVIEWER` read + comment only) | ❌ |
| Review Milestones / Submit Faculty Feedback | ❌ | ✅ Assigned `MENTOR` | ✅ Dept `HOD` | ❌ |

## 9. Recommended Technology Stack With Justification
- **Metadata APIs:** Native `fetch()` against **Crossref REST (`https://api.crossref.org/works/{doi}`)** + **OpenAlex (`https://api.openalex.org/works`)** (both free, open scholarly APIs requiring zero paid API keys—only polite `mailto:` User-Agent header via `env.CROSSREF_MAILTO`).
- **Storage & Checksums:** Existing Cloudinary via `storageService.uploadBuffer` + Node built-in `crypto.createHash('sha256')` (zero extra deps).
- **PDF Text Extraction (for AI Summarization):** Lightweight pure-JS parser (`pdf-parse` or `unpdf` evaluated cleanly without native C++ addons on `@vercel/node`), falling back gracefully to user-pasted abstract/text if scanned image PDF lacks selectable text.

## 10. System Architecture
Author creates `research_projects` -> invites team (`research_project_members`) -> uploads documents via `uploadMemory` -> `research.service.ts` computes SHA-256, acquires `FOR UPDATE` row lock on `research_documents` to allocate monotonic `version_number`, uploads to Cloudinary, persists `research_document_versions` -> for citations, `citationVerifier.ts` queries Crossref/OpenAlex with `5s` timeout + `1 hr` `MemoryCache` and writes verified provenance JSON -> for AI literature review / slide outline, `researchAi.service.ts` passes truncated extracted text + verified citation list inside `<retrieved_document>` delimiters to `AiGatewayService`.

## 11. Mermaid Architecture Diagram
```mermaid
flowchart LR
    UI["Research Workspace SPA (Projects, Notes, Citations, Milestones)"] --> API["/api/research/*"]
    API --> Auth["Auth + Project Membership Guard (OWNER / CO_AUTHOR / MENTOR / HOD)"]
    Auth --> Svc["research.service.ts"]
    
    Svc -->|Buffer + SHA256| Cloud["storageService.uploadBuffer (Cloudinary CDN)"]
    Svc -->|FOR UPDATE Versioning| PG[("research_projects / members / milestones / documents / versions / citations / notes")]
    Svc -->|DOI / Keyword Lookup| Scholarly["Crossref & OpenAlex REST APIs (5s Timeout + 1hr Cache)"]
    Svc -->|Summarize Verified Text / Slide Outline| AIGW["AiGatewayService (Zero Citation Fabrication!)"]
```

## 12. End-to-End User Workflows
1. **Team Formation & Proposal Milestone:** Student team lead creates `"Edge-AI Crop Disease Detector"`, invites 2 classmates as `CO_AUTHOR`, selects Dr. Kavitha as `MENTOR`. Milestone #1 (`Proposal`) is submitted with `proposal_v1.pdf`. Dr. Kavitha reviews in her Mentor queue and posts structured feedback + status `APPROVED`.
2. **Verified Citation Lookup:** Student pastes DOI `10.1109/CVPR.2016.90` or searches `"ResNet Deep Residual Learning"`. Backend calls Crossref/OpenAlex, returns real metadata (`Kaiming He et al., 2016`), generates valid BibTeX, and stores `source_provider = 'CROSSREF'` + raw `verified_metadata`.
3. **Document Versioning & Presentation Outline:** Team uploads `manuscript_v2.pdf` (`sha256` recorded), then clicks **Generate Defense Presentation Outline**. `AiGatewayService` summarizes their own abstract, milestone progress, and verified citations into a 10-slide Markdown outline ready for editing.

## 13. Backend Architecture
```
backend/src/modules/research/
├── research.routes.ts
├── research.controller.ts
├── research.service.ts
├── research.repository.ts
├── research.validation.ts
└── services/
    ├── citationVerifier.ts        # Crossref + OpenAlex HTTP fetchers, BibTeX builder, 1hr cache
    ├── documentVersioner.ts       # SHA-256 + Cloudinary upload + transactional monotonic version increment
    └── researchAi.service.ts      # Summarization, idea brainstorm, slide outline (never creates DOIs!)
```

## 14. Frontend Architecture
```
frontend/src/modules/research/
├── index.ts                       # Nav entries for Student, Faculty & HOD portals + route manifest
├── pages/
│   ├── ResearchProjectsPage.tsx   # My Projects / Mentored Projects / Dept Capstone Showcase
│   ├── ProjectWorkspacePage.tsx   # Tabbed workspace: Overview | Milestones | Documents | Citations | Notes | AI Studio
│   └── CitationExplorerPage.tsx   # Verified Crossref/OpenAlex search & BibTeX exporter
├── components/
│   ├── MilestoneTimeline.tsx      # Proposal -> Review -> Final submission status cards
│   ├── DocumentVersionModal.tsx   # Upload new version + view v1..vn checksums & download
│   ├── VerifiedCitationCard.tsx   # Provenance badge (Crossref Verified / OpenAlex / Manual)
│   ├── MarkdownNotesEditor.tsx    # Split edit/preview via MarkdownViewer.tsx
│   └── ResearchAiAssistant.tsx    # Summarize PDF/Abstract / Brainstorm Questions / Slide Outline
├── store/
│   └── researchSlice.ts
└── services/
    └── researchApi.ts
```

## 15. Database Schema and Relationships `[PROPOSED]`
Migration `#04` (compiled by Amirthavarsshan):
- **`research_projects`:** `id UUID PK`, `college_id TEXT FK -> colleges(id)`, `department_id UUID FK -> departments(id)`, `owner_uid TEXT FK -> authed_users(uid) ON UPDATE CASCADE`, `mentor_faculty_uid TEXT? FK -> authed_users(uid) ON UPDATE CASCADE`, `title VARCHAR(255)`, `abstract TEXT`, `domain VARCHAR(100)`, `status VARCHAR(24) DEFAULT 'PROPOSAL'`, `current_version INT DEFAULT 1`, timestamps.
- **`research_project_members`:** `id UUID PK`, `project_id UUID FK -> research_projects(id) ON DELETE CASCADE`, `user_uid TEXT FK -> authed_users(uid) ON UPDATE CASCADE`, `member_role VARCHAR(20) CHECK(member_role IN ('OWNER','CO_AUTHOR','MENTOR','REVIEWER'))`, `joined_at TIMESTAMPTZ`; `UNIQUE(project_id, user_uid)`.
- **`research_milestones`:** `id UUID PK`, `project_id UUID FK -> research_projects(id) ON DELETE CASCADE`, `title VARCHAR(200)`, `description TEXT?`, `due_date DATE?`, `status VARCHAR(20) DEFAULT 'PENDING'`, `faculty_feedback TEXT?`, `completed_at TIMESTAMPTZ?`, timestamps.
- **`research_documents`:** `id UUID PK`, `project_id UUID FK -> research_projects(id) ON DELETE CASCADE`, `uploaded_by_uid TEXT`, `title VARCHAR(200)`, `doc_type VARCHAR(30)`, `current_version INT DEFAULT 1`, `retention_until DATE?`, timestamps.
- **`research_document_versions`:** `id UUID PK`, `document_id UUID FK -> research_documents(id) ON DELETE CASCADE`, `version_number INT`, `file_url TEXT`, `public_id VARCHAR(255)`, `file_size_bytes BIGINT`, `sha256_checksum CHAR(64)`, `changelog TEXT?`, `uploaded_by_uid TEXT`, `created_at TIMESTAMPTZ`; `UNIQUE(document_id, version_number)`.
- **`research_citations`:** `id UUID PK`, `project_id UUID FK -> research_projects(id) ON DELETE CASCADE`, `doi VARCHAR(150)?`, `source_provider VARCHAR(30)`, `title TEXT`, `authors JSONB`, `venue VARCHAR(255)?`, `published_year INT?`, `source_url TEXT?`, `verified_metadata JSONB`, `bibtex TEXT?`, `ai_summary TEXT?`, `created_at TIMESTAMPTZ`.
- **`research_notes`:** `id UUID PK`, `project_id UUID FK -> research_projects(id) ON DELETE CASCADE`, `author_uid TEXT`, `title VARCHAR(200)`, `markdown_body TEXT`, `tags TEXT[]`, timestamps.

*(Note: `app.ts:22` already patches `BigInt.prototype.toJSON`, cleanly serializing `file_size_bytes`!).*

## 16. Indexing Requirements
- `CREATE INDEX idx_research_proj_dept_status ON research_projects(college_id, department_id, status, updated_at DESC);`
- `CREATE INDEX idx_research_mem_user ON research_project_members(user_uid, project_id);`
- `CREATE INDEX idx_research_doc_proj ON research_documents(project_id, doc_type);`
- `CREATE INDEX idx_research_cit_proj ON research_citations(project_id, published_year DESC);`
- `CREATE INDEX idx_research_cit_doi ON research_citations(doi) WHERE doi IS NOT NULL;`

## 17. Optimized Query Patterns
- **Project List (`My Projects`):** Join via `research_project_members WHERE user_uid = $1` filtered by `college_id = $2`, returning summary counts via Prisma `_count` (`milestones`, `documents`, `citations`), never returning `abstract`/`markdown_body`/`verified_metadata` blobs in list endpoint!
- **Monotonic Version Upload:** Upload binary to Cloudinary **first** -> open `prisma.$transaction`: `SELECT ... FROM research_documents WHERE id = $1 FOR UPDATE` -> `version_number = doc.current_version + 1` -> `INSERT research_document_versions` + `UPDATE research_documents`. (If TX fails, best-effort `storageService.deleteFile(publicId)` cleanup—no DB locks held during slow Cloudinary upload!).

## 18. API Endpoint Specifications (`MOUNTED UNDER /api/research`)
- `GET / POST / PATCH /api/research/projects`
- `POST / DELETE /api/research/projects/:id/members` (`OWNER` or `MENTOR` only)
- `GET / POST / PATCH /api/research/projects/:id/milestones` (`MENTOR` / `HOD` reviews & grades feedback)
- `POST /api/research/projects/:id/documents` (Multer upload <= `25 MB`, creates doc + `v1`)
- `POST /api/research/documents/:docId/versions` (creates `vN+1` atomically)
- `GET /api/research/citations/lookup?doi=...&q=...` (`20 req/min`, queries Crossref/OpenAlex with `1 hr` RAM cache)
- `GET / POST / DELETE /api/research/projects/:id/citations`
- `GET / POST / PATCH /api/research/projects/:id/notes`
- `POST /api/research/projects/:id/ai/assist` (`10 req/min`, modes: `summarize_text`, `research_ideas`, `presentation_outline`)

## 19. Request and Response Contracts
```typescript
export const addVerifiedCitationSchema = z.object({
  doi: z.string().trim().max(150).optional(),
  sourceProvider: z.enum(['CROSSREF', 'OPENALEX', 'MANUAL_VERIFIED']),
  title: z.string().trim().min(3).max(500),
  authors: z.array(z.string().min(1)).min(1),
  venue: z.string().max(255).optional(),
  publishedYear: z.number().int().min(1900).max(2030).optional(),
  sourceUrl: z.string().url().optional(),
  verifiedMetadata: z.record(z.unknown()).optional(),
}).strict();
```

## 20. AI Architecture
- Consumes `AiGatewayService` (`task: 'research_summarize' | 'research_review'`).
- **Strict Anti-Fabrication Rule:** Prompts forbid generating author names, DOIs, journal stats, or empirical results. When summarizing text/abstracts or generating slide outlines, the LLM may reference **only** the project's actual `verified citations` list and user-supplied document excerpts wrapped in `<retrieved_document>`.

## 21. Caching Strategy
- Cache Crossref/OpenAlex responses globally by normalized DOI/query (`res:doi:{normDoi}`, `3600s` TTL via `MemoryCache.getOrSet` to respect Crossref polite rate limits!).
- Cache project summary metrics (`res:proj:{collegeId}:{projectId}`, `30s`), invalidated on milestone/document/member mutations.

## 22. Security Architecture
- Membership middleware `requireProjectAccess(minRole)` checks `(project.college_id === actor.collegeId)` AND either user is in `research_project_members` with permitted role (`OWNER`/`CO_AUTHOR`/`MENTOR`/`REVIEWER`) OR user is `HOD` of `project.department_id`.
- **Upload Integrity:** Validates MIME + magic/extension allowlist via `upload.middleware.ts`, forces tenant-prefixed Cloudinary folders, and tracks `sha256_checksum` for plagiarism/submission tamper verification.

## 23. Comprehensive Edge Case Registry
- **Crossref/OpenAlex API Down or Unknown DOI:** `5s` timeout catches failure cleanly and lets user fall back to `MANUAL_VERIFIED` with clear UI indicator `"Unverified External DOI — Manual Entry"` (never pretending Crossref verified it!).
- **Scanned Image PDF (Zero Extractable Text):** Summarizer detects empty text `< 50` chars and prompts user cleanly: `"PDF contains scanned images without selectable text — paste key excerpt or abstract to summarize"`.
- **Concurrent Upload of `v2` by Two Co-Authors:** `FOR UPDATE` row lock serializes version increments cleanly without `(document_id, version_number)` constraint crash.
- **Co-Author Tries to Approve Own Milestone:** Role guard blocks `OWNER`/`CO_AUTHOR` from setting `faculty_feedback` or `APPROVED` status (`403`).

## 24. Failure Recovery Mechanisms
- If PostgreSQL version insert fails after Cloudinary upload succeeds, `catch` block invokes `storageService.deleteFile(uploadRes.publicId)` to prevent orphan cloud storage leaks.

## 25. Exact File Creation and Modification Plan
- **Create (Adhithi-owned):** `backend/src/modules/research/*`, `backend/prisma/fragments/research.prisma.md`, `frontend/src/modules/research/*`, `backend/tests/research-*.test.ts`.
- **Reuse (Read-Only):** `storage.service.ts`, `upload.middleware.ts`, `MarkdownViewer.tsx`, `fileDownload.ts`, `AiGatewayService`.

## 26. Shared Dependencies
- **Hard Blockers:** `FOUNDATION-003..007`; external HTTPS outbound to `api.crossref.org` / `api.openalex.org`.

## 27. Step-by-Step Micro-Task Implementation Phases
- **`RESEARCH-001` (Schema & Validation):** Author `research.prisma.md` & `research.validation.ts`.
- **`RESEARCH-002` (Citation Verifier — Crossref/OpenAlex):** Build `citationVerifier.ts` with `5s` timeout, BibTeX formatting, and `1 hr` `MemoryCache` coalescing. *Tests:* `research-citation.test.ts` with mock Crossref `200`/`404`/timeout.
- **`RESEARCH-003` (Project Repository & Membership Guard):** Implement `research.repository.ts` enforcing `OWNER`/`CO_AUTHOR`/`MENTOR`/`REVIEWER` permissions and `college_id`. *Tests:* Non-member IDOR & mentor-only feedback RBAC tests.
- **`RESEARCH-004` (Document Versioner & Cloudinary Integration):** Implement `documentVersioner.ts` (SHA-256 + `storageService.uploadBuffer` + `FOR UPDATE` monotonic versions + cleanup on failure). *Tests:* Concurrent `Promise.all` upload test.
- **`RESEARCH-005` (AI Literature & Presentation Service):** Implement `researchAi.service.ts` via `AiGatewayService` with anti-fabrication system rules.
- **`RESEARCH-006` (Controller & Routes):** Build `research.controller.ts` & `research.routes.ts`.
- **`RESEARCH-007` (Frontend Workspace, Citations, Notes & Timeline UI):** Build `ResearchProjectsPage.tsx`, `ProjectWorkspacePage.tsx`, `CitationExplorerPage.tsx`, `DocumentVersionModal.tsx`, `MarkdownNotesEditor.tsx`, `researchSlice.ts`.

## 28. Testing Strategy
- Unit tests (`citationVerifier`, `sha256` & version increment), `supertest` project-level RBAC/IDOR matrix, concurrent version upload test, Crossref outage fallback test, AI prompt-injection/no-fake-DOI audit.

## 29. Performance Benchmarks & Acceptance Targets
- Project workspace fetch `<= 220ms` p50 (`<= 4` queries); Crossref cached hit `< 10ms` / miss `<= 1,500ms` p95; chunk `<= 150 kB` gzip.

## 30. Deployment Requirements
- Set `CROSSREF_MAILTO` (optional polite header) and `FEATURE_RESEARCH_ENABLED=true`. Reuses existing Cloudinary credentials in `env.ts`.

## 31. Rollback Strategy
- Toggle `FEATURE_RESEARCH_ENABLED=false`; Cloudinary files under `college_lms/*/research/` remain isolated from `assignments`/`learning_contents`.

## 32. Known Risks and Blockers
- Scanned image PDFs without OCR layer -> mitigate cleanly in UI with abstract/text fallback rather than shipping heavy Tesseract/OCR binaries into Vercel serverless.

## 33. Definition of Done
`RESEARCH-001..007` complete, zero fabricated citations possible via Crossref/OpenAlex provenance schema, concurrent versioning atomic, membership RBAC verified, CI green.

## 34. Developer Implementation Checklist
- [ ] Reuses `storageService.uploadBuffer` (no duplicate Cloudinary config!)
- [ ] Reuses `MarkdownViewer.tsx` & `downloadFileWithGuaranteedName`
- [ ] Project-member RBAC verified on every nested endpoint
- [ ] Crossref timeout fallback cleanly marks `MANUAL_VERIFIED`

## 35. Pull Request Acceptance Checklist
- [ ] Migration SQL (#04) includes RLS deny policies on all 7 tables
- [ ] Concurrent version upload test passes in Vitest
- [ ] Full existing test regression green

## 36. Explicit List of Files and Modules That Must Not Be Modified
- `backend/src/services/storage.service.ts`, `backend/src/config/cloudinary.ts`, `backend/src/app.ts`, `backend/prisma/schema.prisma`, `frontend/src/App.tsx`, `frontend/src/layouts/*`
