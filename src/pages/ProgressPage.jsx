import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useActiveUser } from '../context/useActiveUser';
import { useTheme } from '../context/useTheme';
import { getProgressEntries, addProgressEntry, deleteProgressEntry } from '../services/firestoreService';
import { formatNumber } from '../utils/formatters';
import toast from 'react-hot-toast';
import ConfirmModal from '../components/Common/ConfirmModal';
import DatePicker from '../components/ui/DatePicker';
import { HiOutlineTrash } from 'react-icons/hi';
import { motion as Motion, useReducedMotion } from 'motion/react';
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  BarChart, Bar, ReferenceLine,
} from 'recharts';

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

export default function ProgressPage() {
  const { user } = useAuth();
  const { theme } = useTheme();
  const { activeUserId } = useActiveUser();
  const [entries, setEntries] = useState([]);
  const [weight, setWeight] = useState('');
  const [caloriesConsumed, setCaloriesConsumed] = useState('');
  const [date, setDate] = useState(localTodayYMD());
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [deleteModal, setDeleteModal] = useState({ open: false, entryId: null, entryDate: '' });
  const [deleting, setDeleting] = useState(false);
  const [formErrors, setFormErrors] = useState({ date: '', weight: '', calories: '' });
  const weightRef = useRef(null);
  const caloriesRef = useRef(null);

  const currentUserId = activeUserId || user?.uid;
  const isDark = theme === 'dark';

  const fetchEntries = async () => {
    try {
      const data = await getProgressEntries(currentUserId, 90);
      setEntries(data.reverse()); // oldest first for chart
    } catch {
      console.error('Failed to load progress entries');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (currentUserId) fetchEntries();
  }, [currentUserId]);

  const handleAdd = async (e) => {
    e.preventDefault();
    if (saving || deleting) return;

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
      await fetchEntries();
    } catch {
      toast.error('Failed to save');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteClick = (entry) => {
    setDeleteModal({ open: true, entryId: entry.id, entryDate: entry.date });
  };

  const handleDeleteConfirm = async () => {
    setDeleting(true);
    try {
      await deleteProgressEntry(deleteModal.entryId);
      toast.success('Entry deleted!');
      setDeleteModal({ open: false, entryId: null, entryDate: '' });
      await fetchEntries();
    } catch {
      toast.error('Failed to delete');
      console.error('Failed to delete progress entry');
    } finally {
      setDeleting(false);
    }
  };

  const handleDeleteCancel = () => {
    setDeleteModal({ open: false, entryId: null, entryDate: '' });
  };

  const inputClass =
    'w-full px-4 py-3 rounded-lg bg-surface border border-border-default text-text-primary placeholder:text-text-muted focus:outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/15';

  const entryDates = entries.map((e) => String(e.date || ''));

  const latestEntry = entries.length > 0 ? entries[entries.length - 1] : null;
  const earliestEntry = entries.length > 0 ? entries[0] : null;
  const latestWeight = latestEntry ? `${latestEntry.weight} kg` : '—';
  const totalChange =
    entries.length >= 2 && earliestEntry && latestEntry
      ? (() => {
          const delta = latestEntry.weight - earliestEntry.weight;
          const sign = delta > 0 ? '+' : delta < 0 ? '-' : '';
          return `${sign}${Math.abs(delta).toFixed(1).replace(/\.0$/, '')} kg`;
        })()
      : '—';
  const changeRange =
    entries.length >= 2 && earliestEntry && latestEntry
      ? `${shortLocalDate(earliestEntry.date)} – ${shortLocalDate(latestEntry.date)}`
      : '';
  const avgCalories =
    entries.length > 0
      ? `${formatNumber(entries.reduce((sum, e) => sum + Number(e.caloriesConsumed || 0), 0) / entries.length)} kcal`
      : '—';
  const avgRaw =
    entries.length > 0
      ? entries.reduce((sum, e) => sum + Number(e.caloriesConsumed || 0), 0) / entries.length
      : 0;

  const spanYears = new Set(entries.map((e) => parseLocalYMD(e.date)?.getFullYear()).filter(Boolean));
  const multiYear = spanYears.size > 1;

  const weightTick = (raw) => (multiYear ? friendlyLocalDate(raw) : shortLocalDate(raw));
  const calorieTick = (raw) => (multiYear ? friendlyLocalDate(raw) : shortLocalDate(raw));

  const strokeSubtle = isDark ? 'rgba(255,255,255,0.09)' : '#e2e8f0';
  const crimsonStroke = isDark ? '#ef4444' : '#dc2626';
  const barFill = isDark ? '#e4e4e7' : '#1e293b';
  const avgLine = isDark ? '#71717a' : '#94a3b8';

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
        <div>
          <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-accent">
            <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
            Body & Intake
          </p>
          <h1 className="mt-1 text-2xl font-bold text-text-primary">Progress Tracking</h1>
          <p className="text-text-secondary text-sm mt-1">Log your weight and calorie intake over time</p>
        </div>
      </Motion.div>

      <Motion.div {...fadeIn(0.04)}>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-surface rounded-2xl border border-border-subtle p-4 shadow-sm">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted">Latest Weight</p>
            <p className="mt-1 text-xl font-bold tabular-nums text-text-primary">{latestWeight}</p>
          </div>
          <div className="bg-surface rounded-2xl border border-border-subtle p-4 shadow-sm">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted">Total Change</p>
            <p className="mt-1 text-xl font-bold tabular-nums text-text-primary">{totalChange}</p>
            {changeRange ? (
              <p className="mt-0.5 text-[11px] text-text-muted tabular-nums">{changeRange}</p>
            ) : null}
          </div>
          <div className="bg-surface rounded-2xl border border-border-subtle p-4 shadow-sm">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted">Avg Calories</p>
            <p className="mt-1 text-xl font-bold tabular-nums text-text-primary">{avgCalories}</p>
          </div>
          <div className="bg-surface rounded-2xl border border-border-subtle p-4 shadow-sm">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted">Logged Entries</p>
            <p className="mt-1 text-xl font-bold tabular-nums text-text-primary">{entries.length}</p>
            <p className="mt-0.5 text-[11px] text-text-muted">{entries.length > 0 ? 'Total records' : 'No entries yet'}</p>
          </div>
        </div>
      </Motion.div>

      <Motion.div {...fadeIn(0.08)}>
        <form onSubmit={handleAdd} noValidate className="bg-surface rounded-2xl border border-border-subtle p-6 shadow-sm overflow-visible">
          <h2 className="text-lg font-semibold text-text-primary mb-4">Log Entry</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1.15fr_1fr_1fr_auto] gap-4 items-end">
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
                <p id="progress-date-error" role="alert" className="mt-1.5 text-xs text-red-400">{formErrors.date}</p>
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
              {formErrors.weight ? (
                <p id="progress-weight-error" role="alert" className="mt-1.5 text-xs text-red-400">{formErrors.weight}</p>
              ) : null}
            </div>
            <div className="min-w-0">
              <label className="block text-sm text-text-secondary mb-1" htmlFor="progress-calories">Calories Consumed</label>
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
                <p id="progress-calories-error" role="alert" className="mt-1.5 text-xs text-red-400">{formErrors.calories}</p>
              ) : null}
            </div>
            <div className="min-w-0">
              <button
                type="submit"
                disabled={saving}
                className="w-full py-3 px-6 rounded-xl bg-red-600 hover:bg-red-500 text-white font-semibold transition-colors shadow-sm shadow-red-600/20 disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {saving ? 'Saving…' : 'Add Entry'}
              </button>
            </div>
          </div>
        </form>
      </Motion.div>

      {loading ? (
        <div className="flex justify-center py-12">
          <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-red-600" />
        </div>
      ) : (
        <>
          <Motion.div {...fadeIn(0.12)}>
            <div className="bg-surface rounded-2xl border border-border-subtle p-6 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <h2 className="text-lg font-semibold text-text-primary">Weight Trend</h2>
                <div className="flex items-center gap-2">
                  {entries.length >= 2 && earliestEntry && latestEntry ? (
                    <span className="inline-flex rounded-full bg-surface-muted px-2 py-0.5 text-xs font-medium tabular-nums text-text-secondary border border-border-subtle">
                      {totalChange}
                    </span>
                  ) : null}
                  <span className="text-xs text-text-muted tabular-nums">kg</span>
                </div>
              </div>
              {entries.length === 0 ? (
                <div className="flex items-center justify-center h-72 text-text-muted text-sm">No weight entries yet.</div>
              ) : (
                <div className="h-72 min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={entries}>
                      <defs>
                        <linearGradient id="weightGradient" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor={crimsonStroke} stopOpacity={0.18} />
                          <stop offset="100%" stopColor={crimsonStroke} stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid vertical={false} strokeDasharray="3 3" stroke={strokeSubtle} />
                      <XAxis
                        dataKey="date"
                        tick={{ fill: 'var(--color-text-muted)', fontSize: 11 }}
                        tickFormatter={weightTick}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        tick={{ fill: 'var(--color-text-muted)', fontSize: 11 }}
                        tickFormatter={(v) => String(v)}
                        domain={['dataMin - 1', 'dataMax + 1']}
                        allowDecimals={false}
                        width={40}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        labelFormatter={(raw) => friendlyLocalDate(raw)}
                        formatter={(v) => [`${v} kg`, 'Weight']}
                        contentStyle={
                          isDark
                            ? { backgroundColor: '#09090d', border: '1px solid rgba(255,255,255,0.09)', borderRadius: 8 }
                            : { backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8 }
                        }
                        itemStyle={{ color: 'var(--color-text-primary)' }}
                        labelStyle={{ color: 'var(--color-text-muted)', fontSize: 11 }}
                      />
                      <Area
                        type="monotone"
                        dataKey="weight"
                        stroke={crimsonStroke}
                        strokeWidth={2.5}
                        fill="url(#weightGradient)"
                        dot={{ r: 4, stroke: 'var(--color-surface)', strokeWidth: 1.5, fill: crimsonStroke }}
                        activeDot={{ r: 6, stroke: 'var(--color-surface)', strokeWidth: 2, fill: crimsonStroke }}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </Motion.div>

          <Motion.div {...fadeIn(0.16)}>
            <div className="bg-surface rounded-2xl border border-border-subtle p-6 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <h2 className="text-lg font-semibold text-text-primary">Calorie Intake</h2>
                {entries.length > 0 ? (
                  <span className="inline-flex rounded-full bg-surface-muted px-2 py-0.5 text-xs font-medium tabular-nums text-text-secondary border border-border-subtle">
                    Avg {avgCalories}
                  </span>
                ) : null}
              </div>
              {entries.length === 0 ? (
                <div className="flex items-center justify-center h-72 text-text-muted text-sm">No calorie entries yet.</div>
              ) : (
                <div className="h-72 min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={entries}>
                      <CartesianGrid vertical={false} strokeDasharray="3 3" stroke={strokeSubtle} />
                      <XAxis
                        dataKey="date"
                        tick={{ fill: 'var(--color-text-muted)', fontSize: 11 }}
                        tickFormatter={calorieTick}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        tick={{ fill: 'var(--color-text-muted)', fontSize: 11 }}
                        tickFormatter={(v) => formatNumber(v)}
                        axisLine={false}
                        tickLine={false}
                        width={40}
                      />
                      <Tooltip
                        cursor={false}
                        labelFormatter={(raw) => friendlyLocalDate(raw)}
                        formatter={(v) => [`${formatNumber(v)} kcal`, 'Calories']}
                        contentStyle={
                          isDark
                            ? { backgroundColor: '#09090d', border: '1px solid rgba(255,255,255,0.09)', borderRadius: 8 }
                            : { backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8 }
                        }
                        itemStyle={{ color: 'var(--color-text-primary)' }}
                        labelStyle={{ color: 'var(--color-text-muted)', fontSize: 11 }}
                      />
                      {entries.length >= 2 ? (
                        <ReferenceLine y={avgRaw} stroke={avgLine} strokeDasharray="3 3" label={{ value: 'Avg', fill: avgLine, fontSize: 10, position: 'insideTopRight' }} />
                      ) : null}
                      <Bar
                        dataKey="caloriesConsumed"
                        fill={barFill}
                        radius={[8, 8, 0, 0]}
                        maxBarSize={52}
                        activeBar={{ fill: isDark ? '#ef4444' : '#dc2626' }}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </Motion.div>

          <Motion.div {...fadeIn(0.2)}>
            <div className="bg-surface rounded-2xl border border-border-subtle p-6 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <h2 className="text-lg font-semibold text-text-primary">All Entries</h2>
                <span className="inline-flex rounded-full bg-surface-muted px-2 py-0.5 text-xs font-medium tabular-nums text-text-secondary border border-border-subtle">
                  {entries.length} entries
                </span>
              </div>
              {entries.length === 0 ? (
                <p className="text-sm text-text-secondary">No progress entries yet. Start logging above!</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="text-text-muted text-[11px] font-semibold uppercase tracking-[0.14em] border-b border-border-subtle">
                      <tr>
                        <th className="px-4 py-3.5 whitespace-nowrap text-left">Date</th>
                        <th className="px-4 py-3.5 whitespace-nowrap text-center">Weight (kg)</th>
                        <th className="px-4 py-3.5 whitespace-nowrap text-center">Calories</th>
                        <th className="px-4 py-3.5 whitespace-nowrap text-center">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...entries].reverse().map((e) => (
                        <tr key={e.id} className="border-b border-border-subtle/50 hover:bg-surface-muted/60">
                          <td className="px-4 py-3.5 whitespace-nowrap text-left tabular-nums text-text-secondary">{friendlyLocalDate(e.date)}</td>
                          <td className="px-4 py-3.5 whitespace-nowrap text-center tabular-nums text-text-primary">{e.weight} kg</td>
                          <td className="px-4 py-3.5 whitespace-nowrap text-center tabular-nums text-text-primary">{formatNumber(e.caloriesConsumed)} kcal</td>
                          <td className="px-4 py-3.5 whitespace-nowrap text-center">
                            <div className="flex items-center justify-center">
                              <button
                                type="button"
                                aria-label={`Delete entry from ${friendlyLocalDate(e.date)}`}
                                onClick={() => handleDeleteClick(e)}
                                className="p-2 rounded-lg border border-border-default bg-surface text-text-secondary transition-colors hover:border-red-500 hover:text-red-600"
                                title="Delete entry"
                              >
                                <HiOutlineTrash size={16} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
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
        message={`Are you sure you want to delete the entry from ${deleteModal.entryDate}? This action cannot be undone.`}
        loading={deleting}
      />
    </div>
  );
}
