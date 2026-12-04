import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { MessageSquare, Send, Trash2 } from 'lucide-react';
import {
  createComment,
  deleteComment,
  subscribeTaskComments,
} from '../../data';
import { COMMENT_BODY_MAX } from '../../domain/constants';
import { can } from '../../domain/permissions';
import { commentCreateSchema } from '../../domain/schemas';
import type {
  PermissionRole,
  ProjectMember,
  ProjectStatus,
  Task,
  TaskComment,
} from '../../domain/types';
import {
  Button,
  ErrorBanner,
  Spinner,
} from '../../shared/components';

export interface TaskCommentsProps {
  projectId: string;
  projectStatus: ProjectStatus;
  task: Task;
  members: readonly ProjectMember[];
  currentUserUid: string;
  currentRole: PermissionRole;
}

function formatDateTimeVi(date: Date): string {
  return date.toLocaleString('vi-VN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function TaskComments({
  projectId,
  projectStatus,
  task,
  members,
  currentUserUid,
  currentRole,
}: TaskCommentsProps) {
  const [comments, setComments] = useState<TaskComment[]>([]);
  const [loadedTaskId, setLoadedTaskId] = useState<string | null>(null);
  const [body, setBody] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);

  const loading = loadedTaskId !== task.id;
  const actor = { uid: currentUserUid, role: currentRole };

  useEffect(() => {
    const activeTaskId = task.id;
    const unsubscribe = subscribeTaskComments(
      projectId,
      activeTaskId,
      (loadedComments) => {
        setComments(loadedComments);
        setLoadedTaskId(activeTaskId);
      },
      (subErr) => {
        setError(subErr);
        setLoadedTaskId(activeTaskId);
      }
    );

    return () => {
      unsubscribe();
    };
  }, [projectId, task.id]);

  const memberNameByUid = useMemo(() => {
    const map: Record<string, string> = {};
    for (const m of members) {
      map[m.uid] = m.displayName;
    }
    return map;
  }, [members]);

  const canCreate = can(actor, 'comment:create', {
    projectStatus,
    task,
  });

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    const parsed = commentCreateSchema.safeParse({
      body: body.trim(),
    });

    if (!parsed.success) {
      setError(
        `Nội dung bình luận bắt buộc từ 1 đến ${COMMENT_BODY_MAX} ký tự.`
      );
      return;
    }

    setSubmitting(true);
    try {
      await createComment(projectId, task.id, currentUserUid, parsed.data);
      setBody('');
    } catch (err) {
      setError(err);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (commentId: string) => {
    setError(null);
    setDeletingId(commentId);
    try {
      await deleteComment(projectId, task.id, commentId);
    } catch (err) {
      setError(err);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <section
      aria-labelledby="task-comments-heading"
      className="border-t border-slate-200 pt-5"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MessageSquare
            className="h-4 w-4 text-indigo-600"
            aria-hidden="true"
          />
          <h3
            id="task-comments-heading"
            className="text-sm font-semibold text-slate-900"
          >
            Thảo luận & Bình luận ({comments.length})
          </h3>
        </div>
      </div>

      {error ? (
        <div className="mt-3">
          <ErrorBanner error={error} onDismiss={() => setError(null)} />
        </div>
      ) : null}

      {loading ? (
        <div className="mt-4 flex items-center gap-2 text-xs text-slate-500">
          <Spinner size="sm" label="Đang tải bình luận..." />
          <span>Đang tải thảo luận...</span>
        </div>
      ) : comments.length === 0 ? (
        <p className="mt-3 rounded-lg border border-dashed border-slate-200 bg-slate-50/70 px-4 py-5 text-center text-xs text-slate-500">
          Chưa có bình luận nào cho công việc này.
        </p>
      ) : (
        <ul className="mt-3 max-h-60 space-y-2.5 overflow-y-auto pr-1">
          {comments.map((comment) => {
            const authorName =
              memberNameByUid[comment.authorId] ??
              `Thành viên (${comment.authorId.slice(0, 6)})`;
            const canDelete = can(actor, 'comment:delete', {
              projectStatus,
              task,
              comment,
            });

            return (
              <li
                key={comment.id}
                className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-900">
                      {authorName}
                      {comment.authorId === currentUserUid ? ' (Bạn)' : ''}
                    </span>
                    <span aria-hidden="true" className="text-slate-300">
                      ·
                    </span>
                    <span className="text-slate-500 tabular-nums">
                      {formatDateTimeVi(comment.createdAt)}
                    </span>
                  </div>

                  {canDelete ? (
                    <button
                      type="button"
                      disabled={deletingId === comment.id}
                      onClick={() => handleDelete(comment.id)}
                      aria-label="Xóa bình luận"
                      className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Xóa</span>
                    </button>
                  ) : null}
                </div>
                <p className="mt-1.5 text-slate-700 whitespace-pre-line leading-relaxed">
                  {comment.body}
                </p>
              </li>
            );
          })}
        </ul>
      )}

      {canCreate ? (
        <form onSubmit={handleSubmit} className="mt-4 space-y-2" noValidate>
          <label htmlFor="comment-body-input" className="sr-only">
            Nội dung bình luận
          </label>
          <textarea
            id="comment-body-input"
            rows={2}
            maxLength={COMMENT_BODY_MAX}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Viết bình luận trao đổi về công việc này..."
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
          />
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-slate-400 tabular-nums">
              {body.length}/{COMMENT_BODY_MAX}
            </span>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              loading={submitting}
              disabled={body.trim().length === 0}
              icon={<Send className="h-3.5 w-3.5" />}
            >
              Gửi bình luận
            </Button>
          </div>
        </form>
      ) : (
        <p className="mt-3 text-xs text-slate-500">
          Không thể gửi bình luận mới khi công việc hoặc dự án đã lưu trữ.
        </p>
      )}
    </section>
  );
}
