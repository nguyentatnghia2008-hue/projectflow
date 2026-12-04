import { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  FolderKanban,
  FolderOpen,
  LogOut,
  Plus,
} from 'lucide-react';
import {
  getProjectMember,
  subscribeUserProjects,
} from '../../data';
import type {
  PermissionRole,
  Project,
  ProjectStatus,
} from '../../domain/types';
import { useRouter } from '../../app/router';
import {
  Badge,
  Button,
  EmptyState,
  ErrorBanner,
  Spinner,
  type BadgeVariant,
} from '../../shared/components';
import { useAuth } from '../auth';
import { CreateProjectModal } from './CreateProjectModal';

type ProjectFilter = 'all' | ProjectStatus;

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

export function ProjectListPage() {
  const { user, logout } = useAuth();
  const { navigate } = useRouter();

  const [projects, setProjects] = useState<Project[]>([]);
  const [rolesByProjectId, setRolesByProjectId] = useState<
    Record<string, PermissionRole>
  >({});
  const [loadedUid, setLoadedUid] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [statusFilter, setStatusFilter] = useState<ProjectFilter>('all');
  const [createModalOpen, setCreateModalOpen] = useState(false);

  const loading = user !== null && loadedUid !== user.uid;

  useEffect(() => {
    if (!user) {
      return;
    }

    const currentUid = user.uid;

    const unsubscribe = subscribeUserProjects(
      currentUid,
      (loadedProjects) => {
        setProjects(loadedProjects);
        setError(null);
        setLoadedUid(currentUid);

        // Fetch the user's exact permissionRole for each project
        void Promise.all(
          loadedProjects.map(async (proj) => {
            if (proj.ownerId === currentUid) {
              return [proj.id, 'owner' as const] as const;
            }
            try {
              const member = await getProjectMember(proj.id, currentUid);
              return [
                proj.id,
                member?.permissionRole ?? ('member' as const),
              ] as const;
            } catch {
              return [proj.id, 'member' as const] as const;
            }
          })
        ).then((entries) => {
          const nextMap: Record<string, PermissionRole> = {};
          for (const [pid, role] of entries) {
            nextMap[pid] = role;
          }
          setRolesByProjectId(nextMap);
        });
      },
      (subError) => {
        setError(subError);
        setLoadedUid(currentUid);
      }
    );

    return () => {
      unsubscribe();
    };
  }, [user]);

  const filteredProjects = useMemo(() => {
    if (statusFilter === 'all') {
      return projects;
    }
    return projects.filter((proj) => proj.status === statusFilter);
  }, [projects, statusFilter]);

  const counts = useMemo(() => {
    let active = 0;
    let archived = 0;
    for (const proj of projects) {
      if (proj.status === 'active') {
        active += 1;
      } else {
        archived += 1;
      }
    }
    return {
      all: projects.length,
      active,
      archived,
    };
  }, [projects]);

  if (!user) {
    return null;
  }

  const handleSignOut = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-6 py-4">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 rounded-md"
          >
            <FolderKanban
              className="h-5 w-5 text-indigo-600"
              aria-hidden="true"
            />
            <span>ProjectFlow</span>
          </button>

          <div className="hidden sm:flex items-center gap-2 text-xs text-slate-500">
            <span className="font-medium text-slate-700">
              {user.displayName}
            </span>
            {user.email ? (
              <>
                <span aria-hidden="true">·</span>
                <span>{user.email}</span>
              </>
            ) : null}
          </div>

          <div className="flex items-center gap-3 shrink-0">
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
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Danh sách dự án
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Quản lý các không gian làm việc, tiến độ và phân quyền thành viên của bạn.
            </p>
          </div>

          <Button
            type="button"
            variant="primary"
            icon={<Plus className="h-4 w-4" />}
            onClick={() => setCreateModalOpen(true)}
          >
            Tạo dự án mới
          </Button>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
          <div
            role="tablist"
            aria-label="Bộ lọc trạng thái dự án"
            className="inline-flex items-center gap-1 rounded-lg bg-slate-200/70 p-1"
          >
            {(
              [
                { id: 'all', label: 'Tất cả', count: counts.all },
                {
                  id: 'active',
                  label: 'Đang hoạt động',
                  count: counts.active,
                },
                {
                  id: 'archived',
                  label: 'Đã lưu trữ',
                  count: counts.archived,
                },
              ] as const
            ).map((tab) => {
              const active = statusFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setStatusFilter(tab.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className="ml-1.5 font-mono tabular-nums text-slate-400">
                    ({tab.count})
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {error ? (
          <div className="mt-6">
            <ErrorBanner
              error={error}
              onDismiss={() => setError(null)}
            />
          </div>
        ) : null}

        {loading ? (
          <div className="mt-12 flex flex-col items-center justify-center py-12 text-slate-500">
            <Spinner size="lg" label="Đang tải danh sách dự án..." />
            <p className="mt-3 text-sm">Đang đồng bộ danh sách dự án...</p>
          </div>
        ) : filteredProjects.length === 0 ? (
          <div className="mt-8">
            <EmptyState
              icon={<FolderOpen className="h-5 w-5" />}
              title={
                statusFilter === 'all'
                  ? 'Bạn chưa tham gia dự án nào'
                  : statusFilter === 'active'
                    ? 'Không có dự án đang hoạt động'
                    : 'Không có dự án đã lưu trữ'
              }
              description={
                statusFilter === 'all'
                  ? 'Khởi tạo dự án đầu tiên của bạn để bắt đầu phân công công việc hoặc sử dụng liên kết mời từ đồng nghiệp.'
                  : 'Thử chuyển bộ lọc trạng thái hoặc tạo một dự án mới.'
              }
              action={
                statusFilter !== 'archived' ? (
                  <Button
                    type="button"
                    variant="primary"
                    icon={<Plus className="h-4 w-4" />}
                    onClick={() => setCreateModalOpen(true)}
                  >
                    Khởi tạo dự án đầu tiên
                  </Button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {filteredProjects.map((project) => {
              const role: PermissionRole =
                rolesByProjectId[project.id] ??
                (project.ownerId === user.uid ? 'owner' : 'member');

              return (
                <article
                  key={project.id}
                  className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-indigo-300"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant={ROLE_BADGE_VARIANTS[role]}>
                        {ROLE_LABELS[role]}
                      </Badge>
                      <span className="text-xs text-slate-500">
                        {project.status === 'active'
                          ? 'Đang hoạt động'
                          : 'Đã lưu trữ'}
                      </span>
                    </div>

                    <h2 className="mt-3 text-base font-semibold text-slate-900 group-hover:text-indigo-600 transition-colors">
                      <button
                        type="button"
                        onClick={() => navigate(`/projects/${project.id}`)}
                        className="text-left focus-visible:outline-none focus-visible:underline"
                      >
                        {project.name}
                      </button>
                    </h2>

                    {project.goal ? (
                      <p className="mt-1.5 text-xs font-medium text-slate-700 line-clamp-1">
                        Mục tiêu: {project.goal}
                      </p>
                    ) : null}

                    <p className="mt-1.5 text-xs text-slate-500 line-clamp-2 leading-relaxed">
                      {project.description || 'Chưa có mô tả chi tiết cho dự án này.'}
                    </p>
                  </div>

                  <div className="mt-5 flex items-center justify-between gap-2 border-t border-slate-100 pt-3.5 text-xs text-slate-500">
                    <div className="flex items-center gap-1.5 tabular-nums">
                      <Calendar
                        className="h-3.5 w-3.5 text-slate-400"
                        aria-hidden="true"
                      />
                      <span>Hạn: {project.deadline}</span>
                    </div>

                    <button
                      type="button"
                      onClick={() => navigate(`/projects/${project.id}`)}
                      className="font-medium text-indigo-600 hover:text-indigo-700 whitespace-nowrap"
                    >
                      Mở dự án →
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      <CreateProjectModal
        open={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        currentUser={user}
        onCreated={(createdProject) => {
          setCreateModalOpen(false);
          navigate(`/projects/${createdProject.id}`);
        }}
      />
    </div>
  );
}
