import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useActiveUser } from '../context/useActiveUser';
import { useTheme } from '../context/useTheme';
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
import { formatNumber } from '../utils/formatters';
import { calculateAll } from '../utils/calculators';
import toast from 'react-hot-toast';
import ConfirmModal from '../components/Common/ConfirmModal';
import DatePicker from '../components/ui/DatePicker';
import { HiOutlineCheck, HiOutlineTrash, HiOutlineX } from 'react-icons/hi';
import { RefreshCw } from 'lucide-react';
import { motion as Motion, useReducedMotion } from 'motion/react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';

const ADMIN_SYNC_INTERVAL_MS = 15000;
const MEMBER_SYNC_INTERVAL_MS = 20000;
const NUTRITION_SYNC_SIGNAL_KEY = 'nutrition_sync_signal';
const EMPTY_TARGET_MACROS = { protein: 0, carbs: 0, fats: 0 };

const formatOwnerDisplayName = (name) => {
  if (!name) return 'Client';
  if (name.includes('@')) return name;
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
};

const parseLocalYMD = (value) => {
  if (typeof value !== 'string') return null;
  const parts = value.split('-').map((part) => Number(part));
  if (parts.length !== 3 || parts.some((p) => !Number.isFinite(p))) return null;
  const [year, month, day] = parts;
  if (month < 1 || month > 12 || day < 1) return null;
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  return date;
};

const formatLocalYMD = (date) => {
  if (!date) return '';
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const localToday = () => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
};

const localTodayYMD = () => formatLocalYMD(localToday());

const friendlyLocalDate = (raw) => {
  const date = parseLocalYMD(raw);
  if (!date) return String(raw);
  return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
};

const shortLocalDate = (raw) => {
  const date = parseLocalYMD(raw);
  if (!date) return String(raw);
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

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

function MacroSummaryCard({
  title,
  subtitle,
  summary,
  targetCalories,
  targetMacros,
  count,
  progressPct,
  overTarget,
  onClear,
  isDark,
  placeholder = false,
}) {
  const fillUnder = isDark ? '#e4e4e7' : '#1e293b';
  const fillOver = isDark ? '#ef4444' : '#dc2626';
  const remaining = targetCalories - summary.totalCalories;
  const remainingOnTrack = remaining >= 0;

  return (
    <div className="flex h-full flex-col bg-surface rounded-2xl border border-border-subtle p-6 shadow-sm">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-text-primary mb-1">{title}</h2>
          <p className="text-xs text-text-muted">{subtitle}</p>
        </div>
        {onClear ? (
          <button
            type="button"
            onClick={onClear}
            className="rounded-lg bg-surface border border-border-default px-3 py-1.5 text-xs font-semibold text-text-secondary transition-colors hover:border-accent hover:text-accent"
          >
            Clear
          </button>
        ) : null}
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="bg-surface-muted rounded-xl p-3 border border-border-subtle">
          <p className="text-text-muted text-xs">Calories</p>
          <p className="mt-0.5 text-xl font-bold tabular-nums text-text-primary">{placeholder ? '—' : formatNumber(summary.totalCalories)}</p>
          <p className="text-xs text-text-muted tabular-nums">/ {placeholder ? '—' : formatNumber(targetCalories)}</p>
        </div>
        <div className="bg-surface-muted rounded-xl p-3 border border-border-subtle">
          <p className="text-text-muted text-xs">Protein</p>
          <p className="mt-0.5 text-xl font-bold tabular-nums text-text-primary">{placeholder ? '—' : `${formatNumber(summary.protein)}g`}</p>
          <p className="text-xs text-text-muted tabular-nums">{placeholder ? '—' : `Target ${formatNumber(targetMacros.protein || 0)}g`}</p>
        </div>
        <div className="bg-surface-muted rounded-xl p-3 border border-border-subtle">
          <p className="text-text-muted text-xs">Carbs</p>
          <p className="mt-0.5 text-xl font-bold tabular-nums text-text-primary">{placeholder ? '—' : `${formatNumber(summary.carbs)}g`}</p>
          <p className="text-xs text-text-muted tabular-nums">{placeholder ? '—' : `Target ${formatNumber(targetMacros.carbs || 0)}g`}</p>
        </div>
        <div className="bg-surface-muted rounded-xl p-3 border border-border-subtle">
          <p className="text-text-muted text-xs">Fats</p>
          <p className="mt-0.5 text-xl font-bold tabular-nums text-text-primary">{placeholder ? '—' : `${formatNumber(summary.fats)}g`}</p>
          <p className="text-xs text-text-muted tabular-nums">{placeholder ? '—' : `Target ${formatNumber(targetMacros.fats || 0)}g`}</p>
        </div>
        <div className="bg-surface-muted rounded-xl p-3 border border-border-subtle">
          <p className="text-text-muted text-xs">Remaining</p>
          <p className={`mt-0.5 text-lg sm:text-xl font-bold tabular-nums whitespace-nowrap ${placeholder ? 'text-text-muted' : remainingOnTrack ? 'text-success' : 'text-danger'}`}>
            {placeholder ? '—' : formatNumber(remaining)}
            {placeholder ? null : <span className="ml-0.5 text-xs font-medium text-text-muted">kcal</span>}
          </p>
          <p className="text-xs text-text-muted tabular-nums">{placeholder ? '—' : `${count} ${count === 1 ? 'entry' : 'entries'}`}</p>
        </div>
      </div>
      <div className="mt-auto pt-4">
        <div className="h-2.5 bg-surface-muted rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-500 ${overTarget ? '' : ''}`}
            style={{
              width: `${targetCalories > 0 ? Math.min((summary.totalCalories / targetCalories) * 100, 100) : 0}%`,
              backgroundColor: overTarget ? fillOver : fillUnder,
            }}
          />
        </div>
        <p className="text-xs text-text-muted mt-1 text-right tabular-nums">
          {targetCalories > 0 ? `${progressPct}% of target` : '0% of target'}
        </p>
      </div>
    </div>
  );
}

export default function NutritionPage() {
  const { user, isAdmin } = useAuth();
  const { theme } = useTheme();
  const { activeUserId } = useActiveUser();
  const [logs, setLogs] = useState([]);
  const [goal, setGoal] = useState(null);
  const [profileSnapshot, setProfileSnapshot] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ date: localTodayYMD(), protein: '', carbs: '', fats: '' });
  const [deleteModal, setDeleteModal] = useState({ open: false, logId: null, logDate: '' });
  const [deleting, setDeleting] = useState(false);
  const [reviewingId, setReviewingId] = useState(null);
  const [reviewFilter, setReviewFilter] = useState('all');
  const [clearLogsStep, setClearLogsStep] = useState(0);
  const [clearingAll, setClearingAll] = useState(false);
  const [selectedClientSummary, setSelectedClientSummary] = useState(null);
  const [selectedClientSummaryLoading, setSelectedClientSummaryLoading] = useState(false);
  const [formErrors, setFormErrors] = useState({ date: '', protein: '', carbs: '', fats: '' });
  const proteinRef = useRef(null);
  const carbsRef = useRef(null);
  const fatsRef = useRef(null);
  const lastLinkedSyncAtRef = useRef(0);
  const inFlightRef = useRef(false);
  const mountedRef = useRef(true);
  const lastFetchAtRef = useRef(0);

  const currentUserId = activeUserId || user?.uid;
  const isClientView = !!activeUserId && activeUserId !== user?.uid;
  const showAdminOverview = isAdmin && !isClientView && !!user?.uid;
  const isDark = theme === 'dark';

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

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

  const fetchData = useCallback(async ({ silent = false } = {}) => {
    if (!currentUserId) return;
    if (inFlightRef.current) return;

    inFlightRef.current = true;

    if (!silent) {
      if (mountedRef.current) setLoading(true);
    } else if (mountedRef.current) {
      setIsSyncing(true);
    }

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

        if (!mountedRef.current) return;
        setLogs(enrichedLogs.reverse());
        setGoal(goalData);
        setProfileSnapshot(profileData);
      } else {
        const [logData, goalData, profileData] = await Promise.all([
          getNutritionLogs(currentUserId, 30),
          getUserGoal(currentUserId),
          resolveProfileSnapshot(currentUserId),
        ]);
        if (!mountedRef.current) return;
        setLogs(logData.reverse());
        setGoal(goalData);
        setProfileSnapshot(profileData);
      }
    } catch {
      console.error('Failed to load nutrition logs');
    } finally {
      inFlightRef.current = false;
      if (mountedRef.current) {
        if (!silent) {
          setLoading(false);
        } else {
          setIsSyncing(false);
        }
      }
    }
  }, [currentUserId, resolveProfileSnapshot, showAdminOverview, user?.displayName, user?.email, user?.uid]);

  useEffect(() => {
    if (!currentUserId) return undefined;

    fetchData();

    const intervalMs = showAdminOverview ? ADMIN_SYNC_INTERVAL_MS : MEMBER_SYNC_INTERVAL_MS;
    const intervalId = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      fetchData({ silent: true });
    }, intervalMs);

    const handleVisibilitySync = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - lastFetchAtRef.current < 5000) return;
      lastFetchAtRef.current = Date.now();
      fetchData({ silent: true });
    };

    const handleWindowFocus = () => {
      if (Date.now() - lastFetchAtRef.current < 5000) return;
      lastFetchAtRef.current = Date.now();
      fetchData({ silent: true });
    };

    const handleStorageSync = (event) => {
      if (event.key !== NUTRITION_SYNC_SIGNAL_KEY || !event.newValue) return;
      fetchData({ silent: true });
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
    setFormErrors((prev) => ({ ...prev, [name]: '' }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;

    const protein = Number(form.protein) || 0;
    const carbs = Number(form.carbs) || 0;
    const fats = Number(form.fats) || 0;

    const errors = { date: '', protein: '', carbs: '', fats: '' };
    const dateObj = parseLocalYMD(form.date);
    if (!dateObj) {
      errors.date = 'Enter a valid date (YYYY-MM-DD)';
    } else if (dateObj > localToday()) {
      errors.date = 'Date cannot be in the future';
    }
    if (!form.protein) errors.protein = 'Enter protein (g)';
    if (!form.carbs) errors.carbs = 'Enter carbs (g)';
    if (!form.fats) errors.fats = 'Enter fats (g)';

    const errs = validateNutritionLog({ protein, carbs, fats });
    if (errs.protein) errors.protein = errors.protein || errs.protein;
    if (errs.carbs) errors.carbs = errors.carbs || errs.carbs;
    if (errs.fats) errors.fats = errors.fats || errs.fats;

    if (errors.date || errors.protein || errors.carbs || errors.fats) {
      setFormErrors(errors);
      if (errors.date) {
        document.getElementById('nutrition-date')?.focus();
      } else if (errors.protein) {
        proteinRef.current?.focus();
      } else if (errors.carbs) {
        carbsRef.current?.focus();
      } else {
        fatsRef.current?.focus();
      }
      return;
    }
    setFormErrors({ date: '', protein: '', carbs: '', fats: '' });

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
      setForm({ date: localTodayYMD(), protein: '', carbs: '', fats: '' });
      await fetchData({ silent: true });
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
      await fetchData({ silent: true });
    } catch {
      toast.error('Failed to delete');
      console.error('Failed to delete nutrition log');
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
    if (status === 'admin') return 'bg-[rgba(148,163,184,0.14)] text-text-secondary border border-border-subtle';
    if (status === 'approved') return 'bg-[rgba(16,185,129,0.14)] text-emerald-600 border border-transparent';
    if (status === 'rejected') return 'bg-[rgba(239,68,68,0.14)] text-red-600 border border-transparent';
    return 'bg-[rgba(245,158,11,0.14)] text-amber-600 border border-transparent';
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
    } catch {
      console.error('Failed to update nutrition review');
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
      await fetchData({ silent: true });
    } catch {
      toast.error('Failed to clear logs');
      console.error('Failed to clear nutrition logs');
    } finally {
      setClearingAll(false);
    }
  };

  const todayDate = localTodayYMD();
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
    } catch {
      console.error('Failed to load client summary');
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

  const handleManualRefresh = () => {
    if (inFlightRef.current) return;
    lastFetchAtRef.current = Date.now();
    fetchData({ silent: true });
  };

  const inputClass =
    'w-full px-4 py-3 rounded-lg bg-surface border border-border-default text-text-primary placeholder:text-text-muted focus:outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/15';

  const proteinPreview = Number(form.protein) || 0;
  const carbsPreview = Number(form.carbs) || 0;
  const fatsPreview = Number(form.fats) || 0;
  const previewKcal = proteinPreview * 4 + carbsPreview * 4 + fatsPreview * 9;

  const macroColors =
    isDark
      ? { protein: '#ef4444', carbs: '#e2e8f0', fats: '#f59e0b' }
      : { protein: '#dc2626', carbs: '#1e293b', fats: '#d97706' };
  const legendOrder = { protein: 0, carbs: 1, fats: 2 };

  const spanYears = new Set(logs.map((e) => parseLocalYMD(e.date)?.getFullYear()).filter(Boolean));
  const multiYear = spanYears.size > 1;
  const chartTick = (raw) => (multiYear ? friendlyLocalDate(raw) : shortLocalDate(raw));

  const CustomTooltip = ({ active, payload, label }) => {
    if (!active || !payload || payload.length === 0) return null;
    const entry = payload[0]?.payload;
    const total = Number(entry?.totalCalories) || 0;
    const proteinVal = Number(entry?.protein) || 0;
    const carbsVal = Number(entry?.carbs) || 0;
    const fatsVal = Number(entry?.fats) || 0;
    const showOwner = showAdminOverview && entry?.userId && entry.userId !== user?.uid;
    return (
      <div
        className={`rounded-lg border p-3 text-xs shadow-lg ${
          isDark ? 'bg-[#09090d] border-[rgba(255,255,255,0.09)]' : 'bg-white border-[#e2e8f0]'
        }`}
      >
        <p className="font-medium tabular-nums text-text-primary">{friendlyLocalDate(label)}</p>
        {showOwner ? <p className="mt-0.5 text-text-muted tabular-nums">{getEntryOwnerName(entry)}</p> : null}
        <ul className="mt-1 space-y-0.5">
          <li className="tabular-nums text-text-secondary">Protein: {formatNumber(proteinVal)}g</li>
          <li className="tabular-nums text-text-secondary">Carbs: {formatNumber(carbsVal)}g</li>
          <li className="tabular-nums text-text-secondary">Fats: {formatNumber(fatsVal)}g</li>
        </ul>
        <p className="mt-1.5 border-t border-border-subtle pt-1.5 font-semibold tabular-nums text-text-primary">
          Total: {formatNumber(total)} kcal
        </p>
      </div>
    );
  };

  const shouldReduce = useReducedMotion();
  const fadeIn = (delay = 0) =>
    shouldReduce
      ? {}
      : {
          initial: { opacity: 0, y: 12 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.32, delay },
        };

  return (
    <div className="space-y-8">
      <Motion.div {...fadeIn(0)}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-accent">
              <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
              {showAdminOverview ? 'MACROS & REVIEW' : 'DAILY TRACKING'}
            </p>
            <h1 className="mt-1 text-2xl font-bold text-text-primary">Nutrition Log</h1>
            <p className="text-text-secondary text-sm mt-1">
              {showAdminOverview ? 'Track your macros and review client nutrition submissions' : 'Track your daily macros and calories'}
            </p>
          </div>
          <button
            type="button"
            aria-label="Refresh nutrition logs"
            onClick={handleManualRefresh}
            disabled={inFlightRef.current}
            className="inline-flex items-center gap-2 rounded-xl border border-border-default bg-surface px-4 py-2.5 text-xs font-semibold text-text-secondary transition-colors hover:border-accent hover:text-accent disabled:opacity-60 disabled:cursor-not-allowed"
          >
            <RefreshCw className={`h-4 w-4 ${isSyncing ? 'animate-spin' : ''}`} aria-hidden="true" />
            {isSyncing ? <span>Syncing…</span> : null}
          </button>
        </div>
      </Motion.div>

      <Motion.div {...fadeIn(0.04)}>
        <div className={`grid gap-4 ${showAdminOverview ? 'md:grid-cols-2' : 'grid-cols-1'}`}>
          <MacroSummaryCard
            title="Today's Summary"
            subtitle={showAdminOverview ? 'Admin summary' : 'Your daily summary'}
            summary={currentUserTodaySummary}
            targetCalories={targetCal}
            targetMacros={targetMacros}
            count={currentUserTodaySummary.count}
            progressPct={
              targetCal > 0 ? Math.round((currentUserTodaySummary.totalCalories / targetCal) * 100) : 0
            }
            overTarget={currentUserTodaySummary.totalCalories > targetCal}
            isDark={isDark}
          />

          {showAdminOverview &&
            (selectedClientSummaryLoading ? (
              <div className="bg-surface rounded-2xl border border-border-subtle p-6 shadow-sm flex items-center justify-center py-10">
                <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-red-600" />
              </div>
            ) : selectedClientSummary ? (
              <MacroSummaryCard
                title="Client Summary"
                subtitle={`Today's summary for ${formatOwnerDisplayName(selectedClientSummary.name)}`}
                summary={selectedClientTodaySummary}
                targetCalories={selectedClientTargetCal}
                targetMacros={selectedClientSummaryTargets.targetMacros}
                count={selectedClientTodaySummary.count}
                progressPct={selectedClientProgressPct}
                overTarget={selectedClientTodaySummary.totalCalories > selectedClientTargetCal}
                isDark={isDark}
                onClear={handleClearClientSummarySelection}
              />
            ) : (
              <MacroSummaryCard
                title="Client Summary"
                subtitle="Select a client entry from Log History to view summary"
                summary={{ totalCalories: 0, protein: 0, carbs: 0, fats: 0, count: 0 }}
                targetCalories={0}
                targetMacros={EMPTY_TARGET_MACROS}
                count={0}
                progressPct={0}
                overTarget={false}
                isDark={isDark}
                placeholder
              />
            ))}
        </div>
      </Motion.div>

      <Motion.div {...fadeIn(0.08)}>
        <form onSubmit={handleSubmit} noValidate className="bg-surface rounded-2xl border border-border-subtle p-6 shadow-sm overflow-visible">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h2 className="text-lg font-semibold text-text-primary">Add Entry</h2>
            {(proteinPreview > 0 || carbsPreview > 0 || fatsPreview > 0) ? (
              <span className="inline-flex rounded-full bg-surface-muted px-2.5 py-1 text-xs font-medium tabular-nums text-text-secondary border border-border-subtle">
                = {formatNumber(previewKcal)} kcal
              </span>
            ) : null}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1.15fr_1fr_1fr_1fr_auto] gap-4 items-end">
            <div className="overflow-visible min-w-0">
              <label className="block text-sm text-text-secondary mb-1" htmlFor="nutrition-date">Date</label>
              <DatePicker
                id="nutrition-date"
                value={form.date}
                onChange={(v) => {
                  setForm((p) => ({ ...p, date: v }));
                  setFormErrors((prev) => ({ ...prev, date: '' }));
                }}
                maxDate={todayDate}
                highlightedDates={logs.filter((l) => l.userId === currentUserId).map((l) => String(l.date || ''))}
                placeholder="Select date"
                ariaInvalid={Boolean(formErrors.date)}
                ariaDescribedBy={formErrors.date ? 'nutrition-date-error' : undefined}
              />
              {formErrors.date ? (
                <p id="nutrition-date-error" role="alert" className="mt-1.5 text-xs text-red-400">{formErrors.date}</p>
              ) : null}
            </div>
            <div className="min-w-0">
              <label className="block text-sm text-text-secondary mb-1" htmlFor="nutrition-protein">Protein (g)</label>
              <input
                id="nutrition-protein"
                ref={proteinRef}
                type="text"
                inputMode="numeric"
                name="protein"
                maxLength={3}
                autoComplete="off"
                value={form.protein}
                onChange={handleChange}
                placeholder="150"
                aria-invalid={Boolean(formErrors.protein)}
                aria-describedby={formErrors.protein ? 'nutrition-protein-error' : undefined}
                className={inputClass}
              />
              {formErrors.protein ? (
                <p id="nutrition-protein-error" role="alert" className="mt-1.5 text-xs text-red-400">{formErrors.protein}</p>
              ) : null}
            </div>
            <div className="min-w-0">
              <label className="block text-sm text-text-secondary mb-1" htmlFor="nutrition-carbs">Carbs (g)</label>
              <input
                id="nutrition-carbs"
                ref={carbsRef}
                type="text"
                inputMode="numeric"
                name="carbs"
                maxLength={4}
                autoComplete="off"
                value={form.carbs}
                onChange={handleChange}
                placeholder="230"
                aria-invalid={Boolean(formErrors.carbs)}
                aria-describedby={formErrors.carbs ? 'nutrition-carbs-error' : undefined}
                className={inputClass}
              />
              {formErrors.carbs ? (
                <p id="nutrition-carbs-error" role="alert" className="mt-1.5 text-xs text-red-400">{formErrors.carbs}</p>
              ) : null}
            </div>
            <div className="min-w-0">
              <label className="block text-sm text-text-secondary mb-1" htmlFor="nutrition-fats">Fats (g)</label>
              <input
                id="nutrition-fats"
                ref={fatsRef}
                type="text"
                inputMode="numeric"
                name="fats"
                maxLength={3}
                autoComplete="off"
                value={form.fats}
                onChange={handleChange}
                placeholder="55"
                aria-invalid={Boolean(formErrors.fats)}
                aria-describedby={formErrors.fats ? 'nutrition-fats-error' : undefined}
                className={inputClass}
              />
              {formErrors.fats ? (
                <p id="nutrition-fats-error" role="alert" className="mt-1.5 text-xs text-red-400">{formErrors.fats}</p>
              ) : null}
            </div>
            <div className="min-w-0">
              <button
                type="submit"
                disabled={saving}
                className="w-full py-3 px-6 rounded-xl bg-red-600 hover:bg-red-500 text-white font-semibold transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {saving ? 'Saving…' : 'Log'}
              </button>
            </div>
          </div>
        </form>
      </Motion.div>

      {loading ? (
        <div className="flex justify-center py-12">
          <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-red-600" />
        </div>
      ) : logs.length === 0 ? (
        <div className="text-center text-text-muted py-12">No nutrition logs yet. Start tracking above!</div>
      ) : (
        <>
          <Motion.div {...fadeIn(0.12)}>
            <div className="bg-surface rounded-2xl border border-border-subtle p-6 shadow-sm">
              <h2 className="text-lg font-semibold text-text-primary mb-4">Macro Intake Over Time</h2>
              <div className="h-72 min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={logs}>
                    <CartesianGrid vertical={false} strokeDasharray="3 3" stroke={isDark ? 'rgba(255,255,255,0.09)' : '#e2e8f0'} />
                    <XAxis
                      dataKey="date"
                      tick={{ fill: 'var(--color-text-muted)', fontSize: 11 }}
                      tickFormatter={chartTick}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fill: 'var(--color-text-muted)', fontSize: 11 }}
                      allowDecimals={false}
                      width={36}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip cursor={false} content={<CustomTooltip />} />
                    <Legend formatter={(value) => value.charAt(0).toUpperCase() + value.slice(1)} wrapperStyle={{ color: 'var(--color-text-muted)', fontSize: 11 }} itemSorter={(item) => {
                    const key = String(item?.value ?? item?.dataKey ?? '').toLowerCase();
                    return legendOrder[key] ?? 99;
                  }} />
                    <Bar dataKey="protein" stackId="a" fill={macroColors.protein} radius={[0, 0, 0, 0]} maxBarSize={44} />
                    <Bar dataKey="carbs" stackId="a" fill={macroColors.carbs} radius={[0, 0, 0, 0]} maxBarSize={44} />
                    <Bar dataKey="fats" stackId="a" fill={macroColors.fats} radius={[6, 6, 0, 0]} maxBarSize={44} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </Motion.div>

          <Motion.div {...fadeIn(0.16)}>
            <div className="bg-surface rounded-2xl border border-border-subtle p-6 shadow-sm">
              <div className="mb-4 flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold text-text-primary">Log History</h2>
                  {isAdmin && (
                    <div className="mt-2 inline-flex flex-wrap items-center gap-1 rounded-xl overflow-visible bg-surface-muted p-1 border border-border-subtle">
                      {reviewFilterOptions.map((option) => (
                        <button
                          key={option.value}
                          type="button"
                          aria-pressed={reviewFilter === option.value}
                          onClick={() => setReviewFilter(option.value)}
                          className={`shrink-0 whitespace-nowrap leading-normal rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                            reviewFilter === option.value
                              ? 'bg-red-600 text-white shadow-sm'
                              : 'text-text-secondary hover:text-text-primary'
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
                  aria-label="Clear logs"
                  onClick={handleClearLogsClick}
                  disabled={clearingAll || deleting}
                  className="inline-flex items-center gap-2 rounded-lg border border-border-default bg-surface px-3 py-2 text-xs font-semibold text-text-secondary transition-colors hover:bg-red-600 hover:text-white disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <HiOutlineTrash size={14} />
                  {clearingAll ? 'Clearing...' : 'Clear Logs'}
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="text-text-muted text-[11px] font-semibold uppercase tracking-[0.14em] border-b border-border-subtle">
                    <tr>
                      <th className="px-4 py-3.5 whitespace-nowrap text-left">Date</th>
                      {showNameColumn && <th className="px-4 py-3.5 whitespace-nowrap text-left">Name</th>}
                      <th className="px-4 py-3.5 whitespace-nowrap text-center">Protein</th>
                      <th className="px-4 py-3.5 whitespace-nowrap text-center">Carbs</th>
                      <th className="px-4 py-3.5 whitespace-nowrap text-center">Fats</th>
                      <th className="px-4 py-3.5 whitespace-nowrap text-center tabular-nums">Total Calories</th>
                      <th className="px-4 py-3.5 whitespace-nowrap text-center">Review</th>
                      <th className="px-4 py-3.5 whitespace-nowrap text-center">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredLogs.length === 0 ? (
                      <tr>
                        <td colSpan={tableColumnCount} className="py-6 text-center text-text-muted text-sm">
                          No nutrition logs match the selected review filter.
                        </td>
                      </tr>
                    ) : (
                      filteredLogs.map((l) => {
                        const isEntryCreatedByAdmin = isAdmin && l.userId === user?.uid;
                        const isEntryCreatedByClient = isAdmin && l.userId !== user?.uid;
                        const reviewStatus = getReviewStatus(l);

                        return (
                          <tr key={l.id} className="border-b border-border-subtle/50 hover:bg-surface-muted/50">
                            <td className="px-4 py-3.5 whitespace-nowrap text-left tabular-nums text-text-secondary">{friendlyLocalDate(l.date)}</td>
                            {showNameColumn && <td className="px-4 py-3.5 whitespace-nowrap text-left font-medium text-text-primary">{formatOwnerDisplayName(getEntryOwnerName(l))}</td>}
                            <td className="px-4 py-3.5 whitespace-nowrap text-center tabular-nums text-text-primary">{l.protein}g</td>
                            <td className="px-4 py-3.5 whitespace-nowrap text-center tabular-nums text-text-primary">{l.carbs}g</td>
                            <td className="px-4 py-3.5 whitespace-nowrap text-center tabular-nums text-text-primary">{l.fats}g</td>
                            <td className="px-4 py-3.5 whitespace-nowrap text-center tabular-nums font-semibold text-accent">{formatNumber(l.totalCalories)} kcal</td>
                            <td className="px-4 py-3.5 whitespace-nowrap text-center">
                              <span
                                className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${reviewStatusClass(reviewStatus)}`}
                              >
                                {reviewStatus === 'admin' ? 'Admin' : reviewStatus}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 whitespace-nowrap text-center">
                              <div className="flex flex-wrap items-center justify-center gap-1.5">
                                {isEntryCreatedByClient && reviewStatus === 'pending' && (
                                  <>
                                    <button
                                      type="button"
                                      aria-label={`View summary for ${getEntryOwnerName(l)}`}
                                      onClick={() => handleSelectClientSummary(l)}
                                      disabled={selectedClientSummaryLoading || clearingAll || deleting || reviewingId === l.id}
                                      className="inline-flex items-center gap-1 rounded-lg border border-border-default bg-surface px-2.5 py-1.5 text-xs font-semibold text-text-secondary transition-colors hover:border-accent hover:text-accent disabled:opacity-50"
                                      title="View this client's summary"
                                    >
                                      View Summary
                                    </button>
                                    <button
                                      type="button"
                                      aria-label="Approve log"
                                      onClick={() => handleReviewAction(l, 'approved')}
                                      disabled={clearingAll || deleting || reviewingId === l.id}
                                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-[rgba(16,185,129,0.08)] px-2.5 py-1.5 text-xs font-semibold text-emerald-600 transition-colors hover:bg-[rgba(16,185,129,0.16)] disabled:opacity-50"
                                      title="Approve log"
                                    >
                                      <HiOutlineCheck size={14} />
                                      Approve
                                    </button>
                                    <button
                                      type="button"
                                      aria-label="Reject log"
                                      onClick={() => handleReviewAction(l, 'rejected')}
                                      disabled={clearingAll || deleting || reviewingId === l.id}
                                      className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 bg-[rgba(239,68,68,0.08)] px-2.5 py-1.5 text-xs font-semibold text-red-600 transition-colors hover:bg-[rgba(239,68,68,0.16)] disabled:opacity-50"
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
                                    aria-label={`View summary for ${getEntryOwnerName(l)}`}
                                    onClick={() => handleSelectClientSummary(l)}
                                    disabled={selectedClientSummaryLoading || clearingAll || deleting || reviewingId === l.id}
                                    className="inline-flex items-center gap-1 rounded-lg border border-border-default bg-surface px-2.5 py-1.5 text-xs font-semibold text-text-secondary transition-colors hover:border-accent hover:text-accent disabled:opacity-50"
                                    title="View this client's summary"
                                  >
                                    View Summary
                                  </button>
                                )}

                                {(!isAdmin || isEntryCreatedByAdmin) && (
                                  <button
                                    type="button"
                                    aria-label={`Delete log from ${friendlyLocalDate(l.date)}`}
                                    onClick={() => handleDeleteClick(l)}
                                    disabled={clearingAll || deleting || reviewingId === l.id}
                                    className="p-2 rounded-lg border border-border-default bg-surface text-text-secondary transition-colors hover:border-red-500 hover:text-red-600 disabled:opacity-50"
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
          </Motion.div>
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
        message={showAdminOverview ? 'Clear all of your own entries in Log History? This action cannot be undone.' : 'Clear all entries in Log History? This action cannot be undone.'}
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
