import type {
  PermissionRole,
  TaskPriority,
  TaskStatus,
} from './constants';

export type { PermissionRole, TaskPriority, TaskStatus };

export const PROJECT_STATUSES = ['active', 'archived'] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export interface UserProfile {
  uid: string;
  displayName: string;
  photoURL: string | null;
  createdAt: Date;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  goal: string;
  startDate: string;
  deadline: string;
  status: ProjectStatus;
  ownerId: string;
  createdAt: Date;
  updatedAt: Date;
  rev: number;
  schemaVersion: number;
}

export interface ProjectMember {
  uid: string;
  permissionRole: PermissionRole;
  title: string;
  displayName: string;
  photoURL: string | null;
  joinedAt: Date;
  inviteId: string | null;
}

export interface ProjectInvite {
  token: string;
  projectName: string;
  createdBy: string;
  createdAt: Date;
  expiresAt: Date;
  maxUses: number;
  useCount: number;
  revoked: boolean;
}

export interface InviteRedemption {
  uid: string;
  redeemedAt: Date;
}

export interface Task {
  id: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  assigneeId: string | null;
  dueDate: string | null;
  estimateHours: number | null;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
  completedAt: Date | null;
  archivedAt: Date | null;
  archivedBy: string | null;
  rev: number;
  schemaVersion: number;
}

export interface TaskComment {
  id: string;
  authorId: string;
  body: string;
  createdAt: Date;
  editedAt: Date | null;
}
