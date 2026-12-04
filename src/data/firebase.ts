import { getApp, getApps, initializeApp, type FirebaseOptions } from 'firebase/app';
import { connectAuthEmulator, getAuth, type Auth } from 'firebase/auth';
import {
  connectFirestoreEmulator,
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  type Firestore,
} from 'firebase/firestore';
import { z } from 'zod';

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

let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;
let emulatorsConnected = false;

function connectEmulatorsOnce(
  targetAuth: Auth,
  targetDb: Firestore,
): void {
  if (emulatorsConnected) {
    return;
  }
  connectAuthEmulator(targetAuth, 'http://127.0.0.1:9099', {
    disableWarnings: true,
  });
  connectFirestoreEmulator(targetDb, '127.0.0.1', 8080);
  emulatorsConnected = true;
}

if (parsedFirebaseConfig.success) {
  const config: FirebaseOptions = parsedFirebaseConfig.data;
  const app = getApps().length > 0 ? getApp() : initializeApp(config);

  authInstance = getAuth(app);

  try {
    dbInstance = initializeFirestore(app, {
      localCache: memoryLocalCache(),
    });
  } catch {
    dbInstance = getFirestore(app);
  }

  if (useEmulators) {
    connectEmulatorsOnce(authInstance, dbInstance);
  }
}

export const auth: Auth | null = authInstance;
export const db: Firestore | null = dbInstance;
