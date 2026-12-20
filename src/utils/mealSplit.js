/**
 * Pure, evidence-based meal split helper.
 *
 * Zero dependencies and no side effects so it can be unit tested and reused
 * from any page. Rounding uses the largest-remainder method so the integer
 * grams per meal always sum exactly to the daily target for each macro.
 */

export const MEAL_FREQUENCY_OPTIONS = [3, 4, 5];

export const WORKOUT_TIMING_OPTIONS = ['morning', 'afternoon', 'evening', 'rest'];

const KCAL_PER_GRAM = { protein: 4, carbs: 4, fats: 9 };

const SCIENCE_NOTE =
  'Total daily calories and macros drive the majority of results. This split is an evidence-informed starting guideline based on established sports nutrition principles — evenly spaced protein (~0.4 g/kg per meal every 3–5 hours to support muscle protein synthesis) and balancing carbs/fats around your workout — not a rigid clinical rule.';

const GOAL_NOTES = {
  cut: 'Higher protein intake helps preserve lean mass while in a calorie deficit.',
  maintain: 'Balanced meals keep energy steady and support consistent daily intake.',
  leanBulk: 'A modest surplus with evenly spaced protein supports lean gains with minimal fat gain.',
  bulk: 'Frequent protein feedings support muscle growth in a larger calorie surplus.',
};

const TIPS = {
  breakfast: 'Protein-forward start with fiber-rich carbs for steady morning energy.',
  lunch: 'Pair lean protein with complex carbs and vegetables.',
  snack: 'Keep it protein-focused to bridge the gap between meals.',
  peri: 'Lighter fat for easier pre-workout digestion.',
  dinner: 'Balance protein with carbs and moderate fats to finish the day strong.',
  evening: 'Slow-digesting protein option (cottage cheese, Greek yogurt, casein).',
};

const ROLE_PROTEIN_WEIGHT = {
  breakfast: 1,
  lunch: 1,
  dinner: 1,
  snack: 0.75,
  peri: 0.85,
  evening: 0.65,
};

const safeNumber = (value, fallback = 0) => {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
};

export const getRecommendedFrequency = (goalType = 'maintain', targetCalories = 0) => {
  const calories = safeNumber(targetCalories, 0);

  if (goalType === 'cut') return calories > 0 && calories < 1900 ? 3 : 4;
  if (goalType === 'leanBulk') return calories >= 3400 ? 5 : 4;
  if (goalType === 'bulk') return calories > 0 && calories < 2800 ? 4 : 5;
  return 4;
};

/**
 * Largest-remainder rounding: distribute an integer total across weights so
 * the returned integers sum exactly to the rounded total.
 */
const distributeInteger = (total, weights) => {
  const target = Math.max(0, Math.round(safeNumber(total, 0)));
  const safeWeights = weights.map((w) => Math.max(0, safeNumber(w, 0)));
  const weightSum = safeWeights.reduce((sum, w) => sum + w, 0);

  if (safeWeights.length === 0) return [];
  if (weightSum <= 0 || target <= 0) return safeWeights.map(() => 0);

  const raw = safeWeights.map((w) => (w / weightSum) * target);
  const floors = raw.map((value) => Math.floor(value));
  let remainder = target - floors.reduce((sum, value) => sum + value, 0);

  const order = raw
    .map((value, index) => ({ index, fraction: value - Math.floor(value) }))
    .sort((a, b) => b.fraction - a.fraction || a.index - b.index);

  for (let i = 0; i < order.length && remainder > 0; i += 1) {
    floors[order[i].index] += 1;
    remainder -= 1;
  }

  return floors;
};

const normalizeWeights = (weights) => {
  const safe = weights.map((w) => Math.max(0, safeNumber(w, 0)));
  const sum = safe.reduce((acc, w) => acc + w, 0);
  if (sum <= 0) return safe.map(() => 1 / safe.length);
  return safe.map((w) => w / sum);
};

const buildSlots = (frequency, workoutTiming) => {
  const breakfast = { id: 'breakfast', role: 'breakfast', name: 'Breakfast', window: '7–9 AM' };
  const lunch = { id: 'lunch', role: 'lunch', name: 'Lunch', window: '12–2 PM' };
  const dinner = { id: 'dinner', role: 'dinner', name: 'Dinner', window: '6–8 PM' };

  if (frequency === 3) {
    return [breakfast, lunch, dinner];
  }

  if (frequency === 5) {
    return [
      breakfast,
      lunch,
      { id: 'peri', role: 'peri', name: 'Pre/Post-Workout Snack', window: '3–5 PM' },
      dinner,
      { id: 'evening', role: 'evening', name: 'Evening Snack', window: '9–10 PM' },
    ];
  }

  const snack = {
    id: 'snack',
    role: 'snack',
    name: 'Snack',
    window: workoutTiming === 'morning' ? '10–11 AM' : workoutTiming === 'evening' ? '4–6 PM' : '3–5 PM',
  };

  if (workoutTiming === 'morning') {
    return [breakfast, snack, lunch, dinner];
  }

  return [breakfast, lunch, snack, dinner];
};

const buildCarbWeights = (slots, n, workoutTiming) => {
  const weights = slots.map(() => 1 / n);
  if (workoutTiming === 'rest') return normalizeWeights(weights);

  const boosts = {};
  const hasSnack = slots.some((slot) => slot.role === 'snack' || slot.role === 'peri');

  if (workoutTiming === 'morning') {
    boosts.breakfast = 0.04;
    boosts.lunch = 0.02;
  } else if (workoutTiming === 'afternoon') {
    boosts.lunch = 0.03;
    if (hasSnack) boosts.snack = 0.03;
    if (!hasSnack) boosts.lunch = 0.06;
  } else if (workoutTiming === 'evening') {
    boosts.dinner = 0.03;
    if (hasSnack) boosts.snack = 0.03;
    if (!hasSnack) {
      boosts.dinner = 0.04;
      boosts.lunch = 0.02;
    }
  }

  // For 5-meal plans the snack role is "peri"; apply snack boosts to it too.
  slots.forEach((slot, index) => {
    if (slot.role === 'snack') {
      weights[index] += boosts.snack || 0;
    } else if (slot.role === 'peri') {
      weights[index] += boosts.snack || boosts.lunch || 0;
    } else if (boosts[slot.role]) {
      weights[index] += boosts[slot.role];
    }
  });

  return normalizeWeights(weights);
};

const buildFatWeights = (slots, workoutTiming) => {
  if (workoutTiming === 'rest') return normalizeWeights(slots.map(() => 1));

  return normalizeWeights(
    slots.map((slot) => {
      if (slot.role === 'peri' || slot.role === 'snack') return 0.6;
      return 1;
    })
  );
};

export const calculateMealSplit = ({
  targetMacros,
  goalType = 'maintain',
  frequency,
  workoutTiming = 'afternoon',
  bodyWeightKg = null,
} = {}) => {
  const proteinTarget = Math.max(0, Math.round(safeNumber(targetMacros?.protein, 0)));
  const carbsTarget = Math.max(0, Math.round(safeNumber(targetMacros?.carbs, 0)));
  const fatsTarget = Math.max(0, Math.round(safeNumber(targetMacros?.fats, 0)));
  const targetCalories = proteinTarget * 4 + carbsTarget * 4 + fatsTarget * 9;
  const defaultFrequency = getRecommendedFrequency(goalType, targetCalories);
  const goalNote = GOAL_NOTES[goalType] || GOAL_NOTES.maintain;

  if (proteinTarget <= 0 && carbsTarget <= 0 && fatsTarget <= 0) {
    return {
      meals: [],
      totals: { protein: 0, carbs: 0, fats: 0, calories: 0 },
      defaultFrequency,
      goalNote,
      scienceNote: SCIENCE_NOTE,
    };
  }

  const normalizedFrequency = MEAL_FREQUENCY_OPTIONS.includes(Number(frequency))
    ? Number(frequency)
    : defaultFrequency;
  const normalizedTiming = WORKOUT_TIMING_OPTIONS.includes(workoutTiming)
    ? workoutTiming
    : 'afternoon';

  const slots = buildSlots(normalizedFrequency, normalizedTiming);
  const n = slots.length;

  const proteinWeights = normalizeWeights(
    slots.map((slot) => ROLE_PROTEIN_WEIGHT[slot.role] ?? 1)
  );
  const carbsWeights = buildCarbWeights(slots, n, normalizedTiming);
  const fatsWeights = buildFatWeights(slots, normalizedTiming);

  const proteins = distributeInteger(proteinTarget, proteinWeights);
  const carbs = distributeInteger(carbsTarget, carbsWeights);
  const fats = distributeInteger(fatsTarget, fatsWeights);

  const weightKg = safeNumber(bodyWeightKg, 0);
  const rawMeals = slots.map((slot, index) => {
    const protein = proteins[index];
    const carb = carbs[index];
    const fat = fats[index];
    const calories = protein * 4 + carb * 4 + fat * 9;
    return {
      id: slot.id,
      name: slot.name,
      role: slot.role,
      window: slot.window,
      protein,
      carbs: carb,
      fats: fat,
      calories,
      proteinPerKg: weightKg > 0 ? Math.round((protein / weightKg) * 100) / 100 : null,
      tip: TIPS[slot.role] || 'Balance protein, carbs, and fats to fit your day.',
    };
  });

  const mealCaloriesTotal = rawMeals.reduce((sum, meal) => sum + meal.calories, 0);

  const meals = rawMeals.map((meal) => ({
    ...meal,
    percentOfTotal:
      mealCaloriesTotal > 0 ? Math.round((meal.calories / mealCaloriesTotal) * 1000) / 10 : 0,
  }));

  return {
    meals,
    totals: {
      protein: proteins.reduce((sum, v) => sum + v, 0),
      carbs: carbs.reduce((sum, v) => sum + v, 0),
      fats: fats.reduce((sum, v) => sum + v, 0),
      calories: mealCaloriesTotal,
    },
    defaultFrequency,
    goalNote,
    scienceNote: SCIENCE_NOTE,
  };
};
