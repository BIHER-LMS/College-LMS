import prisma from '../../config/database';
import { memoryCache } from '../../lib/cache';
import { AppError } from '../../utils/errors';
import type { CopilotLanguage } from './copilot.validation';
import {
  DEFAULT_STUDY_PREFERENCES,
  type StudyPreferences,
} from './services/studyPlanRescheduler';

export interface ConversationRow {
  id: string;
  collegeId: string;
  studentUid: string;
  classSubjectId: string | null;
  title: string;
  languagePref: CopilotLanguage;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MessageRow {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  toolsExecuted?: unknown[];
  citations?: unknown[];
  verifiedDataFlags?: Record<string, unknown>;
  createdAt: string;
}

export interface StudyPlanRow {
  id: string;
  collegeId: string;
  studentUid: string;
  classSubjectId: string | null;
  title: string;
  targetExamDate: string | null;
  weakTopics: unknown[];
  scheduleItems: unknown[];
  verifiedBasis: Record<string, unknown> | null;
  status: 'ACTIVE' | 'COMPLETED' | 'ARCHIVED';
  createdAt: string;
  updatedAt: string;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertValidUuid(value: string, entityName: string): void {
  if (!UUID_REGEX.test(value)) {
    throw new AppError(404, 'NOT_FOUND', `${entityName} not found`);
  }
}

function listCacheKey(collegeId: string, studentUid: string): string {
  return `copilot:list:${collegeId}:${studentUid}:v1`;
}

export class CopilotRepository {
  async listConversations(collegeId: string, studentUid: string): Promise<ConversationRow[]> {
    return memoryCache.getOrSet(
      listCacheKey(collegeId, studentUid),
      async () => {
        const rows = await prisma.$queryRaw<any[]>`
          SELECT id, college_id, student_uid, class_subject_id, title, language_pref, is_archived, created_at, updated_at
          FROM copilot_conversations
          WHERE student_uid = ${studentUid}
            AND college_id = ${collegeId}
            AND is_archived = false
          ORDER BY updated_at DESC
          LIMIT 25
        `;
        return rows.map((r) => ({
          id: String(r.id),
          collegeId: String(r.college_id),
          studentUid: String(r.student_uid),
          classSubjectId: r.class_subject_id ? String(r.class_subject_id) : null,
          title: String(r.title),
          languagePref: (r.language_pref || 'en') as CopilotLanguage,
          isArchived: Boolean(r.is_archived),
          createdAt: new Date(r.created_at).toISOString(),
          updatedAt: new Date(r.updated_at).toISOString(),
        }));
      },
      30,
    );
  }

  async createConversation(input: {
    collegeId: string;
    studentUid: string;
    title: string;
    languagePref: CopilotLanguage;
    classSubjectId?: string;
  }): Promise<ConversationRow> {
    const rows = await prisma.$queryRaw<any[]>`
      INSERT INTO copilot_conversations (college_id, student_uid, class_subject_id, title, language_pref)
      VALUES (${input.collegeId}, ${input.studentUid}, ${input.classSubjectId ?? null}::uuid, ${input.title}, ${input.languagePref})
      RETURNING id, college_id, student_uid, class_subject_id, title, language_pref, is_archived, created_at, updated_at
    `;
    memoryCache.del(listCacheKey(input.collegeId, input.studentUid));
    const r = rows[0];
    return {
      id: String(r.id),
      collegeId: String(r.college_id),
      studentUid: String(r.student_uid),
      classSubjectId: r.class_subject_id ? String(r.class_subject_id) : null,
      title: String(r.title),
      languagePref: (r.language_pref || 'en') as CopilotLanguage,
      isArchived: Boolean(r.is_archived),
      createdAt: new Date(r.created_at).toISOString(),
      updatedAt: new Date(r.updated_at).toISOString(),
    };
  }

  async assertConversationOwnership(
    conversationId: string,
    collegeId: string,
    studentUid: string,
  ): Promise<ConversationRow> {
    assertValidUuid(conversationId, 'Copilot conversation');
    const rows = await prisma.$queryRaw<any[]>`
      SELECT id, college_id, student_uid, class_subject_id, title, language_pref, is_archived, created_at, updated_at
      FROM copilot_conversations
      WHERE id = ${conversationId}::uuid
        AND college_id = ${collegeId}
        AND student_uid = ${studentUid}
        AND is_archived = false
      LIMIT 1
    `;
    if (!rows || rows.length === 0) {
      throw new AppError(404, 'NOT_FOUND', 'Copilot conversation not found');
    }
    const r = rows[0];
    return {
      id: String(r.id),
      collegeId: String(r.college_id),
      studentUid: String(r.student_uid),
      classSubjectId: r.class_subject_id ? String(r.class_subject_id) : null,
      title: String(r.title),
      languagePref: (r.language_pref || 'en') as CopilotLanguage,
      isArchived: Boolean(r.is_archived),
      createdAt: new Date(r.created_at).toISOString(),
      updatedAt: new Date(r.updated_at).toISOString(),
    };
  }

  async archiveConversation(
    conversationId: string,
    collegeId: string,
    studentUid: string,
  ): Promise<void> {
    assertValidUuid(conversationId, 'Copilot conversation');
    const count = await prisma.$executeRaw`
      UPDATE copilot_conversations
      SET is_archived = true, updated_at = now()
      WHERE id = ${conversationId}::uuid
        AND college_id = ${collegeId}
        AND student_uid = ${studentUid}
        AND is_archived = false
    `;
    if (!count) {
      throw new AppError(404, 'NOT_FOUND', 'Copilot conversation not found');
    }
    memoryCache.del(listCacheKey(collegeId, studentUid));
  }

  async listMessages(
    conversationId: string,
    collegeId: string,
    studentUid: string,
    limit = 50,
  ): Promise<MessageRow[]> {
    await this.assertConversationOwnership(conversationId, collegeId, studentUid);
    const rows = await prisma.$queryRaw<any[]>`
      SELECT id, conversation_id, role, content, tools_executed, citations, verified_data_flags, created_at
      FROM copilot_messages
      WHERE conversation_id = ${conversationId}::uuid
      ORDER BY created_at ASC
      LIMIT ${limit}
    `;
    return rows.map((r) => ({
      id: String(r.id),
      conversationId: String(r.conversation_id),
      role: r.role as 'user' | 'assistant',
      content: String(r.content),
      toolsExecuted: Array.isArray(r.tools_executed) ? r.tools_executed : undefined,
      citations: Array.isArray(r.citations) ? r.citations : undefined,
      verifiedDataFlags:
        r.verified_data_flags && typeof r.verified_data_flags === 'object'
          ? r.verified_data_flags
          : undefined,
      createdAt: new Date(r.created_at).toISOString(),
    }));
  }

  async appendMessage(input: {
    conversationId: string;
    role: 'user' | 'assistant';
    content: string;
    toolsExecuted?: unknown[];
    citations?: unknown[];
    verifiedDataFlags?: Record<string, unknown>;
  }): Promise<MessageRow> {
    const rows = await prisma.$queryRaw<any[]>`
      INSERT INTO copilot_messages (conversation_id, role, content, tools_executed, citations, verified_data_flags)
      VALUES (
        ${input.conversationId}::uuid,
        ${input.role},
        ${input.content},
        ${input.toolsExecuted ? JSON.stringify(input.toolsExecuted) : null}::jsonb,
        ${input.citations ? JSON.stringify(input.citations) : null}::jsonb,
        ${input.verifiedDataFlags ? JSON.stringify(input.verifiedDataFlags) : null}::jsonb
      )
      RETURNING id, conversation_id, role, content, tools_executed, citations, verified_data_flags, created_at
    `;
    await prisma.$executeRaw`
      UPDATE copilot_conversations SET updated_at = now() WHERE id = ${input.conversationId}::uuid
    `;
    const r = rows[0];
    return {
      id: String(r.id),
      conversationId: String(r.conversation_id),
      role: r.role as 'user' | 'assistant',
      content: String(r.content),
      toolsExecuted: Array.isArray(r.tools_executed) ? r.tools_executed : undefined,
      citations: Array.isArray(r.citations) ? r.citations : undefined,
      verifiedDataFlags:
        r.verified_data_flags && typeof r.verified_data_flags === 'object'
          ? r.verified_data_flags
          : undefined,
      createdAt: new Date(r.created_at).toISOString(),
    };
  }

  async listStudyPlans(collegeId: string, studentUid: string): Promise<StudyPlanRow[]> {
    const rows = await prisma.$queryRaw<any[]>`
      SELECT id, college_id, student_uid, class_subject_id, title, target_exam_date, weak_topics, schedule_items, verified_basis, status, created_at, updated_at
      FROM student_study_plans
      WHERE student_uid = ${studentUid}
        AND college_id = ${collegeId}
        AND status <> 'ARCHIVED'
      ORDER BY updated_at DESC
      LIMIT 20
    `;
    return rows.map((r) => ({
      id: String(r.id),
      collegeId: String(r.college_id),
      studentUid: String(r.student_uid),
      classSubjectId: r.class_subject_id ? String(r.class_subject_id) : null,
      title: String(r.title),
      targetExamDate: r.target_exam_date
        ? new Date(r.target_exam_date).toISOString().slice(0, 10)
        : null,
      weakTopics: Array.isArray(r.weak_topics) ? r.weak_topics : [],
      scheduleItems: Array.isArray(r.schedule_items) ? r.schedule_items : [],
      verifiedBasis:
        r.verified_basis && typeof r.verified_basis === 'object' ? r.verified_basis : null,
      status: (r.status || 'ACTIVE') as StudyPlanRow['status'],
      createdAt: new Date(r.created_at).toISOString(),
      updatedAt: new Date(r.updated_at).toISOString(),
    }));
  }

  async createStudyPlan(input: {
    collegeId: string;
    studentUid: string;
    classSubjectId?: string;
    title: string;
    targetExamDate?: string;
    weakTopics: unknown[];
    scheduleItems: unknown[];
    verifiedBasis: Record<string, unknown>;
  }): Promise<StudyPlanRow> {
    const rows = await prisma.$queryRaw<any[]>`
      INSERT INTO student_study_plans (college_id, student_uid, class_subject_id, title, target_exam_date, weak_topics, schedule_items, verified_basis, status)
      VALUES (
        ${input.collegeId},
        ${input.studentUid},
        ${input.classSubjectId ?? null}::uuid,
        ${input.title},
        ${input.targetExamDate ?? null}::date,
        ${JSON.stringify(input.weakTopics)}::jsonb,
        ${JSON.stringify(input.scheduleItems)}::jsonb,
        ${JSON.stringify(input.verifiedBasis)}::jsonb,
        'ACTIVE'
      )
      RETURNING id, college_id, student_uid, class_subject_id, title, target_exam_date, weak_topics, schedule_items, verified_basis, status, created_at, updated_at
    `;
    const r = rows[0];
    return {
      id: String(r.id),
      collegeId: String(r.college_id),
      studentUid: String(r.student_uid),
      classSubjectId: r.class_subject_id ? String(r.class_subject_id) : null,
      title: String(r.title),
      targetExamDate: r.target_exam_date
        ? new Date(r.target_exam_date).toISOString().slice(0, 10)
        : null,
      weakTopics: Array.isArray(r.weak_topics) ? r.weak_topics : [],
      scheduleItems: Array.isArray(r.schedule_items) ? r.schedule_items : [],
      verifiedBasis:
        r.verified_basis && typeof r.verified_basis === 'object' ? r.verified_basis : null,
      status: (r.status || 'ACTIVE') as StudyPlanRow['status'],
      createdAt: new Date(r.created_at).toISOString(),
      updatedAt: new Date(r.updated_at).toISOString(),
    };
  }

  async updateStudyPlan(
    planId: string,
    collegeId: string,
    studentUid: string,
    patch: { scheduleItems?: unknown[]; status?: string },
  ): Promise<StudyPlanRow> {
    assertValidUuid(planId, 'Study plan');
    const rows = await prisma.$queryRaw<any[]>`
      UPDATE student_study_plans
      SET
        schedule_items = COALESCE(${patch.scheduleItems ? JSON.stringify(patch.scheduleItems) : null}::jsonb, schedule_items),
        status = COALESCE(${patch.status ?? null}, status),
        updated_at = now()
      WHERE id = ${planId}::uuid
        AND college_id = ${collegeId}
        AND student_uid = ${studentUid}
      RETURNING id, college_id, student_uid, class_subject_id, title, target_exam_date, weak_topics, schedule_items, verified_basis, status, created_at, updated_at
    `;
    if (!rows || rows.length === 0) {
      throw new AppError(404, 'NOT_FOUND', 'Study plan not found');
    }
    const r = rows[0];
    return {
      id: String(r.id),
      collegeId: String(r.college_id),
      studentUid: String(r.student_uid),
      classSubjectId: r.class_subject_id ? String(r.class_subject_id) : null,
      title: String(r.title),
      targetExamDate: r.target_exam_date
        ? new Date(r.target_exam_date).toISOString().slice(0, 10)
        : null,
      weakTopics: Array.isArray(r.weak_topics) ? r.weak_topics : [],
      scheduleItems: Array.isArray(r.schedule_items) ? r.schedule_items : [],
      verifiedBasis:
        r.verified_basis && typeof r.verified_basis === 'object' ? r.verified_basis : null,
      status: (r.status || 'ACTIVE') as StudyPlanRow['status'],
      createdAt: new Date(r.created_at).toISOString(),
      updatedAt: new Date(r.updated_at).toISOString(),
    };
  }

  async getStudyPlanById(
    planId: string,
    collegeId: string,
    studentUid: string,
  ): Promise<StudyPlanRow> {
    assertValidUuid(planId, 'Study plan');
    const rows = await prisma.$queryRaw<any[]>`
      SELECT id, college_id, student_uid, class_subject_id, title, target_exam_date, weak_topics, schedule_items, verified_basis, status, created_at, updated_at
      FROM student_study_plans
      WHERE id = ${planId}::uuid
        AND college_id = ${collegeId}
        AND student_uid = ${studentUid}
      LIMIT 1
    `;
    if (!rows || rows.length === 0) {
      throw new AppError(404, 'NOT_FOUND', 'Study plan not found');
    }
    const r = rows[0];
    return {
      id: String(r.id),
      collegeId: String(r.college_id),
      studentUid: String(r.student_uid),
      classSubjectId: r.class_subject_id ? String(r.class_subject_id) : null,
      title: String(r.title),
      targetExamDate: r.target_exam_date
        ? new Date(r.target_exam_date).toISOString().slice(0, 10)
        : null,
      weakTopics: Array.isArray(r.weak_topics) ? r.weak_topics : [],
      scheduleItems: Array.isArray(r.schedule_items) ? r.schedule_items : [],
      verifiedBasis:
        r.verified_basis && typeof r.verified_basis === 'object' ? r.verified_basis : null,
      status: (r.status || 'ACTIVE') as StudyPlanRow['status'],
      createdAt: new Date(r.created_at).toISOString(),
      updatedAt: new Date(r.updated_at).toISOString(),
    };
  }

  async getStudyPreferences(collegeId: string, studentUid: string): Promise<StudyPreferences> {
    const cacheKey = `copilot:prefs:${collegeId}:${studentUid}:v1`;
    const cached = memoryCache.get<StudyPreferences>(cacheKey);
    if (cached) return cached;

    try {
      const rows = await prisma.$queryRaw<any[]>`
        SELECT preferences
        FROM copilot_preferences
        WHERE student_uid = ${studentUid} AND college_id = ${collegeId}
        LIMIT 1
      `;
      if (rows && rows.length > 0 && rows[0].preferences) {
        const merged = { ...DEFAULT_STUDY_PREFERENCES, ...rows[0].preferences };
        memoryCache.set(cacheKey, merged, 300);
        return merged;
      }
    } catch {
      // Fallback gracefully to defaults/memoryCache if migration has not created copilot_preferences yet
    }

    return { ...DEFAULT_STUDY_PREFERENCES };
  }

  async upsertStudyPreferences(
    collegeId: string,
    studentUid: string,
    preferences: StudyPreferences,
  ): Promise<StudyPreferences> {
    const cacheKey = `copilot:prefs:${collegeId}:${studentUid}:v1`;
    memoryCache.set(cacheKey, preferences, 3600);

    try {
      await prisma.$executeRaw`
        INSERT INTO copilot_preferences (college_id, student_uid, preferences)
        VALUES (${collegeId}, ${studentUid}, ${JSON.stringify(preferences)}::jsonb)
        ON CONFLICT (student_uid)
        DO UPDATE SET preferences = ${JSON.stringify(preferences)}::jsonb, updated_at = now()
      `;
    } catch {
      // Kept in memoryCache when copilot_preferences table is not yet migrated
    }

    return preferences;
  }
}

export const copilotRepository = new CopilotRepository();
