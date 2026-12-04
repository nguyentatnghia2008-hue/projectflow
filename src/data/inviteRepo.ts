import {
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
  type QueryConstraint,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  INVITE_CLIENT_MAX_DAYS,
  INVITE_TOKEN_MAX,
  INVITE_TOKEN_MIN,
} from '../domain/constants';
import {
  inviteCreateSchema,
  inviteTokenSchema,
  memberProfileUpdateSchema,
  memberTitleUpdateSchema,
} from '../domain/schemas';
import type { ProjectInvite, ProjectMember } from '../domain/types';
import { AppDataError, toAppDataError } from './errors';
import { getRequiredDb } from './firebase';
import {
  assertNoUndefined,
  dateToTimestamp,
  mapProjectInviteDoc,
  mapProjectMemberDoc,
} from './mappers';

const TOKEN_ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const DEFAULT_TOKEN_LENGTH = 32;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function generateInviteToken(length = DEFAULT_TOKEN_LENGTH): string {
  if (length < INVITE_TOKEN_MIN || length > INVITE_TOKEN_MAX) {
    throw new AppDataError(
      'VALIDATION_ERROR',
      `Invite token length must be between ${INVITE_TOKEN_MIN} and ${INVITE_TOKEN_MAX}.`
    );
  }
  const randomBytes = new Uint8Array(length);
  crypto.getRandomValues(randomBytes);

  let token = '';
  for (const byte of randomBytes) {
    token += TOKEN_ALPHABET[byte % TOKEN_ALPHABET.length];
  }
  return inviteTokenSchema.parse(token);
}

export interface CreateInviteParams {
  projectName: string;
  maxUses: number;
  expiresInDays?: number;
  expiresAt?: Date;
  token?: string;
  now?: Date;
}

export async function createInvite(
  projectId: string,
  createdBy: string,
  params: CreateInviteParams,
  dbOverride?: Firestore
): Promise<ProjectInvite> {
  try {
    const referenceNow = params.now ?? new Date();
    const days = params.expiresInDays ?? INVITE_CLIENT_MAX_DAYS;
    const computedExpiresAt =
      params.expiresAt ??
      new Date(referenceNow.getTime() + days * MS_PER_DAY);
    const token = params.token ?? generateInviteToken();

    const validated = inviteCreateSchema.parse({
      token,
      projectName: params.projectName,
      maxUses: params.maxUses,
      expiresAt: computedExpiresAt,
      now: referenceNow,
    });

    const targetDb = dbOverride ?? getRequiredDb();
    const inviteRef = doc(
      targetDb,
      'projects',
      projectId,
      'invites',
      validated.token
    );

    // Exact 7 keys required by firestore.rules inviteKeys()
    const payload = assertNoUndefined({
      projectName: validated.projectName,
      createdBy,
      createdAt: serverTimestamp(),
      expiresAt: dateToTimestamp(validated.expiresAt),
      maxUses: validated.maxUses,
      useCount: 0,
      revoked: false,
    });

    await setDoc(inviteRef, payload);

    const snap = await getDoc(inviteRef);
    if (!snap.exists()) {
      return {
        token: validated.token,
        projectName: validated.projectName,
        createdBy,
        createdAt: referenceNow,
        expiresAt: validated.expiresAt,
        maxUses: validated.maxUses,
        useCount: 0,
        revoked: false,
      };
    }
    return mapProjectInviteDoc(snap.id, snap.data());
  } catch (error) {
    throw toAppDataError(error, 'Failed to create project invite.');
  }
}

export async function getInvite(
  projectId: string,
  token: string,
  dbOverride?: Firestore
): Promise<ProjectInvite | null> {
  try {
    const validToken = inviteTokenSchema.parse(token);
    const targetDb = dbOverride ?? getRequiredDb();
    const inviteRef = doc(
      targetDb,
      'projects',
      projectId,
      'invites',
      validToken
    );
    const snap = await getDoc(inviteRef);
    if (!snap.exists()) {
      return null;
    }
    return mapProjectInviteDoc(snap.id, snap.data());
  } catch (error) {
    throw toAppDataError(error, 'Failed to fetch project invite.');
  }
}

export async function listProjectInvites(
  projectId: string,
  options?: { activeOnly?: boolean },
  dbOverride?: Firestore
): Promise<ProjectInvite[]> {
  try {
    const targetDb = dbOverride ?? getRequiredDb();
    const invitesCol = collection(targetDb, 'projects', projectId, 'invites');
    const constraints: QueryConstraint[] = [];

    if (options?.activeOnly) {
      constraints.push(where('revoked', '==', false));
    }
    constraints.push(orderBy('createdAt', 'desc'));

    const invitesQuery = query(invitesCol, ...constraints);
    const snaps = await getDocs(invitesQuery);
    return snaps.docs.map((docSnap) =>
      mapProjectInviteDoc(docSnap.id, docSnap.data())
    );
  } catch (error) {
    throw toAppDataError(error, 'Failed to list project invites.');
  }
}

export function subscribeProjectInvites(
  projectId: string,
  onNext: (invites: ProjectInvite[]) => void,
  onError?: (error: AppDataError) => void,
  options?: { activeOnly?: boolean },
  dbOverride?: Firestore
): Unsubscribe {
  const targetDb = dbOverride ?? getRequiredDb();
  const invitesCol = collection(targetDb, 'projects', projectId, 'invites');
  const constraints: QueryConstraint[] = [];

  if (options?.activeOnly) {
    constraints.push(where('revoked', '==', false));
  }
  constraints.push(orderBy('createdAt', 'desc'));

  const invitesQuery = query(invitesCol, ...constraints);

  return onSnapshot(
    invitesQuery,
    (snaps) => {
      try {
        const invites = snaps.docs.map((docSnap) =>
          mapProjectInviteDoc(docSnap.id, docSnap.data())
        );
        onNext(invites);
      } catch (err) {
        onError?.(toAppDataError(err, 'Failed to parse invites snapshot.'));
      }
    },
    (err) => {
      onError?.(
        toAppDataError(err, 'Failed to subscribe to project invites.')
      );
    }
  );
}

/**
 * Revokes an active invite (`only(['revoked'])` with `revoked: true`).
 */
export async function revokeInvite(
  projectId: string,
  token: string,
  dbOverride?: Firestore
): Promise<void> {
  try {
    const validToken = inviteTokenSchema.parse(token);
    const targetDb = dbOverride ?? getRequiredDb();
    const inviteRef = doc(
      targetDb,
      'projects',
      projectId,
      'invites',
      validToken
    );

    const payload = assertNoUndefined({
      revoked: true,
    });

    await updateDoc(inviteRef, payload);
  } catch (error) {
    throw toAppDataError(error, 'Failed to revoke project invite.');
  }
}

export interface RedeemInviteJoinerContext {
  uid: string;
  displayName: string;
  photoURL: string | null;
  title?: string;
}

/**
 * Atomically redeems a capability URL invite by writing in a single batch:
 * 1. `projects/{pid}/members/{uid}` (`permissionRole: 'member'`, `inviteId: token`, `joinedAt: serverTimestamp()`)
 * 2. `projects/{pid}/invites/{token}/redemptions/{uid}` (`uid`, `redeemedAt: serverTimestamp()`)
 * 3. `projects/{pid}/invites/{token}` (`only(['useCount'])` incremented by 1)
 */
export async function redeemInvite(
  projectId: string,
  token: string,
  joiner: RedeemInviteJoinerContext,
  dbOverride?: Firestore
): Promise<ProjectMember> {
  try {
    const validToken = inviteTokenSchema.parse(token);
    const validatedProfile = memberProfileUpdateSchema.parse({
      displayName: joiner.displayName,
      photoURL: joiner.photoURL,
    });
    const validatedTitle = memberTitleUpdateSchema.parse({
      title: joiner.title ?? '',
    });

    const targetDb = dbOverride ?? getRequiredDb();
    const inviteRef = doc(
      targetDb,
      'projects',
      projectId,
      'invites',
      validToken
    );
    const memberRef = doc(
      targetDb,
      'projects',
      projectId,
      'members',
      joiner.uid
    );
    const redemptionRef = doc(
      targetDb,
      'projects',
      projectId,
      'invites',
      validToken,
      'redemptions',
      joiner.uid
    );

    // Exact 7 keys required by firestore.rules memberKeys() & joinViaInviteToken()
    const memberPayload = assertNoUndefined({
      uid: joiner.uid,
      permissionRole: 'member' as const,
      title: validatedTitle.title,
      displayName: validatedProfile.displayName,
      photoURL: validatedProfile.photoURL,
      joinedAt: serverTimestamp(),
      inviteId: validToken,
    });

    // Exact 2 keys required by firestore.rules redemptions create rule
    const redemptionPayload = assertNoUndefined({
      uid: joiner.uid,
      redeemedAt: serverTimestamp(),
    });

    // Exact 1 modified key required by firestore.rules inviteUpdateOk(): only(['useCount'])
    const inviteUpdatePayload = assertNoUndefined({
      useCount: increment(1),
    });

    const batch = writeBatch(targetDb);
    batch.set(memberRef, memberPayload);
    batch.set(redemptionRef, redemptionPayload);
    batch.update(inviteRef, inviteUpdatePayload);
    await batch.commit();

    const createdMemberSnap = await getDoc(memberRef);
    if (!createdMemberSnap.exists()) {
      return {
        uid: joiner.uid,
        permissionRole: 'member',
        title: validatedTitle.title,
        displayName: validatedProfile.displayName,
        photoURL: validatedProfile.photoURL,
        joinedAt: new Date(),
        inviteId: validToken,
      };
    }
    return mapProjectMemberDoc(
      createdMemberSnap.id,
      createdMemberSnap.data()
    );
  } catch (error) {
    throw toAppDataError(error, 'Failed to redeem project invite.');
  }
}
