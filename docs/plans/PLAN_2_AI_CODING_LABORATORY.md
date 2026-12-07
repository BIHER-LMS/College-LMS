# Feature Implementation Plan: AI Coding Laboratory
**Document Reference:** `docs/plans/PLAN_2_AI_CODING_LABORATORY.md`  
**Git Branch:** `feature/ai-coding-lab`  
**Integration Target:** `integration/v2-core`  
**Target Roles:** Student, Faculty, Head of Department (HOD)  
**Status:** Ready for Engineering Implementation  

---

## 1. Executive Summary & Scope Definition

### 1.1 Mission & Value Proposition
The **AI Coding Laboratory** equips the College LMS with an industrial-grade, browser-based integrated development environment (IDE) and automated evaluation engine. It enables computer science and engineering programs to conduct interactive programming labs, practical coding assignments, and automated skill assessments without requiring local developer environment setup.
- **For Students:** An interactive code editor supporting Python, Java, C++, and JavaScript with real-time compilation, test case verification, output diff visualizer, and a Socratic AI coding coach that explains compiler errors and algorithmic bottlenecks without spoiling solutions.
- **For Faculty:** Comprehensive problem authoring suite with test case generators (public and hidden), plagiarism analysis hooks, starter code templates, and automated batch grading.
- **For HODs:** Departmental coding proficiency benchmarks, language popularity distributions, and real-time lab session monitoring.

```mermaid
flowchart TD
    StudentUI["Monaco Code Editor Workspace (React 19)"] --> RunnerUI["Test Runner & Console Tabs"]
    RunnerUI -->|Code + Language + ProblemId| SubmitAPI["/api/coding-lab/submit"]
    SubmitAPI --> Gateway["auth.middleware.ts (Firebase Admin + Postgres AuthedUser)"]
    Gateway --> Controller["codingLab.controller.ts"]
    Controller --> Service["codingLab.service.ts"]
    
    Service --> SandboxEngine["Sandbox Execution Queue (Judge0 / Piston Engine)"]
    
    subgraph SandboxBoundary["Containerized Execution Sandbox (Isolated Environment)"]
        DockerWorker["Worker Container (No Net Egress, 256MB RAM, 2s Timeout)"]
        Compiler["Language Runtime: Python 3.12 / GCC 13 / OpenJDK 21 / Node 22"]
        DockerWorker --> Compiler
    end

    SandboxEngine --> SandboxBoundary
    SandboxBoundary --> Evaluator["Output & Memory / Execution Time Diff Evaluator"]
    Evaluator --> DB[("coding_submissions (Prisma 5)")]
    
    Service --> AICoach["Socratic AI Code Reviewer (Groq LLM)"]
    AICoach --> DB
    DB --> StudentUI
```

### 1.2 User Personas & Core Journeys
1. **Student Lab Execution Journey:** A student opens "Lab Exercise 4: Binary Search Tree Inversion". The split-pane UI presents the problem statement on the left (with LaTeX constraints and sample I/O) and the Monaco editor on the right with starter Python code. The student writes their solution, clicks **Run Code**, and passes 2 public test cases. They click **Submit Assignment**, which executes against 10 hidden edge-case tests (e.g. empty tree, skewed tree). The system returns an immediate score of `100/100` with execution telemetry (12ms, 14MB).
2. **AI Code Hint & Debugging Journey:** A student encounters a cryptic `IndexError: list index out of range` in C++. Instead of getting stuck, they click **Ask AI Coach**. The AI Socratic Coach analyzes their AST and loops, asking: *"Notice your while loop on line 24: what happens to pointer `r` when the array size is odd?"*—guiding the student to fix their off-by-one bug without giving the solution code.
3. **Faculty Problem Authoring Journey:** A faculty member creates a new problem: sets title, difficulty, time limit (2000ms), starter code templates for 4 languages, adds 3 public test cases and 10 hidden test cases (uploaded via `.txt` or `.json`), and assigns it to "Data Structures - Section A".

### 1.3 Boundary & Non-Goals
- **Non-Goals:**
  - The sandbox is NOT a general-purpose terminal with shell access or internet access.
  - The sandbox will NOT persist long-running background daemon processes (max timeout is strictly 5000ms).
  - The AI coach will NEVER output complete replacement code snippets that satisfy the problem.

---

## 2. Architecture & Technical Design

### 2.1 Technology Stack & Dependencies
- **Frontend:**
  - `@monaco-editor/react` `^4.6.0` (VS Code editor engine in React)
  - `xterm` `^5.3.0` & `xterm-addon-fit` (for realistic terminal stdout/stderr emulation)
  - `split.js` or `react-resizable-panels` `^2.1.7` (smooth multi-pane layout)
  - Tailwind CSS `v4` with Daylight brand tokens
  - `canvas-confetti` (for submission success celebration)
- **Backend:**
  - Express `4.21.2` with TypeScript `5.7.2`
  - Prisma ORM `5.22.0`
  - Sandbox Engine: Integration with **Judge0 CE / Piston API** (HTTP REST adapter) or self-hosted isolated Docker runner
  - Groq SDK `0.9.1` (`openai/gpt-oss-120b`) for Socratic coaching

### 2.2 System Modules & Directory Structure
```
backend/src/modules/coding-lab/
├── codingLab.routes.ts              # Express route declarations
├── codingLab.controller.ts          # Request validation and response dispatch
├── codingLab.service.ts             # Orchestrator for evaluation & AI coaching
├── codingLab.repository.ts          # Database operations for problems & submissions
├── sandbox/
│   ├── sandboxRunner.ts             # Abstract execution runner interface
│   ├── judge0Adapter.ts             # Judge0 / Piston REST API client
│   └── testEvaluator.ts             # Diff and time/memory comparison logic
├── ai/
│   ├── codeCoach.ts                 # Socratic hint generator
│   └── complexityAnalyzer.ts        # Algorithmic big-O estimator
└── types/
    └── codingLab.types.ts           # Interfaces & types

frontend/src/modules/coding-lab/
├── index.ts                         # Navigation registration and exports
├── pages/
│   ├── ProblemListPage.tsx          # Filterable problem catalog
│   ├── CodingWorkspacePage.tsx      # Split-pane interactive IDE
│   └── FacultyProblemEditorPage.tsx # Problem creation & test case manager
├── components/
│   ├── CodeEditor.tsx               # Monaco editor wrapper with theme switching
│   ├── ProblemDescription.tsx       # Markdown problem statement viewer
│   ├── TestCaseRunner.tsx           # Public/Hidden test case tab viewer
│   ├── ExecutionOutput.tsx          # Stdout, Stderr, and compilation error viewer
│   └── AiCoachDrawer.tsx            # Socratic hint chat & complexity breakdown
├── store/
│   └── codingLabSlice.ts            # Redux store for code buffers, status, results
└── services/
    └── codingLabApi.ts              # API client methods
```

---

## 3. Database Schema & Data Modeling

### 3.1 Prisma Models (`schema.prisma`)
```prisma
// ==========================================
// FEATURE: AI CODING LABORATORY
// ==========================================

model CodingProblem {
  id              String             @id @default(uuid()) @db.Uuid
  collegeId       String             @map("college_id") @db.Uuid
  subjectId       String             @map("subject_id") @db.Uuid
  facultyId       String             @map("faculty_id") @db.Uuid
  title           String             @db.VarChar(255)
  slug            String             @db.VarChar(255)
  difficulty      String             @db.VarChar(20) // 'easy' | 'medium' | 'hard'
  description     String             @db.Text
  constraints     String             @db.Text
  starterCode     Json               @map("starter_code") // { python: "...", cpp: "...", java: "..." }
  timeLimitMs     Int                @default(2000) @map("time_limit_ms")
  memLimitKb      Int                @default(262144) @map("mem_limit_kb") // 256MB
  isPublished     Boolean            @default(true) @map("is_published")
  createdAt       DateTime           @default(now()) @map("created_at")
  updatedAt       DateTime           @updatedAt @map("updated_at")

  college         College            @relation(fields: [collegeId], references: [id], onDelete: Cascade)
  subject         Subject            @relation(fields: [subjectId], references: [id], onDelete: Cascade)
  faculty         User               @relation("FacultyAuthoredProblems", fields: [facultyId], references: [id], onDelete: Cascade)
  testCases       CodingTestCase[]
  submissions     CodingSubmission[]

  @@unique([collegeId, slug])
  @@index([subjectId, difficulty])
  @@map("coding_problems")
}

model CodingTestCase {
  id              String        @id @default(uuid()) @db.Uuid
  problemId       String        @map("problem_id") @db.Uuid
  input           String        @db.Text
  expectedOutput  String        @map("expected_output") @db.Text
  isHidden        Boolean       @default(false) @map("is_hidden")
  points          Int           @default(10)
  explanation     String?       @db.Text
  createdAt       DateTime      @default(now()) @map("created_at")

  problem         CodingProblem @relation(fields: [problemId], references: [id], onDelete: Cascade)

  @@index([problemId, isHidden])
  @@map("coding_test_cases")
}

model CodingSubmission {
  id              String        @id @default(uuid()) @db.Uuid
  problemId       String        @map("problem_id") @db.Uuid
  studentId       String        @map("student_id") @db.Uuid
  collegeId       String        @map("college_id") @db.Uuid
  language        String        @db.VarChar(50) // 'python' | 'cpp' | 'java' | 'javascript'
  sourceCode      String        @map("source_code") @db.Text
  status          String        @db.VarChar(50) // 'accepted' | 'wrong_answer' | 'time_limit_exceeded' | 'runtime_error' | 'compilation_error'
  passedTests     Int           @map("passed_tests")
  totalTests      Int           @map("total_tests")
  score           Float         @default(0.0)
  runtimeMs       Int?          @map("runtime_ms")
  memoryKb        Int?          @map("memory_kb")
  stderr          String?       @db.Text
  testResults     Json?         @map("test_results") // [{ testCaseId, passed, actualOutput, timeMs }]
  aiReview        Json?         @map("ai_review") // { complexity: "O(n)", advice: "...", suggestions: [...] }
  createdAt       DateTime      @default(now()) @map("created_at")

  problem         CodingProblem @relation(fields: [problemId], references: [id], onDelete: Cascade)
  student         User          @relation(fields: [studentId], references: [id], onDelete: Cascade)
  college         College       @relation(fields: [collegeId], references: [id], onDelete: Cascade)

  @@index([problemId, studentId])
  @@index([collegeId, status])
  @@map("coding_submissions")
}

model CodingHint {
  id              String        @id @default(uuid()) @db.Uuid
  submissionId    String?       @map("submission_id") @db.Uuid
  problemId       String        @map("problem_id") @db.Uuid
  studentId       String        @map("student_id") @db.Uuid
  hintPrompt      String        @map("hint_prompt") @db.Text
  hintResponse    String        @map("hint_response") @db.Text
  createdAt       DateTime      @default(now()) @map("created_at")

  student         User          @relation(fields: [studentId], references: [id], onDelete: Cascade)

  @@index([problemId, studentId])
  @@map("coding_hints")
}
```

### 3.2 SQL Migration & Supabase RLS Policies
```sql
-- Migration: 20261120000005_add_coding_lab.sql

CREATE TABLE "coding_problems" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "college_id" UUID NOT NULL,
    "subject_id" UUID NOT NULL,
    "faculty_id" UUID NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "difficulty" VARCHAR(20) NOT NULL,
    "description" TEXT NOT NULL,
    "constraints" TEXT NOT NULL,
    "starter_code" JSONB NOT NULL,
    "time_limit_ms" INTEGER NOT NULL DEFAULT 2000,
    "mem_limit_kb" INTEGER NOT NULL DEFAULT 262144,
    "is_published" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "coding_problems_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "coding_test_cases" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "problem_id" UUID NOT NULL,
    "input" TEXT NOT NULL,
    "expected_output" TEXT NOT NULL,
    "is_hidden" BOOLEAN NOT NULL DEFAULT false,
    "points" INTEGER NOT NULL DEFAULT 10,
    "explanation" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "coding_test_cases_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "coding_submissions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "problem_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "college_id" UUID NOT NULL,
    "language" VARCHAR(50) NOT NULL,
    "source_code" TEXT NOT NULL,
    "status" VARCHAR(50) NOT NULL,
    "passed_tests" INTEGER NOT NULL,
    "total_tests" INTEGER NOT NULL,
    "score" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "runtime_ms" INTEGER,
    "memory_kb" INTEGER,
    "stderr" TEXT,
    "test_results" JSONB,
    "ai_review" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "coding_submissions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "coding_hints" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "submission_id" UUID,
    "problem_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "hint_prompt" TEXT NOT NULL,
    "hint_response" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "coding_hints_pkey" PRIMARY KEY ("id")
);

-- Constraints & Foreign Keys
ALTER TABLE "coding_problems" ADD CONSTRAINT "coding_problems_college_id_fkey" FOREIGN KEY ("college_id") REFERENCES "colleges"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "coding_problems" ADD CONSTRAINT "coding_problems_subject_id_fkey" FOREIGN KEY ("subject_id") REFERENCES "subjects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "coding_problems" ADD CONSTRAINT "coding_problems_faculty_id_fkey" FOREIGN KEY ("faculty_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "coding_problems" ADD CONSTRAINT "coding_problems_college_slug_key" UNIQUE ("college_id", "slug");

ALTER TABLE "coding_test_cases" ADD CONSTRAINT "coding_test_cases_problem_id_fkey" FOREIGN KEY ("problem_id") REFERENCES "coding_problems"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "coding_submissions" ADD CONSTRAINT "coding_submissions_problem_id_fkey" FOREIGN KEY ("problem_id") REFERENCES "coding_problems"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "coding_submissions" ADD CONSTRAINT "coding_submissions_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "coding_submissions" ADD CONSTRAINT "coding_submissions_college_id_fkey" FOREIGN KEY ("college_id") REFERENCES "colleges"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "coding_hints" ADD CONSTRAINT "coding_hints_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- RLS Enforcement
ALTER TABLE "coding_problems" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "coding_test_cases" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "coding_submissions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "coding_hints" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "deny_anon_all_coding_problems" ON "coding_problems" AS RESTRICTIVE FOR ALL TO anon USING (false);
CREATE POLICY "deny_auth_all_coding_problems" ON "coding_problems" AS RESTRICTIVE FOR ALL TO authenticated USING (false);

CREATE POLICY "deny_anon_all_coding_test_cases" ON "coding_test_cases" AS RESTRICTIVE FOR ALL TO anon USING (false);
CREATE POLICY "deny_auth_all_coding_test_cases" ON "coding_test_cases" AS RESTRICTIVE FOR ALL TO authenticated USING (false);

CREATE POLICY "deny_anon_all_coding_submissions" ON "coding_submissions" AS RESTRICTIVE FOR ALL TO anon USING (false);
CREATE POLICY "deny_auth_all_coding_submissions" ON "coding_submissions" AS RESTRICTIVE FOR ALL TO authenticated USING (false);

CREATE POLICY "deny_anon_all_coding_hints" ON "coding_hints" AS RESTRICTIVE FOR ALL TO anon USING (false);
CREATE POLICY "deny_auth_all_coding_hints" ON "coding_hints" AS RESTRICTIVE FOR ALL TO authenticated USING (false);
```

---

## 4. Backend Implementation Details

### 4.1 Sandboxed Execution Engine (`sandbox/judge0Adapter.ts`)
The execution sandbox interfaces with standard Judge0 or Piston APIs with strict limits:
```typescript
import axios from 'axios';

export interface SandboxExecutionRequest {
  sourceCode: string;
  languageId: number; // 71: Python, 54: C++, 62: Java, 63: JavaScript
  stdin: string;
  timeLimitMs: number;
  memoryLimitKb: number;
}

export interface SandboxExecutionResponse {
  stdout: string | null;
  stderr: string | null;
  compileOutput: string | null;
  status: 'ACCEPTED' | 'TIME_LIMIT_EXCEEDED' | 'MEMORY_LIMIT_EXCEEDED' | 'RUNTIME_ERROR' | 'COMPILATION_ERROR';
  timeMs: number;
  memoryKb: number;
}

export class Judge0Adapter {
  private endpoint = process.env.SANDBOX_API_URL || 'http://localhost:2358';
  private apiKey = process.env.SANDBOX_API_KEY || '';

  async execute(req: SandboxExecutionRequest): Promise<SandboxExecutionResponse> {
    const response = await axios.post(
      `${this.endpoint}/submissions?wait=true`,
      {
        source_code: Buffer.from(req.sourceCode).toString('base64'),
        language_id: req.languageId,
        stdin: Buffer.from(req.stdin).toString('base64'),
        cpu_time_limit: req.timeLimitMs / 1000,
        memory_limit: req.memoryLimitKb
      },
      {
        headers: {
          'Content-Type': 'application/json',
          ...(this.apiKey ? { 'X-Auth-Token': this.apiKey } : {})
        },
        timeout: req.timeLimitMs + 3000
      }
    );

    const data = response.data;
    const decode = (str: string | null) => str ? Buffer.from(str, 'base64').toString('utf8') : null;

    let status: SandboxExecutionResponse['status'] = 'ACCEPTED';
    if (data.status.id === 5) status = 'TIME_LIMIT_EXCEEDED';
    else if (data.status.id === 6) status = 'COMPILATION_ERROR';
    else if (data.status.id >= 7 && data.status.id <= 12) status = 'RUNTIME_ERROR';

    return {
      stdout: decode(data.stdout),
      stderr: decode(data.stderr),
      compileOutput: decode(data.compile_output),
      status,
      timeMs: Math.round(parseFloat(data.time || '0') * 1000),
      memoryKb: data.memory || 0
    };
  }
}

export const judge0Adapter = new Judge0Adapter();
```

### 4.2 Socratic AI Code Coach (`ai/codeCoach.ts`)
```typescript
import Groq from 'groq-sdk';

export class CodeCoach {
  private groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

  async generateHint(params: {
    problemTitle: string;
    description: string;
    language: string;
    sourceCode: string;
    studentQuestion: string;
    lastStderr?: string;
  }): Promise<string> {
    const prompt = `You are a Socratic Computer Science Teaching Assistant in a college lab.
Problem: ${params.problemTitle}
Language: ${params.language}
Student Code:
\`\`\`${params.language}
${params.sourceCode}
\`\`\`
${params.lastStderr ? `Compiler/Runtime Error:\n${params.lastStderr}` : ''}
Student asks: "${params.studentQuestion}"

PEDAGOGICAL RULES:
1. NEVER output direct replacement code or full functions.
2. Ask 1-2 guiding questions about algorithmic logic, loop bounds, or edge cases.
3. Keep the tone encouraging, technical, and concise (< 150 words).`;

    const res = await this.groq.chat.completions.create({
      model: 'openai/gpt-oss-120b',
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.3
    });

    return res.choices[0]?.message?.content || 'Consider checking your array boundary conditions.';
  }
}

export const codeCoach = new CodeCoach();
```

---

## 5. Frontend Implementation Details

### 5.1 Split-Pane Workspace UI Architecture
```
<CodingWorkspacePage>
  ├── <WorkspaceNavbar> (Problem title, Language selector, Theme picker, [Run], [Submit])
  └── <SplitPane (Horizontal)>
        ├── Left Pane (50% default width)
        │     ├── <TabNav> (Problem Statement | Submissions | AI Coach)
        │     ├── <ProblemDescription> (GFM Markdown, Constraints, Sample I/O)
        │     ├── <SubmissionHistoryList>
        │     └── <AiCoachDrawer> (Chat thread with Socratic tutor)
        └── Right Pane (50% default width)
              ├── <SplitPane (Vertical)>
              │     ├── Top (70%): <CodeEditor (Monaco)>
              │     └── Bottom (30%): <ConsolePanel>
              │           ├── <TabNav> (Test Cases | Output | Stderr)
              │           ├── <TestCaseRunner> (Pass/Fail chips, diff view)
              │           └── <ExecutionOutput> (Stdout with monospace typography)
```

---

## 6. API Contracts & Endpoints Specification

### 6.1 `POST /api/coding-lab/run` (Playground Test Run)
- **Auth:** Bearer Token (Authenticated Student/Faculty)
- **Request Body:**
```json
{
  "problemId": "5d2e3f4a-1111-2222-3333-444455556666",
  "language": "python",
  "sourceCode": "def invertTree(root):\n    if not root: return None\n    root.left, root.right = invertTree(root.right), invertTree(root.left)\n    return root"
}
```
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "status": "ACCEPTED",
    "passedTests": 2,
    "totalTests": 2,
    "runtimeMs": 18,
    "memoryKb": 12840,
    "testResults": [
      {
        "testCaseId": "tc-1",
        "input": "[4,2,7,1,3,6,9]",
        "expected": "[4,7,2,9,6,3,1]",
        "actual": "[4,7,2,9,6,3,1]",
        "passed": true,
        "runtimeMs": 9
      },
      {
        "testCaseId": "tc-2",
        "input": "[2,1,3]",
        "expected": "[2,3,1]",
        "actual": "[2,3,1]",
        "passed": true,
        "runtimeMs": 9
      }
    ]
  }
}
```

### 6.2 `POST /api/coding-lab/submit` (Formal Submission)
- **Auth:** Bearer Token (Enrolled Student)
- Evaluates against all public + hidden test cases, records grade in `coding_submissions`.
- **Response (`201 Created`):**
```json
{
  "success": true,
  "data": {
    "submissionId": "7a8b9c0d-9999-8888-7777-666655554444",
    "status": "accepted",
    "score": 100.0,
    "passedTests": 12,
    "totalTests": 12,
    "runtimeMs": 24,
    "memoryKb": 14120,
    "aiReview": {
      "timeComplexity": "O(N)",
      "spaceComplexity": "O(H) recursion stack",
      "praise": "Clean recursive tree traversal with optimal swap unpacking."
    }
  }
}
```

---

## 7. Security, Multi-Tenancy & Performance

1. **Security Isolation:**
   - Under no circumstances are student submissions executed directly on the Node.js server.
   - All executions occur inside containerized environments with disabled networking (`--network none`) and strict process limits (`--pids-limit 64`).
2. **Hidden Test Privacy:**
   - Hidden test case inputs and expected outputs are **never sent to the client browser**.
   - The API returns only `passed: boolean`, masked output, and execution time for hidden tests.
3. **Tenant Boundary:**
   - Submissions and problems are strictly partitioned by `collegeId`.

---

## 8. Step-by-Step Task Breakdown & Milestones

- [ ] **Milestone 1: Data Model & Sandbox Bridge (Days 1–2)**
  - [ ] Add Prisma models (`CodingProblem`, `CodingTestCase`, `CodingSubmission`, `CodingHint`).
  - [ ] Run migration and apply Supabase RLS policies.
  - [ ] Implement `judge0Adapter.ts` with timeout & memory safeguards.
  - [ ] Write unit tests verifying execution output parsing.
- [ ] **Milestone 2: Problem Management & Evaluation (Days 3–4)**
  - [ ] Implement `codingLab.service.ts` for evaluation and diff checking.
  - [ ] Build faculty problem creation APIs and test case bulk upload.
  - [ ] Implement `codeCoach.ts` with Socratic pedagogical system prompt.
- [ ] **Milestone 3: Monaco IDE Frontend (Days 5–6)**
  - [ ] Integrate `@monaco-editor/react` with syntax highlighting and theme toggling.
  - [ ] Implement split-pane workspace with terminal output tab.
  - [ ] Build diff viewer highlighting whitespace and mismatching outputs.
- [ ] **Milestone 4: Verification & Integration (Day 7)**
  - [ ] Test infinite loop resilience (verifying `TIME_LIMIT_EXCEEDED` after 2s).
  - [ ] Register `AI Coding Lab` in dynamic navigation registry.

---

## 9. Testing & Quality Acceptance Checklist

- [ ] **Security Sandbox Check:** Malicious code (e.g. `import os; os.system("whoami")` or network socket requests) fails safely without exposing server environment.
- [ ] **Timeout Guard:** Infinite loops terminate cleanly within 2000ms with a clear user alert.
- [ ] **Hidden Test Integrity:** Chrome DevTools network tab reveals no hidden test answers.
- [ ] **No Merge Conflicts:** All modifications isolated to `backend/src/modules/coding-lab/` and `frontend/src/modules/coding-lab/`.
