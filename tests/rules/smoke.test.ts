import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestContext,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  type Firestore,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

const toModularDb = (ctx: RulesTestContext): Firestore =>
  ctx.firestore() as unknown as Firestore;

let testEnv: RulesTestEnvironment;

beforeAll(async () => {
  const rulesPath = resolve(process.cwd(), 'firestore.rules');
  const rules = readFileSync(rulesPath, 'utf8');

  testEnv = await initializeTestEnvironment({
    projectId: 'demo-projectflow-smoke',
    firestore: {
      rules,
      host: '127.0.0.1',
      port: 8080,
    },
  });
});

beforeEach(async () => {
  await testEnv.clearFirestore();
});

afterAll(async () => {
  await testEnv.cleanup();
});

describe('Firestore Security Rules smoke test', () => {
  it('denies unauthenticated getDoc on /projects/p1', async () => {
    const db = toModularDb(testEnv.unauthenticatedContext());
    await assertFails(getDoc(doc(db, 'projects', 'p1')));
  });

  it('denies authenticated user without verified email creating /users/u1', async () => {
    const db = toModularDb(
      testEnv.authenticatedContext('u1', { email_verified: false }),
    );
    await assertFails(
      setDoc(doc(db, 'users', 'u1'), {
        displayName: 'Alice',
        photoURL: null,
        createdAt: serverTimestamp(),
      }),
    );
  });

  it('allows authenticated user with verified email creating /users/u1', async () => {
    const db = toModularDb(
      testEnv.authenticatedContext('u1', { email_verified: true }),
    );
    await assertSucceeds(
      setDoc(doc(db, 'users', 'u1'), {
        displayName: 'Alice',
        photoURL: null,
        createdAt: serverTimestamp(),
      }),
    );
  });
});
