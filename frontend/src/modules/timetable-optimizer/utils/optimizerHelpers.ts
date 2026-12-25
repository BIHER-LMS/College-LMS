import type { SharedStatusVariant } from '../../../shared/components/StatusBadge';
import type {
  RunStatus,
  SubstitutionStatus,
  TimetableGenerationRun,
} from '../types/timetableOptimizer.types';

export function getRunStatusVariant(status: RunStatus): SharedStatusVariant {
  switch (status) {
    case 'PUBLISHED':
      return 'success';
    case 'VALIDATED':
      return 'info';
    case 'DRAFT':
      return 'warning';
    case 'INFEASIBLE':
      return 'error';
    case 'SUPERSEDED':
    default:
      return 'neutral';
  }
}

export function getSubstitutionStatusVariant(status: SubstitutionStatus): SharedStatusVariant {
  switch (status) {
    case 'ASSIGNED':
      return 'info';
    case 'COMPLETED':
      return 'success';
    case 'CANCELLED':
    default:
      return 'neutral';
  }
}

export function formatFitnessScore(score?: number | null): string {
  if (score === null || score === undefined || Number.isNaN(score)) return '—';
  const normalized = score <= 1 ? score * 100 : score;
  return `${normalized.toFixed(1)}%`;
}

export function findPublishedSiblingRun(
  runs: TimetableGenerationRun[],
  target: TimetableGenerationRun | null,
): TimetableGenerationRun | null {
  if (!target) return null;
  return (
    runs.find(
      (r) =>
        r.id !== target.id &&
        r.status === 'PUBLISHED' &&
        r.departmentId === target.departmentId &&
        r.semesterNumber === target.semesterNumber,
    ) || null
  );
}

export function getStoredDepartmentId(): string {
  try {
    const raw = localStorage.getItem('lms_user');
    if (!raw) return '';
    const parsed = JSON.parse(raw) as { department_id?: string };
    return parsed.department_id || '';
  } catch {
    return '';
  }
}
