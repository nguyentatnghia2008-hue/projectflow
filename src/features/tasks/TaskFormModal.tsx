import { useState, type FormEvent } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import {
  createTask,
  getTask,
  isAppDataError,
  updateTask,
} from '../../data';
import {
  TASK_DESC_MAX,
  TASK_ESTIMATE_MAX,
  TASK_ESTIMATE_MIN,
  TASK_ESTIMATE_STEP,
  TASK_PRIORITIES,
  TASK_STATUSES,
  TASK_TITLE_MAX,
} from '../../domain/constants';
import { can } from '../../domain/permissions';
import { taskCreateSchema, taskUpdateSchema } from '../../domain/schemas';
import type {
  PermissionRole,
  ProjectMember,
  ProjectStatus,
  Task,
  TaskPriority,
  TaskStatus,
} from '../../domain/types';
import { Button, ErrorBanner, Modal } from '../../shared/components';
import { TASK_PRIORITY_LABELS, TASK_STATUS_LABELS } from './taskLabels';

export interface TaskFormModalProps {
  open: boolean;
  onClose: () => void;
  projectId: string;
  projectStatus: ProjectStatus;
  currentUserUid: string;
  currentRole: PermissionRole;
  members: readonly ProjectMember[];
  initialTask?: Task | null;
  latestTask?: Task | null;
  onSaved: (savedTask: Task) => void;
}

export function TaskFormModal({
  open,
  onClose,
  projectId,
  projectStatus,
  currentUserUid,
  currentRole,
  members,
  initialTask = null,
  latestTask = null,
  onSaved,
}: TaskFormModalProps) {
  const isEditMode = initialTask !== null;

  const [title, setTitle] = useState(initialTask?.title ?? '');
  const [description, setDescription] = useState(
    initialTask?.description ?? ''
  );
  const [status, setStatus] = useState<TaskStatus>(
    initialTask?.status ?? 'todo'
  );
  const [priority, setPriority] = useState<TaskPriority>(
    initialTask?.priority ?? 'medium'
  );
  const [assigneeId, setAssigneeId] = useState<string>(
    initialTask?.assigneeId ?? ''
  );
  const [dueDate, setDueDate] = useState<string>(initialTask?.dueDate ?? '');
  const [estimateInput, setEstimateInput] = useState<string>(
    initialTask?.estimateHours !== null &&
      initialTask?.estimateHours !== undefined
      ? String(initialTask.estimateHours)
      : ''
  );
  const [baseRev, setBaseRev] = useState<number>(initialTask?.rev ?? 1);

  const [submitting, setSubmitting] = useState(false);
  const [reloadingLatest, setReloadingLatest] = useState(false);
  const [conflictDetected, setConflictDetected] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const actor = { uid: currentUserUid, role: currentRole };

  const applyTaskToForm = (source: Task) => {
    setTitle(source.title);
    setDescription(source.description);
    setStatus(source.status);
    setPriority(source.priority);
    setAssigneeId(source.assigneeId ?? '');
    setDueDate(source.dueDate ?? '');
    setEstimateInput(
      source.estimateHours !== null ? String(source.estimateHours) : ''
    );
    setBaseRev(source.rev);
  };

  const handleReloadLatest = async () => {
    if (!initialTask) {
      return;
    }
    setReloadingLatest(true);
    setError(null);
    try {
      const fresh =
        latestTask && latestTask.rev > baseRev
          ? latestTask
          : await getTask(projectId, initialTask.id);
      if (fresh) {
        applyTaskToForm(fresh);
        setConflictDetected(false);
      }
    } catch (err) {
      setError(err);
    } finally {
      setReloadingLatest(false);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    const trimmedEstimate = estimateInput.trim();
    const parsedEstimate: number | null =
      trimmedEstimate === '' ? null : Number(trimmedEstimate);

    if (parsedEstimate !== null && Number.isNaN(parsedEstimate)) {
      setError('Số giờ ước tính phải là một số hợp lệ (bội số của 0.5).');
      return;
    }

    // Explicit null for empty optional fields
    const normalizedContent = {
      title: title.trim(),
      description: description.trim(),
      status,
      priority,
      assigneeId: assigneeId.trim() === '' ? null : assigneeId.trim(),
      dueDate: dueDate.trim() === '' ? null : dueDate.trim(),
      estimateHours: parsedEstimate,
    };

    if (!isEditMode) {
      const parsedCreate = taskCreateSchema.safeParse(normalizedContent);
      if (!parsedCreate.success) {
        const firstIssue = parsedCreate.error.issues[0];
        if (firstIssue?.path.includes('title')) {
          setError(
            `Tiêu đề công việc bắt buộc từ 1 đến ${TASK_TITLE_MAX} ký tự.`
          );
        } else if (firstIssue?.path.includes('estimateHours')) {
          setError(
            `Ước tính thời gian phải từ ${TASK_ESTIMATE_MIN} đến ${TASK_ESTIMATE_MAX} giờ (bước nhảy ${TASK_ESTIMATE_STEP} giờ).`
          );
        } else if (firstIssue?.path.includes('dueDate')) {
          setError('Hạn hoàn thành không đúng định dạng lịch YYYY-MM-DD.');
        } else {
          setError(parsedCreate.error);
        }
        return;
      }

      setSubmitting(true);
      try {
        const created = await createTask(
          projectId,
          currentUserUid,
          parsedCreate.data
        );
        onSaved(created);
      } catch (err) {
        setError(err);
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const parsedUpdate = taskUpdateSchema.safeParse({
      ...normalizedContent,
      rev: baseRev,
    });

    if (!parsedUpdate.success) {
      const firstIssue = parsedUpdate.error.issues[0];
      if (firstIssue?.path.includes('title')) {
        setError(
          `Tiêu đề công việc bắt buộc từ 1 đến ${TASK_TITLE_MAX} ký tự.`
        );
      } else if (firstIssue?.path.includes('estimateHours')) {
        setError(
          `Ước tính thời gian phải từ ${TASK_ESTIMATE_MIN} đến ${TASK_ESTIMATE_MAX} giờ (bước nhảy ${TASK_ESTIMATE_STEP} giờ).`
        );
      } else if (firstIssue?.path.includes('dueDate')) {
        setError('Hạn hoàn thành không đúng định dạng lịch YYYY-MM-DD.');
      } else {
        setError(parsedUpdate.error);
      }
      return;
    }

    setSubmitting(true);
    try {
      const updated = await updateTask(
        projectId,
        initialTask.id,
        parsedUpdate.data
      );
      setConflictDetected(false);
      onSaved(updated);
    } catch (err) {
      if (isAppDataError(err) && err.code === 'CONFLICT_REV') {
        setConflictDetected(true);
      } else {
        setError(err);
      }
    } finally {
      setSubmitting(false);
    }
  };

  // Determine allowed statuses and assignees for the current actor via can()
  const assignableMembers = members.filter((m) => {
    if (!isEditMode) {
      return can(actor, 'task:create', {
        projectStatus,
        taskInput: { assigneeId: m.uid },
      });
    }
    return can(actor, 'task:update', {
      projectStatus,
      task: initialTask,
      taskInput: { assigneeId: m.uid },
    });
  });

  const allowedStatuses = TASK_STATUSES.filter((candidateStatus) => {
    if (!isEditMode) {
      return can(actor, 'task:create', {
        projectStatus,
        taskInput: { status: candidateStatus },
      });
    }
    return can(actor, 'task:update', {
      projectStatus,
      task: initialTask,
      taskInput: { status: candidateStatus },
    });
  });

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!submitting) {
          onClose();
        }
      }}
      title={isEditMode ? 'Chỉnh sửa công việc' : 'Tạo công việc mới'}
      description={
        isEditMode
          ? `Phiên bản dữ liệu hiện tại: rev ${baseRev}`
          : 'Nhập thông tin công việc, mức độ ưu tiên và phân công thực hiện.'
      }
      maxWidthClass="max-w-xl"
      footer={
        <>
          <Button
            type="button"
            variant="secondary"
            disabled={submitting}
            onClick={onClose}
          >
            Hủy bỏ
          </Button>
          <Button
            type="submit"
            form="task-form-modal"
            variant="primary"
            loading={submitting}
            disabled={conflictDetected}
          >
            {isEditMode ? 'Lưu thay đổi' : 'Tạo công việc'}
          </Button>
        </>
      }
    >
      <form
        id="task-form-modal"
        onSubmit={handleSubmit}
        className="space-y-4"
        noValidate
      >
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

        <div>
          <label
            htmlFor="task-title-input"
            className="block text-xs font-medium text-slate-700"
          >
            Tiêu đề công việc <span className="text-rose-600">*</span>
          </label>
          <input
            id="task-title-input"
            type="text"
            required
            maxLength={TASK_TITLE_MAX}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ví dụ: Thiết kế luồng thanh toán và kiểm thử bảo mật"
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
          />
          <p className="mt-1 text-right text-[11px] text-slate-400 tabular-nums">
            {title.length}/{TASK_TITLE_MAX}
          </p>
        </div>

        <div>
          <label
            htmlFor="task-desc-input"
            className="block text-xs font-medium text-slate-700"
          >
            Mô tả công việc
          </label>
          <textarea
            id="task-desc-input"
            rows={3}
            maxLength={TASK_DESC_MAX}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Chi tiết yêu cầu, tiêu chí nghiệm thu hoặc tài liệu tham khảo..."
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
          />
          <p className="mt-1 text-right text-[11px] text-slate-400 tabular-nums">
            {description.length}/{TASK_DESC_MAX}
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="task-status-select"
              className="block text-xs font-medium text-slate-700"
            >
              Trạng thái
            </label>
            <select
              id="task-status-select"
              value={status}
              onChange={(e) => setStatus(e.target.value as TaskStatus)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
            >
              {allowedStatuses.map((s) => (
                <option key={s} value={s}>
                  {TASK_STATUS_LABELS[s]}
                </option>
              ))}
            </select>
            {currentRole === 'member' ? (
              <p className="mt-1 text-[11px] text-slate-500">
                Chỉ Chủ dự án hoặc Quản lý mới nghiệm thu sang Hoàn thành.
              </p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="task-priority-select"
              className="block text-xs font-medium text-slate-700"
            >
              Mức độ ưu tiên
            </label>
            <select
              id="task-priority-select"
              value={priority}
              onChange={(e) => setPriority(e.target.value as TaskPriority)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
            >
              {TASK_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {TASK_PRIORITY_LABELS[p]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label
              htmlFor="task-assignee-select"
              className="block text-xs font-medium text-slate-700"
            >
              Người phụ trách
            </label>
            <select
              id="task-assignee-select"
              value={assigneeId}
              onChange={(e) => setAssigneeId(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
            >
              <option value="">Chưa phân công</option>
              {assignableMembers.map((m) => (
                <option key={m.uid} value={m.uid}>
                  {m.displayName}
                  {m.uid === currentUserUid ? ' (Bạn)' : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="task-due-date"
              className="block text-xs font-medium text-slate-700"
            >
              Hạn hoàn thành
            </label>
            <input
              id="task-due-date"
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
            />
          </div>

          <div>
            <label
              htmlFor="task-estimate-input"
              className="block text-xs font-medium text-slate-700"
            >
              Ước tính (giờ)
            </label>
            <input
              id="task-estimate-input"
              type="number"
              min={TASK_ESTIMATE_MIN}
              max={TASK_ESTIMATE_MAX}
              step={TASK_ESTIMATE_STEP}
              value={estimateInput}
              onChange={(e) => setEstimateInput(e.target.value)}
              placeholder="Ví dụ: 2.5"
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
            />
          </div>
        </div>
      </form>
    </Modal>
  );
}
