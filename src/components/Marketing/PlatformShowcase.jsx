import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowRight, Calculator, Check, X } from 'lucide-react';
import { ContainerScroll } from '@/components/ui/container-scroll-animation';
import {
  calculateAll,
  calculateIdealWeightPlan,
  cmToFt,
  ftToCm,
  kgToLb,
  lbToKg,
} from '@/utils/calculators';
import { ACTIVITY_LEVELS, GOAL_PRESETS } from '@/utils/constants';

const MotionDiv = motion.div;
const MotionButton = motion.button;

const DEFAULT_INPUTS = {
  gender: 'male',
  age: '25',
  weight: '70',
  weightUnit: 'kg',
  height: '172',
  heightUnit: 'cm',
  activityLevel: 'moderate',
  goal: 'leanBulk',
};

const TABS = [
  { id: 'nutrition', label: 'Nutrition' },
  { id: 'food-log', label: 'Food Log' },
  { id: 'progress', label: 'Progress' },
  { id: 'gym-logs', label: 'Gym Logs' },
];

const MEAL_LOG = [
  { name: 'Breakfast', detail: 'Oats, whey & berries', grams: 320, kcal: 420, protein: 32, carbs: 54, fats: 9 },
  { name: 'Lunch', detail: 'Grilled chicken & rice', grams: 410, kcal: 610, protein: 48, carbs: 68, fats: 14 },
  { name: 'Pre-Workout', detail: 'Banana & electrolytes', grams: 120, kcal: 160, protein: 2, carbs: 38, fats: 0 },
  { name: 'Dinner', detail: 'Salmon & greens', grams: 290, kcal: 540, protein: 42, carbs: 22, fats: 26 },
];

const MEAL_TOTALS = MEAL_LOG.reduce(
  (acc, meal) => ({
    kcal: acc.kcal + meal.kcal,
    grams: acc.grams + meal.grams,
    protein: acc.protein + meal.protein,
    carbs: acc.carbs + meal.carbs,
    fats: acc.fats + meal.fats,
  }),
  { kcal: 0, grams: 0, protein: 0, carbs: 0, fats: 0 }
);

const WEIGHT_SERIES = [78.4, 77.9, 77.4, 77.0, 76.5, 76.1, 75.7, 75.2];

const PROGRESS_STATS = [
  { label: 'Weekly Adherence', value: '96%' },
  { label: 'Current Streak', value: '21 days' },
  { label: 'Logged Sessions', value: '34' },
];

const CHECKIN_DAYS = [true, true, false, true, true, true, true, true, true, true, true, true, true, true];
const CHECKIN_ACTIVE_COUNT = CHECKIN_DAYS.filter(Boolean).length;

const RECENT_SESSIONS = [
  { date: 'Dec 17', focus: 'Push — Chest & Shoulders', duration: '62 min' },
  { date: 'Dec 15', focus: 'Pull — Back & Biceps', duration: '58 min' },
  { date: 'Dec 13', focus: 'Legs — Strength', duration: '71 min' },
];

const CHART_WIDTH = 360;
const CHART_HEIGHT = 140;
const CHART_PADDING = 16;
const CHART_MIN = Math.min(...WEIGHT_SERIES) - 0.6;
const CHART_MAX = Math.max(...WEIGHT_SERIES) + 0.6;
const CHART_POINTS = WEIGHT_SERIES.map((value, index) => {
  const x = CHART_PADDING + (index * (CHART_WIDTH - CHART_PADDING * 2)) / (WEIGHT_SERIES.length - 1);
  const y = CHART_PADDING + ((CHART_MAX - value) / (CHART_MAX - CHART_MIN)) * (CHART_HEIGHT - CHART_PADDING * 2);
  return [Number(x.toFixed(1)), Number(y.toFixed(1))];
});
const CHART_LINE = CHART_POINTS.map(([x, y], index) => `${index === 0 ? 'M' : 'L'} ${x} ${y}`).join(' ');
const CHART_AREA = `${CHART_LINE} L ${CHART_POINTS[CHART_POINTS.length - 1][0]} ${CHART_HEIGHT} L ${CHART_POINTS[0][0]} ${CHART_HEIGHT} Z`;

const FIELD_CLASS =
  'w-full rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-sm text-white outline-none transition-colors placeholder:text-zinc-600 focus:border-red-500/60 focus:ring-2 focus:ring-red-500/20';
const SELECT_CLASS =
  'w-full rounded-lg border border-white/10 bg-[#111117] px-3 py-2 text-sm text-white outline-none transition-colors focus:border-red-500/60 focus:ring-2 focus:ring-red-500/20';

const roundTo = (value, decimals) => {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
};

const getSurplusLabel = (surplus) => {
  if (surplus > 0) return `+${surplus} kcal surplus`;
  if (surplus < 0) return `${surplus} kcal deficit`;
  return 'Maintenance';
};

const getMacroShare = (grams, kcalPerGram, calories) => {
  if (!calories) return 0;
  return Math.round(((grams * kcalPerGram) / calories) * 100);
};

const buildMacroBreakdown = (results) => {
  if (!results) return [];
  return [
    {
      label: 'Protein',
      grams: results.macros.protein,
      pct: getMacroShare(results.macros.protein, 4, results.calories),
      barClass: 'bg-red-500',
    },
    {
      label: 'Carbs',
      grams: results.macros.carbs,
      pct: getMacroShare(results.macros.carbs, 4, results.calories),
      barClass: 'bg-slate-300',
    },
    {
      label: 'Fats',
      grams: results.macros.fats,
      pct: getMacroShare(results.macros.fats, 9, results.calories),
      barClass: 'bg-amber-500/70',
    },
  ];
};

function ShowcaseHeader() {
  return (
    <div className="mx-auto max-w-3xl">
      <p className="inline-flex items-center justify-center gap-2 text-[11px] font-semibold uppercase tracking-[0.22em] text-red-600">
        <span className="h-1.5 w-1.5 rounded-full bg-red-600" aria-hidden="true" />
        Inside the Platform
      </p>
      <h2 className="mt-3 text-3xl font-extrabold leading-[1.08] tracking-tight text-slate-900 sm:text-4xl lg:text-5xl">
        One Workspace For<br className="hidden sm:block" /> <span className="text-red-600">Every Rep &amp; Macro</span>
      </h2>
      <p className="mx-auto mt-3 max-w-2xl text-sm text-slate-600 sm:text-base">
        Preview nutrition targets, daily meal logs, strength trends, and attendance streaks — then test your own
        numbers with the live macro calculator.
      </p>
    </div>
  );
}

function MacroBars({ breakdown, reduceMotion }) {
  return (
    <div className="space-y-3">
      {breakdown.map((macro) => (
        <div key={macro.label}>
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-zinc-200">{macro.label}</span>
            <span className="tabular-nums text-zinc-400">
              {macro.grams} g · {macro.pct}%
            </span>
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
            <MotionDiv
              className={`h-full w-full origin-left rounded-full ${macro.barClass}`}
              initial={reduceMotion ? false : { scaleX: 0 }}
              animate={{ scaleX: Math.min(macro.pct, 100) / 100 }}
              transition={{ duration: reduceMotion ? 0 : 0.5, ease: [0.22, 1, 0.36, 1] }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

function NutritionTab({ results, goalLabel, onAdjust, reduceMotion }) {
  if (!results) {
    return (
      <div className="grid h-full place-items-center">
        <p className="rounded-xl border border-white/[0.08] bg-white/[0.02] px-4 py-3 text-xs text-zinc-400">
          Enter valid height, weight, and age to calculate.
        </p>
      </div>
    );
  }

  const breakdown = buildMacroBreakdown(results);

  return (
    <div>
      <div className="rounded-2xl border border-red-500/25 bg-gradient-to-br from-red-500/[0.14] via-red-500/[0.04] to-transparent p-4 sm:p-5">
        <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-red-300">Daily Target Calories</p>
        <div className="mt-2 flex flex-wrap items-end gap-3">
          <p className="text-4xl font-black tabular-nums tracking-tight text-white sm:text-5xl">
            {results.calories.toLocaleString()}
          </p>
          <span className="mb-1.5 rounded-full border border-red-500/40 bg-red-500/15 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-red-200">
            {getSurplusLabel(results.surplus)}
          </span>
        </div>
        <p className="mt-1 text-xs text-zinc-400">
          kcal / day vs TDEE {results.tdee.toLocaleString()} kcal
        </p>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2.5">
        <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-500">BMR</p>
          <p className="mt-1 text-lg font-bold tabular-nums text-white">{results.bmr.toLocaleString()}</p>
          <p className="text-[10px] text-zinc-500">kcal at rest</p>
        </div>
        <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-500">TDEE</p>
          <p className="mt-1 text-lg font-bold tabular-nums text-white">{results.tdee.toLocaleString()}</p>
          <p className="text-[10px] text-zinc-500">kcal total</p>
        </div>
        <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-500">Goal</p>
          <p className="mt-1 truncate text-sm font-bold text-white" title={goalLabel}>
            {goalLabel}
          </p>
          <p className="text-[10px] text-zinc-500">selected preset</p>
        </div>
      </div>

      <div className="mt-3 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-4">
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-zinc-400">Macro Breakdown</p>
          <span className="text-[10px] text-zinc-500">grams / share of calories</span>
        </div>
        <div className="mt-3">
          <MacroBars breakdown={breakdown} reduceMotion={reduceMotion} />
        </div>
      </div>

      <button
        type="button"
        onClick={onAdjust}
        className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-red-400 transition-colors hover:text-red-300"
      >
        Adjust these numbers
        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}

function FoodLogTab() {
  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-bold text-white">Today&apos;s Meal Log</p>
        <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
          Sample Data
        </span>
      </div>

      <ul className="mt-3 space-y-2">
        {MEAL_LOG.map((meal) => (
          <li key={meal.name} className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white">{meal.name}</p>
                <p className="truncate text-xs text-zinc-400">{meal.detail}</p>
              </div>
              <div className="shrink-0 text-right">
                <p className="text-sm font-bold tabular-nums text-white">{meal.kcal} kcal</p>
                <p className="text-[10px] tabular-nums text-zinc-500">{meal.grams} g</p>
              </div>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5 text-[10px] font-semibold tabular-nums">
              <span className="rounded-full border border-red-500/25 bg-red-500/10 px-2 py-0.5 text-red-200">
                P {meal.protein}g
              </span>
              <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-zinc-300">
                C {meal.carbs}g
              </span>
              <span className="rounded-full border border-amber-500/25 bg-amber-500/10 px-2 py-0.5 text-amber-200">
                F {meal.fats}g
              </span>
            </div>
          </li>
        ))}
      </ul>

      <div className="mt-3 rounded-xl border border-red-500/25 bg-red-500/[0.08] px-3 py-2.5">
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-red-200">Daily Total</p>
          <p className="text-sm font-bold tabular-nums text-white">{MEAL_TOTALS.kcal} kcal</p>
        </div>
        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] tabular-nums text-zinc-400">
          <span>{MEAL_TOTALS.grams} g logged</span>
          <span>
            P {MEAL_TOTALS.protein}g · C {MEAL_TOTALS.carbs}g · F {MEAL_TOTALS.fats}g
          </span>
        </div>
      </div>
    </div>
  );
}

function ProgressTab() {
  const firstWeight = WEIGHT_SERIES[0];
  const lastWeight = WEIGHT_SERIES[WEIGHT_SERIES.length - 1];

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-bold text-white">8-Week Trend</p>
          <p className="text-xs text-zinc-400">Sample weight &amp; consistency progression</p>
        </div>
        <span className="shrink-0 rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
          Sample Preview
        </span>
      </div>

      <div className="mt-3 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3 sm:p-4">
        <div className="flex items-center justify-between gap-3 text-xs">
          <span className="font-semibold text-zinc-200">Body Weight (kg)</span>
          <span className="tabular-nums text-zinc-400">
            {firstWeight.toFixed(1)} → {lastWeight.toFixed(1)} kg
          </span>
        </div>
        <svg
          viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
          preserveAspectRatio="none"
          className="mt-2 h-36 w-full"
          role="img"
          aria-label="Sample eight-week body weight trend line chart"
        >
          <defs>
            <linearGradient id="showcaseWeightFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ef4444" stopOpacity="0.35" />
              <stop offset="100%" stopColor="#ef4444" stopOpacity="0" />
            </linearGradient>
          </defs>
          {[0.25, 0.5, 0.75].map((fraction) => (
            <line
              key={fraction}
              x1="0"
              x2={CHART_WIDTH}
              y1={CHART_HEIGHT * fraction}
              y2={CHART_HEIGHT * fraction}
              stroke="rgba(255,255,255,0.06)"
              strokeWidth="1"
              vectorEffect="non-scaling-stroke"
            />
          ))}
          <path d={CHART_AREA} fill="url(#showcaseWeightFill)" />
          <path
            d={CHART_LINE}
            fill="none"
            stroke="#ef4444"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
          {CHART_POINTS.map(([x, y], index) => (
            <circle
              key={index}
              cx={x}
              cy={y}
              r={index === CHART_POINTS.length - 1 ? 4 : 2.5}
              fill={index === CHART_POINTS.length - 1 ? '#ef4444' : '#0b0b10'}
              stroke="#ef4444"
              strokeWidth="1.5"
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>
        <div className="mt-1 flex justify-between text-[10px] uppercase tracking-wider text-zinc-500">
          <span>8 wks ago</span>
          <span>Now</span>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2.5">
        {PROGRESS_STATS.map((stat) => (
          <div key={stat.label} className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-500">{stat.label}</p>
            <p className="mt-1 text-lg font-bold tabular-nums text-white">{stat.value}</p>
          </div>
        ))}
      </div>
      <p className="mt-2 text-[10px] text-zinc-500">Sample preview data for illustration only.</p>
    </div>
  );
}

function GymLogsTab() {
  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-bold text-white">Attendance Check-ins</p>
        <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
          Sample Preview
        </span>
      </div>

      <div className="mt-3 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-4">
        <div className="flex items-center justify-between gap-3 text-xs text-zinc-400">
          <span>Last 14 days</span>
          <span className="tabular-nums">
            {CHECKIN_ACTIVE_COUNT} of {CHECKIN_DAYS.length} active
          </span>
        </div>
        <div className="mt-3 grid grid-cols-7 gap-1.5">
          {CHECKIN_DAYS.map((active, index) => (
            <div
              key={index}
              className={`flex h-9 items-center justify-center rounded-lg border text-[10px] font-semibold tabular-nums ${
                active
                  ? 'border-red-500/40 bg-red-500/20 text-red-100'
                  : 'border-white/[0.06] bg-white/[0.03] text-zinc-600'
              }`}
            >
              {index + 6}
            </div>
          ))}
        </div>
      </div>

      <p className="mt-4 text-xs font-semibold uppercase tracking-[0.16em] text-zinc-400">Recent Sessions</p>
      <div className="mt-2 space-y-2">
        {RECENT_SESSIONS.map((session) => (
          <div
            key={`${session.date}-${session.focus}`}
            className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 py-2.5"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-red-500/30 bg-red-500/10 text-red-300">
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-white">{session.focus}</p>
                <p className="text-[11px] text-zinc-500">{session.date}</p>
              </div>
            </div>
            <span className="shrink-0 text-xs font-semibold tabular-nums text-zinc-300">{session.duration}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function CalculatorDrawer({ inputs, setInputs, results, idealPlan, onClose, onApply, reduceMotion }) {
  const [dragging, setDragging] = useState(false);

  const canCalculate = results != null;

  const handleAgeBlur = () => {
    if (inputs.age === '') return;
    const value = Number(inputs.age);
    if (!Number.isFinite(value)) return;
    const clamped = Math.min(95, Math.max(14, Math.round(value)));
    setInputs((prev) => ({ ...prev, age: String(clamped) }));
  };

  const handleWeightUnit = (unit) => {
    if (unit === inputs.weightUnit) return;
    const value = Number(inputs.weight);
    if (Number.isFinite(value) && value > 0) {
      const converted = unit === 'lb' ? kgToLb(value) : lbToKg(value);
      setInputs((prev) => ({ ...prev, weight: String(roundTo(converted, 1)), weightUnit: unit }));
    } else {
      setInputs((prev) => ({ ...prev, weightUnit: unit }));
    }
  };

  const handleHeightUnit = (unit) => {
    if (unit === inputs.heightUnit) return;
    const value = Number(inputs.height);
    if (Number.isFinite(value) && value > 0) {
      const converted = unit === 'ft' ? cmToFt(value) : ftToCm(value);
      setInputs((prev) => ({
        ...prev,
        height: String(roundTo(converted, unit === 'ft' ? 2 : 1)),
        heightUnit: unit,
      }));
    } else {
      setInputs((prev) => ({ ...prev, heightUnit: unit }));
    }
  };

  const handleBackdropMouseDown = (event) => {
    if (event.target === event.currentTarget) setDragging(true);
  };

  const handleBackdropMouseUp = (event) => {
    if (event.target === event.currentTarget && dragging) {
      setDragging(false);
      onClose();
    }
  };

  const timelineLabel = !idealPlan
    ? ''
    : idealPlan.weeksToTarget === 0
      ? 'At target'
      : idealPlan.weeksToTarget == null
        ? 'Not projected'
        : `${Math.ceil(idealPlan.weeksToTarget)} wks (~${idealPlan.monthsToTarget.toFixed(1)} mo)`;

  const breakdown = buildMacroBreakdown(results);

  return (
    <MotionDiv className="fixed inset-0 z-[1500] flex justify-end">
      <MotionButton
        type="button"
        aria-label="Close macro calculator"
        onMouseDown={handleBackdropMouseDown}
        onMouseUp={handleBackdropMouseUp}
        className="absolute inset-0 h-full w-full cursor-default bg-black/70 backdrop-blur-sm"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: reduceMotion ? 0 : 0.2 }}
      />
      <MotionDiv
        role="dialog"
        aria-modal="true"
        aria-label="Macro Calculator"
        className="relative flex h-full w-full max-w-md flex-col border-l border-white/10 bg-[#09090d] shadow-2xl"
        initial={reduceMotion ? { opacity: 0 } : { x: '100%' }}
        animate={reduceMotion ? { opacity: 1 } : { x: 0 }}
        exit={reduceMotion ? { opacity: 0 } : { x: '100%' }}
        transition={{ duration: reduceMotion ? 0.15 : 0.3, ease: [0.22, 1, 0.36, 1] }}
      >
        <div className="flex items-start justify-between gap-3 border-b border-white/10 px-4 py-4 sm:px-5">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-red-400">Live Preview</p>
            <h3 className="mt-1 text-lg font-bold tracking-tight text-white">Macro Calculator</h3>
            <p className="mt-0.5 text-xs text-zinc-400">
              Mifflin-St Jeor estimate — edit any field and watch targets update.
            </p>
          </div>
          <button
            type="button"
            autoFocus
            onClick={onClose}
            aria-label="Close macro calculator"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-zinc-300 transition-colors hover:border-white/25 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="locations-scroll flex-1 space-y-5 overflow-y-auto p-4 sm:p-5">
          <div>
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-zinc-400">Gender</p>
            <div className="grid grid-cols-2 gap-2">
              {['male', 'female'].map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setInputs((prev) => ({ ...prev, gender: option }))}
                  aria-pressed={inputs.gender === option}
                  className={`rounded-lg border px-3 py-2 text-sm font-semibold capitalize transition-colors ${
                    inputs.gender === option
                      ? 'border-red-500/60 bg-red-500/15 text-white'
                      : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:border-white/20 hover:text-zinc-200'
                  }`}
                >
                  {option}
                </button>
              ))}
            </div>
          </div>

          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-zinc-400">Age</span>
            <input
              type="number"
              min={14}
              max={95}
              inputMode="numeric"
              value={inputs.age}
              onChange={(event) => setInputs((prev) => ({ ...prev, age: event.target.value }))}
              onBlur={handleAgeBlur}
              placeholder="25"
              className={FIELD_CLASS}
            />
            <span className="mt-1 block text-[10px] text-zinc-500">14–95 years</span>
          </label>

          <div>
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-zinc-400">Weight</p>
            <div className="flex gap-2">
              <input
                type="number"
                min={1}
                step="0.1"
                inputMode="decimal"
                value={inputs.weight}
                onChange={(event) => setInputs((prev) => ({ ...prev, weight: event.target.value }))}
                placeholder="70"
                className={FIELD_CLASS}
              />
              <div className="flex shrink-0 rounded-lg border border-white/10 bg-white/[0.03] p-0.5">
                {['kg', 'lb'].map((unit) => (
                  <button
                    key={unit}
                    type="button"
                    onClick={() => handleWeightUnit(unit)}
                    aria-pressed={inputs.weightUnit === unit}
                    className={`rounded-md px-2.5 py-1.5 text-xs font-semibold uppercase transition-colors ${
                      inputs.weightUnit === unit ? 'bg-red-500/20 text-white' : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {unit}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-zinc-400">Height</p>
            <div className="flex gap-2">
              <input
                type="number"
                min={1}
                step={inputs.heightUnit === 'ft' ? '0.01' : '0.1'}
                inputMode="decimal"
                value={inputs.height}
                onChange={(event) => setInputs((prev) => ({ ...prev, height: event.target.value }))}
                placeholder={inputs.heightUnit === 'ft' ? '5.64' : '172'}
                className={FIELD_CLASS}
              />
              <div className="flex shrink-0 rounded-lg border border-white/10 bg-white/[0.03] p-0.5">
                {['cm', 'ft'].map((unit) => (
                  <button
                    key={unit}
                    type="button"
                    onClick={() => handleHeightUnit(unit)}
                    aria-pressed={inputs.heightUnit === unit}
                    className={`rounded-md px-2.5 py-1.5 text-xs font-semibold uppercase transition-colors ${
                      inputs.heightUnit === unit ? 'bg-red-500/20 text-white' : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {unit}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-zinc-400">
              Activity Level
            </span>
            <select
              value={inputs.activityLevel}
              onChange={(event) => setInputs((prev) => ({ ...prev, activityLevel: event.target.value }))}
              className={SELECT_CLASS}
            >
              {ACTIVITY_LEVELS.map((level) => (
                <option key={level.value} value={level.value} className="bg-[#111117] text-white">
                  {level.label}
                </option>
              ))}
            </select>
          </label>

          <div>
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-zinc-400">Goal</p>
            <div className="grid grid-cols-2 gap-2">
              {Object.entries(GOAL_PRESETS).map(([key, preset]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setInputs((prev) => ({ ...prev, goal: key }))}
                  aria-pressed={inputs.goal === key}
                  className={`rounded-lg border px-3 py-2 text-left text-xs font-semibold transition-colors ${
                    inputs.goal === key
                      ? 'border-red-500/60 bg-red-500/15 text-white'
                      : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:border-white/20 hover:text-zinc-200'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-zinc-400">Live Output</p>

            {!canCalculate ? (
              <p className="mt-2 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-3 text-xs text-zinc-400">
                Enter valid height, weight, and age to calculate.
              </p>
            ) : (
              <>
                <div className="mt-3 flex flex-wrap items-end justify-between gap-2">
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-zinc-500">Daily Calories</p>
                    <p className="text-3xl font-black tabular-nums tracking-tight text-white">
                      {results.calories.toLocaleString()}
                    </p>
                  </div>
                  <span className="rounded-full border border-red-500/40 bg-red-500/15 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-red-200">
                    {getSurplusLabel(results.surplus)}
                  </span>
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-semibold tabular-nums text-zinc-300">
                    BMR {results.bmr.toLocaleString()} kcal
                  </span>
                  <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-semibold tabular-nums text-zinc-300">
                    TDEE {results.tdee.toLocaleString()} kcal
                  </span>
                </div>

                <div className="mt-4">
                  <MacroBars breakdown={breakdown} reduceMotion={reduceMotion} />
                </div>

                {idealPlan ? (
                  <div className="mt-4 rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-500">
                      Ideal Weight Plan
                    </p>
                    <dl className="mt-2 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between gap-3">
                        <dt className="text-zinc-400">Healthy BMI range</dt>
                        <dd className="font-semibold tabular-nums text-zinc-200">
                          {idealPlan.minIdealWeight.toFixed(1)}–{idealPlan.maxIdealWeight.toFixed(1)} kg
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <dt className="text-zinc-400">Target weight</dt>
                        <dd className="font-semibold tabular-nums text-zinc-200">
                          {idealPlan.targetWeight.toFixed(1)} kg
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <dt className="text-zinc-400">Weekly rate</dt>
                        <dd className="font-semibold tabular-nums text-zinc-200">
                          {idealPlan.weeklyRateKg.toFixed(2)} kg / week
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <dt className="text-zinc-400">Timeline</dt>
                        <dd className="font-semibold tabular-nums text-zinc-200">{timelineLabel}</dd>
                      </div>
                    </dl>
                  </div>
                ) : null}
              </>
            )}
          </div>
        </div>

        <div className="space-y-2.5 border-t border-white/10 bg-[#09090d] p-4 sm:p-5">
          <button
            type="button"
            onClick={onApply}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-red-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-red-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400/60"
          >
            Apply to Dashboard Preview
          </button>
          <Link
            to="/register"
            onClick={onClose}
            className="block text-center text-xs font-semibold text-red-400 transition-colors hover:text-red-300"
          >
            Save With Free Account
          </Link>
        </div>
      </MotionDiv>
    </MotionDiv>
  );
}

export default function PlatformShowcase() {
  const reduceMotion = useReducedMotion();
  const [activeTab, setActiveTab] = useState('nutrition');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [inputs, setInputs] = useState(DEFAULT_INPUTS);

  const ageValue = Number(inputs.age);
  const weightValue = Number(inputs.weight);
  const heightValue = Number(inputs.height);
  const hasValidInputs =
    Number.isFinite(ageValue) &&
    ageValue >= 14 &&
    ageValue <= 95 &&
    Number.isFinite(weightValue) &&
    weightValue > 0 &&
    Number.isFinite(heightValue) &&
    heightValue > 0;

  const results = useMemo(() => {
    if (!hasValidInputs) return null;
    return calculateAll({
      weight: weightValue,
      weightUnit: inputs.weightUnit,
      height: heightValue,
      heightUnit: inputs.heightUnit,
      age: ageValue,
      gender: inputs.gender,
      activityLevel: inputs.activityLevel,
      goal: inputs.goal,
    });
  }, [
    hasValidInputs,
    weightValue,
    heightValue,
    ageValue,
    inputs.weightUnit,
    inputs.heightUnit,
    inputs.gender,
    inputs.activityLevel,
    inputs.goal,
  ]);

  const idealPlan = useMemo(() => {
    if (!results) return null;
    return calculateIdealWeightPlan({
      weightKg: results.weightKg,
      heightCm: results.heightCm,
      goal: inputs.goal,
    });
  }, [results, inputs.goal]);

  useEffect(() => {
    if (!drawerOpen) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setDrawerOpen(false);
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [drawerOpen]);

  const openDrawer = () => setDrawerOpen(true);
  const closeDrawer = () => setDrawerOpen(false);
  const applyToPreview = () => {
    setActiveTab('nutrition');
    setDrawerOpen(false);
  };

  const goalLabel = GOAL_PRESETS[inputs.goal]?.label ?? 'Maintain';

  return (
    <>
      <ContainerScroll titleComponent={<ShowcaseHeader />}>
        <div className="flex h-full flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] bg-[#0e0e14] px-3 py-2.5 sm:px-4">
            <div className="hidden items-center gap-2 md:flex">
              <span className="flex items-center gap-1.5" aria-hidden="true">
                <span className="h-2.5 w-2.5 rounded-full bg-red-500/80" />
                <span className="h-2.5 w-2.5 rounded-full bg-zinc-600" />
                <span className="h-2.5 w-2.5 rounded-full bg-zinc-600" />
              </span>
              <span className="ml-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-500">
                Sample Preview
              </span>
            </div>

            <div
              role="tablist"
              aria-label="Platform preview tabs"
              className="flex min-w-0 flex-1 items-center gap-1 rounded-xl border border-white/[0.06] bg-white/[0.03] p-1 md:flex-none"
            >
              {TABS.map((tab) => {
                const isActive = tab.id === activeTab;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    id={`showcase-tab-${tab.id}`}
                    aria-selected={isActive}
                    aria-controls="showcase-tabpanel"
                    onClick={() => setActiveTab(tab.id)}
                    className={`relative flex-1 whitespace-nowrap rounded-lg px-2 py-1.5 text-[11px] font-semibold transition-colors sm:px-2.5 sm:text-xs md:flex-none ${
                      isActive ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {isActive ? (
                      <MotionDiv
                        layoutId="showcaseActiveTab"
                        aria-hidden="true"
                        className="absolute inset-0 rounded-lg border border-red-500/40 bg-red-500/15"
                        transition={{ duration: reduceMotion ? 0 : 0.25, ease: [0.22, 1, 0.36, 1] }}
                      />
                    ) : null}
                    <span className="relative z-10">{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={openDrawer}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-red-200 transition-colors hover:border-red-400/60 hover:bg-red-500/25 hover:text-white sm:text-xs"
            >
              <Calculator className="h-3.5 w-3.5" aria-hidden="true" />
              Macro Calculator
            </button>
          </div>

          <div className="relative min-h-0 flex-1">
            <AnimatePresence mode="wait" initial={false}>
              <MotionDiv
                key={activeTab}
                id="showcase-tabpanel"
                role="tabpanel"
                aria-labelledby={`showcase-tab-${activeTab}`}
                className="locations-scroll absolute inset-0 overflow-y-auto bg-[#09090d] p-4 sm:p-5"
                initial={reduceMotion ? { opacity: 1 } : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduceMotion ? { opacity: 1 } : { opacity: 0, y: -6 }}
                transition={{ duration: reduceMotion ? 0 : 0.18, ease: 'easeOut' }}
              >
                {activeTab === 'nutrition' ? (
                  <NutritionTab
                    results={results}
                    goalLabel={goalLabel}
                    onAdjust={openDrawer}
                    reduceMotion={Boolean(reduceMotion)}
                  />
                ) : null}
                {activeTab === 'food-log' ? <FoodLogTab /> : null}
                {activeTab === 'progress' ? <ProgressTab /> : null}
                {activeTab === 'gym-logs' ? <GymLogsTab /> : null}
              </MotionDiv>
            </AnimatePresence>
          </div>
        </div>
      </ContainerScroll>

      {typeof document !== 'undefined'
        ? createPortal(
            <AnimatePresence>
              {drawerOpen ? (
                <CalculatorDrawer
                  key="macro-calculator-drawer"
                  inputs={inputs}
                  setInputs={setInputs}
                  results={results}
                  idealPlan={idealPlan}
                  onClose={closeDrawer}
                  onApply={applyToPreview}
                  reduceMotion={Boolean(reduceMotion)}
                />
              ) : null}
            </AnimatePresence>,
            document.body
          )
        : null}
    </>
  );
}
