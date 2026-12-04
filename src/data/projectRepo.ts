import {
  collection,
  collectionGroup,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  where,
  writeBatch,
  type Firestore,
  type Unsubscribe,
} from 'firebase/firestore';
import { SCHEMA_VERSION } from '../domain/constants';
import {
  computeNextRev,
  memberProfileUpdateSchema,
  memberTitleUpdateSchema,
  projectCreateSchema,
  projectStatusUpdateSchema,
  projectUpdateSchema,
  type ProjectCreateInput,
  type ProjectStatusUpdateInput,
  type ProjectUpdateInput,
} from '../domain/schemas';
import type { Project, ProjectStatus } from '../domain/types';
import { AppDataError, toAppDataError } from './errors';
import { getRequiredDb } from './firebase';
import { assertNoUndefined, mapProjectDoc } from './mappers';

export interface CreateProjectOwnerContext {
  uid: string;
  displayName: string;
  photoURL: string | null;
  title?: string;
}

export async function createProject(
  input: ProjectCreateInput,
  owner: CreateProjectOwnerContext,
  dbOverride?: Firestore,
  customProjectId?: string
): Promise<Project> {
  try {
    const validatedProject = projectCreateSchema.parse(input);
    const validatedOwnerProfile = memberProfileUpdateSchema.parse({
      displayName: owner.displayName,
      photoURL: owner.photoURL,
    });
    const validatedOwnerTitle = memberTitleUpdateSchema.parse({
      title: owner.title ?? 'Owner',
    });

    const targetDb = dbOverride ?? getRequiredDb();
    const projectRef = customProjectId
      ? doc(targetDb, 'projects', customProjectId)
      : doc(collection(targetDb, 'projects'));
    const memberRef = doc(
      targetDb,
      'projects',
      projectRef.id,
      'members',
      owner.uid
    );

    const batch = writeBatch(targetDb);

    // Exact 11 keys required by firestore.rules projectKeys()
    const projectPayload = assertNoUndefined({
      name: validatedProject.name,
      description: validatedProject.description,
      goal: validatedProject.goal,
      startDate: validatedProject.startDate,
      deadline: validatedProject.deadline,
      status: 'active' as const,
      ownerId: owner.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      rev: 1,
      schemaVersion: SCHEMA_VERSION,
    });

    // Exact 7 keys required by firestore.rules memberKeys() & ownerBootstrap()
    const ownerMemberPayload = assertNoUndefined({
      uid: owner.uid,
      permissionRole: 'owner' as const,
      title: validatedOwnerTitle.title,
      displayName: validatedOwnerProfile.displayName,
      photoURL: validatedOwnerProfile.photoURL,
      joinedAt: serverTimestamp(),
      inviteId: null,
    });

    batch.set(projectRef, projectPayload);
    batch.set(memberRef, ownerMemberPayload);
    await batch.commit();

    const createdSnap = await getDoc(projectRef);
    if (!createdSnap.exists()) {
      const now = new Date();
      return {
        id: projectRef.id,
        name: validatedProject.name,
        description: validatedProject.description,
        goal: validatedProject.goal,
        startDate: validatedProject.startDate,
        deadline: validatedProject.deadline,
        status: 'active',
        ownerId: owner.uid,
        createdAt: now,
        updatedAt: now,
        rev: 1,
        schemaVersion: SCHEMA_VERSION,
      };
    }

    return mapProjectDoc(createdSnap.id, createdSnap.data());
  } catch (error) {
    throw toAppDataError(error, 'Failed to create project.');
  }
}

export async function updateProject(
  projectId: string,
  input: ProjectUpdateInput,
  dbOverride?: Firestore
): Promise<Project> {
  try {
    const validated = projectUpdateSchema.parse(input);
    const targetDb = dbOverride ?? getRequiredDb();
    const projectRef = doc(targetDb, 'projects', projectId);

    await runTransaction(targetDb, async (tx) => {
      const snap = await tx.get(projectRef);
      if (!snap.exists()) {
        throw new AppDataError('NOT_FOUND', 'Project not found.');
      }

      const currentData = snap.data();
      const currentRev =
        typeof currentData.rev === 'number' ? currentData.rev : 0;
      if (currentRev !== validated.rev) {
        throw new AppDataError(
          'CONFLICT_REV',
          `Project revision mismatch (expected ${validated.rev}, found ${currentRev}).`
        );
      }

      const nextRev = computeNextRev(currentRev);

      // Exact keys allowed by firestore.rules: only(['name','description','goal','startDate','deadline','updatedAt','rev'])
      const updatePayload = assertNoUndefined({
        name: validated.name,
        description: validated.description,
        goal: validated.goal,
        startDate: validated.startDate,
        deadline: validated.deadline,
        updatedAt: serverTimestamp(),
        rev: nextRev,
      });

      tx.update(projectRef, updatePayload);
    });

    const updatedSnap = await getDoc(projectRef);
    if (!updatedSnap.exists()) {
      throw new AppDataError('NOT_FOUND', 'Project not found after update.');
    }
    return mapProjectDoc(updatedSnap.id, updatedSnap.data());
  } catch (error) {
    throw toAppDataError(error, 'Failed to update project.');
  }
}

export async function updateProjectStatus(
  projectId: string,
  input: ProjectStatusUpdateInput,
  dbOverride?: Firestore
): Promise<Project> {
  try {
    const validated = projectStatusUpdateSchema.parse(input);
    const targetDb = dbOverride ?? getRequiredDb();
    const projectRef = doc(targetDb, 'projects', projectId);

    await runTransaction(targetDb, async (tx) => {
      const snap = await tx.get(projectRef);
      if (!snap.exists()) {
        throw new AppDataError('NOT_FOUND', 'Project not found.');
      }

      const currentData = snap.data();
      const currentRev =
        typeof currentData.rev === 'number' ? currentData.rev : 0;
      if (currentRev !== validated.rev) {
        throw new AppDataError(
          'CONFLICT_REV',
          `Project revision mismatch (expected ${validated.rev}, found ${currentRev}).`
        );
      }

      const nextRev = computeNextRev(currentRev);

      // Exact keys allowed by firestore.rules: only(['status','updatedAt','rev'])
      const updatePayload = assertNoUndefined({
        status: validated.status,
        updatedAt: serverTimestamp(),
        rev: nextRev,
      });

      tx.update(projectRef, updatePayload);
    });

    const updatedSnap = await getDoc(projectRef);
    if (!updatedSnap.exists()) {
      throw new AppDataError(
        'NOT_FOUND',
        'Project not found after status update.'
      );
    }
    return mapProjectDoc(updatedSnap.id, updatedSnap.data());
  } catch (error) {
    throw toAppDataError(error, 'Failed to update project status.');
  }
}

export async function archiveProject(
  projectId: string,
  currentRev: number,
  dbOverride?: Firestore
): Promise<Project> {
  return updateProjectStatus(
    projectId,
    { status: 'archived', rev: currentRev },
    dbOverride
  );
}

export async function restoreProject(
  projectId: string,
  currentRev: number,
  dbOverride?: Firestore
): Promise<Project> {
  return updateProjectStatus(
    projectId,
    { status: 'active', rev: currentRev },
    dbOverride
  );
}

/**
 * In firestore.rules, hard deletion on /projects/{pid} is forbidden (`allow delete: if false`),
 * and project lifecycle deactivation is performed by the Owner transitioning `status` to `'archived'`.
 */
export async function deleteProject(
  projectId: string,
  currentRev?: number,
  dbOverride?: Firestore
): Promise<Project> {
  try {
    const targetDb = dbOverride ?? getRequiredDb();
    if (currentRev !== undefined) {
      return await archiveProject(projectId, currentRev, targetDb);
    }

    const projectRef = doc(targetDb, 'projects', projectId);
    const snap = await getDoc(projectRef);
    if (!snap.exists()) {
      throw new AppDataError('NOT_FOUND', 'Project not found.');
    }
    const rev = typeof snap.data().rev === 'number' ? snap.data().rev : 1;
    return await archiveProject(projectId, rev, targetDb);
  } catch (error) {
    throw toAppDataError(error, 'Failed to archive/delete project.');
  }
}

export async function getProject(
  projectId: string,
  dbOverride?: Firestore
): Promise<Project | null> {
  try {
    const targetDb = dbOverride ?? getRequiredDb();
    const projectRef = doc(targetDb, 'projects', projectId);
    const snap = await getDoc(projectRef);
    if (!snap.exists()) {
      return null;
    }
    return mapProjectDoc(snap.id, snap.data());
  } catch (error) {
    throw toAppDataError(error, 'Failed to fetch project.');
  }
}

export function subscribeProject(
  projectId: string,
  onNext: (project: Project | null) => void,
  onError?: (error: AppDataError) => void,
  dbOverride?: Firestore
): Unsubscribe {
  const targetDb = dbOverride ?? getRequiredDb();
  const projectRef = doc(targetDb, 'projects', projectId);

  return onSnapshot(
    projectRef,
    (snap) => {
      if (!snap.exists()) {
        onNext(null);
        return;
      }
      try {
        onNext(mapProjectDoc(snap.id, snap.data()));
      } catch (err) {
        onError?.(toAppDataError(err, 'Failed to parse project snapshot.'));
      }
    },
    (err) => {
      onError?.(toAppDataError(err, 'Failed to subscribe to project.'));
    }
  );
}

export async function listUserProjects(
  uid: string,
  options?: { status?: ProjectStatus },
  dbOverride?: Firestore
): Promise<Project[]> {
  try {
    const targetDb = dbOverride ?? getRequiredDb();
    const membershipsQuery = query(
      collectionGroup(targetDb, 'members'),
      where('uid', '==', uid)
    );
    const membershipSnaps = await getDocs(membershipsQuery);

    const projectIds = new Set<string>();
    for (const memberDoc of membershipSnaps.docs) {
      const parentProjectRef = memberDoc.ref.parent.parent;
      if (parentProjectRef) {
        projectIds.add(parentProjectRef.id);
      }
    }

    const projectDocs = await Promise.all(
      Array.from(projectIds).map((pid) =>
        getDoc(doc(targetDb, 'projects', pid))
      )
    );

    const projects: Project[] = [];
    for (const snap of projectDocs) {
      if (snap.exists()) {
        const mapped = mapProjectDoc(snap.id, snap.data());
        if (!options?.status || mapped.status === options.status) {
          projects.push(mapped);
        }
      }
    }

    projects.sort(
      (a, b) => b.updatedAt.getTime() - a.updatedAt.getTime()
    );
    return projects;
  } catch (error) {
    throw toAppDataError(error, 'Failed to list user projects.');
  }
}

export function subscribeUserProjects(
  uid: string,
  onNext: (projects: Project[]) => void,
  onError?: (error: AppDataError) => void,
  dbOverride?: Firestore
): Unsubscribe {
  const targetDb = dbOverride ?? getRequiredDb();
  const membershipsQuery = query(
    collectionGroup(targetDb, 'members'),
    where('uid', '==', uid)
  );

  let activeRequestVersion = 0;

  return onSnapshot(
    membershipsQuery,
    (membershipSnaps) => {
      const requestVersion = ++activeRequestVersion;
      const projectIds = new Set<string>();
      for (const memberDoc of membershipSnaps.docs) {
        const parentProjectRef = memberDoc.ref.parent.parent;
        if (parentProjectRef) {
          projectIds.add(parentProjectRef.id);
        }
      }

      void Promise.all(
        Array.from(projectIds).map((pid) =>
          getDoc(doc(targetDb, 'projects', pid))
        )
      )
        .then((snaps) => {
          if (requestVersion !== activeRequestVersion) {
            return;
          }
          const projects: Project[] = [];
          for (const snap of snaps) {
            if (snap.exists()) {
              projects.push(mapProjectDoc(snap.id, snap.data()));
            }
          }
          projects.sort(
            (a, b) => b.updatedAt.getTime() - a.updatedAt.getTime()
          );
          onNext(projects);
        })
        .catch((err: unknown) => {
          if (requestVersion !== activeRequestVersion) {
            return;
          }
          onError?.(
            toAppDataError(err, 'Failed to resolve user projects snapshot.')
          );
        });
    },
    (err) => {
      onError?.(
        toAppDataError(err, 'Failed to subscribe to user memberships.')
      );
    }
  );
}
