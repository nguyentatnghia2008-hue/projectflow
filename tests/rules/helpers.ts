import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  initializeTestEnvironment,
  type RulesTestContext,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  doc,
  serverTimestamp,
  setDoc,
  Timestamp,
  type Firestore,
} from 'firebase/firestore';
import {
  SCHEMA_VERSION,
  type PermissionRole,
  type TaskPriority,
  type TaskStatus,
} from '../../src/domain/constants';
import type { ProjectStatus } from '../../src/domain/types';

export const OWNER_UID = 'uid-owner';
export const MANAGER_UID = 'uid-manager';
export const MEMBER_UID = 'uid-member';
export const OTHER_MEMBER_UID = 'uid-member-2';
export const OUTSIDER_UID = 'uid-outsider';

export const PROJECT_ID = 'project-alpha';
export const TASK_ID = 'task-1';
export const COMMENT_ID = 'comment-1';
export const VALID_INVITE_TOKEN = 'InviteToken1234567890123456'; // 27 chars (within 22..64)

export function toModularDb(ctx: RulesTestContext): Firestore {
  return ctx.firestore() as unknown as Firestore;
}

export function authedDb(
  testEnv: RulesTestEnvironment,
  uid: string,
  emailVerified = true
): Firestore {
  return toModularDb(
    testEnv.authenticatedContext(uid, { email_verified: emailVerified })
  );
}

export function unauthedDb(testEnv: RulesTestEnvironment): Firestore {
  return toModularDb(testEnv.unauthenticatedContext());
}

export async function createRulesTestEnv(
  projectId = 'demo-projectflow-rules'
): Promise<RulesTestEnvironment> {
  const rulesPath = resolve(process.cwd(), 'firestore.rules');
  const rules = readFileSync(rulesPath, 'utf8');

  return initializeTestEnvironment({
    projectId,
    firestore: {
      rules,
      host: '127.0.0.1',
      port: 8080,
    },
  });
}

export function buildUserPayload(
  overrides: Record<string, unknown> = {}
): Record<string, unknown> {
  return {
    displayName: 'Alice Example',
    photoURL: null,
    createdAt: serverTimestamp(),
    ...overrides,
  };
}

export function buildProjectPayload(
  ownerId = OWNER_UID,
  overrides: Record<string, unknown> = {}
): Record<string, unknown> {
  return {
    name: 'ProjectFlow Core',
    description: 'V1.0 security-first workspace',
    goal: 'Zero rules regressions',
    startDate: '2026-03-01',
    deadline: '2026-06-30',
    status: 'active' satisfies ProjectStatus,
    ownerId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    rev: 1,
    schemaVersion: SCHEMA_VERSION,
    ...overrides,
  };
}

export function buildMemberPayload(
  uid: string,
  permissionRole: PermissionRole,
  overrides: Record<string, unknown> = {}
): Record<string, unknown> {
  return {
    uid,
    permissionRole,
    title: permissionRole === 'owner' ? 'Founder' : 'Engineer',
    displayName: `User ${uid}`,
    photoURL: null,
    joinedAt: serverTimestamp(),
    inviteId: permissionRole === 'owner' ? null : VALID_INVITE_TOKEN,
    ...overrides,
  };
}

export function buildInvitePayload(
  createdBy = OWNER_UID,
  expiresAt: Timestamp = Timestamp.fromDate(
    new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
  ),
  overrides: Record<string, unknown> = {}
): Record<string, unknown> {
  return {
    projectName: 'ProjectFlow Core',
    createdBy,
    createdAt: serverTimestamp(),
    expiresAt,
    maxUses: 5,
    useCount: 0,
    revoked: false,
    ...overrides,
  };
}

export function buildTaskPayload(
  createdBy = OWNER_UID,
  overrides: Record<string, unknown> = {}
): Record<string, unknown> {
  return {
    title: 'Design security rules suite',
    description: 'Verify every RBAC and schema constraint',
    status: 'todo' satisfies TaskStatus,
    priority: 'high' satisfies TaskPriority,
    assigneeId: null,
    dueDate: '2026-05-15',
    estimateHours: 2.5,
    createdBy,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    completedAt: null,
    archivedAt: null,
    archivedBy: null,
    rev: 1,
    schemaVersion: SCHEMA_VERSION,
    ...overrides,
  };
}

export function buildCommentPayload(
  authorId = MEMBER_UID,
  overrides: Record<string, unknown> = {}
): Record<string, unknown> {
  return {
    authorId,
    body: 'Verified against emulator rules.',
    createdAt: serverTimestamp(),
    editedAt: null,
    ...overrides,
  };
}

export interface SeedProjectOptions {
  projectId?: string;
  status?: ProjectStatus;
  includeSecondMember?: boolean;
}

export async function seedProjectWithMembers(
  testEnv: RulesTestEnvironment,
  options?: SeedProjectOptions
): Promise<void> {
  const pid = options?.projectId ?? PROJECT_ID;
  const status = options?.status ?? 'active';
  const fixedTimestamp = Timestamp.fromDate(
    new Date('2026-03-01T00:00:00.000Z')
  );

  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const adminDb = toModularDb(ctx);

    await setDoc(
      doc(adminDb, 'projects', pid),
      buildProjectPayload(OWNER_UID, {
        status,
        createdAt: fixedTimestamp,
        updatedAt: fixedTimestamp,
      })
    );

    await setDoc(
      doc(adminDb, 'projects', pid, 'members', OWNER_UID),
      buildMemberPayload(OWNER_UID, 'owner', {
        joinedAt: fixedTimestamp,
        inviteId: null,
      })
    );

    await setDoc(
      doc(adminDb, 'projects', pid, 'members', MANAGER_UID),
      buildMemberPayload(MANAGER_UID, 'manager', {
        joinedAt: fixedTimestamp,
        inviteId: VALID_INVITE_TOKEN,
      })
    );

    await setDoc(
      doc(adminDb, 'projects', pid, 'members', MEMBER_UID),
      buildMemberPayload(MEMBER_UID, 'member', {
        joinedAt: fixedTimestamp,
        inviteId: VALID_INVITE_TOKEN,
      })
    );

    if (options?.includeSecondMember) {
      await setDoc(
        doc(adminDb, 'projects', pid, 'members', OTHER_MEMBER_UID),
        buildMemberPayload(OTHER_MEMBER_UID, 'member', {
          joinedAt: fixedTimestamp,
          inviteId: VALID_INVITE_TOKEN,
        })
      );
    }
  });
}
