import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  Calendar,
  Clock,
  Edit3,
  RefreshCw,
  UserCheck,
} from 'lucide-react';
import {
  claimTask,
  getTask,
  isAppDataError,
  restoreTask,
  softDeleteTask,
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
  ErrorBanner,
  Modal,
} from '../../shared/components';
import { TaskComments } from './TaskComments';
import {
  TASK_PRIORITY_BADGE_VARIANTS,
  TASK_PRIORITY_LABELS,
  TASK_STATUS_BADGE_VARIANTS,
  TASK_STATUS_LABELS,
} from './taskLabels';

export interface TaskDetailModalProps {
  open: boolean;
  onClose: () => void;
  projectId: string;
  projectStatus: ProjectStatus;
  initialTask: Task;
  latestTask?: Task | null;
  members: readonly ProjectMember[];
  currentUserUid: string;
  currentRole: PermissionRole;
  onEditClick: (taskToEdit: Task) => void;
  onTaskUpdated?: (updatedTask: Task) => void;
}

export function TaskDetailModal({
  open,
  onClose,
  projectId,
  projectStatus,
  initialTask,
  latestTask = null,
  members,
  currentUserUid,
  currentRole,
  onEditClick,
  onTaskUpdated,
}: TaskDetailModalProps) {
  const [workingTask, setWorkingTask] = useState<Task>(initialTask);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [reloadingLatest, setReloadingLatest] = useState(false);
  const [conflictDetected, setConflictDetected] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const actor = { uid: currentUserUid, role: currentRole };

  const memberNameByUid = useMemo(() => {
    const map: Record<string, string> = {};
    for (const m of members) {
      map[m.uid] = m.displayName;
    }
    return map;
  }, [members]);

  const canEditTask = can(actor, 'task:update', {
    projectStatus,
    task: workingTask,
  });

  const canClaimTask =
    workingTask.assigneeId === null &&
    can(actor, 'task:claim', {
      projectStatus,
      task: workingTask,
    });

  const canSoftDelete = can(actor, 'task:soft-delete', {
    projectStatus,
    task: workingTask,
  });

  const canRestore = can(actor, 'task:restore', {
    projectStatus,
    task: workingTask,
  });

  const allowedStatuses = TASK_STATUSES.filter((candidateStatus) =>
    can(actor, 'task:update', {
      projectStatus,
      task: workingTask,
      taskInput: { status: candidateStatus },
    })
  );

  const handleReloadLatest = async () => {
    setReloadingLatest(true);
    setError(null);
    try {
      const fresh =
        latestTask && latestTask.rev > workingTask.rev
          ? latestTask
          : await getTask(projectId, workingTask.id);
      if (fresh) {
        setWorkingTask(fresh);
        setConflictDetected(false);
        onTaskUpdated?.(fresh);
      }
    } catch (err) {
      setError(err);
    } finally {
      setReloadingLatest(false);
    }
  };

  const handleQuickStatusChange = async (nextStatus: TaskStatus) => {
    if (nextStatus === workingTask.status) {
      return;
    }
    setError(null);
    setBusyAction('status');
    try {
      const updated = await updateTask(projectId, workingTask.id, {
        title: workingTask.title,
        description: workingTask.description,
        status: nextStatus,
        priority: workingTask.priority,
        assigneeId: workingTask.assigneeId,
        dueDate: workingTask.dueDate,
        estimateHours: workingTask.estimateHours,
        rev: workingTask.rev,
      });
      setWorkingTask(updated);
      setConflictDetected(false);
      onTaskUpdated?.(updated);
    } catch (err) {
      if (isAppDataError(err) && err.code === 'CONFLICT_REV') {
        setConflictDetected(true);
      } else {
        setError(err);
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleQuickPriorityChange = async (nextPriority: TaskPriority) => {
    if (nextPriority === workingTask.priority) {
      return;
    }
    setError(null);
    setBusyAction('priority');
    try {
      const updated = await updateTask(projectId, workingTask.id, {
        title: workingTask.title,
        description: workingTask.description,
        status: workingTask.status,
        priority: nextPriority,
        assigneeId: workingTask.assigneeId,
        dueDate: workingTask.dueDate,
        estimateHours: workingTask.estimateHours,
        rev: workingTask.rev,
      });
      setWorkingTask(updated);
      setConflictDetected(false);
      onTaskUpdated?.(updated);
    } catch (err) {
      if (isAppDataError(err) && err.code === 'CONFLICT_REV') {
        setConflictDetected(true);
      } else {
        setError(err);
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleSelfClaim = async () => {
    setError(null);
    setBusyAction('claim');
    try {
      const updated = await claimTask(projectId, workingTask.id, {
        assigneeId: currentUserUid,
        rev: workingTask.rev,
      });
      setWorkingTask(updated);
      setConflictDetected(false);
      onTaskUpdated?.(updated);
    } catch (err) {
      if (isAppDataError(err) && err.code === 'CONFLICT_REV') {
        setConflictDetected(true);
      } else {
        setError(err);
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleSoftDelete = async () => {
    setError(null);
    setBusyAction('archive');
    try {
      const updated = await softDeleteTask(
        projectId,
        workingTask.id,
        currentUserUid,
        workingTask.rev
      );
      setWorkingTask(updated);
      setConflictDetected(false);
      onTaskUpdated?.(updated);
    } catch (err) {
      if (isAppDataError(err) && err.code === 'CONFLICT_REV') {
        setConflictDetected(true);
      } else {
        setError(err);
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleRestore = async () => {
    setError(null);
    setBusyAction('restore');
    try {
      const updated = await restoreTask(
        projectId,
        workingTask.id,
        workingTask.rev
      );
      setWorkingTask(updated);
      setConflictDetected(false);
      onTaskUpdated?.(updated);
    } catch (err) {
      if (isAppDataError(err) && err.code === 'CONFLICT_REV') {
        setConflictDetected(true);
      } else {
        setError(err);
      }
    } finally {
      setBusyAction(null);
    }
  };

  const assigneeLabel = workingTask.assigneeId
    ? (memberNameByUid[workingTask.assigneeId] ?? workingTask.assigneeId)
    : 'Chưa phân công';

  const creatorLabel =
    memberNameByUid[workingTask.createdBy] ?? workingTask.createdBy;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={workingTask.title}
      description={`Phiên bản: rev ${workingTask.rev} · Người tạo: ${creatorLabel}`}
      maxWidthClass="max-w-2xl"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {canSoftDelete ? (
              <Button
                type="button"
                variant="danger"
                size="sm"
                loading={busyAction === 'archive'}
                disabled={busyAction !== null || conflictDetected}
                icon={<Archive className="h-3.5 w-3.5" />}
                onClick={handleSoftDelete}
              >
                Lưu trữ
              </Button>
            ) : null}

            {canRestore ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                loading={busyAction === 'restore'}
                disabled={busyAction !== null || conflictDetected}
                icon={<ArchiveRestore className="h-3.5 w-3.5" />}
                onClick={handleRestore}
              >
                Khôi phục
              </Button>
            ) : null}
          </div>

          <div className="flex items-center gap-2">
            {canClaimTask ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                loading={busyAction === 'claim'}
                disabled={busyAction !== null || conflictDetected}
                icon={<UserCheck className="h-3.5 w-3.5" />}
                onClick={handleSelfClaim}
              >
                Nhận việc
              </Button>
            ) : null}

            {canEditTask ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                disabled={busyAction !== null || conflictDetected}
                icon={<Edit3 className="h-3.5 w-3.5" />}
                onClick={() => onEditClick(workingTask)}
              >
                Chỉnh sửa
              </Button>
            ) : null}

            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={onClose}
            >
              Đóng
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-5">
        {conflictDetected ? (
          <div
            role="alert"
            className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-amber-600"
                aria-hidden="true"
              />
              <div className="flex-1">
                <p className="font-semibold text-amber-950">
                  Xung đột phiên bản cập nhật (CONFLICT_REV)
                </p>
                <p className="mt-1 text-xs text-amber-800 leading-relaxed">
                  Công việc này vừa được thành viên khác cập nhật. Vui lòng tải lại bản mới nhất trước khi lưu.
                </p>
                <div className="mt-3">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    loading={reloadingLatest}
                    icon={<RefreshCw className="h-3.5 w-3.5" />}
                    onClick={handleReloadLatest}
                  >
                    Tải lại bản mới nhất
                  </Button>
                </div>
              </div>
            </div>
          </div>
        ) : null}

        {error ? (
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
        ) : null}

        {workingTask.archivedAt !== null ? (
          <div className="rounded-lg border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-900">
            Công việc này đang ở trạng thái <strong>Đã lưu trữ</strong> (Soft-deleted). Chỉ Chủ dự án hoặc Quản lý mới có thể khôi phục về danh sách hoạt động.
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={TASK_STATUS_BADGE_VARIANTS[workingTask.status]}>
            Trạng thái: {TASK_STATUS_LABELS[workingTask.status]}
          </Badge>
          <Badge variant={TASK_PRIORITY_BADGE_VARIANTS[workingTask.priority]}>
            Ưu tiên: {TASK_PRIORITY_LABELS[workingTask.priority]}
          </Badge>
          {workingTask.archivedAt !== null ? (
            <Badge variant="amber">Đã lưu trữ</Badge>
          ) : null}
        </div>

        <div>
          <h3 className="text-xs font-medium text-slate-500">
            Mô tả chi tiết
          </h3>
          <p className="mt-1.5 rounded-lg border border-slate-100 bg-slate-50/70 p-3 text-sm text-slate-700 whitespace-pre-line leading-relaxed">
            {workingTask.description || 'Chưa có mô tả chi tiết cho công việc này.'}
          </p>
        </div>

        {canEditTask ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 rounded-lg border border-slate-200 bg-slate-50/50 p-3.5">
            <div>
              <label
                htmlFor="detail-quick-status"
                className="block text-xs font-medium text-slate-700"
              >
                Chuyển nhanh trạng thái
              </label>
              <select
                id="detail-quick-status"
                disabled={busyAction !== null || conflictDetected}
                value={workingTask.status}
                onChange={(e) =>
                  void handleQuickStatusChange(e.target.value as TaskStatus)
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-600 focus:outline-none"
              >
                {allowedStatuses.map((s) => (
                  <option key={s} value={s}>
                    {TASK_STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="detail-quick-priority"
                className="block text-xs font-medium text-slate-700"
              >
                Đổi nhanh mức ưu tiên
              </label>
              <select
                id="detail-quick-priority"
                disabled={busyAction !== null || conflictDetected}
                value={workingTask.priority}
                onChange={(e) =>
                  void handleQuickPriorityChange(
                    e.target.value as TaskPriority
                  )
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-600 focus:outline-none"
              >
                {TASK_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {TASK_PRIORITY_LABELS[p]}
                  </option>
                ))}
              </select>
            </div>
          </div>
        ) : null}

        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
          <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-2.5">
            <dt className="text-slate-500">Người phụ trách</dt>
            <dd className="mt-1 font-medium text-slate-900 truncate">
              {assigneeLabel}
            </dd>
          </div>

          <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-2.5 tabular-nums">
            <dt className="inline-flex items-center gap-1 text-slate-500">
              <Calendar className="h-3 w-3" aria-hidden="true" />
              <span>Hạn hoàn thành</span>
            </dt>
            <dd className="mt-1 font-mono font-medium text-slate-900">
              {workingTask.dueDate ?? 'Chưa đặt hạn'}
            </dd>
          </div>

          <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-2.5 tabular-nums">
            <dt className="inline-flex items-center gap-1 text-slate-500">
              <Clock className="h-3 w-3" aria-hidden="true" />
              <span>Ước tính</span>
            </dt>
            <dd className="mt-1 font-mono font-medium text-slate-900">
              {workingTask.estimateHours !== null
                ? `${workingTask.estimateHours} giờ`
                : 'Chưa ước tính'}
            </dd>
          </div>

          <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-2.5 tabular-nums">
            <dt className="text-slate-500">Phiên bản</dt>
            <dd className="mt-1 font-mono font-medium text-slate-900">
              rev {workingTask.rev}
            </dd>
          </div>
        </dl>

        <TaskComments
          projectId={projectId}
          projectStatus={projectStatus}
          task={workingTask}
          members={members}
          currentUserUid={currentUserUid}
          currentRole={currentRole}
        />
      </div>
    </Modal>
  );
}
