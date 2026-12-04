import { z } from 'zod';
import {
  COMMENT_BODY_MAX,
  DISPLAY_NAME_MAX,
  INVITE_CLIENT_MAX_DAYS,
  INVITE_MAX_USES_MAX,
  INVITE_MAX_USES_MIN,
  INVITE_TOKEN_MAX,
  INVITE_TOKEN_MIN,
  MEMBER_TITLE_MAX,
  PERMISSION_ROLES,
  PHOTO_URL_MAX,
  PROJECT_DESC_MAX,
  PROJECT_GOAL_MAX,
  PROJECT_NAME_MAX,
  TASK_DESC_MAX,
  TASK_ESTIMATE_MAX,
  TASK_ESTIMATE_MIN,
  TASK_ESTIMATE_STEP,
  TASK_PRIORITIES,
  TASK_STATUSES,
  TASK_TITLE_MAX,
} from './constants';
import { PROJECT_STATUSES } from './types';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Validates YYYY-MM-DD format AND ensures it is a real calendar date (e.g. rejects 2026-02-30 or 2026-13-45).
 */
export function isValidIsoDateString(value: string): boolean {
  if (!ISO_DATE_REGEX.test(value)) {
    return false;
  }
  const parts = value.split('-');
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export const isoDateSchema = z
  .string()
  .refine(isValidIsoDateString, {
    message: 'Must be a valid calendar date in YYYY-MM-DD format',
  });

export const revSchema = z.number().int().min(1);

export function computeNextRev(currentRev: number): number {
  const parsed = revSchema.parse(currentRev);
  return parsed + 1;
}

export const taskStatusSchema = z.enum(TASK_STATUSES);
export const taskPrioritySchema = z.enum(TASK_PRIORITIES);
export const permissionRoleSchema = z.enum(PERMISSION_ROLES);
export const projectStatusSchema = z.enum(PROJECT_STATUSES);

// ===== USER PROFILE SCHEMAS =====
export const userProfileInputSchema = z.strictObject({
  displayName: z.string().min(1).max(DISPLAY_NAME_MAX),
  photoURL: z.string().max(PHOTO_URL_MAX).nullable(),
});

// ===== PROJECT SCHEMAS =====
const projectBaseFields = {
  name: z.string().min(1).max(PROJECT_NAME_MAX),
  description: z.string().min(0).max(PROJECT_DESC_MAX),
  goal: z.string().min(0).max(PROJECT_GOAL_MAX),
  startDate: isoDateSchema,
  deadline: isoDateSchema,
};

export const projectCreateSchema = z
  .strictObject(projectBaseFields)
  .refine((data) => data.deadline >= data.startDate, {
    message: 'Deadline must be on or after startDate',
    path: ['deadline'],
  });

export const projectUpdateSchema = z
  .strictObject({
    ...projectBaseFields,
    rev: revSchema,
  })
  .refine((data) => data.deadline >= data.startDate, {
    message: 'Deadline must be on or after startDate',
    path: ['deadline'],
  });

export const projectStatusUpdateSchema = z.strictObject({
  status: projectStatusSchema,
  rev: revSchema,
});

// ===== MEMBER SCHEMAS =====
export const memberRoleTitleUpdateSchema = z.strictObject({
  permissionRole: z.enum(['manager', 'member'] as const),
  title: z.string().min(0).max(MEMBER_TITLE_MAX),
});

export const memberTitleUpdateSchema = z.strictObject({
  title: z.string().min(0).max(MEMBER_TITLE_MAX),
});

export const memberProfileUpdateSchema = z.strictObject({
  displayName: z.string().min(1).max(DISPLAY_NAME_MAX),
  photoURL: z.string().max(PHOTO_URL_MAX).nullable(),
});

// ===== INVITE SCHEMAS =====
export const inviteTokenSchema = z
  .string()
  .min(INVITE_TOKEN_MIN)
  .max(INVITE_TOKEN_MAX);

export const inviteCreateSchema = z
  .strictObject({
    token: inviteTokenSchema,
    projectName: z.string().min(1).max(PROJECT_NAME_MAX),
    maxUses: z
      .number()
      .int()
      .min(INVITE_MAX_USES_MIN)
      .max(INVITE_MAX_USES_MAX),
    expiresAt: z.date(),
    now: z.date().optional(),
  })
  .refine(
    (data) => {
      const referenceNow = data.now ?? new Date();
      return data.expiresAt.getTime() > referenceNow.getTime();
    },
    {
      message: 'Invite expiry must be in the future',
      path: ['expiresAt'],
    }
  )
  .refine(
    (data) => {
      const referenceNow = data.now ?? new Date();
      const maxExpiryMs =
        referenceNow.getTime() + INVITE_CLIENT_MAX_DAYS * MS_PER_DAY;
      return data.expiresAt.getTime() <= maxExpiryMs;
    },
    {
      message: `Invite expiry cannot exceed ${INVITE_CLIENT_MAX_DAYS} days`,
      path: ['expiresAt'],
    }
  );

// ===== TASK SCHEMAS =====
export const taskEstimateHoursSchema = z
  .number()
  .min(TASK_ESTIMATE_MIN)
  .max(TASK_ESTIMATE_MAX)
  .refine(
    (val) => Number.isInteger(val / TASK_ESTIMATE_STEP),
    {
      message: `Estimate must be in increments of ${TASK_ESTIMATE_STEP} hours`,
    }
  )
  .nullable();

const taskContentFields = {
  title: z.string().min(1).max(TASK_TITLE_MAX),
  description: z.string().min(0).max(TASK_DESC_MAX),
  status: taskStatusSchema,
  priority: taskPrioritySchema,
  assigneeId: z.string().min(1).nullable(),
  dueDate: isoDateSchema.nullable(),
  estimateHours: taskEstimateHoursSchema,
};

export const taskCreateSchema = z.strictObject(taskContentFields);

export const taskUpdateSchema = z.strictObject({
  ...taskContentFields,
  rev: revSchema,
});

export const taskSelfAssignSchema = z.strictObject({
  assigneeId: z.string().min(1),
  rev: revSchema,
});

export const taskArchiveToggleSchema = z.strictObject({
  archived: z.boolean(),
  rev: revSchema,
});

// ===== COMMENT SCHEMAS =====
export const commentCreateSchema = z.strictObject({
  body: z.string().min(1).max(COMMENT_BODY_MAX),
});

export const commentUpdateSchema = z.strictObject({
  body: z.string().min(1).max(COMMENT_BODY_MAX),
});

export type UserProfileInput = z.infer<typeof userProfileInputSchema>;
export type ProjectCreateInput = z.infer<typeof projectCreateSchema>;
export type ProjectUpdateInput = z.infer<typeof projectUpdateSchema>;
export type ProjectStatusUpdateInput = z.infer<typeof projectStatusUpdateSchema>;
export type MemberRoleTitleUpdateInput = z.infer<typeof memberRoleTitleUpdateSchema>;
export type MemberTitleUpdateInput = z.infer<typeof memberTitleUpdateSchema>;
export type MemberProfileUpdateInput = z.infer<typeof memberProfileUpdateSchema>;
export type InviteCreateInput = z.infer<typeof inviteCreateSchema>;
export type TaskCreateInput = z.infer<typeof taskCreateSchema>;
export type TaskUpdateInput = z.infer<typeof taskUpdateSchema>;
export type TaskSelfAssignInput = z.infer<typeof taskSelfAssignSchema>;
export type TaskArchiveToggleInput = z.infer<typeof taskArchiveToggleSchema>;
export type CommentCreateInput = z.infer<typeof commentCreateSchema>;
export type CommentUpdateInput = z.infer<typeof commentUpdateSchema>;
