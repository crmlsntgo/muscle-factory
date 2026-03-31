import {
  doc,
  setDoc,
  getDoc,
  getDocs,
  addDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  where,
  orderBy,
  limit,
  serverTimestamp,
  writeBatch,
  Timestamp,
} from 'firebase/firestore';
import { db } from './firebase';

const normalizeEmail = (email) => {
  if (typeof email !== 'string') return null;
  const trimmed = email.trim().toLowerCase();
  return trimmed || null;
};

const NOTIFICATION_FALLBACK_KEY = 'fit_notifications_fallback';

const readFallbackNotifications = () => {
  if (typeof window === 'undefined') return [];

  try {
    const raw = localStorage.getItem(NOTIFICATION_FALLBACK_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
};

const writeFallbackNotifications = (rows) => {
  if (typeof window === 'undefined') return;

  try {
    localStorage.setItem(NOTIFICATION_FALLBACK_KEY, JSON.stringify(rows));
  } catch {
    // Ignore fallback persistence errors.
  }
};

const createFallbackNotification = (data) => {
  const rows = readFallbackNotifications();
  const nowIso = new Date().toISOString();
  const entry = {
    id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    type: data.type || 'general',
    title: data.title || 'Notification',
    message: data.message || '',
    read: !!data.read,
    recipientRole: data.recipientRole || null,
    recipientUserId: data.recipientUserId || null,
    recipientEmail: normalizeEmail(data.recipientEmail),
    uniqueKey: data.uniqueKey || null,
    metadata: data.metadata || null,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  rows.unshift(entry);
  writeFallbackNotifications(rows);
  return entry.id;
};

const getTimestampMs = (value) => {
  if (!value) return 0;
  if (typeof value === 'number') return value;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  if (value instanceof Date) return value.getTime();
  if (typeof value.toMillis === 'function') return value.toMillis();

  const seconds = value.seconds ?? 0;
  const nanoseconds = value.nanoseconds ?? 0;
  return seconds * 1000 + Math.floor(nanoseconds / 1_000_000);
};

// ─── Users ──────────────────────────────────────────────
export const createUserClient = async (uid, data) => {
  await setDoc(doc(db, 'users', uid), {
    ...data,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
};

export const getUserClient = async (uid) => {
  const snap = await getDoc(doc(db, 'users', uid));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
};

export const updateUserClient = async (uid, data) => {
  await setDoc(
    doc(db, 'users', uid),
    {
      ...data,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
};

const doesEmailExistInCollection = async (collectionName, email) => {
  const q = query(collection(db, collectionName), where('email', '==', email), limit(1));
  const snap = await getDocs(q);
  return !snap.empty;
};

export const doesAccountEmailExist = async (email) => {
  const normalizedEmail = normalizeEmail(email);
  if (!normalizedEmail) return false;

  try {
    if (await doesEmailExistInCollection('users', normalizedEmail)) return true;
  } catch (err) {
    console.warn('Unable to verify users collection email lookup.', err);
  }

  // Fallback lookups for environments where /users reads are restricted for admin clients.
  try {
    if (await doesEmailExistInCollection('clients', normalizedEmail)) return true;
  } catch {
    // Ignore fallback lookup errors.
  }

  try {
    if (await doesEmailExistInCollection('adminUsers', normalizedEmail)) return true;
  } catch {
    // Ignore fallback lookup errors.
  }

  return false;
};

// ─── User Goals ─────────────────────────────────────────
export const setUserGoal = async (uid, data) => {
  await setDoc(doc(db, 'userGoals', uid), {
    ...data,
    startDate: serverTimestamp(),
  });
};

export const getUserGoal = async (uid) => {
  const snap = await getDoc(doc(db, 'userGoals', uid));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
};

// ─── Calculations (history) ─────────────────────────────
export const saveCalculation = async (data) => {
  const ref = await addDoc(collection(db, 'calculations'), {
    ...data,
    createdAt: serverTimestamp(),
  });
  return ref.id;
};

export const getCalculations = async (uid, maxResults = 30) => {
  const q = query(
    collection(db, 'calculations'),
    where('userId', '==', uid),
    orderBy('createdAt', 'desc'),
    limit(maxResults)
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
};

export const deleteCalculation = async (docId) => {
  await deleteDoc(doc(db, 'calculations', docId));
};

// ─── Progress ───────────────────────────────────────────
export const addProgressEntry = async (data) => {
  const ref = await addDoc(collection(db, 'progress'), {
    ...data,
    createdAt: serverTimestamp(),
  });
  return ref.id;
};

export const getProgressEntries = async (uid, maxResults = 90) => {
  const q = query(
    collection(db, 'progress'),
    where('userId', '==', uid),
    orderBy('date', 'desc'),
    limit(maxResults)
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
};

export const deleteProgressEntry = async (docId) => {
  await deleteDoc(doc(db, 'progress', docId));
};

// ─── Nutrition Logs ─────────────────────────────────────
export const saveNutritionLog = async (data) => {
  const ref = await addDoc(collection(db, 'nutritionLogs'), {
    ...data,
    createdAt: serverTimestamp(),
  });
  return ref.id;
};

export const getNutritionLogs = async (uid, maxResults = 30) => {
  const q = query(
    collection(db, 'nutritionLogs'),
    where('userId', '==', uid),
    orderBy('date', 'desc'),
    limit(maxResults)
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
};

export const deleteNutritionLog = async (docId) => {
  await deleteDoc(doc(db, 'nutritionLogs', docId));
};

export const clearNutritionLogs = async (uid) => {
  if (!uid) return 0;

  const q = query(collection(db, 'nutritionLogs'), where('userId', '==', uid));
  const snap = await getDocs(q);
  if (snap.empty) return 0;

  const docs = snap.docs;
  let clearedCount = 0;

  for (let i = 0; i < docs.length; i += 450) {
    const chunk = docs.slice(i, i + 450);
    const batch = writeBatch(db);

    chunk.forEach((entry) => {
      batch.delete(entry.ref);
    });

    await batch.commit();
    clearedCount += chunk.length;
  }

  return clearedCount;
};

// ─── Clients ────────────────────────────────────────────
export const createClient = async (ownerId, data) => {
  const ref = await addDoc(collection(db, 'clients'), {
    ...data,
    ownerId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return ref.id;
};

export const getClients = async (ownerId) => {
  const q = query(
    collection(db, 'clients'),
    where('ownerId', '==', ownerId),
    orderBy('createdAt', 'desc')
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
};

export const getClient = async (docId) => {
  const snap = await getDoc(doc(db, 'clients', docId));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
};

export const updateClient = async (docId, data) => {
  await updateDoc(doc(db, 'clients', docId), {
    ...data,
    updatedAt: serverTimestamp(),
  });
};

export const deleteClient = async (docId) => {
  await deleteDoc(doc(db, 'clients', docId));
};

// ─── Food Logs ──────────────────────────────────────────
export const saveFoodLog = async (data) => {
  const ref = await addDoc(collection(db, 'foodLogs'), {
    ...data,
    createdAt: serverTimestamp(),
  });
  return ref.id;
};

export const getFoodLogs = async (uid, date) => {
  const q = query(
    collection(db, 'foodLogs'),
    where('userId', '==', uid),
    where('date', '==', date),
    orderBy('createdAt', 'desc')
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
};

export const deleteFoodLog = async (docId) => {
  await deleteDoc(doc(db, 'foodLogs', docId));
};

// ─── Custom Foods ───────────────────────────────────────
export const createCustomFood = async (ownerId, data) => {
  const ref = await addDoc(collection(db, 'customFoods'), {
    ...data,
    ownerId,
    createdAt: serverTimestamp(),
  });
  return ref.id;
};

export const getCustomFoods = async (ownerId) => {
  const q = query(
    collection(db, 'customFoods'),
    where('ownerId', '==', ownerId),
    orderBy('createdAt', 'desc')
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
};

export const updateCustomFood = async (docId, data) => {
  await updateDoc(doc(db, 'customFoods', docId), {
    ...data,
    updatedAt: serverTimestamp(),
  });
};

export const deleteCustomFood = async (docId) => {
  await deleteDoc(doc(db, 'customFoods', docId));
};

// ─── Admin Users ────────────────────────────────────────
export const createAdminUser = async (uid, data) => {
  const ref = doc(db, 'adminUsers', uid);
  const existing = await getDoc(ref);

  if (existing.exists()) {
    await updateDoc(ref, {
      ...data,
      updatedAt: serverTimestamp(),
    });
    return;
  }

  await setDoc(ref, {
    uid,
    ...data,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
};

export const getAdminUsers = async () => {
  const snap = await getDocs(collection(db, 'adminUsers'));
  const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }));

  return rows.sort((a, b) => {
    const aTime = a.createdAt?.seconds ?? 0;
    const bTime = b.createdAt?.seconds ?? 0;
    return bTime - aTime;
  });
};

// ─── Membership Records ─────────────────────────────────
export const createMembership = async (data) => {
  const ref = await addDoc(collection(db, 'membership'), {
    ...data,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return ref.id;
};

export const getMemberships = async () => {
  const snap = await getDocs(collection(db, 'membership'));
  const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }));

  return rows.sort((a, b) => {
    const aDate = a.expirationDate ?? '';
    const bDate = b.expirationDate ?? '';
    return aDate.localeCompare(bDate);
  });
};

export const updateMembership = async (docId, data) => {
  await updateDoc(doc(db, 'membership', docId), {
    ...data,
    updatedAt: serverTimestamp(),
  });
};

export const deleteMembership = async (docId) => {
  await deleteDoc(doc(db, 'membership', docId));
};

// ─── Notifications ──────────────────────────────────────
export const createNotification = async (data) => {
  const payload = {
    type: data.type || 'general',
    title: data.title || 'Notification',
    message: data.message || '',
    read: !!data.read,
    recipientRole: data.recipientRole || null,
    recipientUserId: data.recipientUserId || null,
    recipientEmail: normalizeEmail(data.recipientEmail),
    uniqueKey: data.uniqueKey || null,
    metadata: data.metadata || null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const ref = await addDoc(collection(db, 'notifications'), payload);
    return ref.id;
  } catch (err) {
    console.warn('Firestore notifications unavailable, using local fallback.', err);
    return createFallbackNotification(data);
  }
};

export const createNotificationIfMissing = async (uniqueKey, data) => {
  if (!uniqueKey) return createNotification(data);

  try {
    const q = query(collection(db, 'notifications'), where('uniqueKey', '==', uniqueKey), limit(1));
    const snap = await getDocs(q);
    if (!snap.empty) return snap.docs[0].id;

    return createNotification({ ...data, uniqueKey });
  } catch (err) {
    const existing = readFallbackNotifications().find((entry) => entry.uniqueKey === uniqueKey);
    if (existing) return existing.id;
    return createFallbackNotification({ ...data, uniqueKey });
  }
};

export const getNotificationsForUser = async ({ userId, email, isAdmin = false, maxResults = 20 }) => {
  const normalizedEmail = normalizeEmail(email);
  if (!userId && !normalizedEmail && !isAdmin) return [];

  try {
    const requests = [];

    if (userId) {
      requests.push(
        getDocs(query(collection(db, 'notifications'), where('recipientUserId', '==', userId), limit(maxResults)))
      );
    }

    if (normalizedEmail) {
      requests.push(
        getDocs(
          query(collection(db, 'notifications'), where('recipientEmail', '==', normalizedEmail), limit(maxResults))
        )
      );
    }

    if (isAdmin) {
      requests.push(
        getDocs(query(collection(db, 'notifications'), where('recipientRole', '==', 'admin'), limit(maxResults)))
      );
    }

    requests.push(
      getDocs(query(collection(db, 'notifications'), where('recipientRole', '==', 'all'), limit(maxResults)))
    );

    const snapshots = await Promise.all(requests);
    const deduped = new Map();

    snapshots.forEach((snapshot) => {
      snapshot.docs.forEach((entry) => {
        deduped.set(entry.id, { id: entry.id, ...entry.data() });
      });
    });

    return [...deduped.values()]
      .sort((a, b) => getTimestampMs(b.createdAt) - getTimestampMs(a.createdAt))
      .slice(0, maxResults);
  } catch (err) {
    return readFallbackNotifications()
      .filter((entry) => {
        if (userId && entry.recipientUserId === userId) return true;
        if (normalizedEmail && normalizeEmail(entry.recipientEmail) === normalizedEmail) return true;
        if (isAdmin && entry.recipientRole === 'admin') return true;
        if (entry.recipientRole === 'all') return true;
        return false;
      })
      .sort((a, b) => getTimestampMs(b.createdAt) - getTimestampMs(a.createdAt))
      .slice(0, maxResults);
  }
};

export const markNotificationAsRead = async (docId) => {
  try {
    await updateDoc(doc(db, 'notifications', docId), {
      read: true,
      readAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    const nowIso = new Date().toISOString();
    const updated = readFallbackNotifications().map((entry) =>
      entry.id === docId ? { ...entry, read: true, readAt: nowIso, updatedAt: nowIso } : entry
    );
    writeFallbackNotifications(updated);
  }
};

// ─── Gym Logs ───────────────────────────────────────────
export const createGymLog = async (data) => {
  const ref = await addDoc(collection(db, 'gymLogs'), {
    ...data,
    approved: !!data.approved,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return ref.id;
};

export const getGymLogs = async () => {
  const snap = await getDocs(collection(db, 'gymLogs'));
  const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }));

  return rows.sort((a, b) => {
    const createdDiff = getTimestampMs(b.createdAt) - getTimestampMs(a.createdAt);
    if (createdDiff !== 0) return createdDiff;

    if ((a.date ?? '') === (b.date ?? '')) {
      return (b.timeIn ?? '').localeCompare(a.timeIn ?? '');
    }
    return (b.date ?? '').localeCompare(a.date ?? '');
  });
};

export const updateGymLog = async (docId, data) => {
  await updateDoc(doc(db, 'gymLogs', docId), {
    ...data,
    updatedAt: serverTimestamp(),
  });
};

export const deleteGymLog = async (docId) => {
  await deleteDoc(doc(db, 'gymLogs', docId));
};

export const clearGymLogs = async () => {
  const snap = await getDocs(collection(db, 'gymLogs'));
  if (snap.empty) return 0;

  const docs = snap.docs;
  let clearedCount = 0;

  for (let i = 0; i < docs.length; i += 450) {
    const chunk = docs.slice(i, i + 450);
    const batch = writeBatch(db);

    chunk.forEach((entry) => {
      batch.delete(entry.ref);
    });

    await batch.commit();
    clearedCount += chunk.length;
  }

  return clearedCount;
};
