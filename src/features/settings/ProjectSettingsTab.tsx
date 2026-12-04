import { useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArchiveRestore,
  CheckCircle2,
  RefreshCw,
  Save,
  Settings,
  Trash2,
} from 'lucide-react';
import {
  deleteProject,
  getProject,
  isAppDataError,
  restoreProject,
  updateProject,
  updateProjectStatus,
} from '../../data';
import {
  PROJECT_DESC_MAX,
  PROJECT_GOAL_MAX,
  PROJECT_NAME_MAX,
} from '../../domain/constants';
import { can } from '../../domain/permissions';
import {
  projectStatusUpdateSchema,
  projectUpdateSchema,
} from '../../domain/schemas';
import type {
  PermissionRole,
  Project,
  ProjectStatus,
} from '../../domain/types';
import { useRouter } from '../../app/router';
import {
  Badge,
  Button,
  ErrorBanner,
  Modal,
} from '../../shared/components';

export interface ProjectSettingsTabProps {
  project: Project;
  currentUserUid: string;
  currentRole: PermissionRole;
}

export function ProjectSettingsTab({
  project,
  currentUserUid,
  currentRole,
}: ProjectSettingsTabProps) {
  const { navigate } = useRouter();
  const actor = { uid: currentUserUid, role: currentRole };

  const [name, setName] = useState(project.name);
  const [description, setDescription] = useState(project.description);
  const [goal, setGoal] = useState(project.goal);
  const [startDate, setStartDate] = useState(project.startDate);
  const [deadline, setDeadline] = useState(project.deadline);
  const [status, setStatus] = useState<ProjectStatus>(project.status);
  const [baseRev, setBaseRev] = useState<number>(project.rev);
  const [persistedStatus, setPersistedStatus] = useState<ProjectStatus>(
    project.status
  );

  const [submitting, setSubmitting] = useState(false);
  const [reloadingLatest, setReloadingLatest] = useState(false);
  const [conflictDetected, setConflictDetected] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [error, setError] = useState<unknown>(null);

  // Danger Zone delete confirmation modal state
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [confirmProjectName, setConfirmProjectName] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<unknown>(null);

  const canEditSettings = can(actor, 'project:update-settings', {
    projectStatus: persistedStatus,
  });

  const isOwner =
    can(actor, 'project:archive', { projectStatus: 'active' }) ||
    can(actor, 'project:restore', { projectStatus: 'archived' });

  const applyProjectSnapshot = (source: Project) => {
    setName(source.name);
    setDescription(source.description);
    setGoal(source.goal);
    setStartDate(source.startDate);
    setDeadline(source.deadline);
    setStatus(source.status);
    setPersistedStatus(source.status);
    setBaseRev(source.rev);
  };

  const handleReloadLatest = async () => {
    setReloadingLatest(true);
    setError(null);
    setSaveSuccess(false);
    try {
      const fresh =
        project.rev > baseRev
          ? project
          : await getProject(project.id);
      if (fresh) {
        applyProjectSnapshot(fresh);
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
    setSaveSuccess(false);

    // Explicit null for empty optional fields before normalizing to persisted strings
    const optionalDesc: string | null =
      description.trim().length === 0 ? null : description.trim();
    const optionalGoal: string | null =
      goal.trim().length === 0 ? null : goal.trim();

    let workingRev = baseRev;
    let latestSaved: Project | null = null;

    setSubmitting(true);
    try {
      // If project is currently archived and Owner switched status back to 'active', restore first
      if (
        isOwner &&
        persistedStatus === 'archived' &&
        status === 'active'
      ) {
        const parsedStatus = projectStatusUpdateSchema.parse({
          status: 'active',
          rev: workingRev,
        });
        latestSaved = await updateProjectStatus(
          project.id,
          parsedStatus
        );
        workingRev = latestSaved.rev;
      }

      // Update general settings if currently active (or just restored to active)
      if (persistedStatus === 'active' || status === 'active') {
        const parsedSettings = projectUpdateSchema.safeParse({
          name: name.trim(),
          description: optionalDesc ?? '',
          goal: optionalGoal ?? '',
          startDate,
          deadline,
          rev: workingRev,
        });

        if (!parsedSettings.success) {
          const firstIssue = parsedSettings.error.issues[0];
          if (firstIssue?.path.includes('name')) {
            setError(
              `Tên dự án bắt buộc từ 1 đến ${PROJECT_NAME_MAX} ký tự.`
            );
          } else if (firstIssue?.path.includes('deadline')) {
            setError(
              'Hạn hoàn thành (Deadline) phải lớn hơn hoặc bằng ngày bắt đầu.'
            );
          } else if (firstIssue?.path.includes('startDate')) {
            setError('Ngày bắt đầu không đúng định dạng lịch YYYY-MM-DD.');
          } else {
            setError(parsedSettings.error);
          }
          setSubmitting(false);
          return;
        }

        latestSaved = await updateProject(project.id, parsedSettings.data);
        workingRev = latestSaved.rev;
      }

      // If Owner changed status from 'active' to 'archived', execute status transition
      if (
        isOwner &&
        persistedStatus === 'active' &&
        status === 'archived'
      ) {
        const parsedArchive = projectStatusUpdateSchema.parse({
          status: 'archived',
          rev: workingRev,
        });
        latestSaved = await updateProjectStatus(
          project.id,
          parsedArchive
        );
      }

      if (latestSaved) {
        applyProjectSnapshot(latestSaved);
      }
      setConflictDetected(false);
      setSaveSuccess(true);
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

  const handleQuickRestoreProject = async () => {
    setError(null);
    setSaveSuccess(false);
    setSubmitting(true);
    try {
      const restored = await restoreProject(project.id, baseRev);
      applyProjectSnapshot(restored);
      setConflictDetected(false);
      setSaveSuccess(true);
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

  const handleConfirmDeleteProject = async (
    event: FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();
    setDeleteError(null);

    if (confirmProjectName.trim() !== project.name) {
      setDeleteError(
        `Tên dự án nhập vào không khớp với "${project.name}".`
      );
      return;
    }

    setDeleting(true);
    try {
      await deleteProject(project.id, baseRev);
      setDeleteModalOpen(false);
      navigate('/', { replace: true });
    } catch (err) {
      if (isAppDataError(err) && err.code === 'CONFLICT_REV') {
        setDeleteModalOpen(false);
        setConflictDetected(true);
      } else {
        setDeleteError(err);
      }
    } finally {
      setDeleting(false);
    }
  };

  const isFormReadOnly = !canEditSettings && !(isOwner && status === 'active');

  return (
    <div className="space-y-6">
      {/* Section 1: General Settings Form */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2.5">
            <Settings className="h-5 w-5 text-indigo-600" aria-hidden="true" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Cài đặt thông tin chung
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Phiên bản cấu hình hiện tại: <span className="font-mono">rev {baseRev}</span>
              </p>
            </div>
          </div>

          <Badge variant={canEditSettings ? 'indigo' : 'neutral'}>
            {canEditSettings
              ? 'Có quyền chỉnh sửa cài đặt'
              : 'Chế độ chỉ đọc'}
          </Badge>
        </div>

        {conflictDetected ? (
          <div
            role="alert"
            className="mt-5 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900"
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
                  Thông tin dự án vừa được thành viên khác cập nhật. Vui lòng tải lại bản mới nhất trước khi lưu.
                </p>
                <div className="mt-3">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    loading={reloadingLatest}
                    icon={<RefreshCw className="h-3.5 w-3.5" />}
                    onClick={() => void handleReloadLatest()}
                  >
                    Tải lại bản mới nhất
                  </Button>
                </div>
              </div>
            </div>
          </div>
        ) : null}

        {error ? (
          <div className="mt-5">
            <ErrorBanner error={error} onDismiss={() => setError(null)} />
          </div>
        ) : null}

        {saveSuccess ? (
          <div
            role="status"
            className="mt-5 flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/90 px-4 py-3 text-xs font-medium text-emerald-800"
          >
            <CheckCircle2
              className="h-4 w-4 shrink-0 text-emerald-600"
              aria-hidden="true"
            />
            <span>Đã lưu cập nhật cấu hình dự án thành công (rev {baseRev}).</span>
          </div>
        ) : null}

        {persistedStatus === 'archived' ? (
          <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-xl border border-amber-200 bg-amber-50/80 p-4 text-xs text-amber-900">
            <div>
              <p className="font-semibold">Dự án hiện đang ở trạng thái Đã lưu trữ</p>
              <p className="mt-0.5 text-amber-800">
                Các thông tin dự án và bảng công việc đang ở chế độ khóa chỉnh sửa.
              </p>
            </div>
            {isOwner ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                loading={submitting}
                disabled={conflictDetected}
                icon={<ArchiveRestore className="h-3.5 w-3.5" />}
                onClick={() => void handleQuickRestoreProject()}
              >
                Khôi phục hoạt động dự án
              </Button>
            ) : null}
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label
                htmlFor="settings-project-name"
                className="block text-xs font-medium text-slate-700"
              >
                Tên dự án <span className="text-rose-600">*</span>
              </label>
              <input
                id="settings-project-name"
                type="text"
                required
                disabled={isFormReadOnly || submitting}
                maxLength={PROJECT_NAME_MAX}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:bg-slate-100 disabled:text-slate-500 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
              />
              <p className="mt-1 text-right text-[11px] text-slate-400 tabular-nums">
                {name.length}/{PROJECT_NAME_MAX}
              </p>
            </div>

            <div>
              <label
                htmlFor="settings-project-status"
                className="block text-xs font-medium text-slate-700"
              >
                Trạng thái dự án
              </label>
              <select
                id="settings-project-status"
                disabled={!isOwner || submitting}
                value={status}
                onChange={(e) => setStatus(e.target.value as ProjectStatus)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:bg-slate-100 disabled:text-slate-500 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
              >
                <option value="active">Đang hoạt động</option>
                <option value="archived">Đã lưu trữ</option>
              </select>
              {!isOwner ? (
                <p className="mt-1 text-[11px] text-slate-400">
                  Chỉ Chủ dự án mới có thể đổi trạng thái lưu trữ.
                </p>
              ) : null}
            </div>
          </div>

          <div>
            <label
              htmlFor="settings-project-goal"
              className="block text-xs font-medium text-slate-700"
            >
              Mục tiêu trọng tâm
            </label>
            <input
              id="settings-project-goal"
              type="text"
              disabled={isFormReadOnly || submitting}
              maxLength={PROJECT_GOAL_MAX}
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              placeholder="Mục tiêu cốt lõi cần đạt được của dự án..."
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:bg-slate-100 disabled:text-slate-500 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
            />
            <p className="mt-1 text-right text-[11px] text-slate-400 tabular-nums">
              {goal.length}/{PROJECT_GOAL_MAX}
            </p>
          </div>

          <div>
            <label
              htmlFor="settings-project-description"
              className="block text-xs font-medium text-slate-700"
            >
              Mô tả chi tiết
            </label>
            <textarea
              id="settings-project-description"
              rows={3}
              disabled={isFormReadOnly || submitting}
              maxLength={PROJECT_DESC_MAX}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Mô tả phạm vi, quy trình phối hợp và tài liệu liên quan..."
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:bg-slate-100 disabled:text-slate-500 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
            />
            <p className="mt-1 text-right text-[11px] text-slate-400 tabular-nums">
              {description.length}/{PROJECT_DESC_MAX}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="settings-start-date"
                className="block text-xs font-medium text-slate-700"
              >
                Ngày bắt đầu <span className="text-rose-600">*</span>
              </label>
              <input
                id="settings-start-date"
                type="date"
                required
                disabled={isFormReadOnly || submitting}
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums disabled:bg-slate-100 disabled:text-slate-500 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
              />
            </div>

            <div>
              <label
                htmlFor="settings-deadline"
                className="block text-xs font-medium text-slate-700"
              >
                Hạn hoàn thành <span className="text-rose-600">*</span>
              </label>
              <input
                id="settings-deadline"
                type="date"
                required
                disabled={isFormReadOnly || submitting}
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums disabled:bg-slate-100 disabled:text-slate-500 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
              />
            </div>
          </div>

          {canEditSettings || isOwner ? (
            <div className="flex items-center justify-end border-t border-slate-100 pt-4">
              <Button
                type="submit"
                variant="primary"
                loading={submitting}
                disabled={conflictDetected || isFormReadOnly}
                icon={<Save className="h-4 w-4" />}
              >
                Lưu cấu hình dự án
              </Button>
            </div>
          ) : null}
        </form>
      </section>

      {/* Section 2: Danger Zone (Owner-only via can()) */}
      {isOwner ? (
        <section
          aria-labelledby="danger-zone-heading"
          className="rounded-xl border border-rose-200 bg-white p-6"
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2
                id="danger-zone-heading"
                className="text-base font-semibold text-rose-900"
              >
                Vùng nguy hiểm (Chỉ dành cho Chủ dự án)
              </h2>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                Xóa / ngừng kích hoạt dự án sẽ chuyển dự án sang trạng thái đóng lưu trữ bảo toàn lịch sử theo quy tắc bảo mật hệ thống.
              </p>
            </div>

            <Button
              type="button"
              variant="danger"
              size="sm"
              disabled={persistedStatus === 'archived'}
              icon={<Trash2 className="h-4 w-4" />}
              onClick={() => {
                setConfirmProjectName('');
                setDeleteError(null);
                setDeleteModalOpen(true);
              }}
            >
              Xóa dự án
            </Button>
          </div>
        </section>
      ) : null}

      {/* Modal: Strict Project Deletion Confirmation */}
      {deleteModalOpen ? (
        <Modal
          open={deleteModalOpen}
          onClose={() => {
            if (!deleting) {
              setDeleteModalOpen(false);
            }
          }}
          title="Xác nhận xóa dự án"
          description="Thao tác này yêu cầu xác nhận chính xác tên dự án trước khi thực thi."
          footer={
            <>
              <Button
                type="button"
                variant="secondary"
                disabled={deleting}
                onClick={() => setDeleteModalOpen(false)}
              >
                Hủy bỏ
              </Button>
              <Button
                type="submit"
                form="confirm-delete-project-form"
                variant="danger"
                loading={deleting}
                disabled={confirmProjectName.trim() !== project.name}
              >
                Xác nhận xóa dự án
              </Button>
            </>
          }
        >
          <form
            id="confirm-delete-project-form"
            onSubmit={handleConfirmDeleteProject}
            className="space-y-4"
            noValidate
          >
            {deleteError ? (
              <ErrorBanner
                error={deleteError}
                onDismiss={() => setDeleteError(null)}
              />
            ) : null}

            <p className="text-sm text-slate-600 leading-relaxed">
              Để xác nhận xóa dự án, vui lòng nhập chính xác tên dự án{' '}
              <strong className="font-semibold text-slate-900">
                {project.name}
              </strong>{' '}
              vào ô bên dưới:
            </p>

            <div>
              <label
                htmlFor="confirm-project-name-input"
                className="block text-xs font-medium text-slate-700"
              >
                Nhập lại tên dự án
              </label>
              <input
                id="confirm-project-name-input"
                type="text"
                required
                value={confirmProjectName}
                onChange={(e) => setConfirmProjectName(e.target.value)}
                placeholder={project.name}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-rose-600 focus:outline-none focus:ring-2 focus:ring-rose-600/20"
              />
            </div>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}
