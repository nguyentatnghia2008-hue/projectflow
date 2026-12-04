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
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  INVITE_CLIENT_MAX_DAYS,
  INVITE_MAX_USES_MAX,
  INVITE_MAX_USES_MIN,
  INVITE_RULES_MAX_DAYS,
  INVITE_TOKEN_MAX,
  INVITE_TOKEN_MIN,
} from '../../src/domain/constants';
import {
  authedDb,
  buildInvitePayload,
  buildMemberPayload,
  createRulesTestEnv,
  MANAGER_UID,
  MEMBER_UID,
  OUTSIDER_UID,
  OWNER_UID,
  PROJECT_ID,
  seedProjectWithMembers,
  toModularDb,
  VALID_INVITE_TOKEN,
} from './helpers';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

let testEnv: RulesTestEnvironment;

beforeAll(async () => {
  testEnv = await createRulesTestEnv('demo-projectflow-invites');
});

beforeEach(async () => {
  await testEnv.clearFirestore();
});

afterAll(async () => {
  await testEnv.cleanup();
});

describe('Invites & Capability URL Redemption Firestore Security Rules', () => {
  describe('1. Invite creation & listing RBAC', () => {
    it('allows Owner and Manager to create and list invites within INVITE_CLIENT_MAX_DAYS and maxUses bounds; denies Member', async () => {
      await seedProjectWithMembers(testEnv);
      const ownerDb = authedDb(testEnv, OWNER_UID);
      const managerDb = authedDb(testEnv, MANAGER_UID);
      const memberDb = authedDb(testEnv, MEMBER_UID);

      const validExpiry = Timestamp.fromDate(
        new Date(Date.now() + INVITE_CLIENT_MAX_DAYS * MS_PER_DAY)
      );
      const tokenOwner = 'O'.repeat(INVITE_TOKEN_MIN);
      const tokenManager = 'M'.repeat(INVITE_TOKEN_MAX);

      await assertSucceeds(
        setDoc(
          doc(ownerDb, 'projects', PROJECT_ID, 'invites', tokenOwner),
          buildInvitePayload(OWNER_UID, validExpiry, {
            maxUses: INVITE_MAX_USES_MIN,
          })
        )
      );

      await assertSucceeds(
        setDoc(
          doc(managerDb, 'projects', PROJECT_ID, 'invites', tokenManager),
          buildInvitePayload(MANAGER_UID, validExpiry, {
            maxUses: INVITE_MAX_USES_MAX,
          })
        )
      );

      // Member cannot create invite
      await assertFails(
        setDoc(
          doc(memberDb, 'projects', PROJECT_ID, 'invites', VALID_INVITE_TOKEN),
          buildInvitePayload(MEMBER_UID, validExpiry)
        )
      );

      // Owner and Manager can list invites; Member cannot list invites
      await assertSucceeds(
        getDocs(collection(ownerDb, 'projects', PROJECT_ID, 'invites'))
      );
      await assertSucceeds(
        getDocs(collection(managerDb, 'projects', PROJECT_ID, 'invites'))
      );
      await assertFails(
        getDocs(collection(memberDb, 'projects', PROJECT_ID, 'invites'))
      );
    });

    it('denies invite creation when token length, maxUses, useCount, revoked, or expiresAt (> 30d or past) violate rules', async () => {
      await seedProjectWithMembers(testEnv);
      const ownerDb = authedDb(testEnv, OWNER_UID);
      const validExpiry = Timestamp.fromDate(
        new Date(Date.now() + 7 * MS_PER_DAY)
      );

      // Token shorter than INVITE_TOKEN_MIN (21 chars)
      await assertFails(
        setDoc(
          doc(
            ownerDb,
            'projects',
            PROJECT_ID,
            'invites',
            'S'.repeat(INVITE_TOKEN_MIN - 1)
          ),
          buildInvitePayload(OWNER_UID, validExpiry)
        )
      );

      // Token longer than INVITE_TOKEN_MAX (65 chars)
      await assertFails(
        setDoc(
          doc(
            ownerDb,
            'projects',
            PROJECT_ID,
            'invites',
            'L'.repeat(INVITE_TOKEN_MAX + 1)
          ),
          buildInvitePayload(OWNER_UID, validExpiry)
        )
      );

      // maxUses out of range (0 and 10)
      await assertFails(
        setDoc(
          doc(ownerDb, 'projects', PROJECT_ID, 'invites', VALID_INVITE_TOKEN),
          buildInvitePayload(OWNER_UID, validExpiry, {
            maxUses: INVITE_MAX_USES_MIN - 1,
          })
        )
      );
      await assertFails(
        setDoc(
          doc(ownerDb, 'projects', PROJECT_ID, 'invites', VALID_INVITE_TOKEN),
          buildInvitePayload(OWNER_UID, validExpiry, {
            maxUses: INVITE_MAX_USES_MAX + 1,
          })
        )
      );

      // Expiry exceeding INVITE_RULES_MAX_DAYS (31 days)
      const excessiveExpiry = Timestamp.fromDate(
        new Date(Date.now() + (INVITE_RULES_MAX_DAYS + 1) * MS_PER_DAY)
      );
      await assertFails(
        setDoc(
          doc(ownerDb, 'projects', PROJECT_ID, 'invites', VALID_INVITE_TOKEN),
          buildInvitePayload(OWNER_UID, excessiveExpiry)
        )
      );

      // Expiry in the past
      const pastExpiry = Timestamp.fromDate(
        new Date(Date.now() - 60 * 1000)
      );
      await assertFails(
        setDoc(
          doc(ownerDb, 'projects', PROJECT_ID, 'invites', VALID_INVITE_TOKEN),
          buildInvitePayload(OWNER_UID, pastExpiry)
        )
      );

      // Initial useCount != 0 or createdBy != request.auth.uid
      await assertFails(
        setDoc(
          doc(ownerDb, 'projects', PROJECT_ID, 'invites', VALID_INVITE_TOKEN),
          buildInvitePayload(OWNER_UID, validExpiry, { useCount: 1 })
        )
      );
      await assertFails(
        setDoc(
          doc(ownerDb, 'projects', PROJECT_ID, 'invites', VALID_INVITE_TOKEN),
          buildInvitePayload(MANAGER_UID, validExpiry)
        )
      );
    });
  });

  describe('2. Invite revocation RBAC', () => {
    it('allows Owner and Manager to revoke active invite, denies Member, and forbids hard delete or unrevoking', async () => {
      await seedProjectWithMembers(testEnv);
      const token1 = 'TokenRevokeTest111111111111';
      const token2 = 'TokenRevokeTest222222222222';

      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        const adminDb = toModularDb(ctx);
        const now = Timestamp.fromDate(new Date());
        const future = Timestamp.fromDate(
          new Date(Date.now() + 7 * MS_PER_DAY)
        );
        await setDoc(
          doc(adminDb, 'projects', PROJECT_ID, 'invites', token1),
          buildInvitePayload(OWNER_UID, future, { createdAt: now })
        );
        await setDoc(
          doc(adminDb, 'projects', PROJECT_ID, 'invites', token2),
          buildInvitePayload(OWNER_UID, future, { createdAt: now })
        );
      });

      const ownerDb = authedDb(testEnv, OWNER_UID);
      const managerDb = authedDb(testEnv, MANAGER_UID);
      const memberDb = authedDb(testEnv, MEMBER_UID);

      // Member cannot revoke
      await assertFails(
        updateDoc(doc(memberDb, 'projects', PROJECT_ID, 'invites', token1), {
          revoked: true,
        })
      );

      // Owner and Manager can revoke
      await assertSucceeds(
        updateDoc(doc(ownerDb, 'projects', PROJECT_ID, 'invites', token1), {
          revoked: true,
        })
      );
      await assertSucceeds(
        updateDoc(doc(managerDb, 'projects', PROJECT_ID, 'invites', token2), {
          revoked: true,
        })
      );

      // Cannot un-revoke an already revoked invite or hard-delete
      await assertFails(
        updateDoc(doc(ownerDb, 'projects', PROJECT_ID, 'invites', token1), {
          revoked: false,
        })
      );
      await assertFails(
        deleteDoc(doc(ownerDb, 'projects', PROJECT_ID, 'invites', token1))
      );
    });
  });

  describe('3. Atomic 3-document Capability URL redemption', () => {
    async function seedActiveInvite(
      overrides: Record<string, unknown> = {},
      token = VALID_INVITE_TOKEN
    ): Promise<void> {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        const adminDb = toModularDb(ctx);
        const now = Timestamp.fromDate(new Date());
        const future = Timestamp.fromDate(
          new Date(Date.now() + 7 * MS_PER_DAY)
        );
        await setDoc(
          doc(adminDb, 'projects', PROJECT_ID, 'invites', token),
          buildInvitePayload(OWNER_UID, future, {
            createdAt: now,
            ...overrides,
          })
        );
      });
    }

    it('succeeds when a non-member atomically creates member doc (role=member), redemption doc, and increments invite useCount by 1', async () => {
      await seedProjectWithMembers(testEnv);
      await seedActiveInvite();

      const joinerDb = authedDb(testEnv, OUTSIDER_UID);

      // Non-member can read the capability URL invite doc directly by token
      await assertSucceeds(
        getDoc(
          doc(joinerDb, 'projects', PROJECT_ID, 'invites', VALID_INVITE_TOKEN)
        )
      );

      const batch = writeBatch(joinerDb);
      batch.set(
        doc(joinerDb, 'projects', PROJECT_ID, 'members', OUTSIDER_UID),
        buildMemberPayload(OUTSIDER_UID, 'member', {
          inviteId: VALID_INVITE_TOKEN,
        })
      );
      batch.set(
        doc(
          joinerDb,
          'projects',
          PROJECT_ID,
          'invites',
          VALID_INVITE_TOKEN,
          'redemptions',
          OUTSIDER_UID
        ),
        {
          uid: OUTSIDER_UID,
          redeemedAt: serverTimestamp(),
        }
      );
      batch.update(
        doc(joinerDb, 'projects', PROJECT_ID, 'invites', VALID_INVITE_TOKEN),
        {
          useCount: 1,
        }
      );

      await assertSucceeds(batch.commit());
    });

    it('denies privilege escalation when joiner attempts to join as owner or manager', async () => {
      await seedProjectWithMembers(testEnv);
      await seedActiveInvite();

      const joinerDb = authedDb(testEnv, OUTSIDER_UID);

      for (const escalatedRole of ['manager', 'owner'] as const) {
        const batch = writeBatch(joinerDb);
        batch.set(
          doc(joinerDb, 'projects', PROJECT_ID, 'members', OUTSIDER_UID),
          buildMemberPayload(OUTSIDER_UID, escalatedRole, {
            inviteId: VALID_INVITE_TOKEN,
          })
        );
        batch.set(
          doc(
            joinerDb,
            'projects',
            PROJECT_ID,
            'invites',
            VALID_INVITE_TOKEN,
            'redemptions',
            OUTSIDER_UID
          ),
          {
            uid: OUTSIDER_UID,
            redeemedAt: serverTimestamp(),
          }
        );
        batch.update(
          doc(joinerDb, 'projects', PROJECT_ID, 'invites', VALID_INVITE_TOKEN),
          {
            useCount: 1,
          }
        );

        await assertFails(batch.commit());
      }
    });

    it('denies duplicate redemption by the same uid when redemptions/{uid} already exists', async () => {
      await seedProjectWithMembers(testEnv);
      await seedActiveInvite({ useCount: 1, maxUses: 5 });

      // Simulate user who previously redeemed this token and left, so redemptions/{uid} already exists
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        const adminDb = toModularDb(ctx);
        await setDoc(
          doc(
            adminDb,
            'projects',
            PROJECT_ID,
            'invites',
            VALID_INVITE_TOKEN,
            'redemptions',
            OUTSIDER_UID
          ),
          {
            uid: OUTSIDER_UID,
            redeemedAt: Timestamp.fromDate(new Date()),
          }
        );
      });

      const joinerDb = authedDb(testEnv, OUTSIDER_UID);
      const batch = writeBatch(joinerDb);
      batch.set(
        doc(joinerDb, 'projects', PROJECT_ID, 'members', OUTSIDER_UID),
        buildMemberPayload(OUTSIDER_UID, 'member', {
          inviteId: VALID_INVITE_TOKEN,
        })
      );
      batch.set(
        doc(
          joinerDb,
          'projects',
          PROJECT_ID,
          'invites',
          VALID_INVITE_TOKEN,
          'redemptions',
          OUTSIDER_UID
        ),
        {
          uid: OUTSIDER_UID,
          redeemedAt: serverTimestamp(),
        }
      );
      batch.update(
        doc(joinerDb, 'projects', PROJECT_ID, 'invites', VALID_INVITE_TOKEN),
        {
          useCount: 2,
        }
      );

      await assertFails(batch.commit());
    });

    it('denies redemption when invite is revoked, expired, or useCount >= maxUses', async () => {
      await seedProjectWithMembers(testEnv);
      const revokedToken = 'RevokedToken123456789012345';
      const expiredToken = 'ExpiredToken123456789012345';
      const exhaustedToken = 'ExhaustedToken1234567890123';

      await seedActiveInvite({ revoked: true }, revokedToken);
      await seedActiveInvite(
        {
          expiresAt: Timestamp.fromDate(new Date(Date.now() - 60 * 1000)),
        },
        expiredToken
      );
      await seedActiveInvite({ useCount: 3, maxUses: 3 }, exhaustedToken);

      const joinerDb = authedDb(testEnv, OUTSIDER_UID);

      for (const [token, nextCount] of [
        [revokedToken, 1],
        [expiredToken, 1],
        [exhaustedToken, 4],
      ] as const) {
        const batch = writeBatch(joinerDb);
        batch.set(
          doc(joinerDb, 'projects', PROJECT_ID, 'members', OUTSIDER_UID),
          buildMemberPayload(OUTSIDER_UID, 'member', { inviteId: token })
        );
        batch.set(
          doc(
            joinerDb,
            'projects',
            PROJECT_ID,
            'invites',
            token,
            'redemptions',
            OUTSIDER_UID
          ),
          {
            uid: OUTSIDER_UID,
            redeemedAt: serverTimestamp(),
          }
        );
        batch.update(
          doc(joinerDb, 'projects', PROJECT_ID, 'invites', token),
          {
            useCount: nextCount,
          }
        );

        await assertFails(batch.commit());
      }
    });

    it('denies partial/malformed redemption batches (missing redemption doc or wrong useCount delta)', async () => {
      await seedProjectWithMembers(testEnv);
      await seedActiveInvite({ useCount: 0, maxUses: 5 });

      const joinerDb = authedDb(testEnv, OUTSIDER_UID);

      // 1. Missing redemptions/{uid} write
      const missingRedemptionBatch = writeBatch(joinerDb);
      missingRedemptionBatch.set(
        doc(joinerDb, 'projects', PROJECT_ID, 'members', OUTSIDER_UID),
        buildMemberPayload(OUTSIDER_UID, 'member', {
          inviteId: VALID_INVITE_TOKEN,
        })
      );
      missingRedemptionBatch.update(
        doc(joinerDb, 'projects', PROJECT_ID, 'invites', VALID_INVITE_TOKEN),
        {
          useCount: 1,
        }
      );
      await assertFails(missingRedemptionBatch.commit());

      // 2. Not incrementing useCount by 1 (e.g. keeping useCount = 0 or jumping to 2)
      const wrongCountBatch = writeBatch(joinerDb);
      wrongCountBatch.set(
        doc(joinerDb, 'projects', PROJECT_ID, 'members', OUTSIDER_UID),
        buildMemberPayload(OUTSIDER_UID, 'member', {
          inviteId: VALID_INVITE_TOKEN,
        })
      );
      wrongCountBatch.set(
        doc(
          joinerDb,
          'projects',
          PROJECT_ID,
          'invites',
          VALID_INVITE_TOKEN,
          'redemptions',
          OUTSIDER_UID
        ),
        {
          uid: OUTSIDER_UID,
          redeemedAt: serverTimestamp(),
        }
      );
      wrongCountBatch.update(
        doc(joinerDb, 'projects', PROJECT_ID, 'invites', VALID_INVITE_TOKEN),
        {
          useCount: 2,
        }
      );
      await assertFails(wrongCountBatch.commit());
    });
  });
});
