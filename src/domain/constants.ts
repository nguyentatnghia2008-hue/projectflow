export const PROJECT_NAME_MAX = 100;
export const PROJECT_DESC_MAX = 1000;
export const PROJECT_GOAL_MAX = 500;

export const MEMBER_TITLE_MAX = 30;
export const DISPLAY_NAME_MAX = 50;
export const PHOTO_URL_MAX = 500;

export const INVITE_TOKEN_MIN = 22;
export const INVITE_TOKEN_MAX = 64;
export const INVITE_MAX_USES_MIN = 1;
export const INVITE_MAX_USES_MAX = 9;
export const INVITE_CLIENT_MAX_DAYS = 29;
export const INVITE_RULES_MAX_DAYS = 30;

export const TASK_TITLE_MAX = 120;
export const TASK_DESC_MAX = 2000;
export const TASK_ESTIMATE_MIN = 0.5;
export const TASK_ESTIMATE_MAX = 40;
export const TASK_ESTIMATE_STEP = 0.5;

export const COMMENT_BODY_MAX = 2000;

export const TASK_STATUSES = [
  'backlog',
  'todo',
  'in_progress',
  'review',
  'done',
] as const;

export const TASK_PRIORITIES = ['low', 'medium', 'high', 'urgent'] as const;

export const PERMISSION_ROLES = ['owner', 'manager', 'member'] as const;

export const SCHEMA_VERSION = 1;

export type TaskStatus = (typeof TASK_STATUSES)[number];
export type TaskPriority = (typeof TASK_PRIORITIES)[number];
export type PermissionRole = (typeof PERMISSION_ROLES)[number];
