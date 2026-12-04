import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type Auth,
  type Unsubscribe,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Firestore,
} from 'firebase/firestore';
import { DISPLAY_NAME_MAX, PHOTO_URL_MAX } from '../domain/constants';
import {
  userProfileInputSchema,
  type UserProfileInput,
} from '../domain/schemas';
import type { UserProfile } from '../domain/types';
import { AppDataError, toAppDataError } from './errors';
import { getRequiredAuth, getRequiredDb } from './firebase';
import { assertNoUndefined, mapUserProfileDoc } from './mappers';

export interface AuthUserSummary {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  displayName: string;
  photoURL: string | null;
}

function normalizeDisplayName(rawName: string | null, email: string | null): string {
  const candidate = (rawName ?? email?.split('@')[0] ?? 'User').trim();
  const nonEmpty = candidate.length > 0 ? candidate : 'User';
  return nonEmpty.slice(0, DISPLAY_NAME_MAX);
}

function normalizePhotoUrl(rawUrl: string | null): string | null {
  if (!rawUrl) {
    return null;
  }
  const trimmed = rawUrl.trim();
  if (trimmed.length === 0 || trimmed.length > PHOTO_URL_MAX) {
    return null;
  }
  return trimmed;
}

export function mapFirebaseUser(user: User): AuthUserSummary {
  return {
    uid: user.uid,
    email: user.email,
    emailVerified: user.emailVerified,
    displayName: normalizeDisplayName(user.displayName, user.email),
    photoURL: normalizePhotoUrl(user.photoURL),
  };
}

export async function upsertUserProfile(
  uid: string,
  input: UserProfileInput,
  dbOverride?: Firestore
): Promise<UserProfile> {
  try {
    const validated = userProfileInputSchema.parse(input);
    const targetDb = dbOverride ?? getRequiredDb();
    const userRef = doc(targetDb, 'users', uid);
    const existingSnap = await getDoc(userRef);

    if (!existingSnap.exists()) {
      const createPayload = assertNoUndefined({
        displayName: validated.displayName,
        photoURL: validated.photoURL,
        createdAt: serverTimestamp(),
      });
      await setDoc(userRef, createPayload);
    } else {
      const updatePayload = assertNoUndefined({
        displayName: validated.displayName,
        photoURL: validated.photoURL,
      });
      await updateDoc(userRef, updatePayload);
    }

    const updatedSnap = await getDoc(userRef);
    if (!updatedSnap.exists()) {
      return {
        uid,
        displayName: validated.displayName,
        photoURL: validated.photoURL,
        createdAt: new Date(),
      };
    }
    return mapUserProfileDoc(updatedSnap.id, updatedSnap.data());
  } catch (error) {
    throw toAppDataError(error, 'Failed to upsert user profile.');
  }
}

export async function getUserProfile(
  uid: string,
  dbOverride?: Firestore
): Promise<UserProfile | null> {
  try {
    const targetDb = dbOverride ?? getRequiredDb();
    const userRef = doc(targetDb, 'users', uid);
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      return null;
    }
    return mapUserProfileDoc(snap.id, snap.data());
  } catch (error) {
    throw toAppDataError(error, 'Failed to load user profile.');
  }
}

export async function sendVerificationEmail(
  authOverride?: Auth
): Promise<void> {
  try {
    const targetAuth = authOverride ?? getRequiredAuth();
    const currentUser = targetAuth.currentUser;
    if (!currentUser) {
      throw new AppDataError(
        'UNAUTHENTICATED',
        'No authenticated user available to send verification email.'
      );
    }
    if (currentUser.emailVerified) {
      return;
    }
    await sendEmailVerification(currentUser);
  } catch (error) {
    throw toAppDataError(error, 'Failed to send verification email.');
  }
}

export async function reloadCurrentUser(
  authOverride?: Auth,
  dbOverride?: Firestore
): Promise<AuthUserSummary | null> {
  try {
    const targetAuth = authOverride ?? getRequiredAuth();
    const currentUser = targetAuth.currentUser;
    if (!currentUser) {
      return null;
    }

    await reload(currentUser);
    await currentUser.getIdToken(true);

    const refreshedUser = targetAuth.currentUser ?? currentUser;
    const summary = mapFirebaseUser(refreshedUser);

    if (summary.emailVerified) {
      await upsertUserProfile(
        summary.uid,
        {
          displayName: summary.displayName,
          photoURL: summary.photoURL,
        },
        dbOverride
      );
    }

    return summary;
  } catch (error) {
    throw toAppDataError(error, 'Failed to reload current user state.');
  }
}

export async function signInWithGoogle(
  authOverride?: Auth,
  dbOverride?: Firestore
): Promise<AuthUserSummary> {
  try {
    const targetAuth = authOverride ?? getRequiredAuth();
    const provider = new GoogleAuthProvider();
    const credential = await signInWithPopup(targetAuth, provider);
    const summary = mapFirebaseUser(credential.user);

    if (credential.user.emailVerified) {
      await upsertUserProfile(
        summary.uid,
        {
          displayName: summary.displayName,
          photoURL: summary.photoURL,
        },
        dbOverride
      );
    }

    return summary;
  } catch (error) {
    throw toAppDataError(error, 'Google sign-in failed.');
  }
}

export async function signInWithEmail(
  email: string,
  password: string,
  authOverride?: Auth,
  dbOverride?: Firestore
): Promise<AuthUserSummary> {
  try {
    const targetAuth = authOverride ?? getRequiredAuth();
    const credential = await signInWithEmailAndPassword(
      targetAuth,
      email.trim(),
      password
    );
    const summary = mapFirebaseUser(credential.user);

    if (credential.user.emailVerified) {
      await upsertUserProfile(
        summary.uid,
        {
          displayName: summary.displayName,
          photoURL: summary.photoURL,
        },
        dbOverride
      );
    }

    return summary;
  } catch (error) {
    throw toAppDataError(error, 'Email sign-in failed.');
  }
}

export async function signUpWithEmail(
  params: {
    email: string;
    password: string;
    displayName: string;
    photoURL?: string | null;
  },
  authOverride?: Auth,
  dbOverride?: Firestore
): Promise<AuthUserSummary> {
  try {
    const validatedProfile = userProfileInputSchema.parse({
      displayName: params.displayName.trim(),
      photoURL: params.photoURL ?? null,
    });
    const targetAuth = authOverride ?? getRequiredAuth();
    const credential = await createUserWithEmailAndPassword(
      targetAuth,
      params.email.trim(),
      params.password
    );

    await updateProfile(credential.user, {
      displayName: validatedProfile.displayName,
      photoURL: validatedProfile.photoURL,
    });

    if (!credential.user.emailVerified) {
      await sendEmailVerification(credential.user).catch(() => {
        // Fail-safe: do not block account creation if verification email dispatch fails
      });
    }

    const summary = mapFirebaseUser(credential.user);

    if (credential.user.emailVerified) {
      await upsertUserProfile(
        summary.uid,
        {
          displayName: validatedProfile.displayName,
          photoURL: validatedProfile.photoURL,
        },
        dbOverride
      );
    }

    return {
      ...summary,
      displayName: validatedProfile.displayName,
      photoURL: validatedProfile.photoURL,
    };
  } catch (error) {
    throw toAppDataError(error, 'Account creation failed.');
  }
}

export async function signOutUser(authOverride?: Auth): Promise<void> {
  try {
    const targetAuth = authOverride ?? getRequiredAuth();
    await signOut(targetAuth);
  } catch (error) {
    throw toAppDataError(error, 'Sign-out failed.');
  }
}

export function onAuthChange(
  callback: (user: AuthUserSummary | null) => void,
  onError?: (error: AppDataError) => void,
  authOverride?: Auth
): Unsubscribe {
  const targetAuth = authOverride ?? getRequiredAuth();
  return onAuthStateChanged(
    targetAuth,
    (user) => {
      callback(user ? mapFirebaseUser(user) : null);
    },
    (error) => {
      if (onError) {
        onError(toAppDataError(error, 'Authentication state listener failed.'));
      }
    }
  );
}
