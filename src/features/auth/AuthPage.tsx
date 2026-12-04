import { useEffect, useState, type FormEvent } from 'react';
import { FolderKanban, KeyRound, Mail, User as UserIcon } from 'lucide-react';
import { DISPLAY_NAME_MAX } from '../../domain/constants';
import { userProfileInputSchema } from '../../domain/schemas';
import { Button, ErrorBanner } from '../../shared/components';
import { useRouter } from '../../app/router';
import { useAuth } from './AuthContext';

type AuthMode = 'signin' | 'signup';

export interface AuthPageProps {
  nextPath?: string | null;
}

export function AuthPage({ nextPath = null }: AuthPageProps) {
  const {
    status,
    isConfigured,
    error,
    clearError,
    loginWithGoogle,
    loginWithEmail,
    registerWithEmail,
  } = useAuth();
  const { navigate } = useRouter();

  const [mode, setMode] = useState<AuthMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);

  const destination = nextPath && nextPath.startsWith('/') ? nextPath : '/';

  useEffect(() => {
    if (status === 'authenticated') {
      navigate(destination, { replace: true });
    }
  }, [status, destination, navigate]);

  const handleModeSwitch = (targetMode: AuthMode) => {
    setMode(targetMode);
    setValidationError(null);
    clearError();
  };

  const handleEmailSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setValidationError(null);
    clearError();

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setValidationError('Vui lòng nhập địa chỉ email hợp lệ.');
      return;
    }

    if (password.length < 6) {
      setValidationError('Mật khẩu phải có ít nhất 6 ký tự.');
      return;
    }

    if (mode === 'signup') {
      const parsedProfile = userProfileInputSchema.safeParse({
        displayName: displayName.trim(),
        photoURL: null,
      });
      if (!parsedProfile.success) {
        setValidationError(
          `Tên hiển thị bắt buộc từ 1 đến ${DISPLAY_NAME_MAX} ký tự.`
        );
        return;
      }
    }

    setSubmitting(true);
    try {
      if (mode === 'signin') {
        await loginWithEmail(trimmedEmail, password);
      } else {
        await registerWithEmail({
          email: trimmedEmail,
          password,
          displayName: displayName.trim(),
        });
      }
      navigate(destination, { replace: true });
    } catch {
      // Error is captured in AuthContext and displayed via ErrorBanner
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    setValidationError(null);
    clearError();
    setGoogleSubmitting(true);
    try {
      await loginWithGoogle();
      navigate(destination, { replace: true });
    } catch {
      // Error is captured in AuthContext and displayed via ErrorBanner
    } finally {
      setGoogleSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-12 text-slate-900 flex flex-col items-center justify-center">
      <div className="w-full max-w-md">
        <div className="mb-7 text-center">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
            <FolderKanban className="h-5 w-5" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            ProjectFlow
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Không gian quản lý dự án và phân quyền cộng tác thời gian thực
          </p>
        </div>

        <section
          aria-labelledby="auth-card-heading"
          className="rounded-xl border border-slate-200 bg-white p-6 sm:p-7 shadow-xs"
        >
          <div className="mb-6 flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => handleModeSwitch('signin')}
              className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                mode === 'signin'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Đăng nhập
            </button>
            <button
              type="button"
              onClick={() => handleModeSwitch('signup')}
              className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                mode === 'signup'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Đăng ký tài khoản
            </button>
          </div>

          <h2 id="auth-card-heading" className="sr-only">
            {mode === 'signin' ? 'Đăng nhập vào hệ thống' : 'Đăng ký tài khoản mới'}
          </h2>

          {!isConfigured ? (
            <div className="mb-5">
              <ErrorBanner
                title="Chưa cấu hình kết nối Firebase"
                error="Vui lòng thiết lập các biến môi trường VITE_FIREBASE_API_KEY, VITE_FIREBASE_AUTH_DOMAIN, VITE_FIREBASE_PROJECT_ID và VITE_FIREBASE_APP_ID trong tệp .env.local."
              />
            </div>
          ) : null}

          {validationError ? (
            <div className="mb-5">
              <ErrorBanner
                title="Thông tin chưa hợp lệ"
                error={validationError}
                onDismiss={() => setValidationError(null)}
              />
            </div>
          ) : null}

          {error ? (
            <div className="mb-5">
              <ErrorBanner
                title="Xác thực không thành công"
                error={error}
                onDismiss={clearError}
              />
            </div>
          ) : null}

          {nextPath ? (
            <div className="mb-5 rounded-lg border border-indigo-100 bg-indigo-50/70 px-3.5 py-2.5 text-xs text-indigo-800">
              Vui lòng đăng nhập để tiếp tục truy cập liên kết của bạn.
            </div>
          ) : null}

          <form onSubmit={handleEmailSubmit} className="space-y-4" noValidate>
            {mode === 'signup' ? (
              <div>
                <label
                  htmlFor="auth-display-name"
                  className="block text-xs font-medium text-slate-700"
                >
                  Tên hiển thị
                </label>
                <div className="relative mt-1.5">
                  <UserIcon
                    className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-display-name"
                    type="text"
                    required
                    maxLength={DISPLAY_NAME_MAX}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Nguyễn Văn A"
                    className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
                  />
                </div>
              </div>
            ) : null}

            <div>
              <label
                htmlFor="auth-email"
                className="block text-xs font-medium text-slate-700"
              >
                Địa chỉ Email
              </label>
              <div className="relative mt-1.5">
                <Mail
                  className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  id="auth-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ban@congty.vn"
                  className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="auth-password"
                className="block text-xs font-medium text-slate-700"
              >
                Mật khẩu
              </label>
              <div className="relative mt-1.5">
                <KeyRound
                  className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  id="auth-password"
                  type="password"
                  required
                  autoComplete={
                    mode === 'signin' ? 'current-password' : 'new-password'
                  }
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Tối thiểu 6 ký tự"
                  className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
                />
              </div>
            </div>

            <Button
              type="submit"
              variant="primary"
              loading={submitting}
              disabled={!isConfigured || googleSubmitting}
              className="w-full"
            >
              {mode === 'signin' ? 'Đăng nhập bằng Email' : 'Tạo tài khoản mới'}
            </Button>
          </form>

          <div className="my-5 flex items-center gap-3">
            <div className="h-px flex-1 bg-slate-200" />
            <span className="text-xs text-slate-400">hoặc</span>
            <div className="h-px flex-1 bg-slate-200" />
          </div>

          <Button
            type="button"
            variant="secondary"
            loading={googleSubmitting}
            disabled={!isConfigured || submitting}
            onClick={handleGoogleLogin}
            className="w-full"
          >
            Tiếp tục với tài khoản Google
          </Button>
        </section>
      </div>
    </main>
  );
}
