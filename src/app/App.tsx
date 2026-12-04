import { useEffect, type ReactNode } from 'react';
import { Compass } from 'lucide-react';
import {
  AuthPage,
  AuthProvider,
  useAuth,
  VerifyEmailPage,
} from '../features/auth';
import {
  JoinInvitePage,
  ProjectListPage,
  ProjectWorkspaceLayout,
} from '../features/projects';
import { Button, EmptyState, Spinner } from '../shared/components';
import { RouterProvider, useRouter } from './router';

function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, status } = useAuth();
  const { pathname, search, navigate } = useRouter();

  useEffect(() => {
    if (status === 'unauthenticated') {
      const currentFull = `${pathname}${search}`;
      const loginTarget =
        currentFull && currentFull !== '/'
          ? `/login?next=${encodeURIComponent(currentFull)}`
          : '/login';
      navigate(loginTarget, { replace: true });
    }
  }, [status, pathname, search, navigate]);

  if (status === 'loading' || status === 'unauthenticated') {
    return (
      <main className="min-h-screen bg-slate-50 px-4 py-12 flex items-center justify-center">
        <div className="flex flex-col items-center text-slate-500">
          <Spinner size="lg" label="Đang tải phiên làm việc..." />
          <p className="mt-3 text-sm">Đang xác thực phiên làm việc...</p>
        </div>
      </main>
    );
  }

  if (user && !user.emailVerified) {
    return <VerifyEmailPage />;
  }

  return <>{children}</>;
}

function NotFoundView({ pathname }: { pathname: string }) {
  const { navigate } = useRouter();

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-12 flex items-center justify-center">
      <div className="w-full max-w-md">
        <EmptyState
          icon={<Compass className="h-5 w-5" />}
          title="Không tìm thấy trang (404)"
          description={`Đường dẫn "${pathname}" không tồn tại hoặc đã được di chuyển.`}
          action={
            <Button
              type="button"
              variant="primary"
              onClick={() => navigate('/')}
            >
              Về trang chủ ProjectFlow
            </Button>
          }
        />
      </div>
    </main>
  );
}

function AppRoutes() {
  const { route } = useRouter();
  const { user, status } = useAuth();

  switch (route.name) {
    case 'login':
      return <AuthPage nextPath={route.next} />;

    case 'hub':
      return (
        <ProtectedRoute>
          <ProjectListPage />
        </ProtectedRoute>
      );

    case 'project':
      return (
        <ProtectedRoute>
          <ProjectWorkspaceLayout
            projectId={route.projectId}
            activeTab={route.tab}
          />
        </ProtectedRoute>
      );

    case 'join':
      if (status === 'authenticated' && user && !user.emailVerified) {
        return <VerifyEmailPage />;
      }
      return (
        <JoinInvitePage
          projectId={route.projectId}
          token={route.token}
        />
      );

    case 'not-found':
      return <NotFoundView pathname={route.pathname} />;
  }
}

export default function App() {
  return (
    <RouterProvider>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </RouterProvider>
  );
}
