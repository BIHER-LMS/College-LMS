import type { CopilotLanguage } from '../copilot.validation';
import type { StudyPlanRow } from '../copilot.repository';
import type { CopilotAcademicContext } from './copilotAdapter';
import { computeCurrentDayOffset, type ReschedulableScheduleItem } from './studyPlanRescheduler';

export interface CompletionStats {
  totalPlans: number;
  activePlans: number;
  completedPlans: number;
  totalTasks: number;
  completedTasks: number;
  pendingTasks: number;
  rescheduledTasks: number;
  completionRatePct: number;
  minutesPlanned: number;
  minutesCompleted: number;
  todayTasksTotal: number;
  todayTasksCompleted: number;
}

export interface StudyReminder {
  id: string;
  severity: 'URGENT' | 'WARNING' | 'INFO';
  category: 'DEADLINE' | 'OVERDUE_ASSIGNMENT' | 'ATTENDANCE' | 'STUDY_TASK' | 'EXAM';
  title: string;
  detail: string;
  dueDate?: string;
}

export interface WeeklyStudySummary {
  weekRangeLabel: string;
  tasksCompleted: number;
  tasksPlanned: number;
  completionPct: number;
  minutesCompleted: number;
  minutesPlanned: number;
  rescheduledCount: number;
  attendancePct: number | null;
  upcomingDeadlinesCount: number;
  overdueDeadlinesCount: number;
  daysToSemesterEnd: number | null;
  topFocusSubjects: string[];
  message: string;
  language: CopilotLanguage;
}

export function computeCompletionStats(plans: StudyPlanRow[], now = new Date()): CompletionStats {
  let activePlans = 0;
  let completedPlans = 0;
  let totalTasks = 0;
  let completedTasks = 0;
  let rescheduledTasks = 0;
  let minutesPlanned = 0;
  let minutesCompleted = 0;
  let todayTasksTotal = 0;
  let todayTasksCompleted = 0;

  for (const plan of plans) {
    if (plan.status === 'COMPLETED') completedPlans++;
    else if (plan.status === 'ACTIVE') activePlans++;

    const currentDay = computeCurrentDayOffset(plan.createdAt, now);
    const items = (plan.scheduleItems || []) as ReschedulableScheduleItem[];

    for (const item of items) {
      totalTasks++;
      const dur = Number(item.durationMin || 0);
      minutesPlanned += dur;
      if (item.rescheduledFromDay) rescheduledTasks++;

      if (item.completed) {
        completedTasks++;
        minutesCompleted += dur;
      }

      if (item.dayOffset === currentDay) {
        todayTasksTotal++;
        if (item.completed) todayTasksCompleted++;
      }
    }
  }

  return {
    totalPlans: plans.length,
    activePlans,
    completedPlans,
    totalTasks,
    completedTasks,
    pendingTasks: Math.max(0, totalTasks - completedTasks),
    rescheduledTasks,
    completionRatePct: totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0,
    minutesPlanned,
    minutesCompleted,
    todayTasksTotal,
    todayTasksCompleted,
  };
}

export function buildStudyReminders(
  acCtx: CopilotAcademicContext,
  plans: StudyPlanRow[],
  now = new Date(),
): StudyReminder[] {
  const reminders: StudyReminder[] = [];

  // 1. Overdue assignments
  for (const a of acCtx.overdueDeadlines.slice(0, 3)) {
    reminders.push({
      id: `overdue-${a.id}`,
      severity: 'URGENT',
      category: 'OVERDUE_ASSIGNMENT',
      title: `Overdue: ${a.title}`,
      detail: `${a.subjectName ? `${a.subjectName} · ` : ''}Was due ${a.dueDate} (${Math.abs(a.daysLeft)} day${Math.abs(a.daysLeft) === 1 ? '' : 's'} ago).`,
      dueDate: a.dueDate,
    });
  }

  // 2. Upcoming assignments due within 3 days
  for (const a of acCtx.upcomingDeadlines.filter((d) => d.daysLeft <= 3).slice(0, 3)) {
    reminders.push({
      id: `due-soon-${a.id}`,
      severity: a.daysLeft <= 1 ? 'URGENT' : 'WARNING',
      category: 'DEADLINE',
      title: a.daysLeft === 0 ? `Due Today: ${a.title}` : `Due Soon: ${a.title}`,
      detail: `${a.subjectName ? `${a.subjectName} · ` : ''}Due in ${a.daysLeft} day${a.daysLeft === 1 ? '' : 's'} (${a.dueDate}).`,
      dueDate: a.dueDate,
    });
  }

  // 3. Attendance deficit (< 75%)
  if (acCtx.attendancePct !== null && acCtx.attendancePct < 75) {
    reminders.push({
      id: 'attendance-warning',
      severity: acCtx.attendancePct < 65 ? 'URGENT' : 'WARNING',
      category: 'ATTENDANCE',
      title: `Attendance at ${acCtx.attendancePct}% (Below 75%)`,
      detail: 'Attend upcoming classes to maintain exam eligibility without condonation.',
    });
  }

  // 4. Today's incomplete study tasks from active plans
  let pendingTodayCount = 0;
  for (const plan of plans) {
    if (plan.status !== 'ACTIVE') continue;
    const currentDay = computeCurrentDayOffset(plan.createdAt, now);
    const items = (plan.scheduleItems || []) as ReschedulableScheduleItem[];
    for (const item of items) {
      if (!item.completed && item.dayOffset === currentDay) {
        pendingTodayCount++;
      }
    }
  }
  if (pendingTodayCount > 0) {
    reminders.push({
      id: 'today-study-tasks',
      severity: 'INFO',
      category: 'STUDY_TASK',
      title: `${pendingTodayCount} study task${pendingTodayCount === 1 ? '' : 's'} scheduled for today`,
      detail: 'Check off completed blocks to keep your streak and avoid rescheduling.',
    });
  }

  // 5. Semester end / final exam countdown (within 30 days)
  if (acCtx.daysToSemesterEnd !== null && acCtx.daysToSemesterEnd >= 0 && acCtx.daysToSemesterEnd <= 30) {
    reminders.push({
      id: 'exam-countdown',
      severity: acCtx.daysToSemesterEnd <= 7 ? 'URGENT' : 'WARNING',
      category: 'EXAM',
      title: `Semester End / Exams in ${acCtx.daysToSemesterEnd} day${acCtx.daysToSemesterEnd === 1 ? '' : 's'}`,
      detail: acCtx.activeSemesterEndDate
        ? `Target date: ${acCtx.activeSemesterEndDate}. Prioritize high-risk subjects now.`
        : 'Prioritize high-risk subjects now.',
      dueDate: acCtx.activeSemesterEndDate ?? undefined,
    });
  }

  return reminders;
}

export function buildWeeklySummary(
  acCtx: CopilotAcademicContext,
  plans: StudyPlanRow[],
  language: CopilotLanguage = 'en',
  now = new Date(),
): WeeklyStudySummary {
  const stats = computeCompletionStats(plans, now);
  const weekAgo = new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000);
  const fmt = (d: Date) =>
    d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const weekRangeLabel = `${fmt(weekAgo)} – ${fmt(now)}`;

  const topFocusSubjects = Array.from(
    new Set(
      [
        ...acCtx.upcomingDeadlines.map((d) => d.subjectName).filter(Boolean),
        ...acCtx.subjectFeatures
          .filter((f) => f.riskLevel === 'HIGH' || f.riskLevel === 'MEDIUM')
          .map((f) => f.subjectName),
      ] as string[],
    ),
  ).slice(0, 3);

  let message: string;
  if (language === 'ta') {
    message = `இந்த வாரம் நீங்கள் ${stats.completedTasks}/${stats.totalTasks} படிப்புப் பணிகளை (${stats.completionRatePct}%) முடித்துள்ளீர்கள் (${stats.minutesCompleted} நிமிடங்கள்). வரவிருக்கும் assignments: ${acCtx.upcomingDeadlines.length}.`;
  } else if (language === 'ta-Latn') {
    message = `Indha week neenga ${stats.completedTasks}/${stats.totalTasks} study tasks (${stats.completionRatePct}%) mudichirukkinga (${stats.minutesCompleted} min). Upcoming deadlines: ${acCtx.upcomingDeadlines.length}. Keep going!`;
  } else {
    message = `This week you completed ${stats.completedTasks}/${stats.totalTasks} study tasks (${stats.completionRatePct}%) for ${stats.minutesCompleted} focused minutes. You have ${acCtx.upcomingDeadlines.length} upcoming deadline${acCtx.upcomingDeadlines.length === 1 ? '' : 's'}.`;
  }

  return {
    weekRangeLabel,
    tasksCompleted: stats.completedTasks,
    tasksPlanned: stats.totalTasks,
    completionPct: stats.completionRatePct,
    minutesCompleted: stats.minutesCompleted,
    minutesPlanned: stats.minutesPlanned,
    rescheduledCount: stats.rescheduledTasks,
    attendancePct: acCtx.attendancePct,
    upcomingDeadlinesCount: acCtx.upcomingDeadlines.length,
    overdueDeadlinesCount: acCtx.overdueDeadlines.length,
    daysToSemesterEnd: acCtx.daysToSemesterEnd,
    topFocusSubjects,
    message,
    language,
  };
}
