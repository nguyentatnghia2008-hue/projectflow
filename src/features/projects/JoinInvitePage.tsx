import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  FolderKanban,
  Link2Off,
  UserPlus,
} from 'lucide-react';
import {
  getInvite,
  getProjectMember,
  redeemInvite,
} from '../../data';
import type { ProjectInvite } from '../../domain/types';
import { useRouter } from '../../app/router';
import {
  Button,
  ErrorBanner,
  Spinner,
} from '../../shared/components';
import { useAuth } from '../auth';

export interface JoinInvitePageProps {
  projectId: string;
  token: string;
}

type InviteCheckState =
  | { status: 'loading' }
  | { status: 'already-member' }
  | { status: 'not-found' }
  | { status: 'revoked'; invite: ProjectInvite }
  | { status: 'expired'; invite: ProjectInvite }
  | { status: 'exhausted'; invite: ProjectInvite }
  | { status: 'ready'; invite: ProjectInvite }
  | { status: 'error'; error: unknown };

export function JoinInvitePage({ projectId, token }: JoinInvitePageProps) {
  const { user, status: authStatus } = useAuth();
  const { navigate } = useRouter();

  const [resolvedCheck, setResolvedCheck] = useState<{
    key: string;
    state: InviteCheckState;
  } | null>(null);
  const [redeeming, setRedeeming] = useState(false);
  const [redeemError, setRedeemError] = useState<unknown>(null);

  const checkKey = `${projectId}:${token}:${user?.uid ?? ''}`;
  const checkState: InviteCheckState =
    resolvedCheck && resolvedCheck.key === checkKey
      ? resolvedCheck.state
      : { status: 'loading' };

  const invitePath = `/join/${encodeURIComponent(projectId)}/${encodeURIComponent(token)}`;

  useEffect(() => {
    if (authStatus === 'unauthenticated') {
      navigate(`/login?next=${encodeURIComponent(invitePath)}`, {
        replace: true,
      });
    }
  }, [authStatus, invitePath, navigate]);

  useEffect(() => {
    if (authStatus !== 'authenticated' || !user) {
      return;
    }

    let cancelled = false;
    const activeKey = `${projectId}:${token}:${user.uid}`;

    void (async () => {
      try {
        // First check if user is already a member of this project
        try {
          const existingMember = await getProjectMember(projectId, user.uid);
          if (existingMember) {
            if (!cancelled) {
              setResolvedCheck({
                key: activeKey,
                state: { status: 'already-member' },
              });
            }
            return;
          }
        } catch {
          // Non-members will receive permission-denied on getProjectMember, which is expected
        }

        const invite = await getInvite(projectId, token);
        if (cancelled) {
          return;
        }

        if (!invite) {
          setResolvedCheck({
            key: activeKey,
            state: { status: 'not-found' },
          });
          return;
        }

        if (invite.revoked) {
          setResolvedCheck({
            key: activeKey,
            state: { status: 'revoked', invite },
          });
          return;
        }

        if (invite.expiresAt.getTime() <= Date.now()) {
          setResolvedCheck({
            key: activeKey,
            state: { status: 'expired', invite },
          });
          return;
        }

        if (invite.useCount >= invite.maxUses) {
          setResolvedCheck({
            key: activeKey,
            state: { status: 'exhausted', invite },
          });
          return;
        }

        setResolvedCheck({
          key: activeKey,
          state: { status: 'ready', invite },
        });
      } catch (err) {
        if (!cancelled) {
          setResolvedCheck({
            key: activeKey,
            state: { status: 'error', error: err },
          });
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authStatus, projectId, token, user]);

  if (authStatus === 'loading' || authStatus === 'unauthenticated' || !user) {
    return (
      <main className="min-h-screen bg-slate-50 px-4 py-12 flex items-center justify-center">
        <div className="flex flex-col items-center text-slate-500">
          <Spinner size="lg" label="Đang kiểm tra phiên đăng nhập..." />
          <p className="mt-3 text-sm">Đang kiểm tra thông tin xác thực...</p>
        </div>
      </main>
    );
  }

  const handleConfirmJoin = async () => {
    setRedeemError(null);
    setRedeeming(true);
    try {
      await redeemInvite(projectId, token, {
        uid: user.uid,
        displayName: user.displayName,
        photoURL: user.photoURL,
        title: 'Thành viên',
      });
      navigate(`/projects/${projectId}`, { replace: true });
    } catch (err) {
      setRedeemError(err);
    } finally {
      setRedeeming(false);
    }
  };

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-12 text-slate-900 flex flex-col items-center justify-center">
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center justify-center gap-2 text-lg font-bold text-slate-900">
          <FolderKanban className="h-5 w-5 text-indigo-600" aria-hidden="true" />
          <span>ProjectFlow</span>
        </div>

        <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-7 shadow-xs">
          {checkState.status === 'loading' ? (
            <div className="flex flex-col items-center justify-center py-8 text-slate-500">
              <Spinner size="lg" label="Đang kiểm tra liên kết mời..." />
              <p className="mt-3 text-sm">Đang xác thực liên kết mời tham gia dự án...</p>
            </div>
          ) : null}

          {checkState.status === 'already-member' ? (
            <div className="text-center">
              <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
              </div>
              <h1 className="text-lg font-semibold text-slate-900">
                Bạn đã là thành viên của dự án này
              </h1>
              <p className="mt-1.5 text-sm text-slate-600">
                Tài khoản {user.displayName} đã có quyền truy cập vào dự án.
              </p>
              <div className="mt-6 flex items-center justify-center gap-3">
                <Button
                  type="button"
                  variant="primary"
                  onClick={() => navigate(`/projects/${projectId}`)}
                >
                  Đi tới dự án
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => navigate('/')}
                >
                  Về trang chủ
                </Button>
              </div>
            </div>
          ) : null}

          {checkState.status === 'not-found' ||
          checkState.status === 'revoked' ||
          checkState.status === 'expired' ||
          checkState.status === 'exhausted' ? (
            <div className="text-center">
              <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
                <Link2Off className="h-5 w-5" aria-hidden="true" />
              </div>
              <h1 className="text-lg font-semibold text-slate-900">
                {checkState.status === 'not-found'
                  ? 'Liên kết mời không tồn tại'
                  : checkState.status === 'revoked'
                    ? 'Liên kết mời đã bị thu hồi'
                    : checkState.status === 'expired'
                      ? 'Liên kết mời đã hết hạn'
                      : 'Liên kết mời đã hết lượt sử dụng'}
              </h1>
              <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                {checkState.status === 'not-found'
                  ? 'Mã mời không hợp lệ hoặc dự án không tồn tại. Vui lòng kiểm tra lại đường dẫn.'
                  : checkState.status === 'revoked'
                    ? `Liên kết mời vào dự án "${checkState.invite.projectName}" đã bị quản trị viên thu hồi.`
                    : checkState.status === 'expired'
                      ? `Liên kết mời vào dự án "${checkState.invite.projectName}" đã hết hiệu lực.`
                      : `Liên kết mời vào dự án "${checkState.invite.projectName}" đã đạt giới hạn ${checkState.invite.maxUses} lượt tham gia.`}
              </p>
              <div className="mt-6">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => navigate('/')}
                  className="w-full"
                >
                  Quay về danh sách dự án
                </Button>
              </div>
            </div>
          ) : null}

          {checkState.status === 'error' ? (
            <div className="space-y-4">
              <ErrorBanner
                title="Không thể kiểm tra liên kết mời"
                error={checkState.error}
              />
              <Button
                type="button"
                variant="secondary"
                onClick={() => navigate('/')}
                className="w-full"
              >
                Quay về danh sách dự án
              </Button>
            </div>
          ) : null}

          {checkState.status === 'ready' ? (
            <div>
              <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                <UserPlus className="h-5 w-5" aria-hidden="true" />
              </div>
              <h1 className="text-center text-lg font-semibold text-slate-900">
                Lời mời tham gia dự án
              </h1>
              <p className="mt-1 text-center text-sm text-slate-600">
                Bạn được mời tham gia làm thành viên của dự án:
              </p>

              <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4">
                <p className="text-base font-semibold text-slate-900">
                  {checkState.invite.projectName}
                </p>
                <dl className="mt-3 space-y-1.5 text-xs text-slate-600">
                  <div className="flex items-center justify-between">
                    <dt>Tài khoản tham gia:</dt>
                    <dd className="font-medium text-slate-900">
                      {user.displayName}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt>Vai trò được cấp:</dt>
                    <dd className="font-medium text-indigo-700">Thành viên</dd>
                  </div>
                  <div className="flex items-center justify-between tabular-nums">
                    <dt>Số lượt còn lại:</dt>
                    <dd className="font-mono font-medium text-slate-900">
                      {checkState.invite.maxUses - checkState.invite.useCount}/
                      {checkState.invite.maxUses}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between tabular-nums">
                    <dt>Hiệu lực đến:</dt>
                    <dd className="font-mono text-slate-700">
                      {checkState.invite.expiresAt.toISOString().slice(0, 10)}
                    </dd>
                  </div>
                </dl>
              </div>

              {redeemError ? (
                <div className="mt-4">
                  <ErrorBanner
                    error={redeemError}
                    onDismiss={() => setRedeemError(null)}
                  />
                </div>
              ) : null}

              <div className="mt-6 flex flex-col gap-2.5 sm:flex-row-reverse">
                <Button
                  type="button"
                  variant="primary"
                  loading={redeeming}
                  onClick={handleConfirmJoin}
                  className="flex-1"
                >
                  Xác nhận tham gia dự án
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={redeeming}
                  onClick={() => navigate('/')}
                  className="flex-1"
                >
                  Hủy
                </Button>
              </div>
            </div>
          ) : null}
        </section>
      </div>
    </main>
  );
}
