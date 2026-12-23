import { ACTIVITY_LEVELS, GOAL_PRESETS } from './constants';
import { validateAlphabeticName, validateClientInputs } from './validators';
import { lbToKg, ftToCm } from './calculators';

const CTRL_CHAR_CODES = [
  0, 1, 2, 3, 4, 5, 6, 7, 8, 11, 12, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 127,
];
const CTRL_CHARS_RE = new RegExp(`[${CTRL_CHAR_CODES.map((c) => `\\x${c.toString(16).padStart(2, '0')}`).join('')}]`, 'g');

const stripControlChars = (value) => value.replace(CTRL_CHARS_RE, '').replace(/[\r\n]/g, '');

const friendlyGender = (value) => {
  if (value === 'male') return 'Male';
  if (value === 'female') return 'Female';
  return value || '—';
};

const friendlyActivity = (value) => {
  const level = ACTIVITY_LEVELS.find((l) => l.value === value);
  return level ? level.label.split(' (')[0] : value || '—';
};

const friendlyGoal = (value) => {
  if (value && Object.prototype.hasOwnProperty.call(GOAL_PRESETS, value)) {
    return GOAL_PRESETS[value].label;
  }
  return value || '—';
};

const displayWeight = (w) => {
  if (!w || typeof w !== 'object') return '—';
  const num = Number(w.value);
  return Number.isFinite(num) && num > 0 ? `${Math.round(num * 100) / 100} ${w.unit || ''}`.trim() : '—';
};

const displayHeight = (h) => {
  if (!h || typeof h !== 'object') return '—';
  const num = Number(h.value);
  return Number.isFinite(num) && num > 0 ? `${Math.round(num * 100) / 100} ${h.unit || ''}`.trim() : '—';
};

const validWeightKg = (weight, unit) => {
  const num = Number(weight);
  if (!Number.isFinite(num) || num <= 0) return null;
  const kg = unit === 'lb' ? lbToKg(num) : num;
  const metric = validateClientInputs({ age: 25, weight: kg, height: 170 });
  if (metric.weight) return null;
  return kg;
};

const validHeightCm = (height, unit) => {
  const num = Number(height);
  if (!Number.isFinite(num) || num <= 0) return null;
  const cm = unit === 'ft' ? ftToCm(num) : num;
  const metric = validateClientInputs({ age: 25, weight: 70, height: cm });
  if (metric.height) return null;
  return cm;
};

export const computeClientProfileDiff = (client, userDoc, goalDoc = null) => {
  void goalDoc;
  const result = {
    hasDrift: false,
    patch: {},
    changes: [],
    isUnverified: Boolean(userDoc && userDoc.emailVerified !== true),
  };
  if (!client || !userDoc) return result;
  const clientData = client.data ? client.data : client;

  const pushChange = (key, label, fromDisplay, toDisplay, patchValue) => {
    result.changes.push({ key, label, fromDisplay, toDisplay });
    result.patch[key] = patchValue;
    result.hasDrift = true;
  };

  const rawName = typeof userDoc.name === 'string' ? userDoc.name : '';
  const sanitizedName = stripControlChars(rawName)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  if (
    sanitizedName &&
    validateAlphabeticName(sanitizedName) &&
    sanitizedName !== String(clientData.name || '').trim()
  ) {
    pushChange('name', 'Name', String(clientData.name || '—'), sanitizedName, sanitizedName);
  }

  const statsConfigured = userDoc.statsConfigured !== false;
  if (statsConfigured) {
    const userGender = userDoc.gender;
    if (userGender === 'male' || userGender === 'female') {
      const clientGender = clientData.gender;
      if (clientGender !== userGender) {
        pushChange('gender', 'Gender', friendlyGender(clientGender), friendlyGender(userGender), userGender);
      }
    }
    const userAge = Number(userDoc.age);
    if (Number.isFinite(userAge) && userAge >= 10 && userAge <= 120) {
      const roundedAge = Math.round(userAge);
      if (Number(clientData.age) !== roundedAge) {
        pushChange('age', 'Age', String(clientData.age ?? '—'), String(roundedAge), roundedAge);
      }
    }
    const userWeight = userDoc.weight;
    if (
      userWeight &&
      typeof userWeight === 'object' &&
      (userWeight.unit === 'kg' || userWeight.unit === 'lb')
    ) {
      const num = Number(userWeight.value);
      if (Number.isFinite(num) && num > 0) {
        const kg = validWeightKg(num, userWeight.unit);
        if (kg !== null) {
          const rounded = Math.round(num * 100) / 100;
          const clientWeight = clientData.weight && typeof clientData.weight === 'object' ? clientData.weight : {};
          const clientRounded = Math.round(Number(clientWeight.value || 0) * 100) / 100;
          if (clientRounded !== rounded || (clientWeight.unit || '') !== userWeight.unit) {
            pushChange(
              'weight',
              'Weight',
              displayWeight(clientWeight),
              displayWeight(userWeight),
              { value: rounded, unit: userWeight.unit }
            );
          }
        }
      }
    }
    const userHeight = userDoc.height;
    if (
      userHeight &&
      typeof userHeight === 'object' &&
      (userHeight.unit === 'cm' || userHeight.unit === 'ft')
    ) {
      const num = Number(userHeight.value);
      if (Number.isFinite(num) && num > 0) {
        const cm = validHeightCm(num, userHeight.unit);
        if (cm !== null) {
          const rounded = Math.round(num * 100) / 100;
          const clientHeight = clientData.height && typeof clientData.height === 'object' ? clientData.height : {};
          const clientRounded = Math.round(Number(clientHeight.value || 0) * 100) / 100;
          if (clientRounded !== rounded || (clientHeight.unit || '') !== userHeight.unit) {
            pushChange(
              'height',
              'Height',
              displayHeight(clientHeight),
              displayHeight(userHeight),
              { value: rounded, unit: userHeight.unit }
            );
          }
        }
      }
    }
    const userActivity = userDoc.activityLevel;
    if (userActivity && ACTIVITY_LEVELS.some((l) => l.value === userActivity)) {
      if (clientData.activityLevel !== userActivity) {
        pushChange(
          'activityLevel',
          'Activity Level',
          friendlyActivity(clientData.activityLevel),
          friendlyActivity(userActivity),
          userActivity
        );
      }
    }
    const userGoal = userDoc.goal;
    if (userGoal && Object.prototype.hasOwnProperty.call(GOAL_PRESETS, userGoal)) {
      if (clientData.goal !== userGoal) {
        pushChange('goal', 'Goal', friendlyGoal(clientData.goal), friendlyGoal(userGoal), userGoal);
      }
    }
  }
  return result;
};
