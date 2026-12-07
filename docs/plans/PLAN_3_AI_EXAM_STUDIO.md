# Feature Implementation Plan: AI Examination & Question Paper Studio
**Document Reference:** `docs/plans/PLAN_3_AI_EXAM_STUDIO.md`  
**Git Branch:** `feature/ai-exam-studio`  
**Integration Target:** `integration/v2-core`  
**Target Roles:** Faculty, Head of Department (HOD), Controller of Examinations (COE), College Admin  
**Status:** Ready for Engineering Implementation  

---

## 1. Executive Summary & Scope Definition

### 1.1 Mission & Value Proposition
The **AI Examination & Question Paper Studio** provides a comprehensive, Outcome-Based Education (OBE) compliant question paper authoring, categorization, blueprint specification, AI-powered question synthesis, and formal examination paper publishing suite.
- **For Faculty:** Curate rich Question Banks tagged with Bloom's Taxonomy cognitive levels (L1–L6) and Course Outcomes (CO1–CO5); configure custom examination blueprints; and generate high-quality, novel, non-plagiarized examination papers in one click with model solutions and marking schemes.
- **For HODs & COE:** Enforce institutional examination standards (e.g., AICTE/NBA/ABET compliance), review draft question papers through an audit workflow, and approve/lock finalized papers.
- **For the Institution:** Instant generation of official, print-ready examination PDFs formatted with institutional headers, watermarks, question matrices, and LaTeX mathematical expressions.

```mermaid
flowchart TD
    FacultyUI["Exam Studio UI (React 19)"] --> BankManager["Question Bank Repository (Bloom L1-L6, CO/PO)"]
    FacultyUI --> BlueprintBuilder["Exam Blueprint Builder (Marks, Choice, Bloom Weights)"]
    
    BlueprintBuilder --> GenAPI["POST /api/exam-studio/generate-paper"]
    GenAPI --> Gateway["auth.middleware.ts (Firebase Admin + PostgreSQL User Mapping)"]
    Gateway --> Controller["examStudio.controller.ts"]
    Controller --> Service["examStudio.service.ts"]
    
    Service --> BankFilter["Question Bank Selector (Prisma 5)"]
    Service --> GroqSynthesizer["Groq LLM (Generates Novel Questions to Blueprint Spec)"]
    Service --> PaperAssembler["Paper Assembler & Marks Validator"]
    
    PaperAssembler --> DraftRecord[("generated_question_papers (Draft)")]
    DraftRecord --> ReviewUI["Faculty Interactive Paper Editor (Drag & Drop / Swap)"]
    ReviewUI --> SubmitApproval["Submit for HOD / COE Approval"]
    
    SubmitApproval --> HodWorkflow["HOD Review & Approval Flow"]
    HodWorkflow --> PDFExporter["Print-Ready PDF / DOCX Exporter (with College Letterhead)"]
```

### 1.2 User Personas & Core Journeys
1. **Blueprint & Paper Generation Journey (Faculty):** A faculty member selects "Database Management Systems (CS304)". They create an exam blueprint:
   - Part A: 10 questions x 2 marks = 20 marks (Compulsory, Bloom L1-L2).
   - Part B: 5 questions x 13 marks = 65 marks (Internal choice "Either/Or", Bloom L3-L4).
   - Part C: 1 question x 15 marks = 15 marks (Application/Design, Bloom L5-L6).
   Total: 100 marks. They click **Generate with AI**. The studio selects 8 existing questions from their Question Bank and synthesizes 8 novel scenario-based questions via Groq LLM, outputting a complete, balanced draft question paper in 6 seconds.
2. **Interactive Paper Editing Journey:** The faculty reviews the draft. Question 4B seems too difficult. The faculty clicks **Swap Question**, and the studio queries the bank for alternative questions covering the same topic, Bloom level, and marks. The paper recalculates marks dynamically.
3. **Approval & Institutional Export Journey (HOD):** The HOD receives a notification to review the paper. They verify the Bloom distribution chart (40% Knowledge/Comprehension, 40% Application/Analysis, 20% Evaluation/Synthesis). The HOD approves the paper. The Controller of Examinations clicks **Export Official PDF**, which renders a formatted examination paper complete with college crest, exam date, course code, and invigilator signature boxes.

---

## 2. Architecture & Technical Design

### 2.1 Technology Stack & Dependencies
- **Frontend:**
  - React `19.0.0`
  - Redux Toolkit `2.5.0`
  - `@hello-pangea/dnd` or `dnd-kit` (accessible drag-and-drop question ordering)
  - `recharts` `^2.15.0` (for Bloom's Taxonomy radar and bar distributions)
  - `katex` (formula rendering in math/engineering questions)
  - Tailwind CSS `v4` with Daylight design tokens
- **Backend:**
  - Express `4.21.2` with TypeScript `5.7.2`
  - Prisma ORM `5.22.0`
  - Groq SDK `0.9.1` (`openai/gpt-oss-120b`) for question synthesis
  - `pdfkit` / `puppeteer-core` for vector-perfect PDF generation
  - `docx` `^8.5.0` for Microsoft Word editable exports

### 2.2 System Modules & Directory Structure
```
backend/src/modules/exam-studio/
├── examStudio.routes.ts             # Pluggable route handlers
├── examStudio.controller.ts         # Request validation & dispatch
├── examStudio.service.ts            # Orchestration logic (Blueprints, AI, Assembly)
├── examStudio.repository.ts         # Database operations for questions & papers
├── services/
│   ├── aiQuestionGenerator.ts       # Groq LLM prompts for question synthesis
│   ├── blueprintValidator.ts        # Algorithmic check for marks and Bloom distributions
│   └── pdfExportService.ts          # Institutional PDF layout and LaTeX renderer
└── types/
    └── examStudio.types.ts          # Shared TypeScript interfaces

frontend/src/modules/exam-studio/
├── index.ts                         # Navigation registration and exports
├── pages/
│   ├── QuestionBankPage.tsx         # Question Bank repository with search & filter
│   ├── BlueprintListPage.tsx        # Blueprint configuration dashboard
│   ├── PaperGeneratorPage.tsx       # 1-Click generation wizard
│   └── PaperEditorPage.tsx          # Drag-and-drop question review & swap editor
├── components/
│   ├── BloomBadge.tsx               # Color-coded L1-L6 cognitive level pill
│   ├── BlueprintConfigurator.tsx    # Dynamic Part A / Part B section builder
│   ├── BloomDistributionChart.tsx   # Recharts radar/bar chart of cognitive balance
│   ├── QuestionCard.tsx             # Card with question text, rubrics, and swap actions
│   └── ApprovalModal.tsx            # HOD review approval modal
├── store/
│   └── examStudioSlice.ts           # Redux slice for bank, active blueprint, and paper
└── services/
    └── examStudioApi.ts             # Axios API wrapper
```

---

## 3. Database Schema & Data Modeling

### 3.1 Prisma Models (`schema.prisma`)
```prisma
// ==========================================
// FEATURE: AI EXAMINATION & QUESTION STUDIO
// ==========================================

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
  questionType   String        @map("question_type") @db.VarChar(50) // 'mcq' | 'short' | 'essay' | 'numerical'
  questionText   String        @map("question_text") @db.Text
  markingScheme  String?       @map("marking_scheme") @db.Text
  modelAnswer    String?       @map("model_answer") @db.Text
  options        Json?         // [{ label: 'A', text: '...' }] for MCQs
  difficulty     String        @default("medium") @db.VarChar(20) // 'easy' | 'medium' | 'hard'
  createdAt      DateTime      @default(now()) @map("created_at")
  updatedAt      DateTime      @updatedAt @map("updated_at")

  bank           QuestionBank  @relation(fields: [bankId], references: [id], onDelete: Cascade)
  topic          Topic?        @relation(fields: [topicId], references: [id], onDelete: SetNull)

  @@index([bankId, bloomLevel])
  @@index([bankId, courseOutcome])
  @@map("questions")
}

model ExamBlueprint {
  id             String                   @id @default(uuid()) @db.Uuid
  collegeId      String                   @map("college_id") @db.Uuid
  subjectId      String                   @map("subject_id") @db.Uuid
  createdById    String                   @map("created_by_id") @db.Uuid
  title          String                   @db.VarChar(255)
  totalMarks     Int                      @map("total_marks")
  durationMin    Int                      @map("duration_min")
  sectionsConfig Json                     @map("sections_config") // [{ section: "Part A", count: 10, marksEach: 2, choice: "none" }, ...]
  bloomWeights   Json                     @map("bloom_weights") // { L1: 20, L2: 30, L3: 30, L4: 10, L5: 10, L6: 0 }
  coWeights      Json?                    @map("co_weights") // { CO1: 20, CO2: 25, ... }
  createdAt      DateTime                 @default(now()) @map("created_at")
  updatedAt      DateTime                 @updatedAt @map("updated_at")

  papers         GeneratedQuestionPaper[]
  college        College                  @relation(fields: [collegeId], references: [id], onDelete: Cascade)
  subject        Subject                  @relation(fields: [subjectId], references: [id], onDelete: Cascade)
  author         User                     @relation(fields: [createdById], references: [id], onDelete: Cascade)

  @@map("exam_blueprints")
}

model GeneratedQuestionPaper {
  id          String        @id @default(uuid()) @db.Uuid
  blueprintId String        @map("blueprint_id") @db.Uuid
  collegeId   String        @map("college_id") @db.Uuid
  createdById String        @map("created_by_id") @db.Uuid
  paperTitle  String        @map("paper_title") @db.VarChar(255)
  examCode    String        @map("exam_code") @db.VarChar(50)
  status      String        @default("draft") @db.VarChar(50) // 'draft' | 'under_review' | 'approved' | 'locked'
  paperData   Json          @map("paper_data") // Structured hierarchy: sections -> questions -> marks/Bloom
  pdfUrl      String?       @map("pdf_url")
  docxUrl     String?       @map("docx_url")
  approvedById String?      @map("approved_by_id") @db.Uuid
  approvedAt  DateTime?     @map("approved_at")
  createdAt   DateTime      @default(now()) @map("created_at")
  updatedAt   DateTime      @updatedAt @map("updated_at")

  blueprint   ExamBlueprint @relation(fields: [blueprintId], references: [id], onDelete: Cascade)
  college     College       @relation(fields: [collegeId], references: [id], onDelete: Cascade)
  author      User          @relation("AuthoredPapers", fields: [createdById], references: [id], onDelete: Cascade)
  approvedBy  User?         @relation("ApprovedPapers", fields: [approvedById], references: [id], onDelete: SetNull)

  @@index([collegeId, status])
  @@map("generated_question_papers")
}
```

### 3.2 SQL Migration & Supabase RLS Policies
```sql
-- Migration: 20261120000004_add_exam_studio.sql

CREATE TABLE "question_banks" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "college_id" UUID NOT NULL,
    "subject_id" UUID NOT NULL,
    "created_by_id" UUID NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "description" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "question_banks_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "questions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "bank_id" UUID NOT NULL,
    "topic_id" UUID,
    "bloom_level" VARCHAR(20) NOT NULL,
    "course_outcome" VARCHAR(50) NOT NULL,
    "marks" INTEGER NOT NULL DEFAULT 2,
    "question_type" VARCHAR(50) NOT NULL,
    "question_text" TEXT NOT NULL,
    "marking_scheme" TEXT,
    "model_answer" TEXT,
    "options" JSONB,
    "difficulty" VARCHAR(20) NOT NULL DEFAULT 'medium',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "questions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "exam_blueprints" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "college_id" UUID NOT NULL,
    "subject_id" UUID NOT NULL,
    "created_by_id" UUID NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "total_marks" INTEGER NOT NULL,
    "duration_min" INTEGER NOT NULL,
    "sections_config" JSONB NOT NULL,
    "bloom_weights" JSONB NOT NULL,
    "co_weights" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "exam_blueprints_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "generated_question_papers" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "blueprint_id" UUID NOT NULL,
    "college_id" UUID NOT NULL,
    "created_by_id" UUID NOT NULL,
    "paper_title" VARCHAR(255) NOT NULL,
    "exam_code" VARCHAR(50) NOT NULL,
    "status" VARCHAR(50) NOT NULL DEFAULT 'draft',
    "paper_data" JSONB NOT NULL,
    "pdf_url" TEXT,
    "docx_url" TEXT,
    "approved_by_id" UUID,
    "approved_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "generated_question_papers_pkey" PRIMARY KEY ("id")
);

-- Foreign Keys
ALTER TABLE "question_banks" ADD CONSTRAINT "question_banks_college_id_fkey" FOREIGN KEY ("college_id") REFERENCES "colleges"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "question_banks" ADD CONSTRAINT "question_banks_subject_id_fkey" FOREIGN KEY ("subject_id") REFERENCES "subjects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "question_banks" ADD CONSTRAINT "question_banks_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "questions" ADD CONSTRAINT "questions_bank_id_fkey" FOREIGN KEY ("bank_id") REFERENCES "question_banks"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "questions" ADD CONSTRAINT "questions_topic_id_fkey" FOREIGN KEY ("topic_id") REFERENCES "topics"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "exam_blueprints" ADD CONSTRAINT "exam_blueprints_college_id_fkey" FOREIGN KEY ("college_id") REFERENCES "colleges"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "exam_blueprints" ADD CONSTRAINT "exam_blueprints_subject_id_fkey" FOREIGN KEY ("subject_id") REFERENCES "subjects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "exam_blueprints" ADD CONSTRAINT "exam_blueprints_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "generated_question_papers" ADD CONSTRAINT "generated_question_papers_blueprint_id_fkey" FOREIGN KEY ("blueprint_id") REFERENCES "exam_blueprints"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "generated_question_papers" ADD CONSTRAINT "generated_question_papers_college_id_fkey" FOREIGN KEY ("college_id") REFERENCES "colleges"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "generated_question_papers" ADD CONSTRAINT "generated_question_papers_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "generated_question_papers" ADD CONSTRAINT "generated_question_papers_approved_by_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Supabase RLS Deny Policies
ALTER TABLE "question_banks" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "questions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "exam_blueprints" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "generated_question_papers" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "deny_anon_all_question_banks" ON "question_banks" AS RESTRICTIVE FOR ALL TO anon USING (false);
CREATE POLICY "deny_auth_all_question_banks" ON "question_banks" AS RESTRICTIVE FOR ALL TO authenticated USING (false);

CREATE POLICY "deny_anon_all_questions" ON "questions" AS RESTRICTIVE FOR ALL TO anon USING (false);
CREATE POLICY "deny_auth_all_questions" ON "questions" AS RESTRICTIVE FOR ALL TO authenticated USING (false);

CREATE POLICY "deny_anon_all_exam_blueprints" ON "exam_blueprints" AS RESTRICTIVE FOR ALL TO anon USING (false);
CREATE POLICY "deny_auth_all_exam_blueprints" ON "exam_blueprints" AS RESTRICTIVE FOR ALL TO authenticated USING (false);

CREATE POLICY "deny_anon_all_generated_question_papers" ON "generated_question_papers" AS RESTRICTIVE FOR ALL TO anon USING (false);
CREATE POLICY "deny_auth_all_generated_question_papers" ON "generated_question_papers" AS RESTRICTIVE FOR ALL TO authenticated USING (false);
```

---

## 4. Backend Implementation Details

### 4.1 AI Question Generation Prompt (`services/aiQuestionGenerator.ts`)
```typescript
import Groq from 'groq-sdk';

export interface GenerateQuestionParams {
  subjectName: string;
  topicTitle: string;
  bloomLevel: string; // e.g., 'L3_APPLY'
  courseOutcome: string; // e.g., 'CO2'
  marks: number;
  questionType: 'mcq' | 'short' | 'essay' | 'numerical';
}

export class AiQuestionGenerator {
  private groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

  async generate(params: GenerateQuestionParams) {
    const prompt = `You are a Senior University Examiner and Academic Board member.
Subject: ${params.subjectName}
Topic: ${params.topicTitle}
Cognitive Level: ${params.bloomLevel} (Bloom's Revised Taxonomy)
Course Outcome: ${params.courseOutcome}
Allocated Marks: ${params.marks}
Question Type: ${params.questionType}

REQUIREMENTS:
1. Formulate a rigorous, clear, non-plagiarized academic question. If L3+, formulate a practical scenario or engineering problem.
2. Provide a detailed step-by-step marking scheme allocating marks to components.
3. Provide an authoritative model answer.
4. Output STRICT JSON conforming to this schema:
{
  "questionText": "...",
  "markingScheme": "...",
  "modelAnswer": "...",
  "difficulty": "medium"
}`;

    const response = await this.groq.chat.completions.create({
      model: 'openai/gpt-oss-120b',
      messages: [{ role: 'user', content: prompt }],
      response_format: { type: 'json_object' },
      temperature: 0.3
    });

    return JSON.parse(response.choices[0]?.message?.content || '{}');
  }
}

export const aiQuestionGenerator = new AiQuestionGenerator();
```

---

## 5. API Contracts & Endpoints Specification

### 5.1 `POST /api/exam-studio/generate-paper`
- **Auth:** Bearer Token (`faculty`, `hod`, `college_admin`)
- **Request Body:**
```json
{
  "blueprintId": "3b2a1c0d-1111-2222-3333-444455556666",
  "paperTitle": "End-Semester Examination - November 2026",
  "examCode": "CS304-ESE-2026",
  "synthesizeMissing": true
}
```
- **Success Response (`201 Created`):**
```json
{
  "success": true,
  "data": {
    "paperId": "9f8e7d6c-5555-4444-3333-222211110000",
    "paperTitle": "End-Semester Examination - November 2026",
    "examCode": "CS304-ESE-2026",
    "totalMarks": 100,
    "status": "draft",
    "bloomDistribution": {
      "L1_REMEMBER": 15,
      "L2_UNDERSTAND": 25,
      "L3_APPLY": 35,
      "L4_ANALYZE": 15,
      "L5_EVALUATE": 10,
      "L6_CREATE": 0
    },
    "sections": [
      {
        "name": "PART A",
        "description": "Answer all questions. Each carries 2 marks.",
        "questions": [
          {
            "id": "q-1",
            "number": 1,
            "text": "State the ACID properties in Transaction Processing.",
            "marks": 2,
            "bloomLevel": "L1_REMEMBER",
            "courseOutcome": "CO1"
          }
        ]
      }
    ]
  }
}
```

---

## 6. Step-by-Step Task Breakdown & Milestones

- [ ] **Milestone 1: Database & Question Bank API (Days 1–2)**
  - [ ] Add Prisma models (`QuestionBank`, `Question`, `ExamBlueprint`, `GeneratedQuestionPaper`).
  - [ ] Implement migration with RLS policies.
  - [ ] Build Question Bank CRUD with Bloom's and CO filtering.
- [ ] **Milestone 2: Blueprint & AI Generator (Days 3–4)**
  - [ ] Build blueprint validation logic (marks checksum and Bloom percentage validator).
  - [ ] Integrate Groq LLM JSON generation for missing question synthesis.
  - [ ] Implement paper assembler algorithm.
- [ ] **Milestone 3: Interactive Editor & PDF Exporter (Days 5–6)**
  - [ ] Build drag-and-drop question editor (`PaperEditorPage.tsx`).
  - [ ] Build Recharts Bloom taxonomy radar chart.
  - [ ] Implement `pdfExportService.ts` generating print-ready exam papers with official letterhead.
- [ ] **Milestone 4: Verification & Approval Flow (Day 7)**
  - [ ] Implement HOD review/approval state machine (`draft` -> `under_review` -> `approved` -> `locked`).
  - [ ] Register navigation items in dynamic navigation registry.

---

## 7. Testing & Quality Acceptance Checklist

- [ ] **Marks Integrity Check:** The sum of all question marks in a generated paper matches `ExamBlueprint.totalMarks` with 100% mathematical precision.
- [ ] **Choice Group Validation:** Internal choice questions (e.g. Question 11A OR 11B) have equal marks and identical Bloom cognitive levels.
- [ ] **Export Test:** Exported PDF renders official college header, watermarks, margins, and LaTeX math equations accurately.
