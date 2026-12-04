import { describe, expect, it } from 'vitest';
import { can, type PermissionActor } from '../../src/domain/permissions';

const owner: PermissionActor = { uid: 'uid-owner', role: 'owner' };
const manager: PermissionActor = { uid: 'uid-manager', role: 'manager' };
const member: PermissionActor = { uid: 'uid-member', role: 'member' };

describe('Domain RBAC Permissions (can)', () => {
  describe('Project permissions', () => {
    it('allows all roles to read project', () => {
      expect(can(owner, 'project:read')).toBe(true);
      expect(can(manager, 'project:read')).toBe(true);
      expect(can(member, 'project:read')).toBe(true);
    });

    it('allows Owner and Manager to update settings when active, denies Member', () => {
      expect(can(owner, 'project:update-settings')).toBe(true);
      expect(can(manager, 'project:update-settings')).toBe(true);
      expect(can(member, 'project:update-settings')).toBe(false);

      // Archived project blocks settings update for all roles
      expect(
        can(owner, 'project:update-settings', { projectStatus: 'archived' })
      ).toBe(false);
      expect(
        can(manager, 'project:update-settings', { projectStatus: 'archived' })
      ).toBe(false);
    });

    it('allows only Owner to archive or restore project, and forbids hard delete for all roles', () => {
      expect(can(owner, 'project:archive', { projectStatus: 'active' })).toBe(
        true
      );
      expect(can(manager, 'project:archive', { projectStatus: 'active' })).toBe(
        false
      );
      expect(can(member, 'project:archive', { projectStatus: 'active' })).toBe(
        false
      );

      expect(
        can(owner, 'project:restore', { projectStatus: 'archived' })
      ).toBe(true);
      expect(
        can(manager, 'project:restore', { projectStatus: 'archived' })
      ).toBe(false);
      expect(
        can(member, 'project:restore', { projectStatus: 'archived' })
      ).toBe(false);

      expect(can(owner, 'project:delete')).toBe(false);
      expect(can(manager, 'project:delete')).toBe(false);
      expect(can(member, 'project:delete')).toBe(false);
    });
  });

  describe('Member management permissions', () => {
    const targetOwner = { uid: owner.uid, permissionRole: 'owner' as const };
    const targetManager = {
      uid: manager.uid,
      permissionRole: 'manager' as const,
    };
    const targetMember = { uid: member.uid, permissionRole: 'member' as const };
    const otherMember = { uid: 'uid-other', permissionRole: 'member' as const };

    it('allows any role to update only their own profile', () => {
      expect(
        can(owner, 'member:update-profile', { targetMember: targetOwner })
      ).toBe(true);
      expect(
        can(owner, 'member:update-profile', { targetMember: targetMember })
      ).toBe(false);
      expect(
        can(member, 'member:update-profile', { targetMember: targetMember })
      ).toBe(true);
      expect(
        can(member, 'member:update-profile', { targetMember: otherMember })
      ).toBe(false);
    });

    it('allows only Owner to change roles of non-owner members', () => {
      expect(
        can(owner, 'member:update-role', { targetMember: targetManager })
      ).toBe(true);
      expect(
        can(owner, 'member:update-role', { targetMember: targetMember })
      ).toBe(true);
      expect(
        can(owner, 'member:update-role', { targetMember: targetOwner })
      ).toBe(false);

      expect(
        can(manager, 'member:update-role', { targetMember: targetMember })
      ).toBe(false);
      expect(
        can(member, 'member:update-role', { targetMember: targetMember })
      ).toBe(false);
    });

    it('enforces title update hierarchy across Owner, Manager, and Member', () => {
      // Owner can update own title and any non-owner's title
      expect(
        can(owner, 'member:update-title', { targetMember: targetOwner })
      ).toBe(true);
      expect(
        can(owner, 'member:update-title', { targetMember: targetManager })
      ).toBe(true);
      expect(
        can(owner, 'member:update-title', { targetMember: targetMember })
      ).toBe(true);

      // Manager can only update title of a 'member', not another manager or self or owner
      expect(
        can(manager, 'member:update-title', { targetMember: targetMember })
      ).toBe(true);
      expect(
        can(manager, 'member:update-title', { targetMember: targetManager })
      ).toBe(false);
      expect(
        can(manager, 'member:update-title', { targetMember: targetOwner })
      ).toBe(false);

      // Member cannot update any title
      expect(
        can(member, 'member:update-title', { targetMember: targetMember })
      ).toBe(false);
    });

    it('allows Owner to remove non-owners and non-owners to leave, but prevents removing Owner or Manager removing others', () => {
      // Owner cannot remove self/owner
      expect(can(owner, 'member:remove', { targetMember: targetOwner })).toBe(
        false
      );
      expect(
        can(owner, 'member:remove', { targetMember: targetManager })
      ).toBe(true);
      expect(can(owner, 'member:remove', { targetMember: targetMember })).toBe(
        true
      );

      // Manager can leave project (remove self), but cannot remove another member
      expect(
        can(manager, 'member:remove', { targetMember: targetManager })
      ).toBe(true);
      expect(
        can(manager, 'member:remove', { targetMember: targetMember })
      ).toBe(false);

      // Member can leave project (remove self), cannot remove others
      expect(can(member, 'member:remove', { targetMember: targetMember })).toBe(
        true
      );
      expect(can(member, 'member:remove', { targetMember: otherMember })).toBe(
        false
      );
    });
  });

  describe('Invite permissions', () => {
    it('allows Owner and Manager to list, create, and revoke unrevoked invites; denies Member', () => {
      expect(can(owner, 'invite:list')).toBe(true);
      expect(can(manager, 'invite:list')).toBe(true);
      expect(can(member, 'invite:list')).toBe(false);

      expect(can(owner, 'invite:create')).toBe(true);
      expect(can(manager, 'invite:create')).toBe(true);
      expect(can(member, 'invite:create')).toBe(false);

      expect(
        can(owner, 'invite:revoke', { invite: { revoked: false } })
      ).toBe(true);
      expect(
        can(manager, 'invite:revoke', { invite: { revoked: false } })
      ).toBe(true);
      expect(
        can(member, 'invite:revoke', { invite: { revoked: false } })
      ).toBe(false);

      // Already revoked invite cannot be revoked again
      expect(
        can(owner, 'invite:revoke', { invite: { revoked: true } })
      ).toBe(false);
    });
  });

  describe('Task permissions', () => {
    const activeUnassignedTask = {
      createdBy: manager.uid,
      assigneeId: null,
      status: 'todo' as const,
      archivedAt: null,
    };

    const memberOwnTask = {
      createdBy: member.uid,
      assigneeId: member.uid,
      status: 'in_progress' as const,
      archivedAt: null,
    };

    const doneTask = {
      createdBy: member.uid,
      assigneeId: member.uid,
      status: 'done' as const,
      archivedAt: null,
    };

    const archivedTask = {
      createdBy: member.uid,
      assigneeId: member.uid,
      status: 'todo' as const,
      archivedAt: new Date('2026-04-01T00:00:00.000Z'),
    };

    it('enforces role rules on task:create (Member cannot create as done or assign others)', () => {
      expect(
        can(owner, 'task:create', {
          taskInput: { status: 'done', assigneeId: member.uid },
        })
      ).toBe(true);
      expect(
        can(manager, 'task:create', {
          taskInput: { status: 'done', assigneeId: member.uid },
        })
      ).toBe(true);

      expect(
        can(member, 'task:create', {
          taskInput: { status: 'todo', assigneeId: null },
        })
      ).toBe(true);
      expect(
        can(member, 'task:create', {
          taskInput: { status: 'todo', assigneeId: member.uid },
        })
      ).toBe(true);
      expect(
        can(member, 'task:create', {
          taskInput: { status: 'done', assigneeId: member.uid },
        })
      ).toBe(false);
      expect(
        can(member, 'task:create', {
          taskInput: { status: 'todo', assigneeId: manager.uid },
        })
      ).toBe(false);
    });

    it('enforces role and ownership rules on task:update and task:claim', () => {
      // Owner & Manager can update any non-archived task
      expect(
        can(owner, 'task:update', {
          task: activeUnassignedTask,
          taskInput: { status: 'done' },
        })
      ).toBe(true);
      expect(
        can(manager, 'task:update', {
          task: activeUnassignedTask,
          taskInput: { status: 'done' },
        })
      ).toBe(true);

      // Member can claim an unassigned non-done task
      expect(
        can(member, 'task:claim', { task: activeUnassignedTask })
      ).toBe(true);

      // Member cannot update a task they did not create and are not assigned to
      expect(
        can(member, 'task:update', { task: activeUnassignedTask })
      ).toBe(false);

      // Member can update their own non-done task (e.g. move to review or unassign self)
      expect(
        can(member, 'task:update', {
          task: memberOwnTask,
          taskInput: { status: 'review', assigneeId: null },
        })
      ).toBe(true);

      // Member cannot transition task to 'done' or assign to someone else or edit a 'done' task
      expect(
        can(member, 'task:update', {
          task: memberOwnTask,
          taskInput: { status: 'done' },
        })
      ).toBe(false);
      expect(
        can(member, 'task:update', {
          task: memberOwnTask,
          taskInput: { assigneeId: manager.uid },
        })
      ).toBe(false);
      expect(can(member, 'task:update', { task: doneTask })).toBe(false);

      // Archived task cannot be updated by anyone until restored
      expect(can(owner, 'task:update', { task: archivedTask })).toBe(false);
    });

    it('allows only Owner and Manager to soft-delete and restore tasks, and forbids hard delete', () => {
      expect(
        can(owner, 'task:soft-delete', { task: activeUnassignedTask })
      ).toBe(true);
      expect(
        can(manager, 'task:soft-delete', { task: activeUnassignedTask })
      ).toBe(true);
      expect(
        can(member, 'task:soft-delete', { task: memberOwnTask })
      ).toBe(false);

      // Cannot soft-delete an already archived task
      expect(can(owner, 'task:soft-delete', { task: archivedTask })).toBe(
        false
      );

      // Restore requires archivedAt !== null and Owner/Manager role
      expect(can(owner, 'task:restore', { task: archivedTask })).toBe(true);
      expect(can(manager, 'task:restore', { task: archivedTask })).toBe(true);
      expect(can(member, 'task:restore', { task: archivedTask })).toBe(false);
      expect(
        can(owner, 'task:restore', { task: activeUnassignedTask })
      ).toBe(false);

      expect(can(owner, 'task:delete', { task: archivedTask })).toBe(false);
    });
  });

  describe('Comment permissions', () => {
    const activeTask = {
      createdBy: owner.uid,
      assigneeId: null,
      status: 'todo' as const,
      archivedAt: null,
    };
    const archivedTask = {
      ...activeTask,
      archivedAt: new Date('2026-04-02T00:00:00.000Z'),
    };
    const memberComment = { authorId: member.uid };
    const managerComment = { authorId: manager.uid };

    it('allows all roles to create comments on active tasks, but blocks archived tasks', () => {
      expect(can(owner, 'comment:create', { task: activeTask })).toBe(true);
      expect(can(manager, 'comment:create', { task: activeTask })).toBe(true);
      expect(can(member, 'comment:create', { task: activeTask })).toBe(true);

      expect(can(owner, 'comment:create', { task: archivedTask })).toBe(false);
    });

    it('allows only comment author to update comment, and author or Owner/Manager to delete', () => {
      expect(
        can(member, 'comment:update', {
          task: activeTask,
          comment: memberComment,
        })
      ).toBe(true);
      expect(
        can(owner, 'comment:update', {
          task: activeTask,
          comment: memberComment,
        })
      ).toBe(false);

      // Delete: author can delete own; Owner/Manager can delete any; Member cannot delete others'
      expect(
        can(member, 'comment:delete', {
          task: activeTask,
          comment: memberComment,
        })
      ).toBe(true);
      expect(
        can(member, 'comment:delete', {
          task: activeTask,
          comment: managerComment,
        })
      ).toBe(false);
      expect(
        can(manager, 'comment:delete', {
          task: activeTask,
          comment: memberComment,
        })
      ).toBe(true);
      expect(
        can(owner, 'comment:delete', {
          task: activeTask,
          comment: memberComment,
        })
      ).toBe(true);

      // Blocked when parent task is archived
      expect(
        can(owner, 'comment:delete', {
          task: archivedTask,
          comment: memberComment,
        })
      ).toBe(false);
    });
  });
});
