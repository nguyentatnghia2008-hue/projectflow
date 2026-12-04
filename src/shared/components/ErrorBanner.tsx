import { AlertCircle, X } from 'lucide-react';
import { formatAppError } from '../utils/errorMessages';

export interface ErrorBannerProps {
  error: unknown;
  title?: string;
  onDismiss?: () => void;
  className?: string;
}

export function ErrorBanner({
  error,
  title = 'Không thể thực hiện thao tác',
  onDismiss,
  className = '',
}: ErrorBannerProps) {
  if (!error) {
    return null;
  }

  const message =
    typeof error === 'string' ? error : formatAppError(error);

  return (
    <div
      role="alert"
      className={`flex items-start justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50/90 px-4 py-3 text-sm text-rose-800 ${className}`.trim()}
    >
      <div className="flex items-start gap-2.5">
        <AlertCircle
          className="mt-0.5 h-4 w-4 shrink-0 text-rose-600"
          aria-hidden="true"
        />
        <div>
          <p className="font-medium text-rose-900">{title}</p>
          <p className="mt-0.5 text-xs text-rose-700 leading-relaxed">
            {message}
          </p>
        </div>
      </div>

      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Đóng thông báo lỗi"
          className="rounded-md p-1 text-rose-500 hover:bg-rose-100 hover:text-rose-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-600"
        >
          <X className="h-4 w-4" />
        </button>
      ) : null}
    </div>
  );
}
