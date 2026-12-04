import { useState } from 'react';
import {
  CheckCircle2,
  FolderKanban,
  LogOut,
  MailCheck,
  RefreshCw,
  Send,
} from 'lucide-react';
import { useEmulators } from '../../data';
import { useRouter } from '../../app/router';
import { Button, ErrorBanner } from '../../shared/components';
import { useAuth } from './AuthContext';

export function VerifyEmailPage() {
  const {
    user,
    error,
    clearError,
    resendVerificationEmail,
    refreshCurrentUser,
    logout,
  } = useAuth();
  const { navigate } = useRouter();

  const [resending, setResending] = useState(false);
  const [checking, setChecking] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [resentSuccess, setResentSuccess] = useState(false);
  const [stillUnverifiedMessage, setStillUnverifiedMessage] = useState<
    string | null
  >(null);

  const handleResend = async () => {
    setStillUnverifiedMessage(null);
    setResentSuccess(false);
    clearError();
    setResending(true);
    try {
      await resendVerificationEmail();
      setResentSuccess(true);
    } catch {
      // Error surfaced via AuthContext error state
    } finally {
      setResending(false);
    }
  };

  const handleCheckVerified = async () => {
    setStillUnverifiedMessage(null);
    clearError();
    setChecking(true);
    try {
      const refreshed = await refreshCurrentUser();
      if (!refreshed?.emailVerified) {
        setStillUnverifiedMessage(
          'Tài khoản vẫn chưa được xác thực email. Vui lòng mở đường dẫn xác thực trong hộp thư (hoặc cửa sổ terminal Auth Emulator) rồi bấm kiểm tra lại.'
        );
      }
    } catch {
      // Error surfaced via AuthContext error state
    } finally {
      setChecking(false);
    }
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await logout();
      navigate('/login', { replace: true });
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-12 text-slate-900 flex flex-col items-center justify-center">
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center justify-center gap-2 text-lg font-bold text-slate-900">
          <FolderKanban className="h-5 w-5 text-indigo-600" aria-hidden="true" />
          <span>ProjectFlow</span>
        </div>

        <section
          aria-labelledby="verify-email-heading"
          className="rounded-xl border border-slate-200 bg-white p-6 sm:p-7 shadow-xs"
        >
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
            <MailCheck className="h-6 w-6" aria-hidden="true" />
          </div>

          <h1
            id="verify-email-heading"
            className="text-center text-lg font-semibold text-slate-900"
          >
            Xác thực địa chỉ Email của bạn
          </h1>

          <p className="mt-2 text-center text-sm text-slate-600 leading-relaxed">
            Để đảm bảo an toàn theo quy tắc bảo mật hệ thống, tài khoản{' '}
            <strong className="font-semibold text-slate-900">
              {user?.email ?? user?.displayName ?? ''}
            </strong>{' '}
            cần được xác thực email trước khi truy cập hoặc tạo dự án.
          </p>

          {useEmulators ? (
            <div className="mt-4 rounded-lg border border-indigo-200 bg-indigo-50/70 p-3.5 text-xs text-indigo-900 leading-relaxed">
              <p className="font-semibold">Hướng dẫn trên môi trường Emulator:</p>
              <p className="mt-1 text-indigo-800">
                Kiểm tra cửa sổ terminal đang chạy Firebase Emulators để mở liên kết xác thực email được in ra, hoặc mở{' '}
                <code className="rounded bg-white px-1 py-0.5 font-mono">
                  http://127.0.0.1:4000/auth
                </code>{' '}
                để đánh dấu tài khoản đã xác thực email, sau đó bấm nút kiểm tra lại bên dưới.
              </p>
            </div>
          ) : null}

          {resentSuccess ? (
            <div
              role="status"
              className="mt-4 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/90 px-3.5 py-2.5 text-xs font-medium text-emerald-800"
            >
              <CheckCircle2
                className="h-4 w-4 shrink-0 text-emerald-600"
                aria-hidden="true"
              />
              <span>
                Đã gửi lại email xác thực thành công. Vui lòng kiểm tra hộp thư (hoặc log Emulator).
              </span>
            </div>
          ) : null}

          {stillUnverifiedMessage ? (
            <div className="mt-4">
              <ErrorBanner
                title="Chưa ghi nhận trạng thái xác thực"
                error={stillUnverifiedMessage}
                onDismiss={() => setStillUnverifiedMessage(null)}
              />
            </div>
          ) : null}

          {error ? (
            <div className="mt-4">
              <ErrorBanner
                title="Không thể thực hiện yêu cầu"
                error={error}
                onDismiss={clearError}
              />
            </div>
          ) : null}

          <div className="mt-6 space-y-2.5">
            <Button
              type="button"
              variant="primary"
              loading={checking}
              disabled={resending || signingOut}
              icon={<RefreshCw className="h-4 w-4" />}
              onClick={() => void handleCheckVerified()}
              className="w-full"
            >
              Tôi đã xác thực (Kiểm tra lại)
            </Button>

            <Button
              type="button"
              variant="secondary"
              loading={resending}
              disabled={checking || signingOut}
              icon={<Send className="h-4 w-4" />}
              onClick={() => void handleResend()}
              className="w-full"
            >
              Gửi lại email xác thực
            </Button>

            <Button
              type="button"
              variant="ghost"
              loading={signingOut}
              disabled={checking || resending}
              icon={<LogOut className="h-4 w-4" />}
              onClick={() => void handleSignOut()}
              className="w-full"
            >
              Đăng xuất
            </Button>
          </div>
        </section>
      </div>
    </main>
  );
}
