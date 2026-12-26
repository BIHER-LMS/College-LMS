export interface RawSubjectFeature {
  classSubjectId: string;
  subjectName: string;
  overallCompletionRate: number;
  rewindFrequency: number;
  avgAssignmentGrade: number;
  riskLevel: string;
}

export interface RawTopicProgress {
  topicId: string;
  topicTitle: string;
  classSubjectId: string;
  subjectName: string;
  totalContents: number;
  completedContents: number;
  avgCompletionPct: number;
  totalRewinds: number;
  totalSeeks: number;
}

export interface WeakTopicItem {
  topicId: string;
  title: string;
  subjectId: string;
  subjectName: string;
  masteryScore: number;
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH';
  reason: string;
  completionRate: number;
  rewindCount: number;
  avgGrade: number | null;
}

export interface WeakTopicsSummary {
  topics: WeakTopicItem[];
  attendancePct: number | null;
  evaluatedContents: number;
  hasTelemetry: boolean;
  message?: string;
}

/**
 * Pure deterministic weak-topic scoring engine (zero LLM calls, zero NaN division-by-zero).
 */
export function analyzeWeakTopics(input: {
  attendancePct: number | null;
  subjectFeatures: RawSubjectFeature[];
  topicProgress: RawTopicProgress[];
}): WeakTopicsSummary {
  const { attendancePct, subjectFeatures, topicProgress } = input;
  const evaluatedContents = topicProgress.reduce((acc, t) => acc + t.totalContents, 0);
  const hasActivity =
    subjectFeatures.length > 0 ||
    topicProgress.some((t) => t.completedContents > 0 || t.avgCompletionPct > 0 || t.totalRewinds > 0);

  if (!hasActivity || topicProgress.length === 0) {
    return {
      topics: [],
      attendancePct,
      evaluatedContents,
      hasTelemetry: false,
      message: 'No quizzes or video progress yet',
    };
  }

  const featureBySubject = new Map<string, RawSubjectFeature>();
  for (const f of subjectFeatures) {
    featureBySubject.set(f.classSubjectId, f);
  }

  const scored: WeakTopicItem[] = topicProgress.map((t) => {
    const feat = featureBySubject.get(t.classSubjectId);
    const completionRatio =
      t.totalContents > 0 ? (t.completedContents / t.totalContents) * 100 : 0;
    const completionPct = Math.max(
      0,
      Math.min(100, t.avgCompletionPct > 0 ? t.avgCompletionPct : completionRatio),
    );
    const gradeScore = feat && feat.avgAssignmentGrade > 0 ? feat.avgAssignmentGrade : null;
    const rewindPenalty = Math.min(25, t.totalRewinds * 3 + Math.floor(t.totalSeeks / 4));
    const attendancePenalty =
      attendancePct !== null && attendancePct < 75 ? Math.min(15, Math.round(75 - attendancePct)) : 0;

    const baseScore =
      gradeScore !== null
        ? completionPct * 0.55 + gradeScore * 0.45
        : completionPct;

    const masteryScore = Math.max(0, Math.min(100, Math.round(baseScore - rewindPenalty - attendancePenalty)));

    let riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' = 'LOW';
    if (masteryScore < 45 || feat?.riskLevel === 'HIGH') {
      riskLevel = 'HIGH';
    } else if (masteryScore < 72 || feat?.riskLevel === 'MEDIUM') {
      riskLevel = 'MEDIUM';
    }

    const reasons: string[] = [];
    if (completionPct < 50) {
      reasons.push(`Low completion (${Math.round(completionPct)}%)`);
    }
    if (t.totalRewinds >= 3) {
      reasons.push(`High rewind activity (${t.totalRewinds} rewinds)`);
    }
    if (gradeScore !== null && gradeScore < 60) {
      reasons.push(`Low assignment grade (${Math.round(gradeScore)}%)`);
    }
    if (attendancePct !== null && attendancePct < 75) {
      reasons.push(`Attendance below 75% (${attendancePct}%)`);
    }
    if (reasons.length === 0) {
      reasons.push(`Steady progress (${Math.round(completionPct)}% completed)`);
    }

    return {
      topicId: t.topicId,
      title: t.topicTitle,
      subjectId: t.classSubjectId,
      subjectName: t.subjectName,
      masteryScore,
      riskLevel,
      reason: reasons.join(' · '),
      completionRate: Math.round(completionPct),
      rewindCount: t.totalRewinds,
      avgGrade: gradeScore !== null ? Math.round(gradeScore) : null,
    };
  });

  scored.sort((a, b) => a.masteryScore - b.masteryScore);

  return {
    topics: scored.slice(0, 8),
    attendancePct,
    evaluatedContents,
    hasTelemetry: true,
  };
}
