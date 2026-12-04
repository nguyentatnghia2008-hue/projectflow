import { useEffect, useState, type FormEvent } from 'react';
import {
  Ban,
  Check,
  Copy,
  Edit3,
  Link2,
  LogOut,
  Plus,
  Shield,
  UserMinus,
  Users,
} from 'lucide-react';
import {
  leaveProject,
  removeProjectMember,
  revokeInvite,
  subscribeProjectInvites,
  updateMemberRoleAndTitle,
  updateMemberTitle,
} from '../../data';
import { MEMBER_TITLE_MAX } from '../../domain/constants';
import { can } from '../../domain/permissions';
import {
  memberRoleTitleUpdateSchema,
  memberTitleUpdateSchema,
} from '../../domain/schemas';
import type {
  PermissionRole,
  ProjectInvite,
  ProjectMember,
  ProjectStatus,
} from '../../domain/types';
import { useRouter } from '../../app/router';
import {
  Badge,
  Button,
  EmptyState,
  ErrorBanner,
  Modal,
  Spinner,
  type BadgeVariant,
} from '../../shared/components';
import { CreateInviteModal } from './CreateInviteModal';

export interface MembersTabProps {
  projectId: string;
  projectName: string;
  projectStatus: ProjectStatus;
  members: readonly ProjectMember[];
  currentUserUid: string;
  currentRole: PermissionRole;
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

type InviteLifecycleStatus = 'active' | 'revoked' | 'expired' | 'exhausted';

function getInviteLifecycleStatus(
  invite: ProjectInvite,
  nowMs: number
): InviteLifecycleStatus {
  if (invite.revoked) {
    return 'revoked';
  }
  if (invite.expiresAt.getTime() <= nowMs) {
    return 'expired';
  }
  if (invite.useCount >= invite.maxUses) {
    return 'exhausted';
  }
  return 'active';
}

const INVITE_STATUS_LABELS: Record<InviteLifecycleStatus, string> = {
  active: 'Đang hoạt động',
  revoked: 'Đã thu hồi',
  expired: 'Hết hạn',
  exhausted: 'Hết lượt',
};

const INVITE_STATUS_VARIANTS: Record<InviteLifecycleStatus, BadgeVariant> = {
  active: 'emerald',
  revoked: 'rose',
  expired: 'amber',
  exhausted: 'neutral',
};

function getInitials(displayName: string): string {
  const parts = displayName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return 'U';
  }
  if (parts.length === 1) {
    return (parts[0]?.slice(0, 2) ?? 'U').toUpperCase();
  }
  const first = parts[0]?.[0] ?? '';
  const last = parts[parts.length - 1]?.[0] ?? '';
  return `${first}${last}`.toUpperCase();
}

export function MembersTab({
  projectId,
  projectName,
  projectStatus,
  members,
  currentUserUid,
  currentRole,
}: MembersTabProps) {
  const { navigate } = useRouter();
  const actor = { uid: currentUserUid, role: currentRole };

  const canListInvites = can(actor, 'invite:list', { projectStatus });
  const canCreateInvite = can(actor, 'invite:create', { projectStatus });

  // Invites subscription state (for Owner & Manager)
  const [invites, setInvites] = useState<ProjectInvite[]>([]);
  const [loadedInvitesKey, setLoadedInvitesKey] = useState<string | null>(null);
  const [inviteError, setInviteError] = useState<unknown>(null);
  const [nowMs, setNowMs] = useState<number>(() => new Date().getTime());

  const invitesSubscriptionKey = canListInvites
    ? `${projectId}:${currentRole}`
    : null;
  const invitesLoading =
    invitesSubscriptionKey !== null &&
    loadedInvitesKey !== invitesSubscriptionKey;

  useEffect(() => {
    if (!invitesSubscriptionKey) {
      return;
    }

    const activeKey = invitesSubscriptionKey;
    const unsubscribe = subscribeProjectInvites(
      projectId,
      (loadedInvites) => {
        setInvites(loadedInvites);
        setInviteError(null);
        setNowMs(new Date().getTime());
        setLoadedInvitesKey(activeKey);
      },
      (subErr) => {
        setInviteError(subErr);
        setLoadedInvitesKey(activeKey);
      }
    );

    return () => {
      unsubscribe();
    };
  }, [projectId, invitesSubscriptionKey]);

  // Member actions state
  const [actionError, setActionError] = useState<unknown>(null);
  const [editingMember, setEditingMember] = useState<ProjectMember | null>(
    null
  );
  const [titleInput, setTitleInput] = useState('');
  const [roleInput, setRoleInput] = useState<'manager' | 'member'>('member');
  const [savingMemberEdit, setSavingMemberEdit] = useState(false);

  const [memberToRemove, setMemberToRemove] = useState<ProjectMember | null>(
    null
  );
  const [removingMember, setRemovingMember] = useState(false);

  const [confirmLeaveOpen, setConfirmLeaveOpen] = useState(false);
  const [leavingProject, setLeavingProject] = useState(false);

  // Invite modals & actions state
  const [createInviteOpen, setCreateInviteOpen] = useState(false);
  const [inviteToRevoke, setInviteToRevoke] = useState<ProjectInvite | null>(
    null
  );
  const [revokingInvite, setRevokingInvite] = useState(false);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);

  const currentMemberRecord =
    members.find((m) => m.uid === currentUserUid) ?? null;

  const canSelfLeave =
    currentMemberRecord !== null &&
    currentMemberRecord.permissionRole !== 'owner' &&
    can(actor, 'member:remove', {
      projectStatus,
      targetMember: {
        uid: currentMemberRecord.uid,
        permissionRole: currentMemberRecord.permissionRole,
      },
    });

  const openEditMemberModal = (member: ProjectMember) => {
    setActionError(null);
    setEditingMember(member);
    setTitleInput(member.title);
    setRoleInput(
      member.permissionRole === 'manager' ? 'manager' : 'member'
    );
  };

  const handleSaveMemberEdit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editingMember) {
      return;
    }
    setActionError(null);

    // Explicit null handling when cleared -> stored as empty string '' per firestore.rules validStr(d.title, 0, 30)
    const clearedOrTrimmedTitle: string | null =
      titleInput.trim().length === 0 ? null : titleInput.trim();
    const persistedTitle = clearedOrTrimmedTitle ?? '';

    const canChangeTargetRole = can(actor, 'member:update-role', {
      projectStatus,
      targetMember: {
        uid: editingMember.uid,
        permissionRole: editingMember.permissionRole,
      },
    });

    setSavingMemberEdit(true);
    try {
      if (canChangeTargetRole) {
        const parsed = memberRoleTitleUpdateSchema.parse({
          permissionRole: roleInput,
          title: persistedTitle,
        });
        await updateMemberRoleAndTitle(projectId, editingMember.uid, parsed);
      } else {
        const parsed = memberTitleUpdateSchema.parse({
          title: persistedTitle,
        });
        await updateMemberTitle(projectId, editingMember.uid, parsed);
      }
      setEditingMember(null);
    } catch (err) {
      setActionError(err);
    } finally {
      setSavingMemberEdit(false);
    }
  };

  const handleConfirmRemoveMember = async () => {
    if (!memberToRemove) {
      return;
    }
    setActionError(null);
    setRemovingMember(true);
    try {
      await removeProjectMember(projectId, memberToRemove.uid);
      setMemberToRemove(null);
    } catch (err) {
      setActionError(err);
    } finally {
      setRemovingMember(false);
    }
  };

  const handleConfirmLeaveProject = async () => {
    setActionError(null);
    setLeavingProject(true);
    try {
      await leaveProject(projectId, currentUserUid);
      setConfirmLeaveOpen(false);
      navigate('/', { replace: true });
    } catch (err) {
      setActionError(err);
      setLeavingProject(false);
    }
  };

  const handleCopyInviteUrl = async (token: string) => {
    const url = `${window.location.origin}/join/${encodeURIComponent(projectId)}/${encodeURIComponent(token)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedToken(token);
      window.setTimeout(() => {
        setCopiedToken((prev) => (prev === token ? null : prev));
      }, 2500);
    } catch {
      setCopiedToken(null);
    }
  };

  const handleConfirmRevokeInvite = async () => {
    if (!inviteToRevoke) {
      return;
    }
    setInviteError(null);
    setRevokingInvite(true);
    try {
      await revokeInvite(projectId, inviteToRevoke.token);
      setInviteToRevoke(null);
    } catch (err) {
      setInviteError(err);
    } finally {
      setRevokingInvite(false);
    }
  };

  return (
    <div className="space-y-6">
      {actionError ? (
        <ErrorBanner
          error={actionError}
          onDismiss={() => setActionError(null)}
        />
      ) : null}

      {/* Section 1: Member Directory */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2.5">
            <Users className="h-5 w-5 text-indigo-600" aria-hidden="true" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Danh sách thành viên ({members.length})
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Quản lý vai trò truy cập, chức danh chuyên môn và nhân sự trong dự án.
              </p>
            </div>
          </div>

          {canSelfLeave ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              icon={<LogOut className="h-3.5 w-3.5 text-rose-600" />}
              onClick={() => setConfirmLeaveOpen(true)}
            >
              Rời khỏi dự án
            </Button>
          ) : null}
        </div>

        <ul className="mt-2 divide-y divide-slate-100">
          {members.map((member) => {
            const isSelf = member.uid === currentUserUid;
            const targetContext = {
              projectStatus,
              targetMember: {
                uid: member.uid,
                permissionRole: member.permissionRole,
              },
            };

            const canEditRole = can(
              actor,
              'member:update-role',
              targetContext
            );
            const canEditTitle = can(
              actor,
              'member:update-title',
              targetContext
            );
            const canRemoveTarget =
              !isSelf && can(actor, 'member:remove', targetContext);

            return (
              <li
                key={member.uid}
                className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  {member.photoURL ? (
                    <img
                      src={member.photoURL}
                      alt={member.displayName}
                      referrerPolicy="no-referrer"
                      className="h-10 w-10 rounded-full object-cover border border-slate-200 shrink-0"
                    />
                  ) : (
                    <div
                      aria-hidden="true"
                      className="flex h-10 w-10 items-center justify-center rounded-full bg-indigo-50 text-xs font-semibold text-indigo-700 ring-1 ring-inset ring-indigo-600/20 shrink-0"
                    >
                      {getInitials(member.displayName)}
                    </div>
                  )}

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {member.displayName}
                        {isSelf ? ' (Bạn)' : ''}
                      </p>
                      <Badge
                        variant={ROLE_BADGE_VARIANTS[member.permissionRole]}
                      >
                        {ROLE_LABELS[member.permissionRole]}
                      </Badge>
                    </div>

                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span>
                        Chức danh:{' '}
                        <strong className="font-medium text-slate-700">
                          {member.title || 'Chưa thiết lập'}
                        </strong>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        Tham gia: {member.joinedAt.toISOString().slice(0, 10)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {canEditRole || canEditTitle ? (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      icon={<Edit3 className="h-3.5 w-3.5" />}
                      onClick={() => openEditMemberModal(member)}
                    >
                      {canEditRole
                        ? 'Phân quyền & Chức danh'
                        : 'Sửa chức danh'}
                    </Button>
                  ) : null}

                  {canRemoveTarget ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      icon={<UserMinus className="h-3.5 w-3.5 text-rose-600" />}
                      onClick={() => setMemberToRemove(member)}
                      className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                    >
                      Xóa khỏi dự án
                    </Button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {/* Section 2: Capability URL Invites Panel (Owner & Manager) */}
      {canListInvites ? (
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-4">
            <div className="flex items-center gap-2.5">
              <Link2 className="h-5 w-5 text-indigo-600" aria-hidden="true" />
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Liên kết mời tham gia (Capability URL)
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Chia sẻ đường dẫn bảo mật có giới hạn số lượt và ngày hết hạn để thêm thành viên mới.
                </p>
              </div>
            </div>

            {canCreateInvite ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                icon={<Plus className="h-4 w-4" />}
                onClick={() => setCreateInviteOpen(true)}
              >
                Tạo liên kết mời
              </Button>
            ) : null}
          </div>

          {inviteError ? (
            <div className="mt-4">
              <ErrorBanner
                error={inviteError}
                onDismiss={() => setInviteError(null)}
              />
            </div>
          ) : null}

          {invitesLoading ? (
            <div className="mt-6 flex items-center justify-center py-8 text-slate-500">
              <Spinner size="md" label="Đang tải danh sách liên kết mời..." />
              <span className="ml-2.5 text-sm">
                Đang tải danh sách liên kết mời...
              </span>
            </div>
          ) : invites.length === 0 ? (
            <div className="mt-5">
              <EmptyState
                icon={<Link2 className="h-5 w-5" />}
                title="Chưa có liên kết mời nào"
                description="Tạo liên kết mời Capability URL để gửi cho các thành viên mới tham gia vào dự án."
                action={
                  canCreateInvite ? (
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      icon={<Plus className="h-4 w-4" />}
                      onClick={() => setCreateInviteOpen(true)}
                    >
                      Tạo liên kết mời đầu tiên
                    </Button>
                  ) : undefined
                }
              />
            </div>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-medium text-slate-500">
                  <tr>
                    <th scope="col" className="px-4 py-3">
                      Mã liên kết (Token)
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Trạng thái
                    </th>
                    <th scope="col" className="px-4 py-3 text-right">
                      Lượt sử dụng
                    </th>
                    <th scope="col" className="px-4 py-3 text-right">
                      Hết hạn
                    </th>
                    <th scope="col" className="px-4 py-3 text-right">
                      Thao tác
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {invites.map((invite) => {
                    const lifecycle = getInviteLifecycleStatus(invite, nowMs);
                    const canRevokeThis =
                      lifecycle === 'active' &&
                      can(actor, 'invite:revoke', {
                        projectStatus,
                        invite: { revoked: invite.revoked },
                      });
                    const isCopied = copiedToken === invite.token;

                    return (
                      <tr key={invite.token} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-mono text-xs text-slate-700">
                          {invite.token.slice(0, 10)}...{invite.token.slice(-6)}
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant={INVITE_STATUS_VARIANTS[lifecycle]}>
                            {INVITE_STATUS_LABELS[lifecycle]}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs text-slate-700 tabular-nums">
                          {invite.useCount} / {invite.maxUses}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs text-slate-600 tabular-nums">
                          {invite.expiresAt.toISOString().slice(0, 10)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center justify-end gap-2">
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              icon={
                                isCopied ? (
                                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
                                )
                              }
                              onClick={() =>
                                void handleCopyInviteUrl(invite.token)
                              }
                            >
                              {isCopied ? 'Đã sao chép' : 'Sao chép link mời'}
                            </Button>

                            {canRevokeThis ? (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                icon={
                                  <Ban className="h-3.5 w-3.5 text-rose-600" />
                                }
                                onClick={() => setInviteToRevoke(invite)}
                                className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                              >
                                Thu hồi
                              </Button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : (
        <section className="rounded-xl border border-slate-200 bg-white p-5 text-xs text-slate-500 flex items-center gap-2.5">
          <Shield className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
          <span>
            Chỉ Chủ dự án hoặc Quản lý mới có quyền tạo và quản lý các liên kết mời Capability URL.
          </span>
        </section>
      )}

      {/* Modal: Edit Member Role / Title */}
      {editingMember ? (
        <Modal
          open={true}
          onClose={() => {
            if (!savingMemberEdit) {
              setEditingMember(null);
            }
          }}
          title={`Cập nhật thông tin: ${editingMember.displayName}`}
          description="Điều chỉnh chức danh chuyên môn hoặc phân quyền trong dự án."
          footer={
            <>
              <Button
                type="button"
                variant="secondary"
                disabled={savingMemberEdit}
                onClick={() => setEditingMember(null)}
              >
                Hủy bỏ
              </Button>
              <Button
                type="submit"
                form="edit-member-form"
                variant="primary"
                loading={savingMemberEdit}
              >
                Lưu thay đổi
              </Button>
            </>
          }
        >
          <form
            id="edit-member-form"
            onSubmit={handleSaveMemberEdit}
            className="space-y-4"
            noValidate
          >
            {can(actor, 'member:update-role', {
              projectStatus,
              targetMember: {
                uid: editingMember.uid,
                permissionRole: editingMember.permissionRole,
              },
            }) ? (
              <div>
                <label
                  htmlFor="member-role-select"
                  className="block text-xs font-medium text-slate-700"
                >
                  Vai trò phân quyền
                </label>
                <select
                  id="member-role-select"
                  value={roleInput}
                  onChange={(e) =>
                    setRoleInput(e.target.value as 'manager' | 'member')
                  }
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
                >
                  <option value="member">Thành viên (Member)</option>
                  <option value="manager">Quản lý (Manager)</option>
                </select>
                <p className="mt-1 text-[11px] text-slate-500">
                  Quản lý có quyền chỉnh sửa cài đặt dự án, tạo liên kết mời và nghiệm thu/lưu trữ công việc.
                </p>
              </div>
            ) : null}

            <div>
              <label
                htmlFor="member-title-input"
                className="block text-xs font-medium text-slate-700"
              >
                Chức danh trong dự án (tối đa {MEMBER_TITLE_MAX} ký tự)
              </label>
              <input
                id="member-title-input"
                type="text"
                maxLength={MEMBER_TITLE_MAX}
                value={titleInput}
                onChange={(e) => setTitleInput(e.target.value)}
                placeholder="Ví dụ: Kỹ sư Backend, Trưởng nhóm QA... (để trống để xóa)"
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
              />
              <p className="mt-1 text-right text-[11px] text-slate-400 tabular-nums">
                {titleInput.length}/{MEMBER_TITLE_MAX}
              </p>
            </div>
          </form>
        </Modal>
      ) : null}

      {/* Modal: Confirm Remove Member */}
      {memberToRemove ? (
        <Modal
          open={true}
          onClose={() => {
            if (!removingMember) {
              setMemberToRemove(null);
            }
          }}
          title="Xác nhận xóa thành viên"
          description={`Bạn có chắc chắn muốn xóa "${memberToRemove.displayName}" khỏi dự án "${projectName}"?`}
          footer={
            <>
              <Button
                type="button"
                variant="secondary"
                disabled={removingMember}
                onClick={() => setMemberToRemove(null)}
              >
                Hủy bỏ
              </Button>
              <Button
                type="button"
                variant="danger"
                loading={removingMember}
                onClick={() => void handleConfirmRemoveMember()}
              >
                Xác nhận xóa thành viên
              </Button>
            </>
          }
        >
          <p className="text-sm text-slate-600 leading-relaxed">
            Sau khi bị xóa, thành viên này sẽ không còn quyền truy cập vào dự án, bảng công việc và tài liệu thảo luận trừ khi được mời lại bằng liên kết mới.
          </p>
        </Modal>
      ) : null}

      {/* Modal: Confirm Self-Leave Project */}
      {confirmLeaveOpen ? (
        <Modal
          open={true}
          onClose={() => {
            if (!leavingProject) {
              setConfirmLeaveOpen(false);
            }
          }}
          title="Xác nhận rời khỏi dự án"
          description={`Bạn sắp rời khỏi dự án "${projectName}".`}
          footer={
            <>
              <Button
                type="button"
                variant="secondary"
                disabled={leavingProject}
                onClick={() => setConfirmLeaveOpen(false)}
              >
                Ở lại dự án
              </Button>
              <Button
                type="button"
                variant="danger"
                loading={leavingProject}
                onClick={() => void handleConfirmLeaveProject()}
              >
                Xác nhận rời dự án
              </Button>
            </>
          }
        >
          <p className="text-sm text-slate-600 leading-relaxed">
            Bạn sẽ mất quyền truy cập vào dự án này ngay sau khi rời đi. Để tham gia lại, bạn sẽ cần một liên kết mời mới từ Chủ dự án hoặc Quản lý.
          </p>
        </Modal>
      ) : null}

      {/* Modal: Confirm Revoke Invite */}
      {inviteToRevoke ? (
        <Modal
          open={true}
          onClose={() => {
            if (!revokingInvite) {
              setInviteToRevoke(null);
            }
          }}
          title="Xác nhận thu hồi liên kết mời"
          description="Liên kết mời sau khi thu hồi sẽ bị vô hiệu hóa vĩnh viễn."
          footer={
            <>
              <Button
                type="button"
                variant="secondary"
                disabled={revokingInvite}
                onClick={() => setInviteToRevoke(null)}
              >
                Hủy bỏ
              </Button>
              <Button
                type="button"
                variant="danger"
                loading={revokingInvite}
                onClick={() => void handleConfirmRevokeInvite()}
              >
                Thu hồi liên kết
              </Button>
            </>
          }
        >
          <p className="text-sm text-slate-600 leading-relaxed">
            Mã mời{' '}
            <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-800">
              {inviteToRevoke.token.slice(0, 10)}...
            </code>{' '}
            đã sử dụng {inviteToRevoke.useCount}/{inviteToRevoke.maxUses} lượt. Sau khi thu hồi, bất kỳ ai truy cập đường dẫn này đều sẽ bị từ chối.
          </p>
        </Modal>
      ) : null}

      {/* Modal: Create Invite */}
      {createInviteOpen ? (
        <CreateInviteModal
          open={createInviteOpen}
          onClose={() => setCreateInviteOpen(false)}
          projectId={projectId}
          projectName={projectName}
          currentUserUid={currentUserUid}
        />
      ) : null}
    </div>
  );
}
