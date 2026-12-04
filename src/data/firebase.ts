import {
  getApp,
  getApps,
  initializeApp,
  type FirebaseApp,
  type FirebaseOptions,
} from 'firebase/app';
import { connectAuthEmulator, getAuth, type Auth } from 'firebase/auth';
import {
  connectFirestoreEmulator,
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  type Firestore,
} from 'firebase/firestore';
import { z } from 'zod';
import { AppDataError } from './errors';

const nonEmptyEnvVar = z.string().trim().min(1);

const firebaseConfigSchema = z.object({
  apiKey: nonEmptyEnvVar,
  authDomain: nonEmptyEnvVar,
  projectId: nonEmptyEnvVar,
  appId: nonEmptyEnvVar,
});

const parsedFirebaseConfig = firebaseConfigSchema.safeParse({
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
});

export const isFirebaseConfigured: boolean = parsedFirebaseConfig.success;
export const useEmulators: boolean =
  import.meta.env.VITE_USE_EMULATORS === 'true';

const EMULATOR_AUTH_PORT = 9099;
const EMULATOR_FIRESTORE_PORT = 8080;

interface GlobalEmulatorFlag {
  __PROJECTFLOW_EMULATORS_CONNECTED__?: boolean;
}

const globalWithFlag = globalThis as unknown as GlobalEmulatorFlag;

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;
let emulatorsConnected = Boolean(
  globalWithFlag.__PROJECTFLOW_EMULATORS_CONNECTED__
);

function connectEmulatorsOnce(targetAuth: Auth, targetDb: Firestore): void {
  if (emulatorsConnected || globalWithFlag.__PROJECTFLOW_EMULATORS_CONNECTED__) {
    return;
  }
  connectAuthEmulator(targetAuth, `http://127.0.0.1:${EMULATOR_AUTH_PORT}`, {
    disableWarnings: true,
  });
  connectFirestoreEmulator(targetDb, '127.0.0.1', EMULATOR_FIRESTORE_PORT);
  emulatorsConnected = true;
  globalWithFlag.__PROJECTFLOW_EMULATORS_CONNECTED__ = true;
}

if (parsedFirebaseConfig.success) {
  const config: FirebaseOptions = parsedFirebaseConfig.data;
  appInstance = getApps().length > 0 ? getApp() : initializeApp(config);

  authInstance = getAuth(appInstance);

  try {
    dbInstance = initializeFirestore(appInstance, {
      localCache: memoryLocalCache(),
    });
  } catch {
    dbInstance = getFirestore(appInstance);
  }

  if (useEmulators) {
    connectEmulatorsOnce(authInstance, dbInstance);
  }
}

export const app: FirebaseApp | null = appInstance;
export const auth: Auth | null = authInstance;
export const db: Firestore | null = dbInstance;

export function getRequiredAuth(): Auth {
  if (!auth) {
    throw new AppDataError(
      'FIREBASE_NOT_CONFIGURED',
      'Firebase Auth is not configured. Check VITE_FIREBASE_* environment variables.'
    );
  }
  return auth;
}

export function getRequiredDb(): Firestore {
  if (!db) {
    throw new AppDataError(
      'FIREBASE_NOT_CONFIGURED',
      'Firestore is not configured. Check VITE_FIREBASE_* environment variables.'
    );
  }
  return db;
}
