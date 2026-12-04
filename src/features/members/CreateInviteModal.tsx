import { useState, type FormEvent } from 'react';
import { Check, Copy, Link2 } from 'lucide-react';
import { createInvite } from '../../data';
import {
  INVITE_CLIENT_MAX_DAYS,
  INVITE_MAX_USES_MAX,
  INVITE_MAX_USES_MIN,
} from '../../domain/constants';
import type { ProjectInvite } from '../../domain/types';
import { Button, ErrorBanner, Modal } from '../../shared/components';

export interface CreateInviteModalProps {
  open: boolean;
  onClose: () => void;
  projectId: string;
  projectName: string;
  currentUserUid: string;
  onCreated?: (invite: ProjectInvite) => void;
}

export function CreateInviteModal({
  open,
  onClose,
  projectId,
  projectName,
  currentUserUid,
  onCreated,
}: CreateInviteModalProps) {
  const [maxUses, setMaxUses] = useState<number>(5);
  const [expiresInDays, setExpiresInDays] = useState<number>(7);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [createdInvite, setCreatedInvite] = useState<ProjectInvite | null>(
    null
  );
  const [copied, setCopied] = useState(false);

  const shareableUrl = createdInvite
    ? `${window.location.origin}/join/${encodeURIComponent(projectId)}/${encodeURIComponent(createdInvite.token)}`
    : '';

  const handleClose = () => {
    if (submitting) {
      return;
    }
    setError(null);
    setCreatedInvite(null);
    setCopied(false);
    onClose();
  };

  const handleCopyLink = async () => {
    if (!shareableUrl) {
      return;
    }
    try {
      await navigator.clipboard.writeText(shareableUrl);
      setCopied(true);
      window.setTimeout(() => {
        setCopied(false);
      }, 2500);
    } catch {
      // Fallback if clipboard API is restricted
      setCopied(false);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    if (
      !Number.isInteger(maxUses) ||
      maxUses < INVITE_MAX_USES_MIN ||
      maxUses > INVITE_MAX_USES_MAX
    ) {
      setError(
        `Số lượt sử dụng tối đa phải là số nguyên từ ${INVITE_MAX_USES_MIN} đến ${INVITE_MAX_USES_MAX}.`
      );
      return;
    }

    if (
      !Number.isInteger(expiresInDays) ||
      expiresInDays < 1 ||
      expiresInDays > INVITE_CLIENT_MAX_DAYS
    ) {
      setError(
        `Thời hạn hiệu lực phải từ 1 đến ${INVITE_CLIENT_MAX_DAYS} ngày.`
      );
      return;
    }

    setSubmitting(true);
    try {
      const invite = await createInvite(projectId, currentUserUid, {
        projectName,
        maxUses,
        expiresInDays,
      });
      setCreatedInvite(invite);
      onCreated?.(invite);
    } catch (err) {
      setError(err);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title={
        createdInvite
          ? 'Đã tạo liên kết mời thành công'
          : 'Tạo liên kết mời (Capability URL)'
      }
      description={
        createdInvite
          ? 'Sao chép liên kết dưới đây và gửi cho thành viên cần mời vào dự án.'
          : `Người nhận liên kết sẽ tham gia dự án "${projectName}" với vai trò Thành viên.`
      }
      footer={
        createdInvite ? (
          <>
            <Button
              type="button"
              variant="secondary"
              onClick={handleClose}
            >
              Đóng
            </Button>
            <Button
              type="button"
              variant="primary"
              icon={
                copied ? (
                  <Check className="h-4 w-4" />
                ) : (
                  <Copy className="h-4 w-4" />
                )
              }
              onClick={() => void handleCopyLink()}
            >
              {copied ? 'Đã sao chép!' : 'Sao chép link mời'}
            </Button>
          </>
        ) : (
          <>
            <Button
              type="button"
              variant="secondary"
              disabled={submitting}
              onClick={handleClose}
            >
              Hủy bỏ
            </Button>
            <Button
              type="submit"
              form="create-invite-form"
              variant="primary"
              loading={submitting}
              icon={<Link2 className="h-4 w-4" />}
            >
              Tạo liên kết mời
            </Button>
          </>
        )
      }
    >
      {createdInvite ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-4">
            <label
              htmlFor="generated-invite-url"
              className="block text-xs font-medium text-indigo-950"
            >
              Đường dẫn mời tham gia dự án
            </label>
            <div className="mt-2 flex items-center gap-2">
              <input
                id="generated-invite-url"
                type="text"
                readOnly
                value={shareableUrl}
                onFocus={(e) => e.currentTarget.select()}
                className="w-full rounded-lg border border-indigo-200 bg-white px-3 py-2 font-mono text-xs text-slate-800 focus:border-indigo-600 focus:outline-none"
              />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                icon={
                  copied ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )
                }
                onClick={() => void handleCopyLink()}
              >
                {copied ? 'Đã sao chép' : 'Sao chép'}
              </Button>
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 text-xs tabular-nums">
            <div>
              <dt className="text-slate-500">Giới hạn lượt dùng</dt>
              <dd className="mt-0.5 font-mono font-semibold text-slate-900">
                {createdInvite.useCount} / {createdInvite.maxUses} lượt
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Ngày hết hạn</dt>
              <dd className="mt-0.5 font-mono font-semibold text-slate-900">
                {createdInvite.expiresAt.toISOString().slice(0, 10)}
              </dd>
            </div>
          </dl>
        </div>
      ) : (
        <form
          id="create-invite-form"
          onSubmit={handleSubmit}
          className="space-y-4"
          noValidate
        >
          {error ? (
            <ErrorBanner error={error} onDismiss={() => setError(null)} />
          ) : null}

          <div>
            <label
              htmlFor="invite-max-uses"
              className="block text-xs font-medium text-slate-700"
            >
              Số lượt sử dụng tối đa ({INVITE_MAX_USES_MIN}–{INVITE_MAX_USES_MAX} lượt)
            </label>
            <input
              id="invite-max-uses"
              type="number"
              min={INVITE_MAX_USES_MIN}
              max={INVITE_MAX_USES_MAX}
              step={1}
              required
              value={maxUses}
              onChange={(e) => setMaxUses(Number(e.target.value))}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Mỗi tài khoản chỉ được sử dụng liên kết mời một lần duy nhất.
            </p>
          </div>

          <div>
            <label
              htmlFor="invite-expiry-days"
              className="block text-xs font-medium text-slate-700"
            >
              Thời hạn hiệu lực (tối đa {INVITE_CLIENT_MAX_DAYS} ngày)
            </label>
            <input
              id="invite-expiry-days"
              type="number"
              min={1}
              max={INVITE_CLIENT_MAX_DAYS}
              step={1}
              required
              value={expiresInDays}
              onChange={(e) => setExpiresInDays(Number(e.target.value))}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Hệ thống tự động giới hạn tối đa {INVITE_CLIENT_MAX_DAYS} ngày để đảm bảo an toàn theo quy tắc Firestore.
            </p>
          </div>
        </form>
      )}
    </Modal>
  );
}
