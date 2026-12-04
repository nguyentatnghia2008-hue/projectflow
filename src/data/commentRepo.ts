import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Firestore,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  commentCreateSchema,
  commentUpdateSchema,
  type CommentCreateInput,
  type CommentUpdateInput,
} from '../domain/schemas';
import type { TaskComment } from '../domain/types';
import { AppDataError, toAppDataError } from './errors';
import { getRequiredDb } from './firebase';
import { assertNoUndefined, mapTaskCommentDoc } from './mappers';

export async function createComment(
  projectId: string,
  taskId: string,
  authorId: string,
  input: CommentCreateInput,
  dbOverride?: Firestore,
  customCommentId?: string
): Promise<TaskComment> {
  try {
    const validated = commentCreateSchema.parse(input);
    const targetDb = dbOverride ?? getRequiredDb();
    const commentsCol = collection(
      targetDb,
      'projects',
      projectId,
      'tasks',
      taskId,
      'comments'
    );
    const commentRef = customCommentId
      ? doc(
          targetDb,
          'projects',
          projectId,
          'tasks',
          taskId,
          'comments',
          customCommentId
        )
      : doc(commentsCol);

    // Exact 4 keys required by firestore.rules commentKeys()
    const payload = assertNoUndefined({
      authorId,
      body: validated.body,
      createdAt: serverTimestamp(),
      editedAt: null,
    });

    await setDoc(commentRef, payload);

    const createdSnap = await getDoc(commentRef);
    if (!createdSnap.exists()) {
      return {
        id: commentRef.id,
        authorId,
        body: validated.body,
        createdAt: new Date(),
        editedAt: null,
      };
    }
    return mapTaskCommentDoc(createdSnap.id, createdSnap.data());
  } catch (error) {
    throw toAppDataError(error, 'Failed to create comment.');
  }
}

export async function updateComment(
  projectId: string,
  taskId: string,
  commentId: string,
  input: CommentUpdateInput,
  dbOverride?: Firestore
): Promise<TaskComment> {
  try {
    const validated = commentUpdateSchema.parse(input);
    const targetDb = dbOverride ?? getRequiredDb();
    const commentRef = doc(
      targetDb,
      'projects',
      projectId,
      'tasks',
      taskId,
      'comments',
      commentId
    );

    // Exact 2 modified keys allowed by firestore.rules: only(['body', 'editedAt'])
    const payload = assertNoUndefined({
      body: validated.body,
      editedAt: serverTimestamp(),
    });

    await updateDoc(commentRef, payload);

    const updatedSnap = await getDoc(commentRef);
    if (!updatedSnap.exists()) {
      throw new AppDataError('NOT_FOUND', 'Comment not found after update.');
    }
    return mapTaskCommentDoc(updatedSnap.id, updatedSnap.data());
  } catch (error) {
    throw toAppDataError(error, 'Failed to update comment.');
  }
}

export async function deleteComment(
  projectId: string,
  taskId: string,
  commentId: string,
  dbOverride?: Firestore
): Promise<void> {
  try {
    const targetDb = dbOverride ?? getRequiredDb();
    const commentRef = doc(
      targetDb,
      'projects',
      projectId,
      'tasks',
      taskId,
      'comments',
      commentId
    );
    await deleteDoc(commentRef);
  } catch (error) {
    throw toAppDataError(error, 'Failed to delete comment.');
  }
}

export async function listTaskComments(
  projectId: string,
  taskId: string,
  dbOverride?: Firestore
): Promise<TaskComment[]> {
  try {
    const targetDb = dbOverride ?? getRequiredDb();
    const commentsCol = collection(
      targetDb,
      'projects',
      projectId,
      'tasks',
      taskId,
      'comments'
    );
    const commentsQuery = query(commentsCol, orderBy('createdAt', 'asc'));
    const snaps = await getDocs(commentsQuery);
    return snaps.docs.map((docSnap) =>
      mapTaskCommentDoc(docSnap.id, docSnap.data())
    );
  } catch (error) {
    throw toAppDataError(error, 'Failed to list task comments.');
  }
}

export function subscribeTaskComments(
  projectId: string,
  taskId: string,
  onNext: (comments: TaskComment[]) => void,
  onError?: (error: AppDataError) => void,
  dbOverride?: Firestore
): Unsubscribe {
  const targetDb = dbOverride ?? getRequiredDb();
  const commentsCol = collection(
    targetDb,
    'projects',
    projectId,
    'tasks',
    taskId,
    'comments'
  );
  const commentsQuery = query(commentsCol, orderBy('createdAt', 'asc'));

  return onSnapshot(
    commentsQuery,
    (snaps) => {
      try {
        const comments = snaps.docs.map((docSnap) =>
          mapTaskCommentDoc(docSnap.id, docSnap.data())
        );
        onNext(comments);
      } catch (err) {
        onError?.(
          toAppDataError(err, 'Failed to parse task comments snapshot.')
        );
      }
    },
    (err) => {
      onError?.(
        toAppDataError(err, 'Failed to subscribe to task comments.')
      );
    }
  );
}
