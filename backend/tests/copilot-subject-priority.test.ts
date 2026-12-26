import { describe, expect, it } from 'vitest';
import { prioritizeSubjects } from '../src/modules/copilot/services/subjectPrioritizer';

describe('subjectPrioritizer', () => {
  it('returns empty summary cleanly when student has no enrolled telemetry', () => {
    const res = prioritizeSubjects({
      attendancePct: null,
      subjectFeatures: [],
      topicProgress: [],
      upcomingDeadlines: [],
    });
    expect(res.hasTelemetry).toBe(false);
    expect(res.subjects).toEqual([]);
  });

  it('ranks subjects by risk, deadlines, completion deficit, and manual overrides', () => {
    const res = prioritizeSubjects({
      attendancePct: 72,
      subjectFeatures: [
        {
          classSubjectId: 'sub-easy',
          subjectName: 'Computer Networks',
          overallCompletionRate: 85,
          rewindFrequency: 0,
          avgAssignmentGrade: 88,
          riskLevel: 'LOW',
        },
        {
          classSubjectId: 'sub-hard',
          subjectName: 'Operating Systems',
          overallCompletionRate: 25,
          rewindFrequency: 5,
          avgAssignmentGrade: 45,
          riskLevel: 'HIGH',
        },
      ],
      topicProgress: [],
      upcomingDeadlines: [
        {
          id: 'd1',
          title: 'OS Lab 4',
          dueDate: '2026-12-13',
          subjectName: 'Operating Systems',
        },
      ],
      manualPriorities: {
        'sub-easy': 'HIGH',
      },
    });

    expect(res.hasTelemetry).toBe(true);
    expect(res.subjects[0].classSubjectId).toBe('sub-hard');
    expect(res.subjects[0].priorityTier).toBe('CRITICAL');
    expect(res.subjects[0].upcomingDeadlinesCount).toBe(1);
    expect(res.subjects[1].manualOverride).toBe('HIGH');
    expect(res.subjects[1].reasons[0]).toBe('Pinned High Priority');
  });
});
