import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useActiveUser } from '../context/ActiveUserContext';
import {
  saveNutritionLog,
  getNutritionLogs,
  getNutritionLogsForUserIds,
  getUserClient,
  getClient,
  getUserGoal,
  getClients,
  syncLinkedClientsForOwner,
  deleteNutritionLog,
  clearNutritionLogs,
  updateNutritionLogReview,
  createNotification,
} from '../services/firestoreService';
import { validateNutritionLog } from '../utils/validators';
import { formatNumber, todayString } from '../utils/formatters';
import { calculateAll } from '../utils/calculators';
import toast from 'react-hot-toast';
import ConfirmModal from '../components/Common/ConfirmModal';
import { HiOutlineCheck, HiOutlineTrash, HiOutlineX } from 'react-icons/hi';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';

const ADMIN_SYNC_INTERVAL_MS = 15000;
const MEMBER_SYNC_INTERVAL_MS = 20000;
const NUTRITION_SYNC_SIGNAL_KEY = 'nutrition_sync_signal';
const EMPTY_TARGET_MACROS = { protein: 0, carbs: 0, fats: 0 };

const toTimestampMs = (value) => {
  if (!value) return 0;
  if (typeof value === 'number') return value;
  if (typeof value.toMillis === 'function') return value.toMillis();

  const seconds = value.seconds ?? 0;
  const nanoseconds = value.nanoseconds ?? 0;
  return seconds * 1000 + Math.floor(nanoseconds / 1_000_000);
};

const toNumber = (value, fallback = 0) => {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
};

const buildCalculationInputs = (profile, fallbackGoal = 'maintain') => ({
  weight: toNumber(profile?.weight?.value, 70),
  weightUnit: profile?.weight?.unit || 'kg',
  height: toNumber(profile?.height?.value, 170),
  heightUnit: profile?.height?.unit || 'cm',
  age: toNumber(profile?.age, 25),
  gender: profile?.gender || 'male',
  activityLevel: profile?.activityLevel || 'moderate',
  goal: profile?.goal || fallbackGoal || 'maintain',
});

const normalizeMacroSplit = (macroSplit) => {
  if (!macroSplit) return null;

  const normalized = {
    protein: toNumber(macroSplit.protein, 0),
    carbs: toNumber(macroSplit.carbs, 0),
    fats: toNumber(macroSplit.fats, 0),
  };

  if (normalized.protein <= 0 && normalized.carbs <= 0 && normalized.fats <= 0) return null;
  return normalized;
};

const resolveTargetsFromGoalAndProfile = (goalData, profileData) => {
  const profileCalc = profileData ? calculateAll(buildCalculationInputs(profileData, goalData?.goalType)) : null;
  const profileTargetMacros = normalizeMacroSplit(profileCalc?.macros);

  const profileTargets = profileCalc
    ? {
        targetCalories: toNumber(profileCalc.calories, 0),
        targetMacros: profileTargetMacros || EMPTY_TARGET_MACROS,
      }
    : null;

  const goalTargetMacros = normalizeMacroSplit(goalData?.macroSplit);
  const profileUpdatedAtMs = toTimestampMs(profileData?.updatedAt);
  const goalStartMs = toTimestampMs(goalData?.startDate);
  const profileGoalChanged = Boolean(profileData?.goal && goalData?.goalType && profileData.goal !== goalData.goalType);

  const shouldUseProfileTargets =
    Boolean(profileTargets) && (!goalData || profileGoalChanged || profileUpdatedAtMs > goalStartMs || !goalTargetMacros);

  const targetCalories = shouldUseProfileTargets
    ? toNumber(profileTargets?.targetCalories, 0)
    : toNumber(goalData?.targetCalories, toNumber(profileTargets?.targetCalories, 0));

  const targetMacros = shouldUseProfileTargets
    ? profileTargets?.targetMacros || EMPTY_TARGET_MACROS
    : goalTargetMacros || profileTargets?.targetMacros || EMPTY_TARGET_MACROS;

  return { targetCalories, targetMacros };
};

export default function NutritionPage() {
  const { user, isAdmin } = useAuth();
  const { activeUserId } = useActiveUser();
  const [logs, setLogs] = useState([]);
  const [goal, setGoal] = useState(null);
  const [profileSnapshot, setProfileSnapshot] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ date: todayString(), protein: '', carbs: '', fats: '' });
  const [deleteModal, setDeleteModal] = useState({ open: false, logId: null, logDate: '' });
  const [deleting, setDeleting] = useState(false);
  const [reviewingId, setReviewingId] = useState(null);
  const [reviewFilter, setReviewFilter] = useState('all');
  const [clearLogsStep, setClearLogsStep] = useState(0);
  const [clearingAll, setClearingAll] = useState(false);
  const [selectedClientSummary, setSelectedClientSummary] = useState(null);
  const [selectedClientSummaryLoading, setSelectedClientSummaryLoading] = useState(false);
  const lastLinkedSyncAtRef = useRef(0);

  const currentUserId = activeUserId || user?.uid;
  const isClientView = !!activeUserId && activeUserId !== user?.uid;
  const showAdminOverview = isAdmin && !isClientView && !!user?.uid;

  const broadcastNutritionSync = () => {
    if (typeof window === 'undefined') return;
    const signalValue = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    localStorage.setItem(NUTRITION_SYNC_SIGNAL_KEY, signalValue);
  };

  const resolveProfileSnapshot = useCallback(async (uid) => {
    if (!uid) return null;

    if (isAdmin && uid !== user?.uid) {
      try {
        const clientProfile = await getClient(uid);
        if (clientProfile) return clientProfile;
      } catch {
        // Fall through to users lookup.
      }
    }

    try {
      return await getUserClient(uid);
    } catch {
      return null;
    }
  }, [isAdmin, user?.uid]);

  const fetchData = useCallback(async () => {
    if (!currentUserId) return;

    setLoading(true);

    try {
      if (showAdminOverview) {
        const now = Date.now();
        const shouldSyncLinkedClients = now - lastLinkedSyncAtRef.current > 5 * 60 * 1000;

        const [clientsData, goalData, profileData] = await Promise.all([
          shouldSyncLinkedClients ? syncLinkedClientsForOwner(user.uid) : getClients(user.uid),
          getUserGoal(currentUserId),
          resolveProfileSnapshot(currentUserId),
        ]);

        if (shouldSyncLinkedClients) {
          lastLinkedSyncAtRef.current = now;
        }

        const trackedUserIds = [user.uid, ...clientsData.map((client) => client.id)];
        const allLogs = await getNutritionLogsForUserIds(trackedUserIds, null);

        const ownerNameById = clientsData.reduce((acc, client) => {
          const clientName = client.name || client.email || 'Client';
          acc[client.id] = clientName;
          if (client.linkedUserId) {
            acc[client.linkedUserId] = clientName;
          }
          return acc;
        }, {});

        const adminName = user.displayName || user.email || 'Admin';
        const enrichedLogs = allLogs.map((entry) => ({
          ...entry,
          entryOwnerName:
            entry.userId === user.uid
              ? adminName
              : ownerNameById[entry.userId] || entry.email || 'Client',
        }));

        setLogs(enrichedLogs.reverse());
        setGoal(goalData);
        setProfileSnapshot(profileData);
      } else {
        const [logData, goalData, profileData] = await Promise.all([
          getNutritionLogs(currentUserId, 30),
          getUserGoal(currentUserId),
          resolveProfileSnapshot(currentUserId),
        ]);
        setLogs(logData.reverse());
        setGoal(goalData);
        setProfileSnapshot(profileData);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [currentUserId, resolveProfileSnapshot, showAdminOverview, user?.displayName, user?.email, user?.uid]);

  useEffect(() => {
    if (!currentUserId) return undefined;

    fetchData();

    const intervalMs = showAdminOverview ? ADMIN_SYNC_INTERVAL_MS : MEMBER_SYNC_INTERVAL_MS;
    const intervalId = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      fetchData();
    }, intervalMs);

    const handleVisibilitySync = () => {
      if (document.visibilityState !== 'visible') return;
      fetchData();
    };

    const handleWindowFocus = () => {
      fetchData();
    };

    const handleStorageSync = (event) => {
      if (event.key !== NUTRITION_SYNC_SIGNAL_KEY || !event.newValue) return;
      fetchData();
    };

    document.addEventListener('visibilitychange', handleVisibilitySync);
    window.addEventListener('focus', handleWindowFocus);
    window.addEventListener('storage', handleStorageSync);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilitySync);
      window.removeEventListener('focus', handleWindowFocus);
      window.removeEventListener('storage', handleStorageSync);
    };
  }, [currentUserId, fetchData, showAdminOverview]);

  const sanitizeMacroValue = (name, value) => {
    const digits = value.replace(/\D/g, '');
    if (name === 'carbs') return digits.slice(0, 4);
    if (name === 'protein' || name === 'fats') return digits.slice(0, 3);
    return digits;
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    const sanitizedValue = ['protein', 'carbs', 'fats'].includes(name)
      ? sanitizeMacroValue(name, value)
      : value;
    setForm((p) => ({ ...p, [name]: sanitizedValue }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const protein = Number(form.protein) || 0;
    const carbs = Number(form.carbs) || 0;
    const fats = Number(form.fats) || 0;
    const errs = validateNutritionLog({ protein, carbs, fats });
    if (Object.keys(errs).length) return toast.error(Object.values(errs)[0]);

    const totalCalories = protein * 4 + carbs * 4 + fats * 9;

    setSaving(true);
    try {
      const isAdminCreatedEntry = showAdminOverview;

      await saveNutritionLog({
        userId: currentUserId,
        date: form.date,
        protein,
        carbs,
        fats,
        totalCalories,
        reviewStatus: isAdminCreatedEntry ? 'approved' : 'pending',
        approved: isAdminCreatedEntry,
        reviewedBy: isAdminCreatedEntry ? user?.uid || null : null,
      });
      broadcastNutritionSync();
      toast.success('Nutrition log saved!');
      setForm({ date: todayString(), protein: '', carbs: '', fats: '' });
      await fetchData();
    } catch {
      toast.error('Failed to save');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteClick = (log) => {
    setDeleteModal({ open: true, logId: log.id, logDate: log.date });
  };

  const handleDeleteConfirm = async () => {
    setDeleting(true);
    try {
      await deleteNutritionLog(deleteModal.logId);
      broadcastNutritionSync();
      toast.success('Nutrition log deleted!');
      setDeleteModal({ open: false, logId: null, logDate: '' });
      await fetchData();
    } catch (err) {
      toast.error('Failed to delete');
      console.error(err);
    } finally {
      setDeleting(false);
    }
  };

  const handleDeleteCancel = () => {
    setDeleteModal({ open: false, logId: null, logDate: '' });
  };

  const getReviewStatus = (log) => {
    if (showAdminOverview && log.userId === user?.uid) return 'admin';
    if (log.reviewStatus) return log.reviewStatus;
    return log.approved ? 'approved' : 'pending';
  };

  const reviewFilterOptions = [
    { value: 'all', label: 'All' },
    { value: 'pending', label: 'Pending' },
    { value: 'approved', label: 'Approved' },
    { value: 'rejected', label: 'Rejected' },
  ];

  const reviewStatusClass = (status) => {
    if (status === 'admin') return 'bg-slate-100 text-slate-700';
    if (status === 'approved') return 'bg-emerald-100 text-emerald-700';
    if (status === 'rejected') return 'bg-rose-100 text-rose-700';
    return 'bg-amber-100 text-amber-700';
  };

  const handleReviewAction = async (logEntry, reviewStatus) => {
    const logId = logEntry?.id;
    if (!logId) return;

    setReviewingId(logId);
    try {
      await updateNutritionLogReview(logId, {
        reviewStatus,
        reviewedBy: user?.uid || null,
      });

      setLogs((prev) =>
        prev.map((entry) =>
          entry.id === logId
            ? {
                ...entry,
                reviewStatus,
                approved: reviewStatus === 'approved',
                reviewedBy: user?.uid || null,
              }
            : entry
        )
      );

      if (logEntry.userId && logEntry.userId !== user?.uid) {
        const approved = reviewStatus === 'approved';
        await createNotification({
          recipientRole: 'member',
          recipientUserId: logEntry.userId,
          type: approved ? 'nutrition-review-approved' : 'nutrition-review-rejected',
          title: approved ? 'Nutrition Entry Approved' : 'Nutrition Entry Rejected',
          message: approved
            ? `Your nutrition entry from ${logEntry.date || 'today'} was approved.`
            : `Your nutrition entry from ${logEntry.date || 'today'} was rejected. Please review and resubmit if needed.`,
          metadata: {
            nutritionLogId: logId,
            reviewStatus,
            reviewedBy: user?.uid || null,
            date: logEntry.date || null,
          },
        });
      }

      broadcastNutritionSync();

      toast.success(
        reviewStatus === 'approved' ? 'Nutrition log approved' : reviewStatus === 'rejected' ? 'Nutrition log rejected' : 'Nutrition log set to pending'
      );
    } catch (err) {
      console.error(err);
      toast.error('Failed to update nutrition review status');
    } finally {
      setReviewingId(null);
    }
  };

  const handleClearLogsClick = () => {
    setClearLogsStep(1);
  };

  const handleClearLogsCancel = () => {
    if (clearingAll) return;
    setClearLogsStep(0);
  };

  const handleClearLogsStepOneConfirm = () => {
    setClearLogsStep(2);
  };

  const handleClearLogsConfirm = async () => {
    if (!currentUserId) return;

    setClearingAll(true);
    try {
      const cleared = await clearNutritionLogs(currentUserId);

      if (cleared === 0) {
        toast('No nutrition logs to clear');
      } else {
        toast.success(`Cleared ${cleared} nutrition ${cleared === 1 ? 'log' : 'logs'}`);
      }

      setClearLogsStep(0);
      broadcastNutritionSync();
      await fetchData();
    } catch (err) {
      toast.error('Failed to clear logs');
      console.error(err);
    } finally {
      setClearingAll(false);
    }
  };

  const todayDate = todayString();
  const todayEntries = logs.filter((l) => l.date === todayDate);

  const summarizeEntries = (entries) =>
    entries.reduce(
      (acc, entry) => ({
        totalCalories: acc.totalCalories + (Number(entry.totalCalories) || 0),
        protein: acc.protein + (Number(entry.protein) || 0),
        carbs: acc.carbs + (Number(entry.carbs) || 0),
        fats: acc.fats + (Number(entry.fats) || 0),
        count: acc.count + 1,
      }),
      { totalCalories: 0, protein: 0, carbs: 0, fats: 0, count: 0 }
    );

  const currentUserTodaySummary = summarizeEntries(
    showAdminOverview ? todayEntries.filter((entry) => entry.userId === user?.uid) : todayEntries
  );
  const selectedClientTodaySummary = summarizeEntries(
    showAdminOverview && selectedClientSummary?.userId
      ? todayEntries.filter((entry) => entry.userId === selectedClientSummary.userId)
      : []
  );

  const filteredLogs = [...logs]
    .reverse()
    .filter((entry) => reviewFilter === 'all' || getReviewStatus(entry) === reviewFilter);
  const { targetCalories: targetCal, targetMacros } = useMemo(
    () => resolveTargetsFromGoalAndProfile(goal, profileSnapshot),
    [goal, profileSnapshot]
  );

  const selectedClientSummaryTargets = selectedClientSummary?.targets || {
    targetCalories: 0,
    targetMacros: EMPTY_TARGET_MACROS,
  };

  const selectedClientTargetCal = toNumber(selectedClientSummaryTargets.targetCalories, 0);
  const selectedClientRemainingCalories = selectedClientTargetCal - selectedClientTodaySummary.totalCalories;
  const selectedClientProgressPct =
    selectedClientTargetCal > 0 ? Math.round((selectedClientTodaySummary.totalCalories / selectedClientTargetCal) * 100) : 0;

  const showNameColumn = showAdminOverview;
  const tableColumnCount = showNameColumn ? 8 : 7;

  const getEntryOwnerName = (entry) => {
    if (entry.userId === user?.uid) return user?.displayName || user?.email || 'Admin';
    return entry.entryOwnerName || 'Client';
  };

  const handleSelectClientSummary = async (entry) => {
    const selectedUserId = entry?.userId;
    if (!selectedUserId || selectedUserId === user?.uid) return;

    setSelectedClientSummaryLoading(true);

    try {
      const [selectedGoal, selectedProfile] = await Promise.all([
        getUserGoal(selectedUserId),
        resolveProfileSnapshot(selectedUserId),
      ]);

      const targets = resolveTargetsFromGoalAndProfile(selectedGoal, selectedProfile);
      setSelectedClientSummary({
        userId: selectedUserId,
        name: getEntryOwnerName(entry),
        targets,
      });
    } catch (err) {
      console.error(err);
      setSelectedClientSummary({
        userId: selectedUserId,
        name: getEntryOwnerName(entry),
        targets: {
          targetCalories: 0,
          targetMacros: EMPTY_TARGET_MACROS,
        },
      });
      toast.error('Unable to load selected client summary targets');
    } finally {
      setSelectedClientSummaryLoading(false);
    }
  };

  const handleClearClientSummarySelection = () => {
    setSelectedClientSummary(null);
  };

  const inputClass =
    'w-full px-4 py-3 rounded-lg bg-rose-50 border border-red-200 text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-400 focus:border-transparent';

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold">Nutrition Log</h1>
        <p className="text-slate-600 text-sm mt-1">
          {showAdminOverview ? 'Track your macros and review client nutrition submissions' : 'Track your daily macros and calories'}
        </p>
      </div>

      {/* Today summary */}
      <div className={`grid gap-4 ${showAdminOverview ? 'md:grid-cols-2' : 'grid-cols-1'}`}>
        <div className="bg-white rounded-2xl p-6 ring-1 ring-red-100">
          <h2 className="text-lg font-semibold mb-1">Today's Summary</h2>
          <p className="text-xs text-slate-500 mb-3">{showAdminOverview ? 'Admin summary' : 'Your daily summary'}</p>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 text-center">
            <div>
              <p className="text-slate-600 text-xs">Calories</p>
              <p className="text-xl font-bold text-red-700">{formatNumber(currentUserTodaySummary.totalCalories)}</p>
              <p className="text-xs text-slate-500">/ {formatNumber(targetCal)}</p>
            </div>
            <div>
              <p className="text-slate-600 text-xs">Protein</p>
              <p className="text-xl font-bold">{formatNumber(currentUserTodaySummary.protein)}g</p>
              <p className="text-xs text-slate-500">Target {formatNumber(targetMacros.protein || 0)}g</p>
            </div>
            <div>
              <p className="text-slate-600 text-xs">Carbs</p>
              <p className="text-xl font-bold">{formatNumber(currentUserTodaySummary.carbs)}g</p>
              <p className="text-xs text-slate-500">Target {formatNumber(targetMacros.carbs || 0)}g</p>
            </div>
            <div>
              <p className="text-slate-600 text-xs">Fats</p>
              <p className="text-xl font-bold">{formatNumber(currentUserTodaySummary.fats)}g</p>
              <p className="text-xs text-slate-500">Target {formatNumber(targetMacros.fats || 0)}g</p>
            </div>
            <div>
              <p className="text-slate-600 text-xs">Remaining</p>
              <p className={`text-xl font-bold ${targetCal - currentUserTodaySummary.totalCalories >= 0 ? 'text-red-600' : 'text-red-400'}`}>
                {formatNumber(targetCal - currentUserTodaySummary.totalCalories)} kcal
              </p>
              <p className="text-xs text-slate-500">{currentUserTodaySummary.count} {currentUserTodaySummary.count === 1 ? 'entry' : 'entries'}</p>
            </div>
          </div>
          <div className="mt-4">
            <div className="h-3 bg-rose-50 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  currentUserTodaySummary.totalCalories > targetCal ? 'bg-red-500' : 'bg-indigo-500'
                }`}
                style={{ width: `${targetCal > 0 ? Math.min((currentUserTodaySummary.totalCalories / targetCal) * 100, 100) : 0}%` }}
              />
            </div>
            <p className="text-xs text-slate-500 mt-1 text-right">
              {targetCal > 0 ? `${Math.round((currentUserTodaySummary.totalCalories / targetCal) * 100)}% of target` : '0% of target'}
            </p>
          </div>
        </div>

        {showAdminOverview && (
          <div className="bg-white rounded-2xl p-6 ring-1 ring-red-100">
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold mb-1">Client Summary</h2>
                <p className="text-xs text-slate-500">
                  {selectedClientSummary
                    ? `Today's summary for ${selectedClientSummary.name}`
                    : 'Select a client entry from Log History to view summary'}
                </p>
              </div>
              {selectedClientSummary && (
                <button
                  type="button"
                  onClick={handleClearClientSummarySelection}
                  className="rounded-lg bg-rose-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-rose-100"
                >
                  Clear
                </button>
              )}
            </div>

            {selectedClientSummaryLoading ? (
              <div className="flex items-center justify-center py-10">
                <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-red-600" />
              </div>
            ) : selectedClientSummary ? (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 text-center">
                  <div>
                    <p className="text-slate-600 text-xs">Calories</p>
                    <p className="text-xl font-bold text-red-700">{formatNumber(selectedClientTodaySummary.totalCalories)}</p>
                    <p className="text-xs text-slate-500">/ {formatNumber(selectedClientTargetCal)}</p>
                  </div>
                  <div>
                    <p className="text-slate-600 text-xs">Protein</p>
                    <p className="text-xl font-bold">{formatNumber(selectedClientTodaySummary.protein)}g</p>
                    <p className="text-xs text-slate-500">Target {formatNumber(selectedClientSummaryTargets.targetMacros.protein || 0)}g</p>
                  </div>
                  <div>
                    <p className="text-slate-600 text-xs">Carbs</p>
                    <p className="text-xl font-bold">{formatNumber(selectedClientTodaySummary.carbs)}g</p>
                    <p className="text-xs text-slate-500">Target {formatNumber(selectedClientSummaryTargets.targetMacros.carbs || 0)}g</p>
                  </div>
                  <div>
                    <p className="text-slate-600 text-xs">Fats</p>
                    <p className="text-xl font-bold">{formatNumber(selectedClientTodaySummary.fats)}g</p>
                    <p className="text-xs text-slate-500">Target {formatNumber(selectedClientSummaryTargets.targetMacros.fats || 0)}g</p>
                  </div>
                  <div>
                    <p className="text-slate-600 text-xs">Remaining</p>
                    <p className={`text-xl font-bold ${selectedClientRemainingCalories >= 0 ? 'text-red-600' : 'text-red-400'}`}>
                      {formatNumber(selectedClientRemainingCalories)} kcal
                    </p>
                    <p className="text-xs text-slate-500">{selectedClientTodaySummary.count} {selectedClientTodaySummary.count === 1 ? 'entry' : 'entries'}</p>
                  </div>
                </div>

                <div className="mt-4">
                  <div className="h-3 bg-rose-50 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        selectedClientTodaySummary.totalCalories > selectedClientTargetCal ? 'bg-red-500' : 'bg-indigo-500'
                      }`}
                      style={{ width: `${selectedClientTargetCal > 0 ? Math.min((selectedClientTodaySummary.totalCalories / selectedClientTargetCal) * 100, 100) : 0}%` }}
                    />
                  </div>
                  <p className="text-xs text-slate-500 mt-1 text-right">
                    {selectedClientTargetCal > 0 ? `${selectedClientProgressPct}% of target` : '0% of target'}
                  </p>
                </div>
              </>
            ) : (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 text-center">
                  <div>
                    <p className="text-slate-600 text-xs">Calories</p>
                    <p className="text-xl font-bold text-slate-400">—</p>
                    <p className="text-xs text-slate-400">—</p>
                  </div>
                  <div>
                    <p className="text-slate-600 text-xs">Protein</p>
                    <p className="text-xl font-bold text-slate-400">—</p>
                    <p className="text-xs text-slate-400">—</p>
                  </div>
                  <div>
                    <p className="text-slate-600 text-xs">Carbs</p>
                    <p className="text-xl font-bold text-slate-400">—</p>
                    <p className="text-xs text-slate-400">—</p>
                  </div>
                  <div>
                    <p className="text-slate-600 text-xs">Fats</p>
                    <p className="text-xl font-bold text-slate-400">—</p>
                    <p className="text-xs text-slate-400">—</p>
                  </div>
                  <div>
                    <p className="text-slate-600 text-xs">Remaining</p>
                    <p className="text-xl font-bold text-slate-400">—</p>
                    <p className="text-xs text-slate-400">—</p>
                  </div>
                </div>

                <div className="mt-4">
                  <div className="h-3 bg-rose-50 rounded-full overflow-hidden">
                    <div className="h-full rounded-full bg-indigo-500 transition-all duration-500" style={{ width: '0%' }} />
                  </div>
                  <p className="text-xs text-slate-400 mt-1 text-right">0% of target</p>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Input form */}
      <form onSubmit={handleSubmit} className="bg-white rounded-2xl p-6 ring-1 ring-red-100">
        <h2 className="text-lg font-semibold mb-4">Add Entry</h2>
        <div className="grid sm:grid-cols-5 gap-4">
          <div>
            <label className="block text-sm text-slate-600 mb-1">Date</label>
            <input type="date" name="date" value={form.date} onChange={handleChange} className={inputClass} required />
          </div>
          <div>
            <label className="block text-sm text-slate-600 mb-1">Protein (g)</label>
            <input
              type="number"
              name="protein"
              value={form.protein}
              onChange={handleChange}
              placeholder="150"
              className={inputClass}
              min="0"
              max="999"
              required
            />
          </div>
          <div>
            <label className="block text-sm text-slate-600 mb-1">Carbs (g)</label>
            <input
              type="number"
              name="carbs"
              value={form.carbs}
              onChange={handleChange}
              placeholder="230"
              className={inputClass}
              min="0"
              max="9999"
              required
            />
          </div>
          <div>
            <label className="block text-sm text-slate-600 mb-1">Fats (g)</label>
            <input
              type="number"
              name="fats"
              value={form.fats}
              onChange={handleChange}
              placeholder="55"
              className={inputClass}
              min="0"
              max="999"
              required
            />
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              disabled={saving}
              className="w-full py-3 rounded-lg bg-red-700 hover:bg-red-800 disabled:opacity-50 text-white font-semibold transition-colors"
            >
              {saving ? 'Saving…' : 'Log'}
            </button>
          </div>
        </div>
      </form>

      {loading ? (
        <div className="flex justify-center py-12">
          <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-red-600" />
        </div>
      ) : logs.length === 0 ? (
        <div className="text-center text-slate-500 py-12">No nutrition logs yet. Start tracking above!</div>
      ) : (
        <>
          {/* Stacked bar chart */}
          <div className="bg-white rounded-2xl p-6 ring-1 ring-red-100">
            <h2 className="text-lg font-semibold mb-4">Macro Intake Over Time</h2>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={logs}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#374151" />
                  <XAxis dataKey="date" tick={{ fill: '#9ca3af', fontSize: 12 }} />
                  <YAxis tick={{ fill: '#9ca3af', fontSize: 12 }} />
                  <Tooltip cursor={false} contentStyle={{ backgroundColor: '#1f2937', border: 'none', borderRadius: 8 }} />
                  <Legend />
                  <Bar dataKey="protein" stackId="a" fill="#6366f1" radius={[0, 0, 0, 0]} />
                  <Bar dataKey="carbs" stackId="a" fill="#22d3ee" />
                  <Bar dataKey="fats" stackId="a" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Log table */}
          <div className="bg-white rounded-2xl p-6 ring-1 ring-red-100">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">Log History</h2>
                {isAdmin && (
                  <div className="mt-2 inline-flex flex-wrap gap-2 rounded-lg bg-rose-50 p-1">
                    {reviewFilterOptions.map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => setReviewFilter(option.value)}
                        className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                          reviewFilter === option.value
                            ? 'bg-red-700 text-white'
                            : 'text-slate-600 hover:bg-rose-100 hover:text-red-700'
                        }`}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={handleClearLogsClick}
                disabled={clearingAll || deleting}
                className="inline-flex items-center gap-2 rounded-lg bg-red-700 hover:bg-red-800 disabled:opacity-50 text-white px-3 py-2 text-xs font-semibold transition-colors"
              >
                <HiOutlineTrash size={14} />
                {clearingAll ? 'Clearing...' : 'Clear Logs'}
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-slate-600 border-b border-red-100">
                  <tr>
                    <th className="pb-2 pr-4">Date</th>
                    {showNameColumn && <th className="pb-2 pr-4">Name</th>}
                    <th className="pb-2 pr-4">Protein</th>
                    <th className="pb-2 pr-4">Carbs</th>
                    <th className="pb-2 pr-4">Fats</th>
                    <th className="pb-2 pr-4">Total Calories</th>
                    <th className="pb-2 pr-4">Review</th>
                    <th className="pb-2 pr-4">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredLogs.length === 0 ? (
                    <tr>
                      <td colSpan={tableColumnCount} className="py-6 text-center text-slate-500">
                        No nutrition logs match the selected review filter.
                      </td>
                    </tr>
                  ) : (
                    filteredLogs.map((l) => {
                      const isEntryCreatedByAdmin = isAdmin && l.userId === user?.uid;
                      const isEntryCreatedByClient = isAdmin && l.userId !== user?.uid;
                      const reviewStatus = getReviewStatus(l);

                      return (
                        <tr key={l.id} className="border-b border-red-100/50">
                          <td className="py-2 pr-4 text-slate-600">{l.date}</td>
                          {showNameColumn && <td className="py-2 pr-4 font-medium text-slate-700">{getEntryOwnerName(l)}</td>}
                          <td className="py-2 pr-4">{l.protein}g</td>
                          <td className="py-2 pr-4">{l.carbs}g</td>
                          <td className="py-2 pr-4">{l.fats}g</td>
                          <td className="py-2 pr-4 font-semibold text-red-700">{formatNumber(l.totalCalories)} kcal</td>
                          <td className="py-2 pr-4">
                            <span
                              className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${reviewStatusClass(reviewStatus)}`}
                            >
                              {reviewStatus === 'admin' ? 'Admin' : reviewStatus}
                            </span>
                          </td>
                          <td className="py-2 pr-4">
                            <div className="flex flex-wrap gap-2">
                              {isEntryCreatedByClient && reviewStatus === 'pending' && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleSelectClientSummary(l)}
                                    disabled={selectedClientSummaryLoading || clearingAll || deleting || reviewingId === l.id}
                                    className="inline-flex items-center gap-1 rounded-lg bg-indigo-100 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 transition-colors hover:bg-indigo-200 disabled:opacity-50"
                                    title="View this client's summary"
                                  >
                                    View Summary
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleReviewAction(l, 'approved')}
                                    disabled={clearingAll || deleting || reviewingId === l.id}
                                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-100 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-200 disabled:opacity-50"
                                    title="Approve log"
                                  >
                                    <HiOutlineCheck size={14} />
                                    Approve
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleReviewAction(l, 'rejected')}
                                    disabled={clearingAll || deleting || reviewingId === l.id}
                                    className="inline-flex items-center gap-1 rounded-lg bg-rose-100 px-2.5 py-1.5 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-200 disabled:opacity-50"
                                    title="Reject log"
                                  >
                                    <HiOutlineX size={14} />
                                    Reject
                                  </button>
                                </>
                              )}

                              {isEntryCreatedByClient && reviewStatus !== 'pending' && (
                                <button
                                  type="button"
                                  onClick={() => handleSelectClientSummary(l)}
                                  disabled={selectedClientSummaryLoading || clearingAll || deleting || reviewingId === l.id}
                                  className="inline-flex items-center gap-1 rounded-lg bg-indigo-100 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 transition-colors hover:bg-indigo-200 disabled:opacity-50"
                                  title="View this client's summary"
                                >
                                  View Summary
                                </button>
                              )}

                              {(!isAdmin || isEntryCreatedByAdmin) && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteClick(l)}
                                  disabled={clearingAll || deleting || reviewingId === l.id}
                                  className="p-2 rounded-lg bg-red-600/10 hover:bg-red-600/20 text-red-400 transition-colors disabled:opacity-50"
                                  title="Delete log"
                                >
                                  <HiOutlineTrash size={16} />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      <ConfirmModal
        isOpen={deleteModal.open}
        onClose={handleDeleteCancel}
        onConfirm={handleDeleteConfirm}
        title="Delete Nutrition Log"
        message={`Are you sure you want to delete the log from ${deleteModal.logDate}? This action cannot be undone.`}
        loading={deleting}
      />
      <ConfirmModal
        isOpen={clearLogsStep === 1}
        onClose={handleClearLogsCancel}
        onConfirm={handleClearLogsStepOneConfirm}
        title="Clear Nutrition Logs"
        message="Clear all entries in Log History? This action cannot be undone."
        loading={clearingAll}
        confirmLabel="Continue"
        loadingLabel="Please wait..."
      />
      <ConfirmModal
        isOpen={clearLogsStep === 2}
        onClose={handleClearLogsCancel}
        onConfirm={handleClearLogsConfirm}
        title="Final Verification"
        message="Please confirm one more time to clear all nutrition logs."
        loading={clearingAll}
        confirmLabel="Clear Logs"
        loadingLabel="Clearing..."
      />
    </div>
  );
}



