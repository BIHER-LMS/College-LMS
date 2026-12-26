import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  generateStudyPlanSchema,
  studyPreferencesSchema,
} from '../src/modules/copilot/copilot.validation';
import { copilotService } from '../src/modules/copilot/copilot.service';
import { copilotAdapter } from '../src/modules/copilot/services/copilotAdapter';
import { copilotRepository } from '../src/modules/copilot/copilot.repository';
import {
  DEFAULT_STUDY_PREFERENCES,
  rescheduleStudyItems,
} from '../src/modules/copilot/services/studyPlanRescheduler';
import { aiGatewayService } from '../src/shared/ai/aiGateway.service';
import type { StudentContext } from '../src/modules/student/student.types';

const mockStudent: StudentContext = {
  uid: 'student-1',
  email: 'student1@test.edu',
  displayName: 'Test Student',
  photoURL: null,
  role: 'STUDENT',
  collegeId: 'college-1',
  departmentId: 'dept-1',
  classId: 'class-1',
  approvalStatus: 'APPROVED',
};

describe('Daily and Weekly Study Plan Generation', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('validates DAILY (1 day) and WEEKLY (7 days) payloads', () => {
    const daily = generateStudyPlanSchema.parse({
      planType: 'DAILY',
      days: 1,
      dailyHours: 3,
      language: 'en',
    });
    expect(daily.planType).toBe('DAILY');
    expect(daily.days).toBe(1);
    expect(daily.dailyHours).toBe(3);

    const weekly = generateStudyPlanSchema.parse({
      planType: 'WEEKLY',
      days: 7,
      dailyHours: 2,
      language: 'ta-Latn',
    });
    expect(weekly.planType).toBe('WEEKLY');
    expect(weekly.days).toBe(7);
  });

  it('generates time-slotted DAILY fallback blocks when AI is unavailable', async () => {
    vi.spyOn(copilotAdapter, 'getStudentAcademicContext').mockResolvedValue({
      attendancePct: 72,
      upcomingDeadlines: [{ id: 'a1', title: 'OS Lab 3', dueDate: '2026-12-12' }],
      subjectFeatures: [],
      topicProgress: [
        {
          topicId: 't1',
          topicTitle: 'Deadlocks',
          classSubjectId: 'sub1',
          subjectName: 'Operating Systems',
          totalContents: 4,
          completedContents: 1,
          avgCompletionPct: 25,
          totalRewinds: 4,
          totalSeeks: 2,
        },
      ],
      publishedContentSnippets: [],
    });

    vi.spyOn(aiGatewayService, 'complete').mockRejectedValue(new Error('503 unavailable'));
    const createSpy = vi
      .spyOn(copilotRepository, 'createStudyPlan')
      .mockImplementation(async (input) => ({
        id: 'plan-daily-1',
        collegeId: input.collegeId,
        studentUid: input.studentUid,
        classSubjectId: input.classSubjectId ?? null,
        title: input.title,
        targetExamDate: input.targetExamDate ?? null,
        weakTopics: input.weakTopics,
        scheduleItems: input.scheduleItems,
        verifiedBasis: input.verifiedBasis,
        status: 'ACTIVE',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }));

    const plan = await copilotService.generateStudyPlan(mockStudent, {
      planType: 'DAILY',
      days: 1,
      dailyHours: 3,
      language: 'en',
    });

    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(plan.verifiedBasis?.planType).toBe('DAILY');
    expect(plan.scheduleItems.length).toBe(3);
    expect((plan.scheduleItems[0] as any).dayOffset).toBe(1);
    expect((plan.scheduleItems[0] as any).timeSlot).toBe('Morning Focus');
  });

  it('generates 7-day WEEKLY fallback schedule when AI is unavailable', async () => {
    vi.spyOn(copilotAdapter, 'getStudentAcademicContext').mockResolvedValue({
      attendancePct: 84,
      upcomingDeadlines: [],
      subjectFeatures: [],
      topicProgress: [],
      publishedContentSnippets: [],
    });

    vi.spyOn(aiGatewayService, 'complete').mockRejectedValue(new Error('503 unavailable'));
    vi.spyOn(copilotRepository, 'createStudyPlan').mockImplementation(async (input) => ({
      id: 'plan-weekly-1',
      collegeId: input.collegeId,
      studentUid: input.studentUid,
      classSubjectId: input.classSubjectId ?? null,
      title: input.title,
      targetExamDate: input.targetExamDate ?? null,
      weakTopics: input.weakTopics,
      scheduleItems: input.scheduleItems,
      verifiedBasis: input.verifiedBasis,
      status: 'ACTIVE',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }));

    const plan = await copilotService.generateStudyPlan(mockStudent, {
      planType: 'WEEKLY',
      days: 7,
      dailyHours: 2,
      language: 'en',
    });

    expect(plan.verifiedBasis?.planType).toBe('WEEKLY');
    expect(plan.scheduleItems.length).toBe(7);
    expect((plan.scheduleItems[0] as any).dayOffset).toBe(1);
    expect((plan.scheduleItems[6] as any).dayOffset).toBe(7);
  });

  it('validates study preferences and reschedules missed tasks respecting daily budget', () => {
    const prefs = studyPreferencesSchema.parse({
      weekdayHours: 1.5,
      weekendHours: 3,
      preferredWindows: ['MORNING', 'EVENING'],
      maxSessionMinutes: 45,
      autoRescheduleMissed: true,
    });
    expect(prefs.weekdayHours).toBe(1.5);

    const result = rescheduleStudyItems({
      scheduleItems: [
        { dayOffset: 1, title: 'Completed Topic', durationMin: 45, completed: true },
        { dayOffset: 1, title: 'Missed Deadlocks', durationMin: 60, completed: false },
        { dayOffset: 2, title: 'Missed Paging', durationMin: 60, completed: false },
        { dayOffset: 3, title: 'Future Virtual Memory', durationMin: 45, completed: false },
      ],
      preferences: { ...DEFAULT_STUDY_PREFERENCES, weekdayHours: 1, maxSessionMinutes: 45 },
      currentDayOffset: 3,
      mode: 'MISSED_ONLY',
    });

    expect(result.rescheduledCount).toBe(2);
    const completed = result.scheduleItems.find((i) => i.title === 'Completed Topic');
    expect(completed?.dayOffset).toBe(1);

    const missed1 = result.scheduleItems.find((i) => i.title === 'Missed Deadlocks');
    expect(missed1?.dayOffset).toBeGreaterThanOrEqual(3);
    expect(missed1?.durationMin).toBe(45);
    expect(missed1?.rescheduledFromDay).toBe(1);
  });
});
