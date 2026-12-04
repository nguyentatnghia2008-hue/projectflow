import type { PermissionRole, ProjectStatus, TaskStatus } from './types';

/**
 * NOTE: `can()` is for client-side UX gating only and never replaces `firestore.rules`.
 * All authoritative access control is enforced server-side by Firestore Security Rules.
 */

export interface PermissionActor {
  uid: string;
  role: PermissionRole;
}

export type PermissionAction =
  | 'project:read'
  | 'project:update-settings'
  | 'project:archive'
  | 'project:restore'
  | 'project:delete'
  | 'member:update-profile'
  | 'member:update-role'
  | 'member:update-title'
  | 'member:remove'
  | 'invite:list'
  | 'invite:create'
  | 'invite:revoke'
  | 'task:create'
  | 'task:update'
  | 'task:claim'
  | 'task:soft-delete'
  | 'task:restore'
  | 'task:delete'
  | 'comment:create'
  | 'comment:update'
  | 'comment:delete';

export interface PermissionResource {
  projectStatus?: ProjectStatus;
  targetMember?: {
    uid: string;
    permissionRole: PermissionRole;
  };
  invite?: {
    revoked: boolean;
  };
  task?: {
    createdBy: string;
    assigneeId: string | null;
    status: TaskStatus;
    archivedAt: Date | null;
  };
  taskInput?: {
    assigneeId?: string | null;
    status?: TaskStatus;
  };
  comment?: {
    authorId: string;
  };
}

function isProjectActive(resource?: PermissionResource): boolean {
  return (resource?.projectStatus ?? 'active') === 'active';
}

export function can(
  actor: PermissionActor,
  action: PermissionAction,
  resource?: PermissionResource
): boolean {
  const { uid, role } = actor;

  switch (action) {
    // ===== PROJECT =====
    case 'project:read':
      return role === 'owner' || role === 'manager' || role === 'member';

    case 'project:update-settings':
      return (
        isProjectActive(resource) && (role === 'owner' || role === 'manager')
      );

    case 'project:archive':
      return isProjectActive(resource) && role === 'owner';

    case 'project:restore':
      return resource?.projectStatus === 'archived' && role === 'owner';

    case 'project:delete':
      // Hard deletion of projects is forbidden in firestore.rules (allow delete: if false)
      return false;

    // ===== MEMBERS =====
    case 'member:update-profile': {
      if (!isProjectActive(resource) || !resource?.targetMember) {
        return false;
      }
      return resource.targetMember.uid === uid;
    }

    case 'member:update-role': {
      if (!isProjectActive(resource) || !resource?.targetMember) {
        return false;
      }
      return (
        role === 'owner' && resource.targetMember.permissionRole !== 'owner'
      );
    }

    case 'member:update-title': {
      if (!isProjectActive(resource) || !resource?.targetMember) {
        return false;
      }
      const target = resource.targetMember;
      if (role === 'owner') {
        return target.uid === uid || target.permissionRole !== 'owner';
      }
      if (role === 'manager') {
        return target.permissionRole === 'member';
      }
      return false;
    }

    case 'member:remove': {
      if (!isProjectActive(resource) || !resource?.targetMember) {
        return false;
      }
      const target = resource.targetMember;
      if (target.permissionRole === 'owner') {
        return false;
      }
      return target.uid === uid || role === 'owner';
    }

    // ===== INVITES =====
    case 'invite:list':
      return role === 'owner' || role === 'manager';

    case 'invite:create':
      return (
        isProjectActive(resource) && (role === 'owner' || role === 'manager')
      );

    case 'invite:revoke': {
      if (!isProjectActive(resource)) {
        return false;
      }
      const notAlreadyRevoked =
        resource?.invite === undefined ? true : !resource.invite.revoked;
      return (role === 'owner' || role === 'manager') && notAlreadyRevoked;
    }

    // ===== TASKS =====
    case 'task:create': {
      if (!isProjectActive(resource)) {
        return false;
      }
      const input = resource?.taskInput;
      if (role === 'owner' || role === 'manager') {
        return true;
      }
      // Member: cannot create task directly in 'done' status, and can only assign to self or null
      if (input?.status === 'done') {
        return false;
      }
      if (
        input?.assigneeId !== undefined &&
        input.assigneeId !== null &&
        input.assigneeId !== uid
      ) {
        return false;
      }
      return true;
    }

    case 'task:claim': {
      if (!isProjectActive(resource) || !resource?.task) {
        return false;
      }
      const { task } = resource;
      if (task.archivedAt !== null) {
        return false;
      }
      if (role === 'owner' || role === 'manager') {
        return true;
      }
      return task.status !== 'done' && task.assigneeId === null;
    }

    case 'task:update': {
      if (!isProjectActive(resource) || !resource?.task) {
        return false;
      }
      const { task, taskInput } = resource;
      if (task.archivedAt !== null) {
        return false;
      }
      if (role === 'owner' || role === 'manager') {
        return true;
      }
      // Member task update rules
      if (task.status === 'done') {
        return false;
      }
      if (taskInput?.status === 'done') {
        return false;
      }
      const isCreatorOrAssignee =
        task.createdBy === uid || task.assigneeId === uid;
      if (!isCreatorOrAssignee) {
        return false;
      }
      if (taskInput && taskInput.assigneeId !== undefined) {
        const nextAssignee = taskInput.assigneeId;
        const validAssigneeTransition =
          nextAssignee === task.assigneeId ||
          (task.assigneeId === uid && nextAssignee === null) ||
          (task.assigneeId === null && nextAssignee === uid);
        if (!validAssigneeTransition) {
          return false;
        }
      }
      return true;
    }

    case 'task:soft-delete': {
      if (!isProjectActive(resource) || !resource?.task) {
        return false;
      }
      return (
        (role === 'owner' || role === 'manager') &&
        resource.task.archivedAt === null
      );
    }

    case 'task:restore': {
      if (!isProjectActive(resource) || !resource?.task) {
        return false;
      }
      return (
        (role === 'owner' || role === 'manager') &&
        resource.task.archivedAt !== null
      );
    }

    case 'task:delete':
      // Hard deletion of tasks is forbidden in firestore.rules (allow delete: if false)
      return false;

    // ===== COMMENTS =====
    case 'comment:create': {
      if (!isProjectActive(resource)) {
        return false;
      }
      if (resource?.task && resource.task.archivedAt !== null) {
        return false;
      }
      return role === 'owner' || role === 'manager' || role === 'member';
    }

    case 'comment:update': {
      if (!isProjectActive(resource) || !resource?.comment) {
        return false;
      }
      if (resource.task && resource.task.archivedAt !== null) {
        return false;
      }
      return resource.comment.authorId === uid;
    }

    case 'comment:delete': {
      if (!isProjectActive(resource) || !resource?.comment) {
        return false;
      }
      if (resource.task && resource.task.archivedAt !== null) {
        return false;
      }
      return (
        resource.comment.authorId === uid ||
        role === 'owner' ||
        role === 'manager'
      );
    }
  }
}
