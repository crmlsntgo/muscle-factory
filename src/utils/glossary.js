/**
 * Plain-English beginner definitions for Muscle Factory terms.
 * Each entry: title, explanation (max 2 short sentences), example (1 line).
 */

export const GLOSSARY = {
  bmr: {
    title: 'BMR',
    explanation:
      'Basal Metabolic Rate is the calories your body burns at complete rest to stay alive. Think of it as your idle engine.',
    example: 'Example: if BMR is 1,700 kcal, you burn about 1,700 kcal on a full day of bed rest.',
  },
  tdee: {
    title: 'TDEE',
    explanation:
      'Total Daily Energy Expenditure is your BMR plus all movement from workouts, walking, and daily tasks. It estimates total calories burned per day.',
    example: 'Example: BMR 1,700 + activity 800 = TDEE 2,500 kcal/day.',
  },
  dailyTarget: {
    title: 'Daily Target',
    explanation:
      'Your daily eating goal, adjusted from your TDEE for your chosen aim. Cut eats below TDEE, Maintain matches it, and Lean Bulk/Bulk eat above it.',
    example: 'Example: TDEE 2,500 with a Cut target of 2,000 kcal/day.',
  },
  protein: {
    title: 'Protein',
    explanation:
      'Protein builds and repairs muscle and helps you feel full. It provides 4 calories per gram.',
    example: 'Everyday foods: chicken, eggs, fish, tofu, Greek yogurt, lentils.',
  },
  carbs: {
    title: 'Carbs',
    explanation:
      'Carbohydrates are your body’s main quick energy source, especially for workouts. They provide 4 calories per gram.',
    example: 'Everyday foods: rice, bread, oats, potatoes, fruit.',
  },
  fats: {
    title: 'Fats',
    explanation:
      'Fats support hormones, brain health, and vitamin absorption, and they add lasting energy. They provide 9 calories per gram.',
    example: 'Everyday foods: olive oil, nuts, avocado, peanut butter.',
  },
  macroSplit: {
    title: 'Macro Split',
    explanation:
      'The way your daily calories are divided into protein, carbs, and fats. Hitting these grams closely is what matters most day to day.',
    example: 'Example: 150g protein · 250g carbs · 70g fats.',
  },
  cut: {
    title: 'Cut',
    explanation:
      'A goal to lose fat by eating fewer calories than your TDEE while keeping protein high. Most people aim to lose about 0.3–0.7 kg per week.',
    example: 'Example: eat 500 kcal/day below TDEE for gradual fat loss.',
  },
  maintain: {
    title: 'Maintain',
    explanation:
      'A goal to keep your current weight steady by eating roughly at your TDEE. Useful for learning habits or taking a break from a deficit.',
    example: 'Example: Daily Target equals your TDEE.',
  },
  leanBulk: {
    title: 'Lean Bulk',
    explanation:
      'A slow, controlled gain using a small calorie surplus to build muscle with minimal fat gain. Progress is measured over months, not days.',
    example: 'Example: eat 250 kcal/day above TDEE.',
  },
  bulk: {
    title: 'Bulk',
    explanation:
      'A faster muscle-building phase using a larger calorie surplus. Expect quicker scale movement, including some fat gain.',
    example: 'Example: eat 500 kcal/day above TDEE.',
  },
  activityLevel: {
    title: 'Activity Level',
    explanation:
      'How much you move outside of planned workouts, used to estimate your TDEE. Pick the level you can realistically hit on most days rather than your best week.',
    example: 'Example: desk job with 3 gym sessions a week = Lightly Active.',
  },
  servingGrams: {
    title: 'Grams, Piece, or Serving',
    explanation:
      'Grams weigh the food directly, pieces count whole items, and servings use the label’s portion size. Choose whichever matches how you measure it most accurately.',
    example: 'Example: rice by grams, an egg as 1 piece, protein powder as 1 serving.',
  },
};

export const getGlossaryEntry = (term) => GLOSSARY[term] || null;
