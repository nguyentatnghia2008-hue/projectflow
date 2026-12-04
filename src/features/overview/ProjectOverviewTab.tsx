import { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Target,
  TrendingUp,
} from 'lucide-react';
import { TASK_PRIORITIES, TASK_STATUSES } from '../../domain/constants';
import { computeProjectMetrics } from '../../domain/metrics';
import type {
  PermissionRole,
  Project,
  ProjectMember,
  Task,
  TaskPriority,
  TaskStatus,
} from '../../domain/types';
import {
  Badge,
  Button,
  Spinner,
} from '../../shared/components';
import {
  TASK_PRIORITY_BADGE_VARIANTS,
  TASK_PRIORITY_LABELS,
  TASK_STATUS_BADGE_VARIANTS,
  TASK_STATUS_LABELS,
} from '../tasks/taskLabels';

export interface ProjectOverviewTabProps {
  project: Project;
  tasks: readonly Task[];
  members: readonly ProjectMember[];
  currentRole: PermissionRole;
  tasksLoading?: boolean;
  onNavigateToTasks: () => void;
}

const ROLE_LABELS: Record<PermissionRole, string> = {
  owner: 'Chủ dự án',
  manager: 'Quản lý',
  member: 'Thành viên',
};

const STATUS_BAR_COLORS: Record<TaskStatus, string> = {
  backlog: 'bg-slate-400',
  todo: 'bg-sky-500',
  in_progress: 'bg-indigo-600',
  review: 'bg-amber-500',
  done: 'bg-emerald-600',
};

const PRIORITY_BAR_COLORS: Record<TaskPriority, string> = {
  low: 'bg-slate-400',
  medium: 'bg-sky-500',
  high: 'bg-amber-500',
  urgent: 'bg-rose-600',
};

export function ProjectOverviewTab({
  project,
  tasks,
  members,
  currentRole,
  tasksLoading = false,
  onNavigateToTasks,
}: ProjectOverviewTabProps) {
  const metrics = useMemo(
    () => computeProjectMetrics(tasks, new Date()),
    [tasks]
  );

  const openTasksCount = Math.max(
    0,
    metrics.totalActive - metrics.byStatus.done
  );

  if (tasksLoading) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white py-16 text-slate-500">
        <Spinner size="lg" label="Đang tính toán chỉ số dự án..." />
        <p className="mt-3 text-sm">Đang tổng hợp dữ liệu bảng điều khiển...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* KPI Stat Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-medium">
              Tổng công việc đang mở
            </span>
            <ClipboardList className="h-4 w-4 text-indigo-600" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {openTasksCount}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            Trên tổng số {metrics.totalActive} công việc hoạt động
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-medium">Quá hạn</span>
            <AlertTriangle
              className={`h-4 w-4 ${
                metrics.overdueCount > 0 ? 'text-rose-600' : 'text-slate-400'
              }`}
              aria-hidden="true"
            />
          </div>
          <p
            className={`mt-2 text-2xl font-bold tabular-nums ${
              metrics.overdueCount > 0 ? 'text-rose-600' : 'text-slate-900'
            }`}
          >
            {metrics.overdueCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {metrics.overdueCount > 0
              ? 'Cần ưu tiên xử lý ngay'
              : 'Không có công việc trễ hạn'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-medium">Tỷ lệ hoàn thành</span>
            <TrendingUp
              className="h-4 w-4 text-indigo-600"
              aria-hidden="true"
            />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {metrics.completionRate}%
          </p>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-indigo-600 transition-all"
              style={{ width: `${Math.min(100, metrics.completionRate)}%` }}
            />
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-medium">Đã hoàn thành</span>
            <CheckCircle2
              className="h-4 w-4 text-emerald-600"
              aria-hidden="true"
            />
          </div>
          <p className="mt-2 text-2xl font-bold text-emerald-700 tabular-nums">
            {metrics.byStatus.done}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            Đã nghiệm thu ({metrics.byStatus.done}/{metrics.totalActive})
          </p>
        </div>
      </div>

      {/* Breakdown Grid: By Status & By Priority */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Phân bổ theo trạng thái
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Chỉ tính các công việc đang hoạt động (không bao gồm đã lưu trữ).
              </p>
            </div>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              Tổng: {metrics.totalActive}
            </span>
          </div>

          <div className="mt-5 space-y-3.5">
            {TASK_STATUSES.map((status) => {
              const count = metrics.byStatus[status];
              const pct =
                metrics.totalActive === 0
                  ? 0
                  : Math.round((count / metrics.totalActive) * 100);

              return (
                <div key={status} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <Badge variant={TASK_STATUS_BADGE_VARIANTS[status]}>
                        {TASK_STATUS_LABELS[status]}
                      </Badge>
                    </div>
                    <span className="font-mono font-medium text-slate-700 tabular-nums">
                      {count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full transition-all ${STATUS_BAR_COLORS[status]}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Phân bổ theo mức độ ưu tiên
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Giúp nhóm nhận diện khối lượng công việc quan trọng và khẩn cấp.
              </p>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={onNavigateToTasks}
            >
              <span>Mở bảng công việc</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>

          <div className="mt-5 space-y-3.5">
            {TASK_PRIORITIES.map((priority) => {
              const count = metrics.byPriority[priority];
              const pct =
                metrics.totalActive === 0
                  ? 0
                  : Math.round((count / metrics.totalActive) * 100);

              return (
                <div key={priority} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <Badge variant={TASK_PRIORITY_BADGE_VARIANTS[priority]}>
                      {TASK_PRIORITY_LABELS[priority]}
                    </Badge>
                    <span className="font-mono font-medium text-slate-700 tabular-nums">
                      {count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full transition-all ${PRIORITY_BAR_COLORS[priority]}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Project Summary Card */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2.5">
            <Target className="h-5 w-5 text-indigo-600" aria-hidden="true" />
            <h2 className="text-base font-semibold text-slate-900">
              Thông tin & Mục tiêu dự án
            </h2>
          </div>

          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={onNavigateToTasks}
          >
            Quản lý công việc dự án
          </Button>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2 space-y-3">
            <div>
              <h3 className="text-xs font-medium text-slate-500">
                Mục tiêu trọng tâm
              </h3>
              <p className="mt-1 text-sm font-medium text-slate-900">
                {project.goal || 'Chưa thiết lập mục tiêu cụ thể.'}
              </p>
            </div>
            <div>
              <h3 className="text-xs font-medium text-slate-500">
                Mô tả phạm vi dự án
              </h3>
              <p className="mt-1 text-sm text-slate-600 leading-relaxed whitespace-pre-line">
                {project.description || 'Chưa có mô tả chi tiết cho dự án này.'}
              </p>
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-4 rounded-lg border border-slate-100 bg-slate-50/70 p-4 text-xs sm:grid-cols-2 lg:grid-cols-1">
            <div className="flex items-center justify-between">
              <dt className="text-slate-500">Trạng thái:</dt>
              <dd className="font-medium text-slate-900">
                {project.status === 'active' ? 'Đang hoạt động' : 'Đã lưu trữ'}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-slate-500">Vai trò của bạn:</dt>
              <dd className="font-medium text-indigo-700">
                {ROLE_LABELS[currentRole]}
              </dd>
            </div>
            <div className="flex items-center justify-between tabular-nums">
              <dt className="inline-flex items-center gap-1 text-slate-500">
                <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Ngày bắt đầu:</span>
              </dt>
              <dd className="font-mono font-medium text-slate-900">
                {project.startDate}
              </dd>
            </div>
            <div className="flex items-center justify-between tabular-nums">
              <dt className="inline-flex items-center gap-1 text-slate-500">
                <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Hạn hoàn thành:</span>
              </dt>
              <dd className="font-mono font-medium text-slate-900">
                {project.deadline}
              </dd>
            </div>
            <div className="flex items-center justify-between tabular-nums">
              <dt className="text-slate-500">Nhân sự tham gia:</dt>
              <dd className="font-mono font-medium text-slate-900">
                {members.length} thành viên
              </dd>
            </div>
          </dl>
        </div>
      </section>
    </div>
  );
}
