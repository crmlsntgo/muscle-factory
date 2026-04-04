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
