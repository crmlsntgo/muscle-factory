import { forwardRef, useImperativeHandle, useState } from 'react';
import { calculateAll } from '../../utils/calculators';
import { ACTIVITY_LEVELS } from '../../utils/constants';

const GENDER_OPTIONS = ['male', 'female'];
const HEIGHT_UNITS = ['cm', 'ft'];
const WEIGHT_UNITS = ['kg', 'lb'];

const toSafeNum = (value) => {
  const num = Number(value);
  return Number.isFinite(num) ? num : 0;
};

function BodyStatsStep({ value, onChange, onNext }, ref) {
  const [errors, setErrors] = useState({});

  const gender = value?.gender || 'male';
  const age = value?.age ?? 25;
  const heightValue = value?.heightValue ?? 170;
  const heightUnit = value?.heightUnit || 'cm';
  const weightValue = value?.weightValue ?? 70;
  const weightUnit = value?.weightUnit || 'kg';
  const activityLevel = value?.activityLevel || 'moderate';
  const goal = value?.goal || 'maintain';

  const calc = calculateAll({
    weight: toSafeNum(weightValue),
    weightUnit,
    height: toSafeNum(heightValue),
    heightUnit,
    age: toSafeNum(age) || 25,
    gender,
    activityLevel,
    goal,
  });

  const handleUnitToggleHeight = (unit) => {
    if (heightUnit === unit) return;
    const num = toSafeNum(heightValue);
    const converted = unit === 'ft' ? num / 30.48 : num * 30.48;
    const rounded = unit === 'ft' ? Math.round(converted * 100) / 100 : Math.round(converted * 10) / 10;
    onChange({ ...value, heightUnit: unit, heightValue: rounded.toString() });
  };

  const handleUnitToggleWeight = (unit) => {
    if (weightUnit === unit) return;
    const num = toSafeNum(weightValue);
    const converted = unit === 'lb' ? num * 2.20462 : num * 0.453592;
    const rounded = Math.round(converted * 10) / 10;
    onChange({ ...value, weightUnit: unit, heightValue: value?.heightValue, weightValue: rounded.toString() });
  };

  const validate = () => {
    const out = {};
    const ageNum = toSafeNum(age);
    if (!age || ageNum < 13 || ageNum > 100) out.age = 'Age must be between 13 and 100.';
    const h = toSafeNum(heightValue);
    if (!heightValue || h <= 0) out.height = 'Enter a valid height.';
    const w = toSafeNum(weightValue);
    if (!weightValue || w <= 0) out.weight = 'Enter a valid weight.';
    if (!value?.activityLevel) out.activity = 'Pick an activity level.';
    return out;
  };

  const handleContinue = () => {
    const out = validate();
    if (Object.keys(out).length) {
      setErrors(out);
      return;
    }
    onNext({
      gender,
      age: toSafeNum(age),
      heightValue: toSafeNum(heightValue),
      heightUnit,
      weightValue: toSafeNum(weightValue),
      weightUnit,
      activityLevel,
      goal,
    });
  };

  useImperativeHandle(ref, () => ({ next: handleContinue }));

  return (
    <div className="flex flex-1 flex-col justify-center space-y-8">
      <div className="space-y-2">
        <h1 className="text-2xl font-bold text-white sm:text-3xl">Dial in your numbers</h1>
        <p className="text-zinc-300">Your stats power every recommendation on the dashboard.</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-5">
          <div className="space-y-2">
            <p className="text-sm font-semibold text-white">Gender</p>
            <div className="flex flex-wrap gap-2">
              {GENDER_OPTIONS.map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={gender === option}
                  onClick={() => onChange({ ...value, gender: option })}
                  className={`rounded-full border px-4 py-2 text-xs font-semibold transition-colors ${
                    gender === option
                      ? 'border-red-500 bg-red-500/10 text-white ring-1 ring-red-500/40'
                      : 'border-white/15 bg-white/[0.03] text-zinc-300 hover:text-white'
                  }`}
                >
                  {option === 'male' ? 'Male' : 'Female'}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-sm font-semibold text-white">Age</p>
            <input
              type="number"
              min={13}
              max={100}
              value={age}
              onChange={(e) => onChange({ ...value, age: e.target.value })}
              className="w-full max-w-xs rounded-xl bg-[#0c0f15] border border-white/15 px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:border-red-500 focus:ring-2 focus:ring-red-500/25 focus:outline-none"
            />
            {errors.age ? <p role="alert" className="text-xs text-red-400">{errors.age}</p> : null}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-white">Height</p>
              <div className="flex rounded-full border border-white/15 bg-white/[0.03] p-0.5">
                {HEIGHT_UNITS.map((unit) => (
                  <button
                    key={unit}
                    type="button"
                    aria-pressed={heightUnit === unit}
                    onClick={() => handleUnitToggleHeight(unit)}
                    className={`rounded-full px-2 py-0.5 text-xs font-semibold transition-colors ${
                      heightUnit === unit ? 'bg-red-600 text-white' : 'text-zinc-300 hover:text-white'
                    }`}
                  >
                    {unit}
                  </button>
                ))}
              </div>
            </div>
            <input
              type="number"
              step={heightUnit === 'ft' ? 0.01 : 1}
              value={heightValue}
              onChange={(e) => onChange({ ...value, heightValue: e.target.value })}
              className="w-full max-w-xs rounded-xl bg-[#0c0f15] border border-white/15 px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:border-red-500 focus:ring-2 focus:ring-red-500/25 focus:outline-none"
            />
            {errors.height ? <p role="alert" className="text-xs text-red-400">{errors.height}</p> : null}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-white">Weight</p>
              <div className="flex rounded-full border border-white/15 bg-white/[0.03] p-0.5">
                {WEIGHT_UNITS.map((unit) => (
                  <button
                    key={unit}
                    type="button"
                    aria-pressed={weightUnit === unit}
                    onClick={() => handleUnitToggleWeight(unit)}
                    className={`rounded-full px-2 py-0.5 text-xs font-semibold transition-colors ${
                      weightUnit === unit ? 'bg-red-600 text-white' : 'text-zinc-300 hover:text-white'
                    }`}
                  >
                    {unit}
                  </button>
                ))}
              </div>
            </div>
            <input
              type="number"
              step={weightUnit === 'lb' ? 0.1 : 0.1}
              value={weightValue}
              onChange={(e) => onChange({ ...value, weightValue: e.target.value })}
              className="w-full max-w-xs rounded-xl bg-[#0c0f15] border border-white/15 px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:border-red-500 focus:ring-2 focus:ring-red-500/25 focus:outline-none"
            />
            {errors.weight ? <p role="alert" className="text-xs text-red-400">{errors.weight}</p> : null}
          </div>

          <div className="space-y-2">
            <p className="text-sm font-semibold text-white">Activity level</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {ACTIVITY_LEVELS.map((level) => (
                <button
                  key={level.value}
                  type="button"
                  aria-pressed={activityLevel === level.value}
                  onClick={() => onChange({ ...value, activityLevel: level.value })}
                  className={`rounded-xl border p-2.5 text-left text-xs transition-colors ${
                    activityLevel === level.value
                      ? 'border-red-500 bg-red-500/10 ring-1 ring-red-500/40 text-white'
                      : 'border-white/10 bg-white/[0.03] text-zinc-200 hover:bg-white/[0.06] hover:text-white'
                  }`}
                >
                  <span className="font-semibold">{level.label.split(' (')[0]}</span>
                </button>
              ))}
            </div>
            {errors.activity ? <p role="alert" className="text-xs text-red-400">{errors.activity}</p> : null}
          </div>
        </div>

        <div className="sticky-card space-y-4 rounded-xl border border-white/10 bg-[#10131a]/90 p-5 shadow-2xl sm:p-6">
          <p className="text-xs uppercase tracking-[0.14em] text-zinc-400">Live target preview</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-lg border border-white/10 bg-white/[0.03] p-3">
              <p className="text-[11px] text-zinc-400">BMR</p>
              <p className="text-lg font-black tabular-nums text-white">{Math.round(calc.bmr)}</p>
            </div>
            <div className="rounded-lg border border-white/10 bg-white/[0.03] p-3">
              <p className="text-[11px] text-zinc-400">TDEE</p>
              <p className="text-lg font-black tabular-nums text-white">{Math.round(calc.tdee)}</p>
            </div>
          </div>
          <div className="rounded-lg border border-white/10 bg-white/[0.03] p-3">
            <p className="text-[11px] text-zinc-400">Daily Target kcal</p>
            <p className="text-2xl font-black tabular-nums text-white">{Math.round(calc.calories)}</p>
          </div>
          <div className="space-y-2">
            {['protein', 'carbs', 'fats'].map((key) => (
              <div key={key} className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-zinc-400 capitalize">{key}</span>
                  <span className="tabular-nums text-white">{Math.round(calc.macros[key])} g</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                  <div className="h-full bg-red-500" style={{ width: `${Math.min(100, (calc.macros[key] / (calc.macros.protein + calc.macros.carbs + calc.macros.fats || 1)) * 100)}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {Object.keys(errors).length ? <p role="alert" className="text-sm text-red-400">Please fix the highlighted fields.</p> : null}
    </div>
  );
}

export default forwardRef(BodyStatsStep);
