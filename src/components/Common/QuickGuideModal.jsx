import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion as Motion, useReducedMotion } from 'motion/react';
import {
  Calculator,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Flame,
  Scale,
  Sparkles,
  Target,
  Utensils,
  X,
} from 'lucide-react';

const GUIDE_STEPS = [
  { id: 'start', label: 'Start Here' },
  { id: 'numbers', label: 'Key Numbers' },
  { id: 'macros', label: 'Macros Explained' },
  { id: 'logging', label: 'Logging Tips' },
];

const MACRO_ROWS = [
  {
    name: 'Protein',
    color: 'protein',
    role: 'Builds and repairs muscle, keeps you full.',
    foods: 'Chicken, eggs, fish, tofu, Greek yogurt, lentils.',
    kcal: '4 kcal/g',
  },
  {
    name: 'Carbs',
    color: 'carbs',
    role: 'Main fast fuel for workouts and daily energy.',
    foods: 'Rice, bread, oats, potatoes, fruit.',
    kcal: '4 kcal/g',
  },
  {
    name: 'Fats',
    color: 'fats',
    role: 'Hormones, brain health, and lasting energy.',
    foods: 'Olive oil, nuts, avocado, peanut butter.',
    kcal: '9 kcal/g',
  },
];

export default function QuickGuideModal({ open, onClose, theme = 'light' }) {
  if (!open) return null;
  return <QuickGuideDialog onClose={onClose} theme={theme} />;
}

function QuickGuideDialog({ onClose, theme = 'light' }) {
  const [stepIndex, setStepIndex] = useState(0);
  const dialogRef = useRef(null);
  const shouldReduce = useReducedMotion();

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleEscape = (event) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleEscape);

    dialogRef.current?.focus();

    return () => {
      document.removeEventListener('keydown', handleEscape);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  if (typeof document === 'undefined') return null;

  const macroColors =
    theme === 'dark'
      ? { protein: '#ef4444', carbs: '#818cf8', fats: '#f59e0b' }
      : { protein: '#dc2626', carbs: '#4f46e5', fats: '#d97706' };

  const step = GUIDE_STEPS[stepIndex];

  return createPortal(
    <Motion.div
      className="fixed inset-0 z-[300] flex items-center justify-center overflow-y-auto bg-black/60 backdrop-blur-sm p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-guide-title"
      initial={shouldReduce ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.18 }}
    >
      <Motion.div
        ref={dialogRef}
        tabIndex={-1}
        className="my-auto w-full max-w-xl max-h-[calc(100dvh-2rem)] flex flex-col overflow-hidden rounded-2xl border border-border-subtle bg-surface shadow-2xl outline-none"
        onClick={(event) => event.stopPropagation()}
        initial={shouldReduce ? false : { opacity: 0, y: 12, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.2 }}
      >
        <div className="flex items-start justify-between gap-3 border-b border-border-subtle bg-surface-muted/50 px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-accent">Beginner Guide</p>
            <h2 id="quick-guide-title" className="mt-0.5 text-lg font-bold text-text-primary">
              Muscle Factory Quick Guide
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close quick guide"
            onClick={onClose}
            className="shrink-0 rounded-lg p-1.5 text-text-secondary transition-colors hover:bg-surface-muted hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="border-b border-border-subtle px-4 py-2 sm:px-6">
          <div className="flex gap-1 overflow-x-auto" role="tablist" aria-label="Guide steps">
            {GUIDE_STEPS.map((item, index) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={index === stepIndex}
                onClick={() => setStepIndex(index)}
                className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                  index === stepIndex
                    ? 'bg-accent-subtle text-accent'
                    : 'text-text-secondary hover:bg-surface-muted hover:text-text-primary'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-y-auto p-5 sm:p-6 space-y-4 min-w-0" role="tabpanel">
          {step.id === 'start' && (
            <ol className="space-y-3">
              {[
                {
                  icon: Sparkles,
                  title: 'Set your body stats & goal',
                  body: 'Add your weight, height, age, and activity level in Profile. Pick Cut, Maintain, Lean Bulk, or Bulk.',
                },
                {
                  icon: Calculator,
                  title: 'Calculate and save your target',
                  body: 'Open the Calculator to get your BMR, TDEE, daily calories, and macros. Save it to your Dashboard goal.',
                },
                {
                  icon: Utensils,
                  title: 'Log meals daily',
                  body: 'Use Food Log to record what you eat. Check Dashboard or Nutrition to see how close you are to your targets.',
                },
              ].map((item, index) => {
                const Icon = item.icon;
                return (
                  <li key={item.title} className="flex gap-3 rounded-xl border border-border-subtle bg-surface-muted/50 p-4">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent-subtle text-accent text-xs font-bold">
                      {index + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 text-sm font-semibold text-text-primary">
                        <Icon size={14} className="shrink-0 text-accent" aria-hidden="true" />
                        {item.title}
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-text-secondary">{item.body}</p>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}

          {step.id === 'numbers' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-border-subtle bg-surface-muted/50 p-4 text-center">
                <p className="text-sm font-semibold text-text-primary">BMR + Daily Activity = TDEE</p>
                <p className="mt-2 text-xs font-semibold text-accent">→ Adjust for Goal = Daily Target</p>
              </div>
              <div className="space-y-3">
                {[
                  {
                    icon: Flame,
                    title: 'BMR — Resting Burn',
                    body: 'Calories your body needs at complete rest to keep organs running. It is the base of your daily burn.',
                  },
                  {
                    icon: Target,
                    title: 'TDEE — Total Daily Burn',
                    body: 'BMR plus everything you do: workouts, walking, work, and daily tasks. This estimates your total daily energy.',
                  },
                  {
                    icon: Scale,
                    title: 'Daily Target — What to Eat',
                    body: 'Your TDEE adjusted for your goal: eat less to cut, match it to maintain, or eat more to lean bulk or bulk.',
                  },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <div key={item.title} className="flex gap-3 rounded-xl border border-border-subtle bg-surface-muted/50 p-4">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent-subtle text-accent">
                        <Icon size={16} aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-text-primary">{item.title}</p>
                        <p className="mt-1 text-xs leading-relaxed text-text-secondary">{item.body}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {step.id === 'macros' && (
            <div className="space-y-3">
              {MACRO_ROWS.map((macro) => (
                <div key={macro.name} className="rounded-xl border border-border-subtle bg-surface-muted/50 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="flex items-center gap-2 text-sm font-semibold text-text-primary">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: macroColors[macro.color] }} aria-hidden="true" />
                      {macro.name}
                    </p>
                    <span className="rounded-full border border-border-subtle bg-surface px-2 py-0.5 text-[11px] font-semibold text-text-muted tabular-nums">
                      {macro.kcal}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-text-secondary">{macro.role}</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-text-muted">{macro.foods}</p>
                </div>
              ))}
            </div>
          )}

          {step.id === 'logging' && (
            <ul className="space-y-3">
              {[
                {
                  icon: Scale,
                  title: 'Weigh consistently',
                  body: 'Weigh foods cooked or raw consistently within the same food entry so portions stay accurate.',
                },
                {
                  icon: ClipboardList,
                  title: 'Log a whole meal with multi-select',
                  body: 'Tap several foods in Food Log, then choose Review & Log to save the whole meal in one batch.',
                },
                {
                  icon: Utensils,
                  title: 'Create custom foods once',
                  body: 'Saved custom foods stay in your list, so your regular meals take only a tap to log.',
                },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.title} className="flex gap-3 rounded-xl border border-border-subtle bg-surface-muted/50 p-4">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent-subtle text-accent">
                      <Icon size={16} aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-text-primary">{item.title}</p>
                      <p className="mt-1 text-xs leading-relaxed text-text-secondary">{item.body}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-border-subtle bg-surface-muted/50 px-5 py-4 sm:px-6">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setStepIndex((prev) => Math.max(0, prev - 1))}
              disabled={stepIndex === 0}
              aria-label="Previous guide step"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border-default bg-surface text-text-secondary transition-colors hover:border-accent hover:text-accent disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ChevronLeft size={16} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setStepIndex((prev) => Math.min(GUIDE_STEPS.length - 1, prev + 1))}
              disabled={stepIndex === GUIDE_STEPS.length - 1}
              aria-label="Next guide step"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border-default bg-surface text-text-secondary transition-colors hover:border-accent hover:text-accent disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ChevronRight size={16} aria-hidden="true" />
            </button>
            <span className="text-[11px] text-text-muted tabular-nums">
              {stepIndex + 1} / {GUIDE_STEPS.length}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-red-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm shadow-red-600/20 transition-colors hover:bg-red-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
          >
            Got it
          </button>
        </div>
      </Motion.div>
    </Motion.div>,
    document.body
  );
}
