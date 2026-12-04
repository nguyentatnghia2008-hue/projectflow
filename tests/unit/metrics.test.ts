import { describe, expect, it } from 'vitest';
import { computeProjectMetrics } from '../../src/domain/metrics';
import type { Task } from '../../src/domain/types';

function makeTask(overrides: Partial<Task> & { id: string }): Task {
  const baseDate = new Date('2026-04-01T00:00:00.000Z');
  return {
    id: overrides.id,
    title: overrides.title ?? `Task ${overrides.id}`,
    description: overrides.description ?? '',
    status: overrides.status ?? 'todo',
    priority: overrides.priority ?? 'medium',
    assigneeId: overrides.assigneeId ?? null,
    dueDate: overrides.dueDate !== undefined ? overrides.dueDate : null,
    estimateHours:
      overrides.estimateHours !== undefined ? overrides.estimateHours : null,
    createdBy: overrides.createdBy ?? 'uid-1',
    createdAt: overrides.createdAt ?? baseDate,
    updatedAt: overrides.updatedAt ?? baseDate,
    completedAt:
      overrides.completedAt !== undefined ? overrides.completedAt : null,
    archivedAt:
      overrides.archivedAt !== undefined ? overrides.archivedAt : null,
    archivedBy:
      overrides.archivedBy !== undefined ? overrides.archivedBy : null,
    rev: overrides.rev ?? 1,
    schemaVersion: overrides.schemaVersion ?? 1,
  };
}

describe('computeProjectMetrics', () => {
  const now = new Date('2026-05-10T12:00:00.000Z');

  it('returns zeroed metrics and 0 completionRate for an empty task list', () => {
    const metrics = computeProjectMetrics([], now);

    expect(metrics.totalActive).toBe(0);
    expect(metrics.overdueCount).toBe(0);
    expect(metrics.completionRate).toBe(0);
    expect(metrics.byStatus).toEqual({
      backlog: 0,
      todo: 0,
      in_progress: 0,
      review: 0,
      done: 0,
    });
    expect(metrics.byPriority).toEqual({
      low: 0,
      medium: 0,
      high: 0,
      urgent: 0,
    });
  });

  it('aggregates counts across mixed statuses and priorities and computes completionRate', () => {
    const tasks: Task[] = [
      makeTask({ id: '1', status: 'backlog', priority: 'low' }),
      makeTask({ id: '2', status: 'todo', priority: 'medium' }),
      makeTask({ id: '3', status: 'in_progress', priority: 'high' }),
      makeTask({ id: '4', status: 'review', priority: 'urgent' }),
      makeTask({
        id: '5',
        status: 'done',
        priority: 'high',
        completedAt: now,
      }),
    ];

    const metrics = computeProjectMetrics(tasks, now);

    expect(metrics.totalActive).toBe(5);
    expect(metrics.byStatus).toEqual({
      backlog: 1,
      todo: 1,
      in_progress: 1,
      review: 1,
      done: 1,
    });
    expect(metrics.byPriority).toEqual({
      low: 1,
      medium: 1,
      high: 2,
      urgent: 1,
    });
    expect(metrics.completionRate).toBe(20);
  });

  it('computes overdue boundaries accurately (dueDate < now and status !== done)', () => {
    const tasks: Task[] = [
      // Strictly before today (2026-05-09 < 2026-05-10) and not done -> OVERDUE
      makeTask({
        id: 'overdue-todo',
        status: 'todo',
        dueDate: '2026-05-09',
      }),
      // Due today (2026-05-10) -> NOT overdue
      makeTask({
        id: 'due-today',
        status: 'in_progress',
        dueDate: '2026-05-10',
      }),
      // Due in the future (2026-05-11) -> NOT overdue
      makeTask({
        id: 'due-tomorrow',
        status: 'review',
        dueDate: '2026-05-11',
      }),
      // Past due date but already done -> NOT overdue
      makeTask({
        id: 'past-due-done',
        status: 'done',
        dueDate: '2026-05-01',
        completedAt: now,
      }),
      // No due date -> NOT overdue
      makeTask({
        id: 'no-due-date',
        status: 'backlog',
        dueDate: null,
      }),
    ];

    const metrics = computeProjectMetrics(tasks, now);

    expect(metrics.totalActive).toBe(5);
    expect(metrics.overdueCount).toBe(1);
  });

  it('always excludes soft-deleted tasks (archivedAt !== null) from all metrics', () => {
    const archivedDate = new Date('2026-05-08T00:00:00.000Z');
    const tasks: Task[] = [
      makeTask({
        id: 'active-done',
        status: 'done',
        priority: 'high',
        completedAt: now,
      }),
      makeTask({
        id: 'active-todo',
        status: 'todo',
        priority: 'low',
        dueDate: '2026-05-01',
      }),
      makeTask({
        id: 'archived-overdue',
        status: 'in_progress',
        priority: 'urgent',
        dueDate: '2026-04-15',
        archivedAt: archivedDate,
        archivedBy: 'uid-owner',
      }),
      makeTask({
        id: 'archived-done',
        status: 'done',
        priority: 'medium',
        completedAt: archivedDate,
        archivedAt: archivedDate,
        archivedBy: 'uid-owner',
      }),
    ];

    const metrics = computeProjectMetrics(tasks, now);

    expect(metrics.totalActive).toBe(2);
    expect(metrics.byStatus.done).toBe(1);
    expect(metrics.byStatus.todo).toBe(1);
    expect(metrics.byStatus.in_progress).toBe(0);
    expect(metrics.byPriority.urgent).toBe(0);
    expect(metrics.overdueCount).toBe(1);
    expect(metrics.completionRate).toBe(50);
  });
});
