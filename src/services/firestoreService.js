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
  runTransaction,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import { getVoidableGymLogs, hasOpenGymCheckIn } from '../utils/attendance';
import {
  calculateRenewalPeriod,
  evaluateMembershipEligibility,
  hasValidMembershipOverride,
  hasOverlappingMembership,
  isMembershipVoided,
  validateMembershipDates,
} from '../utils/membership';

const normalizeEmail = (email) => {
  if (typeof email !== 'string') return null;
  const trimmed = email.trim().toLowerCase();
  return trimmed || null;
};

export const getCanonicalClientId = ({ clientId = null, userId = null } = {}) =>
  clientId || userId || null;

const resolveClientIdForMember = async ({ clientId, memberName, memberEmail } = {}) => {
  if (clientId) return clientId;

  const ownerId = auth.currentUser?.uid;
  if (!ownerId) return null;

  let clients;
  try {
    clients = await getClients(ownerId);
  } catch (error) {
    console.warn('Unable to resolve a canonical client ID for this member record.', error);
    return null;
  }
  const normalizedMemberEmail = normalizeEmail(memberEmail);
  if (normalizedMemberEmail) {
    const emailMatches = clients.filter(
      (client) => normalizeEmail(client.email) === normalizedMemberEmail
    );
    if (emailMatches.length === 1) return emailMatches[0].id;
  }

  const normalizedMemberName = typeof memberName === 'string' ? memberName.trim().toLowerCase() : '';
  if (!normalizedMemberName) return null;

  const nameMatches = clients.filter(
    (client) => typeof client.name === 'string' && client.name.trim().toLowerCase() === normalizedMemberName
  );
  return nameMatches.length === 1 ? nameMatches[0].id : null;
};

const validateMembershipClient = async (clientId) => {
  const ownerId = auth.currentUser?.uid;
  if (!ownerId || !clientId) throw new Error('A valid active client is required.');

  const client = await getClient(clientId);
  if (!client || client.ownerId !== ownerId || client.status === 'archived') {
    const error = new Error('The membership client must exist and be active.');
    error.code = !client ? 'client-not-found' : 'invalid-membership-client';
    throw error;
  }
  return client;
};

const toEmailCandidates = (email) => {
  if (typeof email !== 'string') return [];

  const trimmed = email.trim();
  if (!trimmed) return [];

  const normalized = normalizeEmail(trimmed);
  if (!normalized || normalized === trimmed) return [trimmed];
  return [trimmed, normalized];
};

export const getAccountLinkCandidates = async (email) => {
  const candidates = toEmailCandidates(email);
  if (!candidates.length) return [];

  const accountIds = new Set();
  for (const candidate of candidates) {
    const q = query(collection(db, 'users'), where('email', '==', candidate));
    const snap = await getDocs(q);
    snap.docs.forEach((row) => accountIds.add(row.id));
  }

  return [...accountIds];
};

const createDuplicateClientEmailError = (email) => {
  const error = new Error(`This email is already assigned to another client: ${email}`);
  error.code = 'duplicate-client-email';
  return error;
};

const findDuplicateClientByEmail = async (ownerId, email, excludedClientId = null) => {
  const normalizedEmail = normalizeEmail(email);
  if (!ownerId || !normalizedEmail) return null;

  const clients = await getClients(ownerId, { includeArchived: true });
  return clients.find(
    (client) => client.id !== excludedClientId && normalizeEmail(client.email) === normalizedEmail
  ) || null;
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
  const candidates = toEmailCandidates(email);
  if (!candidates.length) return false;

  const tryCandidates = async (collectionName) => {
    for (const candidate of candidates) {
      if (await doesEmailExistInCollection(collectionName, candidate)) return true;
    }
    return false;
  };

  try {
    if (await tryCandidates('users')) return true;
  } catch (err) {
    console.warn('Unable to verify users collection email lookup.', err);
  }

  // Fallback lookups for environments where /users reads are restricted for admin clients.
  try {
    if (await tryCandidates('clients')) return true;
  } catch {
    // Ignore fallback lookup errors.
  }

  try {
    if (await tryCandidates('adminUsers')) return true;
  } catch {
    // Ignore fallback lookup errors.
  }

  try {
    if (await tryCandidates('superAdmins')) return true;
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
    clientId: getCanonicalClientId(data),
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
  const reviewStatus = data.reviewStatus || 'pending';

  const ref = await addDoc(collection(db, 'nutritionLogs'), {
    ...data,
    clientId: getCanonicalClientId(data),
    reviewStatus,
    approved: reviewStatus === 'approved',
    reviewedBy: data.reviewedBy || null,
    reviewedAt: data.reviewedAt || null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return ref.id;
};

export const getNutritionLogs = async (uid, maxResults = 30) => {
  const constraints = [
    where('userId', '==', uid),
    orderBy('date', 'desc'),
  ];

  if (Number.isFinite(maxResults) && maxResults > 0) {
    constraints.push(limit(maxResults));
  }

  const q = query(collection(db, 'nutritionLogs'), ...constraints);
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
};

export const getNutritionLogsForUserIds = async (userIds, maxResultsPerUser = null) => {
  const uniqueIds = [...new Set((userIds || []).filter(Boolean))];
  if (uniqueIds.length === 0) return [];

  const snapshots = await Promise.all(uniqueIds.map((uid) => getNutritionLogs(uid, maxResultsPerUser)));
  const rows = snapshots.flat();

  return rows.sort((a, b) => {
    const dateDiff = (b.date || '').localeCompare(a.date || '');
    if (dateDiff !== 0) return dateDiff;
    return getTimestampMs(b.createdAt) - getTimestampMs(a.createdAt);
  });
};

export const deleteNutritionLog = async (docId) => {
  await deleteDoc(doc(db, 'nutritionLogs', docId));
};

export const updateNutritionLogReview = async (docId, { reviewStatus, reviewedBy = null } = {}) => {
  const normalizedStatus = ['pending', 'approved', 'rejected'].includes(reviewStatus)
    ? reviewStatus
    : 'pending';

  await updateDoc(doc(db, 'nutritionLogs', docId), {
    reviewStatus: normalizedStatus,
    approved: normalizedStatus === 'approved',
    reviewedBy,
    reviewedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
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
  const normalizedEmail = normalizeEmail(data?.email);
  const duplicateClient = await findDuplicateClientByEmail(ownerId, normalizedEmail);
  if (duplicateClient) throw createDuplicateClientEmailError(normalizedEmail);

  let linkCandidates = [];
  if (normalizedEmail) {
    try {
      linkCandidates = await getAccountLinkCandidates(normalizedEmail);
    } catch (err) {
      console.warn('Unable to check for existing user account while creating client.', err);
    }
  }

  if (linkCandidates.length > 1) {
    const error = new Error('Multiple user accounts match this email. Review the account link manually.');
    error.code = 'ambiguous-account-link';
    throw error;
  }

  const linkedUserId = linkCandidates[0] || null;
  const payload = {
    ...data,
    email: normalizedEmail || '',
    ownerId,
    status: data?.status === 'archived' ? 'archived' : 'active',
    archivedAt: data?.status === 'archived' ? data.archivedAt || serverTimestamp() : null,
    linkedUserId,
    linkedAt: linkedUserId ? serverTimestamp() : null,
    updatedAt: serverTimestamp(),
  };

  if (linkedUserId) {
    const linkedRef = doc(db, 'clients', linkedUserId);
    const existingSnap = await getDoc(linkedRef);

    if (existingSnap.exists()) {
      const existingData = existingSnap.data();

      if (existingData.ownerId && existingData.ownerId !== ownerId) {
        throw new Error('This registered user is already linked to another admin.');
      }
      if (existingData.linkedUserId && existingData.linkedUserId !== linkedUserId) {
        const error = new Error('This client is already linked to a different user account.');
        error.code = 'conflicting-account-link';
        throw error;
      }

      await updateDoc(linkedRef, payload);
      return {
        id: linkedRef.id,
        linkedUserId,
        linkedExistingUser: true,
      };
    }

    await setDoc(linkedRef, {
      ...payload,
      createdAt: serverTimestamp(),
    });
    return {
      id: linkedRef.id,
      linkedUserId,
      linkedExistingUser: true,
    };
  }

  const ref = await addDoc(collection(db, 'clients'), {
    ...payload,
    createdAt: serverTimestamp(),
  });
  return {
    id: ref.id,
    linkedUserId: null,
    linkedExistingUser: false,
  };
};

export const syncLinkedClientsForOwner = async (ownerId) => {
  if (!ownerId) return [];

  const clients = await getClients(ownerId);
  let hasChanges = false;

  for (const client of clients) {
    const normalizedEmail = normalizeEmail(client.email);
    if (!normalizedEmail) continue;

    let linkCandidates = [];
    try {
      linkCandidates = await getAccountLinkCandidates(normalizedEmail);
    } catch {
      continue;
    }

    if (linkCandidates.length === 0) continue;
    if (linkCandidates.length > 1) {
      console.warn('Ambiguous account link skipped during client sync.', {
        clientId: client.id,
        email: normalizedEmail,
      });
      continue;
    }

    const linkedUserId = linkCandidates[0];
    if (client.linkedUserId && client.linkedUserId !== linkedUserId) {
      console.warn('Conflicting account link skipped during client sync.', {
        clientId: client.id,
        existingLinkedUserId: client.linkedUserId,
        candidateLinkedUserId: linkedUserId,
      });
      continue;
    }

    const linkedRef = doc(db, 'clients', linkedUserId);
    const linkedSnap = await getDoc(linkedRef);

    if (linkedSnap.exists() && linkedUserId !== client.id) {
      const linkedData = linkedSnap.data();
      console.warn('Existing client document prevents automatic account linking.', {
        clientId: client.id,
        candidateClientId: linkedUserId,
        candidateOwnerId: linkedData.ownerId || null,
      });
      continue;
    }

    if (!client.linkedUserId) {
      await updateDoc(doc(db, 'clients', client.id), {
        linkedUserId,
        linkedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      hasChanges = true;
    }
  }

  return hasChanges ? getClients(ownerId) : clients;
};

export const linkClientToAccount = async (clientId, email) => {
  const clientRef = doc(db, 'clients', clientId);
  const clientSnap = await getDoc(clientRef);
  if (!clientSnap.exists()) throw new Error('Client record not found.');

  const client = clientSnap.data();
  const candidates = await getAccountLinkCandidates(email);
  if (candidates.length === 0) {
    const error = new Error('No matching user account was found.');
    error.code = 'account-not-found';
    throw error;
  }
  if (candidates.length > 1) {
    const error = new Error('Multiple user accounts match this email. Manual review is required.');
    error.code = 'ambiguous-account-link';
    throw error;
  }

  const linkedUserId = candidates[0];
  if (client.linkedUserId && client.linkedUserId !== linkedUserId) {
    const error = new Error('This client is already linked to a different user account.');
    error.code = 'conflicting-account-link';
    throw error;
  }

  const candidateRef = doc(db, 'clients', linkedUserId);
  const candidateSnap = await getDoc(candidateRef);
  if (candidateSnap.exists() && linkedUserId !== clientId) {
    const error = new Error('That account already has a separate client record. No records were merged.');
    error.code = 'conflicting-client-record';
    throw error;
  }

  await updateDoc(clientRef, {
    linkedUserId,
    linkedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return linkedUserId;
};

export const getClients = async (ownerId, { includeArchived = false } = {}) => {
  const q = query(
    collection(db, 'clients'),
    where('ownerId', '==', ownerId),
    orderBy('createdAt', 'desc')
  );
  const snap = await getDocs(q);
  const clients = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  return includeArchived
    ? clients
    : clients.filter((client) => client.status !== 'archived');
};

export const getClient = async (docId) => {
  const snap = await getDoc(doc(db, 'clients', docId));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
};

export const updateClient = async (docId, data) => {
  const existingSnap = await getDoc(doc(db, 'clients', docId));
  if (!existingSnap.exists()) throw new Error('Client record not found.');

  const existingData = existingSnap.data();
  const normalizedEmail = normalizeEmail(data?.email);
  const duplicateClient = await findDuplicateClientByEmail(
    existingData.ownerId,
    normalizedEmail,
    docId
  );
  if (duplicateClient) throw createDuplicateClientEmailError(normalizedEmail);

  await updateDoc(doc(db, 'clients', docId), {
    ...data,
    email: normalizedEmail || '',
    updatedAt: serverTimestamp(),
  });
};

export const archiveClient = async (docId) => {
  await updateDoc(doc(db, 'clients', docId), {
    status: 'archived',
    archivedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
};

export const restoreClient = async (docId) => {
  await updateDoc(doc(db, 'clients', docId), {
    status: 'active',
    archivedAt: null,
    updatedAt: serverTimestamp(),
  });
};

// ─── Food Logs ──────────────────────────────────────────
export const saveFoodLog = async (data) => {
  const ref = await addDoc(collection(db, 'foodLogs'), {
    ...data,
    clientId: getCanonicalClientId(data),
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
const PRIVILEGED_UID_RE = /^[A-Za-z0-9_-]{20,128}$/;
const PRIVILEGED_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const createPrivilegedError = (code, message) => {
  const error = new Error(message);
  error.code = code;
  return error;
};

const normalizePrivilegedRole = (role) => (role === 'super-admin' ? 'super-admin' : 'admin');

const resolvePrivilegedCollection = (role) =>
  normalizePrivilegedRole(role) === 'super-admin' ? 'superAdmins' : 'adminUsers';

const validatePrivilegedUid = (uid) => {
  if (typeof uid !== 'string') {
    throw createPrivilegedError('invalid-uid', 'A valid Firebase Auth UID is required.');
  }

  const trimmed = uid.trim();
  if (!trimmed || /[\s/]/.test(trimmed) || !PRIVILEGED_UID_RE.test(trimmed)) {
    throw createPrivilegedError('invalid-uid', 'A valid Firebase Auth UID is required.');
  }

  return trimmed;
};

const normalizePrivilegedIdentity = (data) => {
  const name = typeof data?.name === 'string' ? data.name.trim() : '';
  const email = normalizeEmail(data?.email);

  if (!name || !email || !PRIVILEGED_EMAIL_RE.test(email)) {
    throw createPrivilegedError('invalid-input', 'A valid name and email address are required.');
  }

  return { name, email };
};

const assertNotLastSuperAdmin = async (uid) => {
  const snap = await getDocs(collection(db, 'superAdmins'));
  if (snap.size <= 1 && snap.docs[0]?.id === uid) {
    throw createPrivilegedError('last-super-admin', 'At least one Super Admin must remain.');
  }
};

export const upsertPrivilegedUser = async (uid, data, role = 'admin') => {
  const safeUid = validatePrivilegedUid(uid);
  const { name, email } = normalizePrivilegedIdentity(data);
  const collectionName = resolvePrivilegedCollection(role);
  const ref = doc(db, collectionName, safeUid);
  const existing = await getDoc(ref);

  if (existing.exists()) {
    await updateDoc(ref, {
      name,
      email,
      updatedAt: serverTimestamp(),
    });
    return;
  }

  await setDoc(ref, {
    uid: safeUid,
    name,
    email,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
};

export const updatePrivilegedUser = async (uid, data, { fromRole, toRole } = {}) => {
  const safeUid = validatePrivilegedUid(uid);
  const { name, email } = normalizePrivilegedIdentity(data);
  const normalizedFromRole = normalizePrivilegedRole(fromRole);
  const normalizedToRole = normalizePrivilegedRole(toRole);
  const sourceRef = doc(db, resolvePrivilegedCollection(normalizedFromRole), safeUid);

  if (normalizedFromRole === normalizedToRole) {
    const existing = await getDoc(sourceRef);
    if (!existing.exists()) {
      throw createPrivilegedError('account-not-found', 'This privileged account no longer exists.');
    }

    await updateDoc(sourceRef, {
      name,
      email,
      updatedAt: serverTimestamp(),
    });
    return;
  }

  if (normalizedFromRole === 'super-admin' && normalizedToRole === 'admin') {
    if (safeUid === auth.currentUser?.uid) {
      throw createPrivilegedError('self-role-change', 'You cannot change your own Super Admin role.');
    }
    await assertNotLastSuperAdmin(safeUid);
  }

  const destinationRef = doc(db, resolvePrivilegedCollection(normalizedToRole), safeUid);
  const [sourceSnap, destinationSnap] = await Promise.all([getDoc(sourceRef), getDoc(destinationRef)]);

  if (!sourceSnap.exists()) {
    throw createPrivilegedError('account-not-found', 'This privileged account no longer exists.');
  }

  const sourceData = sourceSnap.data();
  const destinationData = destinationSnap.exists() ? destinationSnap.data() : null;
  const resolvedCreatedAt =
    destinationData?.createdAt ?? sourceData?.createdAt ?? serverTimestamp();

  const batch = writeBatch(db);
  batch.set(destinationRef, {
    uid: safeUid,
    name,
    email,
    createdAt: resolvedCreatedAt,
    updatedAt: serverTimestamp(),
  });
  batch.delete(sourceRef);
  await batch.commit();
};

export const revokePrivilegedUser = async (uid, role = 'admin') => {
  const safeUid = validatePrivilegedUid(uid);

  if (safeUid === auth.currentUser?.uid) {
    throw createPrivilegedError('self-revoke', 'You cannot revoke your own active access.');
  }

  const normalizedRole = normalizePrivilegedRole(role);
  if (normalizedRole === 'super-admin') {
    await assertNotLastSuperAdmin(safeUid);
  }

  await deleteDoc(doc(db, resolvePrivilegedCollection(normalizedRole), safeUid));
};

export const createAdminUser = async (uid, data) => {
  await upsertPrivilegedUser(uid, data, 'admin');
};

export const createSuperAdminUser = async (uid, data) => {
  await upsertPrivilegedUser(uid, data, 'super-admin');
};

const mapRoleRows = (snap, role) => snap.docs.map((d) => ({ id: d.id, role, ...d.data() }));

export const getPrivilegedUsers = async () => {
  const [superAdminSnap, adminSnap] = await Promise.all([
    getDocs(collection(db, 'superAdmins')),
    getDocs(collection(db, 'adminUsers')),
  ]);

  const rows = [...mapRoleRows(superAdminSnap, 'super-admin'), ...mapRoleRows(adminSnap, 'admin')];

  return rows.sort((a, b) => getTimestampMs(b.createdAt) - getTimestampMs(a.createdAt));
};

export const getAdminUsers = async () => {
  const rows = await getPrivilegedUsers();
  return rows.filter((entry) => entry.role === 'admin');
};

// ─── Membership Records ─────────────────────────────────
export const createMembership = async (data) => {
  const dateValidation = validateMembershipDates(data.startDate, data.expirationDate);
  if (!dateValidation.valid) throw new Error(dateValidation.error);

  const clientId = data.clientId || (await resolveClientIdForMember(data));
  if (!clientId) throw new Error('A valid active client is required.');
  await validateMembershipClient(clientId);

  return runTransaction(db, async (transaction) => {
    const guardRef = doc(db, 'membershipGuards', clientId);
    await transaction.get(guardRef);
    const existingSnap = await getDocs(
      query(collection(db, 'membership'), where('clientId', '==', clientId))
    );
    const existing = existingSnap.docs.map((entry) => ({ id: entry.id, ...entry.data() }));
    if (hasOverlappingMembership(existing, { ...data, clientId })) {
      const error = new Error('This client already has an overlapping membership.');
      error.code = 'membership-overlap';
      throw error;
    }

    const newRef = doc(collection(db, 'membership'));
    transaction.set(newRef, {
      ...data,
      clientId,
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    transaction.set(guardRef, { clientId, updatedAt: serverTimestamp() }, { merge: true });

    return newRef.id;
  });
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

// getMembershipsForClient removed (unused after transaction refactor)

export const updateMembership = async (docId, data) => {
  const dateValidation = validateMembershipDates(data.startDate, data.expirationDate);
  if (!dateValidation.valid) throw new Error(dateValidation.error);

  return runTransaction(db, async (transaction) => {
    const currentSnap = await transaction.get(doc(db, 'membership', docId));
    if (!currentSnap.exists()) throw new Error('Membership record not found.');
    const current = { id: currentSnap.id, ...currentSnap.data() };

    const clientId = data.clientId || current.clientId || null;
    if (clientId) await validateMembershipClient(clientId);

    const guardRef = clientId ? doc(db, 'membershipGuards', clientId) : null;
    if (guardRef) {
      await transaction.get(guardRef);
      const existingSnap = await getDocs(
        query(collection(db, 'membership'), where('clientId', '==', clientId))
      );
      const existing = existingSnap.docs.map((entry) => ({ id: entry.id, ...entry.data() }));
      if (hasOverlappingMembership(existing, { ...current, ...data, clientId }, docId)) {
        const error = new Error('This client already has an overlapping membership.');
        error.code = 'membership-overlap';
        throw error;
      }
    }

    transaction.update(doc(db, 'membership', docId), {
      ...data,
      ...(data.clientId || current.clientId ? { clientId } : {}),
      updatedAt: serverTimestamp(),
    });

    if (guardRef) {
      transaction.set(guardRef, { clientId, updatedAt: serverTimestamp() }, { merge: true });
    }

    return;
  });
};

export const voidMembership = async (docId) => {
  return runTransaction(db, async (transaction) => {
    const snap = await transaction.get(doc(db, 'membership', docId));
    if (!snap.exists()) throw new Error('Membership record not found.');
    const clientId = snap.data().clientId || null;

    transaction.update(doc(db, 'membership', docId), {
      status: 'void',
      voidedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (clientId) {
      const guardRef = doc(db, 'membershipGuards', clientId);
      transaction.set(guardRef, { clientId, updatedAt: serverTimestamp() }, { merge: true });
    }
  });
};

export const restoreMembership = async (docId) => {
  return runTransaction(db, async (transaction) => {
    const snap = await transaction.get(doc(db, 'membership', docId));
    if (!snap.exists()) throw new Error('Membership record not found.');
    const data = snap.data();
    const clientId = data.clientId || null;

    const guardRef = clientId ? doc(db, 'membershipGuards', clientId) : null;
    if (guardRef) {
      await transaction.get(guardRef);
      const existingSnap = await getDocs(
        query(collection(db, 'membership'), where('clientId', '==', clientId))
      );
      const existing = existingSnap.docs.map((entry) => ({ id: entry.id, ...entry.data() }));
      const candidate = { ...data, status: 'active' };
      if (hasOverlappingMembership(existing, candidate, docId)) {
        const error = new Error('This membership overlaps another active membership.');
        error.code = 'membership-overlap';
        throw error;
      }
    }

    transaction.update(doc(db, 'membership', docId), {
      status: 'active',
      voidedAt: null,
      updatedAt: serverTimestamp(),
    });

    if (guardRef) {
      transaction.set(guardRef, { clientId, updatedAt: serverTimestamp() }, { merge: true });
    }
  });
};

export const renewMembership = async (docId, today = new Date()) => {
  return runTransaction(db, async (transaction) => {
    const previousSnap = await transaction.get(doc(db, 'membership', docId));
    if (!previousSnap.exists()) throw new Error('Membership record not found.');
    const previous = { id: previousSnap.id, ...previousSnap.data() };

    if (isMembershipVoided(previous)) {
      const error = new Error('Voided memberships cannot be renewed.');
      error.code = 'membership-voided';
      throw error;
    }

    const period = calculateRenewalPeriod(previous, today);
    if (!period.valid) throw new Error(period.error);

    const clientId = previous.clientId || (await resolveClientIdForMember(previous));
    if (!clientId) throw new Error('A valid active client is required to renew this membership.');
    await validateMembershipClient(clientId);

    const guardRef = doc(db, 'membershipGuards', clientId);
    await transaction.get(guardRef);
    const existingSnap = await getDocs(
      query(collection(db, 'membership'), where('clientId', '==', clientId))
    );
    const clientMemberships = existingSnap.docs.map((entry) => ({ id: entry.id, ...entry.data() }));

    const candidate = {
      ...previous,
      clientId,
      startDate: period.startDate,
      expirationDate: period.expirationDate,
    };
    if (hasOverlappingMembership(clientMemberships, candidate)) {
      const error = new Error('This renewal overlaps another membership.');
      error.code = 'membership-overlap';
      throw error;
    }

    const snapshot = { ...previous };
    delete snapshot.id;
    delete snapshot.createdAt;
    delete snapshot.updatedAt;
    delete snapshot.status;
    delete snapshot.voidedAt;

    const newRef = doc(collection(db, 'membership'));
    transaction.set(newRef, {
      ...snapshot,
      clientId,
      startDate: period.startDate,
      expirationDate: period.expirationDate,
      previousMembershipId: docId,
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    transaction.set(guardRef, { clientId, updatedAt: serverTimestamp() }, { merge: true });

    return newRef.id;
  });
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
  } catch {
    const existing = readFallbackNotifications().find((entry) => entry.uniqueKey === uniqueKey);
    if (existing) return existing.id;
    return createFallbackNotification({ ...data, uniqueKey });
  }
};

export const getNotificationsForUser = async ({
  userId,
  email,
  isAdmin = false,
  isSuperAdmin = false,
  maxResults = 20,
  minCreatedAtMs = 0,
}) => {
  const normalizedEmail = normalizeEmail(email);
  if (!userId && !normalizedEmail && !isAdmin && !isSuperAdmin) return [];

  const minTimestamp = Number.isFinite(minCreatedAtMs) ? minCreatedAtMs : 0;

  const filterByCreatedAt = (rows) => {
    if (!minTimestamp) return rows;
    return rows.filter((row) => getTimestampMs(row.createdAt) >= minTimestamp);
  };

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

    if (isSuperAdmin) {
      requests.push(
        getDocs(query(collection(db, 'notifications'), where('recipientRole', '==', 'super-admin'), limit(maxResults)))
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

    return filterByCreatedAt([...deduped.values()])
      .sort((a, b) => getTimestampMs(b.createdAt) - getTimestampMs(a.createdAt))
      .slice(0, maxResults);
  } catch {
    return filterByCreatedAt(
      readFallbackNotifications()
      .filter((entry) => {
        if (userId && entry.recipientUserId === userId) return true;
        if (normalizedEmail && normalizeEmail(entry.recipientEmail) === normalizedEmail) return true;
        if (isAdmin && entry.recipientRole === 'admin') return true;
        if (isSuperAdmin && entry.recipientRole === 'super-admin') return true;
        if (entry.recipientRole === 'all') return true;
        return false;
      })
    )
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
  } catch {
    const nowIso = new Date().toISOString();
    const updated = readFallbackNotifications().map((entry) =>
      entry.id === docId ? { ...entry, read: true, readAt: nowIso, updatedAt: nowIso } : entry
    );
    writeFallbackNotifications(updated);
  }
};

export const getBroadcastNotifications = async (maxResults = 25) => {
  const safeMax = Number.isFinite(maxResults) && maxResults > 0 ? Math.floor(maxResults) : 25;
  const scanLimit = Math.max(safeMax * 8, 200);

  try {
    const [allSnap, adminSnap] = await Promise.all([
      getDocs(
        query(
          collection(db, 'notifications'),
          where('recipientRole', '==', 'all'),
          limit(scanLimit)
        )
      ),
      getDocs(
        query(
          collection(db, 'notifications'),
          where('recipientRole', '==', 'admin'),
          limit(scanLimit)
        )
      ),
    ]);

    const deduped = new Map();
    [allSnap, adminSnap].forEach((snapshot) => {
      snapshot.docs.forEach((entry) => {
        deduped.set(entry.id, { id: entry.id, ...entry.data() });
      });
    });

    const rows = [...deduped.values()]
      .filter((entry) => entry.metadata?.broadcast === true)
      .sort((a, b) => getTimestampMs(b.createdAt) - getTimestampMs(a.createdAt))
      .slice(0, safeMax);

    return { rows, fromFallback: false };
  } catch {
    const rows = readFallbackNotifications()
      .filter((entry) => entry.metadata?.broadcast === true)
      .sort((a, b) => getTimestampMs(b.createdAt) - getTimestampMs(a.createdAt))
      .slice(0, safeMax);
    return { rows, fromFallback: true };
  }
};

export const deleteNotification = async (docId) => {
  if (typeof docId !== 'string' || !docId.trim()) {
    const error = new Error('A valid notification ID is required.');
    error.code = 'invalid-notification-id';
    throw error;
  }

  const safeId = docId.trim();
  if (safeId.startsWith('local-')) {
    const rows = readFallbackNotifications();
    writeFallbackNotifications(rows.filter((entry) => entry.id !== safeId));
    return;
  }

  await deleteDoc(doc(db, 'notifications', safeId));
};

// ─── Gym Logs ───────────────────────────────────────────
export const createGymLog = async (data) => {
  const subscriptionType = String(data?.subscriptionType || '').trim().toLowerCase();
  const rawClientId = getCanonicalClientId(data);
  const clientId = typeof rawClientId === 'string' ? rawClientId.trim() || null : rawClientId || null;

  if (!clientId) {
    if (subscriptionType !== 'daily pass') {
      const error = new Error('Select an active member before recording attendance.');
      error.code = 'missing-client';
      throw error;
    }

    const memberName =
      typeof data?.memberName === 'string' ? data.memberName.replace(/\s+/g, ' ').trim() : '';
    if (!memberName) {
      const error = new Error('Enter a walk-in guest name before recording attendance.');
      error.code = 'missing-member-name';
      throw error;
    }

    return runTransaction(db, async (transaction) => {
      const newRef = doc(collection(db, 'gymLogs'));
      transaction.set(newRef, {
        ...data,
        clientId: null,
        memberName,
        subscriptionType: 'daily pass',
        approved: false,
        status: 'active',
        membershipEligibility: 'daily-pass',
        membershipOverlap: false,
        membershipOverride: false,
        membershipOverrideReason: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return newRef.id;
    });
  }

  return runTransaction(db, async (transaction) => {
    const clientSnap = await transaction.get(doc(db, 'clients', clientId));
    if (!clientSnap.exists()) {
      const error = new Error('The selected member no longer exists.');
      error.code = 'client-not-found';
      throw error;
    }
    const client = { id: clientSnap.id, ...clientSnap.data() };
    if (client.status === 'archived') {
      const error = new Error('Archived members cannot receive new attendance records.');
      error.code = 'archived-client';
      throw error;
    }

    const guardRef = doc(db, 'attendanceGuards', `${clientId}_${data.date}`);
    await transaction.get(guardRef);

    const membershipSnap = await getDocs(
      query(collection(db, 'membership'), where('clientId', '==', clientId))
    );
    const eligibility = evaluateMembershipEligibility(
      membershipSnap.docs.map((entry) => ({ id: entry.id, ...entry.data() })),
      { subscriptionType: data.subscriptionType, date: data.date }
    );
    const overrideReason =
      typeof data.membershipOverrideReason === 'string'
        ? data.membershipOverrideReason.trim()
        : '';
    if (!eligibility.eligible && subscriptionType !== 'daily pass') {
      if (!hasValidMembershipOverride(data.membershipOverride, overrideReason)) {
        const error = new Error(
          'This member does not have an active membership for the selected date. An admin override reason is required.'
        );
        error.code = 'membership-ineligible';
        throw error;
      }
    }

    const existingSnap = await getDocs(
      query(
        collection(db, 'gymLogs'),
        where('clientId', '==', clientId),
        where('date', '==', data.date)
      )
    );
    const hasOpenCheckIn = hasOpenGymCheckIn(
      existingSnap.docs.map((entry) => ({ id: entry.id, ...entry.data() }))
    );
    if (hasOpenCheckIn) {
      const error = new Error('This member already has an open check-in for this date.');
      error.code = 'duplicate-open-check-in';
      throw error;
    }

    const newRef = doc(collection(db, 'gymLogs'));
    transaction.set(newRef, {
      ...data,
      clientId,
      memberName: client.name,
      approved: !!data.approved,
      status: 'active',
      membershipEligibility: eligibility.reason,
      membershipOverlap: eligibility.overlapping,
      membershipOverride: !!data.membershipOverride,
      ...(data.membershipOverride
        ? { membershipOverrideReason: overrideReason }
        : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    transaction.set(guardRef, { clientId, date: data.date, updatedAt: serverTimestamp() }, { merge: true });

    return newRef.id;
  });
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
  return runTransaction(db, async (transaction) => {
    const existingSnap = await transaction.get(doc(db, 'gymLogs', docId));
    if (!existingSnap.exists()) throw new Error('Gym log entry not found.');

    const existingData = existingSnap.data();
    if (data.clientId && data.clientId !== existingData.clientId) {
      const error = new Error('Attendance member cannot be changed after check-in.');
      error.code = 'immutable-attendance-client';
      throw error;
    }
    if (data.memberName && data.memberName !== existingData.memberName) {
      const error = new Error('Attendance member name is a historical snapshot and cannot be changed.');
      error.code = 'immutable-attendance-member';
      throw error;
    }

    const dateChanged = data.date !== undefined && data.date !== existingData.date;
    const subscriptionChanged =
      data.subscriptionType !== undefined &&
      data.subscriptionType !== existingData.subscriptionType;
    const nextDate = data.date || existingData.date;
    const nextSubscriptionType = data.subscriptionType || existingData.subscriptionType;
    const normalizedNextSub = String(nextSubscriptionType || '').trim().toLowerCase();
    let eligibilityFields = {};

    const guardDate = data.date || existingData.date;
    const guardRef =
      existingData.clientId && guardDate
        ? doc(db, 'attendanceGuards', `${existingData.clientId}_${guardDate}`)
        : null;
    if (guardRef) {
      await transaction.get(guardRef);
    }

    if (dateChanged || subscriptionChanged) {
      const membershipSnap = existingData.clientId
        ? await getDocs(
            query(collection(db, 'membership'), where('clientId', '==', existingData.clientId))
          )
        : { docs: [] };
      const eligibility = evaluateMembershipEligibility(
        membershipSnap.docs.map((entry) => ({ id: entry.id, ...entry.data() })),
        { subscriptionType: nextSubscriptionType, date: nextDate }
      );
      const overrideReason =
        typeof data.membershipOverrideReason === 'string'
          ? data.membershipOverrideReason.trim()
          : typeof existingData.membershipOverrideReason === 'string'
            ? existingData.membershipOverrideReason
            : '';
      const override = data.membershipOverride ?? existingData.membershipOverride;
      if (!eligibility.eligible && normalizedNextSub !== 'daily pass' &&
        !hasValidMembershipOverride(override, overrideReason)) {
        const error = new Error(
          'This member does not have an active membership for the selected date. An admin override reason is required.'
        );
        error.code = 'membership-ineligible';
        throw error;
      }
      eligibilityFields = {
        membershipEligibility: eligibility.reason,
        membershipOverlap: eligibility.overlapping,
        membershipOverride: !!override,
        ...(override ? { membershipOverrideReason: overrideReason } : {}),
      };
    }

    const nextTimeOut = data.timeOut !== undefined ? data.timeOut : existingData.timeOut;
    if (existingData.clientId && !nextTimeOut && existingData.status !== 'void') {
      const duplicateSnap = await getDocs(
        query(
          collection(db, 'gymLogs'),
          where('clientId', '==', existingData.clientId),
          where('date', '==', data.date || existingData.date)
        )
      );
      const hasDuplicate = hasOpenGymCheckIn(
        duplicateSnap.docs.map((entry) => ({ id: entry.id, ...entry.data() })),
        docId
      );
      if (hasDuplicate) {
        const error = new Error('This member already has another open check-in for this date.');
        error.code = 'duplicate-open-check-in';
        throw error;
      }
    }

    const sanitizedData = Object.fromEntries(
      Object.entries(data || {}).filter(([, value]) => value !== undefined)
    );

    transaction.update(doc(db, 'gymLogs', docId), {
      ...sanitizedData,
      ...(existingData.memberName !== undefined ? { memberName: existingData.memberName } : {}),
      clientId: existingData.clientId ?? null,
      ...eligibilityFields,
      updatedAt: serverTimestamp(),
    });

    if (guardRef) {
      transaction.set(guardRef, { clientId: existingData.clientId, date: guardDate, updatedAt: serverTimestamp() }, { merge: true });
    }
  });
};

export const voidGymLog = async (docId) => {
  return runTransaction(db, async (transaction) => {
    const snap = await transaction.get(doc(db, 'gymLogs', docId));
    if (!snap.exists()) throw new Error('Gym log entry not found.');
    const data = snap.data();
    const clientId = data.clientId || null;
    const date = data.date || null;

    transaction.update(doc(db, 'gymLogs', docId), {
      status: 'void',
      voidedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (clientId && date) {
      const guardRef = doc(db, 'attendanceGuards', `${clientId}_${date}`);
      transaction.set(guardRef, { clientId, date, updatedAt: serverTimestamp() }, { merge: true });
    }
  });
};

export const restoreGymLog = async (docId) => {
  if (!docId) throw new Error('Gym log ID is required.');
  return runTransaction(db, async (transaction) => {
    const snap = await transaction.get(doc(db, 'gymLogs', docId));
    if (!snap.exists()) throw new Error('Gym log entry not found.');
    const data = snap.data();
    const clientId = data.clientId || null;
    const date = data.date || null;
    const guardRef = clientId && date ? doc(db, 'attendanceGuards', `${clientId}_${date}`) : null;

    if (guardRef) {
      await transaction.get(guardRef);
    }

    if (clientId && date && !data.timeOut) {
      const existingSnap = await getDocs(
        query(
          collection(db, 'gymLogs'),
          where('clientId', '==', clientId),
          where('date', '==', date)
        )
      );
      const hasDuplicate = hasOpenGymCheckIn(
        existingSnap.docs.map((entry) => ({ id: entry.id, ...entry.data() })),
        docId
      );
      if (hasDuplicate) {
        const error = new Error('This member already has an open check-in on this date.');
        error.code = 'duplicate-open-check-in';
        throw error;
      }
    }

    transaction.update(doc(db, 'gymLogs', docId), {
      status: 'active',
      voidedAt: null,
      updatedAt: serverTimestamp(),
    });

    if (guardRef) {
      transaction.set(guardRef, { clientId, date, updatedAt: serverTimestamp() }, { merge: true });
    }
  });
};

export const voidGymLogs = async ({ date = null } = {}) => {
  const scopedDate = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null;
  const snap = await getDocs(collection(db, 'gymLogs'));
  const docs = snap.docs.filter((entry) => {
    const data = entry.data();
    if (data.status === 'void') return false;
    if (scopedDate && data.date !== scopedDate) return false;
    return true;
  });
  if (!docs.length) return 0;

  let voidedCount = 0;
  const voidedBy = auth.currentUser?.uid || null;

  for (let i = 0; i < docs.length; i += 450) {
    const chunk = docs.slice(i, i + 450);
    const batch = writeBatch(db);

    chunk.forEach((entry) => {
      batch.update(entry.ref, {
        status: 'void',
        voidedAt: serverTimestamp(),
        ...(voidedBy ? { voidedBy } : {}),
        updatedAt: serverTimestamp(),
      });
    });

    await batch.commit();
    voidedCount += chunk.length;
  }

  return voidedCount;
};

export const getVoidableGymLogCount = async ({ date = null } = {}) => {
  const scopedDate = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null;
  const snap = await getDocs(collection(db, 'gymLogs'));
  const rows = snap.docs
    .map((entry) => entry.data())
    .filter((entry) => !scopedDate || entry.date === scopedDate);
  return getVoidableGymLogs(rows).length;
};
