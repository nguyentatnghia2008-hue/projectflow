import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  CheckSquare,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Settings,
  Users,
} from 'lucide-react';
import {
  subscribeProject,
  subscribeProjectMembers,
} from '../../data';
import { can } from '../../domain/permissions';
import type {
  PermissionRole,
  Project,
  ProjectMember,
} from '../../domain/types';
import {
  useRouter,
  type ProjectWorkspaceTab,
} from '../../app/router';
import {
  Badge,
  Button,
  EmptyState,
  ErrorBanner,
  Spinner,
  type BadgeVariant,
} from '../../shared/components';
import { useAuth } from '../auth';

export interface ProjectWorkspaceLayoutProps {
  projectId: string;
  activeTab: ProjectWorkspaceTab;
}

const ROLE_LABELS: Record<PermissionRole, string> = {
  owner: 'Chủ dự án',
  manager: 'Quản lý',
  member: 'Thành viên',
};

const ROLE_BADGE_VARIANTS: Record<PermissionRole, BadgeVariant> = {
  owner: 'indigo',
  manager: 'sky',
  member: 'neutral',
};

const WORKSPACE_TAB_ITEMS: ReadonlyArray<{
  id: ProjectWorkspaceTab;
  label: string;
}> = [
  { id: 'overview', label: 'Tổng quan' },
  { id: 'tasks', label: 'Công việc' },
  { id: 'members', label: 'Thành viên' },
  { id: 'settings', label: 'Cài đặt' },
];

export function ProjectWorkspaceLayout({
  projectId,
  activeTab,
}: ProjectWorkspaceLayoutProps) {
  const { user, logout } = useAuth();
  const { navigate } = useRouter();

  const [project, setProject] = useState<Project | null>(null);
  const [members, setMembers] = useState<ProjectMember[]>([]);
  const [loadedProjectId, setLoadedProjectId] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);

  const loading = loadedProjectId !== projectId;

  useEffect(() => {
    const unsubProject = subscribeProject(
      projectId,
      (loadedProject) => {
        setProject(loadedProject);
        setError(null);
        setLoadedProjectId(projectId);
      },
      (projErr) => {
        setError(projErr);
        setLoadedProjectId(projectId);
      }
    );

    const unsubMembers = subscribeProjectMembers(
      projectId,
      (loadedMembers) => {
        setMembers(loadedMembers);
      },
      () => {
        // Handled primarily by project subscription error if user is non-member
      }
    );

    return () => {
      unsubProject();
      unsubMembers();
    };
  }, [projectId]);

  const currentMember = useMemo(() => {
    if (!user) {
      return null;
    }
    return members.find((m) => m.uid === user.uid) ?? null;
  }, [members, user]);

  const currentRole: PermissionRole = useMemo(() => {
    if (currentMember) {
      return currentMember.permissionRole;
    }
    if (project && user && project.ownerId === user.uid) {
      return 'owner';
    }
    return 'member';
  }, [currentMember, project, user]);

  if (!user) {
    return null;
  }

  const actor = { uid: user.uid, role: currentRole };
  const projectStatus = project?.status ?? 'active';

  const canCreateTask = can(actor, 'task:create', { projectStatus });
  const canCreateInvite = can(actor, 'invite:create', { projectStatus });
  const canUpdateSettings = can(actor, 'project:update-settings', {
    projectStatus,
  });
  const canArchiveProject = can(actor, 'project:archive', { projectStatus });

  const handleTabChange = (tab: ProjectWorkspaceTab) => {
    const targetPath =
      tab === 'overview'
        ? `/projects/${projectId}`
        : `/projects/${projectId}/${tab}`;
    navigate(targetPath);
  };

  const handleSignOut = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-6 py-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => navigate('/')}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Danh sách dự án</span>
            </button>
            <span className="text-slate-300" aria-hidden="true">
              /
            </span>
            <span className="inline-flex items-center gap-2 font-semibold text-slate-900 truncate">
              <FolderKanban
                className="h-4 w-4 text-indigo-600 shrink-0"
                aria-hidden="true"
              />
              <span className="truncate">
                {project?.name ?? 'Không gian dự án'}
              </span>
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden sm:inline text-xs text-slate-500">
              {user.displayName}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              icon={<LogOut className="h-4 w-4" />}
              onClick={handleSignOut}
            >
              Đăng xuất
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-8">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-16 text-slate-500">
            <Spinner size="lg" label="Đang tải dữ liệu dự án..." />
            <p className="mt-3 text-sm">Đang tải không gian làm việc...</p>
          </div>
        ) : error || !project ? (
          <div className="space-y-4">
            {error ? <ErrorBanner error={error} /> : null}
            <EmptyState
              title="Không thể truy cập dự án"
              description="Dự án này không tồn tại hoặc tài khoản của bạn chưa phải là thành viên của dự án."
              action={
                <Button
                  type="button"
                  variant="primary"
                  onClick={() => navigate('/')}
                >
                  Quay về danh sách dự án
                </Button>
              }
            />
          </div>
        ) : (
          <>
            <section className="rounded-xl border border-slate-200 bg-white p-6">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                      {project.name}
                    </h1>
                    <Badge
                      variant={
                        project.status === 'active' ? 'emerald' : 'amber'
                      }
                    >
                      {project.status === 'active'
                        ? 'Đang hoạt động'
                        : 'Đã lưu trữ'}
                    </Badge>
                    <Badge variant={ROLE_BADGE_VARIANTS[currentRole]}>
                      Vai trò: {ROLE_LABELS[currentRole]}
                    </Badge>
                  </div>

                  {project.goal ? (
                    <p className="mt-2 text-sm font-medium text-slate-700">
                      Mục tiêu: {project.goal}
                    </p>
                  ) : null}

                  {project.description ? (
                    <p className="mt-1 text-sm text-slate-500 leading-relaxed">
                      {project.description}
                    </p>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 tabular-nums shrink-0">
                  <div className="inline-flex items-center gap-1.5">
                    <Calendar
                      className="h-3.5 w-3.5 text-slate-400"
                      aria-hidden="true"
                    />
                    <span>
                      {project.startDate} → {project.deadline}
                    </span>
                  </div>
                  <span aria-hidden="true">·</span>
                  <span>{members.length} thành viên</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">rev {project.rev}</span>
                </div>
              </div>

              <nav
                aria-label="Điều hướng phân khu dự án"
                className="mt-6 flex items-center gap-2 border-t border-slate-100 pt-4 overflow-x-auto"
              >
                {WORKSPACE_TAB_ITEMS.map((tab) => {
                  const isActive = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => handleTabChange(tab.id)}
                      className={`rounded-lg px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                        isActive
                          ? 'bg-indigo-600 text-white'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </nav>
            </section>

            <section className="mt-6">
              {activeTab === 'overview' ? (
                <div className="rounded-xl border border-slate-200 bg-white p-6">
                  <div className="flex items-center gap-2.5">
                    <LayoutDashboard
                      className="h-5 w-5 text-indigo-600"
                      aria-hidden="true"
                    />
                    <h2 className="text-base font-semibold text-slate-900">
                      Tổng quan dự án
                    </h2>
                  </div>
                  <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                    Bảng chỉ số KPI, thống kê tiến độ công việc theo trạng thái, mức độ ưu tiên và cảnh báo quá hạn sẽ hiển thị tại đây trong Milestone 2B & 2C.
                  </p>
                  <dl className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3 border-t border-slate-100 pt-5 text-sm">
                    <div>
                      <dt className="text-xs text-slate-500">Ngày bắt đầu</dt>
                      <dd className="mt-1 font-semibold text-slate-900 tabular-nums">
                        {project.startDate}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-500">Hạn hoàn thành</dt>
                      <dd className="mt-1 font-semibold text-slate-900 tabular-nums">
                        {project.deadline}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-500">Quyền hạn hiện tại</dt>
                      <dd className="mt-1 font-semibold text-slate-900">
                        {ROLE_LABELS[currentRole]}
                      </dd>
                    </div>
                  </dl>
                </div>
              ) : null}

              {activeTab === 'tasks' ? (
                <div className="rounded-xl border border-slate-200 bg-white p-6">
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex items-center gap-2.5">
                      <CheckSquare
                        className="h-5 w-5 text-indigo-600"
                        aria-hidden="true"
                      />
                      <h2 className="text-base font-semibold text-slate-900">
                        Quản lý công việc
                      </h2>
                    </div>
                    <Badge variant={canCreateTask ? 'emerald' : 'neutral'}>
                      {canCreateTask
                        ? 'Có quyền tạo công việc'
                        : 'Chỉ xem (Dự án đã lưu trữ)'}
                    </Badge>
                  </div>
                  <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                    Bảng Kanban, bộ lọc công việc, tạo/cập nhật công việc với kiểm soát phiên bản (Optimistic Concurrency) và bình luận sẽ được tích hợp tại phân khu này trong Milestone 2B.
                  </p>
                </div>
              ) : null}

              {activeTab === 'members' ? (
                <div className="rounded-xl border border-slate-200 bg-white p-6">
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex items-center gap-2.5">
                      <Users
                        className="h-5 w-5 text-indigo-600"
                        aria-hidden="true"
                      />
                      <h2 className="text-base font-semibold text-slate-900">
                        Thành viên & Liên kết mời ({members.length})
                      </h2>
                    </div>
                    <Badge variant={canCreateInvite ? 'indigo' : 'neutral'}>
                      {canCreateInvite
                        ? 'Có quyền tạo liên kết mời'
                        : 'Quyền xem danh sách thành viên'}
                    </Badge>
                  </div>
                  <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                    Quản lý chức danh, phân quyền thành viên và tạo/thu hồi liên kết mời Capability URL sẽ được hoàn thiện trong Milestone 2C.
                  </p>

                  <ul className="mt-5 divide-y divide-slate-100 border-t border-slate-100">
                    {members.map((m) => (
                      <li
                        key={m.uid}
                        className="flex items-center justify-between gap-4 py-3 text-sm"
                      >
                        <div>
                          <p className="font-medium text-slate-900">
                            {m.displayName}
                            {m.uid === user.uid ? ' (Bạn)' : ''}
                          </p>
                          <p className="text-xs text-slate-500">
                            {m.title || 'Chưa cập nhật chức danh'}
                          </p>
                        </div>
                        <Badge variant={ROLE_BADGE_VARIANTS[m.permissionRole]}>
                          {ROLE_LABELS[m.permissionRole]}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {activeTab === 'settings' ? (
                <div className="rounded-xl border border-slate-200 bg-white p-6">
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex items-center gap-2.5">
                      <Settings
                        className="h-5 w-5 text-indigo-600"
                        aria-hidden="true"
                      />
                      <h2 className="text-base font-semibold text-slate-900">
                        Cài đặt dự án
                      </h2>
                    </div>
                    <Badge variant={canUpdateSettings ? 'indigo' : 'neutral'}>
                      {canUpdateSettings
                        ? 'Có quyền chỉnh sửa cài đặt'
                        : 'Chỉ xem cài đặt'}
                    </Badge>
                  </div>
                  <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                    Biểu mẫu cập nhật thông tin dự án, thời hạn và thao tác lưu trữ dự án{' '}
                    {canArchiveProject
                      ? '(dành cho Chủ dự án)'
                      : '(yêu cầu quyền Chủ dự án)'}{' '}
                    sẽ được cung cấp trong Milestone 2C.
                  </p>
                </div>
              ) : null}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
