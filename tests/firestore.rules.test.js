import fs from 'node:fs';
import path from 'node:path';
import { before, beforeEach, after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, collection } from 'firebase/firestore';

const appDirectory = path.dirname(fileURLToPath(import.meta.url));
const rules = fs.readFileSync(path.resolve(appDirectory, '../../firestore.rules'), 'utf8');

let testEnv;

const userA = { uid: 'user-a', email: 'user-a@example.com' };
const userB = { uid: 'user-b', email: 'user-b@example.com' };
const admin = { uid: 'admin-a', email: 'admin@example.com' };

const validUser = (user) => ({
  name: user.uid,
  email: user.email,
  gender: 'other',
  age: 30,
  height: { value: 170, unit: 'cm' },
  weight: { value: 70, unit: 'kg' },
});

const validCustomFood = (ownerId) => ({
  ownerId,
  name: 'Test food',
  category: 'Other',
  calories: 100,
  protein: 10,
  carbs: 10,
  fats: 2,
});

const seed = async (documents) => {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await Promise.all(
      documents.map(({ path: documentPath, data }) => setDoc(doc(db, documentPath), data))
    );
  });
};

const authenticatedDb = (user) =>
  testEnv.authenticatedContext(user.uid, { email: user.email }).firestore();

before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: 'demo-gym-rules-tests',
    firestore: { rules },
  });
});

beforeEach(async () => {
  await testEnv.clearFirestore();
});

after(async () => {
  await testEnv.cleanup();
});

describe('private user data', () => {
  test('users cannot read another user private data', async () => {
    await seed([
      { path: `users/${userA.uid}`, data: validUser(userA) },
      { path: `users/${userB.uid}`, data: validUser(userB) },
    ]);

    const userADb = authenticatedDb(userA);
    await assertSucceeds(getDoc(doc(userADb, `users/${userA.uid}`)));
    await assertFails(getDoc(doc(userADb, `users/${userB.uid}`)));
  });
});

describe('notifications', () => {
  test('users cannot target another user or broadcast', async () => {
    const userADb = authenticatedDb(userA);
    const notifications = collection(userADb, 'notifications');

    await assertFails(
      setDoc(doc(notifications), {
        title: 'Targeted',
        message: 'Should fail',
        type: 'test',
        recipientUserId: userB.uid,
        recipientEmail: userA.email,
        recipientRole: 'member',
      })
    );
    await assertFails(
      setDoc(doc(notifications), {
        title: 'Broadcast',
        message: 'Should fail',
        type: 'test',
        recipientRole: 'all',
      })
    );
  });

  test('admins can create member-specific and broadcast notifications', async () => {
    await seed([{ path: `adminUsers/${admin.uid}`, data: { uid: admin.uid } }]);
    const adminDb = authenticatedDb(admin);
    const notifications = collection(adminDb, 'notifications');

    await assertSucceeds(
      setDoc(doc(notifications), {
        title: 'Member alert',
        message: 'Valid admin notification',
        type: 'test',
        recipientUserId: userB.uid,
        recipientRole: 'member',
      })
    );
    await assertSucceeds(
      setDoc(doc(notifications), {
        title: 'Broadcast',
        message: 'Valid admin broadcast',
        type: 'test',
        recipientRole: 'all',
      })
    );
  });
});

describe('custom foods', () => {
  test('users cannot change ownerId or access another user foods', async () => {
    await seed([
      { path: `customFoods/food-a`, data: validCustomFood(userA.uid) },
      { path: `customFoods/food-b`, data: validCustomFood(userB.uid) },
    ]);
    const userADb = authenticatedDb(userA);

    await assertFails(
      updateDoc(doc(userADb, 'customFoods/food-a'), { ownerId: userB.uid })
    );
    await assertFails(getDoc(doc(userADb, 'customFoods/food-b')));
    await assertFails(
      updateDoc(doc(userADb, 'customFoods/food-b'), { name: 'Unauthorized' })
    );
    await assertFails(deleteDoc(doc(userADb, 'customFoods/food-b')));
  });

  test('users can manage their own custom foods', async () => {
    const userADb = authenticatedDb(userA);
    const food = doc(userADb, 'customFoods/food-a');

    await assertSucceeds(setDoc(food, validCustomFood(userA.uid)));
    await assertSucceeds(updateDoc(food, { name: 'Updated food' }));
    await assertSucceeds(getDoc(food));
    await assertSucceeds(deleteDoc(food));
  });
});

test('admins retain access to admin-managed collections', async () => {
  await seed([
    { path: `adminUsers/${admin.uid}`, data: { uid: admin.uid } },
    { path: 'clients/client-a', data: { name: 'Client A', ownerId: userA.uid, status: 'active' } },
  ]);
  const adminDb = authenticatedDb(admin);

  await assertSucceeds(
    setDoc(doc(adminDb, 'clients/client-b'), { name: 'Client B', ownerId: userA.uid })
  );
  await assertSucceeds(
    setDoc(doc(adminDb, 'membership/membership-a'), { clientId: 'client-a' })
  );
  await assertSucceeds(
    setDoc(doc(adminDb, 'gymLogs/log-a'), {
      clientId: 'client-a',
      memberName: 'Client A',
      date: '2026-01-01',
    })
  );
  await assertSucceeds(getDoc(doc(adminDb, 'clients/client-a')));
  await assertSucceeds(getDoc(doc(adminDb, 'membership/membership-a')));
  await assertSucceeds(getDoc(doc(adminDb, 'gymLogs/log-a')));
});

describe('attendance lifecycle', () => {
  test('admins cannot create attendance for archived or missing clients', async () => {
    await seed([
      { path: `adminUsers/${admin.uid}`, data: { uid: admin.uid } },
      { path: 'clients/archived-client', data: { name: 'Archived', status: 'archived' } },
    ]);
    const adminDb = authenticatedDb(admin);

    await assertFails(
      setDoc(doc(adminDb, 'gymLogs/archived-log'), {
        clientId: 'archived-client',
        memberName: 'Archived',
        date: '2026-01-01',
      })
    );
    await assertFails(
      setDoc(doc(adminDb, 'gymLogs/missing-log'), {
        clientId: 'missing-client',
        memberName: 'Missing',
        date: '2026-01-01',
      })
    );
  });

  test('historical attendance remains readable, including legacy records', async () => {
    await seed([
      { path: `adminUsers/${admin.uid}`, data: { uid: admin.uid } },
      { path: 'gymLogs/legacy-log', data: { memberName: 'Legacy', date: '2025-01-01' } },
      { path: 'gymLogs/void-log', data: { clientId: 'old-client', status: 'void', date: '2025-01-02' } },
    ]);
    const adminDb = authenticatedDb(admin);

    await assertSucceeds(getDoc(doc(adminDb, 'gymLogs/legacy-log')));
    await assertSucceeds(getDoc(doc(adminDb, 'gymLogs/void-log')));
  });
});
