import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  COMMENT_BODY_MAX,
  DISPLAY_NAME_MAX,
  TASK_ESTIMATE_MAX,
  TASK_TITLE_MAX,
} from '../../src/domain/constants';
import {
  authedDb,
  buildCommentPayload,
  buildTaskPayload,
  buildUserPayload,
  COMMENT_ID,
  createRulesTestEnv,
  MANAGER_UID,
  MEMBER_UID,
  OTHER_MEMBER_UID,
  OUTSIDER_UID,
  OWNER_UID,
  PROJECT_ID,
  seedProjectWithMembers,
  TASK_ID,
  toModularDb,
} from './helpers';

let testEnv: RulesTestEnvironment;

beforeAll(async () => {
  testEnv = await createRulesTestEnv('demo-projectflow-tasks-comments');
});

beforeEach(async () => {
  await testEnv.clearFirestore();
});

afterAll(async () => {
  await testEnv.cleanup();
});

describe('Tasks, Comments & User Profiles Firestore Security Rules', () => {
  describe('1. Task creation validation & RBAC', () => {
    it('allows Owner, Manager, and Member to create valid tasks with rev=1 and explicit nulls', async () => {
      await seedProjectWithMembers(testEnv);
      const ownerDb = authedDb(testEnv, OWNER_UID);
      const managerDb = authedDb(testEnv, MANAGER_UID);
      const memberDb = authedDb(testEnv, MEMBER_UID);

      // Owner creating task assigned to Member
      await assertSucceeds(
        setDoc(
          doc(ownerDb, 'projects', PROJECT_ID, 'tasks', 't-owner'),
          buildTaskPayload(OWNER_UID, { assigneeId: MEMBER_UID })
        )
      );

      // Manager creating task directly in 'done' status with completedAt == request.time
      await assertSucceeds(
        setDoc(
          doc(managerDb, 'projects', PROJECT_ID, 'tasks', 't-manager-done'),
          buildTaskPayload(MANAGER_UID, {
            status: 'done',
            completedAt: serverTimestamp(),
          })
        )
      );

      // Member creating unassigned task and self-assigned task
      await assertSucceeds(
        setDoc(
          doc(memberDb, 'projects', PROJECT_ID, 'tasks', 't-member-unassigned'),
          buildTaskPayload(MEMBER_UID, { assigneeId: null })
        )
      );
      await assertSucceeds(
        setDoc(
          doc(memberDb, 'projects', PROJECT_ID, 'tasks', 't-member-self'),
          buildTaskPayload(MEMBER_UID, { assigneeId: MEMBER_UID })
        )
      );
    });

    it('denies task creation when Member sets status=done or assigns others, or when bounds/nulls/rev are invalid', async () => {
      await seedProjectWithMembers(testEnv);
      const ownerDb = authedDb(testEnv, OWNER_UID);
      const memberDb = authedDb(testEnv, MEMBER_UID);

      // Member cannot create task directly in 'done' status
      await assertFails(
        setDoc(
          doc(memberDb, 'projects', PROJECT_ID, 'tasks', 't-bad-done'),
          buildTaskPayload(MEMBER_UID, {
            status: 'done',
            completedAt: serverTimestamp(),
          })
        )
      );

      // Member cannot assign another member on create
      await assertFails(
        setDoc(
          doc(memberDb, 'projects', PROJECT_ID, 'tasks', 't-bad-assignee'),
          buildTaskPayload(MEMBER_UID, {
            assigneeId: MANAGER_UID,
          })
        )
      );

      // Owner cannot assign a non-member UID
      await assertFails(
        setDoc(
          doc(ownerDb, 'projects', PROJECT_ID, 'tasks', 't-outsider-assignee'),
          buildTaskPayload(OWNER_UID, {
            assigneeId: OUTSIDER_UID,
          })
        )
      );

      // Title exceeds TASK_TITLE_MAX
      await assertFails(
        setDoc(
          doc(ownerDb, 'projects', PROJECT_ID, 'tasks', 't-long-title'),
          buildTaskPayload(OWNER_UID, {
            title: 'T'.repeat(TASK_TITLE_MAX + 1),
          })
        )
      );

      // Estimate out of range or non-0.5 step
      await assertFails(
        setDoc(
          doc(ownerDb, 'projects', PROJECT_ID, 'tasks', 't-bad-estimate-step'),
          buildTaskPayload(OWNER_UID, {
            estimateHours: 1.25,
          })
        )
      );
      await assertFails(
        setDoc(
          doc(ownerDb, 'projects', PROJECT_ID, 'tasks', 't-bad-estimate-max'),
          buildTaskPayload(OWNER_UID, {
            estimateHours: TASK_ESTIMATE_MAX + 0.5,
          })
        )
      );

      // rev !== 1 or archivedAt !== null on create
      await assertFails(
        setDoc(
          doc(ownerDb, 'projects', PROJECT_ID, 'tasks', 't-bad-rev'),
          buildTaskPayload(OWNER_UID, { rev: 2 })
        )
      );
      await assertFails(
        setDoc(
          doc(ownerDb, 'projects', PROJECT_ID, 'tasks', 't-bad-archived'),
          buildTaskPayload(OWNER_UID, { archivedAt: serverTimestamp() })
        )
      );
    });
  });

  describe('2. Task optimistic concurrency (rev) & role-based updates', () => {
    it('enforces rev + 1 optimistic concurrency and completedAt transition rules on task updates', async () => {
      await seedProjectWithMembers(testEnv);

      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        const adminDb = toModularDb(ctx);
        const now = Timestamp.fromDate(new Date());
        await setDoc(
          doc(adminDb, 'projects', PROJECT_ID, 'tasks', TASK_ID),
          buildTaskPayload(OWNER_UID, { createdAt: now, updatedAt: now, rev: 1 })
        );
      });

      const managerDb = authedDb(testEnv, MANAGER_UID);

      // Stale rev (1) or skipped rev (3) fails
      await assertFails(
        updateDoc(doc(managerDb, 'projects', PROJECT_ID, 'tasks', TASK_ID), {
          title: 'Stale update',
          updatedAt: serverTimestamp(),
          rev: 1,
        })
      );
      await assertFails(
        updateDoc(doc(managerDb, 'projects', PROJECT_ID, 'tasks', TASK_ID), {
          title: 'Skipped rev',
          updatedAt: serverTimestamp(),
          rev: 3,
        })
      );

      // Transitioning to 'done' without completedAt == request.time fails
      await assertFails(
        updateDoc(doc(managerDb, 'projects', PROJECT_ID, 'tasks', TASK_ID), {
          status: 'done',
          completedAt: null,
          updatedAt: serverTimestamp(),
          rev: 2,
        })
      );

      // Valid transition to 'done' with rev = 2 and completedAt = serverTimestamp() succeeds
      await assertSucceeds(
        updateDoc(doc(managerDb, 'projects', PROJECT_ID, 'tasks', TASK_ID), {
          status: 'done',
          completedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          rev: 2,
        })
      );

      // Reopening from 'done' to 'in_progress' requires completedAt: null and rev = 3
      await assertSucceeds(
        updateDoc(doc(managerDb, 'projects', PROJECT_ID, 'tasks', TASK_ID), {
          status: 'in_progress',
          completedAt: null,
          updatedAt: serverTimestamp(),
          rev: 3,
        })
      );
    });

    it('enforces Member self-claim, own-task edit, and restriction against marking done or editing others tasks', async () => {
      await seedProjectWithMembers(testEnv, { includeSecondMember: true });

      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        const adminDb = toModularDb(ctx);
        const now = Timestamp.fromDate(new Date());
        // Unassigned task created by Owner
        await setDoc(
          doc(adminDb, 'projects', PROJECT_ID, 'tasks', 't-unassigned'),
          buildTaskPayload(OWNER_UID, {
            assigneeId: null,
            createdAt: now,
            updatedAt: now,
          })
        );
        // Task assigned to OTHER_MEMBER_UID
        await setDoc(
          doc(adminDb, 'projects', PROJECT_ID, 'tasks', 't-other'),
          buildTaskPayload(OWNER_UID, {
            assigneeId: OTHER_MEMBER_UID,
            createdAt: now,
            updatedAt: now,
          })
        );
      });

      const memberDb = authedDb(testEnv, MEMBER_UID);

      // Member cannot edit content of an unassigned task they didn't create before claiming
      await assertFails(
        updateDoc(
          doc(memberDb, 'projects', PROJECT_ID, 'tasks', 't-unassigned'),
          {
            title: 'Unauthorized edit',
            updatedAt: serverTimestamp(),
            rev: 2,
          }
        )
      );

      // Member CAN self-claim an unassigned task (only(['assigneeId', 'updatedAt', 'rev']))
      await assertSucceeds(
        updateDoc(
          doc(memberDb, 'projects', PROJECT_ID, 'tasks', 't-unassigned'),
          {
            assigneeId: MEMBER_UID,
            updatedAt: serverTimestamp(),
            rev: 2,
          }
        )
      );

      // Now as assignee, Member CAN update title/status (non-done)
      await assertSucceeds(
        updateDoc(
          doc(memberDb, 'projects', PROJECT_ID, 'tasks', 't-unassigned'),
          {
            title: 'In Review Now',
            status: 'review',
            updatedAt: serverTimestamp(),
            rev: 3,
          }
        )
      );

      // Member CANNOT mark their task as 'done'
      await assertFails(
        updateDoc(
          doc(memberDb, 'projects', PROJECT_ID, 'tasks', 't-unassigned'),
          {
            status: 'done',
            updatedAt: serverTimestamp(),
            rev: 4,
          }
        )
      );

      // Member CANNOT edit another member's task
      await assertFails(
        updateDoc(doc(memberDb, 'projects', PROJECT_ID, 'tasks', 't-other'), {
          title: 'Hijacked',
          updatedAt: serverTimestamp(),
          rev: 2,
        })
      );
    });
  });

  describe('3. Task hard delete prohibition vs soft-delete & restore RBAC', () => {
    it('always denies hard deleteDoc on tasks for Owner, Manager, and Member', async () => {
      await seedProjectWithMembers(testEnv);

      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        const adminDb = toModularDb(ctx);
        const now = Timestamp.fromDate(new Date());
        await setDoc(
          doc(adminDb, 'projects', PROJECT_ID, 'tasks', TASK_ID),
          buildTaskPayload(MEMBER_UID, { createdAt: now, updatedAt: now })
        );
      });

      const ownerDb = authedDb(testEnv, OWNER_UID);
      const managerDb = authedDb(testEnv, MANAGER_UID);
      const memberDb = authedDb(testEnv, MEMBER_UID);

      await assertFails(
        deleteDoc(doc(memberDb, 'projects', PROJECT_ID, 'tasks', TASK_ID))
      );
      await assertFails(
        deleteDoc(doc(managerDb, 'projects', PROJECT_ID, 'tasks', TASK_ID))
      );
      await assertFails(
        deleteDoc(doc(ownerDb, 'projects', PROJECT_ID, 'tasks', TASK_ID))
      );
    });

    it('allows Owner and Manager to soft-delete and restore tasks; denies Member and blocks edits while archived', async () => {
      await seedProjectWithMembers(testEnv);

      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        const adminDb = toModularDb(ctx);
        const now = Timestamp.fromDate(new Date());
        await setDoc(
          doc(adminDb, 'projects', PROJECT_ID, 'tasks', TASK_ID),
          buildTaskPayload(MEMBER_UID, {
            assigneeId: MEMBER_UID,
            createdAt: now,
            updatedAt: now,
            rev: 1,
          })
        );
      });

      const ownerDb = authedDb(testEnv, OWNER_UID);
      const managerDb = authedDb(testEnv, MANAGER_UID);
      const memberDb = authedDb(testEnv, MEMBER_UID);

      // Member cannot soft-delete even their own task
      await assertFails(
        updateDoc(doc(memberDb, 'projects', PROJECT_ID, 'tasks', TASK_ID), {
          archivedAt: serverTimestamp(),
          archivedBy: MEMBER_UID,
          updatedAt: serverTimestamp(),
          rev: 2,
        })
      );

      // Manager can soft-delete
      await assertSucceeds(
        updateDoc(doc(managerDb, 'projects', PROJECT_ID, 'tasks', TASK_ID), {
          archivedAt: serverTimestamp(),
          archivedBy: MANAGER_UID,
          updatedAt: serverTimestamp(),
          rev: 2,
        })
      );

      // Content edits while archived are denied even for Owner
      await assertFails(
        updateDoc(doc(ownerDb, 'projects', PROJECT_ID, 'tasks', TASK_ID), {
          title: 'Edit while archived',
          updatedAt: serverTimestamp(),
          rev: 3,
        })
      );

      // Member cannot restore archived task
      await assertFails(
        updateDoc(doc(memberDb, 'projects', PROJECT_ID, 'tasks', TASK_ID), {
          archivedAt: null,
          archivedBy: null,
          updatedAt: serverTimestamp(),
          rev: 3,
        })
      );

      // Owner can restore archived task
      await assertSucceeds(
        updateDoc(doc(ownerDb, 'projects', PROJECT_ID, 'tasks', TASK_ID), {
          archivedAt: null,
          archivedBy: null,
          updatedAt: serverTimestamp(),
          rev: 3,
        })
      );
    });
  });

  describe('4. Comment create, read, update, and delete RBAC', () => {
    it('enforces comment creation, author-only edit, author/Manager/Owner delete, and blocks comments on archived tasks', async () => {
      await seedProjectWithMembers(testEnv, { includeSecondMember: true });

      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        const adminDb = toModularDb(ctx);
        const now = Timestamp.fromDate(new Date());
        await setDoc(
          doc(adminDb, 'projects', PROJECT_ID, 'tasks', TASK_ID),
          buildTaskPayload(OWNER_UID, { createdAt: now, updatedAt: now })
        );
      });

      const ownerDb = authedDb(testEnv, OWNER_UID);
      const managerDb = authedDb(testEnv, MANAGER_UID);
      const memberDb = authedDb(testEnv, MEMBER_UID);
      const otherMemberDb = authedDb(testEnv, OTHER_MEMBER_UID);

      const commentRefForMember = doc(
        memberDb,
        'projects',
        PROJECT_ID,
        'tasks',
        TASK_ID,
        'comments',
        COMMENT_ID
      );

      // Member creates a valid comment
      await assertSucceeds(
        setDoc(commentRefForMember, buildCommentPayload(MEMBER_UID))
      );

      // Rejects comment exceeding COMMENT_BODY_MAX or impersonating authorId
      await assertFails(
        setDoc(
          doc(
            memberDb,
            'projects',
            PROJECT_ID,
            'tasks',
            TASK_ID,
            'comments',
            'c-too-long'
          ),
          buildCommentPayload(MEMBER_UID, {
            body: 'B'.repeat(COMMENT_BODY_MAX + 1),
          })
        )
      );
      await assertFails(
        setDoc(
          doc(
            memberDb,
            'projects',
            PROJECT_ID,
            'tasks',
            TASK_ID,
            'comments',
            'c-impersonate'
          ),
          buildCommentPayload(OWNER_UID)
        )
      );

      // Author can update their comment; Owner/other Member cannot edit author's comment body
      await assertSucceeds(
        updateDoc(commentRefForMember, {
          body: 'Updated by author',
          editedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(
          doc(
            ownerDb,
            'projects',
            PROJECT_ID,
            'tasks',
            TASK_ID,
            'comments',
            COMMENT_ID
          ),
          {
            body: 'Edited by Owner',
            editedAt: serverTimestamp(),
          }
        )
      );

      // Other Member cannot delete Member's comment
      await assertFails(
        deleteDoc(
          doc(
            otherMemberDb,
            'projects',
            PROJECT_ID,
            'tasks',
            TASK_ID,
            'comments',
            COMMENT_ID
          )
        )
      );

      // Manager CAN delete Member's comment
      await assertSucceeds(
        deleteDoc(
          doc(
            managerDb,
            'projects',
            PROJECT_ID,
            'tasks',
            TASK_ID,
            'comments',
            COMMENT_ID
          )
        )
      );

      // Author can also create and delete their own comment
      const comment2Id = 'comment-2';
      await assertSucceeds(
        setDoc(
          doc(
            memberDb,
            'projects',
            PROJECT_ID,
            'tasks',
            TASK_ID,
            'comments',
            comment2Id
          ),
          buildCommentPayload(MEMBER_UID)
        )
      );
      await assertSucceeds(
        deleteDoc(
          doc(
            memberDb,
            'projects',
            PROJECT_ID,
            'tasks',
            TASK_ID,
            'comments',
            comment2Id
          )
        )
      );

      // When task is archived, creating comments is denied
      await assertSucceeds(
        updateDoc(doc(ownerDb, 'projects', PROJECT_ID, 'tasks', TASK_ID), {
          archivedAt: serverTimestamp(),
          archivedBy: OWNER_UID,
          updatedAt: serverTimestamp(),
          rev: 2,
        })
      );
      await assertFails(
        setDoc(
          doc(
            ownerDb,
            'projects',
            PROJECT_ID,
            'tasks',
            TASK_ID,
            'comments',
            'c-on-archived'
          ),
          buildCommentPayload(OWNER_UID)
        )
      );
    });
  });

  describe('5. User profile (/users/{uid}) read & write boundaries', () => {
    it('allows verified user to get, create, and update own user profile, and denies cross-user access, list, or delete', async () => {
      const aliceDb = authedDb(testEnv, OWNER_UID);
      const bobDb = authedDb(testEnv, MEMBER_UID);

      // Create own profile
      await assertSucceeds(
        setDoc(doc(aliceDb, 'users', OWNER_UID), buildUserPayload())
      );

      // Read own profile
      await assertSucceeds(getDoc(doc(aliceDb, 'users', OWNER_UID)));

      // Update own displayName and photoURL
      await assertSucceeds(
        updateDoc(doc(aliceDb, 'users', OWNER_UID), {
          displayName: 'Alice Updated',
          photoURL: 'https://example.com/alice.png',
        })
      );

      // Denies displayName > DISPLAY_NAME_MAX or mutating createdAt
      await assertFails(
        updateDoc(doc(aliceDb, 'users', OWNER_UID), {
          displayName: 'A'.repeat(DISPLAY_NAME_MAX + 1),
        })
      );
      await assertFails(
        updateDoc(doc(aliceDb, 'users', OWNER_UID), {
          displayName: 'Alice',
          createdAt: serverTimestamp(),
        })
      );

      // Bob cannot read or update Alice's profile
      await assertFails(getDoc(doc(bobDb, 'users', OWNER_UID)));
      await assertFails(
        updateDoc(doc(bobDb, 'users', OWNER_UID), {
          displayName: 'Hacked',
        })
      );

      // Listing /users or deleting /users/{uid} is always denied
      await assertFails(getDocs(collection(aliceDb, 'users')));
      await assertFails(deleteDoc(doc(aliceDb, 'users', OWNER_UID)));
    });
  });
});
