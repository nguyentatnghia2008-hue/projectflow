import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  FolderKanban,
  LogOut,
} from 'lucide-react';
import {
  subscribeProject,
  subscribeProjectMembers,
  subscribeProjectTasks,
} from '../../data';
import type {
  PermissionRole,
  Project,
  ProjectMember,
  Task,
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
import { MembersTab } from '../members';
import { ProjectOverviewTab } from '../overview';
import { ProjectSettingsTab } from '../settings';
import { TasksTab } from '../tasks';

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
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loadedProjectId, setLoadedProjectId] = useState<string | null>(null);
  const [loadedTasksProjectId, setLoadedTasksProjectId] = useState<
    string | null
  >(null);
  const [error, setError] = useState<unknown>(null);

  const loading = loadedProjectId !== projectId;
  const tasksLoading = loadedTasksProjectId !== projectId;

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

    const unsubTasks = subscribeProjectTasks(
      projectId,
      (loadedTasks) => {
        setTasks(loadedTasks);
        setLoadedTasksProjectId(projectId);
      },
      () => {
        setLoadedTasksProjectId(projectId);
      },
      { includeArchived: true }
    );

    return () => {
      unsubProject();
      unsubMembers();
      unsubTasks();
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
                <ProjectOverviewTab
                  project={project}
                  tasks={tasks}
                  members={members}
                  currentRole={currentRole}
                  tasksLoading={tasksLoading}
                  onNavigateToTasks={() => handleTabChange('tasks')}
                />
              ) : null}

              {activeTab === 'tasks' ? (
                <TasksTab
                  projectId={project.id}
                  projectStatus={project.status}
                  tasks={tasks}
                  members={members}
                  currentUserUid={user.uid}
                  currentRole={currentRole}
                  tasksLoading={tasksLoading}
                />
              ) : null}

              {activeTab === 'members' ? (
                <MembersTab
                  projectId={project.id}
                  projectName={project.name}
                  projectStatus={project.status}
                  members={members}
                  currentUserUid={user.uid}
                  currentRole={currentRole}
                />
              ) : null}

              {activeTab === 'settings' ? (
                <ProjectSettingsTab
                  key={`settings-${project.id}`}
                  project={project}
                  currentUserUid={user.uid}
                  currentRole={currentRole}
                />
              ) : null}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
