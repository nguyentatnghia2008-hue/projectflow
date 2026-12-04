import { Timestamp, type DocumentData } from 'firebase/firestore';
import {
  PERMISSION_ROLES,
  TASK_PRIORITIES,
  TASK_STATUSES,
} from '../domain/constants';
import {
  PROJECT_STATUSES,
  type InviteRedemption,
  type PermissionRole,
  type Project,
  type ProjectInvite,
  type ProjectMember,
  type ProjectStatus,
  type Task,
  type TaskComment,
  type TaskPriority,
  type TaskStatus,
  type UserProfile,
} from '../domain/types';
import { AppDataError } from './errors';

export function assertNoUndefined<T extends Record<string, unknown>>(
  payload: T
): T {
  for (const [key, value] of Object.entries(payload)) {
    if (value === undefined) {
      throw new AppDataError(
        'VALIDATION_ERROR',
        `Field "${key}" cannot be undefined; use explicit null for optional fields.`
      );
    }
  }
  return payload;
}

export function timestampToDate(value: unknown, fieldName: string): Date {
  if (value instanceof Timestamp) {
    return value.toDate();
  }
  if (value instanceof Date) {
    return value;
  }
  if (
    typeof value === 'object' &&
    value !== null &&
    'toDate' in value &&
    typeof (value as { toDate: unknown }).toDate === 'function'
  ) {
    const converted = (value as { toDate: () => unknown }).toDate();
    if (converted instanceof Date) {
      return converted;
    }
  }
  throw new AppDataError(
    'VALIDATION_ERROR',
    `Expected Firestore Timestamp on field "${fieldName}".`
  );
}

export function optionalTimestampToDate(
  value: unknown,
  fieldName: string
): Date | null {
  if (value === null) {
    return null;
  }
  // Pending serverTimestamp() with default SnapshotOptions may briefly read as null
  if (value === undefined) {
    return null;
  }
  return timestampToDate(value, fieldName);
}

export function dateToTimestamp(date: Date): Timestamp {
  return Timestamp.fromDate(date);
}

export function optionalDateToTimestamp(date: Date | null): Timestamp | null {
  return date === null ? null : Timestamp.fromDate(date);
}

function asString(value: unknown, fieldName: string): string {
  if (typeof value !== 'string') {
    throw new AppDataError(
      'VALIDATION_ERROR',
      `Expected string on field "${fieldName}".`
    );
  }
  return value;
}

function asNullableString(value: unknown, fieldName: string): string | null {
  if (value === null) {
    return null;
  }
  if (typeof value === 'string') {
    return value;
  }
  throw new AppDataError(
    'VALIDATION_ERROR',
    `Expected string | null on field "${fieldName}".`
  );
}

function asNumber(value: unknown, fieldName: string): number {
  if (typeof value !== 'number' || Number.isNaN(value)) {
    throw new AppDataError(
      'VALIDATION_ERROR',
      `Expected number on field "${fieldName}".`
    );
  }
  return value;
}

function asNullableNumber(value: unknown, fieldName: string): number | null {
  if (value === null) {
    return null;
  }
  return asNumber(value, fieldName);
}

function asBoolean(value: unknown, fieldName: string): boolean {
  if (typeof value !== 'boolean') {
    throw new AppDataError(
      'VALIDATION_ERROR',
      `Expected boolean on field "${fieldName}".`
    );
  }
  return value;
}

function asEnum<T extends string>(
  value: unknown,
  allowed: readonly T[],
  fieldName: string
): T {
  if (typeof value === 'string' && (allowed as readonly string[]).includes(value)) {
    return value as T;
  }
  throw new AppDataError(
    'VALIDATION_ERROR',
    `Invalid enum value on field "${fieldName}".`
  );
}

export function mapUserProfileDoc(
  uid: string,
  data: DocumentData
): UserProfile {
  return {
    uid,
    displayName: asString(data.displayName, 'displayName'),
    photoURL: asNullableString(data.photoURL, 'photoURL'),
    createdAt:
      data.createdAt === null
        ? new Date()
        : timestampToDate(data.createdAt, 'createdAt'),
  };
}

export function mapProjectDoc(id: string, data: DocumentData): Project {
  return {
    id,
    name: asString(data.name, 'name'),
    description: asString(data.description, 'description'),
    goal: asString(data.goal, 'goal'),
    startDate: asString(data.startDate, 'startDate'),
    deadline: asString(data.deadline, 'deadline'),
    status: asEnum<ProjectStatus>(data.status, PROJECT_STATUSES, 'status'),
    ownerId: asString(data.ownerId, 'ownerId'),
    createdAt:
      data.createdAt === null
        ? new Date()
        : timestampToDate(data.createdAt, 'createdAt'),
    updatedAt:
      data.updatedAt === null
        ? new Date()
        : timestampToDate(data.updatedAt, 'updatedAt'),
    rev: asNumber(data.rev, 'rev'),
    schemaVersion: asNumber(data.schemaVersion, 'schemaVersion'),
  };
}

export function mapProjectMemberDoc(
  uid: string,
  data: DocumentData
): ProjectMember {
  return {
    uid: asString(data.uid ?? uid, 'uid'),
    permissionRole: asEnum<PermissionRole>(
      data.permissionRole,
      PERMISSION_ROLES,
      'permissionRole'
    ),
    title: asString(data.title, 'title'),
    displayName: asString(data.displayName, 'displayName'),
    photoURL: asNullableString(data.photoURL, 'photoURL'),
    joinedAt:
      data.joinedAt === null
        ? new Date()
        : timestampToDate(data.joinedAt, 'joinedAt'),
    inviteId: asNullableString(data.inviteId, 'inviteId'),
  };
}

export function mapProjectInviteDoc(
  token: string,
  data: DocumentData
): ProjectInvite {
  return {
    token,
    projectName: asString(data.projectName, 'projectName'),
    createdBy: asString(data.createdBy, 'createdBy'),
    createdAt:
      data.createdAt === null
        ? new Date()
        : timestampToDate(data.createdAt, 'createdAt'),
    expiresAt: timestampToDate(data.expiresAt, 'expiresAt'),
    maxUses: asNumber(data.maxUses, 'maxUses'),
    useCount: asNumber(data.useCount, 'useCount'),
    revoked: asBoolean(data.revoked, 'revoked'),
  };
}

export function mapInviteRedemptionDoc(
  uid: string,
  data: DocumentData
): InviteRedemption {
  return {
    uid: asString(data.uid ?? uid, 'uid'),
    redeemedAt:
      data.redeemedAt === null
        ? new Date()
        : timestampToDate(data.redeemedAt, 'redeemedAt'),
  };
}

export function mapTaskDoc(id: string, data: DocumentData): Task {
  return {
    id,
    title: asString(data.title, 'title'),
    description: asString(data.description, 'description'),
    status: asEnum<TaskStatus>(data.status, TASK_STATUSES, 'status'),
    priority: asEnum<TaskPriority>(
      data.priority,
      TASK_PRIORITIES,
      'priority'
    ),
    assigneeId: asNullableString(data.assigneeId, 'assigneeId'),
    dueDate: asNullableString(data.dueDate, 'dueDate'),
    estimateHours: asNullableNumber(data.estimateHours, 'estimateHours'),
    createdBy: asString(data.createdBy, 'createdBy'),
    createdAt:
      data.createdAt === null
        ? new Date()
        : timestampToDate(data.createdAt, 'createdAt'),
    updatedAt:
      data.updatedAt === null
        ? new Date()
        : timestampToDate(data.updatedAt, 'updatedAt'),
    completedAt: optionalTimestampToDate(data.completedAt, 'completedAt'),
    archivedAt: optionalTimestampToDate(data.archivedAt, 'archivedAt'),
    archivedBy: asNullableString(data.archivedBy, 'archivedBy'),
    rev: asNumber(data.rev, 'rev'),
    schemaVersion: asNumber(data.schemaVersion, 'schemaVersion'),
  };
}

export function mapTaskCommentDoc(
  id: string,
  data: DocumentData
): TaskComment {
  return {
    id,
    authorId: asString(data.authorId, 'authorId'),
    body: asString(data.body, 'body'),
    createdAt:
      data.createdAt === null
        ? new Date()
        : timestampToDate(data.createdAt, 'createdAt'),
    editedAt: optionalTimestampToDate(data.editedAt, 'editedAt'),
  };
}
