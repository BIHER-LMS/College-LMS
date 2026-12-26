import type { RawSubjectFeature, RawTopicProgress } from './weakTopicAnalyzer';

export type ManualSubjectPriority = 'HIGH' | 'MEDIUM' | 'LOW';
export type SubjectPriorityTier = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';

export interface SubjectPriorityItem {
  classSubjectId: string;
  subjectName: string;
  priorityScore: number; // 0..100 (higher = study sooner)
  priorityTier: SubjectPriorityTier;
  manualOverride: ManualSubjectPriority | null;
  completionRate: number;
  avgGrade: number | null;
  upcomingDeadlinesCount: number;
  reasons: string[];
}

export interface SubjectPrioritizationSummary {
  subjects: SubjectPriorityItem[];
  hasTelemetry: boolean;
}

/**
 * Pure deterministic subject prioritization engine (zero LLM calls).
 * Combines LMS risk/completion/grades, upcoming deadlines, attendance, and student manual overrides.
 */
export function prioritizeSubjects(input: {
  attendancePct: number | null;
  subjectFeatures: RawSubjectFeature[];
  topicProgress: RawTopicProgress[];
  upcomingDeadlines: Array<{ id: string; title: string; dueDate: string; subjectName?: string }>;
  manualPriorities?: Record<string, ManualSubjectPriority>;
}): SubjectPrioritizationSummary {
  const {
    attendancePct,
    subjectFeatures,
    topicProgress,
    upcomingDeadlines,
    manualPriorities = {},
  } = input;

  // Collect unique subjects from both subjectFeatures and topicProgress
  const subjectMap = new Map<
    string,
    {
      classSubjectId: string;
      subjectName: string;
      feature?: RawSubjectFeature;
      totalContents: number;
      completedContents: number;
      avgCompletionPct: number;
      totalRewinds: number;
    }
  >();

  for (const f of subjectFeatures) {
    subjectMap.set(f.classSubjectId, {
      classSubjectId: f.classSubjectId,
      subjectName: f.subjectName,
      feature: f,
      totalContents: 0,
      completedContents: 0,
      avgCompletionPct: f.overallCompletionRate,
      totalRewinds: 0,
    });
  }

  for (const t of topicProgress) {
    const existing = subjectMap.get(t.classSubjectId);
    if (existing) {
      existing.totalContents += t.totalContents;
      existing.completedContents += t.completedContents;
      existing.totalRewinds += t.totalRewinds;
      if (existing.avgCompletionPct === 0 && t.avgCompletionPct > 0) {
        existing.avgCompletionPct = t.avgCompletionPct;
      }
    } else {
      subjectMap.set(t.classSubjectId, {
        classSubjectId: t.classSubjectId,
        subjectName: t.subjectName,
        totalContents: t.totalContents,
        completedContents: t.completedContents,
        avgCompletionPct: t.avgCompletionPct,
        totalRewinds: t.totalRewinds,
      });
    }
  }

  if (subjectMap.size === 0) {
    return { subjects: [], hasTelemetry: false };
  }

  const items: SubjectPriorityItem[] = Array.from(subjectMap.values()).map((sub) => {
    const feat = sub.feature;
    const completionRatio =
      sub.totalContents > 0 ? (sub.completedContents / sub.totalContents) * 100 : sub.avgCompletionPct;
    const completionRate = Math.max(0, Math.min(100, Math.round(completionRatio)));
    const avgGrade = feat && feat.avgAssignmentGrade > 0 ? Math.round(feat.avgAssignmentGrade) : null;

    const matchingDeadlines = upcomingDeadlines.filter(
      (d) =>
        d.subjectName &&
        d.subjectName.trim().toLowerCase() === sub.subjectName.trim().toLowerCase(),
    );

    let score = 20;
    const reasons: string[] = [];

    // 1. Risk level weight
    if (feat?.riskLevel === 'HIGH') {
      score += 30;
      reasons.push('High academic risk');
    } else if (feat?.riskLevel === 'MEDIUM') {
      score += 18;
      reasons.push('Moderate academic risk');
    }

    // 2. Completion deficit weight
    if (completionRate < 50) {
      score += Math.round((50 - completionRate) * 0.45);
      reasons.push(`Low completion (${completionRate}%)`);
    }

    // 3. Assignment grade deficit
    if (avgGrade !== null && avgGrade < 65) {
      score += Math.round((65 - avgGrade) * 0.4);
      reasons.push(`Low avg grade (${avgGrade}%)`);
    }

    // 4. Upcoming deadlines urgency
    if (matchingDeadlines.length > 0) {
      score += Math.min(25, matchingDeadlines.length * 12);
      reasons.push(
        `${matchingDeadlines.length} upcoming deadline${matchingDeadlines.length > 1 ? 's' : ''}`,
      );
    }

    // 5. Attendance deficit
    if (attendancePct !== null && attendancePct < 75) {
      score += 10;
      reasons.push(`Attendance ${attendancePct}% (<75%)`);
    }

    // 6. Student manual override
    const manualOverride = manualPriorities[sub.classSubjectId] ?? null;
    if (manualOverride === 'HIGH') {
      score += 25;
      reasons.unshift('Pinned High Priority');
    } else if (manualOverride === 'MEDIUM') {
      score += 10;
      reasons.unshift('Set Medium Priority');
    } else if (manualOverride === 'LOW') {
      score -= 15;
      reasons.unshift('Set Low Priority');
    }

    if (reasons.length === 0) {
      reasons.push(`On track (${completionRate}% completed)`);
    }

    const priorityScore = Math.max(5, Math.min(100, Math.round(score)));
    let priorityTier: SubjectPriorityTier = 'LOW';
    if (priorityScore >= 75) priorityTier = 'CRITICAL';
    else if (priorityScore >= 55) priorityTier = 'HIGH';
    else if (priorityScore >= 35) priorityTier = 'MEDIUM';

    return {
      classSubjectId: sub.classSubjectId,
      subjectName: sub.subjectName,
      priorityScore,
      priorityTier,
      manualOverride,
      completionRate,
      avgGrade,
      upcomingDeadlinesCount: matchingDeadlines.length,
      reasons,
    };
  });

  items.sort((a, b) => b.priorityScore - a.priorityScore);

  return {
    subjects: items,
    hasTelemetry: true,
  };
}
