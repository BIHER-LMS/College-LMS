import { describe, expect, it } from 'vitest';
import { resolveEffectiveLanguage } from '../src/modules/copilot/copilot.prompts';
import { copilotRepository } from '../src/modules/copilot/copilot.repository';
import {
  buildStudyReminders,
  buildWeeklySummary,
  computeCompletionStats,
} from '../src/modules/copilot/services/studyReminders';
import type { StudyPlanRow } from '../src/modules/copilot/copilot.repository';
import type { CopilotAcademicContext } from '../src/modules/copilot/services/copilotAdapter';

const now = new Date('2026-12-22T10:00:00Z');

const samplePlans: StudyPlanRow[] = [
  {
    id: '11111111-1111-1111-1111-111111111111',
    collegeId: 'college-1',
    studentUid: 'student-1',
    classSubjectId: null,
    title: 'OS Weekly Plan',
    targetExamDate: '2026-12-30',
    weakTopics: [],
    scheduleItems: [
      { dayOffset: 1, title: 'Revise Deadlocks', durationMin: 45, completed: true },
      { dayOffset: 1, title: 'Practice Banker Algo', durationMin: 30, completed: false, rescheduledFromDay: 1 },
      { dayOffset: 2, title: 'Paging Basics', durationMin: 45, completed: false },
    ],
    verifiedBasis: null,
    status: 'ACTIVE',
    createdAt: '2026-12-22T06:00:00Z',
    updatedAt: '2026-12-22T08:00:00Z',
  },
];

const sampleCtx: CopilotAcademicContext = {
  attendancePct: 68.5,
  upcomingDeadlines: [
    {
      id: 'a-1',
      title: 'OS Lab Record',
      dueDate: '2026-12-23',
      daysLeft: 1,
      subjectName: 'Operating Systems',
      isSubmitted: false,
      isOverdue: false,
      urgency: 'DUE_SOON',
    },
  ],
  overdueDeadlines: [
    {
      id: 'a-0',
      title: 'DBMS ER Diagram',
      dueDate: '2026-12-20',
      daysLeft: -2,
      subjectName: 'DBMS',
      isSubmitted: false,
      isOverdue: true,
      urgency: 'OVERDUE',
    },
  ],
  submittedAssignmentsCount: 3,
  activeSemesterEndDate: '2026-12-30',
  daysToSemesterEnd: 8,
  examMilestones: [
    {
      title: 'Semester 5 End / Final Exams',
      targetDate: '2026-12-30',
      daysLeft: 8,
      source: 'SEMESTER_END',
    },
  ],
  subjectFeatures: [
    {
      classSubjectId: 'sub-1',
      subjectName: 'Operating Systems',
      overallCompletionRate: 30,
      rewindFrequency: 4,
      avgAssignmentGrade: 55,
      riskLevel: 'HIGH',
    },
  ],
  topicProgress: [],
  publishedContentSnippets: [],
};

describe('Copilot Completion Tracking, Reminders, Multilingual & UUID Guards', () => {
  it('computes accurate study task completion statistics', () => {
    const stats = computeCompletionStats(samplePlans, now);
    expect(stats.totalPlans).toBe(1);
    expect(stats.activePlans).toBe(1);
    expect(stats.totalTasks).toBe(3);
    expect(stats.completedTasks).toBe(1);
    expect(stats.pendingTasks).toBe(2);
    expect(stats.rescheduledTasks).toBe(1);
    expect(stats.completionRatePct).toBe(33);
    expect(stats.minutesPlanned).toBe(120);
    expect(stats.minutesCompleted).toBe(45);
    expect(stats.todayTasksTotal).toBe(2);
    expect(stats.todayTasksCompleted).toBe(1);
  });

  it('builds prioritized reminders for overdue, due-soon, attendance, today tasks, and exams', () => {
    const reminders = buildStudyReminders(sampleCtx, samplePlans, now);
    const categories = reminders.map((r) => r.category);
    expect(categories).toContain('OVERDUE_ASSIGNMENT');
    expect(categories).toContain('DEADLINE');
    expect(categories).toContain('ATTENDANCE');
    expect(categories).toContain('STUDY_TASK');
    expect(categories).toContain('EXAM');
    expect(reminders.some((r) => r.severity === 'URGENT')).toBe(true);
  });

  it('generates weekly summaries in English, Tamil script, and Tanglish', () => {
    const en = buildWeeklySummary(sampleCtx, samplePlans, 'en', now);
    const ta = buildWeeklySummary(sampleCtx, samplePlans, 'ta', now);
    const tanglish = buildWeeklySummary(sampleCtx, samplePlans, 'ta-Latn', now);

    expect(en.message).toContain('1/3 study tasks');
    expect(ta.message).toMatch(/[\u0B80-\u0BFF]/);
    expect(ta.message).toContain('1/3');
    expect(tanglish.message).toContain('Indha week');
    expect(tanglish.message).toContain('1/3');
  });

  it('auto-detects Tamil Unicode and Tanglish when language preference is en', () => {
    expect(resolveEffectiveLanguage('en', 'Deadlock பற்றி தமிழில் விளக்குங்கள்')).toBe('ta');
    expect(resolveEffectiveLanguage('en', 'Banker algorithm eppadi work aagudhu sollu')).toBe('ta-Latn');
    expect(resolveEffectiveLanguage('en', 'Explain Banker algorithm in Operating Systems')).toBe('en');
    expect(resolveEffectiveLanguage('ta', 'Explain Mutex')).toBe('ta');
  });

  it('rejects malformed UUIDs with 404 before hitting PostgreSQL ::uuid cast', async () => {
    await expect(
      copilotRepository.assertConversationOwnership('not-a-valid-uuid', 'college-1', 'student-1'),
    ).rejects.toMatchObject({ statusCode: 404 });

    await expect(
      copilotRepository.getStudyPlanById('invalid-id', 'college-1', 'student-1'),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});
