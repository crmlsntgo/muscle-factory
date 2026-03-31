import { ACTIVITY_LEVELS, GOAL_PRESETS } from './constants';

const HEALTHY_BMI_MIN = 18.5;
const HEALTHY_BMI_MAX = 24.9;
const KCAL_PER_KG = 7700;
const GOAL_TARGET_BMI = {
  cut: 21,
  maintain: 22,
  leanBulk: 23,
  bulk: 24,
};

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

// ─── Unit Conversions ───────────────────────────────────
export const lbToKg = (lb) => lb * 0.453592;
export const kgToLb = (kg) => kg * 2.20462;
export const ftToCm = (ft) => ft * 30.48;
export const cmToFt = (cm) => cm / 30.48;

/**
 * Mifflin-St Jeor BMR
 * Male:   10 × weight(kg) + 6.25 × height(cm) − 5 × age − 161 + 166 → simplified:
 *          10w + 6.25h − 5a + 5
 * Female: 10w + 6.25h − 5a − 161
 */
export const calculateBMR = (weightKg, heightCm, age, gender) => {
  const base = 10 * weightKg + 6.25 * heightCm - 5 * age;
  return gender === 'male' ? base + 5 : base - 161;
};

/**
 * TDEE = BMR × activity multiplier
 */
export const calculateTDEE = (bmr, activityLevel) => {
  const level = ACTIVITY_LEVELS.find((l) => l.value === activityLevel);
  return bmr * (level?.multiplier ?? 1.2);
};

/**
 * Daily calorie target = TDEE + goal adjustment
 */
export const calculateDailyCalories = (tdee, goal) => {
  const preset = GOAL_PRESETS[goal] ?? GOAL_PRESETS.maintain;
  return tdee + preset.calorieAdjust;
};

/**
 * Macro breakdown (grams)
 *   Protein: goal-specific g/kg  (4 kcal/g)
 *   Fat:     goal-specific % of total  (9 kcal/g)
 *   Carbs:   remaining kcal  (4 kcal/g)
 */
export const calculateMacros = (calories, weightKg, goal) => {
  const preset = GOAL_PRESETS[goal] ?? GOAL_PRESETS.maintain;

  const proteinGrams = Math.round(weightKg * preset.proteinPerKg);
  const fatCalories = calories * preset.fatPercent;
  const fatGrams = Math.round(fatCalories / 9);
  const proteinCalories = proteinGrams * 4;
  const carbCalories = calories - proteinCalories - fatCalories;
  const carbGrams = Math.round(Math.max(carbCalories, 0) / 4);

  return { protein: proteinGrams, carbs: carbGrams, fats: fatGrams };
};

/**
 * Full calculation pipeline — returns all numbers at once.
 * Weight/height are normalised to kg/cm internally.
 */
export const calculateAll = ({ weight, weightUnit, height, heightUnit, age, gender, activityLevel, goal }) => {
  const weightKg = weightUnit === 'lb' ? lbToKg(weight) : weight;
  const heightCm = heightUnit === 'ft' ? ftToCm(height) : height;

  const bmr = Math.round(calculateBMR(weightKg, heightCm, age, gender));
  const tdee = Math.round(calculateTDEE(bmr, activityLevel));
  const calories = Math.round(calculateDailyCalories(tdee, goal));
  const macros = calculateMacros(calories, weightKg, goal);
  const surplus = calories - tdee;

  return { bmr, tdee, calories, macros, surplus, weightKg, heightCm };
};

/**
 * Ideal weight planning based on healthy BMI range (18.5-24.9)
 * and timeline derived from selected goal calorie adjustment.
 */
export const calculateIdealWeightPlan = ({ weightKg, heightCm, goal }) => {
  if (!Number.isFinite(weightKg) || weightKg <= 0 || !Number.isFinite(heightCm) || heightCm <= 0) {
    return null;
  }

  const heightM = heightCm / 100;
  const heightSquared = heightM * heightM;
  const minIdealWeight = HEALTHY_BMI_MIN * heightSquared;
  const maxIdealWeight = HEALTHY_BMI_MAX * heightSquared;

  const preset = GOAL_PRESETS[goal] ?? GOAL_PRESETS.maintain;
  const targetBmi = GOAL_TARGET_BMI[goal] ?? GOAL_TARGET_BMI.maintain;
  const defaultTargetWeight = clamp(targetBmi * heightSquared, minIdealWeight, maxIdealWeight);

  let targetWeight = defaultTargetWeight;
  if (goal === 'maintain') {
    targetWeight = clamp(weightKg, minIdealWeight, maxIdealWeight);
  }

  const weightDeltaKg = targetWeight - weightKg;
  const absoluteDeltaKg = Math.abs(weightDeltaKg);
  const weeklyRateKg = Math.abs((preset.calorieAdjust * 7) / KCAL_PER_KG);

  let weeksToTarget = null;
  let monthsToTarget = null;

  if (absoluteDeltaKg < 0.05) {
    weeksToTarget = 0;
    monthsToTarget = 0;
  } else if (weeklyRateKg > 0 && Math.sign(weightDeltaKg) === Math.sign(preset.calorieAdjust)) {
    weeksToTarget = absoluteDeltaKg / weeklyRateKg;
    monthsToTarget = weeksToTarget / 4.345;
  }

  return {
    minIdealWeight,
    maxIdealWeight,
    targetWeight,
    weightDeltaKg,
    weeklyRateKg,
    dailyCalorieAdjust: preset.calorieAdjust,
    weeksToTarget,
    monthsToTarget,
  };
};
