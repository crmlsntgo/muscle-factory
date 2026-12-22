import { forwardRef, useImperativeHandle, useRef, useState } from 'react';
import { calculateAll } from '../../utils/calculators';
import { ACTIVITY_LEVELS, GOAL_PRESETS } from '../../utils/constants';
import { formatNumber } from '../../utils/formatters';

const GENDER_OPTIONS = ['male', 'female'];
const HEIGHT_UNITS = ['cm', 'ft'];
const WEIGHT_UNITS = ['kg', 'lb'];

const toSafeNum = (value) => {
  const num = Number(value);
  return Number.isFinite(num) ? num : 0;
};

const goalPillLabel = (goal) => {
  const preset = GOAL_PRESETS[goal];
  if (!preset) return 'Maintain';
  const adj = preset.calorieAdjust;
  const adjStr = adj === 0 ? '0 kcal/day' : `${adj > 0 ? '+' : ''}${adj} kcal/day`;
  return `${preset.label} · ${adjStr}`;
};

const activitySubtitle = (value) => {
  const map = {
    sedentary: 'Little or no exercise',
    light: '1–3 days/week',
    moderate: '3–5 days/week',
    active: '6–7 days/week',
    extra: 'Physical job / twice-daily training',
  };
  return map[value] || '';
};

function BodyStatsStep({ value, onChange, onNext }, ref) {
  const [errors, setErrors] = useState({});
  const cmBeforeFtRef = useRef(null);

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

  const heightCm = heightUnit === 'ft' ? toSafeNum(heightValue) * 30.48 : toSafeNum(heightValue);
  const weightKg = weightUnit === 'lb' ? toSafeNum(weightValue) * 0.453592 : toSafeNum(weightValue);

  const heightHelper =
    heightUnit === 'cm'
      ? `≈ ${Math.floor(toSafeNum(heightValue) / 30.48)}' ${(((toSafeNum(heightValue) / 30.48) % 1) * 12).toFixed(1)}"`
      : `≈ ${Math.round(heightCm)} cm`;
  const weightHelper =
    weightUnit === 'kg'
      ? `≈ ${(toSafeNum(weightValue) * 2.20462).toFixed(1)} lb`
      : `≈ ${weightKg.toFixed(1)} kg`;

  const heightM = heightCm / 100;
  const heightSquared = heightM * heightM;
  const minKg = 18.5 * heightSquared;
  const maxKg = 24.9 * heightSquared;
  const rangeLabel =
    weightUnit === 'lb'
      ? `${(minKg * 2.20462).toFixed(1)}–${(maxKg * 2.20462).toFixed(1)} lb`
      : `${minKg.toFixed(1)}–${maxKg.toFixed(1)} kg`;

  const totalMacroGrams =
    (calc.macros.protein || 0) + (calc.macros.carbs || 0) + (calc.macros.fats || 0) || 1;
  const macroShare = (grams) => Math.min(100, ((grams || 0) / totalMacroGrams) * 100);
  const macroKcal = (key) => {
    if (key === 'fats') return Math.round((calc.macros.fats || 0) * 9);
    return Math.round((calc.macros[key] || 0) * 4);
  };
  const macroPercent = (key) => {
    const total = calc.calories > 0 ? calc.calories : 1;
    return Math.min(100, Math.round((macroKcal(key) / total) * 100));
  };

  const handleUnitToggleHeight = (unit) => {
    if (heightUnit === unit) return;
    const num = toSafeNum(heightValue);
    if (heightUnit === 'cm' && unit === 'ft') {
      cmBeforeFtRef.current = num;
      const converted = num / 30.48;
      const rounded = Math.round(converted * 100) / 100;
      onChange({ ...value, heightUnit: unit, heightValue: rounded.toString() });
      return;
    }
    let restored = num * 30.48;
    if (
      cmBeforeFtRef.current !== null &&
      Math.abs(num * 30.48 - cmBeforeFtRef.current) < 0.05
    ) {
      restored = cmBeforeFtRef.current;
      cmBeforeFtRef.current = null;
    } else {
      cmBeforeFtRef.current = null;
    }
    const rounded = Math.round(restored * 10) / 10;
    onChange({ ...value, heightUnit: unit, heightValue: rounded.toString() });
  };

  const handleUnitToggleWeight = (unit) => {
    if (weightUnit === unit) return;
    const num = toSafeNum(weightValue);
    const converted = weightUnit === 'kg' ? num * 2.20462 : num * 0.453592;
    const rounded = Math.round(converted * 10) / 10;
    onChange({ ...value, weightUnit: unit, weightValue: rounded.toString() });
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

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="space-y-4">
          <div className="space-y-2">
            <p className="text-sm font-semibold text-white">Gender</p>
            <div className="grid w-full grid-cols-2 rounded-xl border border-white/15 bg-white/[0.03] p-1">
              {GENDER_OPTIONS.map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={gender === option}
                  onClick={() => onChange({ ...value, gender: option })}
                  className={`w-full rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
                    gender === option ? 'bg-red-600 text-white' : 'text-zinc-300 hover:text-white'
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
              className="w-full rounded-xl bg-[#0c0f15] border border-white/15 px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:border-red-500 focus:ring-2 focus:ring-red-500/25 focus:outline-none"
            />
            {errors.age ? <p role="alert" className="text-xs text-red-400">{errors.age}</p> : null}
          </div>

          <div className="space-y-2">
            <p className="text-sm font-semibold text-white">Height</p>
            <div className="flex items-center gap-2">
              <input
                type="number"
                step={heightUnit === 'ft' ? 0.01 : 1}
                value={heightValue}
                onChange={(e) => onChange({ ...value, heightValue: e.target.value })}
                className="flex-1 rounded-xl bg-[#0c0f15] border border-white/15 px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:border-red-500 focus:ring-2 focus:ring-red-500/25 focus:outline-none"
              />
              <div className="flex shrink-0 rounded-full border border-white/15 bg-white/[0.03] p-0.5">
                {HEIGHT_UNITS.map((unit) => (
                  <button
                    key={unit}
                    type="button"
                    aria-pressed={heightUnit === unit}
                    onClick={() => handleUnitToggleHeight(unit)}
                    className={`rounded-full px-2 py-1 text-xs font-semibold transition-colors ${
                      heightUnit === unit ? 'bg-red-600 text-white' : 'text-zinc-300 hover:text-white'
                    }`}
                  >
                    {unit}
                  </button>
                ))}
              </div>
            </div>
            <p className="text-[11px] tabular-nums text-zinc-400">{heightHelper}</p>
            {errors.height ? <p role="alert" className="text-xs text-red-400">{errors.height}</p> : null}
          </div>

          <div className="space-y-2">
            <p className="text-sm font-semibold text-white">Weight</p>
            <div className="flex items-center gap-2">
              <input
                type="number"
                step={0.1}
                value={weightValue}
                onChange={(e) => onChange({ ...value, weightValue: e.target.value })}
                className="flex-1 rounded-xl bg-[#0c0f15] border border-white/15 px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:border-red-500 focus:ring-2 focus:ring-red-500/25 focus:outline-none"
              />
              <div className="flex shrink-0 rounded-full border border-white/15 bg-white/[0.03] p-0.5">
                {WEIGHT_UNITS.map((unit) => (
                  <button
                    key={unit}
                    type="button"
                    aria-pressed={weightUnit === unit}
                    onClick={() => handleUnitToggleWeight(unit)}
                    className={`rounded-full px-2 py-1 text-xs font-semibold transition-colors ${
                      weightUnit === unit ? 'bg-red-600 text-white' : 'text-zinc-300 hover:text-white'
                    }`}
                  >
                    {unit}
                  </button>
                ))}
              </div>
            </div>
            <p className="text-[11px] tabular-nums text-zinc-400">{weightHelper}</p>
            {errors.weight ? <p role="alert" className="text-xs text-red-400">{errors.weight}</p> : null}
          </div>

          <div className="space-y-2">
            <p className="text-sm font-semibold text-white">Activity level</p>
            <div className="space-y-2">
              {ACTIVITY_LEVELS.map((level) => {
                const selected = activityLevel === level.value;
                return (
                  <button
                    key={level.value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => onChange({ ...value, activityLevel: level.value })}
                    className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                      selected
                        ? 'border-red-500 bg-red-500/10 ring-1 ring-red-500/40 text-white'
                        : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.06] text-zinc-200 hover:text-white'
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-xs font-semibold">{level.label.split(' (')[0]}</p>
                      <p className="text-[11px] text-zinc-400">{activitySubtitle(level.value)}</p>
                    </div>
                    {selected ? (
                      <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-red-500">
                        <span className="h-1.5 w-1.5 rounded-full bg-white" aria-hidden="true" />
                      </span>
                    ) : (
                      <span className="h-4 w-4 shrink-0 rounded-full border border-white/20" aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </div>
            {errors.activity ? <p role="alert" className="text-xs text-red-400">{errors.activity}</p> : null}
          </div>
        </div>

        <div className="lg:self-start lg:sticky lg:top-8 space-y-5 rounded-2xl border border-white/10 bg-gradient-to-b from-[#151923] to-[#0f1219] p-6 shadow-2xl shadow-black/40 border-t-red-500/40 sm:p-6">
          <div className="space-y-1">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-zinc-400">Daily target</p>
            <span className="inline-flex items-center rounded-full border border-red-500/40 bg-red-500/10 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-white">
              {goalPillLabel(goal)}
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <p className="text-4xl font-black tabular-nums tracking-tight text-white">{formatNumber(calc.calories)}</p>
            <p className="text-xs text-zinc-400">kcal / day</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <p className="text-[11px] text-zinc-400">BMR</p>
              <p className="text-base font-black tabular-nums text-white">{formatNumber(calc.bmr)} kcal</p>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <p className="text-[11px] text-zinc-400">TDEE</p>
              <p className="text-base font-black tabular-nums text-white">{formatNumber(calc.tdee)} kcal</p>
            </div>
          </div>
          <div className="space-y-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-zinc-400">Macros</p>
            <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full">
              <div className="h-full" style={{ width: `${macroShare(calc.macros.protein)}%`, backgroundColor: '#ef4444' }} />
              <div className="h-full" style={{ width: `${macroShare(calc.macros.carbs)}%`, backgroundColor: '#818cf8' }} />
              <div className="h-full" style={{ width: `${macroShare(calc.macros.fats)}%`, backgroundColor: '#f59e0b' }} />
            </div>
            <div className="grid grid-cols-3 gap-2">
              {[
                { key: 'protein', label: 'Protein', color: '#ef4444' },
                { key: 'carbs', label: 'Carbs', color: '#818cf8' },
                { key: 'fats', label: 'Fats', color: '#f59e0b' },
              ].map((item) => (
                <div key={item.key} className="space-y-0.5">
                  <div className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: item.color }} aria-hidden="true" />
                    <span className="text-[11px] text-zinc-300">{item.label}</span>
                  </div>
                  <p className="text-sm font-black tabular-nums text-white">{Math.round(calc.macros[item.key] || 0)}g</p>
                  <p className="text-[11px] tabular-nums text-zinc-400">
                    {formatNumber(macroKcal(item.key))} kcal · {macroPercent(item.key)}%
                  </p>
                </div>
              ))}
            </div>
          </div>
          <div className="border-t border-white/10 pt-3">
            <p className="text-[11px] tabular-nums text-zinc-400">
              Healthy weight range · {rangeLabel}
            </p>
          </div>
        </div>
      </div>

      {Object.keys(errors).length ? <p role="alert" className="text-sm text-red-400">Please fix the highlighted fields.</p> : null}
    </div>
  );
}

export default forwardRef(BodyStatsStep);
