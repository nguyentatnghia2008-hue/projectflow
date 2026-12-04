import { useMemo, useState } from 'react';
import {
  Archive,
  Calendar,
  CheckSquare,
  Clock,
  Columns3,
  List,
  Plus,
  Search,
  UserCheck,
} from 'lucide-react';
import {
  claimTask,
  updateTask,
} from '../../data';
import { TASK_PRIORITIES, TASK_STATUSES } from '../../domain/constants';
import { can } from '../../domain/permissions';
import type {
  PermissionRole,
  ProjectMember,
  ProjectStatus,
  Task,
  TaskPriority,
  TaskStatus,
} from '../../domain/types';
import {
  Badge,
  Button,
  EmptyState,
  ErrorBanner,
  Spinner,
} from '../../shared/components';
import { TaskDetailModal } from './TaskDetailModal';
import { TaskFormModal } from './TaskFormModal';
import {
  getNextTaskStatuses,
  TASK_PRIORITY_BADGE_VARIANTS,
  TASK_PRIORITY_LABELS,
  TASK_STATUS_BADGE_VARIANTS,
  TASK_STATUS_LABELS,
} from './taskLabels';

export interface TasksTabProps {
  projectId: string;
  projectStatus: ProjectStatus;
  tasks: readonly Task[];
  members: readonly ProjectMember[];
  currentUserUid: string;
  currentRole: PermissionRole;
  tasksLoading?: boolean;
}

type ViewMode = 'board' | 'list';
type ArchiveFilter = 'active' | 'archived';

export function TasksTab({
  projectId,
  projectStatus,
  tasks,
  members,
  currentUserUid,
  currentRole,
  tasksLoading = false,
}: TasksTabProps) {
  const [viewMode, setViewMode] = useState<ViewMode>('board');
  const [archiveFilter, setArchiveFilter] = useState<ArchiveFilter>('active');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<TaskStatus | 'all'>('all');
  const [priorityFilter, setPriorityFilter] = useState<TaskPriority | 'all'>(
    'all'
  );
  const [assigneeFilter, setAssigneeFilter] = useState<string>('all');

  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [detailTask, setDetailTask] = useState<Task | null>(null);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<unknown>(null);

  const actor = { uid: currentUserUid, role: currentRole };
  const canCreate = can(actor, 'task:create', { projectStatus });

  const memberNameByUid = useMemo(() => {
    const map: Record<string, string> = {};
    for (const m of members) {
      map[m.uid] = m.displayName;
    }
    return map;
  }, [members]);

  const countsByArchive = useMemo(() => {
    let active = 0;
    let archived = 0;
    for (const t of tasks) {
      if (t.archivedAt === null) {
        active += 1;
      } else {
        archived += 1;
      }
    }
    return { active, archived };
  }, [tasks]);

  const filteredTasks = useMemo(() => {
    const normalizedSearch = searchQuery.trim().toLowerCase();

    return tasks.filter((task) => {
      if (archiveFilter === 'active' && task.archivedAt !== null) {
        return false;
      }
      if (archiveFilter === 'archived' && task.archivedAt === null) {
        return false;
      }
      if (statusFilter !== 'all' && task.status !== statusFilter) {
        return false;
      }
      if (priorityFilter !== 'all' && task.priority !== priorityFilter) {
        return false;
      }
      if (assigneeFilter === 'unassigned' && task.assigneeId !== null) {
        return false;
      }
      if (
        assigneeFilter !== 'all' &&
        assigneeFilter !== 'unassigned' &&
        task.assigneeId !== assigneeFilter
      ) {
        return false;
      }
      if (
        normalizedSearch.length > 0 &&
        !task.title.toLowerCase().includes(normalizedSearch)
      ) {
        return false;
      }
      return true;
    });
  }, [
    tasks,
    archiveFilter,
    statusFilter,
    priorityFilter,
    assigneeFilter,
    searchQuery,
  ]);

  const tasksByStatus = useMemo(() => {
    const grouped: Record<TaskStatus, Task[]> = {
      backlog: [],
      todo: [],
      in_progress: [],
      review: [],
      done: [],
    };
    for (const t of filteredTasks) {
      grouped[t.status].push(t);
    }
    return grouped;
  }, [filteredTasks]);

  const todayIsoDate = new Date().toISOString().slice(0, 10);

  const handleCardStatusStep = async (task: Task, nextStatus: TaskStatus) => {
    setActionError(null);
    setBusyTaskId(task.id);
    try {
      await updateTask(projectId, task.id, {
        title: task.title,
        description: task.description,
        status: nextStatus,
        priority: task.priority,
        assigneeId: task.assigneeId,
        dueDate: task.dueDate,
        estimateHours: task.estimateHours,
        rev: task.rev,
      });
    } catch (err) {
      setActionError(err);
    } finally {
      setBusyTaskId(null);
    }
  };

  const handleCardClaim = async (task: Task) => {
    setActionError(null);
    setBusyTaskId(task.id);
    try {
      await claimTask(projectId, task.id, {
        assigneeId: currentUserUid,
        rev: task.rev,
      });
    } catch (err) {
      setActionError(err);
    } finally {
      setBusyTaskId(null);
    }
  };

  const liveDetailTask = useMemo(() => {
    if (!detailTask) {
      return null;
    }
    return tasks.find((t) => t.id === detailTask.id) ?? detailTask;
  }, [tasks, detailTask]);

  const liveEditingTask = useMemo(() => {
    if (!editingTask) {
      return null;
    }
    return tasks.find((t) => t.id === editingTask.id) ?? editingTask;
  }, [tasks, editingTask]);

  if (tasksLoading) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white py-16 text-slate-500">
        <Spinner size="lg" label="Đang tải danh sách công việc..." />
        <p className="mt-3 text-sm">Đang đồng bộ công việc dự án...</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Toolbar: View Switcher, Active/Archived Toggle & Create Button */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            {/* Board vs List view switcher */}
            <div
              role="group"
              aria-label="Chế độ hiển thị công việc"
              className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1"
            >
              <button
                type="button"
                onClick={() => setViewMode('board')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  viewMode === 'board'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Columns3 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Bảng (Kanban)</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  viewMode === 'list'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <List className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Danh sách</span>
              </button>
            </div>

            {/* Active vs Archived toggle */}
            <div
              role="group"
              aria-label="Trạng thái lưu trữ công việc"
              className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1"
            >
              <button
                type="button"
                onClick={() => setArchiveFilter('active')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  archiveFilter === 'active'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span>Đang hoạt động</span>
                <span className="ml-1 font-mono tabular-nums text-slate-400">
                  ({countsByArchive.active})
                </span>
              </button>
              <button
                type="button"
                onClick={() => setArchiveFilter('archived')}
                className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  archiveFilter === 'archived'
                    ? 'bg-white text-amber-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Đã lưu trữ</span>
                <span className="ml-0.5 font-mono tabular-nums text-slate-400">
                  ({countsByArchive.archived})
                </span>
              </button>
            </div>
          </div>

          {canCreate ? (
            <Button
              type="button"
              variant="primary"
              size="sm"
              icon={<Plus className="h-4 w-4" />}
              onClick={() => setCreateModalOpen(true)}
            >
              Tạo công việc
            </Button>
          ) : null}
        </div>

        {/* Filter Bar */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 border-t border-slate-100 pt-4">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Tìm kiếm theo tiêu đề công việc"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm theo tiêu đề công việc..."
              className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
            />
          </div>

          <select
            aria-label="Lọc theo trạng thái"
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as TaskStatus | 'all')
            }
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-indigo-600 focus:outline-none"
          >
            <option value="all">Tất cả trạng thái</option>
            {TASK_STATUSES.map((s) => (
              <option key={s} value={s}>
                {TASK_STATUS_LABELS[s]}
              </option>
            ))}
          </select>

          <select
            aria-label="Lọc theo mức độ ưu tiên"
            value={priorityFilter}
            onChange={(e) =>
              setPriorityFilter(e.target.value as TaskPriority | 'all')
            }
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-indigo-600 focus:outline-none"
          >
            <option value="all">Tất cả mức ưu tiên</option>
            {TASK_PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {TASK_PRIORITY_LABELS[p]}
              </option>
            ))}
          </select>

          <select
            aria-label="Lọc theo người phụ trách"
            value={assigneeFilter}
            onChange={(e) => setAssigneeFilter(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-indigo-600 focus:outline-none"
          >
            <option value="all">Tất cả người phụ trách</option>
            <option value="unassigned">Chưa phân công</option>
            {members.map((m) => (
              <option key={m.uid} value={m.uid}>
                {m.displayName}
                {m.uid === currentUserUid ? ' (Bạn)' : ''}
              </option>
            ))}
          </select>
        </div>
      </div>

      {actionError ? (
        <ErrorBanner
          error={actionError}
          onDismiss={() => setActionError(null)}
        />
      ) : null}

      {/* Main Content: Empty State, Kanban Board, or List View */}
      {filteredTasks.length === 0 ? (
        <EmptyState
          icon={<CheckSquare className="h-5 w-5" />}
          title={
            archiveFilter === 'archived'
              ? 'Không có công việc nào trong kho lưu trữ'
              : 'Chưa có công việc nào khớp bộ lọc'
          }
          description={
            archiveFilter === 'archived'
              ? 'Các công việc bị lưu trữ (Soft-deleted) sẽ xuất hiện tại đây để Chủ dự án hoặc Quản lý kiểm tra và khôi phục khi cần.'
              : 'Hãy tạo công việc mới hoặc điều chỉnh từ khóa tìm kiếm, bộ lọc trạng thái và người phụ trách.'
          }
          action={
            archiveFilter === 'active' && canCreate ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                icon={<Plus className="h-4 w-4" />}
                onClick={() => setCreateModalOpen(true)}
              >
                Tạo công việc mới
              </Button>
            ) : undefined
          }
        />
      ) : viewMode === 'board' ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-5">
          {TASK_STATUSES.map((colStatus) => {
            const columnTasks = tasksByStatus[colStatus];

            return (
              <section
                key={colStatus}
                aria-label={`Cột ${TASK_STATUS_LABELS[colStatus]}`}
                className="flex flex-col rounded-xl border border-slate-200 bg-slate-100/70 p-3"
              >
                <header className="mb-3 flex items-center justify-between gap-2 px-1">
                  <Badge variant={TASK_STATUS_BADGE_VARIANTS[colStatus]}>
                    {TASK_STATUS_LABELS[colStatus]}
                  </Badge>
                  <span className="font-mono text-xs font-semibold text-slate-500 tabular-nums">
                    {columnTasks.length}
                  </span>
                </header>

                <div className="flex-1 space-y-2.5">
                  {columnTasks.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-slate-200 bg-white/60 px-3 py-6 text-center text-xs text-slate-400">
                      Trống
                    </div>
                  ) : (
                    columnTasks.map((task) => {
                      const isOverdue =
                        task.archivedAt === null &&
                        task.status !== 'done' &&
                        task.dueDate !== null &&
                        task.dueDate < todayIsoDate;

                      const assigneeName = task.assigneeId
                        ? (memberNameByUid[task.assigneeId] ??
                          task.assigneeId)
                        : 'Chưa phân công';

                      const transitionCandidates = getNextTaskStatuses(
                        task.status
                      ).filter((targetStatus) =>
                        can(actor, 'task:update', {
                          projectStatus,
                          task,
                          taskInput: { status: targetStatus },
                        })
                      );

                      const canSelfClaim =
                        task.assigneeId === null &&
                        can(actor, 'task:claim', {
                          projectStatus,
                          task,
                        });

                      return (
                        <article
                          key={task.id}
                          className="rounded-lg border border-slate-200 bg-white p-3.5 shadow-2xs transition-colors hover:border-indigo-300"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <Badge
                              variant={
                                TASK_PRIORITY_BADGE_VARIANTS[task.priority]
                              }
                            >
                              {TASK_PRIORITY_LABELS[task.priority]}
                            </Badge>
                            <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                              rev {task.rev}
                            </span>
                          </div>

                          <h3 className="mt-2 text-sm font-semibold text-slate-900">
                            <button
                              type="button"
                              onClick={() => setDetailTask(task)}
                              className="text-left hover:text-indigo-600 focus-visible:outline-none focus-visible:underline"
                            >
                              {task.title}
                            </button>
                          </h3>

                          {task.description ? (
                            <p className="mt-1 text-xs text-slate-500 line-clamp-2 leading-relaxed">
                              {task.description}
                            </p>
                          ) : null}

                          <div className="mt-3 space-y-1 text-[11px] text-slate-500">
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate">{assigneeName}</span>
                              {task.estimateHours !== null ? (
                                <span className="inline-flex items-center gap-0.5 font-mono tabular-nums shrink-0">
                                  <Clock
                                    className="h-3 w-3 text-slate-400"
                                    aria-hidden="true"
                                  />
                                  {task.estimateHours}h
                                </span>
                              ) : null}
                            </div>

                            {task.dueDate ? (
                              <div
                                className={`flex items-center gap-1 font-mono tabular-nums ${
                                  isOverdue
                                    ? 'font-semibold text-rose-600'
                                    : 'text-slate-500'
                                }`}
                              >
                                <Calendar
                                  className="h-3 w-3 shrink-0"
                                  aria-hidden="true"
                                />
                                <span>
                                  {task.dueDate}
                                  {isOverdue ? ' (Quá hạn)' : ''}
                                </span>
                              </div>
                            ) : null}
                          </div>

                          {(transitionCandidates.length > 0 ||
                            canSelfClaim) && (
                            <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5">
                              {canSelfClaim ? (
                                <button
                                  type="button"
                                  disabled={busyTaskId === task.id}
                                  onClick={() => void handleCardClaim(task)}
                                  className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
                                >
                                  <UserCheck
                                    className="h-3 w-3"
                                    aria-hidden="true"
                                  />
                                  <span>Nhận việc</span>
                                </button>
                              ) : null}

                              {transitionCandidates.map((targetStatus) => (
                                <button
                                  key={targetStatus}
                                  type="button"
                                  disabled={busyTaskId === task.id}
                                  onClick={() =>
                                    void handleCardStatusStep(
                                      task,
                                      targetStatus
                                    )
                                  }
                                  className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                                >
                                  → {TASK_STATUS_LABELS[targetStatus]}
                                </button>
                              ))}
                            </div>
                          )}
                        </article>
                      );
                    })
                  )}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        /* List Table View */
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-medium text-slate-500">
              <tr>
                <th scope="col" className="px-4 py-3">
                  Công việc
                </th>
                <th scope="col" className="px-4 py-3">
                  Trạng thái
                </th>
                <th scope="col" className="px-4 py-3">
                  Ưu tiên
                </th>
                <th scope="col" className="px-4 py-3">
                  Người phụ trách
                </th>
                <th scope="col" className="px-4 py-3 text-right">
                  Hạn hoàn thành
                </th>
                <th scope="col" className="px-4 py-3 text-right">
                  Ước tính
                </th>
                <th scope="col" className="px-4 py-3 text-right">
                  Thao tác
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredTasks.map((task) => {
                const isOverdue =
                  task.archivedAt === null &&
                  task.status !== 'done' &&
                  task.dueDate !== null &&
                  task.dueDate < todayIsoDate;

                const assigneeName = task.assigneeId
                  ? (memberNameByUid[task.assigneeId] ?? task.assigneeId)
                  : 'Chưa phân công';

                return (
                  <tr
                    key={task.id}
                    className="hover:bg-slate-50/80 transition-colors"
                  >
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => setDetailTask(task)}
                        className="font-medium text-slate-900 hover:text-indigo-600 text-left"
                      >
                        {task.title}
                      </button>
                      <p className="mt-0.5 text-xs text-slate-400 font-mono tabular-nums">
                        rev {task.rev}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={TASK_STATUS_BADGE_VARIANTS[task.status]}>
                        {TASK_STATUS_LABELS[task.status]}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        variant={TASK_PRIORITY_BADGE_VARIANTS[task.priority]}
                      >
                        {TASK_PRIORITY_LABELS[task.priority]}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      {assigneeName}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-mono text-xs tabular-nums ${
                        isOverdue
                          ? 'font-semibold text-rose-600'
                          : 'text-slate-600'
                      }`}
                    >
                      {task.dueDate ?? '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-slate-600 tabular-nums">
                      {task.estimateHours !== null
                        ? `${task.estimateHours}h`
                        : '—'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setDetailTask(task)}
                      >
                        Chi tiết
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Create Task Modal */}
      {createModalOpen ? (
        <TaskFormModal
          key="create-task-modal"
          open={createModalOpen}
          onClose={() => setCreateModalOpen(false)}
          projectId={projectId}
          projectStatus={projectStatus}
          currentUserUid={currentUserUid}
          currentRole={currentRole}
          members={members}
          initialTask={null}
          onSaved={() => {
            setCreateModalOpen(false);
          }}
        />
      ) : null}

      {/* Edit Task Modal */}
      {editingTask ? (
        <TaskFormModal
          key={`edit-task-${editingTask.id}-${editingTask.rev}`}
          open={true}
          onClose={() => setEditingTask(null)}
          projectId={projectId}
          projectStatus={projectStatus}
          currentUserUid={currentUserUid}
          currentRole={currentRole}
          members={members}
          initialTask={editingTask}
          latestTask={liveEditingTask}
          onSaved={(saved) => {
            setEditingTask(null);
            if (detailTask && detailTask.id === saved.id) {
              setDetailTask(saved);
            }
          }}
        />
      ) : null}

      {/* Detail Modal */}
      {detailTask ? (
        <TaskDetailModal
          key={`detail-task-${detailTask.id}-${detailTask.rev}`}
          open={true}
          onClose={() => setDetailTask(null)}
          projectId={projectId}
          projectStatus={projectStatus}
          initialTask={detailTask}
          latestTask={liveDetailTask}
          members={members}
          currentUserUid={currentUserUid}
          currentRole={currentRole}
          onEditClick={(taskToEdit) => {
            setDetailTask(null);
            setEditingTask(taskToEdit);
          }}
          onTaskUpdated={(updated) => {
            setDetailTask(updated);
          }}
        />
      ) : null}
    </div>
  );
}
