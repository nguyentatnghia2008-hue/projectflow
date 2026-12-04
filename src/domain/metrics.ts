import { TASK_PRIORITIES, TASK_STATUSES } from './constants';
import type { Task, TaskPriority, TaskStatus } from './types';

export interface ProjectMetrics {
  totalActive: number;
  byStatus: Record<TaskStatus, number>;
  byPriority: Record<TaskPriority, number>;
  overdueCount: number;
  completionRate: number;
}

function toUtcIsoDateString(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function computeProjectMetrics(
  tasks: readonly Task[],
  now: Date
): ProjectMetrics {
  const byStatus: Record<TaskStatus, number> = {
    backlog: 0,
    todo: 0,
    in_progress: 0,
    review: 0,
    done: 0,
  };

  for (const status of TASK_STATUSES) {
    byStatus[status] = 0;
  }

  const byPriority: Record<TaskPriority, number> = {
    low: 0,
    medium: 0,
    high: 0,
    urgent: 0,
  };

  for (const priority of TASK_PRIORITIES) {
    byPriority[priority] = 0;
  }

  const nowIsoDate = toUtcIsoDateString(now);
  let totalActive = 0;
  let overdueCount = 0;

  for (const task of tasks) {
    if (task.archivedAt !== null) {
      continue;
    }

    totalActive += 1;
    byStatus[task.status] += 1;
    byPriority[task.priority] += 1;

    if (
      task.status !== 'done' &&
      task.dueDate !== null &&
      task.dueDate < nowIsoDate
    ) {
      overdueCount += 1;
    }
  }

  const completionRate =
    totalActive === 0 ? 0 : Math.round((byStatus.done / totalActive) * 100);

  return {
    totalActive,
    byStatus,
    byPriority,
    overdueCount,
    completionRate,
  };
}
