export type StudyWindow = 'MORNING' | 'AFTERNOON' | 'EVENING' | 'NIGHT';

export interface StudyPreferences {
  weekdayHours: number;
  weekendHours: number;
  preferredWindows: StudyWindow[];
  maxSessionMinutes: number;
  autoRescheduleMissed: boolean;
  subjectPriorities?: Record<string, 'HIGH' | 'MEDIUM' | 'LOW'>;
}

export const DEFAULT_STUDY_PREFERENCES: StudyPreferences = {
  weekdayHours: 2,
  weekendHours: 3,
  preferredWindows: ['MORNING', 'EVENING'],
  maxSessionMinutes: 45,
  autoRescheduleMissed: true,
  subjectPriorities: {},
};

export interface ReschedulableScheduleItem {
  id?: string;
  dayOffset: number;
  timeSlot?: string;
  title: string;
  durationMin: number;
  completed: boolean;
  topicId?: string;
  notes?: string;
  rescheduledFromDay?: number;
}

const WINDOW_LABELS: Record<StudyWindow, string> = {
  MORNING: 'Morning Focus',
  AFTERNOON: 'Afternoon Practice',
  EVENING: 'Evening Revision',
  NIGHT: 'Night Review',
};

/**
 * Computes the 1-based day offset since the study plan was created.
 */
export function computeCurrentDayOffset(createdAtIso: string, now = new Date()): number {
  const created = new Date(createdAtIso);
  if (Number.isNaN(created.getTime())) return 1;
  const startOfCreated = new Date(created.getFullYear(), created.getMonth(), created.getDate()).getTime();
  const startOfNow = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const diffDays = Math.floor((startOfNow - startOfCreated) / (24 * 60 * 60 * 1000));
  return Math.max(1, diffDays + 1);
}

/**
 * Returns the daily study budget in minutes for a given dayOffset based on weekday/weekend preferences.
 */
export function getDailyBudgetMinutes(
  preferences: StudyPreferences,
  dayOffset: number,
  planCreatedAtIso?: string,
): number {
  const base = planCreatedAtIso ? new Date(planCreatedAtIso) : new Date();
  const targetDate = new Date(base.getTime() + (dayOffset - 1) * 24 * 60 * 60 * 1000);
  const dayOfWeek = targetDate.getDay(); // 0 = Sun, 6 = Sat
  const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
  const hours = isWeekend ? preferences.weekendHours : preferences.weekdayHours;
  return Math.max(30, Math.round(hours * 60));
}

/**
 * Pure deterministic study plan rescheduler.
 * Keeps completed items intact and redistributes missed/incomplete items into upcoming days
 * respecting the student's configured available study hours and preferred time windows.
 */
export function rescheduleStudyItems(input: {
  scheduleItems: ReschedulableScheduleItem[];
  preferences: StudyPreferences;
  currentDayOffset: number;
  mode?: 'MISSED_ONLY' | 'REBALANCE_ALL';
  planCreatedAtIso?: string;
}): {
  scheduleItems: ReschedulableScheduleItem[];
  rescheduledCount: number;
} {
  const {
    scheduleItems,
    preferences,
    currentDayOffset,
    mode = 'MISSED_ONLY',
    planCreatedAtIso,
  } = input;

  const completedItems: ReschedulableScheduleItem[] = [];
  const futureKeptItems: ReschedulableScheduleItem[] = [];
  const itemsToReschedule: ReschedulableScheduleItem[] = [];

  for (const item of scheduleItems) {
    if (item.completed) {
      completedItems.push(item);
      continue;
    }
    if (mode === 'MISSED_ONLY' && item.dayOffset >= currentDayOffset) {
      futureKeptItems.push(item);
    } else {
      itemsToReschedule.push(item);
    }
  }

  if (itemsToReschedule.length === 0) {
    return { scheduleItems, rescheduledCount: 0 };
  }

  // Track already-allocated minutes per dayOffset from futureKeptItems
  const usedMinutesByDay = new Map<number, number>();
  for (const item of futureKeptItems) {
    usedMinutesByDay.set(
      item.dayOffset,
      (usedMinutesByDay.get(item.dayOffset) || 0) + item.durationMin,
    );
  }

  const windows =
    preferences.preferredWindows.length > 0
      ? preferences.preferredWindows
      : (['MORNING', 'EVENING'] as StudyWindow[]);

  const rescheduled: ReschedulableScheduleItem[] = [];
  let cursorDay = Math.max(1, currentDayOffset);
  let windowIdx = 0;

  for (const item of itemsToReschedule) {
    const duration = Math.min(item.durationMin, Math.max(20, preferences.maxSessionMinutes));

    // Find the first day >= cursorDay with remaining study budget
    let guard = 0;
    while (guard < 30) {
      const budget = getDailyBudgetMinutes(preferences, cursorDay, planCreatedAtIso);
      const used = usedMinutesByDay.get(cursorDay) || 0;
      if (used + duration <= budget || used === 0) {
        break;
      }
      cursorDay++;
      guard++;
    }

    const assignedWindow = WINDOW_LABELS[windows[windowIdx % windows.length]];
    windowIdx++;

    usedMinutesByDay.set(cursorDay, (usedMinutesByDay.get(cursorDay) || 0) + duration);
    rescheduled.push({
      ...item,
      dayOffset: cursorDay,
      durationMin: duration,
      timeSlot: item.timeSlot || assignedWindow,
      rescheduledFromDay:
        item.dayOffset !== cursorDay ? (item.rescheduledFromDay ?? item.dayOffset) : item.rescheduledFromDay,
    });
  }

  const combined = [...completedItems, ...futureKeptItems, ...rescheduled].sort(
    (a, b) => a.dayOffset - b.dayOffset,
  );

  return {
    scheduleItems: combined,
    rescheduledCount: rescheduled.length,
  };
}
