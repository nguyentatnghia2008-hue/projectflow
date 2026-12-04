import { describe, expect, it } from 'vitest';
import {
  COMMENT_BODY_MAX,
  DISPLAY_NAME_MAX,
  INVITE_CLIENT_MAX_DAYS,
  INVITE_MAX_USES_MAX,
  INVITE_MAX_USES_MIN,
  INVITE_TOKEN_MAX,
  INVITE_TOKEN_MIN,
  MEMBER_TITLE_MAX,
  PHOTO_URL_MAX,
  PROJECT_DESC_MAX,
  PROJECT_GOAL_MAX,
  PROJECT_NAME_MAX,
  TASK_DESC_MAX,
  TASK_ESTIMATE_MAX,
  TASK_ESTIMATE_MIN,
  TASK_TITLE_MAX,
} from '../../src/domain/constants';
import {
  commentCreateSchema,
  commentUpdateSchema,
  computeNextRev,
  inviteCreateSchema,
  memberProfileUpdateSchema,
  memberRoleTitleUpdateSchema,
  memberTitleUpdateSchema,
  projectCreateSchema,
  projectStatusUpdateSchema,
  projectUpdateSchema,
  taskCreateSchema,
  taskUpdateSchema,
  userProfileInputSchema,
} from '../../src/domain/schemas';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

describe('Domain Schemas & computeNextRev', () => {
  describe('computeNextRev', () => {
    it('increments positive integer revisions by 1', () => {
      expect(computeNextRev(1)).toBe(2);
      expect(computeNextRev(42)).toBe(43);
    });

    it('rejects 0, negative numbers, and non-integers', () => {
      expect(() => computeNextRev(0)).toThrow();
      expect(() => computeNextRev(-5)).toThrow();
      expect(() => computeNextRev(1.5)).toThrow();
      expect(() => computeNextRev(Number.NaN)).toThrow();
    });
  });

  describe('userProfileInputSchema & memberProfileUpdateSchema', () => {
    it('accepts boundary lengths and explicit null photoURL', () => {
      expect(
        userProfileInputSchema.safeParse({
          displayName: 'A',
          photoURL: null,
        }).success
      ).toBe(true);

      expect(
        memberProfileUpdateSchema.safeParse({
          displayName: 'A'.repeat(DISPLAY_NAME_MAX),
          photoURL: 'https://example.com/' + 'a'.repeat(PHOTO_URL_MAX - 20),
        }).success
      ).toBe(true);
    });

    it('rejects empty displayName, max+1 lengths, and undefined photoURL', () => {
      expect(
        userProfileInputSchema.safeParse({
          displayName: '',
          photoURL: null,
        }).success
      ).toBe(false);

      expect(
        userProfileInputSchema.safeParse({
          displayName: 'A'.repeat(DISPLAY_NAME_MAX + 1),
          photoURL: null,
        }).success
      ).toBe(false);

      expect(
        userProfileInputSchema.safeParse({
          displayName: 'Alice',
          photoURL: 'a'.repeat(PHOTO_URL_MAX + 1),
        }).success
      ).toBe(false);

      expect(
        userProfileInputSchema.safeParse({
          displayName: 'Alice',
          photoURL: undefined,
        }).success
      ).toBe(false);
    });
  });

  describe('projectCreateSchema & projectUpdateSchema', () => {
    const validBase = {
      name: 'Project Alpha',
      description: 'Core platform migration',
      goal: 'Ship v1.0',
      startDate: '2026-03-01',
      deadline: '2026-03-01',
    };

    it('accepts min and max boundaries for name, description, and goal', () => {
      expect(
        projectCreateSchema.safeParse({
          ...validBase,
          name: 'A',
          description: '',
          goal: '',
        }).success
      ).toBe(true);

      expect(
        projectCreateSchema.safeParse({
          ...validBase,
          name: 'N'.repeat(PROJECT_NAME_MAX),
          description: 'D'.repeat(PROJECT_DESC_MAX),
          goal: 'G'.repeat(PROJECT_GOAL_MAX),
        }).success
      ).toBe(true);
    });

    it('rejects empty name and max+1 lengths', () => {
      expect(
        projectCreateSchema.safeParse({ ...validBase, name: '' }).success
      ).toBe(false);

      expect(
        projectCreateSchema.safeParse({
          ...validBase,
          name: 'N'.repeat(PROJECT_NAME_MAX + 1),
        }).success
      ).toBe(false);

      expect(
        projectCreateSchema.safeParse({
          ...validBase,
          description: 'D'.repeat(PROJECT_DESC_MAX + 1),
        }).success
      ).toBe(false);

      expect(
        projectCreateSchema.safeParse({
          ...validBase,
          goal: 'G'.repeat(PROJECT_GOAL_MAX + 1),
        }).success
      ).toBe(false);
    });

    it('enforces valid calendar dates and deadline >= startDate', () => {
      expect(
        projectCreateSchema.safeParse({
          ...validBase,
          startDate: '2026-03-10',
          deadline: '2026-03-09',
        }).success
      ).toBe(false);

      expect(
        projectCreateSchema.safeParse({
          ...validBase,
          startDate: '2026-02-30',
          deadline: '2026-03-10',
        }).success
      ).toBe(false);

      expect(
        projectCreateSchema.safeParse({
          ...validBase,
          startDate: '2026-13-45',
          deadline: '2026-13-45',
        }).success
      ).toBe(false);
    });

    it('validates rev on projectUpdateSchema and projectStatusUpdateSchema', () => {
      expect(
        projectUpdateSchema.safeParse({
          ...validBase,
          rev: 1,
        }).success
      ).toBe(true);

      expect(
        projectUpdateSchema.safeParse({
          ...validBase,
          rev: 0,
        }).success
      ).toBe(false);

      expect(
        projectStatusUpdateSchema.safeParse({
          status: 'archived',
          rev: 2,
        }).success
      ).toBe(true);
    });
  });

  describe('memberRoleTitleUpdateSchema & memberTitleUpdateSchema', () => {
    it('validates title boundary lengths and assignable roles', () => {
      expect(
        memberRoleTitleUpdateSchema.safeParse({
          permissionRole: 'manager',
          title: '',
        }).success
      ).toBe(true);

      expect(
        memberRoleTitleUpdateSchema.safeParse({
          permissionRole: 'member',
          title: 'T'.repeat(MEMBER_TITLE_MAX),
        }).success
      ).toBe(true);

      expect(
        memberRoleTitleUpdateSchema.safeParse({
          permissionRole: 'owner',
          title: 'Lead',
        }).success
      ).toBe(false);

      expect(
        memberTitleUpdateSchema.safeParse({
          title: 'T'.repeat(MEMBER_TITLE_MAX + 1),
        }).success
      ).toBe(false);
    });
  });

  describe('inviteCreateSchema', () => {
    const fixedNow = new Date('2026-05-01T00:00:00.000Z');
    const validTokenMin = 't'.repeat(INVITE_TOKEN_MIN);
    const validTokenMax = 't'.repeat(INVITE_TOKEN_MAX);

    it('accepts min and max boundaries for token, maxUses, and INVITE_CLIENT_MAX_DAYS', () => {
      expect(
        inviteCreateSchema.safeParse({
          token: validTokenMin,
          projectName: 'P',
          maxUses: INVITE_MAX_USES_MIN,
          now: fixedNow,
          expiresAt: new Date(fixedNow.getTime() + 1000),
        }).success
      ).toBe(true);

      expect(
        inviteCreateSchema.safeParse({
          token: validTokenMax,
          projectName: 'P'.repeat(PROJECT_NAME_MAX),
          maxUses: INVITE_MAX_USES_MAX,
          now: fixedNow,
          expiresAt: new Date(
            fixedNow.getTime() + INVITE_CLIENT_MAX_DAYS * MS_PER_DAY
          ),
        }).success
      ).toBe(true);
    });

    it('rejects token outside [22, 64], maxUses outside [1, 9], and expiry > INVITE_CLIENT_MAX_DAYS', () => {
      expect(
        inviteCreateSchema.safeParse({
          token: 't'.repeat(INVITE_TOKEN_MIN - 1),
          projectName: 'Project',
          maxUses: 5,
          now: fixedNow,
          expiresAt: new Date(fixedNow.getTime() + MS_PER_DAY),
        }).success
      ).toBe(false);

      expect(
        inviteCreateSchema.safeParse({
          token: 't'.repeat(INVITE_TOKEN_MAX + 1),
          projectName: 'Project',
          maxUses: 5,
          now: fixedNow,
          expiresAt: new Date(fixedNow.getTime() + MS_PER_DAY),
        }).success
      ).toBe(false);

      expect(
        inviteCreateSchema.safeParse({
          token: validTokenMin,
          projectName: 'Project',
          maxUses: INVITE_MAX_USES_MIN - 1,
          now: fixedNow,
          expiresAt: new Date(fixedNow.getTime() + MS_PER_DAY),
        }).success
      ).toBe(false);

      expect(
        inviteCreateSchema.safeParse({
          token: validTokenMin,
          projectName: 'Project',
          maxUses: INVITE_MAX_USES_MAX + 1,
          now: fixedNow,
          expiresAt: new Date(fixedNow.getTime() + MS_PER_DAY),
        }).success
      ).toBe(false);

      // Past or equal expiry
      expect(
        inviteCreateSchema.safeParse({
          token: validTokenMin,
          projectName: 'Project',
          maxUses: 5,
          now: fixedNow,
          expiresAt: fixedNow,
        }).success
      ).toBe(false);

      // Exceeds INVITE_CLIENT_MAX_DAYS (e.g. 29 days + 1 ms, or 30 days)
      expect(
        inviteCreateSchema.safeParse({
          token: validTokenMin,
          projectName: 'Project',
          maxUses: 5,
          now: fixedNow,
          expiresAt: new Date(
            fixedNow.getTime() + INVITE_CLIENT_MAX_DAYS * MS_PER_DAY + 1
          ),
        }).success
      ).toBe(false);
    });
  });

  describe('taskCreateSchema & taskUpdateSchema', () => {
    const validTask = {
      title: 'Implement domain layer',
      description: 'Strict TypeScript types and schemas',
      status: 'todo' as const,
      priority: 'high' as const,
      assigneeId: null,
      dueDate: null,
      estimateHours: null,
    };

    it('accepts boundary lengths and valid 0.5h step estimates', () => {
      expect(
        taskCreateSchema.safeParse({
          ...validTask,
          title: 'T',
          description: '',
          estimateHours: TASK_ESTIMATE_MIN,
        }).success
      ).toBe(true);

      expect(
        taskCreateSchema.safeParse({
          ...validTask,
          title: 'T'.repeat(TASK_TITLE_MAX),
          description: 'D'.repeat(TASK_DESC_MAX),
          assigneeId: 'user-1',
          dueDate: '2026-06-15',
          estimateHours: TASK_ESTIMATE_MAX,
        }).success
      ).toBe(true);
    });

    it('rejects undefined for nullable fields (explicit null rule)', () => {
      expect(
        taskCreateSchema.safeParse({
          ...validTask,
          assigneeId: undefined,
        }).success
      ).toBe(false);

      expect(
        taskCreateSchema.safeParse({
          ...validTask,
          dueDate: undefined,
        }).success
      ).toBe(false);

      expect(
        taskCreateSchema.safeParse({
          ...validTask,
          estimateHours: undefined,
        }).success
      ).toBe(false);
    });

    it('rejects out-of-range title, description, estimateHours, and invalid rev', () => {
      expect(
        taskCreateSchema.safeParse({ ...validTask, title: '' }).success
      ).toBe(false);

      expect(
        taskCreateSchema.safeParse({
          ...validTask,
          title: 'T'.repeat(TASK_TITLE_MAX + 1),
        }).success
      ).toBe(false);

      expect(
        taskCreateSchema.safeParse({
          ...validTask,
          description: 'D'.repeat(TASK_DESC_MAX + 1),
        }).success
      ).toBe(false);

      expect(
        taskCreateSchema.safeParse({
          ...validTask,
          estimateHours: 0,
        }).success
      ).toBe(false);

      expect(
        taskCreateSchema.safeParse({
          ...validTask,
          estimateHours: 0.75,
        }).success
      ).toBe(false);

      expect(
        taskCreateSchema.safeParse({
          ...validTask,
          estimateHours: TASK_ESTIMATE_MAX + 0.5,
        }).success
      ).toBe(false);

      expect(
        taskUpdateSchema.safeParse({
          ...validTask,
          rev: 1,
        }).success
      ).toBe(true);

      expect(
        taskUpdateSchema.safeParse({
          ...validTask,
          rev: 0,
        }).success
      ).toBe(false);
    });
  });

  describe('commentCreateSchema & commentUpdateSchema', () => {
    it('enforces body boundaries [1, COMMENT_BODY_MAX]', () => {
      expect(commentCreateSchema.safeParse({ body: 'a' }).success).toBe(true);
      expect(
        commentUpdateSchema.safeParse({
          body: 'a'.repeat(COMMENT_BODY_MAX),
        }).success
      ).toBe(true);

      expect(commentCreateSchema.safeParse({ body: '' }).success).toBe(false);
      expect(
        commentUpdateSchema.safeParse({
          body: 'a'.repeat(COMMENT_BODY_MAX + 1),
        }).success
      ).toBe(false);
    });
  });
});
