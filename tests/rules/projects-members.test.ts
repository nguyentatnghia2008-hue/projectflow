import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  DISPLAY_NAME_MAX,
  MEMBER_TITLE_MAX,
  PROJECT_NAME_MAX,
} from '../../src/domain/constants';
import {
  authedDb,
  buildCommentPayload,
  buildInvitePayload,
  buildMemberPayload,
  buildProjectPayload,
  buildTaskPayload,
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
  VALID_INVITE_TOKEN,
} from './helpers';

let testEnv: RulesTestEnvironment;

beforeAll(async () => {
  testEnv = await createRulesTestEnv('demo-projectflow-projects-members');
});

beforeEach(async () => {
  await testEnv.clearFirestore();
});

afterAll(async () => {
  await testEnv.cleanup();
});

describe('Projects & Members Firestore Security Rules', () => {
  describe('1. Non-member isolation & collection group discovery', () => {
    it('denies non-member reading project, members, invites list, tasks, and comments', async () => {
      await seedProjectWithMembers(testEnv);

      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        const adminDb = toModularDb(ctx);
        const now = Timestamp.fromDate(new Date());
        const future = Timestamp.fromDate(
          new Date(Date.now() + 5 * 24 * 60 * 60 * 1000)
        );
        await setDoc(
          doc(adminDb, 'projects', PROJECT_ID, 'invites', VALID_INVITE_TOKEN),
          buildInvitePayload(OWNER_UID, future, { createdAt: now })
        );
        await setDoc(
          doc(adminDb, 'projects', PROJECT_ID, 'tasks', TASK_ID),
          buildTaskPayload(OWNER_UID, { createdAt: now, updatedAt: now })
        );
        await setDoc(
          doc(
            adminDb,
            'projects',
            PROJECT_ID,
            'tasks',
            TASK_ID,
            'comments',
            COMMENT_ID
          ),
          buildCommentPayload(OWNER_UID, { createdAt: now })
        );
      });

      const outsiderDb = authedDb(testEnv, OUTSIDER_UID);

      await assertFails(getDoc(doc(outsiderDb, 'projects', PROJECT_ID)));
      await assertFails(
        getDoc(doc(outsiderDb, 'projects', PROJECT_ID, 'members', OWNER_UID))
      );
      await assertFails(
        getDocs(collection(outsiderDb, 'projects', PROJECT_ID, 'invites'))
      );
      await assertFails(
        getDoc(doc(outsiderDb, 'projects', PROJECT_ID, 'tasks', TASK_ID))
      );
      await assertFails(
        getDoc(
          doc(
            outsiderDb,
            'projects',
            PROJECT_ID,
            'tasks',
            TASK_ID,
            'comments',
            COMMENT_ID
          )
        )
      );
    });

    it('denies top-level projects collection listing even for authenticated members', async () => {
      await seedProjectWithMembers(testEnv);
      const ownerDb = authedDb(testEnv, OWNER_UID);
      await assertFails(getDocs(collection(ownerDb, 'projects')));
    });

    it('allows collectionGroup(members) read only when resource.data.uid == request.auth.uid', async () => {
      await seedProjectWithMembers(testEnv);
      const memberDb = authedDb(testEnv, MEMBER_UID);
      const outsiderDb = authedDb(testEnv, OUTSIDER_UID);

      await assertSucceeds(
        getDocs(
          query(
            collectionGroup(memberDb, 'members'),
            where('uid', '==', MEMBER_UID)
          )
        )
      );

      // Outsider querying another user's memberships via collectionGroup is denied
      await assertFails(
        getDocs(
          query(
            collectionGroup(outsiderDb, 'members'),
            where('uid', '==', MEMBER_UID)
          )
        )
      );
    });
  });

  describe('2. Atomic owner bootstrap on project creation', () => {
    it('succeeds when writeBatch atomically creates project doc and owner member doc', async () => {
      const ownerDb = authedDb(testEnv, OWNER_UID);
      const batch = writeBatch(ownerDb);

      batch.set(
        doc(ownerDb, 'projects', 'new-pid'),
        buildProjectPayload(OWNER_UID)
      );
      batch.set(
        doc(ownerDb, 'projects', 'new-pid', 'members', OWNER_UID),
        buildMemberPayload(OWNER_UID, 'owner', { inviteId: null })
      );

      await assertSucceeds(batch.commit());
    });

    it('denies creating project without accompanying owner member doc', async () => {
      const ownerDb = authedDb(testEnv, OWNER_UID);
      await assertFails(
        setDoc(
          doc(ownerDb, 'projects', 'orphan-pid'),
          buildProjectPayload(OWNER_UID)
        )
      );
    });

    it('denies project bootstrap with wrong ownerId, non-owner member role, rev != 1, or extra keys', async () => {
      const ownerDb = authedDb(testEnv, OWNER_UID);

      // Wrong ownerId
      const badOwnerBatch = writeBatch(ownerDb);
      badOwnerBatch.set(
        doc(ownerDb, 'projects', 'pid-bad-owner'),
        buildProjectPayload(MANAGER_UID)
      );
      badOwnerBatch.set(
        doc(ownerDb, 'projects', 'pid-bad-owner', 'members', OWNER_UID),
        buildMemberPayload(OWNER_UID, 'owner', { inviteId: null })
      );
      await assertFails(badOwnerBatch.commit());

      // Member doc role != 'owner'
      const badRoleBatch = writeBatch(ownerDb);
      badRoleBatch.set(
        doc(ownerDb, 'projects', 'pid-bad-role'),
        buildProjectPayload(OWNER_UID)
      );
      badRoleBatch.set(
        doc(ownerDb, 'projects', 'pid-bad-role', 'members', OWNER_UID),
        buildMemberPayload(OWNER_UID, 'manager', { inviteId: null })
      );
      await assertFails(badRoleBatch.commit());

      // rev !== 1
      const badRevBatch = writeBatch(ownerDb);
      badRevBatch.set(
        doc(ownerDb, 'projects', 'pid-bad-rev'),
        buildProjectPayload(OWNER_UID, { rev: 2 })
      );
      badRevBatch.set(
        doc(ownerDb, 'projects', 'pid-bad-rev', 'members', OWNER_UID),
        buildMemberPayload(OWNER_UID, 'owner', { inviteId: null })
      );
      await assertFails(badRevBatch.commit());

      // Extra unexpected key on project doc
      const extraKeyBatch = writeBatch(ownerDb);
      extraKeyBatch.set(
        doc(ownerDb, 'projects', 'pid-extra-key'),
        buildProjectPayload(OWNER_UID, { extraField: 'not-allowed' })
      );
      extraKeyBatch.set(
        doc(ownerDb, 'projects', 'pid-extra-key', 'members', OWNER_UID),
        buildMemberPayload(OWNER_UID, 'owner', { inviteId: null })
      );
      await assertFails(extraKeyBatch.commit());
    });
  });

  describe('3. Project update, archive/delete lifecycle, and RBAC', () => {
    it('allows Owner and Manager to update project settings with rev + 1, denies Member', async () => {
      await seedProjectWithMembers(testEnv);
      const ownerDb = authedDb(testEnv, OWNER_UID);
      const managerDb = authedDb(testEnv, MANAGER_UID);
      const memberDb = authedDb(testEnv, MEMBER_UID);

      await assertSucceeds(
        updateDoc(doc(ownerDb, 'projects', PROJECT_ID), {
          name: 'Updated by Owner',
          description: 'New description',
          goal: 'New goal',
          startDate: '2026-03-01',
          deadline: '2026-07-01',
          updatedAt: serverTimestamp(),
          rev: 2,
        })
      );

      await assertSucceeds(
        updateDoc(doc(managerDb, 'projects', PROJECT_ID), {
          name: 'Updated by Manager',
          description: 'Manager description',
          goal: 'Manager goal',
          startDate: '2026-03-01',
          deadline: '2026-08-01',
          updatedAt: serverTimestamp(),
          rev: 3,
        })
      );

      await assertFails(
        updateDoc(doc(memberDb, 'projects', PROJECT_ID), {
          name: 'Updated by Member',
          updatedAt: serverTimestamp(),
          rev: 4,
        })
      );
    });

    it('denies project update with stale rev, deadline < startDate, name > PROJECT_NAME_MAX, or ownerId mutation', async () => {
      await seedProjectWithMembers(testEnv);
      const ownerDb = authedDb(testEnv, OWNER_UID);

      // Stale rev (1 instead of 2)
      await assertFails(
        updateDoc(doc(ownerDb, 'projects', PROJECT_ID), {
          name: 'Stale rev',
          updatedAt: serverTimestamp(),
          rev: 1,
        })
      );

      // deadline < startDate
      await assertFails(
        updateDoc(doc(ownerDb, 'projects', PROJECT_ID), {
          startDate: '2026-06-10',
          deadline: '2026-06-01',
          updatedAt: serverTimestamp(),
          rev: 2,
        })
      );

      // name exceeds PROJECT_NAME_MAX
      await assertFails(
        updateDoc(doc(ownerDb, 'projects', PROJECT_ID), {
          name: 'X'.repeat(PROJECT_NAME_MAX + 1),
          updatedAt: serverTimestamp(),
          rev: 2,
        })
      );

      // Immutable ownerId change
      await assertFails(
        updateDoc(doc(ownerDb, 'projects', PROJECT_ID), {
          ownerId: MANAGER_UID,
          updatedAt: serverTimestamp(),
          rev: 2,
        })
      );
    });

    it('allows only Owner to archive/restore project (soft-delete lifecycle), and forbids Manager, Member, and hard deleteDoc', async () => {
      await seedProjectWithMembers(testEnv);
      const ownerDb = authedDb(testEnv, OWNER_UID);
      const managerDb = authedDb(testEnv, MANAGER_UID);
      const memberDb = authedDb(testEnv, MEMBER_UID);

      // Manager and Member cannot archive/delete project
      await assertFails(
        updateDoc(doc(managerDb, 'projects', PROJECT_ID), {
          status: 'archived',
          updatedAt: serverTimestamp(),
          rev: 2,
        })
      );
      await assertFails(
        updateDoc(doc(memberDb, 'projects', PROJECT_ID), {
          status: 'archived',
          updatedAt: serverTimestamp(),
          rev: 2,
        })
      );

      // Owner can archive project
      await assertSucceeds(
        updateDoc(doc(ownerDb, 'projects', PROJECT_ID), {
          status: 'archived',
          updatedAt: serverTimestamp(),
          rev: 2,
        })
      );

      // While archived, settings updates are blocked even for Owner
      await assertFails(
        updateDoc(doc(ownerDb, 'projects', PROJECT_ID), {
          name: 'Cannot edit while archived',
          updatedAt: serverTimestamp(),
          rev: 3,
        })
      );

      // Owner can restore project to 'active'
      await assertSucceeds(
        updateDoc(doc(ownerDb, 'projects', PROJECT_ID), {
          status: 'active',
          updatedAt: serverTimestamp(),
          rev: 3,
        })
      );

      // Hard deleteDoc is always forbidden for all roles
      await assertFails(deleteDoc(doc(memberDb, 'projects', PROJECT_ID)));
      await assertFails(deleteDoc(doc(managerDb, 'projects', PROJECT_ID)));
      await assertFails(deleteDoc(doc(ownerDb, 'projects', PROJECT_ID)));
    });
  });

  describe('4. Member management & removal RBAC', () => {
    it('allows Owner to change member/manager roles and titles, but forbids promoting anyone to owner', async () => {
      await seedProjectWithMembers(testEnv);
      const ownerDb = authedDb(testEnv, OWNER_UID);

      // Promote member -> manager
      await assertSucceeds(
        updateDoc(
          doc(ownerDb, 'projects', PROJECT_ID, 'members', MEMBER_UID),
          {
            permissionRole: 'manager',
            title: 'Engineering Manager',
          }
        )
      );

      // Demote manager -> member
      await assertSucceeds(
        updateDoc(
          doc(ownerDb, 'projects', PROJECT_ID, 'members', MANAGER_UID),
          {
            permissionRole: 'member',
            title: 'Senior Dev',
          }
        )
      );

      // Owner can update own title
      await assertSucceeds(
        updateDoc(doc(ownerDb, 'projects', PROJECT_ID, 'members', OWNER_UID), {
          title: 'Principal Founder',
        })
      );

      // Cannot promote anyone to 'owner'
      await assertFails(
        updateDoc(
          doc(ownerDb, 'projects', PROJECT_ID, 'members', MEMBER_UID),
          {
            permissionRole: 'owner',
            title: 'Co-Owner',
          }
        )
      );
    });

    it('allows Manager to update a Member title only, and forbids Manager from changing roles or modifying Owner/Manager', async () => {
      await seedProjectWithMembers(testEnv);
      const managerDb = authedDb(testEnv, MANAGER_UID);

      // Manager can update a Member's title
      await assertSucceeds(
        updateDoc(
          doc(managerDb, 'projects', PROJECT_ID, 'members', MEMBER_UID),
          {
            title: 'Frontend Specialist',
          }
        )
      );

      // Rejects title > MEMBER_TITLE_MAX
      await assertFails(
        updateDoc(
          doc(managerDb, 'projects', PROJECT_ID, 'members', MEMBER_UID),
          {
            title: 'T'.repeat(MEMBER_TITLE_MAX + 1),
          }
        )
      );

      // Manager cannot change a Member's permissionRole
      await assertFails(
        updateDoc(
          doc(managerDb, 'projects', PROJECT_ID, 'members', MEMBER_UID),
          {
            permissionRole: 'manager',
            title: 'Lead',
          }
        )
      );

      // Manager cannot update Owner's title or own title
      await assertFails(
        updateDoc(
          doc(managerDb, 'projects', PROJECT_ID, 'members', OWNER_UID),
          {
            title: 'Modified Owner',
          }
        )
      );
      await assertFails(
        updateDoc(
          doc(managerDb, 'projects', PROJECT_ID, 'members', MANAGER_UID),
          {
            title: 'Self Title Edit',
          }
        )
      );
    });

    it('allows Member to update own displayName/photoURL only, and forbids modifying other members or own role/title', async () => {
      await seedProjectWithMembers(testEnv, { includeSecondMember: true });
      const memberDb = authedDb(testEnv, MEMBER_UID);

      await assertSucceeds(
        updateDoc(
          doc(memberDb, 'projects', PROJECT_ID, 'members', MEMBER_UID),
          {
            displayName: 'Updated Member Name',
            photoURL: 'https://example.com/avatar.png',
          }
        )
      );

      await assertFails(
        updateDoc(
          doc(memberDb, 'projects', PROJECT_ID, 'members', MEMBER_UID),
          {
            displayName: 'N'.repeat(DISPLAY_NAME_MAX + 1),
            photoURL: null,
          }
        )
      );

      await assertFails(
        updateDoc(
          doc(memberDb, 'projects', PROJECT_ID, 'members', MEMBER_UID),
          {
            title: 'Self Promoted',
          }
        )
      );

      await assertFails(
        updateDoc(
          doc(memberDb, 'projects', PROJECT_ID, 'members', OTHER_MEMBER_UID),
          {
            displayName: 'Tampered Name',
            photoURL: null,
          }
        )
      );
    });

    it('enforces member removal and self-leave rules across Owner, Manager, and Member', async () => {
      await seedProjectWithMembers(testEnv, { includeSecondMember: true });
      const ownerDb = authedDb(testEnv, OWNER_UID);
      const managerDb = authedDb(testEnv, MANAGER_UID);
      const memberDb = authedDb(testEnv, MEMBER_UID);

      // Manager cannot remove a Member or Owner
      await assertFails(
        deleteDoc(
          doc(managerDb, 'projects', PROJECT_ID, 'members', MEMBER_UID)
        )
      );
      await assertFails(
        deleteDoc(doc(managerDb, 'projects', PROJECT_ID, 'members', OWNER_UID))
      );

      // Member cannot remove another Member
      await assertFails(
        deleteDoc(
          doc(memberDb, 'projects', PROJECT_ID, 'members', OTHER_MEMBER_UID)
        )
      );

      // Owner cannot remove themselves
      await assertFails(
        deleteDoc(doc(ownerDb, 'projects', PROJECT_ID, 'members', OWNER_UID))
      );

      // Member can leave project (delete own member doc)
      await assertSucceeds(
        deleteDoc(doc(memberDb, 'projects', PROJECT_ID, 'members', MEMBER_UID))
      );

      // Owner can remove another member (OTHER_MEMBER_UID) and Manager
      await assertSucceeds(
        deleteDoc(
          doc(ownerDb, 'projects', PROJECT_ID, 'members', OTHER_MEMBER_UID)
        )
      );
      await assertSucceeds(
        deleteDoc(
          doc(ownerDb, 'projects', PROJECT_ID, 'members', MANAGER_UID)
        )
      );
    });
  });
});
