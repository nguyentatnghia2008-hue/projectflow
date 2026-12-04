import { useState, type FormEvent } from 'react';
import { createProject, type AuthUserSummary } from '../../data';
import {
  PROJECT_DESC_MAX,
  PROJECT_GOAL_MAX,
  PROJECT_NAME_MAX,
} from '../../domain/constants';
import { projectCreateSchema } from '../../domain/schemas';
import type { Project } from '../../domain/types';
import { Button, ErrorBanner, Modal } from '../../shared/components';

export interface CreateProjectModalProps {
  open: boolean;
  onClose: () => void;
  currentUser: AuthUserSummary;
  onCreated: (project: Project) => void;
}

function getTodayIsoString(): string {
  return new Date().toISOString().slice(0, 10);
}

function getDefaultDeadlineIsoString(): string {
  const future = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  return future.toISOString().slice(0, 10);
}

export function CreateProjectModal({
  open,
  onClose,
  currentUser,
  onCreated,
}: CreateProjectModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [goal, setGoal] = useState('');
  const [startDate, setStartDate] = useState(getTodayIsoString);
  const [deadline, setDeadline] = useState(getDefaultDeadlineIsoString);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const resetForm = () => {
    setName('');
    setDescription('');
    setGoal('');
    setStartDate(getTodayIsoString());
    setDeadline(getDefaultDeadlineIsoString());
    setError(null);
  };

  const handleClose = () => {
    if (submitting) {
      return;
    }
    setError(null);
    onClose();
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    const parsed = projectCreateSchema.safeParse({
      name: name.trim(),
      description: description.trim(),
      goal: goal.trim(),
      startDate,
      deadline,
    });

    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      if (firstIssue?.path.includes('name')) {
        setError(
          `Tên dự án bắt buộc từ 1 đến ${PROJECT_NAME_MAX} ký tự.`
        );
      } else if (firstIssue?.path.includes('deadline')) {
        setError('Ngày kết thúc (Deadline) phải lớn hơn hoặc bằng ngày bắt đầu.');
      } else if (firstIssue?.path.includes('startDate')) {
        setError('Ngày bắt đầu không đúng định dạng lịch YYYY-MM-DD.');
      } else {
        setError('Thông tin dự án chưa hợp lệ. Vui lòng kiểm tra lại các trường.');
      }
      return;
    }

    setSubmitting(true);
    try {
      const created = await createProject(parsed.data, {
        uid: currentUser.uid,
        displayName: currentUser.displayName,
        photoURL: currentUser.photoURL,
        title: 'Chủ dự án',
      });
      resetForm();
      onCreated(created);
    } catch (err) {
      setError(err);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Khởi tạo dự án mới"
      description="Thiết lập thông tin cơ bản và thời hạn cho không gian làm việc của nhóm."
      footer={
        <>
          <Button
            type="button"
            variant="secondary"
            onClick={handleClose}
            disabled={submitting}
          >
            Hủy bỏ
          </Button>
          <Button
            type="submit"
            form="create-project-form"
            variant="primary"
            loading={submitting}
          >
            Tạo dự án
          </Button>
        </>
      }
    >
      <form
        id="create-project-form"
        onSubmit={handleSubmit}
        className="space-y-4"
        noValidate
      >
        {error ? (
          <ErrorBanner
            error={error}
            onDismiss={() => setError(null)}
          />
        ) : null}

        <div>
          <label
            htmlFor="project-name-input"
            className="block text-xs font-medium text-slate-700"
          >
            Tên dự án <span className="text-rose-600">*</span>
          </label>
          <input
            id="project-name-input"
            type="text"
            required
            maxLength={PROJECT_NAME_MAX}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ví dụ: Nền tảng Thương mại Điện tử Q3"
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
          />
          <p className="mt-1 text-right text-[11px] text-slate-400 tabular-nums">
            {name.length}/{PROJECT_NAME_MAX}
          </p>
        </div>

        <div>
          <label
            htmlFor="project-goal-input"
            className="block text-xs font-medium text-slate-700"
          >
            Mục tiêu trọng tâm
          </label>
          <input
            id="project-goal-input"
            type="text"
            maxLength={PROJECT_GOAL_MAX}
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            placeholder="Ví dụ: Hoàn thành 100% tính năng thanh toán trước 30/06"
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
          />
          <p className="mt-1 text-right text-[11px] text-slate-400 tabular-nums">
            {goal.length}/{PROJECT_GOAL_MAX}
          </p>
        </div>

        <div>
          <label
            htmlFor="project-desc-input"
            className="block text-xs font-medium text-slate-700"
          >
            Mô tả chi tiết
          </label>
          <textarea
            id="project-desc-input"
            rows={3}
            maxLength={PROJECT_DESC_MAX}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Phạm vi công việc, quy chuẩn kỹ thuật và định hướng triển khai..."
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
          />
          <p className="mt-1 text-right text-[11px] text-slate-400 tabular-nums">
            {description.length}/{PROJECT_DESC_MAX}
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="project-start-date"
              className="block text-xs font-medium text-slate-700"
            >
              Ngày bắt đầu <span className="text-rose-600">*</span>
            </label>
            <input
              id="project-start-date"
              type="date"
              required
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
            />
          </div>

          <div>
            <label
              htmlFor="project-deadline"
              className="block text-xs font-medium text-slate-700"
            >
              Hạn hoàn thành <span className="text-rose-600">*</span>
            </label>
            <input
              id="project-deadline"
              type="date"
              required
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
            />
          </div>
        </div>
      </form>
    </Modal>
  );
}
