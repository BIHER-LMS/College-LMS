import { describe, expect, it } from 'vitest';
import { analyzeWeakTopics } from '../src/modules/copilot/services/weakTopicAnalyzer';

describe('weakTopicAnalyzer', () => {
  it('returns clean zero-telemetry response without NaN for brand-new students', () => {
    const result = analyzeWeakTopics({
      attendancePct: null,
      subjectFeatures: [],
      topicProgress: [],
    });

    expect(result.hasTelemetry).toBe(false);
    expect(result.topics).toEqual([]);
    expect(result.message).toBe('No quizzes or video progress yet');
    expect(Number.isNaN(result.evaluatedContents)).toBe(false);
  });

  it('ranks topics with low completion, high rewinds, and low attendance first', () => {
    const result = analyzeWeakTopics({
      attendancePct: 68,
      subjectFeatures: [
        {
          classSubjectId: 'sub-1',
          subjectName: 'Operating Systems',
          overallCompletionRate: 30,
          rewindFrequency: 4,
          avgAssignmentGrade: 45,
          riskLevel: 'HIGH',
        },
      ],
      topicProgress: [
        {
          topicId: 't-strong',
          topicTitle: 'CPU Scheduling',
          classSubjectId: 'sub-1',
          subjectName: 'Operating Systems',
          totalContents: 2,
          completedContents: 2,
          avgCompletionPct: 100,
          totalRewinds: 0,
          totalSeeks: 1,
        },
        {
          topicId: 't-weak',
          topicTitle: 'Deadlocks & Banker Algorithm',
          classSubjectId: 'sub-1',
          subjectName: 'Operating Systems',
          totalContents: 4,
          completedContents: 1,
          avgCompletionPct: 25,
          totalRewinds: 5,
          totalSeeks: 8,
        },
      ],
    });

    expect(result.hasTelemetry).toBe(true);
    expect(result.topics[0].topicId).toBe('t-weak');
    expect(result.topics[0].riskLevel).toBe('HIGH');
    expect(result.topics[0].reason).toContain('Low completion');
    expect(result.topics[0].reason).toContain('High rewind activity');
    expect(result.topics[0].reason).toContain('Attendance below 75%');
  });
});
