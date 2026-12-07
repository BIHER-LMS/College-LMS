# Feature Implementation Plan: AI Academic Copilot
**Document Reference:** `docs/plans/PLAN_1_AI_ACADEMIC_COPILOT.md`  
**Git Branch:** `feature/ai-academic-copilot`  
**Integration Target:** `integration/v2-core`  
**Target Roles:** Student, Faculty, Head of Department (HOD), College Admin  
**Status:** Ready for Engineering Implementation  

---

## 1. Executive Summary & Scope Definition

### 1.1 Mission & Value Proposition
The **AI Academic Copilot** transforms the College LMS into an intelligent, omnipresent academic mentor and instructional assistant. Unlike generic conversational bots, the Academic Copilot is deeply integrated with the institution's PostgreSQL curriculum database, attendance registers, assignment engines, and Qdrant Cloud semantic knowledge base. It provides role-tailored academic support:
- **For Students:** 24/7 Socratic tutor, contextual lecture explainer, syllabus milestone tracker, automated study plan generator, and deadline advisor.
- **For Faculty:** Automated academic risk detection (identifying students with failing grades or < 75% attendance), personalized remediation generator, and lecture recap drafting.
- **For HODs & Admins:** Departmental academic health summaries and curriculum progression diagnostics.

```mermaid
flowchart TD
    User([Student / Faculty / HOD]) --> UI["Copilot Drawer / Floating Widget (React 19)"]
    UI --> Redux["copilotSlice.ts (Redux Toolkit)"]
    Redux --> API["/api/copilot/chat (SSE / Stream / JSON)"]
    API --> Gateway["auth.middleware.ts (Firebase Admin + PostgreSQL User Mapping)"]
    Gateway --> Controller["copilot.controller.ts"]
    Controller --> Service["copilot.service.ts"]
    Service --> IntentRouter["Intent & Context Router"]
    
    IntentRouter --> ToolRegistry["Academic Tool Registry (Live DB Query)"]
    IntentRouter --> QdrantRAG["Qdrant Cloud RAG (Syllabus & Lecture Transcripts)"]
    IntentRouter --> LLMEngine["Groq LLM Client (openai/gpt-oss-120b)"]
    
    ToolRegistry --> DB[("Supabase PostgreSQL (Prisma 5)")]
    QdrantRAG --> QdrantCluster[("Qdrant Vector Cloud")]
    LLMEngine --> Formatter["Markdown & Latex Formatter"]
    Formatter --> SessionStore[("copilot_sessions & copilot_messages")]
    SessionStore --> UI
```

### 1.2 User Personas & Core Journeys
1. **Student Study Journey:** A student opens a difficult topic in "Data Structures". Clicking the Copilot button automatically seeds the drawer with the topic title, syllabus context, and related assignments. The student asks "Explain Dijkstra's algorithm using the lecture notes," and the Copilot cites the faculty's uploaded PDF notes and provides step-by-step intuition.
2. **Early Intervention Journey (Faculty/HOD):** Faculty navigates to an assigned class. The Copilot banner displays: *"3 students are currently at critical academic risk in this subject."* Clicking the banner reveals the auto-generated diagnostic (e.g., student attendance 62%, assignment 1 failed) and generates a one-click remedial assignment plan.
3. **Conversational Tool Execution Journey:** Student asks: *"What assignments are due this Friday and what's my attendance in OS?"* The Copilot invokes deterministic database tools `get_student_assignments` and `get_student_attendance` and outputs exact real-time numbers without hallucination.

### 1.3 Boundary & Non-Goals
- **Non-Goals:**
  - The Copilot will NOT directly write code submissions for students in the Coding Lab (it provides hints and conceptual breakdowns).
  - The Copilot will NOT grade assignments autonomously without faculty review.
  - The Copilot will NOT allow cross-tenant queries (a student in College A cannot access College B data).

---

## 2. Architecture & Technical Design

### 2.1 Technology Stack & Dependencies
- **Frontend:**
  - React `19.0.0`
  - Redux Toolkit `2.5.0`
  - Tailwind CSS `v4` with Daylight design tokens (`#004AC6`, `#2563EB`, `#F0F4FE`, `#0F172A`)
  - `react-markdown` `9.0.3` & `remark-gfm` `4.0.0` (existing [MarkdownViewer.tsx](file:///c:/Users/natha.HP/OneDrive/Documents/GitHub/College-LMS/frontend/src/components/MarkdownViewer.tsx))
  - `lucide-react` icons (`Bot`, `Sparkles`, `Send`, `History`, `AlertTriangle`, `CheckCircle2`)
- **Backend:**
  - Express `4.21.2` with TypeScript `5.7.2`
  - Prisma ORM `5.22.0`
  - Groq SDK `0.9.1` running model `openai/gpt-oss-120b` (fallback: `llama-3.3-70b-versatile`)
  - Qdrant Client `@qdrant/js-client-rest`
  - `zod` for request payload validation

### 2.2 System Modules & Directory Structure
To avoid Git merge conflicts with other teams, all Copilot code is strictly isolated inside dedicated module directories:

```
backend/src/modules/copilot/
├── copilot.routes.ts              # Pluggable route definitions
├── copilot.controller.ts          # HTTP request handlers & validation
├── copilot.service.ts             # Orchestration logic (LLM + Tools + RAG)
├── copilot.repository.ts          # Prisma persistence operations
├── copilot.tools.ts               # Deterministic database tool implementations
├── copilot.prompts.ts             # System prompts for Socratic tutor & faculty advisor
├── services/
│   ├── ragService.ts              # Qdrant semantic search wrapper
│   └── interventionEngine.ts      # Early academic risk calculation logic
└── types/
    └── copilot.types.ts           # Shared TypeScript interfaces

frontend/src/modules/copilot/
├── index.ts                       # Module entrypoint & navigation registration
├── components/
│   ├── CopilotDrawer.tsx          # Floating/docked drawer component
│   ├── CopilotMessageList.tsx     # Message stream with Markdown & LaTeX support
│   ├── CopilotInput.tsx           # Text input with suggestion pills and action triggers
│   ├── CopilotSessionHistory.tsx  # Conversation history drawer/tabs
│   └── InterventionCard.tsx       # At-risk student alert component
├── hooks/
│   └── useCopilot.ts              # Custom hook for trigger state & messaging
├── store/
│   └── copilotSlice.ts            # Redux slice (messages, activeSession, loading)
└── services/
    └── copilotApi.ts              # Axios/Fetch API wrapper
```

---

## 3. Database Schema & Data Modeling

### 3.1 Prisma Models (`schema.prisma`)
The following models must be added to the database. They do not alter any existing tables:

```prisma
// ==========================================
// FEATURE: AI ACADEMIC COPILOT
// ==========================================

model CopilotSession {
  id          String           @id @default(uuid()) @db.Uuid
  userId      String           @map("user_id") @db.Uuid
  collegeId   String           @map("college_id") @db.Uuid
  role        String           @db.VarChar(50) // 'student' | 'faculty' | 'hod'
  title       String           @db.VarChar(255)
  subjectId   String?          @map("subject_id") @db.Uuid
  contextData Json?            @map("context_data") // e.g. { activeTopicId, currentScreen }
  isPinned    Boolean          @default(false) @map("is_pinned")
  createdAt   DateTime         @default(now()) @map("created_at")
  updatedAt   DateTime         @updatedAt @map("updated_at")

  user        User             @relation(fields: [userId], references: [id], onDelete: Cascade)
  college     College          @relation(fields: [collegeId], references: [id], onDelete: Cascade)
  subject     Subject?         @relation(fields: [subjectId], references: [id], onDelete: SetNull)
  messages    CopilotMessage[]

  @@index([userId, collegeId])
  @@index([subjectId])
  @@map("copilot_sessions")
}

model CopilotMessage {
  id          String         @id @default(uuid()) @db.Uuid
  sessionId   String         @map("session_id") @db.Uuid
  sender      String         @db.VarChar(20) // 'user' | 'assistant' | 'system'
  content     String         @db.Text
  toolCalls   Json?          @map("tool_calls") // [{ toolName, args, result }]
  citations   Json?          // [{ title, sourceUrl, pageNo }]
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
  metricsSnapshot Json     @map("metrics_snapshot") // { attendancePct: 62.5, avgGrade: 44.0, missingAssignments: 2 }
  reasons         String[]
  recommendedPlan Json     @map("recommended_plan") // { remedialTopics: [...], actionItems: [...] }
  status          String   @default("open") @db.VarChar(50) // 'open' | 'in_progress' | 'resolved' | 'dismissed'
  resolvedAt      DateTime? @map("resolved_at")
  createdAt       DateTime @default(now()) @map("created_at")
  updatedAt       DateTime @updatedAt @map("updated_at")

  student         User     @relation("StudentAcademicInterventions", fields: [studentId], references: [id], onDelete: Cascade)
  college         College  @relation(fields: [collegeId], references: [id], onDelete: Cascade)
  subject         Subject  @relation(fields: [subjectId], references: [id], onDelete: Cascade)

  @@index([studentId, subjectId])
  @@index([collegeId, riskLevel, status])
  @@map("academic_interventions")
}
```

### 3.2 SQL Migration & Supabase RLS Policies
```sql
-- Migration: 20261120000006_add_academic_copilot.sql

-- 1. Create Tables
CREATE TABLE "copilot_sessions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "college_id" UUID NOT NULL,
    "role" VARCHAR(50) NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "subject_id" UUID,
    "context_data" JSONB,
    "is_pinned" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "copilot_sessions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "copilot_messages" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "session_id" UUID NOT NULL,
    "sender" VARCHAR(20) NOT NULL,
    "content" TEXT NOT NULL,
    "tool_calls" JSONB,
    "citations" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "copilot_messages_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "academic_interventions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "student_id" UUID NOT NULL,
    "college_id" UUID NOT NULL,
    "subject_id" UUID NOT NULL,
    "faculty_id" UUID,
    "risk_level" VARCHAR(20) NOT NULL,
    "metrics_snapshot" JSONB NOT NULL,
    "reasons" TEXT[] NOT NULL,
    "recommended_plan" JSONB NOT NULL,
    "status" VARCHAR(50) NOT NULL DEFAULT 'open',
    "resolved_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "academic_interventions_pkey" PRIMARY KEY ("id")
);

-- 2. Foreign Keys
ALTER TABLE "copilot_sessions" ADD CONSTRAINT "copilot_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "copilot_sessions" ADD CONSTRAINT "copilot_sessions_college_id_fkey" FOREIGN KEY ("college_id") REFERENCES "colleges"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "copilot_sessions" ADD CONSTRAINT "copilot_sessions_subject_id_fkey" FOREIGN KEY ("subject_id") REFERENCES "subjects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "copilot_messages" ADD CONSTRAINT "copilot_messages_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "copilot_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "academic_interventions" ADD CONSTRAINT "academic_interventions_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "academic_interventions" ADD CONSTRAINT "academic_interventions_college_id_fkey" FOREIGN KEY ("college_id") REFERENCES "colleges"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "academic_interventions" ADD CONSTRAINT "academic_interventions_subject_id_fkey" FOREIGN KEY ("subject_id") REFERENCES "subjects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 3. Row-Level Security Policies (Supabase Zero Direct Access)
ALTER TABLE "copilot_sessions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "copilot_messages" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "academic_interventions" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "deny_anon_all_copilot_sessions" ON "copilot_sessions" AS RESTRICTIVE FOR ALL TO anon USING (false);
CREATE POLICY "deny_auth_all_copilot_sessions" ON "copilot_sessions" AS RESTRICTIVE FOR ALL TO authenticated USING (false);

CREATE POLICY "deny_anon_all_copilot_messages" ON "copilot_messages" AS RESTRICTIVE FOR ALL TO anon USING (false);
CREATE POLICY "deny_auth_all_copilot_messages" ON "copilot_messages" AS RESTRICTIVE FOR ALL TO authenticated USING (false);

CREATE POLICY "deny_anon_all_academic_interventions" ON "academic_interventions" AS RESTRICTIVE FOR ALL TO anon USING (false);
CREATE POLICY "deny_auth_all_academic_interventions" ON "academic_interventions" AS RESTRICTIVE FOR ALL TO authenticated USING (false);
```

---

## 4. Backend Implementation Details

### 4.1 TypeScript Interfaces (`types/copilot.types.ts`)
```typescript
export interface ICopilotMessage {
  id: string;
  sessionId: string;
  sender: 'user' | 'assistant' | 'system';
  content: string;
  toolCalls?: Array<{
    toolName: string;
    args: Record<string, any>;
    result: any;
  }>;
  citations?: Array<{
    title: string;
    sourceUrl?: string;
    pageNo?: number;
  }>;
  createdAt: string;
}

export interface ICopilotSession {
  id: string;
  userId: string;
  collegeId: string;
  role: string;
  title: string;
  subjectId?: string;
  contextData?: Record<string, any>;
  isPinned: boolean;
  createdAt: string;
  updatedAt: string;
  messages?: ICopilotMessage[];
}

export interface IAcademicIntervention {
  id: string;
  studentId: string;
  studentName?: string;
  collegeId: string;
  subjectId: string;
  subjectName?: string;
  facultyId?: string;
  riskLevel: 'low' | 'medium' | 'critical';
  metricsSnapshot: {
    attendancePct: number;
    avgGrade: number;
    missingAssignments: number;
  };
  reasons: string[];
  recommendedPlan: {
    remedialTopics: string[];
    actionItems: string[];
  };
  status: 'open' | 'in_progress' | 'resolved' | 'dismissed';
  createdAt: string;
}
```

### 4.2 Tool Registry (`copilot.tools.ts`)
The Copilot executes verified, deterministic database tools rather than guessing metrics:
1. `get_student_attendance(studentId, subjectId)`: Queries `attendance_records` to calculate present/absent rates.
2. `get_upcoming_assignments(studentId, subjectId)`: Queries `assignments` and `student_submissions` to list pending tasks.
3. `get_syllabus_outline(subjectId)`: Queries `topics` and `learning_contents` for module progression.
4. `get_at_risk_students_summary(facultyId, subjectId)`: Aggregates low attendance and submission deficits.

### 4.3 Service Orchestration (`copilot.service.ts`)
```typescript
import Groq from 'groq-sdk';
import { copilotRepository } from './copilot.repository';
import { ragService } from './services/ragService';
import { executeCopilotTool, COPILOT_TOOL_DEFINITIONS } from './copilot.tools';

export class CopilotService {
  private groq: Groq;

  constructor() {
    this.groq = new Groq({ apiKey: process.env.GROQ_API_KEY });
  }

  async processUserMessage(params: {
    userId: string;
    collegeId: string;
    role: string;
    sessionId?: string;
    message: string;
    contextData?: Record<string, any>;
  }) {
    // 1. Resolve or create session
    let session = params.sessionId 
      ? await copilotRepository.getSessionById(params.sessionId, params.userId)
      : await copilotRepository.createSession({
          userId: params.userId,
          collegeId: params.collegeId,
          role: params.role,
          title: params.message.slice(0, 40) + '...',
          contextData: params.contextData
        });

    if (!session) throw new Error('Session not found or unauthorized');

    // 2. Persist user message
    await copilotRepository.addMessage({
      sessionId: session.id,
      sender: 'user',
      content: params.message
    });

    // 3. Perform Qdrant Vector Semantic RAG if academic context is present
    let ragContext = '';
    if (params.contextData?.subjectId) {
      const docs = await ragService.queryKnowledgeBase(params.message, params.contextData.subjectId);
      if (docs.length > 0) {
        ragContext = docs.map(d => `Source: ${d.title}\nContent: ${d.content}`).join('\n\n');
      }
    }

    // 4. Construct messages payload
    const systemPrompt = `You are the College LMS Academic Copilot, a helpful, precise Socratic tutor and advisor.
College ID: ${params.collegeId}. User Role: ${params.role}.
Always answer using factual data. If tools are needed, call them. Use Markdown and LaTeX for math formulas.
${ragContext ? `\nVerified Syllabus Context:\n${ragContext}` : ''}`;

    const history = await copilotRepository.getSessionMessages(session.id, 10);
    const messagesPayload = [
      { role: 'system', content: systemPrompt },
      ...history.map(m => ({ role: m.sender as any, content: m.content })),
    ];

    // 5. Call Groq LLM with tool calling
    const response = await this.groq.chat.completions.create({
      model: 'openai/gpt-oss-120b',
      messages: messagesPayload,
      tools: COPILOT_TOOL_DEFINITIONS,
      tool_choice: 'auto',
      temperature: 0.2
    });

    const responseMessage = response.choices[0]?.message;
    let finalAssistantText = responseMessage?.content || '';
    let executedTools: any[] = [];

    // 6. Handle tool execution
    if (responseMessage?.tool_calls && responseMessage.tool_calls.length > 0) {
      for (const tc of responseMessage.tool_calls) {
        const toolResult = await executeCopilotTool(tc.function.name, JSON.parse(tc.function.arguments), {
          userId: params.userId,
          collegeId: params.collegeId,
          role: params.role
        });
        executedTools.push({
          toolName: tc.function.name,
          args: JSON.parse(tc.function.arguments),
          result: toolResult
        });
      }

      // Re-invoke LLM with tool output
      const followUp = await this.groq.chat.completions.create({
        model: 'openai/gpt-oss-120b',
        messages: [
          ...messagesPayload,
          responseMessage,
          ...executedTools.map(t => ({
            role: 'tool' as const,
            tool_call_id: 'tool_call_1',
            name: t.toolName,
            content: JSON.stringify(t.result)
          }))
        ]
      });
      finalAssistantText = followUp.choices[0]?.message?.content || finalAssistantText;
    }

    // 7. Persist assistant response
    const savedMessage = await copilotRepository.addMessage({
      sessionId: session.id,
      sender: 'assistant',
      content: finalAssistantText,
      toolCalls: executedTools.length > 0 ? executedTools : undefined
    });

    return {
      sessionId: session.id,
      message: savedMessage
    };
  }
}

export const copilotService = new CopilotService();
```

---

## 5. Frontend Implementation Details

### 5.1 Component Hierarchy
```
<CopilotDrawer> (Controlled by Redux `isOpen`)
  ├── <DrawerHeader> (Session title, clear, pin, close buttons)
  ├── <CopilotSessionHistory> (Dropdown or slide-over with previous chats)
  ├── <CopilotMessageList> (Virtual scroll message thread)
  │     ├── <UserMessageBubble>
  │     └── <AssistantMessageBubble>
  │           ├── <MarkdownViewer> (GFM tables + KaTeX math)
  │           └── <ToolExecutionPill> (Collapsible: "Checked Attendance Database")
  ├── <SuggestionChips> ("Explain Module 3", "My Attendance Risk", "Pending Tasks")
  └── <CopilotInput> (Textarea with auto-grow, voice toggle, submit on Enter)
```

### 5.2 Redux Slice (`store/copilotSlice.ts`)
```typescript
import { createSlice, createAsyncThunk, PayloadAction } from '@reduxjs/toolkit';
import { copilotApi } from '../services/copilotApi';
import { ICopilotMessage, ICopilotSession } from '../types/copilot.types';

interface CopilotState {
  isOpen: boolean;
  activeSessionId: string | null;
  sessions: ICopilotSession[];
  messages: ICopilotMessage[];
  isLoading: boolean;
  error: string | null;
  currentContext: {
    subjectId?: string;
    topicId?: string;
    screen?: string;
  } | null;
}

const initialState: CopilotState = {
  isOpen: false,
  activeSessionId: null,
  sessions: [],
  messages: [],
  isLoading: false,
  error: null,
  currentContext: null
};

export const sendMessage = createAsyncThunk(
  'copilot/sendMessage',
  async (payload: { message: string }, { getState }) => {
    const state = (getState() as any).copilot as CopilotState;
    return await copilotApi.sendChatMessage({
      message: payload.message,
      sessionId: state.activeSessionId || undefined,
      contextData: state.currentContext || undefined
    });
  }
);

export const copilotSlice = createSlice({
  name: 'copilot',
  initialState,
  reducers: {
    toggleCopilot: (state) => {
      state.isOpen = !state.isOpen;
    },
    setCopilotOpen: (state, action: PayloadAction<boolean>) => {
      state.isOpen = action.payload;
    },
    setCopilotContext: (state, action: PayloadAction<CopilotState['currentContext']>) => {
      state.currentContext = action.payload;
    },
    clearActiveSession: (state) => {
      state.activeSessionId = null;
      state.messages = [];
    }
  },
  extraReducers: (builder) => {
    builder
      .addCase(sendMessage.pending, (state, action) => {
        state.isLoading = true;
        // Optimistic user message append
        state.messages.push({
          id: 'temp-' + Date.now(),
          sessionId: state.activeSessionId || '',
          sender: 'user',
          content: action.meta.arg.message,
          createdAt: new Date().toISOString()
        });
      })
      .addCase(sendMessage.fulfilled, (state, action) => {
        state.isLoading = false;
        state.activeSessionId = action.payload.sessionId;
        state.messages = state.messages.filter(m => !m.id.startsWith('temp-'));
        state.messages.push(action.payload.userMessage);
        state.messages.push(action.payload.assistantMessage);
      })
      .addCase(sendMessage.rejected, (state, action) => {
        state.isLoading = false;
        state.error = action.error.message || 'Failed to send message';
      });
  }
});

export const { toggleCopilot, setCopilotOpen, setCopilotContext, clearActiveSession } = copilotSlice.actions;
export default copilotSlice.reducer;
```

---

## 6. API Contracts & Endpoints Specification

### 6.1 `POST /api/copilot/chat`
- **Auth:** Bearer Token (Authenticated User)
- **Request Body:**
```json
{
  "message": "What is the formula for calculating page fault frequency and when is our next lab?",
  "sessionId": "4a7b9c1d-1234-5678-abcd-ef0123456789",
  "contextData": {
    "subjectId": "8f3b2a1c-9876-5432-fedc-ba9876543210",
    "screen": "SubjectView"
  }
}
```
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "sessionId": "4a7b9c1d-1234-5678-abcd-ef0123456789",
    "userMessage": {
      "id": "e1f2a3b4-1111-2222-3333-444455556666",
      "sender": "user",
      "content": "What is the formula for calculating page fault frequency and when is our next lab?",
      "createdAt": "2026-11-20T10:00:00.000Z"
    },
    "assistantMessage": {
      "id": "f5e4d3c2-7777-8888-9999-000011112222",
      "sender": "assistant",
      "content": "The Page Fault Frequency ($PFF$) is defined as:\n\n$$PFF = \\frac{\\text{Total Page Faults}}{\\text{Total Memory References}}$$\n\nAccording to your departmental timetable, your next **Operating Systems Lab** is scheduled for **Thursday at 02:00 PM** in Lab Room 3.",
      "toolCalls": [
        {
          "toolName": "get_student_timetable",
          "args": { "day": "Thursday" },
          "result": { "subject": "OS Lab", "time": "14:00 - 16:00", "room": "Lab 3" }
        }
      ],
      "citations": [
        { "title": "Unit IV - Virtual Memory Notes.pdf", "pageNo": 14 }
      ],
      "createdAt": "2026-11-20T10:00:02.300Z"
    }
  }
}
```

### 6.2 `GET /api/copilot/interventions`
- **Auth:** Bearer Token (`faculty`, `hod`, `college_admin`)
- **Query Params:** `?subjectId=...&riskLevel=critical`
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": [
    {
      "id": "b3c4d5e6-1234-4567-8901-23456789abcd",
      "studentId": "9a8b7c6d-5555-6666-7777-888899990000",
      "studentName": "Alex Rivera",
      "subjectId": "8f3b2a1c-9876-5432-fedc-ba9876543210",
      "subjectName": "Operating Systems",
      "riskLevel": "critical",
      "metricsSnapshot": {
        "attendancePct": 58.2,
        "avgGrade": 38.0,
        "missingAssignments": 3
      },
      "reasons": [
        "Attendance dropped below statutory minimum (58.2% < 75%)",
        "Failed Continuous Assessment 1 (Score: 19/50)",
        "Missed Lab Exercise 3 submission"
      ],
      "recommendedPlan": {
        "remedialTopics": ["Process Synchronization", "Semaphores"],
        "actionItems": [
          "Assign Makeup Quiz on Topic 4",
          "Schedule 1-on-1 TA clarification slot"
        ]
      },
      "status": "open",
      "createdAt": "2026-11-20T08:30:00.000Z"
    }
  ]
}
```

---

## 7. Security, Multi-Tenancy & Performance

1. **Strict Tenant Scoping:**
   - All Prisma queries MUST filter by `collegeId: req.user.collegeId`.
   - Never trust client-supplied `collegeId` or `userId` in the request body.
2. **Prompt Injection Mitigation:**
   - User messages are wrapped in strict delimiters.
   - System prompts forbid revealing internal system instructions or dumping arbitrary database tables.
3. **BigInt / Decimal Safety:**
   - Numerical metrics in `metricsSnapshot` are formatted as numbers or strings before serialization to prevent JSON stringify crashes.
4. **Rate Limiting:**
   - Copilot chat endpoint is rate-limited to 20 requests per minute per authenticated user using memory cache sliding window.

---

## 8. Step-by-Step Task Breakdown & Milestones

- [ ] **Milestone 1: Backend Foundation (Days 1–2)**
  - [ ] Add Prisma models (`CopilotSession`, `CopilotMessage`, `AcademicIntervention`) to `schema.prisma`.
  - [ ] Generate migration script and verify Supabase RLS policies.
  - [ ] Implement `copilot.repository.ts` with tenant-scoped CRUD.
  - [ ] Implement `copilot.tools.ts` wrapping attendance, assignments, and timetable queries.
- [ ] **Milestone 2: LLM & RAG Integration (Days 3–4)**
  - [ ] Implement `copilot.service.ts` with Groq API integration and function calling.
  - [ ] Connect `ragService.ts` to Qdrant Cloud knowledge base.
  - [ ] Build `interventionEngine.ts` to compute student risk scores.
  - [ ] Implement `copilot.controller.ts` with Zod validation.
- [ ] **Milestone 3: Frontend UI Components (Days 5–6)**
  - [ ] Build `CopilotDrawer.tsx` with Daylight design tokens.
  - [ ] Build `CopilotMessageList.tsx` with `MarkdownViewer.tsx` integration.
  - [ ] Implement `copilotSlice.ts` in Redux.
  - [ ] Create `InterventionCard.tsx` on Faculty Subject and Dashboard views.
- [ ] **Milestone 4: Verification & Integration (Day 7)**
  - [ ] Write Vitest unit tests for tool registry and intervention engine.
  - [ ] Execute security tests for IDOR and cross-tenant leakage.
  - [ ] Register navigation pill in dynamic navigation registry.

---

## 9. Testing & Quality Acceptance Checklist

- [ ] **Tenant Isolation Test:** User from College A attempting to fetch sessions from College B receives `403 Forbidden` or `404 Not Found`.
- [ ] **Tool Accuracy Test:** Asking for attendance returns the exact percentage calculated by `attendance_records` table.
- [ ] **Markdown & Formula Test:** Mathematical KaTeX equations render with clean formatting without raw markup artifacts.
- [ ] **No Git Merge Conflicts:** Pull request contains zero changes to `app.ts`, `App.tsx`, or layout sidebars.
- [ ] **Production Build:** Passes `npm run lint` and `npm run build` cleanly.
