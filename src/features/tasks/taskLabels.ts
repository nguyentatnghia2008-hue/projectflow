import { TASK_PRIORITIES, TASK_STATUSES } from '../../domain/constants';
import type { TaskPriority, TaskStatus } from '../../domain/types';
import type { BadgeVariant } from '../../shared/components';

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  backlog: 'Chờ xử lý',
  todo: 'Cần làm',
  in_progress: 'Đang thực hiện',
  review: 'Đang kiểm duyệt',
  done: 'Hoàn thành',
};

export const TASK_STATUS_BADGE_VARIANTS: Record<TaskStatus, BadgeVariant> = {
  backlog: 'neutral',
  todo: 'sky',
  in_progress: 'indigo',
  review: 'amber',
  done: 'emerald',
};

export const TASK_PRIORITY_LABELS: Record<TaskPriority, string> = {
  low: 'Thấp',
  medium: 'Trung bình',
  high: 'Cao',
  urgent: 'Khẩn cấp',
};

export const TASK_PRIORITY_BADGE_VARIANTS: Record<TaskPriority, BadgeVariant> = {
  low: 'neutral',
  medium: 'sky',
  high: 'amber',
  urgent: 'rose',
};

export function getNextTaskStatuses(
  currentStatus: TaskStatus
): readonly TaskStatus[] {
  const index = TASK_STATUSES.indexOf(currentStatus);
  if (index === -1) {
    return [];
  }
  const candidates: TaskStatus[] = [];
  if (index > 0) {
    const prev = TASK_STATUSES[index - 1];
    if (prev) {
      candidates.push(prev);
    }
  }
  if (index < TASK_STATUSES.length - 1) {
    const next = TASK_STATUSES[index + 1];
    if (next) {
      candidates.push(next);
    }
  }
  return candidates;
}

export { TASK_PRIORITIES, TASK_STATUSES };
