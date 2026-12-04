import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  updateDoc,
  type Firestore,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  memberProfileUpdateSchema,
  memberRoleTitleUpdateSchema,
  memberTitleUpdateSchema,
  type MemberProfileUpdateInput,
  type MemberRoleTitleUpdateInput,
  type MemberTitleUpdateInput,
} from '../domain/schemas';
import type { ProjectMember } from '../domain/types';
import { AppDataError, toAppDataError } from './errors';
import { getRequiredDb } from './firebase';
import { assertNoUndefined, mapProjectMemberDoc } from './mappers';

export async function getProjectMember(
  projectId: string,
  uid: string,
  dbOverride?: Firestore
): Promise<ProjectMember | null> {
  try {
    const targetDb = dbOverride ?? getRequiredDb();
    const memberRef = doc(targetDb, 'projects', projectId, 'members', uid);
    const snap = await getDoc(memberRef);
    if (!snap.exists()) {
      return null;
    }
    return mapProjectMemberDoc(snap.id, snap.data());
  } catch (error) {
    throw toAppDataError(error, 'Failed to load project member.');
  }
}

export async function listProjectMembers(
  projectId: string,
  dbOverride?: Firestore
): Promise<ProjectMember[]> {
  try {
    const targetDb = dbOverride ?? getRequiredDb();
    const membersCol = collection(targetDb, 'projects', projectId, 'members');
    const snaps = await getDocs(membersCol);
    const members = snaps.docs.map((docSnap) =>
      mapProjectMemberDoc(docSnap.id, docSnap.data())
    );
    members.sort((a, b) => a.joinedAt.getTime() - b.joinedAt.getTime());
    return members;
  } catch (error) {
    throw toAppDataError(error, 'Failed to list project members.');
  }
}

export function subscribeProjectMembers(
  projectId: string,
  onNext: (members: ProjectMember[]) => void,
  onError?: (error: AppDataError) => void,
  dbOverride?: Firestore
): Unsubscribe {
  const targetDb = dbOverride ?? getRequiredDb();
  const membersCol = collection(targetDb, 'projects', projectId, 'members');

  return onSnapshot(
    membersCol,
    (snaps) => {
      try {
        const members = snaps.docs.map((docSnap) =>
          mapProjectMemberDoc(docSnap.id, docSnap.data())
        );
        members.sort((a, b) => a.joinedAt.getTime() - b.joinedAt.getTime());
        onNext(members);
      } catch (err) {
        onError?.(
          toAppDataError(err, 'Failed to parse project members snapshot.')
        );
      }
    },
    (err) => {
      onError?.(
        toAppDataError(err, 'Failed to subscribe to project members.')
      );
    }
  );
}

/**
 * Owner updating a non-owner member's role and title (`only(['permissionRole', 'title'])`).
 */
export async function updateMemberRoleAndTitle(
  projectId: string,
  targetUid: string,
  input: MemberRoleTitleUpdateInput,
  dbOverride?: Firestore
): Promise<void> {
  try {
    const validated = memberRoleTitleUpdateSchema.parse(input);
    const targetDb = dbOverride ?? getRequiredDb();
    const memberRef = doc(
      targetDb,
      'projects',
      projectId,
      'members',
      targetUid
    );

    const payload = assertNoUndefined({
      permissionRole: validated.permissionRole,
      title: validated.title,
    });

    await updateDoc(memberRef, payload);
  } catch (error) {
    throw toAppDataError(error, 'Failed to update member role and title.');
  }
}

/**
 * Owner updating own title or Manager updating a Member's title (`only(['title'])`).
 */
export async function updateMemberTitle(
  projectId: string,
  targetUid: string,
  input: MemberTitleUpdateInput,
  dbOverride?: Firestore
): Promise<void> {
  try {
    const validated = memberTitleUpdateSchema.parse(input);
    const targetDb = dbOverride ?? getRequiredDb();
    const memberRef = doc(
      targetDb,
      'projects',
      projectId,
      'members',
      targetUid
    );

    const payload = assertNoUndefined({
      title: validated.title,
    });

    await updateDoc(memberRef, payload);
  } catch (error) {
    throw toAppDataError(error, 'Failed to update member title.');
  }
}

/**
 * Member updating their own displayName and photoURL (`only(['displayName', 'photoURL'])`).
 */
export async function updateMemberProfile(
  projectId: string,
  uid: string,
  input: MemberProfileUpdateInput,
  dbOverride?: Firestore
): Promise<void> {
  try {
    const validated = memberProfileUpdateSchema.parse(input);
    const targetDb = dbOverride ?? getRequiredDb();
    const memberRef = doc(targetDb, 'projects', projectId, 'members', uid);

    const payload = assertNoUndefined({
      displayName: validated.displayName,
      photoURL: validated.photoURL,
    });

    await updateDoc(memberRef, payload);
  } catch (error) {
    throw toAppDataError(error, 'Failed to update member profile.');
  }
}

/**
 * Removes a non-owner member (by Owner) or allows a non-owner member to leave the project.
 */
export async function removeProjectMember(
  projectId: string,
  targetUid: string,
  dbOverride?: Firestore
): Promise<void> {
  try {
    const targetDb = dbOverride ?? getRequiredDb();
    const memberRef = doc(
      targetDb,
      'projects',
      projectId,
      'members',
      targetUid
    );
    await deleteDoc(memberRef);
  } catch (error) {
    throw toAppDataError(error, 'Failed to remove project member.');
  }
}

export async function leaveProject(
  projectId: string,
  uid: string,
  dbOverride?: Firestore
): Promise<void> {
  return removeProjectMember(projectId, uid, dbOverride);
}
