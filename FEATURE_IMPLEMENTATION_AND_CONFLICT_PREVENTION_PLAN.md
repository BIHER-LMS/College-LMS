# College LMS – Repository Analysis & Multi-Developer Implementation Planning
**Document Type:** Architectural Blueprint & Multi-Developer Execution Strategy  
**Repository:** `College-LMS`  
**Status:** Canonical Reference Specification  
**Target Features & Dedicated Implementation Plans:**
1. **AI Academic Copilot** (`feature/ai-academic-copilot`) → [docs/plans/PLAN_1_AI_ACADEMIC_COPILOT.md](file:///c:/Users/natha.HP/OneDrive/Documents/GitHub/College-LMS/docs/plans/PLAN_1_AI_ACADEMIC_COPILOT.md)
2. **AI Coding Laboratory** (`feature/ai-coding-lab`) → [docs/plans/PLAN_2_AI_CODING_LABORATORY.md](file:///c:/Users/natha.HP/OneDrive/Documents/GitHub/College-LMS/docs/plans/PLAN_2_AI_CODING_LABORATORY.md)
3. **AI Examination & Question Paper Studio** (`feature/ai-exam-studio`) → [docs/plans/PLAN_3_AI_EXAM_STUDIO.md](file:///c:/Users/natha.HP/OneDrive/Documents/GitHub/College-LMS/docs/plans/PLAN_3_AI_EXAM_STUDIO.md)
4. **Intelligent Timetable Optimizer** (`feature/timetable-optimizer`) → [docs/plans/PLAN_4_TIMETABLE_OPTIMIZER.md](file:///c:/Users/natha.HP/OneDrive/Documents/GitHub/College-LMS/docs/plans/PLAN_4_TIMETABLE_OPTIMIZER.md)
5. **Research & Innovation Workspace** (`feature/research-workspace`) → [docs/plans/PLAN_5_RESEARCH_WORKSPACE.md](file:///c:/Users/natha.HP/OneDrive/Documents/GitHub/College-LMS/docs/plans/PLAN_5_RESEARCH_WORKSPACE.md)

---

## 1. Existing Repository Architecture Summary

### 1.1 High-Level Architectural Model
The College LMS platform is architected as a modern, decoupled client-server web application enforcing a 5-tier role-based access control (RBAC) hierarchy within a multi-tenant institutional structure:
1. **Super Admin:** Platform infrastructure, college provisioning, and system-wide telemetry.
2. **College Admin:** College-wide settings, department allocation, faculty/student onboarding approvals.
3. **HOD (Head of Department):** Departmental curriculum oversight, faculty course mapping, leaves, and analytics.
4. **Faculty:** Course content authoring, assignment management, attendance sessions, and student evaluations.
5. **Student:** Enrolled course consumption, assignment submissions, attendance tracking, leave requests, and AI tutoring.

```mermaid
flowchart TD
    Client["React 19 SPA (Vite, Tailwind v4, Redux)"]
    FireAuth["Firebase Authentication (Client SDK)"]
    
    subgraph BackendGateway["Node.js / Express 4 Backend (TypeScript)"]
        AuthMid["auth.middleware.ts (Firebase Admin + PostgreSQL AuthedUser sync)"]
        TenantMid["Tenant Validation & Context Injection (college_id)"]
        RouteRegistry["Central Router (app.ts)"]
        CacheLayer["In-Memory Cache (node-cache)"]
    end

    subgraph DataPersistence["Persistent Data Layer"]
        Prisma["Prisma ORM 5 (23 Models)"]
        RawSQL["Raw SQL Scripts / pg Pooler (Timetable, Attendance, Leaves)"]
        SupabaseDB[("Supabase PostgreSQL Database (Port 6543 / 5432)")]
        Qdrant[("Qdrant Cloud Vector DB (HOD & Student Knowledge)")]
        Cloudinary[("Cloudinary Asset CDN (PDFs, Images, Video)")]
    end

    Client -->|JWT Bearer Token| BackendGateway
    Client -->|Direct Auth Flow| FireAuth
    AuthMid --> Prisma
    RouteRegistry --> Prisma
    RouteRegistry --> RawSQL
    Prisma --> SupabaseDB
    RawSQL --> SupabaseDB
    BackendGateway -->|RAG Queries| Qdrant
    BackendGateway -->|File Uploads| Cloudinary
```

### 1.2 Technology Stack Matrix

| Layer | Technologies & Libraries | Verified Repository Source |
| :--- | :--- | :--- |
| **Frontend Core** | React `19.0.0`, React DOM `19.0.0`, Vite `6.0.5`, TypeScript `5.7.2` | [package.json](file:///c:/Users/natha.HP/OneDrive/Documents/GitHub/College-LMS/frontend/package.json) |
| **State & Navigation** | Redux Toolkit `2.5.0`, React Redux `9.2.0`, React Router DOM `7.1.1` | [store/index.ts](file:///c:/Users/natha.HP/OneDrive/Documents/GitHub/College-LMS/frontend/src/store/index.ts) |
| **Styling & UI Kit** | Tailwind CSS `^4.0.0`, `@tailwindcss/vite`, Lucide React `^0.468.0`, Framer Motion `^11.15.0` | [App.tsx](file:///c:/Users/natha.HP/OneDrive/Documents/GitHub/College-LMS/frontend/src/App.tsx) |
| **Frontend AI & Rich Text**| `react-markdown` `9.0.3`, `remark-gfm` `4.0.0`, `canvas-confetti` | [MarkdownViewer.tsx](file:///c:/Users/natha.HP/OneDrive/Documents/GitHub/College-LMS/frontend/src/components/MarkdownViewer.tsx) |
| **Backend Core** | Node.js (v20+ target), Express `4.21.2`, TypeScript `5.7.2`, `tsx` runner | [backend/package.json](file:///c:/Users/natha.HP/OneDrive/Documents/GitHub/College-LMS/backend/package.json) |
| **ORM & Database** | Prisma Client `5.22.0`, PostgreSQL (Supabase pooler on port `6543`), `pg` `8.13.1` | [schema.prisma](file:///c:/Users/natha.HP/OneDrive/Documents/GitHub/College-LMS/backend/prisma/schema.prisma) |
| **Authentication** | Firebase Admin SDK `13.0.2`, Firebase Client `11.1.0` | [auth.middleware.ts](file:///c:/Users/natha.HP/OneDrive/Documents/GitHub/College-LMS/backend/src/middleware/auth.middleware.ts) |
| **AI Inference & Vector DB**| Groq Cloud SDK `0.9.1` (`openai/gpt-oss-120b`), Qdrant Cloud Client `@qdrant/js-client-rest` | [studentAi.service.ts](file:///c:/Users/natha.HP/OneDrive/Documents/GitHub/College-LMS/backend/src/modules/student/ai/studentAi.service.ts) |
| **Media & Caching** | Cloudinary `2.5.1`, Multer `1.4.5-lts.1`, `node-cache` `5.1.2` | [upload.service.ts](file:///c:/Users/natha.HP/OneDrive/Documents/GitHub/College-LMS/backend/src/modules/upload/upload.service.ts) |

### 1.3 Tenant Isolation & Security Architecture
- **Dual-Identity Synchronization:** Client authentication is negotiated through Firebase Auth. The backend `auth.middleware.ts` intercepts requests, validates the cryptographic ID token using Firebase Admin SDK, and resolves the user identity against the internal `authed_users` and `users` PostgreSQL tables.
- **Tenant Context Enforcement:** The user's institutional partition (`college_id`) is strictly extracted from verified database records and bound to `req.user` or `req.studentContext`. Requests are strictly forbidden from passing `college_id` via request payloads.
- **Supabase Row-Level Security (RLS) Posture:** Supabase PostgreSQL maintains RLS enabled across all core tables (`academic_years`, `classes`, `subjects`, `users`, `profiles`, etc.). Client direct calls via anonymous or authenticated keys are explicitly blocked by `deny_anon_all_*` and `deny_auth_all_*` policies. All data mutations must flow through the Express backend via the service role connection pool.

---

## 2. Existing Features and Reusable Components

### 2.1 Reusable Frontend Infrastructure

```
frontend/src/
├── components/
│   ├── MarkdownViewer.tsx        # Production-grade Markdown + LaTeX + GFM renderer
│   ├── PageSkeleton.tsx          # Shimmer loading skeleton conforming to Daylight design
│   ├── EmptyState.tsx            # Unified zero-data empty state with icon & CTA triggers
│   └── DaylightModal.tsx         # Accessible modal backdrop with Esc/outside-click traps
├── utils/
│   ├── api.ts                    # Global axios/fetch wrapper with automatic JWT injection
│   ├── downloadHelper.ts         # Cross-browser safe blob and stream file downloader
│   └── youtube.ts                # Ad-free and privacy-enhanced YouTube embed URL parser
└── layouts/
    ├── FacultyLayout.tsx         # Sidebar navigation frame for Faculty role
    ├── StudentLayout.tsx         # Sidebar navigation frame for Student role
    └── HodLayout.tsx             # Sidebar navigation frame for HOD role
```

- **`MarkdownViewer.tsx`:** Standardized renderer for LLM outputs, syllabus documents, and exam problem descriptions. Pre-configured with code syntax highlighting, table borders, and sanitization.
- **Brand Tokens (Daylight System):**
  - Primary Brand Blue: `#004AC6`
  - Vibrant Accent Blue: `#2563EB`
  - Subtle Surface Tint: `#F0F4FE`
  - Neutral Dark Text: `#0F172A`
  - Slate Border: `#E2E8F0`

### 2.2 Reusable Backend Services & Toolkits

- **Database Resilience Wrapper (`executeWithDbRetry`):**
  Located in [backend/src/config/database.ts](file:///c:/Users/natha.HP/OneDrive/Documents/GitHub/College-LMS/backend/src/config/database.ts), this utility handles transient PostgreSQL connection pool drops, Supabase tenant sleep recoveries, and socket disconnections with exponential backoff (up to 3 retries).
- **Fast In-Memory Cache (`memoryCache`):**
  Located in [backend/src/utils/cache.ts](file:///c:/Users/natha.HP/OneDrive/Documents/GitHub/College-LMS/backend/src/utils/cache.ts), wrapping `node-cache` with configurable TTLs (e.g., 5-minute user role cache, 1-hour static curriculum cache).
- **Cloudinary Asset Pipeline:**
  Standardized multi-part file upload, PDF conversion, image thumbnailing, and secure URL delivery via [backend/src/modules/upload/upload.service.ts](file:///c:/Users/natha.HP/OneDrive/Documents/GitHub/College-LMS/backend/src/modules/upload/upload.service.ts).
- **AI Tool Registry & RAG Architecture:**
  - `studentAi.service.ts` & `toolRegistry.ts`: 12 deterministic tool definitions executing live DB queries (attendance percentage, assignment deadlines, subject lists) plus Qdrant vector semantic search.
  - `facultyAi.service.ts` & `toolRegistry.ts`: 19 deterministic faculty operations.
  - LLM Orchestration: Groq Client running `openai/gpt-oss-120b` with structured function calling and fallback to deterministic local templates.

---

## 3. Repository Issues and Technical Risks

Prior to introducing 5 enterprise features, the architecture exhibits 5 critical technical risks that must be isolated:

```mermaid
graph LR
    subgraph CriticalRisks["Identified Architecture & Concurrency Risks"]
        R1["1. Schema Dualism (Prisma vs Raw SQL Scripts)"]
        R2["2. Centralized Route & Layout Files (App.tsx & app.ts)"]
        R3["3. Missing Supabase RLS on Newer Tables"]
        R4["4. BigInt JSON Serialization Hazard"]
        R5["5. Multi-Instance In-Memory Cache Drift"]
    end
```

### 3.1 Detailed Technical Risk Analysis

1. **Schema Dualism (Prisma Models vs Raw SQL Tables):**
   - *Verified Fact:* Models like `User`, `Subject`, `Assignment`, `Topic`, `LearningContent` are tracked in [schema.prisma](file:///c:/Users/natha.HP/OneDrive/Documents/GitHub/College-LMS/backend/prisma/schema.prisma). However, tables such as `class_timetables`, `faculty_timetables`, `faculty_reminders`, `attendance_sessions`, `attendance_records`, and `student_leaves` were created via raw SQL scripts and queried via `prisma.$queryRawUnsafe`.
   - *Risk:* If developers independently run raw SQL scripts or execute uncontrolled `npx prisma db push`, untracked tables will collide or be dropped, breaking production parity.
2. **Centralized File Bottlenecks (Git Conflict Magnet):**
   - *Verified Fact:* Every new route currently requires modifying [backend/src/app.ts](file:///c:/Users/natha.HP/OneDrive/Documents/GitHub/College-LMS/backend/src/app.ts). Every new frontend route requires modifying [frontend/src/App.tsx](file:///c:/Users/natha.HP/OneDrive/Documents/GitHub/College-LMS/frontend/src/App.tsx). Every sidebar navigation link is hardcoded in [FacultyLayout.tsx](file:///c:/Users/natha.HP/OneDrive/Documents/GitHub/College-LMS/frontend/src/layouts/FacultyLayout.tsx), [StudentLayout.tsx](file:///c:/Users/natha.HP/OneDrive/Documents/GitHub/College-LMS/frontend/src/modules/student/components/StudentLayout.tsx), and [HodLayout.tsx](file:///c:/Users/natha.HP/OneDrive/Documents/GitHub/College-LMS/frontend/src/layouts/HodLayout.tsx).
   - *Risk:* Five simultaneous developers will create merge conflicts on every commit to these 5 files.
3. **Missing Supabase RLS on Newer Tables:**
   - *Verified Fact:* A live database check confirmed 23 tables have RLS enabled, but 11 newer tables (`announcements`, `assignments`, `topics`, `learning_contents`, `learning_events`, `student_content_progress`, `student_subject_features`, `submission_versions`) have RLS disabled in Supabase.
   - *Risk:* Direct API access via Supabase REST endpoints could bypass application logic if credentials leak.
4. **BigInt JSON Serialization Caveat:**
   - *Verified Fact:* PostgreSQL `BIGINT` or Prisma `BigInt` columns fail with `TypeError: Do not know how to serialize a BigInt` when processed by standard `JSON.stringify` or Express `res.json()`.
   - *Risk:* Analytics queries, question banks, or timetable run IDs could crash API endpoints if not explicitly cast to `String` or `Number`.
5. **Multi-Instance In-Memory Cache Drift:**
   - *Verified Fact:* `memoryCache` uses local Node.js process memory.
   - *Risk:* When deployed on multi-worker environments (e.g., Render, Railway, AWS ECS), cache invalidations on worker A do not propagate to worker B.

---

## 4. Five Feature-wise Implementation Plans

---

### Feature 1: AI Academic Copilot
**Branch Name:** `feature/ai-academic-copilot`  
**Dedicated Standalone Plan:** [docs/plans/PLAN_1_AI_ACADEMIC_COPILOT.md](file:///c:/Users/natha.HP/OneDrive/Documents/GitHub/College-LMS/docs/plans/PLAN_1_AI_ACADEMIC_COPILOT.md)  
**Purpose:** Provide an omnipresent, role-aware, multimodal intelligent copilot that assists students with academic queries, personalized study plans, and weak-topic detection, while giving faculty curriculum alignment and automated intervention tools.

```mermaid
flowchart TD
    UI["Copilot Floating Drawer / Bar (React 19)"] --> Redux["copilotSlice.ts"]
    Redux --> API["/api/copilot/chat"]
    API --> Controller["copilot.controller.ts"]
    Controller --> Service["copilot.service.ts"]
    Service --> Router["Intent & Context Router"]
    Router --> Tools["Academic Tool Registry (Syllabus, Grades, Deadlines)"]
    Router --> Qdrant["Qdrant Vector RAG (Subject Transcripts & Notes)"]
    Router --> LLM["Groq LLM (openai/gpt-oss-120b)"]
    Service --> Persistence["copilot_sessions & copilot_messages (Prisma)"]
```

#### 1. Scope and Responsibilities
- Omnipresent floating drawer accessible from Student, Faculty, and HOD dashboards.
- Context-aware intent router (detects whether student is asking about attendance, assignments, syllabus concepts, or exam prep).
- Automated academic early intervention engine: identifies students scoring < 50% on assignments or missing > 20% attendance, generating tailored remedial action items.
- Session persistence and history across devices.

#### 2. Modules and Files to Create
- **Backend:**
  - `backend/src/modules/copilot/copilot.routes.ts`
  - `backend/src/modules/copilot/copilot.controller.ts`
  - `backend/src/modules/copilot/copilot.service.ts`
  - `backend/src/modules/copilot/copilot.repository.ts`
  - `backend/src/modules/copilot/copilot.tools.ts`
  - `backend/src/modules/copilot/types/copilot.types.ts`
- **Frontend:**
  - `frontend/src/modules/copilot/components/CopilotDrawer.tsx`
  - `frontend/src/modules/copilot/components/CopilotMessageList.tsx`
  - `frontend/src/modules/copilot/components/CopilotInput.tsx`
  - `frontend/src/modules/copilot/components/AcademicInterventionCard.tsx`
  - `frontend/src/modules/copilot/store/copilotSlice.ts`
  - `frontend/src/modules/copilot/services/copilotApi.ts`

#### 3. Database Schema Changes (Prisma Models)
```prisma
model CopilotSession {
  id          String           @id @default(uuid()) @db.Uuid
  userId      String           @map("user_id") @db.Uuid
  collegeId   String           @map("college_id") @db.Uuid
  role        String           @db.VarChar(50)
  title       String           @db.VarChar(255)
  contextData Json?            @map("context_data")
  createdAt   DateTime         @default(now()) @map("created_at")
  updatedAt   DateTime         @updatedAt @map("updated_at")
  messages    CopilotMessage[]

  user        User             @relation(fields: [userId], references: [id], onDelete: Cascade)
  college     College          @relation(fields: [collegeId], references: [id], onDelete: Cascade)

  @@index([userId, collegeId])
  @@map("copilot_sessions")
}

model CopilotMessage {
  id          String         @id @default(uuid()) @db.Uuid
  sessionId   String         @map("session_id") @db.Uuid
  sender      String         @db.VarChar(20) // 'user' | 'assistant' | 'system'
  content     String         @db.Text
  toolCalls   Json?          @map("tool_calls")
  citations   Json?
  createdAt   DateTime       @default(now()) @map("created_at")

  session     CopilotSession @relation(fields: [sessionId], references: [id], onDelete: Cascade)

  @@index([sessionId])
  @@map("copilot_messages")
}

model AcademicIntervention {
  id              String   @id @default(uuid()) @db.Uuid
  studentId       String   @map("student_id") @db.Uuid
  collegeId       String   @map("college_id") @db.Uuid
  subjectId       String   @map("subject_id") @db.Uuid
  facultyId       String?  @map("faculty_id") @db.Uuid
  riskLevel       String   @map("risk_level") @db.VarChar(20) // 'low' | 'medium' | 'critical'
  reasons         String[]
  recommendedPlan Json     @map("recommended_plan")
  status          String   @default("open") @db.VarChar(50) // 'open' | 'in_progress' | 'resolved'
  createdAt       DateTime @default(now()) @map("created_at")
  updatedAt       DateTime @updatedAt @map("updated_at")

  student         User     @relation("StudentInterventions", fields: [studentId], references: [id], onDelete: Cascade)
  college         College  @relation(fields: [collegeId], references: [id], onDelete: Cascade)
  subject         Subject  @relation(fields: [subjectId], references: [id], onDelete: Cascade)

  @@index([studentId, subjectId])
  @@map("academic_interventions")
}
```

#### 4. API Endpoints
- `POST /api/copilot/chat` – Streamed or synchronous multi-tool conversational copilot response.
- `GET /api/copilot/sessions` – List active copilot sessions for the authenticated user.
- `GET /api/copilot/sessions/:sessionId` – Retrieve conversation history.
- `DELETE /api/copilot/sessions/:sessionId` – Purge a session.
- `GET /api/copilot/interventions` – Faculty/HOD list of at-risk students with AI diagnostic recommendations.
- `PATCH /api/copilot/interventions/:id` – Update status or mark intervention complete.

#### 5. Testing & Acceptance Criteria
- Copilot securely denies queries attempting cross-tenant data retrieval (testing with User from College A requesting College B syllabus).
- Streaming responses render cleanly inside `MarkdownViewer` without flickering.
- Tool execution correctly queries student's actual attendance records and assignment deadlines without hallucination.

---

### Feature 2: AI Coding Laboratory
**Branch Name:** `feature/ai-coding-lab`  
**Dedicated Standalone Plan:** [docs/plans/PLAN_2_AI_CODING_LABORATORY.md](file:///c:/Users/natha.HP/OneDrive/Documents/GitHub/College-LMS/docs/plans/PLAN_2_AI_CODING_LABORATORY.md)  
**Purpose:** Embed a fully functional, browser-based coding laboratory with multi-language execution (Python, C++, Java, JavaScript), automated test suite evaluations (hidden and public tests), plagiarism/syntax linting, and real-time AI code reviews without providing direct answers.

```mermaid
flowchart LR
    IDE["Monaco Code Editor (React 19)"] --> ClientRunner["Client State / Terminal UI"]
    ClientRunner --> LabAPI["POST /api/coding-lab/submit"]
    LabAPI --> LabService["codingLab.service.ts"]
    LabService --> SandboxQueue["Piston / Judge0 Isolated Execution Sandbox"]
    SandboxQueue --> Evaluator["Output & Memory / Time Evaluator"]
    Evaluator --> Storage["coding_submissions (Prisma)"]
    LabService --> AICoach["AI Hints & Code Reviewer (Groq LLM)"]
    AICoach --> Storage
    Storage --> ClientRunner
```

#### 1. Scope and Responsibilities
- In-browser code workspace utilizing Monaco Editor (`@monaco-editor/react`).
- Sandboxed remote code execution engine with timeout limits (5 seconds max), memory caps (256MB), and security isolation (no network egress from container).
- Automated scoring against public test cases (visible input/output) and hidden evaluation benchmarks.
- Interactive Socratic AI Code Reviewer: reviews student code, analyzes time/space complexity, points out edge cases, but never reveals direct copy-paste solutions.

#### 2. Modules and Files to Create
- **Backend:**
  - `backend/src/modules/coding-lab/codingLab.routes.ts`
  - `backend/src/modules/coding-lab/codingLab.controller.ts`
  - `backend/src/modules/coding-lab/codingLab.service.ts`
  - `backend/src/modules/coding-lab/codingLab.repository.ts`
  - `backend/src/modules/coding-lab/sandbox/sandboxRunner.ts` (Driver for Judge0/Piston API or internal Docker container)
  - `backend/src/modules/coding-lab/ai/codeReviewer.ts`
  - `backend/src/modules/coding-lab/types/codingLab.types.ts`
- **Frontend:**
  - `frontend/src/modules/coding-lab/pages/CodingLabListPage.tsx`
  - `frontend/src/modules/coding-lab/pages/CodingWorkspacePage.tsx`
  - `frontend/src/modules/coding-lab/components/CodeEditor.tsx`
  - `frontend/src/modules/coding-lab/components/ProblemDescription.tsx`
  - `frontend/src/modules/coding-lab/components/TestCaseRunner.tsx`
  - `frontend/src/modules/coding-lab/components/AiReviewDrawer.tsx`
  - `frontend/src/modules/coding-lab/store/codingLabSlice.ts`
  - `frontend/src/modules/coding-lab/services/codingLabApi.ts`

#### 3. Database Schema Changes (Prisma Models)
```prisma
model CodingProblem {
  id          String           @id @default(uuid()) @db.Uuid
  collegeId   String           @map("college_id") @db.Uuid
  subjectId   String           @map("subject_id") @db.Uuid
  facultyId   String           @map("faculty_id") @db.Uuid
  title       String           @db.VarChar(255)
  slug        String           @db.VarChar(255)
  difficulty  String           @db.VarChar(20) // 'easy' | 'medium' | 'hard'
  description String           @db.Text
  starterCode Json             @map("starter_code") // { python: "...", cpp: "...", java: "..." }
  constraints String           @db.Text
  timeLimitMs Int              @default(2000) @map("time_limit_ms")
  memLimitKb  Int              @default(262144) @map("mem_limit_kb")
  createdAt   DateTime         @default(now()) @map("created_at")
  updatedAt   DateTime         @updatedAt @map("updated_at")

  testCases   CodingTestCase[]
  submissions CodingSubmission[]
  college     College          @relation(fields: [collegeId], references: [id], onDelete: Cascade)
  subject     Subject          @relation(fields: [subjectId], references: [id], onDelete: Cascade)

  @@unique([collegeId, slug])
  @@index([subjectId])
  @@map("coding_problems")
}

model CodingTestCase {
  id         String        @id @default(uuid()) @db.Uuid
  problemId  String        @map("problem_id") @db.Uuid
  input      String        @db.Text
  expected   String        @db.Text
  isHidden   Boolean       @default(false) @map("is_hidden")
  points     Int           @default(10)

  problem    CodingProblem @relation(fields: [problemId], references: [id], onDelete: Cascade)

  @@index([problemId])
  @@map("coding_test_cases")
}

model CodingSubmission {
  id           String        @id @default(uuid()) @db.Uuid
  problemId    String        @map("problem_id") @db.Uuid
  studentId    String        @map("student_id") @db.Uuid
  language     String        @db.VarChar(50) // 'python' | 'cpp' | 'java' | 'javascript'
  sourceCode   String        @map("source_code") @db.Text
  status       String        @db.VarChar(50) // 'accepted' | 'wrong_answer' | 'timeout' | 'error'
  passedTests  Int           @map("passed_tests")
  totalTests   Int           @map("total_tests")
  runtimeMs    Int?          @map("runtime_ms")
  memoryKb     Int?          @map("memory_kb")
  aiFeedback   String?       @map("ai_feedback") @db.Text
  createdAt    DateTime      @default(now()) @map("created_at")

  problem      CodingProblem @relation(fields: [problemId], references: [id], onDelete: Cascade)
  student      User          @relation(fields: [studentId], references: [id], onDelete: Cascade)

  @@index([problemId, studentId])
  @@map("coding_submissions")
}
```

#### 4. API Endpoints
- `GET /api/coding-lab/problems` – List problems filtered by subject and difficulty.
- `GET /api/coding-lab/problems/:slug` – Retrieve problem statement, public test cases, and starter code.
- `POST /api/coding-lab/run` – Execute code against public test cases (playground mode).
- `POST /api/coding-lab/submit` – Formal submission evaluated against public and hidden test cases.
- `GET /api/coding-lab/submissions/:id` – View submission results and logs.
- `POST /api/coding-lab/ai-hint` – Request contextual AI hint without revealing solution.

#### 5. Testing & Acceptance Criteria
- Malicious code attempts (e.g., `os.system("rm -rf /")`, infinite loops, socket connections) are intercepted or killed by timeout/sandbox.
- Hidden test cases are never leaked in API payloads or network inspector tab.
- Submissions save accurately with sub-second scoring feedback.

---

### Feature 3: AI Examination & Question Paper Studio
**Branch Name:** `feature/ai-exam-studio`  
**Dedicated Standalone Plan:** [docs/plans/PLAN_3_AI_EXAM_STUDIO.md](file:///c:/Users/natha.HP/OneDrive/Documents/GitHub/College-LMS/docs/plans/PLAN_3_AI_EXAM_STUDIO.md)  
**Purpose:** Provide an end-to-end question paper authoring, categorization, blueprint specification, AI-powered question generator, and formal examination paper publishing suite supporting Bloom's Taxonomy and Outcome-Based Education (OBE) criteria.

```mermaid
flowchart TD
    FacultyUI["Exam Studio UI (React 19)"] --> Blueprint["Exam Blueprint Builder (Marks, CO/PO, Bloom L1-L6)"]
    Blueprint --> GenAPI["POST /api/exam-studio/generate"]
    GenAPI --> StudioService["examStudio.service.ts"]
    StudioService --> BankFilter["Question Bank Selector (Prisma)"]
    StudioService --> GroqAIGen["Groq LLM (Generates Novel Questions to Spec)"]
    StudioService --> Assembler["Paper Assembler & Marks Validator"]
    Assembler --> Draft["generated_question_papers (Draft)"]
    Draft --> ApprovalFlow["HOD / COE Review & Approval Workflow"]
    ApprovalFlow --> ExportEngine["PDF / DOCX / LaTeX Exporter (with College Letterhead)"]
```

#### 1. Scope and Responsibilities
- Comprehensive Question Bank with tagging for Bloom's Taxonomy Level (L1 Knowledge to L6 Create), Course Outcomes (CO1-CO5), and Program Outcomes (PO1-PO12).
- Dynamic Blueprint Matrix (Section A: 10 x 2 marks, Section B: 5 x 13 marks with either/or choice).
- AI Question Generator: generates novel, non-plagiarized examination questions with marking schemes and step-by-step model solutions matching syllabus topics.
- Multi-format publication pipeline generating institutional print-ready PDFs with official college headers, watermark, and LaTeX equations.

#### 2. Modules and Files to Create
- **Backend:**
  - `backend/src/modules/exam-studio/examStudio.routes.ts`
  - `backend/src/modules/exam-studio/examStudio.controller.ts`
  - `backend/src/modules/exam-studio/examStudio.service.ts`
  - `backend/src/modules/exam-studio/examStudio.repository.ts`
  - `backend/src/modules/exam-studio/services/pdfExporter.ts`
  - `backend/src/modules/exam-studio/services/aiQuestionGenerator.ts`
  - `backend/src/modules/exam-studio/types/examStudio.types.ts`
- **Frontend:**
  - `frontend/src/modules/exam-studio/pages/QuestionBankPage.tsx`
  - `frontend/src/modules/exam-studio/pages/ExamBlueprintPage.tsx`
  - `frontend/src/modules/exam-studio/pages/PaperGeneratorPage.tsx`
  - `frontend/src/modules/exam-studio/pages/PaperPreviewPage.tsx`
  - `frontend/src/modules/exam-studio/components/BloomTaxonomyBadge.tsx`
  - `frontend/src/modules/exam-studio/components/BlueprintConfigurator.tsx`
  - `frontend/src/modules/exam-studio/components/PaperEditor.tsx`
  - `frontend/src/modules/exam-studio/store/examStudioSlice.ts`
  - `frontend/src/modules/exam-studio/services/examStudioApi.ts`

#### 3. Database Schema Changes (Prisma Models)
```prisma
model QuestionBank {
  id          String     @id @default(uuid()) @db.Uuid
  collegeId   String     @map("college_id") @db.Uuid
  subjectId   String     @map("subject_id") @db.Uuid
  createdById String     @map("created_by_id") @db.Uuid
  title       String     @db.VarChar(255)
  description String?    @db.Text
  createdAt   DateTime   @default(now()) @map("created_at")
  updatedAt   DateTime   @updatedAt @map("updated_at")

  questions   Question[]
  college     College    @relation(fields: [collegeId], references: [id], onDelete: Cascade)
  subject     Subject    @relation(fields: [subjectId], references: [id], onDelete: Cascade)
  author      User       @relation(fields: [createdById], references: [id], onDelete: Cascade)

  @@index([subjectId, collegeId])
  @@map("question_banks")
}

model Question {
  id             String        @id @default(uuid()) @db.Uuid
  bankId         String        @map("bank_id") @db.Uuid
  topicId        String?       @map("topic_id") @db.Uuid
  bloomLevel     String        @map("bloom_level") @db.VarChar(20) // 'L1_REMEMBER'..'L6_CREATE'
  courseOutcome  String        @map("course_outcome") @db.VarChar(50) // 'CO1', 'CO2'
  marks          Int           @default(2)
  questionType   String        @map("question_type") @db.VarChar(50) // 'mcq' | 'short' | 'essay'
  questionText   String        @map("question_text") @db.Text
  markingScheme  String?       @map("marking_scheme") @db.Text
  modelAnswer    String?       @map("model_answer") @db.Text
  options        Json?         // For MCQs
  difficulty     String        @default("medium") @db.VarChar(20)
  createdAt      DateTime      @default(now()) @map("created_at")
  updatedAt      DateTime      @updatedAt @map("updated_at")

  bank           QuestionBank  @relation(fields: [bankId], references: [id], onDelete: Cascade)
  topic          Topic?        @relation(fields: [topicId], references: [id], onDelete: SetNull)

  @@index([bankId, bloomLevel])
  @@map("questions")
}

model ExamBlueprint {
  id             String                  @id @default(uuid()) @db.Uuid
  collegeId      String                  @map("college_id") @db.Uuid
  subjectId      String                  @map("subject_id") @db.Uuid
  title          String                  @db.VarChar(255)
  totalMarks     Int                     @map("total_marks")
  durationMin    Int                     @map("duration_min")
  sectionsConfig Json                    @map("sections_config")
  bloomWeights   Json                    @map("bloom_weights") // { L1: 20, L2: 30, ... }
  createdAt      DateTime                @default(now()) @map("created_at")
  updatedAt      DateTime                @updatedAt @map("updated_at")

  papers         GeneratedQuestionPaper[]
  college        College                 @relation(fields: [collegeId], references: [id], onDelete: Cascade)
  subject        Subject                 @relation(fields: [subjectId], references: [id], onDelete: Cascade)

  @@map("exam_blueprints")
}

model GeneratedQuestionPaper {
  id          String        @id @default(uuid()) @db.Uuid
  blueprintId String        @map("blueprint_id") @db.Uuid
  collegeId   String        @map("college_id") @db.Uuid
  createdById String        @map("created_by_id") @db.Uuid
  paperTitle  String        @map("paper_title") @db.VarChar(255)
  examCode    String        @map("exam_code") @db.VarChar(50)
  status      String        @default("draft") @db.VarChar(50) // 'draft' | 'under_review' | 'approved'
  paperData   Json          @map("paper_data") // Complete snapshot of questions, sections, marks
  pdfUrl      String?       @map("pdf_url")
  createdAt   DateTime      @default(now()) @map("created_at")
  updatedAt   DateTime      @updatedAt @map("updated_at")

  blueprint   ExamBlueprint @relation(fields: [blueprintId], references: [id], onDelete: Cascade)
  college     College       @relation(fields: [collegeId], references: [id], onDelete: Cascade)
  author      User          @relation(fields: [createdById], references: [id], onDelete: Cascade)

  @@map("generated_question_papers")
}
```

#### 4. API Endpoints
- `GET /api/exam-studio/banks` – List question banks for assigned subjects.
- `POST /api/exam-studio/questions` – Create/update question with Bloom & CO tags.
- `POST /api/exam-studio/ai-generate-question` – Use Groq LLM to draft questions for a specific topic, difficulty, and Bloom level.
- `POST /api/exam-studio/blueprints` – Store reusable blueprint schema.
- `POST /api/exam-studio/generate-paper` – Synthesize complete question paper adhering to blueprint constraints.
- `GET /api/exam-studio/papers/:id/export` – Stream generated PDF or DOCX binary buffer.

#### 5. Testing & Acceptance Criteria
- Total marks in generated papers strictly equal blueprint `totalMarks`.
- Bloom's distribution matches specified percentages within a ±5% tolerance.
- PDF generation accurately renders LaTeX formulas and institutional branding.

---

### Feature 4: Intelligent Timetable Optimizer
**Branch Name:** `feature/timetable-optimizer`  
**Dedicated Standalone Plan:** [docs/plans/PLAN_4_TIMETABLE_OPTIMIZER.md](file:///c:/Users/natha.HP/OneDrive/Documents/GitHub/College-LMS/docs/plans/PLAN_4_TIMETABLE_OPTIMIZER.md)  
**Purpose:** Replace manual, error-prone timetable scheduling with an algorithmic Constraint Satisfaction Problem (CSP) / Genetic Algorithm engine that automatically assigns faculty, classes, and rooms while eliminating clashes and respecting educational constraints.

```mermaid
flowchart TD
    Setup["Define Constraints & Availability"] --> SolverEngine["CSP / Heuristic Genetic Optimizer"]
    
    subgraph HardConstraints["Hard Constraints (Zero Tolerance)"]
        H1["Faculty cannot be in 2 classes at once"]
        H2["Room cannot host 2 batches simultaneously"]
        H3["Class cannot have 2 subjects in same period"]
        H4["Lab sessions must be contiguous 2-3 hour slots"]
    end

    subgraph SoftConstraints["Soft Constraints (Optimization Objectives)"]
        S1["Minimize idle wait windows for teachers"]
        S2["Even distribution of core subjects across week"]
        S3["Faculty morning/afternoon preference weighting"]
    end

    HardConstraints --> SolverEngine
    SoftConstraints --> SolverEngine
    SolverEngine --> DraftSchedule["Generated Draft Matrix (Scores & Clash Reports)"]
    DraftSchedule --> InteractiveReview["Faculty / HOD Visual Clash Matrix Editor"]
    InteractiveReview --> Publish["1-Click Commit to Live class_timetables & faculty_timetables"]
```

#### 1. Scope and Responsibilities
- Algorithmic scheduler executing a backtracking CSP / Genetic Algorithm with configurable constraint weights.
- Enforces strict hard constraints: no teacher double-booking, no room double-booking, batch conflict prevention.
- Soft constraint optimization: teacher workload balancing, contiguous lab blocks, minimizing single-period gaps.
- Visual interactive grid: drag-and-drop manual slot adjustments with instant clash highlighting.
- 1-Click Publisher: atomically updates existing `class_timetables` and `faculty_timetables` tables upon HOD approval.

#### 2. Modules and Files to Create
- **Backend:**
  - `backend/src/modules/timetable-optimizer/timetableOptimizer.routes.ts`
  - `backend/src/modules/timetable-optimizer/timetableOptimizer.controller.ts`
  - `backend/src/modules/timetable-optimizer/timetableOptimizer.service.ts`
  - `backend/src/modules/timetable-optimizer/timetableOptimizer.repository.ts`
  - `backend/src/modules/timetable-optimizer/engine/cspSolver.ts`
  - `backend/src/modules/timetable-optimizer/engine/clashDetector.ts`
  - `backend/src/modules/timetable-optimizer/types/timetableOptimizer.types.ts`
- **Frontend:**
  - `frontend/src/modules/timetable-optimizer/pages/TimetableOptimizerPage.tsx`
  - `frontend/src/modules/timetable-optimizer/components/ConstraintConfigForm.tsx`
  - `frontend/src/modules/timetable-optimizer/components/OptimizerRunStatus.tsx`
  - `frontend/src/modules/timetable-optimizer/components/InteractiveTimetableGrid.tsx`
  - `frontend/src/modules/timetable-optimizer/components/ClashAlertBanner.tsx`
  - `frontend/src/modules/timetable-optimizer/store/timetableOptimizerSlice.ts`
  - `frontend/src/modules/timetable-optimizer/services/timetableOptimizerApi.ts`

#### 3. Database Schema Changes (Prisma Models)
```prisma
model TimetableConstraint {
  id              String   @id @default(uuid()) @db.Uuid
  collegeId       String   @map("college_id") @db.Uuid
  departmentId    String   @map("department_id") @db.Uuid
  academicYearId  String   @map("academic_year_id") @db.Uuid
  maxDailyHours   Int      @default(6) @map("max_daily_hours")
  maxWeeklyHours  Int      @default(20) @map("max_weekly_hours")
  periodsPerDay   Int      @default(7) @map("periods_per_day")
  workingDays     Int      @default(5) @map("working_days")
  roomCapacities  Json     @map("room_capacities") // [{ room: "LAB-1", type: "lab", capacity: 60 }]
  facultyRules    Json     @map("faculty_rules") // [{ facultyId: "...", preferredDays: [...] }]
  createdAt       DateTime @default(now()) @map("created_at")
  updatedAt       DateTime @updatedAt @map("updated_at")

  college         College  @relation(fields: [collegeId], references: [id], onDelete: Cascade)

  @@unique([collegeId, departmentId, academicYearId])
  @@map("timetable_constraints")
}

model TimetableOptimizerRun {
  id              String   @id @default(uuid()) @db.Uuid
  collegeId       String   @map("college_id") @db.Uuid
  departmentId    String   @map("department_id") @db.Uuid
  academicYearId  String   @map("academic_year_id") @db.Uuid
  status          String   @default("queued") @db.VarChar(50) // 'queued' | 'running' | 'completed' | 'failed'
  fitnessScore    Float?   @map("fitness_score")
  clashCount      Int      @default(0) @map("clash_count")
  clashReport     Json?    @map("clash_report")
  solutionMatrix  Json?    @map("solution_matrix") // Optimized timetable slots
  executedById    String   @map("executed_by_id") @db.Uuid
  createdAt       DateTime @default(now()) @map("created_at")
  updatedAt       DateTime @updatedAt @map("updated_at")

  college         College  @relation(fields: [collegeId], references: [id], onDelete: Cascade)
  executedBy      User     @relation(fields: [executedById], references: [id], onDelete: Cascade)

  @@map("timetable_optimizer_runs")
}
```

#### 4. API Endpoints
- `GET /api/timetable-optimizer/constraints` – Fetch department scheduling constraints.
- `PUT /api/timetable-optimizer/constraints` – Update constraint rules and room availability.
- `POST /api/timetable-optimizer/run` – Trigger optimization run (asynchronous calculation).
- `GET /api/timetable-optimizer/runs/:id` – Fetch optimizer status and fitness metrics.
- `POST /api/timetable-optimizer/runs/:id/publish` – Atomically write approved timetable slots into `class_timetables` and `faculty_timetables`.

#### 5. Testing & Acceptance Criteria
- Engine achieves 0 hard constraint clashes on a standard 6-class, 30-faculty dataset within 15 seconds.
- 1-Click publish successfully populates both `class_timetables` and `faculty_timetables` tables without data loss or partial writes.

---

### Feature 5: Research & Innovation Workspace
**Branch Name:** `feature/research-workspace`  
**Dedicated Standalone Plan:** [docs/plans/PLAN_5_RESEARCH_WORKSPACE.md](file:///c:/Users/natha.HP/OneDrive/Documents/GitHub/College-LMS/docs/plans/PLAN_5_RESEARCH_WORKSPACE.md)  
**Purpose:** Provide a centralized institutional hub for managing faculty and student research projects, indexing scientific publications (Scopus, Web of Science, IEEE), tracking intellectual property (patents from filing to grant), and monitoring research grants and utilization certificates.

```mermaid
flowchart LR
    Portal["Research Portal (Faculty & Student)"] --> Tabs
    Tabs --> Pubs["Publications (DOI, Scopus, Citations)"]
    Tabs --> Grants["Grants (Funding Agency, Budget, Utilization)"]
    Tabs --> Patents["Patents (Application No, Status, Country)"]
    Tabs --> Capstone["Student Capstone Innovation Showcase"]
    
    Pubs & Grants & Patents & Capstone --> API["/api/research/*"]
    API --> Controller["research.controller.ts"]
    Controller --> Service["research.service.ts"]
    Service --> CrossRef["External DOI Validator (Crossref API)"]
    Service --> DB[("research_projects / publications / grants (Prisma)")]
```

#### 1. Scope and Responsibilities
- Research publication repository with automatic DOI metadata fetching via Crossref open APIs.
- Patent lifecycle tracker: provisional filing, published, examined, and granted stages.
- Research grant monitor: sanction orders, sanctioned amounts, released funds, and utilization certificate (UC) upload tracking.
- Student Capstone Innovation showcase: project proposals, faculty mentor mapping, and institutional funding requests.
- Institutional NIRF / NAAC research metrics analytics dashboard for College Admins and HODs.

#### 2. Modules and Files to Create
- **Backend:**
  - `backend/src/modules/research/research.routes.ts`
  - `backend/src/modules/research/research.controller.ts`
  - `backend/src/modules/research/research.service.ts`
  - `backend/src/modules/research/research.repository.ts`
  - `backend/src/modules/research/services/crossrefService.ts`
  - `backend/src/modules/research/types/research.types.ts`
- **Frontend:**
  - `frontend/src/modules/research/pages/ResearchDashboardPage.tsx`
  - `frontend/src/modules/research/pages/PublicationsPage.tsx`
  - `frontend/src/modules/research/pages/GrantsPage.tsx`
  - `frontend/src/modules/research/pages/PatentsPage.tsx`
  - `frontend/src/modules/research/pages/CapstoneShowcasePage.tsx`
  - `frontend/src/modules/research/components/PublicationCard.tsx`
  - `frontend/src/modules/research/components/GrantBudgetTracker.tsx`
  - `frontend/src/modules/research/store/researchSlice.ts`
  - `frontend/src/modules/research/services/researchApi.ts`

#### 3. Database Schema Changes (Prisma Models)
```prisma
model ResearchProject {
  id             String                @id @default(uuid()) @db.Uuid
  collegeId      String                @map("college_id") @db.Uuid
  departmentId   String                @map("department_id") @db.Uuid
  leadFacultyId  String                @map("lead_faculty_id") @db.Uuid
  title          String                @db.VarChar(255)
  abstract       String                @db.Text
  domain         String                @db.VarChar(100)
  status         String                @default("active") @db.VarChar(50) // 'proposal' | 'active' | 'completed'
  startDate      DateTime              @map("start_date")
  endDate        DateTime?             @map("end_date")
  createdAt      DateTime              @default(now()) @map("created_at")
  updatedAt      DateTime              @updatedAt @map("updated_at")

  leadFaculty    User                  @relation(fields: [leadFacultyId], references: [id], onDelete: Cascade)
  college        College               @relation(fields: [collegeId], references: [id], onDelete: Cascade)
  publications   ResearchPublication[]
  grants         ResearchGrant[]
  patents        ResearchPatent[]

  @@map("research_projects")
}

model ResearchPublication {
  id             String           @id @default(uuid()) @db.Uuid
  projectId      String?          @map("project_id") @db.Uuid
  collegeId      String           @map("college_id") @db.Uuid
  authorUserId   String           @map("author_user_id") @db.Uuid
  title          String           @db.VarChar(255)
  journalName    String           @map("journal_name") @db.VarChar(255)
  indexedIn      String[]         @map("indexed_in") // ['Scopus', 'Web of Science', 'IEEE', 'UGC-CARE']
  doi            String?          @db.VarChar(100)
  impactFactor   Float?           @map("impact_factor")
  publicationDate DateTime        @map("publication_date")
  pdfUrl         String?          @map("pdf_url")
  createdAt      DateTime         @default(now()) @map("created_at")
  updatedAt      DateTime         @updatedAt @map("updated_at")

  project        ResearchProject? @relation(fields: [projectId], references: [id], onDelete: SetNull)
  author         User             @relation(fields: [authorUserId], references: [id], onDelete: Cascade)
  college        College          @relation(fields: [collegeId], references: [id], onDelete: Cascade)

  @@index([authorUserId, collegeId])
  @@map("research_publications")
}

model ResearchGrant {
  id               String          @id @default(uuid()) @db.Uuid
  projectId        String          @map("project_id") @db.Uuid
  collegeId        String          @map("college_id") @db.Uuid
  fundingAgency    String          @map("funding_agency") @db.VarChar(255) // 'DST', 'SERB', 'AICTE', 'Industry'
  schemeName       String          @map("scheme_name") @db.VarChar(255)
  sanctionOrderNo  String          @map("sanction_order_no") @db.VarChar(100)
  sanctionedAmount Decimal         @map("sanctioned_amount") @db.Decimal(12, 2)
  releasedAmount   Decimal         @default(0.00) @map("released_amount") @db.Decimal(12, 2)
  sanctionDate     DateTime        @map("sanction_date")
  ucDocumentUrl    String?         @map("uc_document_url")
  status           String          @default("ongoing") @db.VarChar(50)
  createdAt        DateTime        @default(now()) @map("created_at")
  updatedAt        DateTime        @updatedAt @map("updated_at")

  project          ResearchProject @relation(fields: [projectId], references: [id], onDelete: Cascade)
  college          College         @relation(fields: [collegeId], references: [id], onDelete: Cascade)

  @@map("research_grants")
}

model ResearchPatent {
  id              String          @id @default(uuid()) @db.Uuid
  projectId       String?         @map("project_id") @db.Uuid
  collegeId       String          @map("college_id") @db.Uuid
  inventorUserId  String          @map("inventor_user_id") @db.Uuid
  title           String          @db.VarChar(255)
  applicationNo   String          @unique @map("application_no") @db.VarChar(100)
  filingDate      DateTime        @map("filing_date")
  grantDate       DateTime?       @map("grant_date")
  status          String          @db.VarChar(50) // 'filed' | 'published' | 'under_examination' | 'granted'
  country         String          @default("India") @db.VarChar(100)
  createdAt       DateTime        @default(now()) @map("created_at")
  updatedAt       DateTime        @updatedAt @map("updated_at")

  project         ResearchProject? @relation(fields: [projectId], references: [id], onDelete: SetNull)
  inventor        User             @relation(fields: [inventorUserId], references: [id], onDelete: Cascade)
  college         College          @relation(fields: [collegeId], references: [id], onDelete: Cascade)

  @@map("research_patents")
}
```

#### 4. API Endpoints
- `GET /api/research/dashboard` – High-level NAAC/NIRF metrics (total publications, active grant volume).
- `GET /api/research/publications` – Filter publications by department, author, or indexing badge.
- `POST /api/research/publications` – Add publication with automatic Crossref metadata lookup.
- `GET /api/research/grants` – Track sanctioned amounts and utilization certificates.
- `POST /api/research/grants` – Register new grant and upload sanction order.
- `POST /api/research/patents` – File or update patent status.

#### 5. Testing & Acceptance Criteria
- Crossref lookup resolves valid DOIs to accurate journal title, author list, and publication dates.
- Grant funding numbers handle high-precision decimals without floating-point rounding errors.
- NAAC metrics aggregate across departments accurately based on verified institutional records.

---

## 5. Git Branching and Developer Workflow

To ensure five independent developers can execute simultaneously without merge collisions, the project mandates a **Trunk-Based Staging Architecture** with an **Integration Staging Branch (`integration/v2-core`)**.

```mermaid
gitGraph
    commit id: "v1.0.0-prod"
    branch "integration/v2-core"
    checkout "integration/v2-core"
    commit id: "foundation-setup"

    branch "feature/ai-academic-copilot"
    checkout "feature/ai-academic-copilot"
    commit id: "copilot-ui-and-api"

    branch "feature/ai-coding-lab"
    checkout "feature/ai-coding-lab"
    commit id: "coding-ide-and-sandbox"

    branch "feature/ai-exam-studio"
    checkout "feature/ai-exam-studio"
    commit id: "question-bank-and-gen"

    branch "feature/timetable-optimizer"
    checkout "feature/timetable-optimizer"
    commit id: "csp-solver-and-grid"

    branch "feature/research-workspace"
    checkout "feature/research-workspace"
    commit id: "research-crud-and-doi"

    checkout "integration/v2-core"
    merge "feature/timetable-optimizer" id: "merge-optimizer"
    merge "feature/research-workspace" id: "merge-research"
    merge "feature/ai-exam-studio" id: "merge-exam-studio"
    merge "feature/ai-coding-lab" id: "merge-coding-lab"
    merge "feature/ai-academic-copilot" id: "merge-copilot"

    checkout main
    merge "integration/v2-core" id: "v2.0.0-release"
```

### 5.1 Branch Naming Conventions
- Production Branch: `main` (Locked, protected, requires 2 PR approvals).
- Integration Staging: `integration/v2-core` (Target branch for all 5 feature PRs).
- Feature Branches:
  - `feature/ai-academic-copilot`
  - `feature/ai-coding-lab`
  - `feature/ai-exam-studio`
  - `feature/timetable-optimizer`
  - `feature/research-workspace`
- Shared Foundation Setup (Pre-requisite): `refactor/pluggable-navigation-and-routes`

### 5.2 Developer Execution Rules
1. **Never Touch Root Files Directly in Feature Branches:**
   Feature developers MUST NOT edit `backend/src/app.ts`, `frontend/src/App.tsx`, `FacultyLayout.tsx`, `StudentLayout.tsx`, or `HodLayout.tsx`.
2. **Pluggable Architecture Rule:**
   Every feature must be encapsulated entirely inside its own directory:
   - Backend: `backend/src/modules/<feature-name>/`
   - Frontend: `frontend/src/modules/<feature-name>/`
3. **No Direct `prisma db push` on Shared DB:**
   Developers must use local development PostgreSQL containers or isolated branch databases for prototyping. Model definitions are merged into `schema.prisma` through a dedicated database coordinator.
4. **Mandatory Daily Rebase:**
   Every morning, developers must rebase their branch against `integration/v2-core`:
   ```bash
   git fetch origin
   git rebase origin/integration/v2-core
   ```

---

## 6. File Ownership and Conflict Prevention Matrix

### 6.1 Conflict Prevention Matrix

| File / Component Path | Category | Risk Level | Conflict Prevention Strategy |
| :--- | :--- | :---: | :--- |
| `backend/src/app.ts` | Shared Backend Router | 🔴 High | **Route Auto-Loader Pattern:** Refactor `app.ts` in Phase 0 to dynamically load routes from `src/modules/*/*.routes.ts` or read from a manifest file. Feature developers only write their local router. |
| `backend/prisma/schema.prisma` | Central Database Schema | 🔴 High | **Schema Partitioning Protocol:** Developers keep their model definitions in `schema.prisma.<feature>` files. The Database Gatekeeper compiles these into `schema.prisma` in controlled merge batches. |
| `backend/src/config/env.ts` | Environment Variables Schema | 🟡 Medium | Each feature prefixes its environment variables with `FEATURE_<NAME>_*`. Changes are reviewed against a global env template. |
| `frontend/src/App.tsx` | Central Route Registry | 🔴 High | **Pluggable Route Registry:** Refactor `App.tsx` to read routes from a dynamic array `appRoutes` populated by imported feature route manifests. |
| `frontend/src/store/index.ts` | Redux Root Reducer | 🟡 Medium | **Dynamic Reducer Injection:** Use Redux Toolkit's `injectReducer` or feature slice registrations via a slice registry file. |
| `frontend/src/layouts/FacultyLayout.tsx` | Faculty Sidebar | 🔴 High | **Dynamic Navigation Provider:** Sidebars read navigation items from a context provider `navigationConfig.ts`. Features register menu items via config rather than modifying layout JSX. |
| `frontend/src/layouts/StudentLayout.tsx` | Student Sidebar | 🔴 High | Same as above. |
| `frontend/src/layouts/HodLayout.tsx` | HOD Sidebar | 🔴 High | Same as above. |
| `backend/src/modules/<feature>/*` | Feature-Specific Backend | 🟢 Zero | 100% owned by the respective feature branch. |
| `frontend/src/modules/<feature>/*` | Feature-Specific Frontend | 🟢 Zero | 100% owned by the respective feature branch. |

### 6.2 Pluggable Dynamic Navigation Implementation (Phase 0 Pattern)

To stop developers from editing `FacultyLayout.tsx`, `StudentLayout.tsx`, and `HodLayout.tsx`, implement the Dynamic Navigation Registry in Phase 0:

```typescript
// frontend/src/config/navigationRegistry.ts
export interface NavItemConfig {
  id: string;
  name: string;
  href: string;
  iconName: string;
  roles: ('student' | 'faculty' | 'hod' | 'college_admin')[];
  badge?: string;
  order: number;
}

export const navigationRegistry: NavItemConfig[] = [];

export function registerNavItems(items: NavItemConfig[]) {
  navigationRegistry.push(...items);
  navigationRegistry.sort((a, b) => a.order - b.order);
}
```

Each feature registers its navigation items in its entry index file (e.g., `frontend/src/modules/coding-lab/index.ts`):
```typescript
registerNavItems([
  {
    id: 'coding-lab',
    name: 'AI Coding Lab',
    href: '/student/coding-lab',
    iconName: 'Code2',
    roles: ['student', 'faculty'],
    order: 45
  }
]);
```
The layouts simply iterate over `getNavItemsForRole(currentRole)`—**zero layout file modifications needed by any feature developer!**

---

## 7. Database and Migration Coordination

### 7.1 Current Database State & Legacy Schema Parity
The live database contains 36 tables, of which 6 are legacy raw SQL tables not yet tracked by Prisma:
- `class_timetables`
- `faculty_timetables`
- `faculty_reminders`
- `attendance_sessions`
- `attendance_records`
- `student_leaves`

**Pre-requisite Gate (Phase 0):** Before any of the 5 features add tables, these 6 tables must be reverse-engineered into `backend/prisma/schema.prisma` via `prisma db pull` (or manual model declarations) to establish an absolute baseline.

### 7.2 Migration Serialization Protocol
To prevent checksum collisions and migration rollback nightmares:
1. Feature developers generate local migrations:
   ```bash
   npx prisma migrate dev --create-only --name add_<feature>_tables
   ```
2. When merging into `integration/v2-core`, migrations are committed sequentially by the Database Coordinator with timestamps prefixed to maintain order:
   - `20261120000001_v2_core_baseline`
   - `20261120000002_add_timetable_optimizer`
   - `20261120000003_add_research_workspace`
   - `20261120000004_add_exam_studio`
   - `20261120000005_add_coding_lab`
   - `20261120000006_add_academic_copilot`

### 7.3 Mandatory Supabase RLS Policy Template for New Tables
Every new table must have RLS enabled and explicitly deny unauthorized direct client access. The migration script must include:

```sql
-- Template for all new tables (e.g. coding_problems)
ALTER TABLE "coding_problems" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "deny_anon_all_coding_problems"
  ON "coding_problems"
  AS RESTRICTIVE
  FOR ALL
  TO anon
  USING (false);

CREATE POLICY "deny_auth_all_coding_problems"
  ON "coding_problems"
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (false);
```
*(All operations are performed through the backend using the PostgreSQL service connection).*

---

## 8. API and Frontend Integration Strategy

### 8.1 Standard API Envelope Specification
All new endpoints must return a strictly typed JSON envelope conforming to:

```typescript
// backend/src/types/apiResponse.ts
export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  meta?: {
    total?: number;
    page?: number;
    limit?: number;
    timestamp: string;
  };
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;       // e.g., 'UNAUTHORIZED', 'CLASH_DETECTED', 'SANDBOX_TIMEOUT'
    message: string;
    details?: unknown;
  };
}

export type ApiResponse<T> = ApiSuccessResponse<T> | ApiErrorResponse;
```

### 8.2 Standard Authentication & Tenant Context Middleware Stack
Every route must be secured by the established authentication pipeline:

```typescript
import { Router } from 'express';
import { authenticateFirebaseUser, requireRole } from '../../middleware/auth.middleware';

const router = Router();

// Apply auth to all feature routes
router.use(authenticateFirebaseUser);

// Faculty & HOD restricted action
router.post(
  '/generate-paper',
  requireRole(['faculty', 'hod', 'college_admin']),
  examStudioController.generatePaper
);
```

---

## 9. Testing and Quality Checklist

Before any feature branch can be merged into `integration/v2-core`, it must pass this 6-stage Quality Verification Gate:

```mermaid
flowchart LR
    G1["1. TypeScript Type Check (tsc --noEmit)"] --> G2["2. ESLint Validation (npm run lint)"]
    G2 --> G3["3. Automated Unit & Integration Tests (Vitest)"]
    G3 --> G4["4. Tenant Isolation & IDOR Security Audit"]
    G4 --> G5["5. Frontend Production Build (npm run build)"]
    G5 --> G6["6. Database Migration Rollback Verification"]
```

### Verification Checklist:
- [ ] **Type Safety:** Backend and frontend run zero TypeScript errors (`tsc --noEmit` exits with 0).
- [ ] **Linter:** No unused variables, missing hook dependencies, or unhandled promises (`npm run lint` passes).
- [ ] **Multi-Tenancy Guard:** Verified that no query retrieves records without filtering by `req.user.college_id`.
- [ ] **IDOR Protection:** Verified that a user cannot access another student's submission or another faculty's draft exam paper by altering UUID path parameters.
- [ ] **No Direct Shared File Edits:** Git diff contains zero modifications to `App.tsx`, `app.ts`, `schema.prisma` (only local feature files and manifest registrations).
- [ ] **BigInt Resilience:** All BigInt and Decimal properties explicitly transformed to `string` or `number` prior to API serialization.
- [ ] **Production Build:** `npm run build` succeeds on Vite frontend in < 15 seconds.

---

## 10. Recommended Implementation Order and Dependencies

The 5 features exhibit specific technical dependencies. Developing them in the proper sequence ensures shared foundations exist before dependent features integrate with them.

```mermaid
flowchart TD
    Phase0["Phase 0: Architecture Stabilization (Days 1-2)
    • Refactor app.ts to use Pluggable Router
    • Implement Dynamic Navigation Registry
    • Harmonize 6 untracked tables into Prisma schema"]

    Phase0 --> Phase1A["Feature 4: Intelligent Timetable Optimizer
    (Independent Domain Logic & Algorithmic Solver)"]
    Phase0 --> Phase1B["Feature 5: Research & Innovation Workspace
    (Independent Data Entity & NAAC/NIRF Models)"]

    Phase1A --> Phase2A["Feature 3: AI Exam & Question Paper Studio
    (Uses Subject/Topic hierarchies & Syllabus Data)"]
    Phase1B --> Phase2B["Feature 2: AI Coding Laboratory
    (Requires Sandboxed Runner & Monaco Integration)"]

    Phase2A & Phase2B --> Phase3["Feature 1: AI Academic Copilot
    (Integrates with ALL 4 features as the intelligent multi-agent orchestrator)"]

    Phase3 --> Phase4["Phase 4: Unified Staging Integration (Days 13-15)
    • End-to-end integration tests on integration/v2-core
    • Load & security penetration testing
    • Final merge to main (v2.0.0-release)"]
```

### 10.1 Detailed Implementation Timeline

| Phase | Duration | Scope & Feature Focus | Dependencies & Pre-requisites |
| :--- | :--- | :--- | :--- |
| **Phase 0** | **Days 1–2** | **Foundation & Conflict Elimination**<br>- Add Pluggable Navigation Registry to frontend.<br>- Add Pluggable Route Loader to Express backend.<br>- Integrate 6 raw SQL tables into `schema.prisma`. | None. Completed directly on `integration/v2-core`. |
| **Phase 1** | **Days 3–6** | **Parallel Development (Independent Engines)**<br>- **Feature 4:** `feature/timetable-optimizer`<br>- **Feature 5:** `feature/research-workspace` | Phase 0 completed. Zero cross-feature dependencies between 4 and 5. |
| **Phase 2** | **Days 7–10** | **Academic & Laboratory Tooling**<br>- **Feature 3:** `feature/ai-exam-studio`<br>- **Feature 2:** `feature/ai-coding-lab` | Can consume Question Bank and Subject entities established in Phase 0. |
| **Phase 3** | **Days 11–12** | **AI Academic Copilot**<br>- **Feature 1:** `feature/ai-academic-copilot` | Copilot hooks into Tool APIs created by Features 2, 3, 4, and 5 to act as the universal assistant. |
| **Phase 4** | **Days 13–15** | **Staging Merge, Verification & Release**<br>- Sequential PR merges into `integration/v2-core`.<br>- Database migration execution on staging database.<br>- Final PR merge from `integration/v2-core` to `main`. | All 5 feature branch quality checklists approved. |

---

## 11. Authoritative Sign-Off & Next Steps

This document represents the canonical software architecture and multi-developer conflict prevention specification for the College LMS platform. 

### Action Items for Team Leads:
1. Complete **Phase 0 Foundation** on `integration/v2-core` (Dynamic Navigation and Route Loader refactoring).
2. Create the 5 isolated feature branches off `integration/v2-core`.
3. Provide each developer team with their designated module boundaries and this conflict prevention manual.
