import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion as Motion, useReducedMotion } from 'motion/react';
import toast from 'react-hot-toast';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Info,
  RotateCcw,
  Search,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts';
import { useAuth } from '../context/AuthContext';
import { useActiveUser } from '../context/useActiveUser';
import { useCalculations } from '../hooks/useCalculations';
import { useTheme } from '../context/useTheme';
import {
  saveCalculation,
  setUserGoal,
  getCalculations,
  getUserClient,
  getUserGoal,
  deleteCalculation,
  updateUserClient,
  markStatsConfigured,
} from '../services/firestoreService';
import { ACTIVITY_LEVELS, GOAL_PRESETS, UNITS } from '../utils/constants';
import { formatNumber, formatDate } from '../utils/formatters';
import { validateClientInputs } from '../utils/validators';
import { kgToLb, lbToKg, cmToFt, ftToCm, calculateIdealWeightPlan } from '../utils/calculators';
import ConfirmModal from '../components/Common/ConfirmModal';
import HelpTip from '../components/Common/HelpTip';

const HISTORY_PAGE_SIZE = 10;
const HISTORY_FETCH_LIMIT = 30;
const HISTORY_GOAL_FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'cut', label: 'Cut' },
  { value: 'maintain', label: 'Maintain' },
  { value: 'leanBulk', label: 'Lean Bulk' },
  { value: 'bulk', label: 'Bulk' },
];

const NAME_LIMIT_MAX = 80;
const NAME_COUNTER_SHOW = 64;
const CTRL_CHAR_CODES = [
  0, 1, 2, 3, 4, 5, 6, 7, 8, 11, 12, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 127,
];
const CTRL_CHARS_RE = new RegExp(`[${CTRL_CHAR_CODES.map((c) => `\\x${c.toString(16).padStart(2, '0')}`).join('')}]`, 'g');

const stripControlChars = (value) => value.replace(CTRL_CHARS_RE, '').replace(/[\r\n]/g, '');

const normalizeEntryName = (value) => String(value || '').replace(/\s+/g, ' ').trim();

const buildInputFingerprint = (inputs, entryName) =>
  JSON.stringify({
    age: String(inputs.age ?? ''),
    gender: inputs.gender ?? '',
    weight: String(inputs.weight ?? ''),
    weightUnit: inputs.weightUnit ?? '',
    height: String(inputs.height ?? ''),
    heightUnit: inputs.heightUnit ?? '',
    activityLevel: inputs.activityLevel ?? '',
    goal: inputs.goal ?? '',
    name: normalizeEntryName(entryName),
  });

export default function CalculatorPage() {
  const { user } = useAuth();
  const { theme } = useTheme();
  const { activeUserId } = useActiveUser();
  const isClientView = Boolean(activeUserId && activeUserId !== user?.uid);
  const currentUserId = activeUserId || user?.uid;
  const calcCacheKey = currentUserId
    ? `fitcalc_calculator_inputs_${currentUserId}`
    : 'fitcalc_calculator_inputs_guest';
  const { inputs, results, updateInput, setAllInputs } = useCalculations({
    cacheKey: calcCacheKey,
  });
  const [entryName, setEntryName] = useState('');
  const [saving, setSaving] = useState(false);
  const [alsoUpdateGoal, setAlsoUpdateGoal] = useState(true);
  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [activeGoal, setActiveGoal] = useState(null);
  const [goalFilter, setGoalFilter] = useState('all');
  const [historySearch, setHistorySearch] = useState('');
  const [historyPage, setHistoryPage] = useState(1);
  const [loadedRecord, setLoadedRecord] = useState(null);
  const [deleteModal, setDeleteModal] = useState({ open: false, calcId: null, calcName: '' });
  const [deleting, setDeleting] = useState(false);
  const [calcErrors, setCalcErrors] = useState({ age: '', weight: '', height: '' });
  const [customTargetKg, setCustomTargetKg] = useState(null);
  const [targetWeightDraft, setTargetWeightDraft] = useState(null);
  const [targetWeightError, setTargetWeightError] = useState('');
  const ageRef = useRef(null);
  const weightRef = useRef(null);
  const heightRef = useRef(null);
  const mountedRef = useRef(true);
  const prefillRef = useRef(false);
  const [profileDoc, setProfileDoc] = useState(null);
  const hasRealProfileStats = Boolean(
    profileDoc &&
      profileDoc.statsConfigured !== false &&
      (profileDoc.gender === 'male' || profileDoc.gender === 'female') &&
      Number(profileDoc.age) > 0 &&
      Number(profileDoc.weight?.value) > 0 &&
      Number(profileDoc.height?.value) > 0
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!currentUserId) {
        if (!cancelled) setProfileDoc(null);
        return;
      }
      try {
        const doc = await getUserClient(currentUserId);
        if (!cancelled) setProfileDoc(doc || null);
      } catch {
        if (!cancelled) setProfileDoc(null);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [currentUserId]);

  useEffect(() => {
    if (!hasRealProfileStats) return undefined;
    if (prefillRef.current) return undefined;
    if (loadedRecord) return undefined;
    let hasExisting = false;
    try {
      hasExisting = Boolean(localStorage.getItem(calcCacheKey));
    } catch {
      hasExisting = false;
    }
    if (hasExisting) return undefined;
    prefillRef.current = true;
    const unitWeight = profileDoc?.weight?.unit === 'lb' ? 'lb' : 'kg';
    const unitHeight = profileDoc?.height?.unit === 'ft' ? 'ft' : 'cm';
    const activityValid =
      profileDoc?.activityLevel && ACTIVITY_LEVELS.some((l) => l.value === profileDoc.activityLevel)
        ? profileDoc.activityLevel
        : 'moderate';
    const goalValid =
      profileDoc?.goal && Object.prototype.hasOwnProperty.call(GOAL_PRESETS, profileDoc.goal)
        ? profileDoc.goal
        : 'maintain';
    setAllInputs({
      gender: profileDoc?.gender === 'male' || profileDoc?.gender === 'female' ? profileDoc.gender : 'male',
      age: Number(profileDoc?.age) > 0 ? Number(profileDoc.age) : 25,
      weight: Number(profileDoc?.weight?.value) > 0 ? Number(profileDoc.weight.value) : 70,
      weightUnit: unitWeight,
      height: Number(profileDoc?.height?.value) > 0 ? Number(profileDoc.height.value) : 170,
      heightUnit: unitHeight,
      activityLevel: activityValid,
      goal: goalValid,
    });
    return undefined;
  }, [profileDoc, calcCacheKey, loadedRecord, hasRealProfileStats, setAllInputs]);

  const fetchHistory = useCallback(async () => {
    if (!currentUserId) {
      setHistory([]);
      setHistoryLoading(false);
      return;
    }

    setHistoryLoading(true);
    try {
      const rows = await getCalculations(currentUserId, HISTORY_FETCH_LIMIT);
      if (!mountedRef.current) return;
      setHistory(rows);
    } catch {
      console.error('Failed to load calculation history');
      toast.error('Failed to load calculation history');
    } finally {
      if (mountedRef.current) setHistoryLoading(false);
    }
  }, [currentUserId]);

  const fetchActiveGoal = useCallback(async () => {
    if (!currentUserId) {
      setActiveGoal(null);
      return;
    }
    try {
      const goalData = await getUserGoal(currentUserId);
      if (!mountedRef.current) return;
      setActiveGoal(goalData);
    } catch {
      if (mountedRef.current) setActiveGoal(null);
    }
  }, [currentUserId]);

  useEffect(() => {
    fetchHistory();
    fetchActiveGoal();
  }, [fetchHistory, fetchActiveGoal]);

  const handleUnitSwitch = (field, newUnit) => {
    setTargetWeightDraft(null);
    setTargetWeightError('');

    if (field === 'weight') {
      const currentWeight = Number(inputs.weight);
      if (inputs.weight === '' || !Number.isFinite(currentWeight) || currentWeight <= 0) {
        updateInput('weightUnit', newUnit);
        return;
      }
      const converted = newUnit === 'lb' ? kgToLb(currentWeight) : lbToKg(currentWeight);
      updateInput('weight', Math.round(converted * 10) / 10);
      updateInput('weightUnit', newUnit);
    } else {
      const currentHeight = Number(inputs.height);
      if (inputs.height === '' || !Number.isFinite(currentHeight) || currentHeight <= 0) {
        updateInput('heightUnit', newUnit);
        return;
      }
      const converted = newUnit === 'ft' ? cmToFt(currentHeight) : ftToCm(currentHeight);
      updateInput('height', Math.round(converted * 10) / 10);
      updateInput('heightUnit', newUnit);
    }
  };

  const validateSaveInputs = () => {
    const errors = { age: '', weight: '', height: '' };
    const ageNum = Number(inputs.age);
    if (!Number.isFinite(ageNum) || ageNum < 10 || ageNum > 120) {
      errors.age = 'Age must be between 10 and 120';
    }
    const weightNum = Number(inputs.weight);
    const heightNum = Number(inputs.height);
    if (!Number.isFinite(weightNum) || weightNum <= 0) {
      errors.weight = 'Enter a valid weight';
    } else {
      const wKg = inputs.weightUnit === 'lb' ? lbToKg(weightNum) : weightNum;
      if (wKg < 20 || wKg > 500) errors.weight = 'Weight seems unrealistic for the selected unit';
    }
    if (!Number.isFinite(heightNum) || heightNum <= 0) {
      errors.height = 'Enter a valid height';
    } else {
      const hCm = inputs.heightUnit === 'ft' ? ftToCm(heightNum) : heightNum;
      if (hCm < 80 || hCm > 250) errors.height = 'Height seems unrealistic for the selected unit';
    }
    return errors;
  };

  const handleSave = async () => {
    if (saving || deleting) return;
    if (!currentUserId) {
      toast.error('Sign in to save calculations');
      return;
    }

    const errs = validateSaveInputs();
    const legacyErrs = validateClientInputs({ age: inputs.age, weight: inputs.weight, height: inputs.height });
    const merged = { ...errs };
    if (legacyErrs.age) merged.age = merged.age || legacyErrs.age;
    if (legacyErrs.weight) merged.weight = merged.weight || legacyErrs.weight;
    if (legacyErrs.height) merged.height = merged.height || legacyErrs.height;

    if (merged.age || merged.weight || merged.height) {
      setCalcErrors(merged);
      if (merged.age) ageRef.current?.focus();
      else if (merged.weight) weightRef.current?.focus();
      else heightRef.current?.focus();
      return;
    }
    setCalcErrors({ age: '', weight: '', height: '' });

    const normalizedName = entryName.replace(/\s+/g, ' ').trim() || null;
    const safeGoal = Object.prototype.hasOwnProperty.call(GOAL_PRESETS, inputs.goal)
      ? inputs.goal
      : 'maintain';
    const safeResults = {
      bmr: Math.max(0, Math.round(results.bmr)),
      tdee: Math.max(0, Math.round(results.tdee)),
      calories: Math.max(0, Math.round(results.calories)),
      macros: {
        protein: Math.max(0, Math.round(results.macros.protein)),
        carbs: Math.max(0, Math.round(results.macros.carbs)),
        fats: Math.max(0, Math.round(results.macros.fats)),
      },
    };

    setSaving(true);
    const currentFingerprint = buildInputFingerprint(inputs, entryName);
    const isUnchangedLoadedRecord = Boolean(
      loadedRecord && currentFingerprint === loadedRecord.fingerprint
    );
    const goalPayloadBase = {
      goalType: safeGoal,
      targetCalories: safeResults.calories,
      macroSplit: safeResults.macros,
      bmr: safeResults.bmr,
      tdee: safeResults.tdee,
      source: 'calculator',
    };

    const syncProfileGoal = async () => {
      if (isClientView) return;
      try {
        const isPersonalUnconfigured = !hasRealProfileStats && !entryName.trim();
        const payload = { goal: safeGoal };
        if (isPersonalUnconfigured) {
          const ageNum = Number(inputs.age);
          const weightNum = Number(inputs.weight);
          const heightNum = Number(inputs.height);
          if (inputs.gender === 'male' || inputs.gender === 'female') payload.gender = inputs.gender;
          if (Number.isFinite(ageNum) && ageNum > 0) payload.age = ageNum;
          if (Number.isFinite(weightNum) && weightNum > 0) {
            payload.weight = { value: weightNum, unit: inputs.weightUnit === 'lb' ? 'lb' : 'kg' };
          }
          if (Number.isFinite(heightNum) && heightNum > 0) {
            payload.height = { value: heightNum, unit: inputs.heightUnit === 'ft' ? 'ft' : 'cm' };
          }
          if (inputs.activityLevel && ACTIVITY_LEVELS.some((l) => l.value === inputs.activityLevel)) {
            payload.activityLevel = inputs.activityLevel;
          }
        }
        await updateUserClient(currentUserId, payload);
        const markAllowed = !entryName.trim() || hasRealProfileStats;
        if (markAllowed) await markStatsConfigured(currentUserId);
        if (isPersonalUnconfigured) {
          setProfileDoc((prev) => ({
            ...prev,
            statsConfigured: true,
            gender: payload.gender ?? prev?.gender,
            age: payload.age ?? prev?.age,
            weight: payload.weight ?? prev?.weight,
            height: payload.height ?? prev?.height,
            activityLevel: payload.activityLevel ?? prev?.activityLevel,
            goal: safeGoal,
          }));
        } else {
          setProfileDoc((prev) => (prev ? { ...prev, goal: safeGoal } : prev));
        }
      } catch {
        console.error('Failed to sync profile goal');
      }
    };

    try {
      if (isUnchangedLoadedRecord && alsoUpdateGoal) {
        await setUserGoal(currentUserId, {
          ...goalPayloadBase,
          sourceCalculationId: loadedRecord.id,
        });
        await syncProfileGoal();
        toast.success('Active Dashboard goal updated!');
        fetchActiveGoal();
        return;
      }

      if (isUnchangedLoadedRecord && !alsoUpdateGoal) {
        toast('Already saved in calculation history');
        return;
      }

      const savedCalcId = await saveCalculation({
        userId: currentUserId,
        name: normalizedName,
        age: inputs.age,
        gender: inputs.gender,
        weight: inputs.weight,
        weightUnit: inputs.weightUnit,
        height: inputs.height,
        heightUnit: inputs.heightUnit,
        activityLevel: inputs.activityLevel,
        inputSnapshot: {
          age: inputs.age,
          gender: inputs.gender,
          weight: inputs.weight,
          weightUnit: inputs.weightUnit,
          height: inputs.height,
          heightUnit: inputs.heightUnit,
          activityLevel: inputs.activityLevel,
          goal: safeGoal,
        },
        bmr: safeResults.bmr,
        tdee: safeResults.tdee,
        calories: safeResults.calories,
        macros: safeResults.macros,
        goal: safeGoal,
      });

      if (alsoUpdateGoal) {
        await setUserGoal(currentUserId, {
          ...goalPayloadBase,
          sourceCalculationId: savedCalcId || null,
        });
        await syncProfileGoal();
        toast.success('Calculation saved and Dashboard goal updated!');
        fetchActiveGoal();
      } else {
        toast.success('Calculation saved to history only');
      }
      setLoadedRecord({ id: savedCalcId || null, fingerprint: currentFingerprint });
      await fetchHistory();
    } catch {
      toast.error('Failed to save');
      console.error('Failed to save calculation');
    } finally {
      setSaving(false);
    }
  };

  const handleNumberInputFocus = (event) => {
    if (event.currentTarget.value === '0') {
      event.currentTarget.select();
    }
  };

  const handleNumberInputWheel = (event) => {
    event.currentTarget.blur();
  };

  const clearFieldError = (field) => {
    setCalcErrors((prev) => ({ ...prev, [field]: '' }));
  };

  const macroData = [
    { name: 'Protein', value: results.macros.protein },
    { name: 'Carbs', value: results.macros.carbs },
    { name: 'Fats', value: results.macros.fats },
  ];

  const macroColors =
    theme === 'dark'
      ? { protein: '#ef4444', carbs: '#818cf8', fats: '#f59e0b' }
      : { protein: '#dc2626', carbs: '#4f46e5', fats: '#d97706' };
  const chartColors = [macroColors.protein, macroColors.carbs, macroColors.fats];

  const tooltipCard =
    theme === 'dark'
      ? {
          backgroundColor: '#14141b',
          border: '1px solid rgba(255, 255, 255, 0.16)',
          borderRadius: 8,
          color: '#f8fafc',
        }
      : {
          backgroundColor: '#ffffff',
          border: '1px solid #cbd5e1',
          borderRadius: 8,
          color: '#0f172a',
        };
  const tooltipText = theme === 'dark' ? '#f8fafc' : '#0f172a';

  const macroCalories = {
    protein: results.macros.protein * 4,
    carbs: results.macros.carbs * 4,
    fats: results.macros.fats * 9,
  };
  const macroSum = macroCalories.protein + macroCalories.carbs + macroCalories.fats;
  const macroRoundingDiff = Math.round(macroSum - results.calories);

  const safeGoal = Object.prototype.hasOwnProperty.call(GOAL_PRESETS, inputs.goal)
    ? inputs.goal
    : 'maintain';
  const goalPreset = GOAL_PRESETS[safeGoal];
  const goalAdjustment = goalPreset.calorieAdjust;
  const goalAdjustmentLabel =
    goalAdjustment > 0
      ? `+${goalAdjustment} kcal/day surplus`
      : goalAdjustment < 0
        ? `${goalAdjustment} kcal/day deficit`
        : '0 kcal/day maintenance';

  const autoIdealPlan = calculateIdealWeightPlan({
    weightKg: results.weightKg,
    heightCm: results.heightCm,
    goal: safeGoal,
  });

  const autoTargetKg = autoIdealPlan?.targetWeight ?? null;
  const effectiveTargetKg = customTargetKg != null ? customTargetKg : autoTargetKg;
  const isCustomTarget = customTargetKg != null && autoTargetKg != null && Math.abs(customTargetKg - autoTargetKg) > 0.05;

  const idealPlan = useMemo(() => {
    if (!autoIdealPlan) return null;
    if (customTargetKg == null || autoTargetKg == null) return autoIdealPlan;

    const weightDeltaKg = customTargetKg - autoIdealPlan.targetWeight + autoIdealPlan.weightDeltaKg;
    const absoluteDeltaKg = Math.abs(weightDeltaKg);
    const weeklyRateKg = autoIdealPlan.weeklyRateKg;
    let weeksToTarget = null;
    let monthsToTarget = null;

    if (absoluteDeltaKg < 0.05) {
      weeksToTarget = 0;
      monthsToTarget = 0;
    } else if (weeklyRateKg > 0 && Math.sign(weightDeltaKg) === Math.sign(goalAdjustment)) {
      weeksToTarget = absoluteDeltaKg / weeklyRateKg;
      monthsToTarget = weeksToTarget / 4.345;
    }

    return {
      ...autoIdealPlan,
      targetWeight: customTargetKg,
      weightDeltaKg,
      weeksToTarget,
      monthsToTarget,
    };
  }, [autoIdealPlan, customTargetKg, autoTargetKg, goalAdjustment]);

  const idealTimelineText = (() => {
    if (!idealPlan) return 'Enter valid weight and height to generate an estimate.';

    if (idealPlan.weeksToTarget === 0) {
      return 'You are already at the selected goal target based on your current stats.';
    }

    if (idealPlan.weeksToTarget == null) {
      if (safeGoal === 'maintain') {
        return 'Maintenance keeps body weight stable. Choose cut or bulk to estimate movement to a new target.';
      }
      return 'Tip: Adjust Target Weight or switch goal direction to estimate a timeline.';
    }

    const roundedWeeks = Math.max(1, Math.ceil(idealPlan.weeksToTarget));
    const roundedMonths = idealPlan.monthsToTarget.toFixed(1);
    return `Estimated timeline: about ${roundedWeeks} weeks (~${roundedMonths} months).`;
  })();

  const estimatedTargetDate = (() => {
    if (!idealPlan || idealPlan.weeksToTarget == null || idealPlan.weeksToTarget <= 0) return '';
    const targetDate = new Date();
    targetDate.setDate(targetDate.getDate() + Math.ceil(idealPlan.weeksToTarget * 7));
    return targetDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  })();

  const targetDisplayUnit = inputs.weightUnit;
  const kgToDisplay = (kg) => (targetDisplayUnit === 'lb' ? kgToLb(kg) : kg);
  const displayToKg = (value) => (targetDisplayUnit === 'lb' ? lbToKg(value) : value);
  const formattedTargetValue =
    effectiveTargetKg != null
      ? String(Number(kgToDisplay(effectiveTargetKg).toFixed(1)))
      : '';
  const targetInputValue = targetWeightDraft ?? formattedTargetValue;

  const handleTargetWeightChange = (rawValue) => {
    setTargetWeightDraft(rawValue);

    const trimmed = rawValue.trim();
    if (trimmed === '') {
      setTargetWeightError('');
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setTargetWeightError('Enter a valid target weight');
      return;
    }
    const kg = displayToKg(parsed);
    if (kg < 20 || kg > 500) {
      setTargetWeightError('Target weight seems unrealistic for the selected unit');
      return;
    }
    setTargetWeightError('');
    setCustomTargetKg(Math.round(kg * 10) / 10);
  };

  const handleTargetWeightBlur = () => {
    setTargetWeightDraft(null);
    setTargetWeightError('');
  };

  const handleResetTargetWeight = () => {
    setCustomTargetKg(null);
    setTargetWeightDraft(null);
    setTargetWeightError('');
  };

  const filteredHistory = useMemo(() => {
    const term = historySearch.trim().toLowerCase();
    return history.filter((record) => {
      const recordGoal = record.goal || record.inputSnapshot?.goal || '';
      if (goalFilter !== 'all' && recordGoal !== goalFilter) return false;
      if (!term) return true;
      const name = String(record.name || '').toLowerCase();
      const dateLabel = formatDate(record.createdAt).toLowerCase();
      const rawDate = String(record.createdAt || '').toLowerCase();
      return name.includes(term) || dateLabel.includes(term) || rawDate.includes(term);
    });
  }, [history, goalFilter, historySearch]);

  const totalHistoryPages = Math.max(1, Math.ceil(filteredHistory.length / HISTORY_PAGE_SIZE));
  useEffect(() => {
    if (historyPage > totalHistoryPages) setHistoryPage(totalHistoryPages);
  }, [historyPage, totalHistoryPages]);

  const isHistoryFiltered = goalFilter !== 'all' || historySearch.trim() !== '';
  const historyStart = filteredHistory.length === 0 ? 0 : (historyPage - 1) * HISTORY_PAGE_SIZE + 1;
  const historyEnd = Math.min(historyPage * HISTORY_PAGE_SIZE, filteredHistory.length);
  const historyRangeLabel = !isHistoryFiltered
    ? filteredHistory.length === 0
      ? 'Showing 0 saved calculations'
      : `Showing ${historyStart}–${historyEnd} of ${filteredHistory.length} saved ${
          filteredHistory.length === 1 ? 'calculation' : 'calculations'
        }${filteredHistory.length >= HISTORY_FETCH_LIMIT ? ' (latest 30)' : ''}`
    : filteredHistory.length === 0
      ? `Showing 0 matching calculations (${history.length} saved)`
      : `Showing ${historyStart}–${historyEnd} of ${filteredHistory.length} matching (${history.length} saved)`;

  const paginatedHistory = useMemo(
    () =>
      filteredHistory.slice(
        (historyPage - 1) * HISTORY_PAGE_SIZE,
        historyPage * HISTORY_PAGE_SIZE
      ),
    [filteredHistory, historyPage]
  );

  const activeGoalType = activeGoal?.goalType || null;
  const activeGoalCalories = Number(activeGoal?.targetCalories) || null;

  const activeCalculationId = useMemo(() => {
    if (!activeGoal || !history.length) return null;
    const activeSourceId = activeGoal.sourceCalculationId;
    if (activeSourceId && history.some((row) => row.id === activeSourceId)) {
      return activeSourceId;
    }
    const match = history.find((row) => {
      const rowGoal = row.goal || row.inputSnapshot?.goal || '';
      return rowGoal === activeGoalType && Number(row.calories) === activeGoalCalories;
    });
    return match ? match.id : null;
  }, [activeGoal, activeGoalType, activeGoalCalories, history]);

  const handleSetActiveGoalFromHistory = async (record) => {
    if (!currentUserId || !record?.id) return;
    const recordGoal = record.goal || record.inputSnapshot?.goal || safeGoal;
    const validGoal = Object.prototype.hasOwnProperty.call(GOAL_PRESETS, recordGoal) ? recordGoal : 'maintain';
    if (record.id === activeCalculationId) {
      toast('This calculation is already your active Dashboard goal');
      return;
    }
    try {
      await setUserGoal(currentUserId, {
        goalType: validGoal,
        targetCalories: Math.max(0, Math.round(Number(record.calories) || 0)),
        macroSplit: {
          protein: Math.max(0, Math.round(Number(record.macros?.protein) || 0)),
          carbs: Math.max(0, Math.round(Number(record.macros?.carbs) || 0)),
          fats: Math.max(0, Math.round(Number(record.macros?.fats) || 0)),
        },
        bmr: Math.max(0, Math.round(Number(record.bmr) || 0)),
        tdee: Math.max(0, Math.round(Number(record.tdee) || 0)),
        source: 'calculator',
        sourceCalculationId: record.id,
      });
      if (!isClientView) {
        try {
          await updateUserClient(currentUserId, { goal: validGoal });
          await markStatsConfigured(currentUserId);
        } catch {
          console.error('Failed to sync profile goal');
        }
      }
      toast.success('Dashboard goal updated');
      fetchActiveGoal();
    } catch {
      console.error('Failed to set active dashboard goal');
      toast.error('Failed to update Dashboard goal');
    }
  };

  useEffect(() => {
    setAlsoUpdateGoal(!entryName.trim());
  }, [entryName]);

  const currentFingerprint = buildInputFingerprint(inputs, entryName);
  const isUnchangedLoadedRecord = Boolean(
    loadedRecord && currentFingerprint === loadedRecord.fingerprint
  );
  const saveButtonLabel = saving
    ? 'Saving…'
    : isUnchangedLoadedRecord && alsoUpdateGoal
      ? 'Set Loaded as Dashboard Goal'
      : isUnchangedLoadedRecord && !alsoUpdateGoal
        ? 'Already Saved'
        : alsoUpdateGoal
          ? 'Save & Update Dashboard Goal'
          : 'Save to History Only';

  const weightUnitHint =
    Number.isFinite(Number(inputs.weight)) && Number(inputs.weight) > 0
      ? inputs.weightUnit === 'kg'
        ? `≈ ${kgToLb(Number(inputs.weight)).toFixed(1)} lb`
        : `≈ ${lbToKg(Number(inputs.weight)).toFixed(1)} kg`
      : '';
  const convertedHeightFt = cmToFt(Number(inputs.height) || 0);
  const heightUnitHint =
    Number.isFinite(Number(inputs.height)) && Number(inputs.height) > 0
      ? inputs.heightUnit === 'cm'
        ? `≈ ${Math.floor(convertedHeightFt)}' ${((convertedHeightFt % 1) * 12).toFixed(1)}"`
        : `≈ ${ftToCm(Number(inputs.height)).toFixed(1)} cm`
      : '';

  const bmi = results.heightCm > 0 ? results.weightKg / ((results.heightCm / 100) ** 2) : null;

  const bmiStatus = (() => {
    if (!bmi || !Number.isFinite(bmi)) return 'N/A';
    if (bmi < 18.5) return 'Underweight';
    if (bmi < 25) return 'Healthy';
    if (bmi < 30) return 'Overweight';
    return 'Obesity';
  })();

  const bmiStatusClass = (() => {
    if (!bmi || !Number.isFinite(bmi)) return 'text-text-muted bg-surface-muted border border-border-subtle';
    if (bmi < 18.5) return 'text-warning bg-warning-subtle border border-warning-border';
    if (bmi < 25) return 'text-success bg-success-subtle border border-success-border';
    if (bmi < 30) return 'text-warning bg-warning-subtle border border-warning-border';
    return 'text-danger bg-danger-subtle border border-danger-border';
  })();

  const dailyDirectionLabel =
    results.surplus > 0 ? 'Surplus mode' : results.surplus < 0 ? 'Deficit mode' : 'Maintenance mode';

  const coerceNumber = (value, fallback) => {
    const next = Number(value);
    return Number.isFinite(next) ? next : fallback;
  };

  const handleLoadHistoryRecord = (record) => {
    const snapshot = record.inputSnapshot || {};
    const nextInputs = {
      age: coerceNumber(snapshot.age ?? record.age, inputs.age),
      gender: snapshot.gender || record.gender || inputs.gender,
      weight: coerceNumber(snapshot.weight ?? record.weight, inputs.weight),
      weightUnit: snapshot.weightUnit || record.weightUnit || inputs.weightUnit,
      height: coerceNumber(snapshot.height ?? record.height, inputs.height),
      heightUnit: snapshot.heightUnit || record.heightUnit || inputs.heightUnit,
      activityLevel: snapshot.activityLevel || record.activityLevel || inputs.activityLevel,
      goal: snapshot.goal || record.goal || inputs.goal,
    };
    const nextName = (record.name || '').trim();

    setAllInputs(nextInputs);
    setLoadedRecord({ id: record.id, fingerprint: buildInputFingerprint(nextInputs, nextName) });
    setAlsoUpdateGoal(false);
    setCustomTargetKg(null);
    setTargetWeightDraft(null);
    setTargetWeightError('');
    setEntryName(nextName);
    toast.success('Calculation loaded for editing');
  };

  const handleLoadProfile = () => {
    if (!hasRealProfileStats || !profileDoc) return;
    const unitWeight = profileDoc?.weight?.unit === 'lb' ? 'lb' : 'kg';
    const unitHeight = profileDoc?.height?.unit === 'ft' ? 'ft' : 'cm';
    const activityValid =
      profileDoc?.activityLevel && ACTIVITY_LEVELS.some((l) => l.value === profileDoc.activityLevel)
        ? profileDoc.activityLevel
        : 'moderate';
    const goalValid =
      profileDoc?.goal && Object.prototype.hasOwnProperty.call(GOAL_PRESETS, profileDoc.goal)
        ? profileDoc.goal
        : 'maintain';
    setAllInputs({
      gender: profileDoc?.gender === 'male' || profileDoc?.gender === 'female' ? profileDoc.gender : 'male',
      age: Number(profileDoc?.age) > 0 ? Number(profileDoc.age) : 25,
      weight: Number(profileDoc?.weight?.value) > 0 ? Number(profileDoc.weight.value) : 70,
      weightUnit: unitWeight,
      height: Number(profileDoc?.height?.value) > 0 ? Number(profileDoc.height.value) : 170,
      heightUnit: unitHeight,
      activityLevel: activityValid,
      goal: goalValid,
    });
    setLoadedRecord(null);
    toast.success('Loaded your saved profile stats');
  };

  const handleDeleteClick = (record) => {
    setDeleteModal({
      open: true,
      calcId: record.id,
      calcName: record.name || GOAL_PRESETS[record.goal]?.label || 'this calculation',
    });
  };

  const handleDeleteCancel = () => {
    if (deleting) return;
    setDeleteModal({ open: false, calcId: null, calcName: '' });
  };

  const handleDeleteConfirm = async () => {
    if (!deleteModal.calcId) return;

    setDeleting(true);
    try {
      await deleteCalculation(deleteModal.calcId);
      toast.success('Calculation deleted!');
      setDeleteModal({ open: false, calcId: null, calcName: '' });
      await fetchHistory();
    } catch {
      toast.error('Failed to delete calculation');
      console.error('Failed to delete calculation');
    } finally {
      setDeleting(false);
    }
  };

  const inputClass =
    'w-full px-4 py-3 rounded-lg bg-surface border border-border-default text-text-primary focus:outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/15 placeholder:text-text-muted';

  const shouldReduce = useReducedMotion();
  const fadeIn = (delay = 0) =>
    shouldReduce
      ? {}
      : {
          initial: { opacity: 0, y: 12 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.35, delay },
        };

  return (
    <div className="space-y-8">
      <Motion.div {...fadeIn(0)}>
        <div>
          <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-accent">
            <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
            Nutrition & Targets
          </p>
          <h1 className="mt-1 text-2xl font-bold text-text-primary">Fitness Calculator</h1>
          <p className="text-text-secondary text-sm mt-1">Adjust inputs and results update instantly</p>
        </div>
      </Motion.div>

      <div className="grid lg:grid-cols-2 gap-8">
        <Motion.div {...fadeIn(0.05)} className="space-y-6 self-start">
          <div className="bg-surface rounded-2xl border border-border-subtle p-6 shadow-sm space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold text-text-primary">Your Details</h2>
              {hasRealProfileStats ? (
                <button
                  type="button"
                  onClick={handleLoadProfile}
                  className="border border-border-default bg-surface-muted px-2.5 py-1 text-xs font-medium text-text-secondary transition-colors rounded-lg hover:border-accent hover:text-accent"
                >
                  Load from Profile
                </button>
              ) : null}
            </div>
            {!isClientView && !hasRealProfileStats ? (
              <div className="flex items-start gap-2 rounded-xl border border-border-subtle bg-surface-muted px-3 py-2 text-xs text-text-secondary">
                <Info size={14} className="shrink-0 mt-0.5 text-accent" aria-hidden="true" />
                <span>
                  Previewing sample stats — enter your own numbers and save to update your Dashboard and Profile.
                </span>
              </div>
            ) : null}

            <form
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                handleSave();
              }}
              className="space-y-5"
            >
            <div>
              <label className="block text-sm text-text-secondary mb-1" htmlFor="calc-gender">Gender</label>
              <div className="flex gap-2 p-1 rounded-xl border border-border-subtle bg-surface-muted" role="group" aria-label="Gender">
                {['male', 'female'].map((g) => (
                  <button
                    key={g}
                    type="button"
                    aria-pressed={inputs.gender === g}
                    onClick={() => updateInput('gender', g)}
                    className={`flex-1 py-2 rounded-lg text-sm font-medium transition-colors ${
                      inputs.gender === g
                        ? 'bg-red-600 text-white shadow-sm'
                        : 'text-text-secondary hover:text-text-primary'
                    }`}
                  >
                    {g.charAt(0).toUpperCase() + g.slice(1)}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-sm text-text-secondary mb-1" htmlFor="calc-name">Name (Optional)</label>
                {entryName.length >= NAME_COUNTER_SHOW ? (
                  <span
                    className={`tabular-nums text-[11px] ${entryName.length === NAME_LIMIT_MAX ? 'text-danger' : 'text-text-muted'}`}
                  >
                    {entryName.length} / {NAME_LIMIT_MAX}
                  </span>
                ) : null}
              </div>
              <input
                id="calc-name"
                type="text"
                maxLength={NAME_LIMIT_MAX}
                autoComplete="name"
                value={entryName}
                onChange={(e) => setEntryName(stripControlChars(e.target.value).slice(0, NAME_LIMIT_MAX))}
                className={inputClass}
                placeholder="Name"
              />
            </div>

            <div>
              <label className="block text-sm text-text-secondary mb-1" htmlFor="calc-age">Age</label>
              <input
                id="calc-age"
                ref={ageRef}
                type="number"
                inputMode="numeric"
                value={inputs.age}
                onChange={(e) => {
                  const raw = e.target.value;
                  updateInput('age', raw === '' ? '' : Number(raw));
                  clearFieldError('age');
                }}
                onFocus={handleNumberInputFocus}
                onWheel={handleNumberInputWheel}
                min={10}
                max={120}
                aria-invalid={Boolean(calcErrors.age)}
                aria-describedby={calcErrors.age ? 'calc-age-error' : undefined}
                className={inputClass}
              />
              {calcErrors.age ? (
                <p id="calc-age-error" role="alert" className="mt-1.5 text-xs text-danger">{calcErrors.age}</p>
              ) : null}
            </div>

            <div>
              <label className="block text-sm text-text-secondary mb-1" htmlFor="calc-weight">Weight</label>
              <div className="flex gap-2">
                <input
                  id="calc-weight"
                  ref={weightRef}
                  type="number"
                  inputMode="decimal"
                  value={inputs.weight}
                  onChange={(e) => {
                    const raw = e.target.value;
                    updateInput('weight', raw === '' ? '' : Number(raw));
                    clearFieldError('weight');
                  }}
                  onFocus={handleNumberInputFocus}
                  onWheel={handleNumberInputWheel}
                  min={1}
                  step="0.1"
                  aria-invalid={Boolean(calcErrors.weight)}
                  aria-describedby={calcErrors.weight ? 'calc-weight-error' : undefined}
                  className={`${inputClass} flex-1`}
                />
                <div className="flex rounded-lg border border-border-subtle bg-surface-muted p-1">
                  {UNITS.weight.map((u) => (
                    <button
                      key={u}
                      type="button"
                      aria-pressed={inputs.weightUnit === u}
                      onClick={() => handleUnitSwitch('weight', u)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                        inputs.weightUnit === u
                          ? 'bg-red-600 text-white shadow-sm'
                          : 'text-text-secondary hover:text-text-primary'
                      }`}
                    >
                      {u}
                    </button>
                  ))}
                </div>
              </div>
              {weightUnitHint ? (
                <p className="mt-1 text-[11px] text-text-muted tabular-nums">Converted: {weightUnitHint}</p>
              ) : null}
              {calcErrors.weight ? (
                <p id="calc-weight-error" role="alert" className="mt-1.5 text-xs text-danger">{calcErrors.weight}</p>
              ) : null}
            </div>

            <div>
              <label className="block text-sm text-text-secondary mb-1" htmlFor="calc-height">Height</label>
              <div className="flex gap-2">
                <input
                  id="calc-height"
                  ref={heightRef}
                  type="number"
                  inputMode="decimal"
                  value={inputs.height}
                  onChange={(e) => {
                    const raw = e.target.value;
                    updateInput('height', raw === '' ? '' : Number(raw));
                    clearFieldError('height');
                  }}
                  onFocus={handleNumberInputFocus}
                  onWheel={handleNumberInputWheel}
                  min={1}
                  step="0.1"
                  aria-invalid={Boolean(calcErrors.height)}
                  aria-describedby={calcErrors.height ? 'calc-height-error' : undefined}
                  className={`${inputClass} flex-1`}
                />
                <div className="flex rounded-lg border border-border-subtle bg-surface-muted p-1">
                  {UNITS.height.map((u) => (
                    <button
                      key={u}
                      type="button"
                      aria-pressed={inputs.heightUnit === u}
                      onClick={() => handleUnitSwitch('height', u)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                        inputs.heightUnit === u
                          ? 'bg-red-600 text-white shadow-sm'
                          : 'text-text-secondary hover:text-text-primary'
                      }`}
                    >
                      {u}
                    </button>
                  ))}
                </div>
              </div>
              {heightUnitHint ? (
                <p className="mt-1 text-[11px] text-text-muted tabular-nums">Converted: {heightUnitHint}</p>
              ) : null}
              {calcErrors.height ? (
                <p id="calc-height-error" role="alert" className="mt-1.5 text-xs text-danger">{calcErrors.height}</p>
              ) : null}
            </div>

            <div>
              <label className="block text-sm text-text-secondary mb-1" htmlFor="calc-activity">
                <span className="inline-flex items-center gap-1.5">Activity Level <HelpTip term="activityLevel" /></span>
              </label>
              <select
                id="calc-activity"
                value={inputs.activityLevel}
                onChange={(e) => updateInput('activityLevel', e.target.value)}
                className={inputClass}
              >
                {ACTIVITY_LEVELS.map((l) => (
                  <option key={l.value} value={l.value}>
                    {l.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm text-text-secondary mb-1">
                <span className="inline-flex items-center gap-1.5">Fitness Goal <HelpTip term="dailyTarget" /></span>
              </label>
              <div className="grid grid-cols-2 gap-2" role="group" aria-label="Fitness Goal">
                {Object.entries(GOAL_PRESETS).map(([key, g]) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={inputs.goal === key}
                    onClick={() => updateInput('goal', key)}
                    className={`flex-1 py-2 rounded-lg text-sm font-medium transition-colors border ${
                      inputs.goal === key
                        ? 'bg-red-600 text-white shadow-sm border-red-600'
                        : 'border-border-subtle text-text-secondary hover:border-accent hover:text-text-primary'
                    }`}
                  >
                    {g.label}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-start gap-2.5 rounded-xl border border-border-subtle bg-surface-subtle p-3 text-xs text-text-secondary cursor-pointer transition-colors hover:border-border-default hover:bg-surface-muted">
              <input
                type="checkbox"
                checked={alsoUpdateGoal}
                onChange={(e) => {
                                setAlsoUpdateGoal(e.target.checked);
                }}
                className="mt-0.5 h-4 w-4 rounded border-border-default text-accent focus:ring-accent"
              />
              <span>
                <span className="block font-semibold text-text-primary">Also update my active Dashboard goal</span>
                <span className="block text-[11px] text-text-muted mt-0.5">
                  Updates your Dashboard &amp; Nutrition targets (and syncs your Profile goal).
                </span>
                {entryName.trim() ? (
                  <span className="block text-[11px] text-text-muted mt-0.5">
                    Named calculations default to history-only so guest or client entries don&apos;t overwrite your goal.
                  </span>
                ) : null}
              </span>
            </label>

            <button
              type="submit"
              disabled={saving || (isUnchangedLoadedRecord && !alsoUpdateGoal)}
              className="w-full py-3 rounded-xl bg-red-600 hover:bg-red-500 text-white font-semibold transition-colors shadow-sm shadow-red-600/20 disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {saveButtonLabel}
            </button>
            </form>

            <div className="rounded-xl bg-surface-muted border border-border-subtle p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[11px] font-semibold uppercase tracking-[0.2em] text-accent">Session Snapshot</h3>
                <span className="inline-flex items-center gap-1.5 text-xs text-text-secondary">
                  <span className="h-1.5 w-1.5 rounded-full bg-success animate-pulse" aria-hidden="true" />
                  Live status
                </span>
              </div>

              <div className="grid sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-border-subtle">
                <div className="py-2 sm:py-0 sm:px-3 first:pl-0 last:pr-0">
                  <p className="text-[11px] text-text-muted">Current BMI</p>
                  <p className="text-sm font-bold tabular-nums text-text-primary">{bmi ? bmi.toFixed(1) : '—'}</p>
                </div>
                <div className="py-2 sm:py-0 sm:px-3">
                  <p className="text-[11px] text-text-muted">BMI Status</p>
                  <p className={`mt-0.5 inline-flex rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${bmiStatusClass}`}>
                    {bmiStatus}
                  </p>
                </div>
                <div className="py-2 sm:py-0 sm:px-3 last:pr-0">
                  <p className="text-[11px] text-text-muted">Goal Pace</p>
                  <p className="text-sm font-bold tabular-nums text-text-primary">
                    {idealPlan?.weeklyRateKg > 0 ? `${idealPlan.weeklyRateKg.toFixed(2)} kg/wk` : 'Steady'}
                  </p>
                </div>
              </div>

              <p className="text-xs text-text-secondary tabular-nums">
                {dailyDirectionLabel} with {results.surplus > 0 ? '+' : ''}{results.surplus} kcal/day from maintenance.
              </p>

              <p className="text-[11px] text-text-muted">
                BMI is a general estimate and does not distinguish muscle from fat.
              </p>
            </div>
          </div>
        </Motion.div>

        <div className="space-y-6">
          <Motion.div {...fadeIn(0.1)}>
            <div className="bg-surface rounded-2xl border border-border-subtle p-6 shadow-sm">
              <h2 className="text-lg font-semibold text-text-primary mb-4">Results</h2>
              <div className="grid grid-cols-2 gap-4">
                <div className="bg-surface-muted rounded-xl p-4 border border-border-subtle">
                  <p className="text-text-muted text-xs mb-1">BMR</p>
                  <p className="text-xl font-bold tabular-nums text-text-primary">{formatNumber(results.bmr)} <span className="text-xs text-text-muted">kcal</span></p>
                </div>
                <div className="bg-surface-muted rounded-xl p-4 border border-border-subtle">
                  <p className="text-text-muted text-xs mb-1">TDEE</p>
                  <p className="text-xl font-bold tabular-nums text-text-primary">{formatNumber(results.tdee)} <span className="text-xs text-text-muted">kcal</span></p>
                </div>
                <div className="relative overflow-hidden rounded-xl border border-red-500/30 bg-surface-muted p-4">
                  <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-red-600" />
                  <p className="text-text-muted text-xs mb-1">Daily Target</p>
                  <p className="text-xl font-bold tabular-nums text-text-primary">{formatNumber(results.calories)} <span className="text-xs text-text-muted">kcal</span></p>
                </div>
                <div className="bg-surface-muted rounded-xl p-4 border border-border-subtle">
                  <p className="text-text-muted text-xs mb-1">Surplus / Deficit</p>
                  <p className={`text-xl font-bold tabular-nums ${results.surplus >= 0 ? 'text-text-primary' : 'text-danger'}`}>
                    {results.surplus >= 0 ? '+' : ''}{results.surplus} <span className="text-xs text-text-muted">kcal</span>
                  </p>
                </div>
              </div>
            </div>
          </Motion.div>

          <Motion.div {...fadeIn(0.15)}>
            <div className="bg-surface rounded-2xl border border-border-subtle p-6 shadow-sm">
              <h2 className="text-lg font-semibold text-text-primary mb-2">Ideal Weight & Timeline</h2>
              <p className="text-sm text-text-secondary mb-4">
                Based on healthy BMI range (18.5-24.9) and your selected goal strategy.
              </p>

              {idealPlan ? (
                <>
                  <div className="grid sm:grid-cols-3 gap-3">
                    <div className="bg-surface-muted rounded-xl p-4 border border-border-subtle min-w-0">
                      <p className="text-text-muted text-xs mb-1">Ideal Weight Range</p>
                      <p className="text-base font-bold tabular-nums text-text-primary">
                        {kgToDisplay(idealPlan.minIdealWeight).toFixed(1)}–{kgToDisplay(idealPlan.maxIdealWeight).toFixed(1)} {targetDisplayUnit}
                      </p>
                      <p className="text-[11px] text-text-muted tabular-nums mt-0.5">
                        {idealPlan.minIdealWeight.toFixed(1)}–{idealPlan.maxIdealWeight.toFixed(1)} kg
                      </p>
                    </div>

                    <div className="bg-surface-muted rounded-xl p-4 border border-border-subtle min-w-0">
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <label htmlFor="calc-target-weight" className="text-text-muted text-xs">
                          Goal Target Weight
                        </label>
                        {isCustomTarget ? (
                          <button
                            type="button"
                            onClick={handleResetTargetWeight}
                            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-accent transition-colors hover:bg-accent-subtle"
                          >
                            <RotateCcw size={10} aria-hidden="true" />
                            Reset
                          </button>
                        ) : null}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <input
                          id="calc-target-weight"
                          type="number"
                          inputMode="decimal"
                          step="0.1"
                          min="1"
                          value={targetInputValue}
                          onChange={(e) => handleTargetWeightChange(e.target.value)}
                          onBlur={handleTargetWeightBlur}
                          aria-invalid={Boolean(targetWeightError)}
                          aria-describedby={targetWeightError ? 'calc-target-weight-error' : undefined}
                          className="w-full min-w-0 rounded-lg border border-border-default bg-surface px-2.5 py-1.5 text-base font-bold tabular-nums text-text-primary focus:outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/15"
                        />
                        <span className="shrink-0 text-xs font-semibold text-text-muted">{targetDisplayUnit}</span>
                      </div>
                      {targetWeightError ? (
                        <p id="calc-target-weight-error" role="alert" className="mt-1 text-[11px] text-danger">
                          {targetWeightError}
                        </p>
                      ) : isCustomTarget ? (
                        <p className="text-[11px] text-text-muted mt-1">Custom target</p>
                      ) : (
                        <p className="text-[11px] text-text-muted mt-1">Auto-suggested</p>
                      )}
                    </div>

                    <div className="bg-surface-muted rounded-xl p-4 border border-border-subtle min-w-0">
                      <p className="text-text-muted text-xs mb-1">Change Needed</p>
                      <p className={`text-base font-bold tabular-nums ${idealPlan.weightDeltaKg >= 0 ? 'text-text-primary' : 'text-danger'}`}>
                        {idealPlan.weightDeltaKg >= 0 ? '+' : ''}{idealPlan.weightDeltaKg.toFixed(1)} kg
                      </p>
                      <p className="text-[11px] text-text-muted tabular-nums mt-0.5">
                        {idealPlan.weightDeltaKg >= 0 ? '+' : ''}{kgToDisplay(idealPlan.weightDeltaKg).toFixed(1)} {targetDisplayUnit}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 rounded-xl bg-surface-muted p-4 pl-4 border-l-2 border-accent space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-accent">{goalPreset.label}</p>
                      <span className="inline-flex items-center rounded-full border border-border-subtle bg-surface px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-text-secondary">
                        {goalAdjustmentLabel}
                      </span>
                    </div>
                    <p className="text-xs text-text-secondary tabular-nums">
                      Calorie strategy: {goalAdjustment > 0 ? '+' : ''}{goalAdjustment} kcal/day
                      {idealPlan.weeklyRateKg > 0 ? ` | Estimated pace: ${idealPlan.weeklyRateKg.toFixed(2)} kg/week` : ''}
                    </p>
                    <p className="text-sm text-text-secondary">{idealTimelineText}</p>
                    {estimatedTargetDate ? (
                      <p className="text-xs font-semibold text-text-primary tabular-nums">
                        Estimated target date: {estimatedTargetDate}
                      </p>
                    ) : null}
                  </div>

                  {idealPlan.weeksToTarget == null && idealPlan.weeksToTarget !== 0 ? (
                    <div className="mt-3 rounded-xl border border-amber-500/35 bg-[rgba(245,158,11,0.1)] p-3 flex items-start gap-2 text-xs text-amber-500">
                      <Target size={14} className="shrink-0 mt-0.5" aria-hidden="true" />
                      <p>Tip: Adjust Target Weight or switch goal direction to estimate a timeline.</p>
                    </div>
                  ) : null}
                </>
              ) : (
                <div className="rounded-xl bg-surface-muted border border-border-subtle p-4">
                  <p className="text-sm text-text-secondary">{idealTimelineText}</p>
                </div>
              )}
            </div>
          </Motion.div>

          <Motion.div {...fadeIn(0.2)}>
            <div className="min-w-0 bg-surface rounded-2xl border border-border-subtle p-6 shadow-sm">
              <h2 className="text-lg font-semibold text-text-primary mb-2 flex items-center gap-2">Macronutrient Breakdown <HelpTip term="macroSplit" /></h2>
              <div className="relative h-56 min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={macroData}
                      cx="50%"
                      cy="50%"
                      innerRadius="64%"
                      outerRadius="86%"
                      paddingAngle={3}
                      cornerRadius={6}
                      stroke={theme === 'dark' ? '#0d0d12' : '#ffffff'}
                      strokeWidth={2}
                      dataKey="value"
                    >
                      {macroData.map((_, i) => (
                        <Cell key={i} fill={chartColors[i]} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(v) => `${v}g`}
                      contentStyle={tooltipCard}
                      itemStyle={{ color: tooltipText }}
                      labelStyle={{ color: tooltipText }}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <p className="text-2xl font-black tabular-nums text-text-primary">{formatNumber(results.calories)}</p>
                  <p className="text-xs text-text-muted tabular-nums">kcal / day</p>
                </div>
              </div>
              <div className="mt-4 space-y-4">
                {[
                  { label: 'Protein', grams: results.macros.protein, cal: macroCalories.protein, key: 'protein' },
                  { label: 'Carbs', grams: results.macros.carbs, cal: macroCalories.carbs, key: 'carbs' },
                  { label: 'Fats', grams: results.macros.fats, cal: macroCalories.fats, key: 'fats' },
                ].map((m) => {
                  const pct = results.calories > 0 ? Math.round((m.cal / results.calories) * 100) : 0;
                  const gPerKg = results.weightKg > 0 ? (m.grams / results.weightKg).toFixed(2) : '—';
                  return (
                    <div key={m.label} className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
                        <span className="inline-flex items-center gap-2 font-semibold text-text-secondary">
                          <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: macroColors[m.key] }} aria-hidden="true" />
                          {m.label}
                        </span>
                        <span className="tabular-nums text-text-muted text-right">
                          <span className="font-semibold text-text-primary">{m.grams}g</span>
                          <span> · {gPerKg} g/kg · {formatNumber(m.cal)} kcal ({pct}%)</span>
                        </span>
                      </div>
                      <div className="h-2 rounded-full overflow-hidden bg-surface-muted">
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{ width: `${Math.max(0, Math.min(100, pct))}%`, backgroundColor: macroColors[m.key] }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="mt-4 pt-3 border-t border-border-subtle text-[11px] text-text-muted tabular-nums">
                Total from macros: {formatNumber(macroSum)} kcal
                {Math.abs(macroRoundingDiff) > 0
                  ? ` · Rounded to nearest gram (${formatNumber(Math.abs(macroRoundingDiff))} kcal vs. target)`
                  : ''}
              </div>
            </div>
          </Motion.div>
        </div>
      </div>

      <Motion.div {...fadeIn(0.25)}>
        <div className="bg-surface rounded-2xl border border-border-subtle p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h2 className="text-lg font-semibold text-text-primary">Calculation History</h2>
            <span className="inline-flex rounded-full bg-surface-muted px-2.5 py-0.5 text-xs font-medium tabular-nums text-text-secondary border border-border-subtle">
              {history.length} saved
            </span>
          </div>

          {!historyLoading && history.length > 0 ? (
            <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div className="flex flex-wrap items-center gap-1.5">
                {HISTORY_GOAL_FILTERS.map((filter) => (
                  <button
                    key={filter.value}
                    type="button"
                    aria-pressed={goalFilter === filter.value}
                    onClick={() => {
                      setGoalFilter(filter.value);
                      setHistoryPage(1);
                    }}
                    className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                      goalFilter === filter.value
                        ? 'border-red-500/50 bg-accent-subtle text-accent'
                        : 'border-border-subtle bg-surface-muted text-text-secondary hover:border-border-default hover:text-text-primary'
                    }`}
                  >
                    {filter.label}
                  </button>
                ))}
              </div>

              <div className="relative w-full md:w-64">
                <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" aria-hidden="true" />
                <input
                  type="text"
                  value={historySearch}
                  maxLength={60}
                  onChange={(e) => {
                    setHistorySearch(e.target.value);
                    setHistoryPage(1);
                  }}
                  placeholder="Search by name or date"
                  aria-label="Search calculation history"
                  className="w-full rounded-xl border border-border-default bg-surface py-2 pl-9 pr-8 text-xs text-text-primary placeholder:text-text-muted focus:outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/15"
                />
                {historySearch ? (
                  <button
                    type="button"
                    onClick={() => {
                      setHistorySearch('');
                      setHistoryPage(1);
                    }}
                    aria-label="Clear history search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-text-muted transition-colors hover:bg-surface-muted hover:text-text-primary"
                  >
                    <X size={12} aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}

          {historyLoading ? (
            <div className="flex items-center justify-center h-28">
              <div className="animate-spin rounded-full h-8 w-8 border-2 border-accent border-t-transparent" />
            </div>
          ) : history.length === 0 ? (
            <div className="space-y-2">
              <p className="text-sm text-text-secondary">No saved calculations yet. Save one from the form above.</p>
              <p className="text-xs text-text-muted tabular-nums">{historyRangeLabel}</p>
            </div>
          ) : filteredHistory.length === 0 ? (
            <div className="space-y-2">
              <p className="text-sm text-text-secondary">No calculations match your filters.</p>
              <p className="text-xs text-text-muted tabular-nums">{historyRangeLabel}</p>
            </div>
          ) : (
            <>
              {/* Mobile Cards */}
              <div className="space-y-3 md:hidden">
                {paginatedHistory.map((h) => {
                  const hGoal = h.goal || h.inputSnapshot?.goal || '';
                  const isActiveGoalRow = h.id === activeCalculationId;
                  return (
                    <div
                      key={h.id}
                      className={`min-w-0 rounded-xl border p-4 space-y-3 overflow-hidden ${
                        isActiveGoalRow
                          ? 'border-accent/40 bg-accent-subtle/30'
                          : 'border-border-subtle bg-surface-muted/40'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-text-primary break-words [overflow-wrap:anywhere]">
                            {h.name?.trim() || 'Unnamed calculation'}
                          </p>
                          <p className="text-[11px] text-text-muted tabular-nums mt-0.5">{formatDate(h.createdAt)}</p>
                        </div>
                        <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
                          {isActiveGoalRow ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-accent/30 bg-accent-subtle px-2 py-0.5 text-[10px] font-semibold text-accent">
                              <CheckCircle2 size={10} aria-hidden="true" />
                              Active
                            </span>
                          ) : null}
                          <span className="inline-flex rounded-full border border-border-subtle bg-surface px-2 py-0.5 text-[10px] font-semibold text-text-secondary">
                            {GOAL_PRESETS[hGoal]?.label ?? hGoal ?? 'Goal'}
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2 rounded-lg border border-border-subtle bg-surface p-2.5 text-center tabular-nums">
                        <div>
                          <p className="text-[10px] uppercase tracking-wide text-text-muted">BMR</p>
                          <p className="text-xs font-semibold text-text-primary">{formatNumber(h.bmr)}</p>
                        </div>
                        <div>
                          <p className="text-[10px] uppercase tracking-wide text-text-muted">TDEE</p>
                          <p className="text-xs font-semibold text-text-primary">{formatNumber(h.tdee)}</p>
                        </div>
                        <div>
                          <p className="text-[10px] uppercase tracking-wide text-text-muted">Calories</p>
                          <p className="text-xs font-semibold text-accent">{formatNumber(h.calories)}</p>
                        </div>
                      </div>

                      <p className="text-[11px] text-text-secondary tabular-nums">
                        P / C / F: {h.macros?.protein}g / {h.macros?.carbs}g / {h.macros?.fats}g
                      </p>

                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => handleLoadHistoryRecord(h)}
                          aria-label="Load calculation into calculator"
                          title="Load into calculator"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-border-default bg-surface px-2.5 py-1.5 text-xs font-semibold text-text-secondary transition-colors hover:border-accent hover:text-accent"
                        >
                          <RotateCcw size={13} aria-hidden="true" />
                          Load
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSetActiveGoalFromHistory(h)}
                          aria-label="Set as Dashboard goal"
                          title="Set as Dashboard goal"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-border-default bg-surface px-2.5 py-1.5 text-xs font-semibold text-text-secondary transition-colors hover:border-accent hover:text-accent"
                        >
                          <Target size={13} aria-hidden="true" />
                          Set Goal
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteClick(h)}
                          aria-label="Delete calculation"
                          title="Delete calculation"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/30 bg-surface px-2.5 py-1.5 text-xs font-semibold text-accent transition-colors hover:bg-accent-subtle"
                        >
                          <Trash2 size={13} aria-hidden="true" />
                          Delete
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="text-text-muted text-[11px] font-semibold uppercase tracking-[0.14em] border-b border-border-subtle">
                    <tr>
                      <th className="px-4 py-3.5 whitespace-nowrap text-left">Date</th>
                      <th className="px-4 py-3.5 whitespace-nowrap text-left">Name</th>
                      <th className="px-4 py-3.5 whitespace-nowrap text-center">Goal</th>
                      <th className="px-4 py-3.5 whitespace-nowrap text-center tabular-nums">BMR</th>
                      <th className="px-4 py-3.5 whitespace-nowrap text-center tabular-nums">TDEE</th>
                      <th className="px-4 py-3.5 whitespace-nowrap text-center tabular-nums">Calories</th>
                      <th className="px-4 py-3.5 whitespace-nowrap text-center tabular-nums">P / C / F</th>
                      <th className="px-4 py-3.5 whitespace-nowrap text-center">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paginatedHistory.map((h) => {
                      const hGoal = h.goal || h.inputSnapshot?.goal || '';
                      const isActiveGoalRow = h.id === activeCalculationId;
                      return (
                        <tr
                          key={h.id}
                          className={`border-b border-border-subtle/50 transition-colors ${
                            isActiveGoalRow ? 'bg-accent-subtle/30 hover:bg-accent-subtle/50' : 'hover:bg-surface-muted/60'
                          }`}
                        >
                          <td className="px-4 py-3.5 whitespace-nowrap text-left text-text-secondary text-xs tabular-nums">{formatDate(h.createdAt)}</td>
                          <td className="px-4 py-3.5 whitespace-nowrap text-left font-medium text-text-primary">
                            <div className="flex items-center gap-2">
                              <span>{h.name?.trim() || '—'}</span>
                              {isActiveGoalRow ? (
                                <span className="inline-flex items-center gap-1 rounded-full border border-accent/30 bg-accent-subtle px-2 py-0.5 text-[10px] font-semibold text-accent">
                                  <CheckCircle2 size={10} aria-hidden="true" />
                                  Active
                                </span>
                              ) : null}
                            </div>
                          </td>
                          <td className="px-4 py-3.5 whitespace-nowrap text-center">
                            <span className="inline-flex rounded-full bg-surface-muted px-2 py-0.5 text-xs font-medium text-text-secondary border border-border-subtle capitalize">
                              {GOAL_PRESETS[hGoal]?.label ?? hGoal ?? '—'}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 whitespace-nowrap text-center tabular-nums text-text-secondary">{formatNumber(h.bmr)}</td>
                          <td className="px-4 py-3.5 whitespace-nowrap text-center tabular-nums text-text-secondary">{formatNumber(h.tdee)}</td>
                          <td className="px-4 py-3.5 whitespace-nowrap text-center tabular-nums font-semibold text-accent">{formatNumber(h.calories)}</td>
                          <td className="px-4 py-3.5 whitespace-nowrap text-center tabular-nums text-text-secondary">
                            {h.macros?.protein}g / {h.macros?.carbs}g / {h.macros?.fats}g
                          </td>
                          <td className="px-4 py-3.5 whitespace-nowrap text-center">
                            <div className="flex items-center justify-center gap-2">
                              <button
                                type="button"
                                aria-label="Load calculation into calculator"
                                onClick={() => handleLoadHistoryRecord(h)}
                                className="p-2 rounded-lg border border-border-default bg-surface text-text-secondary transition-colors hover:border-accent hover:text-accent"
                                title="Load into calculator"
                              >
                                <RotateCcw size={15} aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                aria-label="Set as Dashboard goal"
                                onClick={() => handleSetActiveGoalFromHistory(h)}
                                className="p-2 rounded-lg border border-border-default bg-surface text-text-secondary transition-colors hover:border-accent hover:text-accent"
                                title="Set as Dashboard goal"
                              >
                                <Target size={15} aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                aria-label="Delete calculation"
                                onClick={() => handleDeleteClick(h)}
                                className="p-2 rounded-lg border border-red-500/30 bg-surface text-accent transition-colors hover:bg-accent-subtle"
                                title="Delete calculation"
                              >
                                <Trash2 size={15} aria-hidden="true" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="mt-4 flex flex-col gap-3 border-t border-border-subtle pt-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-text-muted tabular-nums">{historyRangeLabel}</p>
                {filteredHistory.length > HISTORY_PAGE_SIZE ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setHistoryPage((prev) => Math.max(1, prev - 1))}
                      disabled={historyPage <= 1}
                      aria-label="Previous history page"
                      className="inline-flex items-center gap-1 rounded-lg border border-border-default px-2.5 py-1.5 text-xs font-medium text-text-secondary transition-colors hover:border-accent hover:text-accent disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <ChevronLeft size={14} aria-hidden="true" />
                      Prev
                    </button>
                    <div className="inline-flex items-center gap-1">
                      {Array.from({ length: totalHistoryPages }, (_, i) => i + 1).map((page) => (
                        <button
                          key={page}
                          type="button"
                          aria-label={`Page ${page}`}
                          aria-current={historyPage === page ? 'page' : undefined}
                          onClick={() => setHistoryPage(page)}
                          className={`h-7 min-w-7 rounded-lg px-1.5 text-xs font-semibold tabular-nums transition-colors ${
                            historyPage === page
                              ? 'bg-red-600 text-white'
                              : 'border border-border-default bg-surface text-text-secondary hover:border-accent hover:text-accent'
                          }`}
                        >
                          {page}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => setHistoryPage((prev) => Math.min(totalHistoryPages, prev + 1))}
                      disabled={historyPage >= totalHistoryPages}
                      aria-label="Next history page"
                      className="inline-flex items-center gap-1 rounded-lg border border-border-default px-2.5 py-1.5 text-xs font-medium text-text-secondary transition-colors hover:border-accent hover:text-accent disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      Next
                      <ChevronRight size={14} aria-hidden="true" />
                    </button>
                  </div>
                ) : null}
              </div>
            </>
          )}
        </div>
      </Motion.div>

      <ConfirmModal
        isOpen={deleteModal.open}
        onClose={handleDeleteCancel}
        onConfirm={handleDeleteConfirm}
        title="Delete Calculation"
        message={`Are you sure you want to delete ${deleteModal.calcName}? This action cannot be undone.`}
        loading={deleting}
        confirmLabel="Delete"
        loadingLabel="Deleting..."
      />
    </div>
  );
}
