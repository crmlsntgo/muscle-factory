import { useAuth } from '../context/AuthContext';
import { useActiveUser } from '../context/useActiveUser';
import { useCalculations } from '../hooks/useCalculations';
import { useTheme } from '../context/useTheme';
import {
  saveCalculation,
  setUserGoal,
  getCalculations,
  deleteCalculation,
} from '../services/firestoreService';
import { ACTIVITY_LEVELS, GOAL_PRESETS, UNITS } from '../utils/constants';
import { formatNumber, formatDate } from '../utils/formatters';
import { validateClientInputs } from '../utils/validators';
import { kgToLb, lbToKg, cmToFt, ftToCm, calculateIdealWeightPlan } from '../utils/calculators';
import ConfirmModal from '../components/Common/ConfirmModal';
import toast from 'react-hot-toast';
import { useEffect, useRef, useState } from 'react';
import { motion as Motion, useReducedMotion } from 'motion/react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts';
import { HiOutlineEye, HiOutlinePencil, HiOutlineTrash } from 'react-icons/hi';

const NAME_LIMIT_MAX = 80;
const NAME_COUNTER_SHOW = 64;
const CTRL_CHAR_CODES = [
  0, 1, 2, 3, 4, 5, 6, 7, 8, 11, 12, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 127,
];
const CTRL_CHARS_RE = new RegExp(`[${CTRL_CHAR_CODES.map((c) => `\\x${c.toString(16).padStart(2, '0')}`).join('')}]`, 'g');

const stripControlChars = (value) => value.replace(CTRL_CHARS_RE, '').replace(/[\r\n]/g, '');

export default function CalculatorPage() {
  const { user } = useAuth();
  const { theme } = useTheme();
  const { activeUserId } = useActiveUser();
  const { inputs, results, updateInput, setAllInputs } = useCalculations({
    cacheKey: 'fitcalc_calculator_inputs',
  });
  const [entryName, setEntryName] = useState('');
  const [saving, setSaving] = useState(false);
  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [deleteModal, setDeleteModal] = useState({ open: false, calcId: null, calcName: '' });
  const [deleting, setDeleting] = useState(false);
  const [calcErrors, setCalcErrors] = useState({ age: '', weight: '', height: '' });
  const ageRef = useRef(null);
  const weightRef = useRef(null);
  const heightRef = useRef(null);

  const currentUserId = activeUserId || user?.uid;

  const fetchHistory = async () => {
    if (!currentUserId) {
      setHistory([]);
      setHistoryLoading(false);
      return;
    }

    setHistoryLoading(true);
    try {
      const rows = await getCalculations(currentUserId, 20);
      setHistory(rows);
    } catch {
      console.error('Failed to load calculation history');
      toast.error('Failed to load calculation history');
    } finally {
      setHistoryLoading(false);
    }
  };

  useEffect(() => {
    fetchHistory();
  }, [currentUserId]);

  const handleUnitSwitch = (field, newUnit) => {
    if (field === 'weight') {
      const converted = newUnit === 'lb' ? kgToLb(inputs.weight) : lbToKg(inputs.weight);
      updateInput('weight', Math.round(converted * 10) / 10);
      updateInput('weightUnit', newUnit);
    } else {
      const converted = newUnit === 'ft' ? cmToFt(inputs.height) : ftToCm(inputs.height);
      updateInput('height', Math.round(converted * 10) / 10);
      updateInput('heightUnit', newUnit);
    }
  };

  const validateSaveInputs = () => {
    const errors = { age: '', weight: '', height: '' };
    const ageNum = Number(inputs.age);
    if (!Number.isFinite(ageNum) || ageNum < 10 || ageNum > 120) {
      errors.age = 'Age must be between 10 and 120';
    }
    const weightNum = Number(inputs.weight);
    const heightNum = Number(inputs.height);
    if (!Number.isFinite(weightNum) || weightNum <= 0) {
      errors.weight = 'Enter a valid weight';
    } else {
      const wKg = inputs.weightUnit === 'lb' ? lbToKg(weightNum) : weightNum;
      if (wKg < 20 || wKg > 500) errors.weight = 'Weight seems unrealistic for the selected unit';
    }
    if (!Number.isFinite(heightNum) || heightNum <= 0) {
      errors.height = 'Enter a valid height';
    } else {
      const hCm = inputs.heightUnit === 'ft' ? ftToCm(heightNum) : heightNum;
      if (hCm < 80 || hCm > 250) errors.height = 'Height seems unrealistic for the selected unit';
    }
    return errors;
  };

  const handleSave = async () => {
    if (saving || deleting) return;

    const errs = validateSaveInputs();
    const legacyErrs = validateClientInputs({ age: inputs.age, weight: inputs.weight, height: inputs.height });
    const merged = { ...errs };
    if (legacyErrs.age) merged.age = merged.age || legacyErrs.age;
    if (legacyErrs.weight) merged.weight = merged.weight || legacyErrs.weight;
    if (legacyErrs.height) merged.height = merged.height || legacyErrs.height;

    if (merged.age || merged.weight || merged.height) {
      setCalcErrors(merged);
      if (merged.age) ageRef.current?.focus();
      else if (merged.weight) weightRef.current?.focus();
      else heightRef.current?.focus();
      return;
    }
    setCalcErrors({ age: '', weight: '', height: '' });

    setSaving(true);
    try {
      await Promise.all([
        saveCalculation({
          userId: currentUserId,
          name: entryName.replace(/\s+/g, ' ').trim() || null,
          age: inputs.age,
          gender: inputs.gender,
          weight: inputs.weight,
          weightUnit: inputs.weightUnit,
          height: inputs.height,
          heightUnit: inputs.heightUnit,
          activityLevel: inputs.activityLevel,
          inputSnapshot: {
            age: inputs.age,
            gender: inputs.gender,
            weight: inputs.weight,
            weightUnit: inputs.weightUnit,
            height: inputs.height,
            heightUnit: inputs.heightUnit,
            activityLevel: inputs.activityLevel,
            goal: inputs.goal,
          },
          bmr: results.bmr,
          tdee: results.tdee,
          calories: results.calories,
          macros: results.macros,
          goal: inputs.goal,
        }),
        setUserGoal(currentUserId, {
          goalType: inputs.goal,
          targetCalories: results.calories,
          macroSplit: results.macros,
        }),
      ]);
      toast.success('Calculation saved!');
      await fetchHistory();
    } catch {
      toast.error('Failed to save');
      console.error('Failed to save calculation');
    } finally {
      setSaving(false);
    }
  };

  const handleNumberInputFocus = (event) => {
    if (event.currentTarget.value === '0') {
      event.currentTarget.select();
    }
  };

  const handleNumberInputWheel = (event) => {
    event.currentTarget.blur();
  };

  const clearFieldError = (field) => {
    setCalcErrors((prev) => ({ ...prev, [field]: '' }));
  };

  const macroData = [
    { name: 'Protein', value: results.macros.protein },
    { name: 'Carbs', value: results.macros.carbs },
    { name: 'Fats', value: results.macros.fats },
  ];

  const macroColors =
    theme === 'dark'
      ? { protein: '#ef4444', carbs: '#e2e8f0', fats: '#f59e0b' }
      : { protein: '#dc2626', carbs: '#1e293b', fats: '#d97706' };
  const chartColors = [macroColors.protein, macroColors.carbs, macroColors.fats];

  const tooltipCard =
    theme === 'dark'
      ? { backgroundColor: '#09090d', border: 'none', borderRadius: 8 }
      : { backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8 };
  const tooltipText = theme === 'dark' ? '#f8fafc' : '#0f172a';

  const idealPlan = calculateIdealWeightPlan({
    weightKg: results.weightKg,
    heightCm: results.heightCm,
    goal: inputs.goal,
  });

  const idealTimelineText = (() => {
    if (!idealPlan) return 'Enter valid weight and height to generate an estimate.';

    if (idealPlan.weeksToTarget === 0) {
      return 'You are already at the selected goal target based on your current stats.';
    }

    if (idealPlan.weeksToTarget == null) {
      if (inputs.goal === 'maintain') {
        return 'Maintenance keeps body weight stable. Choose cut or bulk to estimate movement to a new target.';
      }
      return 'The selected goal direction does not move toward this target from your current weight.';
    }

    const roundedWeeks = Math.max(1, Math.ceil(idealPlan.weeksToTarget));
    const roundedMonths = idealPlan.monthsToTarget.toFixed(1);
    return `Estimated timeline: about ${roundedWeeks} weeks (~${roundedMonths} months).`;
  })();

  const bmi = results.heightCm > 0 ? results.weightKg / ((results.heightCm / 100) ** 2) : null;

  const bmiStatus = (() => {
    if (!bmi || !Number.isFinite(bmi)) return 'N/A';
    if (bmi < 18.5) return 'Underweight';
    if (bmi < 25) return 'Healthy';
    if (bmi < 30) return 'Overweight';
    return 'Obesity';
  })();

  const bmiStatusClass = (() => {
    if (!bmi || !Number.isFinite(bmi)) return 'text-text-muted bg-surface-muted border border-border-subtle';
    if (bmi < 18.5) return 'text-warning bg-warning-subtle border border-warning-border';
    if (bmi < 25) return 'text-success bg-success-subtle border border-success-border';
    if (bmi < 30) return 'text-warning bg-warning-subtle border border-warning-border';
    return 'text-danger bg-danger-subtle border border-danger-border';
  })();

  const dailyDirectionLabel =
    results.surplus > 0 ? 'Surplus mode' : results.surplus < 0 ? 'Deficit mode' : 'Maintenance mode';

  const coerceNumber = (value, fallback) => {
    const next = Number(value);
    return Number.isFinite(next) ? next : fallback;
  };

  const handleLoadHistoryRecord = (record) => {
    const snapshot = record.inputSnapshot || {};

    setAllInputs({
      age: coerceNumber(snapshot.age ?? record.age, inputs.age),
      gender: snapshot.gender || record.gender || inputs.gender,
      weight: coerceNumber(snapshot.weight ?? record.weight, inputs.weight),
      weightUnit: snapshot.weightUnit || record.weightUnit || inputs.weightUnit,
      height: coerceNumber(snapshot.height ?? record.height, inputs.height),
      heightUnit: snapshot.heightUnit || record.heightUnit || inputs.heightUnit,
      activityLevel: snapshot.activityLevel || record.activityLevel || inputs.activityLevel,
      goal: snapshot.goal || record.goal || inputs.goal,
    });

    setEntryName((record.name || '').trim());
    toast.success('Calculation loaded for editing');
  };

  const handleDeleteClick = (record) => {
    setDeleteModal({
      open: true,
      calcId: record.id,
      calcName: record.name || GOAL_PRESETS[record.goal]?.label || 'this calculation',
    });
  };

  const handleDeleteCancel = () => {
    if (deleting) return;
    setDeleteModal({ open: false, calcId: null, calcName: '' });
  };

  const handleDeleteConfirm = async () => {
    if (!deleteModal.calcId) return;

    setDeleting(true);
    try {
      await deleteCalculation(deleteModal.calcId);
      toast.success('Calculation deleted!');
      setDeleteModal({ open: false, calcId: null, calcName: '' });
      await fetchHistory();
    } catch {
      toast.error('Failed to delete calculation');
      console.error('Failed to delete calculation');
    } finally {
      setDeleting(false);
    }
  };

  const inputClass =
    'w-full px-4 py-3 rounded-lg bg-surface border border-border-default text-text-primary focus:outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/15 placeholder:text-text-muted';

  const shouldReduce = useReducedMotion();
  const fadeIn = (delay = 0) =>
    shouldReduce
      ? {}
      : {
          initial: { opacity: 0, y: 12 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.35, delay },
        };

  return (
    <div className="space-y-8">
      <Motion.div {...fadeIn(0)}>
        <div>
          <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-accent">
            <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
            Nutrition & Targets
          </p>
          <h1 className="mt-1 text-2xl font-bold text-text-primary">Fitness Calculator</h1>
          <p className="text-text-secondary text-sm mt-1">Adjust inputs and results update instantly</p>
        </div>
      </Motion.div>

      <div className="grid lg:grid-cols-2 gap-8">
        <Motion.div {...fadeIn(0.05)} className="space-y-6 self-start">
          <div className="bg-surface rounded-2xl border border-border-subtle p-6 shadow-sm space-y-5">
            <h2 className="text-lg font-semibold text-text-primary">Your Details</h2>

            <div>
              <label className="block text-sm text-text-secondary mb-1">Gender</label>
              <div className="flex gap-2 p-1 rounded-xl border border-border-subtle bg-surface-muted" role="group" aria-label="Gender">
                {['male', 'female'].map((g) => (
                  <button
                    key={g}
                    type="button"
                    aria-pressed={inputs.gender === g}
                    onClick={() => updateInput('gender', g)}
                    className={`flex-1 py-2 rounded-lg text-sm font-medium transition-colors ${
                      inputs.gender === g
                        ? 'bg-red-600 text-white shadow-sm'
                        : 'text-text-secondary hover:text-text-primary'
                    }`}
                  >
                    {g.charAt(0).toUpperCase() + g.slice(1)}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-sm text-text-secondary" htmlFor="calc-name">Name (Optional)</label>
                {entryName.length >= NAME_COUNTER_SHOW ? (
                  <span
                    className={`tabular-nums text-[11px] ${entryName.length === NAME_LIMIT_MAX ? 'text-red-400' : 'text-text-muted'}`}
                  >
                    {entryName.length} / {NAME_LIMIT_MAX}
                  </span>
                ) : null}
              </div>
              <input
                id="calc-name"
                type="text"
                maxLength={NAME_LIMIT_MAX}
                autoComplete="name"
                value={entryName}
                onChange={(e) => setEntryName(stripControlChars(e.target.value).slice(0, NAME_LIMIT_MAX))}
                className={inputClass}
                placeholder="Name"
              />
            </div>

            <div>
              <label className="block text-sm text-text-secondary mb-1" htmlFor="calc-age">Age</label>
              <input
                id="calc-age"
                ref={ageRef}
                type="number"
                inputMode="numeric"
                value={inputs.age}
                onChange={(e) => {
                  updateInput('age', Number(e.target.value));
                  clearFieldError('age');
                }}
                onFocus={handleNumberInputFocus}
                onWheel={handleNumberInputWheel}
                min={10}
                max={120}
                aria-invalid={Boolean(calcErrors.age)}
                aria-describedby={calcErrors.age ? 'calc-age-error' : undefined}
                className={inputClass}
              />
              {calcErrors.age ? (
                <p id="calc-age-error" role="alert" className="mt-1.5 text-xs text-red-400">{calcErrors.age}</p>
              ) : null}
            </div>

            <div>
              <label className="block text-sm text-text-secondary mb-1" htmlFor="calc-weight">Weight</label>
              <div className="flex gap-2">
                <input
                  id="calc-weight"
                  ref={weightRef}
                  type="number"
                  inputMode="decimal"
                  value={inputs.weight}
                  onChange={(e) => {
                    updateInput('weight', Number(e.target.value));
                    clearFieldError('weight');
                  }}
                  onFocus={handleNumberInputFocus}
                  onWheel={handleNumberInputWheel}
                  min={1}
                  step="0.1"
                  aria-invalid={Boolean(calcErrors.weight)}
                  aria-describedby={calcErrors.weight ? 'calc-weight-error' : undefined}
                  className={`${inputClass} flex-1`}
                />
                <div className="flex rounded-lg border border-border-subtle bg-surface-muted p-1">
                  {UNITS.weight.map((u) => (
                    <button
                      key={u}
                      type="button"
                      aria-pressed={inputs.weightUnit === u}
                      onClick={() => handleUnitSwitch('weight', u)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                        inputs.weightUnit === u
                          ? 'bg-red-600 text-white shadow-sm'
                          : 'text-text-secondary hover:text-text-primary'
                      }`}
                    >
                      {u}
                    </button>
                  ))}
                </div>
              </div>
              {calcErrors.weight ? (
                <p id="calc-weight-error" role="alert" className="mt-1.5 text-xs text-red-400">{calcErrors.weight}</p>
              ) : null}
            </div>

            <div>
              <label className="block text-sm text-text-secondary mb-1" htmlFor="calc-height">Height</label>
              <div className="flex gap-2">
                <input
                  id="calc-height"
                  ref={heightRef}
                  type="number"
                  inputMode="decimal"
                  value={inputs.height}
                  onChange={(e) => {
                    updateInput('height', Number(e.target.value));
                    clearFieldError('height');
                  }}
                  onFocus={handleNumberInputFocus}
                  onWheel={handleNumberInputWheel}
                  min={1}
                  step="0.1"
                  aria-invalid={Boolean(calcErrors.height)}
                  aria-describedby={calcErrors.height ? 'calc-height-error' : undefined}
                  className={`${inputClass} flex-1`}
                />
                <div className="flex rounded-lg border border-border-subtle bg-surface-muted p-1">
                  {UNITS.height.map((u) => (
                    <button
                      key={u}
                      type="button"
                      aria-pressed={inputs.heightUnit === u}
                      onClick={() => handleUnitSwitch('height', u)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                        inputs.heightUnit === u
                          ? 'bg-red-600 text-white shadow-sm'
                          : 'text-text-secondary hover:text-text-primary'
                      }`}
                    >
                      {u}
                    </button>
                  ))}
                </div>
              </div>
              {calcErrors.height ? (
                <p id="calc-height-error" role="alert" className="mt-1.5 text-xs text-red-400">{calcErrors.height}</p>
              ) : null}
            </div>

            <div>
              <label className="block text-sm text-text-secondary mb-1" htmlFor="calc-activity">Activity Level</label>
              <select
                id="calc-activity"
                value={inputs.activityLevel}
                onChange={(e) => updateInput('activityLevel', e.target.value)}
                className={inputClass}
              >
                {ACTIVITY_LEVELS.map((l) => (
                  <option key={l.value} value={l.value}>
                    {l.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm text-text-secondary mb-1">Fitness Goal</label>
              <div className="grid grid-cols-2 gap-2" role="group" aria-label="Fitness Goal">
                {Object.entries(GOAL_PRESETS).map(([key, g]) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={inputs.goal === key}
                    onClick={() => updateInput('goal', key)}
                    className={`flex-1 py-2 rounded-lg text-sm font-medium transition-colors border ${
                      inputs.goal === key
                        ? 'bg-red-600 text-white shadow-sm border-red-600'
                        : 'border-border-subtle text-text-secondary hover:border-accent hover:text-text-primary'
                    }`}
                  >
                    {g.label}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="w-full py-3 rounded-xl bg-red-600 hover:bg-red-500 text-white font-semibold transition-colors shadow-sm shadow-red-600/20 disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {saving ? 'Saving…' : 'Save Calculation'}
            </button>

            <div className="rounded-xl bg-surface-muted border border-border-subtle p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[11px] font-semibold uppercase tracking-[0.2em] text-accent">Session Snapshot</h3>
                <span className="inline-flex items-center gap-1.5 text-xs text-text-secondary">
                  <span className="h-1.5 w-1.5 rounded-full bg-success animate-pulse" aria-hidden="true" />
                  Live status
                </span>
              </div>

              <div className="grid sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-border-subtle">
                <div className="py-2 sm:py-0 sm:px-3 first:pl-0 last:pr-0">
                  <p className="text-[11px] text-text-muted">Current BMI</p>
                  <p className="text-sm font-bold tabular-nums text-text-primary">{bmi ? bmi.toFixed(1) : '—'}</p>
                </div>
                <div className="py-2 sm:py-0 sm:px-3">
                  <p className="text-[11px] text-text-muted">BMI Status</p>
                  <p className={`mt-0.5 inline-flex rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${bmiStatusClass}`}>
                    {bmiStatus}
                  </p>
                </div>
                <div className="py-2 sm:py-0 sm:px-3 last:pr-0">
                  <p className="text-[11px] text-text-muted">Goal Pace</p>
                  <p className="text-sm font-bold tabular-nums text-text-primary">
                    {idealPlan?.weeklyRateKg > 0 ? `${idealPlan.weeklyRateKg.toFixed(2)} kg/wk` : 'Steady'}
                  </p>
                </div>
              </div>

              <p className="text-xs text-text-secondary tabular-nums">
                {dailyDirectionLabel} with {Math.abs(results.surplus)} kcal/day from maintenance.
              </p>
            </div>
          </div>
        </Motion.div>

        <div className="space-y-6">
          <Motion.div {...fadeIn(0.1)}>
            <div className="bg-surface rounded-2xl border border-border-subtle p-6 shadow-sm">
              <h2 className="text-lg font-semibold text-text-primary mb-4">Results</h2>
              <div className="grid grid-cols-2 gap-4">
                <div className="bg-surface-muted rounded-xl p-4 border border-border-subtle">
                  <p className="text-text-muted text-xs mb-1">BMR</p>
                  <p className="text-xl font-bold tabular-nums text-text-primary">{formatNumber(results.bmr)} <span className="text-xs text-text-muted">kcal</span></p>
                </div>
                <div className="bg-surface-muted rounded-xl p-4 border border-border-subtle">
                  <p className="text-text-muted text-xs mb-1">TDEE</p>
                  <p className="text-xl font-bold tabular-nums text-text-primary">{formatNumber(results.tdee)} <span className="text-xs text-text-muted">kcal</span></p>
                </div>
                <div className="relative overflow-hidden rounded-xl border border-red-500/30 bg-surface-muted p-4">
                  <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-red-600" />
                  <p className="text-text-muted text-xs mb-1">Daily Target</p>
                  <p className="text-xl font-bold tabular-nums text-text-primary">{formatNumber(results.calories)} <span className="text-xs text-text-muted">kcal</span></p>
                </div>
                <div className="bg-surface-muted rounded-xl p-4 border border-border-subtle">
                  <p className="text-text-muted text-xs mb-1">Surplus / Deficit</p>
                  <p className={`text-xl font-bold tabular-nums ${results.surplus >= 0 ? 'text-text-primary' : 'text-danger'}`}>
                    {results.surplus >= 0 ? '+' : ''}{results.surplus} <span className="text-xs text-text-muted">kcal</span>
                  </p>
                </div>
              </div>
            </div>
          </Motion.div>

          <Motion.div {...fadeIn(0.15)}>
            <div className="bg-surface rounded-2xl border border-border-subtle p-6 shadow-sm">
              <h2 className="text-lg font-semibold text-text-primary mb-2">Ideal Weight & Timeline</h2>
              <p className="text-sm text-text-secondary mb-4">
                Based on healthy BMI range (18.5-24.9) and your selected goal strategy.
              </p>

              {idealPlan ? (
                <>
                  <div className="grid sm:grid-cols-3 gap-3">
                    <div className="bg-surface-muted rounded-xl p-4 border border-border-subtle">
                      <p className="text-text-muted text-xs mb-1">Ideal Weight Range</p>
                      <p className="text-base font-bold tabular-nums text-text-primary">
                        {idealPlan.minIdealWeight.toFixed(1)}-{idealPlan.maxIdealWeight.toFixed(1)} kg
                      </p>
                    </div>
                    <div className="bg-surface-muted rounded-xl p-4 border border-border-subtle">
                      <p className="text-text-muted text-xs mb-1">Goal Target Weight</p>
                      <p className="text-base font-bold tabular-nums text-text-primary">{idealPlan.targetWeight.toFixed(1)} kg</p>
                    </div>
                    <div className="bg-surface-muted rounded-xl p-4 border border-border-subtle">
                      <p className="text-text-muted text-xs mb-1">Change Needed</p>
                      <p className={`text-base font-bold tabular-nums ${idealPlan.weightDeltaKg >= 0 ? 'text-text-primary' : 'text-danger'}`}>
                        {idealPlan.weightDeltaKg >= 0 ? '+' : ''}{idealPlan.weightDeltaKg.toFixed(1)} kg
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 rounded-xl bg-surface-muted p-4 pl-4 border-l-2 border-red-600 space-y-1">
                    <p className="text-sm font-semibold text-accent">{GOAL_PRESETS[inputs.goal]?.label ?? 'Selected Goal'}</p>
                    <p className="text-xs text-text-secondary tabular-nums">
                      Calorie strategy: {idealPlan.dailyCalorieAdjust >= 0 ? '+' : ''}{idealPlan.dailyCalorieAdjust} kcal/day
                      {idealPlan.weeklyRateKg > 0 ? ` | Estimated pace: ${idealPlan.weeklyRateKg.toFixed(2)} kg/week` : ''}
                    </p>
                    <p className="text-sm text-text-secondary">{idealTimelineText}</p>
                  </div>
                </>
              ) : (
                <div className="rounded-xl bg-surface-muted border border-border-subtle p-4">
                  <p className="text-sm text-text-secondary">{idealTimelineText}</p>
                </div>
              )}
            </div>
          </Motion.div>

          <Motion.div {...fadeIn(0.2)}>
            <div className="min-w-0 bg-surface rounded-2xl border border-border-subtle p-6 shadow-sm">
              <h2 className="text-lg font-semibold text-text-primary mb-2">Macronutrient Breakdown</h2>
              <div className="relative h-56 min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={macroData}
                      cx="50%"
                      cy="50%"
                      innerRadius="64%"
                      outerRadius="86%"
                      paddingAngle={3}
                      cornerRadius={6}
                      stroke="none"
                      dataKey="value"
                    >
                      {macroData.map((_, i) => (
                        <Cell key={i} fill={chartColors[i]} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(v) => `${v}g`}
                      contentStyle={tooltipCard}
                      itemStyle={{ color: tooltipText }}
                      labelStyle={{ color: tooltipText }}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <p className="text-2xl font-black tabular-nums text-text-primary">{formatNumber(results.calories)}</p>
                  <p className="text-xs text-text-muted tabular-nums">kcal / day</p>
                </div>
              </div>
              <div className="mt-4 space-y-3">
                {[
                  { label: 'Protein', grams: results.macros.protein, cal: results.macros.protein * 4, key: 'protein' },
                  { label: 'Carbs', grams: results.macros.carbs, cal: results.macros.carbs * 4, key: 'carbs' },
                  { label: 'Fats', grams: results.macros.fats, cal: results.macros.fats * 9, key: 'fats' },
                ].map((m) => {
                  const pct = results.calories > 0 ? Math.round((m.cal / results.calories) * 100) : 0;
                  return (
                    <div key={m.label} className="flex items-center gap-2 text-xs">
                      <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: macroColors[m.key] }} aria-hidden="true" />
                      <span className="w-16 text-text-secondary">{m.label}</span>
                      <span className="tabular-nums text-text-primary">{m.grams}g</span>
                      <span className="tabular-nums text-text-muted">{formatNumber(m.cal)} kcal ({pct}%)</span>
                      <div className="ml-auto h-2 flex-1 rounded-full overflow-hidden bg-surface-muted min-w-[60px]">
                        <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: macroColors[m.key] }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </Motion.div>
        </div>
      </div>

      <Motion.div {...fadeIn(0.25)}>
        <div className="bg-surface rounded-2xl border border-border-subtle p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h2 className="text-lg font-semibold text-text-primary">Calculation History</h2>
            <span className="inline-flex rounded-full bg-surface-muted px-2.5 py-0.5 text-xs font-medium tabular-nums text-text-secondary border border-border-subtle">
              {history.length} saved
            </span>
          </div>

          {historyLoading ? (
            <div className="flex items-center justify-center h-28">
              <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-red-600" />
            </div>
          ) : history.length === 0 ? (
            <p className="text-sm text-text-secondary">No saved calculations yet. Save one from the form above.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-text-muted text-[11px] font-semibold uppercase tracking-[0.14em] border-b border-border-subtle">
                  <tr>
                    <th className="px-4 py-3.5 whitespace-nowrap text-left">Date</th>
                    <th className="px-4 py-3.5 whitespace-nowrap text-left">Name</th>
                    <th className="px-4 py-3.5 whitespace-nowrap text-center">Goal</th>
                    <th className="px-4 py-3.5 whitespace-nowrap text-center tabular-nums">BMR</th>
                    <th className="px-4 py-3.5 whitespace-nowrap text-center tabular-nums">TDEE</th>
                    <th className="px-4 py-3.5 whitespace-nowrap text-center tabular-nums">Calories</th>
                    <th className="px-4 py-3.5 whitespace-nowrap text-center tabular-nums">P / C / F</th>
                    <th className="px-4 py-3.5 whitespace-nowrap text-center">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((h) => (
                    <tr key={h.id} className="border-b border-border-subtle/50 hover:bg-surface-muted/60">
                      <td className="px-4 py-3.5 whitespace-nowrap text-left text-text-secondary text-xs tabular-nums">{formatDate(h.createdAt)}</td>
                      <td className="px-4 py-3.5 whitespace-nowrap text-left font-medium text-text-primary">{h.name?.trim() || '—'}</td>
                      <td className="px-4 py-3.5 whitespace-nowrap text-center">
                        <span className="inline-flex rounded-full bg-surface-muted px-2 py-0.5 text-xs font-medium text-text-secondary border border-border-subtle capitalize">
                          {GOAL_PRESETS[h.goal]?.label ?? h.goal}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap text-center tabular-nums text-text-secondary">{formatNumber(h.bmr)}</td>
                      <td className="px-4 py-3.5 whitespace-nowrap text-center tabular-nums text-text-secondary">{formatNumber(h.tdee)}</td>
                      <td className="px-4 py-3.5 whitespace-nowrap text-center tabular-nums font-semibold text-accent">{formatNumber(h.calories)}</td>
                      <td className="px-4 py-3.5 whitespace-nowrap text-center tabular-nums text-text-secondary">
                        {h.macros?.protein}g / {h.macros?.carbs}g / {h.macros?.fats}g
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap text-center">
                        <div className="flex items-center justify-center gap-2">
                          <button
                            type="button"
                            aria-label="Load calculation"
                            onClick={() => handleLoadHistoryRecord(h)}
                            className="p-2 rounded-lg border border-border-default bg-surface text-text-secondary transition-colors hover:border-accent hover:text-accent"
                            title="Load calculation for editing"
                          >
                            <span className="relative inline-flex">
                              <HiOutlineEye size={16} />
                              <HiOutlinePencil size={10} className="absolute -right-1 -bottom-1" />
                            </span>
                          </button>
                          <button
                            type="button"
                            aria-label="Delete calculation"
                            onClick={() => handleDeleteClick(h)}
                            className="p-2 rounded-lg border border-border-default bg-surface text-text-secondary transition-colors hover:border-red-500 hover:text-red-600"
                            title="Delete calculation"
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

      <ConfirmModal
        isOpen={deleteModal.open}
        onClose={handleDeleteCancel}
        onConfirm={handleDeleteConfirm}
        title="Delete Calculation"
        message={`Are you sure you want to delete ${deleteModal.calcName}? This action cannot be undone.`}
        loading={deleting}
      />
    </div>
  );
}
