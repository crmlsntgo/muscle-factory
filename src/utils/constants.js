// ─── Activity Level Multipliers ─────────────────────────
export const ACTIVITY_LEVELS = [
  { value: 'sedentary', label: 'Sedentary (little or no exercise)', multiplier: 1.2 },
  { value: 'light', label: 'Lightly Active (1-3 days/week)', multiplier: 1.375 },
  { value: 'moderate', label: 'Moderately Active (3-5 days/week)', multiplier: 1.55 },
  { value: 'active', label: 'Very Active (6-7 days/week)', multiplier: 1.725 },
  { value: 'extra', label: 'Extra Active (athlete / physical job)', multiplier: 1.9 },
];

// ─── Goal Presets ───────────────────────────────────────
export const GOAL_PRESETS = {
  cut: { label: 'Cut (Lose Fat)', calorieAdjust: -500, proteinPerKg: 2.2, fatPercent: 0.25 },
  maintain: { label: 'Maintain', calorieAdjust: 0, proteinPerKg: 1.8, fatPercent: 0.30 },
  leanBulk: { label: 'Lean Bulk', calorieAdjust: 250, proteinPerKg: 2.0, fatPercent: 0.27 },
  bulk: { label: 'Bulk (Build Muscle)', calorieAdjust: 500, proteinPerKg: 2.0, fatPercent: 0.25 },
};

// ─── Unit Defaults ──────────────────────────────────────
export const UNITS = {
  weight: ['kg', 'lb'],
  height: ['cm', 'ft'],
};
