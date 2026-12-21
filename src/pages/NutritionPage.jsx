import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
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
  getFoodLogs,
} from '../services/firestoreService';
import { validateNutritionLog } from '../utils/validators';
import { formatNumber } from '../utils/formatters';
import { resolveUserTargets } from '../utils/resolveUserTargets';
import {
  MEAL_FREQUENCY_OPTIONS,
  WORKOUT_TIMING_OPTIONS,
  calculateMealSplit,
  getRecommendedFrequency,
} from '../utils/mealSplit';
import toast from 'react-hot-toast';
import ConfirmModal from '../components/Common/ConfirmModal';
import HelpTip from '../components/Common/HelpTip';
import DatePicker from '../components/ui/DatePicker';
import {
  AlertTriangle,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Eye,
  Info,
  RefreshCw,
  Trash2,
  Utensils,
  X,
} from 'lucide-react';
import { motion as Motion, useReducedMotion } from 'motion/react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';

const ADMIN_SYNC_INTERVAL_MS = 15000;
const MEMBER_SYNC_INTERVAL_MS = 20000;
const NUTRITION_SYNC_SIGNAL_KEY = 'nutrition_sync_signal';
const EMPTY_TARGET_MACROS = { protein: 0, carbs: 0, fats: 0 };
const HISTORY_PAGE_SIZE = 10;
const MEAL_SPLIT_STORAGE_KEY = 'mf_meal_split_prefs';

const TIMING_LABELS = {
  morning: 'Morning',
  afternoon: 'Afternoon',
  evening: 'Evening',
  rest: 'Rest Day',
};

const readMealSplitPrefs = (key = MEAL_SPLIT_STORAGE_KEY) => {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

const writeMealSplitPrefs = (key = MEAL_SPLIT_STORAGE_KEY, prefs) => {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(prefs));
  } catch {
    // Ignore storage write errors.
  }
};

const buildIntegerTicks = (maxValue) => {
  if (!Number.isFinite(maxValue) || maxValue <= 0) {
    return { max: 100, ticks: [0, 25, 50, 75, 100] };
  }
  const candidates = [50, 100, 200, 250, 500, 1000, 1500, 2000, 2500, 5000];
  const step = candidates.find((candidate) => candidate * 4 >= maxValue) || Math.ceil(maxValue / 4 / 1000) * 1000;
  const max = step * 4;
  return { max, ticks: [0, step, step * 2, step * 3, max] };
};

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

const toNumber = (value, fallback = 0) => {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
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
  const fillUnder = isDark ? '#818cf8' : '#4f46e5';
  const fillOver = isDark ? '#ef4444' : '#dc2626';
  const macroColors = isDark
    ? { protein: '#ef4444', carbs: '#818cf8', fats: '#f59e0b' }
    : { protein: '#dc2626', carbs: '#4f46e5', fats: '#d97706' };
  const remaining = targetCalories - summary.totalCalories;
  const remainingOnTrack = remaining >= 0;
  const remainingAbs = Math.abs(remaining);

  const macroCells = [
    { key: 'protein', label: 'Protein', value: summary.protein, target: targetMacros.protein || 0 },
    { key: 'carbs', label: 'Carbs', value: summary.carbs, target: targetMacros.carbs || 0 },
    { key: 'fats', label: 'Fats', value: summary.fats, target: targetMacros.fats || 0 },
  ];

  return (
    <div className="flex h-full min-w-0 flex-col bg-surface rounded-2xl border border-border-subtle p-6 shadow-sm overflow-hidden">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
            <h2 className="text-lg font-semibold text-text-primary mb-1 flex items-center gap-2">
              {title}
              {!placeholder && <HelpTip term="macroSplit" />}
            </h2>
          <p className="text-xs text-text-muted">{subtitle}</p>
        </div>
        {onClear ? (
          <button
            type="button"
            onClick={onClear}
            className="shrink-0 rounded-lg bg-surface border border-border-default px-3 py-1.5 text-xs font-semibold text-text-secondary transition-colors hover:border-accent hover:text-accent"
          >
            Clear
          </button>
        ) : null}
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 tabular-nums">
        <div className="min-w-0 bg-surface-muted rounded-xl p-3 border border-border-subtle">
          <p className="text-text-muted text-xs">Calories</p>
          <p className="mt-0.5 text-xl font-bold tabular-nums text-text-primary truncate">{placeholder ? '—' : formatNumber(summary.totalCalories)}</p>
          <p className="text-xs text-text-muted tabular-nums">/ {placeholder ? '—' : formatNumber(targetCalories)}</p>
        </div>
        {macroCells.map((macro) => {
          const pct = !placeholder && macro.target > 0 ? Math.min(100, (macro.value / macro.target) * 100) : 0;
          return (
            <div key={macro.key} className="min-w-0 bg-surface-muted rounded-xl p-3 border border-border-subtle">
              <p className="text-text-muted text-xs">{macro.label}</p>
              <p className="mt-0.5 text-xl font-bold tabular-nums text-text-primary truncate">
                {placeholder ? '—' : `${formatNumber(macro.value)}g`}
              </p>
              <p className="text-xs text-text-muted tabular-nums truncate">
                {placeholder ? '—' : `Target ${formatNumber(macro.target)}g`}
              </p>
              <div className="mt-2 h-1.5 rounded-full overflow-hidden bg-surface">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{
                    width: `${pct}%`,
                    backgroundColor: macro.target > 0 && macro.value > macro.target ? fillOver : macroColors[macro.key],
                  }}
                />
              </div>
            </div>
          );
        })}
        <div className="min-w-0 bg-surface-muted rounded-xl p-3 border border-border-subtle">
          <p className="text-text-muted text-xs">Remaining</p>
          <p
            className={`mt-0.5 text-lg sm:text-xl font-bold tabular-nums whitespace-nowrap ${
              placeholder ? 'text-text-muted' : remainingOnTrack ? 'text-success' : 'text-danger'
            }`}
          >
            {placeholder ? (
              '—'
            ) : remainingOnTrack ? (
              <>
                {formatNumber(remainingAbs)}
                <span className="ml-0.5 text-xs font-medium text-text-muted">kcal</span>
              </>
            ) : (
              <>
                {formatNumber(remainingAbs)}
                <span className="ml-1 text-xs font-semibold">kcal over</span>
              </>
            )}
          </p>
          <p className="text-xs text-text-muted tabular-nums">{placeholder ? '—' : `${count} ${count === 1 ? 'entry' : 'entries'}`}</p>
        </div>
      </div>
      <div className="mt-auto pt-4">
        <div className="h-2.5 bg-surface-muted rounded-full overflow-hidden">
          <div
            className="h-full rounded-full transition-all duration-500"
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

function RecommendedMealSplitCard({
  goalType,
  targetCal,
  targetMacros,
  bodyWeightKg,
  isDark,
  defaultExpanded,
  storageKey,
  mealLogs = null,
}) {
  const [prefs] = useState(() => readMealSplitPrefs(storageKey));
  const [expanded, setExpanded] = useState(() =>
    typeof prefs.expanded === 'boolean' ? prefs.expanded : defaultExpanded
  );
  const [frequency, setFrequency] = useState(() => {
    const stored = Number(prefs.frequency);
    return MEAL_FREQUENCY_OPTIONS.includes(stored) ? stored : null;
  });
  const [workoutTiming, setWorkoutTiming] = useState(() =>
    WORKOUT_TIMING_OPTIONS.includes(prefs.workoutTiming) ? prefs.workoutTiming : 'afternoon'
  );
  const [showScience, setShowScience] = useState(false);

  const recommendedFrequency = getRecommendedFrequency(goalType, targetCal);
  const effectiveFrequency = frequency ?? recommendedFrequency;

  const split = useMemo(
    () =>
      calculateMealSplit({
        targetMacros,
        goalType,
        frequency: effectiveFrequency,
        workoutTiming,
        bodyWeightKg,
      }),
    [targetMacros, goalType, effectiveFrequency, workoutTiming, bodyWeightKg]
  );

  const persist = (next) => {
    writeMealSplitPrefs(storageKey, {
      expanded: next.expanded ?? expanded,
      frequency: next.frequency ?? frequency,
      workoutTiming: next.workoutTiming ?? workoutTiming,
    });
  };

  const macroColors = isDark
    ? { protein: '#ef4444', carbs: '#818cf8', fats: '#f59e0b' }
    : { protein: '#dc2626', carbs: '#4f46e5', fats: '#d97706' };

  const goalLabel = {
    cut: 'Cut',
    maintain: 'Maintain',
    leanBulk: 'Lean Bulk',
    bulk: 'Bulk',
  }[goalType] || 'Maintain';

  const gridCols =
    split.meals.length >= 5
      ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5'
      : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4';

  const snackRoleCount = split.meals.filter(
    (meal) => meal.role === 'snack' || meal.role === 'peri' || meal.role === 'evening'
  ).length;

  return (
    <div className="min-w-0 overflow-hidden bg-surface rounded-2xl border border-border-subtle p-5 sm:p-6 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="inline-flex items-center gap-2 text-lg font-semibold text-text-primary">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-accent-subtle text-accent">
                <Utensils size={16} aria-hidden="true" />
              </span>
              Recommended Meal Split
            </h2>
            <span className="inline-flex items-center rounded-full border border-accent/30 bg-accent-subtle px-2.5 py-0.5 text-[11px] font-semibold text-accent">
              {goalLabel}
            </span>
            <HelpTip term="macroSplit" />
            <span className="inline-flex items-center rounded-full border border-border-subtle bg-surface-muted px-2.5 py-0.5 text-[11px] font-semibold text-text-secondary tabular-nums">
              Recommended: {recommendedFrequency} meals
            </span>
          </div>
          <p className="mt-1 text-xs text-text-muted">
            Practical per-meal targets that add up exactly to your daily macros.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            const next = !expanded;
            setExpanded(next);
            persist({ expanded: next });
          }}
          aria-expanded={expanded}
          aria-controls="recommended-meal-split-panel"
          aria-label={expanded ? 'Collapse recommended meal split' : 'Expand recommended meal split'}
          className="shrink-0 rounded-lg border border-border-default bg-surface p-2 text-text-secondary transition-colors hover:border-accent hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          {expanded ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
        </button>
      </div>

      {expanded ? (
        <div id="recommended-meal-split-panel" className="mt-4 space-y-4">
          <div className="flex flex-col gap-3 rounded-xl border border-border-subtle bg-surface-muted/60 p-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-text-muted">Meals</span>
              <div className="inline-flex rounded-full border border-border-subtle bg-surface p-1" role="group" aria-label="Meals per day">
                {MEAL_FREQUENCY_OPTIONS.map((option) => (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={effectiveFrequency === option}
                    onClick={() => {
                      setFrequency(option);
                      persist({ frequency: option });
                    }}
                    className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                      effectiveFrequency === option
                        ? 'bg-accent-subtle text-accent'
                        : 'text-text-secondary hover:text-text-primary'
                    }`}
                  >
                    {option} Meals
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-text-muted">Workout</span>
              <div className="inline-flex flex-wrap gap-1">
                {WORKOUT_TIMING_OPTIONS.map((option) => (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={workoutTiming === option}
                    onClick={() => {
                      setWorkoutTiming(option);
                      persist({ workoutTiming: option });
                    }}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                      workoutTiming === option
                        ? 'border-accent/40 bg-accent-subtle text-accent'
                        : 'border-border-subtle bg-surface text-text-secondary hover:border-accent hover:text-accent'
                    }`}
                  >
                    {TIMING_LABELS[option]}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {split.meals.length === 0 ? (
            <p className="text-sm text-text-secondary">Set target macros above zero to build a meal split.</p>
          ) : (
            <>
              <div className={`grid ${gridCols} gap-3 items-stretch`}>
                {split.meals.map((meal) => {
                  const totalGrams = meal.protein + meal.carbs + meal.fats;
                  const pPct = totalGrams > 0 ? (meal.protein / totalGrams) * 100 : 0;
                  const cPct = totalGrams > 0 ? (meal.carbs / totalGrams) * 100 : 0;
                  const fPct = totalGrams > 0 ? (meal.fats / totalGrams) * 100 : 0;
                  const isSnackRole = meal.role === 'snack' || meal.role === 'peri' || meal.role === 'evening';
                  let loggedCalories = null;
                  if (mealLogs) {
                    if (isSnackRole) {
                      loggedCalories = snackRoleCount === 1 ? (mealLogs.snack?.calories || 0) : null;
                    } else if (['breakfast', 'lunch', 'dinner'].includes(meal.id)) {
                      loggedCalories = mealLogs[meal.id]?.calories || 0;
                    }
                  }
                  const loggedPct =
                    loggedCalories != null && meal.calories > 0
                      ? Math.min(100, (loggedCalories / meal.calories) * 100)
                      : 0;
                  const loggedOver = loggedCalories != null && meal.calories > 0 && loggedCalories > meal.calories;
                  return (
                    <div
                      key={meal.id}
                      className="min-w-0 overflow-hidden rounded-xl border border-border-subtle bg-surface-muted/50 p-3.5 flex flex-col gap-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-text-primary truncate">{meal.name}</p>
                          <p className="text-[11px] text-text-muted tabular-nums">{meal.window}</p>
                        </div>
                        <p className="shrink-0 text-sm font-bold tabular-nums text-accent">{formatNumber(meal.calories)} kcal</p>
                      </div>

                      <div className="flex h-2 w-full overflow-hidden rounded-full bg-surface">
                        <div style={{ width: `${pPct}%`, backgroundColor: macroColors.protein }} />
                        <div style={{ width: `${cPct}%`, backgroundColor: macroColors.carbs }} />
                        <div style={{ width: `${fPct}%`, backgroundColor: macroColors.fats }} />
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] tabular-nums">
                        <span className="font-semibold text-text-primary">P {formatNumber(meal.protein)}g</span>
                        <span className="text-text-muted">·</span>
                        <span className="font-semibold text-text-primary">C {formatNumber(meal.carbs)}g</span>
                        <span className="text-text-muted">·</span>
                        <span className="font-semibold text-text-primary">F {formatNumber(meal.fats)}g</span>
                      </div>

                      {loggedCalories != null ? (
                        <div className="space-y-1">
                          <p className={`text-[11px] tabular-nums ${loggedOver ? 'font-semibold text-danger' : 'text-text-secondary'}`}>
                            Logged: {formatNumber(loggedCalories)} kcal
                          </p>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface">
                            <div
                              className={`h-full rounded-full transition-all duration-500 ${loggedOver ? 'bg-danger' : 'bg-accent'}`}
                              style={{ width: `${loggedPct}%` }}
                            />
                          </div>
                        </div>
                      ) : null}

                      {meal.proteinPerKg != null ? (
                        <span className="inline-flex w-fit items-center rounded-full border border-border-subtle bg-surface px-2 py-0.5 text-[10px] font-semibold tabular-nums text-text-secondary">
                          {meal.proteinPerKg} g/kg protein
                        </span>
                      ) : null}

                      <p className="text-[11px] leading-snug text-text-muted">{meal.tip}</p>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-subtle bg-surface-muted/40 px-3.5 py-2.5 text-xs tabular-nums">
                <span className="text-text-secondary">
                  Sum: <span className="font-semibold text-text-primary">{formatNumber(split.totals.protein)}g P</span> ·{' '}
                  <span className="font-semibold text-text-primary">{formatNumber(split.totals.carbs)}g C</span> ·{' '}
                  <span className="font-semibold text-text-primary">{formatNumber(split.totals.fats)}g F</span> (
                  {formatNumber(split.totals.calories)} kcal)
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-[rgba(16,185,129,0.12)] px-2.5 py-0.5 text-[11px] font-semibold text-emerald-500">
                  <Check size={11} aria-hidden="true" />
                  Exact match
                </span>
              </div>

              <div>
                <button
                  type="button"
                  onClick={() => setShowScience((prev) => !prev)}
                  aria-expanded={showScience}
                  className="inline-flex items-center gap-1.5 rounded-lg px-1 py-1 text-xs font-semibold text-text-secondary transition-colors hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <Info size={13} aria-hidden="true" />
                  Why this split?
                  {showScience ? <ChevronUp size={13} aria-hidden="true" /> : <ChevronDown size={13} aria-hidden="true" />}
                </button>
                {showScience ? (
                  <div className="mt-2 space-y-1.5 rounded-xl border border-border-subtle bg-surface-muted/50 p-3 text-[11px] leading-relaxed text-text-secondary">
                    <p>{split.goalNote}</p>
                    <p>{split.scienceNote}</p>
                  </div>
                ) : null}
              </div>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}

export default function NutritionPage() {
  const { user, isAdmin } = useAuth();
  const { theme } = useTheme();
  const { activeUserId } = useActiveUser();
  const [logs, setLogs] = useState([]);
  const [foodLogs, setFoodLogs] = useState([]);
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
  const [chartMode, setChartMode] = useState('grams');
  const [historyPage, setHistoryPage] = useState(1);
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
    if (!currentUserId) {
      if (mountedRef.current) {
        setLogs([]);
        setFoodLogs([]);
        setGoal(null);
        setProfileSnapshot(null);
        setLoading(false);
        setIsSyncing(false);
      }
      inFlightRef.current = false;
      return;
    }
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
        setFoodLogs([]);
        setGoal(goalData);
        setProfileSnapshot(profileData);
      } else {
        const [logData, goalData, profileData, todayFoodLogs] = await Promise.all([
          getNutritionLogs(currentUserId, 30),
          getUserGoal(currentUserId),
          resolveProfileSnapshot(currentUserId),
          getFoodLogs(currentUserId, localTodayYMD()).catch(() => []),
        ]);
        if (!mountedRef.current) return;
        setLogs(logData.reverse());
        setFoodLogs(Array.isArray(todayFoodLogs) ? todayFoodLogs : []);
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
    if (!currentUserId) {
      setLogs([]);
      setFoodLogs([]);
      setGoal(null);
      setProfileSnapshot(null);
      setLoading(false);
      setIsSyncing(false);
      return undefined;
    }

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

  const handleDeleteCancel = useCallback(() => {
    if (deleting) return;
    setDeleteModal({ open: false, logId: null, logDate: '' });
  }, [deleting]);

  useEffect(() => {
    setHistoryPage(1);
  }, [reviewFilter]);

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
  const memberTodaySummary = useMemo(() => {
    if (showAdminOverview) return currentUserTodaySummary;
    return foodLogs.reduce(
      (acc, entry) => ({
        totalCalories: acc.totalCalories + (Number(entry.calories) || 0),
        protein: acc.protein + (Number(entry.protein) || 0),
        carbs: acc.carbs + (Number(entry.carbs) || 0),
        fats: acc.fats + (Number(entry.fats) || 0),
        count: acc.count + 1,
      }),
      { totalCalories: 0, protein: 0, carbs: 0, fats: 0, count: 0 }
    );
  }, [showAdminOverview, currentUserTodaySummary, foodLogs]);

  const memberMealLogs = useMemo(() => {
    if (showAdminOverview || !foodLogs.length) return null;
    const mealIds = ['breakfast', 'lunch', 'dinner', 'snack'];
    const grouped = { breakfast: { calories: 0 }, lunch: { calories: 0 }, dinner: { calories: 0 }, snack: { calories: 0 } };
    foodLogs.forEach((entry) => {
      const mealType = String(entry?.mealType || '').trim().toLowerCase();
      if (mealIds.includes(mealType)) {
        grouped[mealType].calories += Number(entry.calories) || 0;
      }
    });
    return grouped;
  }, [showAdminOverview, foodLogs]);
  const selectedClientTodaySummary = summarizeEntries(
    showAdminOverview && selectedClientSummary?.userId
      ? todayEntries.filter((entry) => entry.userId === selectedClientSummary.userId)
      : []
  );

  const filteredLogs = [...logs]
    .reverse()
    .filter((entry) => reviewFilter === 'all' || getReviewStatus(entry) === reviewFilter);

  const totalHistoryPages = Math.max(1, Math.ceil(filteredLogs.length / HISTORY_PAGE_SIZE));
  useEffect(() => {
    if (historyPage > totalHistoryPages) setHistoryPage(totalHistoryPages);
  }, [historyPage, totalHistoryPages]);

  const paginatedLogs = useMemo(
    () => filteredLogs.slice((historyPage - 1) * HISTORY_PAGE_SIZE, historyPage * HISTORY_PAGE_SIZE),
    [filteredLogs, historyPage]
  );

  const historyStart = filteredLogs.length === 0 ? 0 : (historyPage - 1) * HISTORY_PAGE_SIZE + 1;
  const historyEnd = Math.min(historyPage * HISTORY_PAGE_SIZE, filteredLogs.length);
  const historyRangeLabel =
    filteredLogs.length === 0
      ? 'Showing 0 entries'
      : `Showing ${historyStart}–${historyEnd} of ${filteredLogs.length} ${
          filteredLogs.length === 1 ? 'entry' : 'entries'
        }${!showAdminOverview && logs.length >= 30 ? ' (latest 30)' : ''}`;

  const duplicateFormDateEntry = useMemo(
    () =>
      form.date
        ? logs.some(
            (entry) =>
              entry.userId === currentUserId && String(entry.date || '') === form.date
          )
        : false,
    [logs, form.date, currentUserId]
  );

  const resolved = useMemo(
    () => resolveUserTargets(goal, profileSnapshot),
    [goal, profileSnapshot]
  );
  const targetCal = resolved.targetCalories;
  const targetMacros = resolved.targetMacros;
  const resolvedGoalType = resolved.goalType;
  const bodyWeightKg = (() => {
    const rawWeight = toNumber(profileSnapshot?.weight?.value, 0);
    if (rawWeight <= 0) return null;
    return profileSnapshot?.weight?.unit === 'lb' ? rawWeight * 0.453592 : rawWeight;
  })();

  const chartData = useMemo(() => {
    const grouped = new Map();
    logs.forEach((entry) => {
      const dateKey = String(entry.date || '');
      const key = showAdminOverview ? `${dateKey}__${entry.userId || ''}` : dateKey;
      const existing = grouped.get(key) || {
        key,
        date: dateKey,
        userId: entry.userId || '',
        protein: 0,
        carbs: 0,
        fats: 0,
        totalCalories: 0,
        entryCount: 0,
      };
      existing.protein += toNumber(entry.protein, 0);
      existing.carbs += toNumber(entry.carbs, 0);
      existing.fats += toNumber(entry.fats, 0);
      existing.totalCalories += toNumber(
        entry.totalCalories,
        toNumber(entry.protein, 0) * 4 + toNumber(entry.carbs, 0) * 4 + toNumber(entry.fats, 0) * 9
      );
      existing.entryCount += 1;
      grouped.set(key, existing);
    });
    return Array.from(grouped.values()).sort((a, b) => a.date.localeCompare(b.date) || a.userId.localeCompare(b.userId));
  }, [logs, showAdminOverview]);

  const chartUsesCalories = chartMode === 'calories';
  const chartSeries = useMemo(
    () =>
      chartData.map((row) => ({
        ...row,
        proteinValue: chartUsesCalories ? row.protein * 4 : row.protein,
        carbsValue: chartUsesCalories ? row.carbs * 4 : row.carbs,
        fatsValue: chartUsesCalories ? row.fats * 9 : row.fats,
      })),
    [chartData, chartUsesCalories]
  );

  const chartAxis = useMemo(() => {
    const maxValue = chartSeries.reduce(
      (max, row) => Math.max(max, row.proteinValue + row.carbsValue + row.fatsValue),
      0
    );
    return buildIntegerTicks(maxValue);
  }, [chartSeries]);

  const selectedClientSummaryTargets = selectedClientSummary?.targets || {
    targetCalories: 0,
    targetMacros: EMPTY_TARGET_MACROS,
  };

  const selectedClientTargetCal = toNumber(selectedClientSummaryTargets.targetCalories, 0);
  const selectedClientProgressPct =
    selectedClientTargetCal > 0 ? Math.round((selectedClientTodaySummary.totalCalories / selectedClientTargetCal) * 100) : 0;

  const showNameColumn = showAdminOverview;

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

      const targets = resolveUserTargets(selectedGoal, selectedProfile);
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
      ? { protein: '#ef4444', carbs: '#818cf8', fats: '#f59e0b' }
      : { protein: '#dc2626', carbs: '#4f46e5', fats: '#d97706' };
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
    const entryCount = Number(entry?.entryCount) || 1;
    return (
      <div className="rounded-lg border border-border-default bg-surface p-3 text-xs shadow-xl">
        <p className="font-medium tabular-nums text-text-primary">
          {friendlyLocalDate(entry?.date || label)}
          {entryCount > 1 ? (
            <span className="ml-1.5 rounded-full border border-border-subtle bg-surface-muted px-1.5 py-0.5 text-[10px] font-semibold text-text-muted">
              {entryCount} entries
            </span>
          ) : null}
        </p>
        {showOwner ? <p className="mt-0.5 text-text-muted tabular-nums">{getEntryOwnerName(entry)}</p> : null}
        <ul className="mt-1 space-y-0.5">
          <li className="tabular-nums text-text-secondary">
            Protein: {formatNumber(chartUsesCalories ? proteinVal * 4 : proteinVal)}
            {chartUsesCalories ? ' kcal' : 'g'}
          </li>
          <li className="tabular-nums text-text-secondary">
            Carbs: {formatNumber(chartUsesCalories ? carbsVal * 4 : carbsVal)}
            {chartUsesCalories ? ' kcal' : 'g'}
          </li>
          <li className="tabular-nums text-text-secondary">
            Fats: {formatNumber(chartUsesCalories ? fatsVal * 9 : fatsVal)}
            {chartUsesCalories ? ' kcal' : 'g'}
          </li>
        </ul>
        <p className="mt-1.5 border-t border-border-subtle pt-1.5 font-semibold tabular-nums text-text-primary">
          Total: {formatNumber(chartUsesCalories ? proteinVal * 4 + carbsVal * 4 + fatsVal * 9 : total)}{' '}
          {chartUsesCalories ? 'kcal' : 'g'}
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
            title="Refresh nutrition logs"
            onClick={handleManualRefresh}
            disabled={isSyncing || loading}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border-default bg-surface text-text-secondary transition-colors hover:border-accent hover:text-accent disabled:opacity-60 disabled:cursor-not-allowed"
          >
            <RefreshCw className={`h-4 w-4 ${isSyncing ? 'animate-spin' : ''}`} aria-hidden="true" />
          </button>
        </div>
      </Motion.div>

      <Motion.div {...fadeIn(0.04)}>
        <div className={`grid gap-4 ${showAdminOverview ? 'md:grid-cols-2' : 'grid-cols-1'}`}>
          <MacroSummaryCard
            title="Today's Summary"
            subtitle={showAdminOverview ? 'Admin summary' : 'Your daily summary'}
            summary={memberTodaySummary}
            targetCalories={targetCal}
            targetMacros={targetMacros}
            count={memberTodaySummary.count}
            progressPct={
              targetCal > 0 ? Math.round((memberTodaySummary.totalCalories / targetCal) * 100) : 0
            }
            overTarget={memberTodaySummary.totalCalories > targetCal}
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

      <Motion.div {...fadeIn(0.06)}>
        {targetCal > 0 ? (
          <RecommendedMealSplitCard
            goalType={resolvedGoalType}
            targetCal={targetCal}
            targetMacros={targetMacros}
            bodyWeightKg={bodyWeightKg}
            isDark={isDark}
            defaultExpanded={!showAdminOverview}
            storageKey={
              showAdminOverview ? `${MEAL_SPLIT_STORAGE_KEY}_admin` : `${MEAL_SPLIT_STORAGE_KEY}_member`
            }
            mealLogs={showAdminOverview ? null : memberMealLogs}
          />
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-border-default bg-surface-muted/40 px-4 py-3 text-xs text-text-secondary">
            <span className="inline-flex items-center gap-2">
              <Utensils size={14} className="shrink-0 text-accent" aria-hidden="true" />
              Set your macro target in Calculator to unlock your meal split.
            </span>
            <Link
              to="/calculator"
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-border-default bg-surface px-3 py-1.5 font-semibold text-text-primary transition-colors hover:border-accent hover:text-accent"
            >
              Open Calculator
              <ChevronRight size={13} aria-hidden="true" />
            </Link>
          </div>
        )}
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
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1.15fr_1fr_1fr_1fr_auto] gap-4 items-start">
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
                <p id="nutrition-date-error" role="alert" className="mt-1.5 text-xs text-danger">{formErrors.date}</p>
              ) : duplicateFormDateEntry ? (
                <p className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-amber-600">
                  <AlertTriangle size={12} aria-hidden="true" />
                  An entry already exists for {friendlyLocalDate(form.date)}; saving adds another entry.
                </p>
              ) : null}
            </div>
            <div className="min-w-0">
              <label className="block text-sm text-text-secondary mb-1" htmlFor="nutrition-protein">
                <span className="inline-flex items-center gap-1.5">Protein (g) <HelpTip term="protein" /></span>
              </label>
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
                <p id="nutrition-protein-error" role="alert" className="mt-1.5 text-xs text-danger">{formErrors.protein}</p>
              ) : null}
            </div>
            <div className="min-w-0">
              <label className="block text-sm text-text-secondary mb-1" htmlFor="nutrition-carbs">
                <span className="inline-flex items-center gap-1.5">Carbs (g) <HelpTip term="carbs" /></span>
              </label>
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
                <p id="nutrition-carbs-error" role="alert" className="mt-1.5 text-xs text-danger">{formErrors.carbs}</p>
              ) : null}
            </div>
            <div className="min-w-0">
              <label className="block text-sm text-text-secondary mb-1" htmlFor="nutrition-fats">
                <span className="inline-flex items-center gap-1.5">Fats (g) <HelpTip term="fats" /></span>
              </label>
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
                <p id="nutrition-fats-error" role="alert" className="mt-1.5 text-xs text-danger">{formErrors.fats}</p>
              ) : null}
            </div>
            <div className="min-w-0 lg:mt-[24px]">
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
            <div className="min-w-0 overflow-hidden bg-surface rounded-2xl border border-border-subtle p-6 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <h2 className="text-lg font-semibold text-text-primary">Macro Intake Over Time</h2>
                <div className="inline-flex rounded-full border border-border-subtle bg-surface-muted p-1" role="group" aria-label="Chart unit">
                  <button
                    type="button"
                    aria-pressed={chartMode === 'grams'}
                    onClick={() => setChartMode('grams')}
                    className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                      chartMode === 'grams' ? 'bg-surface text-accent shadow-xs' : 'text-text-secondary hover:text-text-primary'
                    }`}
                  >
                    Grams
                  </button>
                  <button
                    type="button"
                    aria-pressed={chartMode === 'calories'}
                    onClick={() => setChartMode('calories')}
                    className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                      chartMode === 'calories' ? 'bg-surface text-accent shadow-xs' : 'text-text-secondary hover:text-text-primary'
                    }`}
                  >
                    Calories
                  </button>
                </div>
              </div>
              <div className="h-72 min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartSeries} margin={{ top: 10, right: 16, left: 4, bottom: 0 }}>
                    <CartesianGrid vertical={false} strokeDasharray="3 3" stroke={isDark ? 'rgba(255,255,255,0.09)' : '#e2e8f0'} />
                    <XAxis
                      dataKey="date"
                      tick={{ fill: isDark ? '#a1a1aa' : '#64748b', fontSize: 11 }}
                      tickFormatter={chartTick}
                      axisLine={false}
                      tickLine={false}
                      tickMargin={8}
                    />
                    <YAxis
                      tick={{ fill: isDark ? '#a1a1aa' : '#64748b', fontSize: 11, fontVariantNumeric: 'tabular-nums' }}
                      tickFormatter={(v) => (chartUsesCalories ? `${formatNumber(v)}` : `${v}g`)}
                      ticks={chartAxis.ticks}
                      domain={[0, chartAxis.max]}
                      allowDecimals={false}
                      width={chartUsesCalories ? 48 : 46}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip cursor={false} content={<CustomTooltip />} />
                    <Legend
                      formatter={(value) => value.charAt(0).toUpperCase() + value.slice(1)}
                      wrapperStyle={{ color: isDark ? '#a1a1aa' : '#64748b', fontSize: 11 }}
                      itemSorter={(item) => {
                        const key = String(item?.value ?? item?.dataKey ?? '').toLowerCase();
                        return legendOrder[key] ?? 99;
                      }}
                    />
                    <Bar dataKey="proteinValue" name="protein" stackId="a" fill={macroColors.protein} radius={[0, 0, 0, 0]} maxBarSize={44} />
                    <Bar dataKey="carbsValue" name="carbs" stackId="a" fill={macroColors.carbs} radius={[0, 0, 0, 0]} maxBarSize={44} />
                    <Bar dataKey="fatsValue" name="fats" stackId="a" fill={macroColors.fats} radius={[6, 6, 0, 0]} maxBarSize={44} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </Motion.div>

          <Motion.div {...fadeIn(0.16)}>
            <div className="min-w-0 overflow-hidden bg-surface rounded-2xl border border-border-subtle p-6 shadow-sm">
              <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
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
                  className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-border-default bg-surface px-3 py-2 text-xs font-semibold text-text-secondary transition-colors hover:bg-red-600 hover:text-white disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Trash2 size={14} aria-hidden="true" />
                  {clearingAll ? 'Clearing...' : 'Clear Logs'}
                </button>
              </div>

              {filteredLogs.length === 0 ? (
                <p className="py-6 text-center text-text-muted text-sm">
                  No nutrition logs match the selected review filter.
                </p>
              ) : (
                <>
                  {/* Mobile cards */}
                  <div className="space-y-3 md:hidden">
                    {paginatedLogs.map((l) => {
                      const isEntryCreatedByAdmin = isAdmin && l.userId === user?.uid;
                      const isEntryCreatedByClient = isAdmin && l.userId !== user?.uid;
                      const reviewStatus = getReviewStatus(l);
                      return (
                        <div
                          key={l.id}
                          className="min-w-0 overflow-hidden rounded-xl border border-border-subtle bg-surface-muted/40 p-4 space-y-3"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-text-primary tabular-nums flex items-center gap-1.5">
                                <CalendarDays size={13} className="shrink-0 text-accent" aria-hidden="true" />
                                {friendlyLocalDate(l.date)}
                              </p>
                              {showNameColumn ? (
                                <p className="mt-0.5 text-[11px] text-text-muted truncate">
                                  {formatOwnerDisplayName(getEntryOwnerName(l))}
                                </p>
                              ) : null}
                            </div>
                            <span
                              className={`shrink-0 inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold capitalize ${reviewStatusClass(reviewStatus)}`}
                            >
                              {reviewStatus === 'admin' ? 'Admin' : reviewStatus}
                            </span>
                          </div>

                          <div className="grid grid-cols-4 gap-2 rounded-lg border border-border-subtle bg-surface p-2.5 text-center tabular-nums">
                            <div>
                              <p className="text-[10px] uppercase tracking-wide text-text-muted">Protein</p>
                              <p className="text-xs font-semibold text-text-primary">{l.protein}g</p>
                            </div>
                            <div>
                              <p className="text-[10px] uppercase tracking-wide text-text-muted">Carbs</p>
                              <p className="text-xs font-semibold text-text-primary">{l.carbs}g</p>
                            </div>
                            <div>
                              <p className="text-[10px] uppercase tracking-wide text-text-muted">Fats</p>
                              <p className="text-xs font-semibold text-text-primary">{l.fats}g</p>
                            </div>
                            <div>
                              <p className="text-[10px] uppercase tracking-wide text-text-muted">Total</p>
                              <p className="text-xs font-semibold text-accent">{formatNumber(l.totalCalories)}</p>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            {isEntryCreatedByClient && (
                              <button
                                type="button"
                                aria-label={`View summary for ${getEntryOwnerName(l)}`}
                                onClick={() => handleSelectClientSummary(l)}
                                disabled={selectedClientSummaryLoading || clearingAll || deleting || reviewingId === l.id}
                                className="inline-flex items-center gap-1 rounded-lg border border-border-default bg-surface px-2.5 py-1.5 text-xs font-semibold text-text-secondary transition-colors hover:border-accent hover:text-accent disabled:opacity-50"
                                title="View this client's summary"
                              >
                                <Eye size={13} aria-hidden="true" />
                                View Summary
                              </button>
                            )}
                            {isEntryCreatedByClient && reviewStatus === 'pending' && (
                              <>
                                <button
                                  type="button"
                                  aria-label="Approve log"
                                  onClick={() => handleReviewAction(l, 'approved')}
                                  disabled={clearingAll || deleting || reviewingId === l.id}
                                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-[rgba(16,185,129,0.08)] px-2.5 py-1.5 text-xs font-semibold text-emerald-600 transition-colors hover:bg-[rgba(16,185,129,0.16)] disabled:opacity-50"
                                  title="Approve log"
                                >
                                  <Check size={13} aria-hidden="true" />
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
                                  <X size={13} aria-hidden="true" />
                                  Reject
                                </button>
                              </>
                            )}
                            {(!isAdmin || isEntryCreatedByAdmin) && (
                              <button
                                type="button"
                                aria-label={`Delete log from ${friendlyLocalDate(l.date)}`}
                                onClick={() => handleDeleteClick(l)}
                                disabled={clearingAll || deleting || reviewingId === l.id}
                                className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 bg-surface px-2.5 py-1.5 text-xs font-semibold text-accent transition-colors hover:bg-accent-subtle disabled:opacity-50"
                                title="Delete log"
                              >
                                <Trash2 size={13} aria-hidden="true" />
                                Delete
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Desktop table */}
                  <div className="hidden md:block overflow-x-auto">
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
                        {paginatedLogs.map((l) => {
                          const isEntryCreatedByAdmin = isAdmin && l.userId === user?.uid;
                          const isEntryCreatedByClient = isAdmin && l.userId !== user?.uid;
                          const reviewStatus = getReviewStatus(l);

                          return (
                            <tr key={l.id} className="border-b border-border-subtle/50 hover:bg-surface-muted/50 transition-colors">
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
                                        <Eye size={13} aria-hidden="true" />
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
                                        <Check size={14} aria-hidden="true" />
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
                                        <X size={14} aria-hidden="true" />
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
                                      <Eye size={13} aria-hidden="true" />
                                      View Summary
                                    </button>
                                  )}

                                  {(!isAdmin || isEntryCreatedByAdmin) && (
                                    <button
                                      type="button"
                                      aria-label={`Delete log from ${friendlyLocalDate(l.date)}`}
                                      onClick={() => handleDeleteClick(l)}
                                      disabled={clearingAll || deleting || reviewingId === l.id}
                                      className="p-2 rounded-lg border border-red-500/30 bg-surface text-accent transition-colors hover:bg-accent-subtle disabled:opacity-50"
                                      title="Delete log"
                                    >
                                      <Trash2 size={15} aria-hidden="true" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <div className="mt-4 flex flex-col gap-3 border-t border-border-subtle pt-4 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-xs text-text-muted tabular-nums">{historyRangeLabel}</p>
                    {filteredLogs.length > HISTORY_PAGE_SIZE ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setHistoryPage((prev) => Math.max(1, prev - 1))}
                          disabled={historyPage <= 1}
                          aria-label="Previous page"
                          className="inline-flex items-center gap-1 rounded-lg border border-border-default px-2.5 py-1.5 text-xs font-medium text-text-secondary transition-colors hover:border-accent hover:text-accent disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          <ChevronLeft size={14} aria-hidden="true" />
                          Prev
                        </button>
                        <div className="inline-flex items-center gap-1">
                          {Array.from({ length: totalHistoryPages }, (_, i) => i + 1).map((page) => (
                            <button
                              key={page}
                              type="button"
                              aria-label={`Page ${page}`}
                              aria-current={historyPage === page ? 'page' : undefined}
                              onClick={() => setHistoryPage(page)}
                              className={`h-7 min-w-7 rounded-lg px-1.5 text-xs font-semibold tabular-nums transition-colors ${
                                historyPage === page
                                  ? 'bg-red-600 text-white'
                                  : 'border border-border-default bg-surface text-text-secondary hover:border-accent hover:text-accent'
                              }`}
                            >
                              {page}
                            </button>
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={() => setHistoryPage((prev) => Math.min(totalHistoryPages, prev + 1))}
                          disabled={historyPage >= totalHistoryPages}
                          aria-label="Next page"
                          className="inline-flex items-center gap-1 rounded-lg border border-border-default px-2.5 py-1.5 text-xs font-medium text-text-secondary transition-colors hover:border-accent hover:text-accent disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          Next
                          <ChevronRight size={14} aria-hidden="true" />
                        </button>
                      </div>
                    ) : null}
                  </div>
                </>
              )}
            </div>
          </Motion.div>
        </>
      )}

      <ConfirmModal
        isOpen={deleteModal.open}
        onClose={handleDeleteCancel}
        onConfirm={handleDeleteConfirm}
        title="Delete Nutrition Log"
        message={`Are you sure you want to delete the log from ${friendlyLocalDate(deleteModal.logDate)}? This action cannot be undone.`}
        loading={deleting}
        confirmLabel="Delete"
        loadingLabel="Deleting..."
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
