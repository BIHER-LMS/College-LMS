# Feature Implementation Plan: Research & Innovation Workspace
**Document Reference:** `docs/plans/PLAN_5_RESEARCH_WORKSPACE.md`  
**Git Branch:** `feature/research-workspace`  
**Integration Target:** `integration/v2-core`  
**Target Roles:** Faculty, Student, Head of Department (HOD), Research Dean, College Admin  
**Status:** Ready for Engineering Implementation  

---

## 1. Executive Summary & Scope Definition

### 1.1 Mission & Value Proposition
The **Research & Innovation Workspace** establishes a unified institutional research enterprise portal within the College LMS. In higher education, research productivity, patent filings, and external grant funding directly determine institutional accreditation (such as NAAC, NBA, and NIRF rankings) and faculty appraisals. Currently, colleges track research outputs across fragmented spreadsheets and email threads.
- **For Faculty:** A centralized repository to record scientific publications with automated Crossref DOI verification, manage external grant projects, and track intellectual property (patents) from provisional filing to commercial grant.
- **For Students:** A Capstone & Innovation incubator showcase to submit innovative projects, request faculty mentorship, and apply for institutional seed grants.
- **For HODs & Research Deans:** Automated NAAC/NIRF criterion generation, real-time grant fund utilization tracking, and department-wide research velocity analytics.

```mermaid
flowchart TD
    User([Faculty / Student / Dean]) --> Portal["Research Portal UI (React 19)"]
    Portal --> Tabs["Workspace Sub-Modules"]
    
    Tabs --> Pubs["Publications Tracker (Scopus / IEEE / UGC-CARE)"]
    Tabs --> Grants["Grants & Fund Utilization (DST, SERB, AICTE)"]
    Tabs --> Patents["Intellectual Property & Patents (Filing to Grant)"]
    Tabs --> Capstone["Student Capstone & Innovation Incubator"]
    Tabs --> Analytics["NAAC / NIRF Research Metrics Dashboard"]
    
    Pubs --> CrossrefClient["Crossref Open API (Automated DOI Metadata Resolver)"]
    Grants --> CloudinaryService["Cloudinary CDN (Sanction Orders & UCs)"]
    
    Pubs & Grants & Patents & Capstone --> API["/api/research/*"]
    API --> Gateway["auth.middleware.ts (Firebase Admin + PostgreSQL AuthedUser)"]
    Gateway --> Controller["research.controller.ts"]
    Controller --> Service["research.service.ts"]
    Service --> DB[("PostgreSQL Database (Prisma 5 Models)")]
    DB --> Analytics
```

### 1.2 User Personas & Core Journeys
1. **Automated Publication Filing Journey (Faculty):** A faculty member enters a DOI: `10.1109/TPAMI.2025.1234567`. They click **Auto-Fetch Metadata**. The Crossref service fetches the publication title, journal name ("IEEE Transactions on Pattern Analysis and Machine Intelligence"), author list, publication date, and citation counts automatically. The faculty selects indexing badges ("Scopus", "IEEE") and uploads their accepted author manuscript PDF.
2. **Grant Fund Utilization Journey (Principal Investigator / HOD):** A professor receives a \$50,000 grant from the Department of Science and Technology (DST). They record the sanction order number, sanctioned amount, and funding tranches. When spending on laboratory equipment, they upload a Utilization Certificate (UC). The HOD and Dean monitor the live burn rate and remaining balances across active college grants.
3. **Student Capstone Innovation Journey (Student):** A final-year team registers their innovation: "Low-Cost IoT Water Quality Sensor". They link a GitHub repository, upload a demonstration video link, and invite Dr. Paul as their faculty mentor. Dr. Paul accepts, reviews their milestone deliverables, and nominates the project for the annual institutional Innovation Seed Grant.

---

## 2. Architecture & Technical Design

### 2.1 Technology Stack & Dependencies
- **Frontend:**
  - React `19.0.0`
  - Redux Toolkit `2.5.0`
  - `recharts` `^2.15.0` (for cumulative funding area charts and publication bar charts)
  - `lucide-react` icons (`Award`, `FileText`, `DollarSign`, `Lightbulb`, `CheckCircle`, `ExternalLink`, `Upload`)
  - Tailwind CSS `v4` with Daylight design tokens
- **Backend:**
  - Express `4.21.2` with TypeScript `5.7.2`
  - Prisma ORM `5.22.0` with `Decimal` precision support for financial grants
  - `axios` for Crossref REST API querying
  - Cloudinary pipeline for PDF sanction orders and patent certificate storage

### 2.2 System Modules & Directory Structure
```
backend/src/modules/research/
├── research.routes.ts               # Express route declarations
├── research.controller.ts           # Request handlers and response mapping
├── research.service.ts              # Business logic (DOI fetching, NAAC aggregation)
├── research.repository.ts           # Prisma database queries
├── services/
│   ├── crossrefService.ts           # External DOI resolver client
│   └── naacMetricsCalculator.ts     # NAAC Criterion 3 data compiler
└── types/
    └── research.types.ts            # Shared TypeScript interfaces

frontend/src/modules/research/
├── index.ts                         # Dynamic navigation registration
├── pages/
│   ├── ResearchDashboardPage.tsx    # Institutional analytics & NAAC overview
│   ├── PublicationsPage.tsx         # Searchable, filterable publications repository
│   ├── GrantsPage.tsx               # Grant monitor with fund utilization gauges
│   ├── PatentsPage.tsx              # IP tracker from filing to grant
│   └── CapstoneShowcasePage.tsx     # Student innovation project gallery
├── components/
│   ├── PublicationCard.tsx          # Card with DOI link, indexing badges, PDF download
│   ├── GrantBudgetTracker.tsx       # Progress bar of sanctioned vs released funds
│   ├── PatentStageTimeline.tsx      # Multi-step status indicator (Filing -> Granted)
│   ├── CrossrefFetchModal.tsx       # 1-Click DOI lookup dialog
│   └── NaacSummaryTable.tsx         # Exportable summary table for accreditation
├── store/
│   └── researchSlice.ts             # Redux state for publications, grants, patents
└── services/
    └── researchApi.ts               # Axios API wrapper
```

---

## 3. Database Schema & Data Modeling

### 3.1 Prisma Models (`schema.prisma`)
```prisma
// ==========================================
// FEATURE: RESEARCH & INNOVATION WORKSPACE
// ==========================================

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
  department     Department            @relation(fields: [departmentId], references: [id], onDelete: Cascade)
  publications   ResearchPublication[]
  grants         ResearchGrant[]
  patents        ResearchPatent[]

  @@index([collegeId, departmentId])
  @@map("research_projects")
}

model ResearchPublication {
  id              String           @id @default(uuid()) @db.Uuid
  projectId       String?          @map("project_id") @db.Uuid
  collegeId       String           @map("college_id") @db.Uuid
  departmentId    String           @map("department_id") @db.Uuid
  authorUserId    String           @map("author_user_id") @db.Uuid
  coAuthors       String[]         @map("co_authors")
  title           String           @db.VarChar(255)
  journalName     String           @map("journal_name") @db.VarChar(255)
  indexedIn       String[]         @map("indexed_in") // ['Scopus', 'Web of Science', 'IEEE', 'UGC-CARE']
  doi             String?          @db.VarChar(100)
  impactFactor    Float?           @map("impact_factor")
  citationsCount  Int              @default(0) @map("citations_count")
  publicationDate DateTime         @map("publication_date")
  pdfUrl          String?          @map("pdf_url")
  createdAt       DateTime         @default(now()) @map("created_at")
  updatedAt       DateTime         @updatedAt @map("updated_at")

  project         ResearchProject? @relation(fields: [projectId], references: [id], onDelete: SetNull)
  author          User             @relation(fields: [authorUserId], references: [id], onDelete: Cascade)
  college         College          @relation(fields: [collegeId], references: [id], onDelete: Cascade)
  department      Department       @relation(fields: [departmentId], references: [id], onDelete: Cascade)

  @@index([authorUserId, collegeId])
  @@index([departmentId, publicationDate])
  @@map("research_publications")
}

model ResearchGrant {
  id               String          @id @default(uuid()) @db.Uuid
  projectId        String?         @map("project_id") @db.Uuid
  collegeId        String          @map("college_id") @db.Uuid
  departmentId     String          @map("department_id") @db.Uuid
  principalInvId   String          @map("principal_inv_id") @db.Uuid
  fundingAgency    String          @map("funding_agency") @db.VarChar(255) // 'DST', 'SERB', 'AICTE', 'Industry'
  schemeName       String          @map("scheme_name") @db.VarChar(255)
  sanctionOrderNo  String          @map("sanction_order_no") @db.VarChar(100)
  sanctionedAmount Decimal         @map("sanctioned_amount") @db.Decimal(12, 2)
  releasedAmount   Decimal         @default(0.00) @map("released_amount") @db.Decimal(12, 2)
  utilizedAmount   Decimal         @default(0.00) @map("utilized_amount") @db.Decimal(12, 2)
  sanctionDate     DateTime        @map("sanction_date")
  ucDocumentUrl    String?         @map("uc_document_url")
  status           String          @default("ongoing") @db.VarChar(50) // 'applied' | 'ongoing' | 'completed'
  createdAt        DateTime        @default(now()) @map("created_at")
  updatedAt        DateTime        @updatedAt @map("updated_at")

  project          ResearchProject? @relation(fields: [projectId], references: [id], onDelete: Cascade)
  college          College          @relation(fields: [collegeId], references: [id], onDelete: Cascade)
  principalInv     User             @relation(fields: [principalInvId], references: [id], onDelete: Cascade)
  department       Department       @relation(fields: [departmentId], references: [id], onDelete: Cascade)

  @@index([collegeId, status])
  @@map("research_grants")
}

model ResearchPatent {
  id              String          @id @default(uuid()) @db.Uuid
  projectId       String?         @map("project_id") @db.Uuid
  collegeId       String          @map("college_id") @db.Uuid
  departmentId    String          @map("department_id") @db.Uuid
  inventorUserId  String          @map("inventor_user_id") @db.Uuid
  title           String          @db.VarChar(255)
  applicationNo   String          @unique @map("application_no") @db.VarChar(100)
  filingDate      DateTime        @map("filing_date")
  grantDate       DateTime?       @map("grant_date")
  status          String          @db.VarChar(50) // 'provisional' | 'published' | 'under_examination' | 'granted'
  country         String          @default("India") @db.VarChar(100)
  certificateUrl  String?         @map("certificate_url")
  createdAt       DateTime        @default(now()) @map("created_at")
  updatedAt       DateTime        @updatedAt @map("updated_at")

  project         ResearchProject? @relation(fields: [projectId], references: [id], onDelete: SetNull)
  inventor        User             @relation(fields: [inventorUserId], references: [id], onDelete: Cascade)
  college         College          @relation(fields: [collegeId], references: [id], onDelete: Cascade)
  department      Department       @relation(fields: [departmentId], references: [id], onDelete: Cascade)

  @@map("research_patents")
}

model StudentCapstoneProject {
  id              String          @id @default(uuid()) @db.Uuid
  collegeId       String          @map("college_id") @db.Uuid
  departmentId    String          @map("department_id") @db.Uuid
  teamLeaderId    String          @map("team_leader_id") @db.Uuid
  mentorFacultyId String?         @map("mentor_faculty_id") @db.Uuid
  title           String          @db.VarChar(255)
  abstract        String          @db.Text
  techStack       String[]        @map("tech_stack")
  repoUrl         String?         @map("repo_url")
  demoUrl         String?         @map("demo_url")
  status          String          @default("proposed") @db.VarChar(50) // 'proposed' | 'in_progress' | 'completed' | 'awarded'
  seedFunding     Decimal         @default(0.00) @map("seed_funding") @db.Decimal(10, 2)
  createdAt       DateTime        @default(now()) @map("created_at")
  updatedAt       DateTime        @updatedAt @map("updated_at")

  college         College         @relation(fields: [collegeId], references: [id], onDelete: Cascade)
  department      Department      @relation(fields: [departmentId], references: [id], onDelete: Cascade)
  teamLeader      User            @relation("StudentCapstoneLeader", fields: [teamLeaderId], references: [id], onDelete: Cascade)
  mentorFaculty   User?           @relation("FacultyCapstoneMentor", fields: [mentorFacultyId], references: [id], onDelete: SetNull)

  @@map("student_capstone_projects")
}
```

### 3.2 SQL Migration & Supabase RLS Policies
```sql
-- Migration: 20261120000003_add_research_workspace.sql

CREATE TABLE "research_projects" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "college_id" UUID NOT NULL,
    "department_id" UUID NOT NULL,
    "lead_faculty_id" UUID NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "abstract" TEXT NOT NULL,
    "domain" VARCHAR(100) NOT NULL,
    "status" VARCHAR(50) NOT NULL DEFAULT 'active',
    "start_date" TIMESTAMP(3) NOT NULL,
    "end_date" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "research_projects_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "research_publications" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "project_id" UUID,
    "college_id" UUID NOT NULL,
    "department_id" UUID NOT NULL,
    "author_user_id" UUID NOT NULL,
    "co_authors" TEXT[] NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "journal_name" VARCHAR(255) NOT NULL,
    "indexed_in" TEXT[] NOT NULL,
    "doi" VARCHAR(100),
    "impact_factor" DOUBLE PRECISION,
    "citations_count" INTEGER NOT NULL DEFAULT 0,
    "publication_date" TIMESTAMP(3) NOT NULL,
    "pdf_url" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "research_publications_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "research_grants" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "project_id" UUID,
    "college_id" UUID NOT NULL,
    "department_id" UUID NOT NULL,
    "principal_inv_id" UUID NOT NULL,
    "funding_agency" VARCHAR(255) NOT NULL,
    "scheme_name" VARCHAR(255) NOT NULL,
    "sanction_order_no" VARCHAR(100) NOT NULL,
    "sanctioned_amount" DECIMAL(12,2) NOT NULL,
    "released_amount" DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    "utilized_amount" DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    "sanction_date" TIMESTAMP(3) NOT NULL,
    "uc_document_url" TEXT,
    "status" VARCHAR(50) NOT NULL DEFAULT 'ongoing',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "research_grants_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "research_patents" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "project_id" UUID,
    "college_id" UUID NOT NULL,
    "department_id" UUID NOT NULL,
    "inventor_user_id" UUID NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "application_no" VARCHAR(100) NOT NULL,
    "filing_date" TIMESTAMP(3) NOT NULL,
    "grant_date" TIMESTAMP(3),
    "status" VARCHAR(50) NOT NULL,
    "country" VARCHAR(100) NOT NULL DEFAULT 'India',
    "certificate_url" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "research_patents_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "student_capstone_projects" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "college_id" UUID NOT NULL,
    "department_id" UUID NOT NULL,
    "team_leader_id" UUID NOT NULL,
    "mentor_faculty_id" UUID,
    "title" VARCHAR(255) NOT NULL,
    "abstract" TEXT NOT NULL,
    "tech_stack" TEXT[] NOT NULL,
    "repo_url" TEXT,
    "demo_url" TEXT,
    "status" VARCHAR(50) NOT NULL DEFAULT 'proposed',
    "seed_funding" DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "student_capstone_projects_pkey" PRIMARY KEY ("id")
);

-- Foreign Keys
ALTER TABLE "research_projects" ADD CONSTRAINT "research_projects_college_id_fkey" FOREIGN KEY ("college_id") REFERENCES "colleges"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "research_projects" ADD CONSTRAINT "research_projects_lead_faculty_id_fkey" FOREIGN KEY ("lead_faculty_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "research_publications" ADD CONSTRAINT "research_publications_college_id_fkey" FOREIGN KEY ("college_id") REFERENCES "colleges"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "research_publications" ADD CONSTRAINT "research_publications_author_user_id_fkey" FOREIGN KEY ("author_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "research_grants" ADD CONSTRAINT "research_grants_college_id_fkey" FOREIGN KEY ("college_id") REFERENCES "colleges"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "research_grants" ADD CONSTRAINT "research_grants_principal_inv_id_fkey" FOREIGN KEY ("principal_inv_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "research_patents" ADD CONSTRAINT "research_patents_college_id_fkey" FOREIGN KEY ("college_id") REFERENCES "colleges"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "research_patents" ADD CONSTRAINT "research_patents_inventor_user_id_fkey" FOREIGN KEY ("inventor_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "research_patents" ADD CONSTRAINT "research_patents_application_no_key" UNIQUE ("application_no");

ALTER TABLE "student_capstone_projects" ADD CONSTRAINT "student_capstone_projects_college_id_fkey" FOREIGN KEY ("college_id") REFERENCES "colleges"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "student_capstone_projects" ADD CONSTRAINT "student_capstone_projects_team_leader_id_fkey" FOREIGN KEY ("team_leader_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- RLS Enforcement
ALTER TABLE "research_projects" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "research_publications" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "research_grants" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "research_patents" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "student_capstone_projects" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "deny_anon_all_research_projects" ON "research_projects" AS RESTRICTIVE FOR ALL TO anon USING (false);
CREATE POLICY "deny_auth_all_research_projects" ON "research_projects" AS RESTRICTIVE FOR ALL TO authenticated USING (false);

CREATE POLICY "deny_anon_all_research_publications" ON "research_publications" AS RESTRICTIVE FOR ALL TO anon USING (false);
CREATE POLICY "deny_auth_all_research_publications" ON "research_publications" AS RESTRICTIVE FOR ALL TO authenticated USING (false);

CREATE POLICY "deny_anon_all_research_grants" ON "research_grants" AS RESTRICTIVE FOR ALL TO anon USING (false);
CREATE POLICY "deny_auth_all_research_grants" ON "research_grants" AS RESTRICTIVE FOR ALL TO authenticated USING (false);

CREATE POLICY "deny_anon_all_research_patents" ON "research_patents" AS RESTRICTIVE FOR ALL TO anon USING (false);
CREATE POLICY "deny_auth_all_research_patents" ON "research_patents" AS RESTRICTIVE FOR ALL TO authenticated USING (false);

CREATE POLICY "deny_anon_all_student_capstone_projects" ON "student_capstone_projects" AS RESTRICTIVE FOR ALL TO anon USING (false);
CREATE POLICY "deny_auth_all_student_capstone_projects" ON "student_capstone_projects" AS RESTRICTIVE FOR ALL TO authenticated USING (false);
```

---

## 4. Crossref Automated Metadata Resolver (`services/crossrefService.ts`)

```typescript
import axios from 'axios';

export interface CrossrefMetadata {
  title: string;
  journal: string;
  authors: string[];
  publicationDate: string;
  doi: string;
  citations: number;
}

export class CrossrefService {
  async fetchByDoi(doi: string): Promise<CrossrefMetadata | null> {
    try {
      const cleanDoi = encodeURIComponent(doi.trim().replace(/^https?:\/\/doi\.org\//, ''));
      const response = await axios.get(`https://api.crossref.org/works/${cleanDoi}`, {
        headers: {
          'User-Agent': 'CollegeLMS-ResearchWorkspace/1.0 (mailto:admin@collegelms.edu)'
        },
        timeout: 5000
      });

      const item = response.data.message;
      const title = item.title?.[0] || 'Unknown Title';
      const journal = item['container-title']?.[0] || 'Unknown Journal';
      const authors = (item.author || []).map((a: any) => `${a.given || ''} ${a.family || ''}`.trim());
      
      const dateParts = item['published-print']?.['date-parts']?.[0] || item['published-online']?.['date-parts']?.[0] || [2026, 1, 1];
      const publicationDate = new Date(dateParts[0], (dateParts[1] || 1) - 1, dateParts[2] || 1).toISOString();

      return {
        title,
        journal,
        authors,
        publicationDate,
        doi: item.DOI,
        citations: item['is-referenced-by-count'] || 0
      };
    } catch (error) {
      return null;
    }
  }
}

export const crossrefService = new CrossrefService();
```

---

## 5. API Contracts & Endpoints Specification

### 5.1 `GET /api/research/crossref-lookup`
- **Auth:** Bearer Token (Faculty / Student)
- **Query Param:** `?doi=10.1109/TPAMI.2025.1234567`
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "title": "Deep Neural Network Compression with Adaptive Pruning",
    "journal": "IEEE Transactions on Pattern Analysis and Machine Intelligence",
    "authors": ["Alan Turing", "Grace Hopper"],
    "publicationDate": "2025-08-15T00:00:00.000Z",
    "doi": "10.1109/TPAMI.2025.1234567",
    "citations": 28
  }
}
```

### 5.2 `GET /api/research/metrics/naac`
- **Auth:** Bearer Token (`hod`, `college_admin`)
- Returns aggregated NAAC Criterion 3 data (Research, Innovations, and Extension).
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "totalPublications": 142,
    "scopusIndexedCount": 98,
    "ieeeCount": 45,
    "totalGrantsSanctionedAmount": "1250000.00",
    "totalGrantsUtilizedAmount": "980000.00",
    "patentsFiled": 18,
    "patentsGranted": 6,
    "studentStartupsIncubated": 12
  }
}
```

---

## 6. Step-by-Step Task Breakdown & Milestones

- [ ] **Milestone 1: Database & Publication Model (Days 1–2)**
  - [ ] Add Prisma models (`ResearchProject`, `ResearchPublication`, `ResearchGrant`, `ResearchPatent`, `StudentCapstoneProject`).
  - [ ] Run migration and apply Supabase RLS policies.
  - [ ] Build `crossrefService.ts` with automated DOI lookup.
- [ ] **Milestone 2: Grant Funding & Patent Lifecycle (Days 3–4)**
  - [ ] Build grant utilization progress tracking with `Decimal` monetary precision.
  - [ ] Implement patent multi-stage tracker (`provisional` -> `published` -> `granted`).
  - [ ] Integrate Cloudinary document uploader for Utilization Certificates.
- [ ] **Milestone 3: Student Capstone & Frontend UI (Days 5–6)**
  - [ ] Build `CapstoneShowcasePage.tsx` with project gallery and mentor mapping.
  - [ ] Build `ResearchDashboardPage.tsx` with Recharts publication and funding charts.
  - [ ] Implement `NaacSummaryTable.tsx` with CSV/Excel export.
- [ ] **Milestone 4: Verification & Integration (Day 7)**
  - [ ] Write Vitest tests verifying Crossref parsing and NAAC metrics calculations.
  - [ ] Register navigation items in dynamic navigation registry.

---

## 7. Testing & Quality Acceptance Checklist

- [ ] **DOI Lookup Resilience:** Valid DOIs resolve cleanly; invalid or nonexistent DOIs return a structured `404` without crashing the server.
- [ ] **Financial Precision:** Grant sanctioned and utilized amounts maintain 2 decimal places (`Decimal(12,2)`) without floating-point drift.
- [ ] **Accreditation Metrics Accuracy:** Departmental sums match verified individual faculty records with zero discrepancies.
