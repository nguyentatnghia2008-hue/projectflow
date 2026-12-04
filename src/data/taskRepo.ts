import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
  type Firestore,
  type QueryConstraint,
  type Unsubscribe,
} from 'firebase/firestore';
import { SCHEMA_VERSION } from '../domain/constants';
import {
  computeNextRev,
  taskArchiveToggleSchema,
  taskCreateSchema,
  taskSelfAssignSchema,
  taskUpdateSchema,
  type TaskCreateInput,
  type TaskSelfAssignInput,
  type TaskUpdateInput,
} from '../domain/schemas';
import type { Task, TaskStatus } from '../domain/types';
import { AppDataError, toAppDataError } from './errors';
import { getRequiredDb } from './firebase';
import { assertNoUndefined, mapTaskDoc } from './mappers';

export async function createTask(
  projectId: string,
  createdBy: string,
  input: TaskCreateInput,
  dbOverride?: Firestore,
  customTaskId?: string
): Promise<Task> {
  try {
    const validated = taskCreateSchema.parse(input);
    const targetDb = dbOverride ?? getRequiredDb();
    const tasksCol = collection(targetDb, 'projects', projectId, 'tasks');
    const taskRef = customTaskId
      ? doc(targetDb, 'projects', projectId, 'tasks', customTaskId)
      : doc(tasksCol);

    // Exact 15 keys required by firestore.rules taskKeys()
    const payload = assertNoUndefined({
      title: validated.title,
      description: validated.description,
      status: validated.status,
      priority: validated.priority,
      assigneeId: validated.assigneeId,
      dueDate: validated.dueDate,
      estimateHours: validated.estimateHours,
      createdBy,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      completedAt: validated.status === 'done' ? serverTimestamp() : null,
      archivedAt: null,
      archivedBy: null,
      rev: 1,
      schemaVersion: SCHEMA_VERSION,
    });

    await setDoc(taskRef, payload);

    const createdSnap = await getDoc(taskRef);
    if (!createdSnap.exists()) {
      const now = new Date();
      return {
        id: taskRef.id,
        title: validated.title,
        description: validated.description,
        status: validated.status,
        priority: validated.priority,
        assigneeId: validated.assigneeId,
        dueDate: validated.dueDate,
        estimateHours: validated.estimateHours,
        createdBy,
        createdAt: now,
        updatedAt: now,
        completedAt: validated.status === 'done' ? now : null,
        archivedAt: null,
        archivedBy: null,
        rev: 1,
        schemaVersion: SCHEMA_VERSION,
      };
    }
    return mapTaskDoc(createdSnap.id, createdSnap.data());
  } catch (error) {
    throw toAppDataError(error, 'Failed to create task.');
  }
}

export async function updateTask(
  projectId: string,
  taskId: string,
  input: TaskUpdateInput,
  dbOverride?: Firestore
): Promise<Task> {
  try {
    const validated = taskUpdateSchema.parse(input);
    const targetDb = dbOverride ?? getRequiredDb();
    const taskRef = doc(targetDb, 'projects', projectId, 'tasks', taskId);

    await runTransaction(targetDb, async (tx) => {
      const snap = await tx.get(taskRef);
      if (!snap.exists()) {
        throw new AppDataError('NOT_FOUND', 'Task not found.');
      }

      const currentData = snap.data();
      const currentRev =
        typeof currentData.rev === 'number' ? currentData.rev : 0;
      if (currentRev !== validated.rev) {
        throw new AppDataError(
          'CONFLICT_REV',
          `Task revision mismatch (expected ${validated.rev}, found ${currentRev}).`
        );
      }

      const nextRev = computeNextRev(currentRev);
      const oldStatus = currentData.status as TaskStatus;
      const oldCompletedAt = currentData.completedAt ?? null;

      const updateFields: Record<string, unknown> = {
        title: validated.title,
        description: validated.description,
        status: validated.status,
        priority: validated.priority,
        assigneeId: validated.assigneeId,
        dueDate: validated.dueDate,
        estimateHours: validated.estimateHours,
        updatedAt: serverTimestamp(),
        rev: nextRev,
      };

      // Matches validCompletedAtOnUpdate(oldS, newS, oldC, newC) in firestore.rules
      // while avoiding modifying completedAt on member non-done updates.
      if (validated.status === 'done' && oldStatus !== 'done') {
        updateFields.completedAt = serverTimestamp();
      } else if (validated.status !== 'done' && oldCompletedAt !== null) {
        updateFields.completedAt = null;
      }

      tx.update(taskRef, assertNoUndefined(updateFields));
    });

    const updatedSnap = await getDoc(taskRef);
    if (!updatedSnap.exists()) {
      throw new AppDataError('NOT_FOUND', 'Task not found after update.');
    }
    return mapTaskDoc(updatedSnap.id, updatedSnap.data());
  } catch (error) {
    throw toAppDataError(error, 'Failed to update task.');
  }
}

/**
 * Self-assigns an unassigned task (`only(['assigneeId', 'updatedAt', 'rev'])`).
 */
export async function claimTask(
  projectId: string,
  taskId: string,
  input: TaskSelfAssignInput,
  dbOverride?: Firestore
): Promise<Task> {
  try {
    const validated = taskSelfAssignSchema.parse(input);
    const targetDb = dbOverride ?? getRequiredDb();
    const taskRef = doc(targetDb, 'projects', projectId, 'tasks', taskId);

    await runTransaction(targetDb, async (tx) => {
      const snap = await tx.get(taskRef);
      if (!snap.exists()) {
        throw new AppDataError('NOT_FOUND', 'Task not found.');
      }

      const currentData = snap.data();
      const currentRev =
        typeof currentData.rev === 'number' ? currentData.rev : 0;
      if (currentRev !== validated.rev) {
        throw new AppDataError(
          'CONFLICT_REV',
          `Task revision mismatch (expected ${validated.rev}, found ${currentRev}).`
        );
      }

      const nextRev = computeNextRev(currentRev);
      const payload = assertNoUndefined({
        assigneeId: validated.assigneeId,
        updatedAt: serverTimestamp(),
        rev: nextRev,
      });

      tx.update(taskRef, payload);
    });

    const updatedSnap = await getDoc(taskRef);
    if (!updatedSnap.exists()) {
      throw new AppDataError('NOT_FOUND', 'Task not found after claim.');
    }
    return mapTaskDoc(updatedSnap.id, updatedSnap.data());
  } catch (error) {
    throw toAppDataError(error, 'Failed to claim task.');
  }
}

/**
 * Soft-deletes a task (`only(['archivedAt', 'archivedBy', 'updatedAt', 'rev'])`).
 * Hard deletion on tasks is strictly forbidden by firestore.rules.
 */
export async function softDeleteTask(
  projectId: string,
  taskId: string,
  archivedByUid: string,
  currentRev: number,
  dbOverride?: Firestore
): Promise<Task> {
  try {
    const validated = taskArchiveToggleSchema.parse({
      archived: true,
      rev: currentRev,
    });
    const targetDb = dbOverride ?? getRequiredDb();
    const taskRef = doc(targetDb, 'projects', projectId, 'tasks', taskId);

    await runTransaction(targetDb, async (tx) => {
      const snap = await tx.get(taskRef);
      if (!snap.exists()) {
        throw new AppDataError('NOT_FOUND', 'Task not found.');
      }

      const currentData = snap.data();
      const existingRev =
        typeof currentData.rev === 'number' ? currentData.rev : 0;
      if (existingRev !== validated.rev) {
        throw new AppDataError(
          'CONFLICT_REV',
          `Task revision mismatch (expected ${validated.rev}, found ${existingRev}).`
        );
      }

      const nextRev = computeNextRev(existingRev);
      const payload = assertNoUndefined({
        archivedAt: serverTimestamp(),
        archivedBy: archivedByUid,
        updatedAt: serverTimestamp(),
        rev: nextRev,
      });

      tx.update(taskRef, payload);
    });

    const updatedSnap = await getDoc(taskRef);
    if (!updatedSnap.exists()) {
      throw new AppDataError('NOT_FOUND', 'Task not found after archiving.');
    }
    return mapTaskDoc(updatedSnap.id, updatedSnap.data());
  } catch (error) {
    throw toAppDataError(error, 'Failed to archive task.');
  }
}

/**
 * Restores a soft-deleted task (`only(['archivedAt', 'archivedBy', 'updatedAt', 'rev'])`).
 */
export async function restoreTask(
  projectId: string,
  taskId: string,
  currentRev: number,
  dbOverride?: Firestore
): Promise<Task> {
  try {
    const validated = taskArchiveToggleSchema.parse({
      archived: false,
      rev: currentRev,
    });
    const targetDb = dbOverride ?? getRequiredDb();
    const taskRef = doc(targetDb, 'projects', projectId, 'tasks', taskId);

    await runTransaction(targetDb, async (tx) => {
      const snap = await tx.get(taskRef);
      if (!snap.exists()) {
        throw new AppDataError('NOT_FOUND', 'Task not found.');
      }

      const currentData = snap.data();
      const existingRev =
        typeof currentData.rev === 'number' ? currentData.rev : 0;
      if (existingRev !== validated.rev) {
        throw new AppDataError(
          'CONFLICT_REV',
          `Task revision mismatch (expected ${validated.rev}, found ${existingRev}).`
        );
      }

      const nextRev = computeNextRev(existingRev);
      const payload = assertNoUndefined({
        archivedAt: null,
        archivedBy: null,
        updatedAt: serverTimestamp(),
        rev: nextRev,
      });

      tx.update(taskRef, payload);
    });

    const updatedSnap = await getDoc(taskRef);
    if (!updatedSnap.exists()) {
      throw new AppDataError('NOT_FOUND', 'Task not found after restore.');
    }
    return mapTaskDoc(updatedSnap.id, updatedSnap.data());
  } catch (error) {
    throw toAppDataError(error, 'Failed to restore task.');
  }
}

export async function getTask(
  projectId: string,
  taskId: string,
  dbOverride?: Firestore
): Promise<Task | null> {
  try {
    const targetDb = dbOverride ?? getRequiredDb();
    const taskRef = doc(targetDb, 'projects', projectId, 'tasks', taskId);
    const snap = await getDoc(taskRef);
    if (!snap.exists()) {
      return null;
    }
    return mapTaskDoc(snap.id, snap.data());
  } catch (error) {
    throw toAppDataError(error, 'Failed to fetch task.');
  }
}

export interface TaskQueryOptions {
  includeArchived?: boolean;
  status?: TaskStatus;
  orderByCompletedAtDesc?: boolean;
}

function buildTaskQueryConstraints(
  options?: TaskQueryOptions
): QueryConstraint[] {
  const constraints: QueryConstraint[] = [];

  if (!options?.includeArchived) {
    constraints.push(where('archivedAt', '==', null));
  }

  if (options?.status) {
    constraints.push(where('status', '==', options.status));
    if (options.orderByCompletedAtDesc) {
      constraints.push(orderBy('completedAt', 'desc'));
    }
  } else if (!options?.includeArchived) {
    constraints.push(orderBy('status', 'asc'));
  }

  return constraints;
}

export async function listProjectTasks(
  projectId: string,
  options?: TaskQueryOptions,
  dbOverride?: Firestore
): Promise<Task[]> {
  try {
    const targetDb = dbOverride ?? getRequiredDb();
    const tasksCol = collection(targetDb, 'projects', projectId, 'tasks');
    const constraints = buildTaskQueryConstraints(options);
    const tasksQuery =
      constraints.length > 0 ? query(tasksCol, ...constraints) : tasksCol;

    const snaps = await getDocs(tasksQuery);
    return snaps.docs.map((docSnap) =>
      mapTaskDoc(docSnap.id, docSnap.data())
    );
  } catch (error) {
    throw toAppDataError(error, 'Failed to list project tasks.');
  }
}

export function subscribeProjectTasks(
  projectId: string,
  onNext: (tasks: Task[]) => void,
  onError?: (error: AppDataError) => void,
  options?: TaskQueryOptions,
  dbOverride?: Firestore
): Unsubscribe {
  const targetDb = dbOverride ?? getRequiredDb();
  const tasksCol = collection(targetDb, 'projects', projectId, 'tasks');
  const constraints = buildTaskQueryConstraints(options);
  const tasksQuery =
    constraints.length > 0 ? query(tasksCol, ...constraints) : tasksCol;

  return onSnapshot(
    tasksQuery,
    (snaps) => {
      try {
        const tasks = snaps.docs.map((docSnap) =>
          mapTaskDoc(docSnap.id, docSnap.data())
        );
        onNext(tasks);
      } catch (err) {
        onError?.(toAppDataError(err, 'Failed to parse tasks snapshot.'));
      }
    },
    (err) => {
      onError?.(toAppDataError(err, 'Failed to subscribe to project tasks.'));
    }
  );
}
