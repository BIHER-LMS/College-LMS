# Copilot Prisma Schema Fragment (Migration #07)

## Prisma Models

```prisma
model CopilotConversation {
  id               String           @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  college_id       String
  student_uid      String
  class_subject_id String?          @db.Uuid
  title            String           @db.VarChar(200)
  language_pref    String           @default("en") @db.VarChar(16)
  is_archived      Boolean          @default(false)
  created_at       DateTime         @default(now()) @db.Timestamptz(6)
  updated_at       DateTime         @default(now()) @updatedAt @db.Timestamptz(6)

  college          College          @relation(fields: [college_id], references: [id], onDelete: Cascade)
  student          AuthedUser       @relation(fields: [student_uid], references: [uid], onUpdate: Cascade, onDelete: Cascade)
  classSubject     ClassSubject?    @relation(fields: [class_subject_id], references: [id], onDelete: SetNull)
  messages         CopilotMessage[]

  @@index([student_uid, is_archived, updated_at(sort: Desc)], map: "idx_copilot_conv_student_upd")
  @@map("copilot_conversations")
}

model CopilotMessage {
  id                  String              @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  conversation_id     String              @db.Uuid
  role                String              @db.VarChar(16)
  content             String              @db.Text
  tools_executed      Json?
  citations           Json?
  verified_data_flags Json?
  created_at          DateTime            @default(now()) @db.Timestamptz(6)

  conversation        CopilotConversation @relation(fields: [conversation_id], references: [id], onDelete: Cascade)

  @@index([conversation_id, created_at(sort: Asc)], map: "idx_copilot_msg_conv_created")
  @@map("copilot_messages")
}

model StudentStudyPlan {
  id               String        @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  college_id       String
  student_uid      String
  class_subject_id String?       @db.Uuid
  title            String        @db.VarChar(200)
  target_exam_date DateTime?     @db.Date
  weak_topics      Json
  schedule_items   Json
  verified_basis   Json?
  status           String        @default("ACTIVE") @db.VarChar(20)
  created_at       DateTime      @default(now()) @db.Timestamptz(6)
  updated_at       DateTime      @default(now()) @updatedAt @db.Timestamptz(6)

  college          College       @relation(fields: [college_id], references: [id], onDelete: Cascade)
  student          AuthedUser    @relation(fields: [student_uid], references: [uid], onUpdate: Cascade, onDelete: Cascade)
  classSubject     ClassSubject? @relation(fields: [class_subject_id], references: [id], onDelete: SetNull)

  @@index([student_uid, status, updated_at(sort: Desc)], map: "idx_study_plan_student_status")
  @@map("student_study_plans")
}
```

## Raw SQL & RLS Policies

```sql
CREATE TABLE IF NOT EXISTS copilot_conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  college_id TEXT NOT NULL REFERENCES colleges(id) ON DELETE CASCADE,
  student_uid TEXT NOT NULL REFERENCES authed_users(uid) ON UPDATE CASCADE ON DELETE CASCADE,
  class_subject_id UUID REFERENCES class_subjects(id) ON DELETE SET NULL,
  title VARCHAR(200) NOT NULL,
  language_pref VARCHAR(16) NOT NULL DEFAULT 'en',
  is_archived BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ(6) NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS copilot_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES copilot_conversations(id) ON DELETE CASCADE,
  role VARCHAR(16) NOT NULL CHECK (role IN ('user', 'assistant')),
  content TEXT NOT NULL,
  tools_executed JSONB,
  citations JSONB,
  verified_data_flags JSONB,
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS student_study_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  college_id TEXT NOT NULL REFERENCES colleges(id) ON DELETE CASCADE,
  student_uid TEXT NOT NULL REFERENCES authed_users(uid) ON UPDATE CASCADE ON DELETE CASCADE,
  class_subject_id UUID REFERENCES class_subjects(id) ON DELETE SET NULL,
  title VARCHAR(200) NOT NULL,
  target_exam_date DATE,
  weak_topics JSONB NOT NULL DEFAULT '[]'::jsonb,
  schedule_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  verified_basis JSONB,
  status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ(6) NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS copilot_preferences (
  student_uid TEXT PRIMARY KEY REFERENCES authed_users(uid) ON UPDATE CASCADE ON DELETE CASCADE,
  college_id TEXT NOT NULL REFERENCES colleges(id) ON DELETE CASCADE,
  preferences JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ(6) NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_copilot_conv_student_upd
  ON copilot_conversations(student_uid, is_archived, updated_at DESC)
  WHERE is_archived = false;

CREATE INDEX IF NOT EXISTS idx_copilot_msg_conv_created
  ON copilot_messages(conversation_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_study_plan_student_status
  ON student_study_plans(student_uid, status, updated_at DESC);

ALTER TABLE copilot_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE copilot_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE student_study_plans ENABLE ROW LEVEL SECURITY;

CREATE POLICY deny_anon_copilot_conversations ON copilot_conversations FOR ALL TO anon USING (false);
CREATE POLICY deny_anon_copilot_messages ON copilot_messages FOR ALL TO anon USING (false);
CREATE POLICY deny_anon_student_study_plans ON student_study_plans FOR ALL TO anon USING (false);
```
