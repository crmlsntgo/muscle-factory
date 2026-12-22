import { calculateAll } from './calculators';

const VALID_GOAL_TYPES = ['cut', 'maintain', 'leanBulk', 'bulk'];

export const isValidGoalType = (value) =>
  typeof value === 'string' && VALID_GOAL_TYPES.includes(value);

const toNumber = (value, fallback = 0) => {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
};

const CALCULATOR_SYNC_TOLERANCE_MS = 15000;
const MACRO_KEYS = ['protein', 'carbs', 'fats'];

const toTimestampMs = (value) => {
  if (!value) return 0;
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value.toMillis === 'function') {
    const t = value.toMillis();
    return Number.isFinite(t) ? t : 0;
  }
  if (typeof value.toDate === 'function') {
    const t = value.toDate().getTime();
    return Number.isFinite(t) ? t : 0;
  }
  if (value instanceof Date) {
    const t = value.getTime();
    return Number.isFinite(t) ? t : 0;
  }
  if (typeof value === 'string') {
    const t = Date.parse(value);
    return Number.isNaN(t) ? 0 : t;
  }
  if (typeof value.seconds === 'number') {
    const seconds = value.seconds;
    const nanoseconds = value.nanoseconds ?? 0;
    if (!Number.isFinite(seconds) || !Number.isFinite(nanoseconds)) return 0;
    return seconds * 1000 + Math.floor(nanoseconds / 1_000_000);
  }
  return 0;
};

const normalizeMacroSplit = (macroSplit) => {
  if (!macroSplit || typeof macroSplit !== 'object') return null;

  const normalized = {};
  for (const key of MACRO_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(macroSplit, key)) return null;
    const raw = macroSplit[key];
    if (raw === null || raw === '' || typeof raw === 'boolean') return null;
    const value = Number(raw);
    if (!Number.isFinite(value) || value < 0) return null;
    normalized[key] = Math.max(0, Math.round(value));
  }

  if (normalized.protein <= 0 && normalized.carbs <= 0 && normalized.fats <= 0) return null;
  return normalized;
};

const buildProfileCalc = (profileData) => {
  if (!profileData) return null;

  const weight = toNumber(profileData?.weight?.value, 0);
  const height = toNumber(profileData?.height?.value, 0);
  const age = toNumber(profileData?.age, 0);
  if (weight <= 0 || height <= 0 || age <= 0) return null;
  const gender = profileData?.gender;
  if (gender !== 'male' && gender !== 'female') return null;

  const calc = calculateAll({
    weight,
    weightUnit: profileData?.weight?.unit === 'lb' ? 'lb' : 'kg',
    height,
    heightUnit: profileData?.height?.unit === 'ft' ? 'ft' : 'cm',
    age: toNumber(profileData?.age, 0) > 0 ? toNumber(profileData.age, 0) : 25,
    gender: profileData?.gender === 'female' ? 'female' : 'male',
    activityLevel: profileData?.activityLevel || 'moderate',
    goal: isValidGoalType(profileData?.goal) ? profileData.goal : 'maintain',
  });

  if (!calc || !Number.isFinite(calc.calories) || calc.calories <= 0) return null;
  return calc;
};

/**
 * Resolve the single active calorie/macro target for a user from their
 * saved `userGoals` doc and/or their `users/{uid}` profile document.
 *
 * Rules:
 * - The active `goals` doc wins whenever it has a positive targetCalories and
 *   a complete macroSplit, unless the profile was saved strictly after it.
 * - If the goals doc is missing/incomplete, fall back to the profile calculation.
 * - Never mix calories from one source with macros from the other.
 * - If neither is available, return a zeroed maintain target with source 'none'.
 */
export const resolveUserTargets = (goalData, profileData) => {
  const profileCalc = buildProfileCalc(profileData);
  const goalCalories = toNumber(goalData?.targetCalories, 0);
  const goalMacros = normalizeMacroSplit(goalData?.macroSplit);
  const profileUpdatedAtMs = toTimestampMs(profileData?.updatedAt);
  const goalUpdatedAtMs = toTimestampMs(goalData?.updatedAt);
  const goalStartDateMs = toTimestampMs(goalData?.startDate);
  const goalStartMs = goalUpdatedAtMs > 0 ? goalUpdatedAtMs : goalStartDateMs;

  const hasGoalTarget = Boolean(goalData) && goalCalories > 0 && Boolean(goalMacros);
  const isCalculatorSyncRace =
    goalData?.source === 'calculator' &&
    goalData?.goalType === profileData?.goal &&
    profileUpdatedAtMs > 0 &&
    goalStartMs > 0 &&
    Math.abs(profileUpdatedAtMs - goalStartMs) < CALCULATOR_SYNC_TOLERANCE_MS;
  const profileIsNewer =
    hasGoalTarget &&
    profileUpdatedAtMs > goalStartMs &&
    Boolean(profileCalc) &&
    !isCalculatorSyncRace;
  const useGoal = hasGoalTarget && !profileIsNewer;

  if (useGoal) {
    const goalTypeCandidate = isValidGoalType(goalData?.goalType)
      ? goalData.goalType
      : isValidGoalType(profileData?.goal)
        ? profileData.goal
        : 'maintain';
    const storedBmr = toNumber(goalData?.bmr, 0);
    const storedTdee = toNumber(goalData?.tdee, 0);

    return {
      goalType: goalTypeCandidate,
      targetCalories: Math.round(goalCalories),
      targetMacros: goalMacros,
      bmr: storedBmr > 0 ? Math.round(storedBmr) : Math.round(profileCalc?.bmr || 0),
      tdee: storedTdee > 0 ? Math.round(storedTdee) : Math.round(profileCalc?.tdee || 0),
      source: goalData?.source === 'calculator' ? 'calculator' : 'goal',
      updatedAt: goalData?.updatedAt || goalData?.startDate || profileData?.updatedAt || null,
    };
  }

  if (profileCalc) {
    const profileGoalType = isValidGoalType(profileData?.goal) ? profileData.goal : 'maintain';
    return {
      goalType: profileGoalType,
      targetCalories: Math.round(profileCalc.calories),
      targetMacros: {
        protein: Math.round(profileCalc.macros.protein),
        carbs: Math.round(profileCalc.macros.carbs),
        fats: Math.round(profileCalc.macros.fats),
      },
      bmr: Math.round(profileCalc.bmr),
      tdee: Math.round(profileCalc.tdee),
      source: 'profile',
      updatedAt: profileData?.updatedAt || null,
    };
  }

  return {
    goalType: 'maintain',
    targetCalories: 0,
    targetMacros: { protein: 0, carbs: 0, fats: 0 },
    bmr: 0,
    tdee: 0,
    source: 'none',
    updatedAt: null,
  };
};
