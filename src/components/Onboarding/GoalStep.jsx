import { forwardRef, useImperativeHandle, useState } from 'react';
import { Check, Dumbbell, Flame, Scale, TrendingUp } from 'lucide-react';
import { GOAL_PRESETS } from '../../utils/constants';

const GOAL_DESCRIPTIONS = {
  cut: 'Lose fat while keeping hard-earned muscle.',
  maintain: 'Hold your current shape and health.',
  leanBulk: 'Gain muscle with minimal fat.',
  bulk: 'Build serious size and strength.',
};

const GOAL_ICONS = {
  cut: Flame,
  maintain: Scale,
  leanBulk: TrendingUp,
  bulk: Dumbbell,
};

const EXPERIENCE_OPTIONS = [
  { value: 'beginner', label: 'Beginner' },
  { value: 'intermediate', label: 'Intermediate' },
  { value: 'advanced', label: 'Advanced' },
];

const SCHEDULE_OPTIONS = [
  { value: '2-3', label: '2–3 days' },
  { value: '4', label: '4 days' },
  { value: '5', label: '5 days' },
  { value: '6+', label: '6+ days' },
];

const calorieLabel = (goal) => {
  const preset = GOAL_PRESETS[goal];
  if (!preset) return '';
  const adj = preset.calorieAdjust;
  if (adj === 0) return 'Maintain calories';
  return `${adj > 0 ? '+' : ''}${adj} kcal/day`;
};

const suggestedActivityForSchedule = (schedule) => {
  if (schedule === '2-3') return 'light';
  if (schedule === '4' || schedule === '5') return 'moderate';
  if (schedule === '6+') return 'active';
  return null;
};

function GoalStep({ value, onChange, onNext }, ref) {
  const [error, setError] = useState('');

  const handleNext = () => {
    if (!value?.goal) {
      setError('Pick a goal to continue.');
      return;
    }
    const suggested = suggestedActivityForSchedule(value?.workoutDaysPerWeek);
    onNext({
      goal: value.goal,
      fitnessExperience: value.fitnessExperience || null,
      workoutDaysPerWeek: value.workoutDaysPerWeek || null,
      suggestedActivity: suggested,
    });
  };

  useImperativeHandle(ref, () => ({ next: handleNext }));

  return (
    <div className="flex flex-1 flex-col justify-center space-y-8">
      <div className="space-y-2">
        <h1 className="text-2xl font-bold text-white sm:text-3xl">What are you working toward?</h1>
        <p className="text-zinc-300">Choose a goal and tell us your training rhythm.</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Object.keys(GOAL_PRESETS).map((goalKey) => {
          const preset = GOAL_PRESETS[goalKey];
          const Icon = GOAL_ICONS[goalKey];
          const selected = value?.goal === goalKey;
          return (
            <button
              key={goalKey}
              type="button"
              aria-pressed={selected}
              onClick={() =>
                onChange({
                  ...value,
                  goal: value?.goal === goalKey ? null : goalKey,
                })
              }
              className={`relative flex flex-col gap-1 rounded-xl border p-4 text-left transition-colors ${
                selected
                  ? 'border-red-500 bg-red-500/10 ring-1 ring-red-500/40 text-white'
                  : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.06] text-zinc-200 hover:text-white'
              }`}
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/[0.05]">
                <Icon size={16} className="shrink-0" aria-hidden="true" />
              </span>
              <span className="mt-2 text-sm font-semibold">{preset.label}</span>
              <span className="text-xs text-zinc-400">{GOAL_DESCRIPTIONS[goalKey] || ''}</span>
              <span className="mt-1 text-xs font-medium text-red-400">{calorieLabel(goalKey)}</span>
              {selected ? (
                <span className="absolute right-3 top-3 flex h-4 w-4 items-center justify-center rounded-full bg-red-500">
                  <Check size={10} className="text-white" aria-hidden="true" />
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4 space-y-3">
          <p className="text-sm font-semibold text-white">Training experience</p>
          <div className="flex flex-wrap gap-2">
            {EXPERIENCE_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={value?.fitnessExperience === option.value}
                onClick={() =>
                  onChange({
                    ...value,
                    fitnessExperience: value?.fitnessExperience === option.value ? null : option.value,
                  })
                }
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  value?.fitnessExperience === option.value
                    ? 'border-red-500 bg-red-500/10 text-white ring-1 ring-red-500/40'
                    : 'border-white/15 bg-white/[0.03] text-zinc-300 hover:text-white'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4 space-y-3">
          <p className="text-sm font-semibold text-white">Weekly gym schedule</p>
          <div className="flex flex-wrap gap-2">
            {SCHEDULE_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={value?.workoutDaysPerWeek === option.value}
                onClick={() =>
                  onChange({
                    ...value,
                    workoutDaysPerWeek: value?.workoutDaysPerWeek === option.value ? null : option.value,
                  })
                }
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  value?.workoutDaysPerWeek === option.value
                    ? 'border-red-500 bg-red-500/10 text-white ring-1 ring-red-500/40'
                    : 'border-white/15 bg-white/[0.03] text-zinc-300 hover:text-white'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {error ? <p role="alert" className="text-sm text-red-400">{error}</p> : null}
    </div>
  );
}

export default forwardRef(GoalStep);
