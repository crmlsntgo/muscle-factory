import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { motion as Motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Flame,
  Plus,
  RefreshCw,
  Scale,
  TrendingUp,
  Trash2,
} from 'lucide-react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
  ReferenceLine,
} from 'recharts';
import { useAuth } from '../context/AuthContext';
import { useActiveUser } from '../context/useActiveUser';
import { useTheme } from '../context/useTheme';
import {
  getProgressEntries,
  addProgressEntry,
  deleteProgressEntry,
  getUserGoal,
} from '../services/firestoreService';
import { formatNumber } from '../utils/formatters';
import { kgToLb } from '../utils/calculators';
import ConfirmModal from '../components/Common/ConfirmModal';
import DatePicker from '../components/ui/DatePicker';

const PAGE_SIZE = 10;
const FETCH_LIMIT = 90;
const RANGE_OPTIONS = [
  { value: '7', label: '7D', days: 7 },
  { value: '30', label: '30D', days: 30 },
  { value: '90', label: '90D', days: 90 },
  { value: 'all', label: 'All', days: null },
];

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

const getEntryTime = (entry) => {
  const createdAt = entry?.createdAt;
  if (createdAt && typeof createdAt.toDate === 'function') {
    const t = createdAt.toDate().getTime();
    return Number.isFinite(t) ? t : 0;
  }
  if (typeof createdAt === 'number') return Number.isFinite(createdAt) ? createdAt : 0;
  if (typeof createdAt === 'string') {
    const t = Date.parse(createdAt);
    return Number.isNaN(t) ? 0 : t;
  }
  if (typeof createdAt?.seconds === 'number') return createdAt.seconds * 1000;
  return 0;
};

const sortEntriesAsc = (rows) =>
  [...rows].sort((a, b) => {
    const dateCmp = String(a.date || '').localeCompare(String(b.date || ''));
    if (dateCmp !== 0) return dateCmp;
    const timeCmp = getEntryTime(a) - getEntryTime(b);
    if (timeCmp !== 0) return timeCmp;
    return String(a.id || '').localeCompare(String(b.id || ''));
  });

const getRangeCutoffYMD = (rangeValue) => {
  const option = RANGE_OPTIONS.find((item) => item.value === rangeValue);
  if (!option || !option.days) return null;
  const today = localToday();
  const cutoff = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (option.days - 1));
  return formatLocalYMD(cutoff);
};

const formatDelta = (delta) => {
  if (delta == null || !Number.isFinite(delta)) return '—';
  if (Math.abs(delta) < 0.05) return '0.0 kg';
  const sign = delta > 0 ? '+' : '-';
  return `${sign}${Math.abs(delta).toFixed(1)} kg`;
};

export default function ProgressPage() {
  const { user } = useAuth();
  const { theme } = useTheme();
  const { activeUserId } = useActiveUser();
  const [entries, setEntries] = useState([]);
  const [activeGoal, setActiveGoal] = useState(null);
  const [range, setRange] = useState('all');
  const [weight, setWeight] = useState('');
  const [caloriesConsumed, setCaloriesConsumed] = useState('');
  const [date, setDate] = useState(localTodayYMD());
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [deleteModal, setDeleteModal] = useState({ open: false, entryId: null, entryDate: '' });
  const [deleting, setDeleting] = useState(false);
  const [formErrors, setFormErrors] = useState({ date: '', weight: '', calories: '' });
  const [tablePage, setTablePage] = useState(1);
  const weightRef = useRef(null);
  const caloriesRef = useRef(null);
  const mountedRef = useRef(true);

  const currentUserId = activeUserId || user?.uid;
  const isDark = theme === 'dark';

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const fetchData = useCallback(async ({ silent = false } = {}) => {
    if (!currentUserId) {
      setEntries([]);
      setActiveGoal(null);
      setLoading(false);
      setRefreshing(false);
      return;
    }

    if (silent) setRefreshing(true);
    else setLoading(true);

    try {
      const [entriesResult, goalResult] = await Promise.allSettled([
        getProgressEntries(currentUserId, FETCH_LIMIT),
        getUserGoal(currentUserId),
      ]);

      if (!mountedRef.current) return;

      if (entriesResult.status === 'fulfilled') {
        const rows = Array.isArray(entriesResult.value) ? entriesResult.value : [];
        setEntries(sortEntriesAsc(rows));
      } else {
        console.error('Failed to load progress entries');
      }

      if (goalResult.status === 'fulfilled') {
        setActiveGoal(goalResult.value || null);
      } else {
        setActiveGoal(null);
      }
    } catch {
      console.error('Failed to load progress data');
    } finally {
      if (mountedRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [currentUserId]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const filteredEntries = useMemo(() => {
    const cutoff = getRangeCutoffYMD(range);
    if (!cutoff) return entries;
    return entries.filter((entry) => {
      const entryDate = String(entry.date || '');
      return entryDate !== '' && entryDate >= cutoff;
    });
  }, [entries, range]);

  useEffect(() => {
    setTablePage(1);
  }, [range]);

  const latestEntry = filteredEntries.length > 0 ? filteredEntries[filteredEntries.length - 1] : null;
  const earliestEntry = filteredEntries.length > 0 ? filteredEntries[0] : null;
  const latestWeight = latestEntry ? `${Number(latestEntry.weight)} kg` : '—';

  const rangeDelta =
    filteredEntries.length >= 2 && earliestEntry && latestEntry
      ? Number(latestEntry.weight) - Number(earliestEntry.weight)
      : null;
  const totalChange = rangeDelta != null ? formatDelta(rangeDelta) : '—';
  const totalChangeTone =
    rangeDelta == null || Math.abs(rangeDelta) < 0.05
      ? 'text-text-primary'
      : rangeDelta > 0
        ? 'text-amber-500'
        : 'text-emerald-500';
  const changeRange =
    filteredEntries.length >= 2 && earliestEntry && latestEntry
      ? `${shortLocalDate(earliestEntry.date)} – ${shortLocalDate(latestEntry.date)}`
      : '';

  const positiveCalorieEntries = useMemo(
    () => filteredEntries.filter((e) => Number(e.caloriesConsumed) > 0),
    [filteredEntries]
  );
  const avgRaw =
    positiveCalorieEntries.length > 0
      ? positiveCalorieEntries.reduce((sum, e) => sum + Number(e.caloriesConsumed), 0) /
        positiveCalorieEntries.length
      : 0;
  const avgCalories = positiveCalorieEntries.length > 0 ? `${formatNumber(avgRaw)} kcal` : '—';
  const avgCaloriesSub =
    positiveCalorieEntries.length > 0
      ? `over ${positiveCalorieEntries.length} logged ${positiveCalorieEntries.length === 1 ? 'day' : 'days'}`
      : 'No calories logged';

  const entriesCountSub = `${filteredEntries.length} ${filteredEntries.length === 1 ? 'record' : 'records'}${
    range === 'all' && entries.length >= FETCH_LIMIT ? ` (latest ${FETCH_LIMIT})` : ''
  }`;

  const hasLargeGap = useMemo(() => {
    for (let i = 1; i < filteredEntries.length; i += 1) {
      const prevDate = parseLocalYMD(filteredEntries[i - 1].date);
      const nextDate = parseLocalYMD(filteredEntries[i].date);
      if (prevDate && nextDate && (nextDate.getTime() - prevDate.getTime()) / 86400000 > 30) {
        return true;
      }
    }
    return false;
  }, [filteredEntries]);

  const entriesWithDelta = useMemo(
    () =>
      filteredEntries.map((entry, index) => {
        const previous = index > 0 ? filteredEntries[index - 1] : null;
        const delta = previous ? Number(entry.weight) - Number(previous.weight) : null;
        return { ...entry, delta: Number.isFinite(delta) ? delta : null };
      }),
    [filteredEntries]
  );

  const newestFirstEntries = useMemo(() => [...entriesWithDelta].reverse(), [entriesWithDelta]);

  const totalPages = Math.max(1, Math.ceil(newestFirstEntries.length / PAGE_SIZE));
  useEffect(() => {
    if (tablePage > totalPages) setTablePage(totalPages);
  }, [tablePage, totalPages]);

  const paginatedEntries = useMemo(
    () => newestFirstEntries.slice((tablePage - 1) * PAGE_SIZE, tablePage * PAGE_SIZE),
    [newestFirstEntries, tablePage]
  );

  const rangeStart = filteredEntries.length === 0 ? 0 : (tablePage - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(tablePage * PAGE_SIZE, filteredEntries.length);
  const rangeLabel =
    filteredEntries.length === 0
      ? 'Showing 0 entries'
      : `Showing ${rangeStart}–${rangeEnd} of ${filteredEntries.length} ${
          filteredEntries.length === 1 ? 'entry' : 'entries'
        }${range === 'all' && entries.length >= FETCH_LIMIT ? ` (latest ${FETCH_LIMIT})` : ''}`;

  const calorieChartData = useMemo(
    () =>
      filteredEntries
        .filter((entry) => Number(entry.caloriesConsumed) > 0)
        .map((entry) => ({
          date: entry.date,
          caloriesConsumed: Number(entry.caloriesConsumed),
        })),
    [filteredEntries]
  );

  const goalCalories = Number(activeGoal?.targetCalories) > 0 ? Number(activeGoal.targetCalories) : 0;

  const { calorieMax, calorieTicks } = useMemo(() => {
    const maxValue = Math.max(
      calorieChartData.reduce((max, entry) => Math.max(max, entry.caloriesConsumed), 0),
      goalCalories
    );
    if (maxValue <= 0) {
      return { calorieMax: 1000, calorieTicks: [0, 250, 500, 750, 1000] };
    }
    const steps = [250, 500, 1000, 2000, 2500, 5000, 10000, 20000];
    const step = steps.find((candidate) => candidate * 4 >= maxValue) || Math.ceil(maxValue / 4 / 1000) * 1000;
    const max = step * 4;
    return {
      calorieMax: max,
      calorieTicks: [0, step, step * 2, step * 3, max],
    };
  }, [calorieChartData, goalCalories]);

  const duplicateDateEntry = useMemo(
    () => (date ? entries.some((entry) => String(entry.date || '') === date) : false),
    [entries, date]
  );

  const weightLbHint =
    weight !== '' && Number.isFinite(Number(weight)) && Number(weight) > 0
      ? `≈ ${kgToLb(Number(weight)).toFixed(1)} lb`
      : '';

  const handleAdd = async (e) => {
    e.preventDefault();
    if (saving || deleting) return;
    if (!currentUserId) {
      toast.error('Sign in to log progress');
      return;
    }

    const errors = { date: '', weight: '', calories: '' };
    const dateObj = parseLocalYMD(date);
    if (!dateObj) {
      errors.date = 'Enter a valid date (YYYY-MM-DD)';
    } else if (dateObj > localToday()) {
      errors.date = 'Date cannot be in the future';
    }
    const weightNum = Number(weight);
    if (!weight || !Number.isFinite(weightNum) || weightNum <= 0) {
      errors.weight = 'Enter a valid weight';
    } else if (weightNum < 20 || weightNum > 350) {
      errors.weight = 'Weight must be between 20 and 350 kg';
    }
    const caloriesNum = Number(caloriesConsumed);
    if (caloriesConsumed && (!Number.isFinite(caloriesNum) || caloriesNum < 0 || caloriesNum > 15000)) {
      errors.calories = 'Calories must be between 0 and 15000';
    }

    if (errors.date || errors.weight || errors.calories) {
      setFormErrors(errors);
      if (errors.date) {
        document.getElementById('progress-date')?.focus();
      } else if (errors.weight) {
        weightRef.current?.focus();
      } else {
        caloriesRef.current?.focus();
      }
      return;
    }
    setFormErrors({ date: '', weight: '', calories: '' });

    setSaving(true);
    try {
      await addProgressEntry({
        userId: currentUserId,
        weight: Number(weight),
        caloriesConsumed: Number(caloriesConsumed) || 0,
        date,
      });
      toast.success('Progress logged!');
      setWeight('');
      setCaloriesConsumed('');
      await fetchData({ silent: true });
    } catch {
      toast.error('Failed to save');
      console.error('Failed to save progress entry');
    } finally {
      if (mountedRef.current) setSaving(false);
    }
  };

  const handleDeleteClick = (entry) => {
    setDeleteModal({ open: true, entryId: entry.id, entryDate: entry.date });
  };

  const handleDeleteCancel = useCallback(() => {
    if (deleting) return;
    setDeleteModal({ open: false, entryId: null, entryDate: '' });
  }, [deleting]);

  const handleDeleteConfirm = async () => {
    if (!deleteModal.entryId) return;
    setDeleting(true);
    try {
      await deleteProgressEntry(deleteModal.entryId);
      toast.success('Entry deleted!');
      setDeleteModal({ open: false, entryId: null, entryDate: '' });
      await fetchData({ silent: true });
    } catch {
      toast.error('Failed to delete');
      console.error('Failed to delete progress entry');
    } finally {
      if (mountedRef.current) setDeleting(false);
    }
  };

  const inputClass =
    'w-full px-4 py-3 rounded-lg bg-surface border border-border-default text-text-primary placeholder:text-text-muted focus:outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/15';

  const entryDates = entries.map((e) => String(e.date || ''));

  const spanYears = new Set(filteredEntries.map((e) => parseLocalYMD(e.date)?.getFullYear()).filter(Boolean));
  const multiYear = spanYears.size > 1;

  const weightTick = (raw) => (multiYear ? friendlyLocalDate(raw) : shortLocalDate(raw));
  const calorieTick = (raw) => (multiYear ? friendlyLocalDate(raw) : shortLocalDate(raw));

  const strokeSubtle = isDark ? 'rgba(255,255,255,0.09)' : '#e2e8f0';
  const crimsonStroke = isDark ? '#ef4444' : '#dc2626';
  const barFill = isDark ? '#818cf8' : '#1e293b';
  const avgLine = isDark ? '#a1a1aa' : '#64748b';
  const goalLineColor = isDark ? '#f87171' : '#dc2626';
  const tooltipContentStyle = isDark
    ? {
        backgroundColor: '#14141b',
        border: '1px solid rgba(255,255,255,0.16)',
        borderRadius: 8,
        color: '#f8fafc',
      }
    : {
        backgroundColor: '#ffffff',
        border: '1px solid #cbd5e1',
        borderRadius: 8,
        color: '#0f172a',
      };
  const tooltipItemStyle = { color: isDark ? '#f8fafc' : '#0f172a' };
  const tooltipLabelStyle = { color: isDark ? '#d4d4d8' : '#475569', fontSize: 11 };
  const axisTick = { fill: isDark ? '#a1a1aa' : '#64748b', fontSize: 11 };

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
          <div className="min-w-0">
            <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-accent">
              <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
              Body &amp; Intake
            </p>
            <h1 className="mt-1 text-2xl font-bold text-text-primary">Progress Tracking</h1>
            <p className="text-text-secondary text-sm mt-1">Log your weight and calorie intake over time</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-full border border-border-subtle bg-surface-muted p-1" role="group" aria-label="Timeframe range">
              {RANGE_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={range === option.value}
                  onClick={() => setRange(option.value)}
                  className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                    range === option.value
                      ? 'bg-surface text-accent shadow-xs'
                      : 'text-text-secondary hover:text-text-primary'
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => fetchData({ silent: true })}
              disabled={refreshing || loading}
              aria-label="Refresh progress entries"
              title="Refresh progress entries"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-border-default bg-surface text-text-secondary transition-colors hover:border-accent hover:text-accent disabled:opacity-50"
            >
              <RefreshCw size={15} className={refreshing ? 'animate-spin' : ''} aria-hidden="true" />
            </button>
          </div>
        </div>
      </Motion.div>

      <Motion.div {...fadeIn(0.04)}>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="min-w-0 overflow-hidden bg-surface rounded-2xl border border-border-subtle border-t-2 border-t-accent p-4 shadow-sm tabular-nums">
            <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted">
              <Scale size={14} className="shrink-0 text-accent" aria-hidden="true" />
              Latest Weight
            </div>
            <p className="mt-1 text-xl font-bold tabular-nums text-text-primary truncate">{latestWeight}</p>
            <p className="mt-0.5 text-[11px] text-text-muted tabular-nums">
              {latestEntry ? friendlyLocalDate(latestEntry.date) : 'No entries yet'}
            </p>
          </div>

          <div className="min-w-0 overflow-hidden bg-surface rounded-2xl border border-border-subtle p-4 shadow-sm tabular-nums">
            <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted">
              <TrendingUp size={14} className="shrink-0 text-accent" aria-hidden="true" />
              Total Change
            </div>
            <p className={`mt-1 text-xl font-bold tabular-nums truncate ${totalChangeTone}`}>{totalChange}</p>
            <p className="mt-0.5 text-[11px] text-text-muted tabular-nums">{changeRange || 'Need at least 2 entries'}</p>
          </div>

          <div className="min-w-0 overflow-hidden bg-surface rounded-2xl border border-border-subtle p-4 shadow-sm tabular-nums">
            <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted">
              <Flame size={14} className="shrink-0 text-accent" aria-hidden="true" />
              Avg Calories
            </div>
            <p className="mt-1 text-xl font-bold tabular-nums text-text-primary truncate">{avgCalories}</p>
            <p className="mt-0.5 text-[11px] text-text-muted tabular-nums">{avgCaloriesSub}</p>
          </div>

          <div className="min-w-0 overflow-hidden bg-surface rounded-2xl border border-border-subtle p-4 shadow-sm tabular-nums">
            <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted">
              <CalendarDays size={14} className="shrink-0 text-accent" aria-hidden="true" />
              Logged Entries
            </div>
            <p className="mt-1 text-xl font-bold tabular-nums text-text-primary truncate">{filteredEntries.length}</p>
            <p className="mt-0.5 text-[11px] text-text-muted tabular-nums">{entriesCountSub}</p>
          </div>
        </div>
      </Motion.div>

      <Motion.div {...fadeIn(0.08)}>
        <form onSubmit={handleAdd} noValidate className="bg-surface rounded-2xl border border-border-subtle p-6 shadow-sm overflow-visible">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h2 className="text-lg font-semibold text-text-primary">Log Entry</h2>
            {duplicateDateEntry ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-[rgba(245,158,11,0.1)] px-2.5 py-1 text-[11px] font-medium text-amber-500">
                <AlertTriangle size={12} aria-hidden="true" />
                An entry already exists for {friendlyLocalDate(date)}
              </span>
            ) : null}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1.15fr_1fr_1fr_auto] gap-4 items-start">
            <div className="overflow-visible min-w-0">
              <label className="block text-sm text-text-secondary mb-1" htmlFor="progress-date">Date</label>
              <DatePicker
                id="progress-date"
                value={date}
                onChange={(v) => {
                  setDate(v);
                  setFormErrors((prev) => ({ ...prev, date: '' }));
                }}
                maxDate={localTodayYMD()}
                highlightedDates={entryDates}
                placeholder="Select date"
                ariaInvalid={Boolean(formErrors.date)}
                ariaDescribedBy={formErrors.date ? 'progress-date-error' : undefined}
              />
              {formErrors.date ? (
                <p id="progress-date-error" role="alert" className="mt-1.5 text-xs text-danger">{formErrors.date}</p>
              ) : null}
            </div>
            <div className="min-w-0">
              <label className="block text-sm text-text-secondary mb-1" htmlFor="progress-weight">Weight (kg)</label>
              <input
                id="progress-weight"
                ref={weightRef}
                type="number"
                step="0.1"
                inputMode="decimal"
                value={weight}
                onChange={(e) => {
                  setWeight(e.target.value);
                  setFormErrors((prev) => ({ ...prev, weight: '' }));
                }}
                placeholder="70.5"
                aria-invalid={Boolean(formErrors.weight)}
                aria-describedby={formErrors.weight ? 'progress-weight-error' : undefined}
                className={inputClass}
              />
              {weightLbHint ? (
                <p className="mt-1 text-[11px] text-text-muted tabular-nums">{weightLbHint}</p>
              ) : null}
              {formErrors.weight ? (
                <p id="progress-weight-error" role="alert" className="mt-1.5 text-xs text-danger">{formErrors.weight}</p>
              ) : null}
            </div>
            <div className="min-w-0">
              <label className="block text-sm text-text-secondary mb-1" htmlFor="progress-calories">Calories Consumed (optional, kcal)</label>
              <input
                id="progress-calories"
                ref={caloriesRef}
                type="number"
                inputMode="numeric"
                value={caloriesConsumed}
                onChange={(e) => {
                  setCaloriesConsumed(e.target.value);
                  setFormErrors((prev) => ({ ...prev, calories: '' }));
                }}
                placeholder="2200"
                aria-invalid={Boolean(formErrors.calories)}
                aria-describedby={formErrors.calories ? 'progress-calories-error' : undefined}
                className={inputClass}
              />
              {formErrors.calories ? (
                <p id="progress-calories-error" role="alert" className="mt-1.5 text-xs text-danger">{formErrors.calories}</p>
              ) : null}
            </div>
            <div className="min-w-0 lg:mt-[24px]">
              <button
                type="submit"
                disabled={saving || deleting}
                className="w-full inline-flex items-center justify-center gap-2 py-3 px-6 rounded-xl bg-red-600 hover:bg-red-500 text-white font-semibold transition-colors shadow-sm shadow-red-600/20 disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <Plus size={16} aria-hidden="true" />
                {saving ? 'Saving…' : 'Add Entry'}
              </button>
            </div>
          </div>
        </form>
      </Motion.div>

      {loading ? (
        <div className="flex justify-center py-12">
          <div className="animate-spin rounded-full h-10 w-10 border-2 border-accent border-t-transparent" />
        </div>
      ) : (
        <>
          <Motion.div {...fadeIn(0.12)}>
            <div className="min-w-0 overflow-hidden bg-surface rounded-2xl border border-border-subtle p-6 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <h2 className="text-lg font-semibold text-text-primary">Weight Trend</h2>
                <div className="flex items-center gap-2">
                  {filteredEntries.length >= 2 && earliestEntry && latestEntry ? (
                    <span className="inline-flex rounded-full bg-surface-muted px-2 py-0.5 text-xs font-semibold tabular-nums text-text-secondary border border-border-subtle">
                      {totalChange}
                    </span>
                  ) : null}
                  <span className="text-xs text-text-muted">Unit: kg</span>
                </div>
              </div>
              {hasLargeGap ? (
                <p className="mb-3 text-[11px] text-text-muted">
                  Spacing reflects entry order, not calendar distance.
                </p>
              ) : null}
              {filteredEntries.length === 0 ? (
                <div className="flex items-center justify-center h-72 text-text-muted text-sm">No weight entries in this range.</div>
              ) : (
                <div className="h-72 min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={filteredEntries} margin={{ top: 10, right: 18, left: 4, bottom: 0 }}>
                      <defs>
                        <linearGradient id="weightGradient" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor={crimsonStroke} stopOpacity={0.2} />
                          <stop offset="100%" stopColor={crimsonStroke} stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid vertical={false} strokeDasharray="3 3" stroke={strokeSubtle} />
                      <XAxis
                        dataKey="date"
                        tick={axisTick}
                        tickFormatter={weightTick}
                        axisLine={false}
                        tickLine={false}
                        tickMargin={8}
                      />
                      <YAxis
                        tick={{ ...axisTick, fontVariantNumeric: 'tabular-nums' }}
                        tickFormatter={(v) => String(v)}
                        domain={['dataMin - 1', 'dataMax + 1']}
                        allowDecimals={false}
                        width={44}
                        axisLine={false}
                        tickLine={false}
                        label={{ value: 'kg', angle: -90, position: 'insideLeft', fill: axisTick.fill, fontSize: 10 }}
                      />
                      <Tooltip
                        labelFormatter={(raw) => friendlyLocalDate(raw)}
                        formatter={(v) => [`${v} kg`, 'Weight']}
                        contentStyle={tooltipContentStyle}
                        itemStyle={tooltipItemStyle}
                        labelStyle={tooltipLabelStyle}
                      />
                      <Area
                        type="monotone"
                        dataKey="weight"
                        stroke={crimsonStroke}
                        strokeWidth={2.5}
                        fill="url(#weightGradient)"
                        dot={{ r: 4, stroke: isDark ? '#14141b' : '#ffffff', strokeWidth: 1.5, fill: crimsonStroke }}
                        activeDot={{ r: 6, stroke: isDark ? '#14141b' : '#ffffff', strokeWidth: 2, fill: crimsonStroke }}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </Motion.div>

          <Motion.div {...fadeIn(0.16)}>
            <div className="min-w-0 overflow-hidden bg-surface rounded-2xl border border-border-subtle p-6 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <h2 className="text-lg font-semibold text-text-primary">Calorie Intake</h2>
                <div className="flex flex-wrap items-center gap-2">
                  {positiveCalorieEntries.length > 0 ? (
                    <span className="inline-flex rounded-full bg-surface-muted px-2 py-0.5 text-xs font-semibold tabular-nums text-text-secondary border border-border-subtle">
                      Avg {avgCalories}
                    </span>
                  ) : null}
                  {goalCalories > 0 ? (
                    <span className="inline-flex rounded-full border border-red-500/30 bg-accent-subtle px-2 py-0.5 text-xs font-semibold tabular-nums text-accent">
                      Goal {formatNumber(goalCalories)} kcal
                    </span>
                  ) : null}
                </div>
              </div>
              {calorieChartData.length === 0 ? (
                <div className="flex items-center justify-center h-72 text-text-muted text-sm">No calories logged in this range.</div>
              ) : (
                <div className="h-72 min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={calorieChartData} margin={{ top: 12, right: 20, left: 4, bottom: 0 }}>
                      <CartesianGrid vertical={false} strokeDasharray="3 3" stroke={strokeSubtle} />
                      <XAxis
                        dataKey="date"
                        tick={axisTick}
                        tickFormatter={calorieTick}
                        axisLine={false}
                        tickLine={false}
                        tickMargin={8}
                      />
                      <YAxis
                        tick={{ ...axisTick, fontVariantNumeric: 'tabular-nums' }}
                        tickFormatter={(v) => formatNumber(v)}
                        ticks={calorieTicks}
                        domain={[0, calorieMax]}
                        allowDecimals={false}
                        width={48}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        cursor={false}
                        labelFormatter={(raw) => friendlyLocalDate(raw)}
                        formatter={(v) => [`${formatNumber(v)} kcal`, 'Calories']}
                        contentStyle={tooltipContentStyle}
                        itemStyle={tooltipItemStyle}
                        labelStyle={tooltipLabelStyle}
                      />
                      {positiveCalorieEntries.length >= 2 ? (
                        <ReferenceLine
                          y={avgRaw}
                          stroke={avgLine}
                          strokeDasharray="4 4"
                          label={{ value: 'Avg', fill: avgLine, fontSize: 10, position: 'insideTopRight' }}
                        />
                      ) : null}
                      {goalCalories > 0 ? (
                        <ReferenceLine
                          y={goalCalories}
                          stroke={goalLineColor}
                          strokeDasharray="4 4"
                          label={{ value: 'Goal', fill: goalLineColor, fontSize: 10, position: 'insideTopLeft' }}
                        />
                      ) : null}
                      <Bar
                        dataKey="caloriesConsumed"
                        fill={barFill}
                        radius={[8, 8, 0, 0]}
                        maxBarSize={52}
                        activeBar={{ fill: crimsonStroke }}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </Motion.div>

          <Motion.div {...fadeIn(0.2)}>
            <div className="min-w-0 overflow-hidden bg-surface rounded-2xl border border-border-subtle p-6 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <h2 className="text-lg font-semibold text-text-primary">All Entries</h2>
                <span className="inline-flex rounded-full bg-surface-muted px-2 py-0.5 text-xs font-medium tabular-nums text-text-secondary border border-border-subtle">
                  {filteredEntries.length} {filteredEntries.length === 1 ? 'entry' : 'entries'}
                </span>
              </div>

              {filteredEntries.length === 0 ? (
                <p className="text-sm text-text-secondary">No progress entries in this range. Start logging above!</p>
              ) : (
                <>
                  {/* Mobile cards */}
                  <div className="space-y-3 md:hidden">
                    {paginatedEntries.map((entry) => (
                      <div
                        key={entry.id}
                        className="min-w-0 overflow-hidden rounded-xl border border-border-subtle bg-surface-muted/40 p-4 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-text-primary tabular-nums">
                              {friendlyLocalDate(entry.date)}
                            </p>
                            <p className="mt-0.5 text-[11px] text-text-muted tabular-nums">
                              Change vs previous: {formatDelta(entry.delta)}
                            </p>
                          </div>
                          <button
                            type="button"
                            aria-label={`Delete entry from ${friendlyLocalDate(entry.date)}`}
                            title="Delete entry"
                            onClick={() => handleDeleteClick(entry)}
                            className="shrink-0 rounded-lg border border-red-500/30 bg-surface p-2 text-accent transition-colors hover:bg-accent-subtle"
                          >
                            <Trash2 size={15} aria-hidden="true" />
                          </button>
                        </div>

                        <div className="grid grid-cols-2 gap-2 rounded-lg border border-border-subtle bg-surface p-2.5 text-center tabular-nums">
                          <div>
                            <p className="text-[10px] uppercase tracking-wide text-text-muted">Weight</p>
                            <p className="text-sm font-semibold text-text-primary">{entry.weight} kg</p>
                          </div>
                          <div>
                            <p className="text-[10px] uppercase tracking-wide text-text-muted">Calories</p>
                            <p className="text-sm font-semibold text-text-primary">
                              {Number(entry.caloriesConsumed) > 0 ? (
                                `${formatNumber(entry.caloriesConsumed)} kcal`
                              ) : (
                                <span className="text-text-muted">—</span>
                              )}
                            </p>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Desktop table */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-sm text-left">
                      <thead className="text-text-muted text-[11px] font-semibold uppercase tracking-[0.14em] border-b border-border-subtle">
                        <tr>
                          <th className="px-4 py-3.5 whitespace-nowrap text-left">Date</th>
                          <th className="px-4 py-3.5 whitespace-nowrap text-center tabular-nums">Weight</th>
                          <th className="px-4 py-3.5 whitespace-nowrap text-center tabular-nums">Change</th>
                          <th className="px-4 py-3.5 whitespace-nowrap text-center tabular-nums">Calories</th>
                          <th className="px-4 py-3.5 whitespace-nowrap text-center">Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {paginatedEntries.map((entry) => (
                          <tr key={entry.id} className="border-b border-border-subtle/50 hover:bg-surface-muted/60">
                            <td className="px-4 py-3.5 whitespace-nowrap text-left tabular-nums text-text-secondary">
                              {friendlyLocalDate(entry.date)}
                            </td>
                            <td className="px-4 py-3.5 whitespace-nowrap text-center tabular-nums text-text-primary">
                              {entry.weight} kg
                            </td>
                            <td
                              className={`px-4 py-3.5 whitespace-nowrap text-center tabular-nums ${
                                entry.delta == null || Math.abs(entry.delta) < 0.05
                                  ? 'text-text-muted'
                                  : entry.delta > 0
                                    ? 'text-amber-500'
                                    : 'text-emerald-500'
                              }`}
                            >
                              {formatDelta(entry.delta)}
                            </td>
                            <td className="px-4 py-3.5 whitespace-nowrap text-center tabular-nums text-text-primary">
                              {Number(entry.caloriesConsumed) > 0 ? (
                                `${formatNumber(entry.caloriesConsumed)} kcal`
                              ) : (
                                <span className="text-text-muted">—</span>
                              )}
                            </td>
                            <td className="px-4 py-3.5 whitespace-nowrap text-center">
                              <div className="flex items-center justify-center">
                                <button
                                  type="button"
                                  aria-label={`Delete entry from ${friendlyLocalDate(entry.date)}`}
                                  onClick={() => handleDeleteClick(entry)}
                                  className="p-2 rounded-lg border border-red-500/30 bg-surface text-accent transition-colors hover:bg-accent-subtle"
                                  title="Delete entry"
                                >
                                  <Trash2 size={15} aria-hidden="true" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="mt-4 flex flex-col gap-3 border-t border-border-subtle pt-4 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-xs text-text-muted tabular-nums">{rangeLabel}</p>
                    {filteredEntries.length > PAGE_SIZE ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setTablePage((prev) => Math.max(1, prev - 1))}
                          disabled={tablePage <= 1}
                          aria-label="Previous page"
                          className="inline-flex items-center gap-1 rounded-lg border border-border-default px-2.5 py-1.5 text-xs font-medium text-text-secondary transition-colors hover:border-accent hover:text-accent disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          <ChevronLeft size={14} aria-hidden="true" />
                          Prev
                        </button>
                        <div className="inline-flex items-center gap-1">
                          {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => (
                            <button
                              key={page}
                              type="button"
                              aria-label={`Page ${page}`}
                              aria-current={tablePage === page ? 'page' : undefined}
                              onClick={() => setTablePage(page)}
                              className={`h-7 min-w-7 rounded-lg px-1.5 text-xs font-semibold tabular-nums transition-colors ${
                                tablePage === page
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
                          onClick={() => setTablePage((prev) => Math.min(totalPages, prev + 1))}
                          disabled={tablePage >= totalPages}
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
        title="Delete Progress Entry"
        message={`Are you sure you want to delete the entry from ${friendlyLocalDate(deleteModal.entryDate)}? This action cannot be undone.`}
        loading={deleting}
        confirmLabel="Delete"
        loadingLabel="Deleting..."
      />
    </div>
  );
}
