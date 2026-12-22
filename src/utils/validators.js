export const validateEmail = (email) => {
  const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return re.test(email);
};

export const validateAlphabeticName = (name) => {
  if (!name) return false;
  const re = /^[\p{L}\s'-]+$/u;
  return re.test(name.trim());
};

export const validatePassword = (password) => {
  if (password.length < 6) return 'Password must be at least 6 characters';
  return '';
};

export const PASSWORD_RULES = [
  { id: 'minLength', label: 'At least 8 characters', test: (pw) => pw.length >= 8 },
  { id: 'uppercase', label: 'At least 1 uppercase letter (A–Z)', test: (pw) => /[A-Z]/.test(pw) },
  { id: 'lowercase', label: 'At least 1 lowercase letter (a–z)', test: (pw) => /[a-z]/.test(pw) },
  { id: 'number', label: 'At least 1 number (0–9)', test: (pw) => /[0-9]/.test(pw) },
  {
    id: 'symbol',
    label: 'At least 1 special character (!@#$%...)',
    test: (pw) => /[^A-Za-z0-9\s]/.test(pw),
  },
];

export const evaluatePassword = (password = '') => {
  const pw = typeof password === 'string' ? password : '';
  const checks = PASSWORD_RULES.map((rule) => ({
    id: rule.id,
    label: rule.label,
    passed: rule.test(pw),
  }));
  const passedCount = checks.filter((check) => check.passed).length;
  const totalCount = PASSWORD_RULES.length;
  const isValid = passedCount === totalCount && pw.trim().length > 0;
  let strength = 'empty';
  if (pw.length === 0) strength = 'empty';
  else if (passedCount <= 2) strength = 'weak';
  else if (passedCount === 3) strength = 'fair';
  else if (passedCount === 4) strength = 'good';
  else strength = 'strong';
  return { checks, passedCount, totalCount, isValid, strength };
};

export const validateClientInputs = ({ age, weight, height }) => {
  const errors = {};
  if (!age || age < 10 || age > 120) errors.age = 'Age must be between 10 and 120';
  if (!weight || weight <= 0) errors.weight = 'Enter a valid weight';
  if (!height || height <= 0) errors.height = 'Enter a valid height';
  return errors;
};

export const validateNutritionLog = ({ protein, carbs, fats }) => {
  const errors = {};
  if (protein < 0) errors.protein = 'Protein cannot be negative';
  if (carbs < 0) errors.carbs = 'Carbs cannot be negative';
  if (fats < 0) errors.fats = 'Fats cannot be negative';
  return errors;
};
