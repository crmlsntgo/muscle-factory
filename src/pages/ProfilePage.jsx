import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useActiveUser } from '../context/useActiveUser';
import { useTheme } from '../context/useTheme';
import { getUserClient, markStatsConfigured, updateUserClient, getUserGoal, setUserGoal } from '../services/firestoreService';
import { ACTIVITY_LEVELS, GOAL_PRESETS, UNITS } from '../utils/constants';
import { validateClientInputs } from '../utils/validators';
import { calculateAll } from '../utils/calculators';
import { kgToLb, lbToKg, cmToFt, ftToCm } from '../utils/calculators';
import toast from 'react-hot-toast';
import { motion as Motion, useReducedMotion } from 'motion/react';
import { Check, Info, Lock, Moon, Sun } from 'lucide-react';
import HelpTip from '../components/Common/HelpTip';

const PROFILE_LIMITS = {
  name: { min: 2, max: 80 },
  age: { min: 10, max: 120 },
};

const CTRL_CHAR_CODES = [
  0, 1, 2, 3, 4, 5, 6, 7, 8, 11, 12, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 127,
];
const CTRL_CHARS_RE = new RegExp(`[${CTRL_CHAR_CODES.map((c) => `\\x${c.toString(16).padStart(2, '0')}`).join('')}]`, 'g');

const stripControlChars = (value) => value.replace(CTRL_CHARS_RE, '').replace(/[\r\n]/g, '');

const toSafeNum = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

const initialForm = {
  name: '',
  email: '',
  gender: '',
  age: '',
  heightValue: '',
  heightUnit: 'cm',
  weightValue: '',
  weightUnit: 'kg',
  activityLevel: '',
  goal: '',
};

const safeLocalDate = (value) => {
  if (!value) return null;
  try {
    if (typeof value.toDate === 'function') return value.toDate();
    if (value.seconds != null) return new Date(value.seconds * 1000);
    if (value instanceof Date) return value;
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return null;
    return d;
  } catch {
    return null;
  }
};

const formatLocalDate = (date) => {
  if (!date) return null;
  return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
};

const monogram = (name) => {
  const cleaned = (name || '').trim();
  if (!cleaned) return 'MF';
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0].charAt(0) + words[words.length - 1].charAt(0)).toUpperCase();
};

export default function ProfilePage() {
  const { user, refreshAccountName, role } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { activeUserData, switchToMainAccount } = useActiveUser();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(initialForm);
  const [savedSnapshot, setSavedSnapshot] = useState(null);
  const [userClient, setUserClient] = useState(null);
  const [activeGoal, setActiveGoal] = useState(null);
  const [errors, setErrors] = useState({ name: '', email: '', age: '', weight: '', height: '', goal: '' });
  const nameRef = useRef(null);
  const ageRef = useRef(null);
  const weightRef = useRef(null);
  const heightRef = useRef(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const fetchProfile = async () => {
      if (!user) return;
      setLoading(true);
      try {
        const [userClientData, goalData] = await Promise.all([
          getUserClient(user.uid),
          getUserGoal(user.uid).catch(() => null),
        ]);
        if (!mountedRef.current) return;
        setUserClient(userClientData);
        setActiveGoal(goalData || null);
        if (userClientData) {
          const ageNum = Number(userClientData.age) || 0;
          const heightNum = Number(userClientData.height?.value) || 0;
          const weightNum = Number(userClientData.weight?.value) || 0;
          const genderRaw = userClientData.gender === 'male' || userClientData.gender === 'female' ? userClientData.gender : '';
          const activityRaw =
            userClientData.activityLevel && ACTIVITY_LEVELS.some((l) => l.value === userClientData.activityLevel)
              ? userClientData.activityLevel
              : '';
          const goalRaw =
            userClientData.goal && Object.prototype.hasOwnProperty.call(GOAL_PRESETS, userClientData.goal)
              ? userClientData.goal
              : '';
          const loaded = {
            name: userClientData.name || user.displayName || '',
            email: userClientData.email || user.email || '',
            gender: genderRaw,
            age: ageNum > 0 ? userClientData.age?.toString() || '' : '',
            heightValue: heightNum > 0 ? userClientData.height?.value?.toString() || '' : '',
            heightUnit: userClientData.height?.unit || 'cm',
            weightValue: weightNum > 0 ? userClientData.weight?.value?.toString() || '' : '',
            weightUnit: userClientData.weight?.unit || 'kg',
            activityLevel: activityRaw,
            goal: goalRaw,
          };
          setForm(loaded);
          setSavedSnapshot(loaded);
        } else {
          const fallback = {
            ...initialForm,
            name: user.displayName || '',
            email: user.email || '',
          };
          setForm(fallback);
          setSavedSnapshot(fallback);
        }
      } catch {
        console.error('Failed to load profile');
        if (mountedRef.current) toast.error('Failed to load profile');
      } finally {
        if (mountedRef.current) setLoading(false);
      }
    };

    fetchProfile();
  }, [user]);

  const handleChange = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));

  const handleUnitToggle = (field, newUnit) => {
    const currentUnit = field === 'weight' ? form.weightUnit : form.heightUnit;
    if (currentUnit === newUnit) return;

    const rawValue = field === 'weight' ? form.weightValue : form.heightValue;
    const num = Number(rawValue);
    if (!rawValue || !Number.isFinite(num) || num <= 0) {
      handleChange(field === 'weight' ? 'weightUnit' : 'heightUnit', newUnit);
      return;
    }

    let converted;
    if (field === 'weight') {
      converted = newUnit === 'lb' ? kgToLb(num) : lbToKg(num);
      const rounded = Math.round(converted * 10) / 10;
      handleChange('weightValue', rounded.toString());
    } else {
      converted = newUnit === 'ft' ? cmToFt(num) : ftToCm(num);
      const rounded = newUnit === 'ft' ? Math.round(converted * 100) / 100 : Math.round(converted * 10) / 10;
      handleChange('heightValue', rounded.toString());
    }
    handleChange(field === 'weight' ? 'weightUnit' : 'heightUnit', newUnit);
  };

  const weightKgOf = () => {
    const num = toSafeNum(form.weightValue);
    return form.weightUnit === 'lb' ? lbToKg(num) : num;
  };

  const heightCmOf = () => {
    const num = toSafeNum(form.heightValue);
    return form.heightUnit === 'ft' ? ftToCm(num) : num;
  };

  const isDirty = (() => {
    if (!savedSnapshot) return false;
    const keys = ['name', 'gender', 'age', 'weightValue', 'weightUnit', 'heightValue', 'heightUnit', 'activityLevel', 'goal'];
    return keys.some((key) => String(form[key] ?? '') !== String(savedSnapshot[key] ?? ''));
  })();

  const handleReset = () => {
    if (!savedSnapshot) return;
    setForm({ ...savedSnapshot });
    setErrors({ name: '', email: '', age: '', weight: '', height: '', goal: '' });
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (saving || !isDirty) return;

    const errorsOut = { name: '', email: '', age: '', weight: '', height: '', goal: '' };
    const cleanedName = form.name.replace(/\s+/g, ' ').trim();
    if (!cleanedName || cleanedName.length < PROFILE_LIMITS.name.min || cleanedName.length > PROFILE_LIMITS.name.max) {
      errorsOut.name = 'Name must be 2-80 characters';
    } else if (!/\p{L}/u.test(cleanedName)) {
      errorsOut.name = 'Please enter a valid name';
    }
    if (!form.email.trim()) errorsOut.email = 'Email is required';

    const ageNum = form.age === '' ? NaN : Number(form.age);
    if (!Number.isFinite(ageNum) || ageNum < PROFILE_LIMITS.age.min || ageNum > PROFILE_LIMITS.age.max) {
      errorsOut.age = `Age must be between ${PROFILE_LIMITS.age.min} and ${PROFILE_LIMITS.age.max}`;
    }
    const weightKg = weightKgOf();
    const heightCm = heightCmOf();
    if (!form.weightValue || !Number.isFinite(weightKg) || weightKg <= 0) {
      errorsOut.weight = 'Enter a valid weight';
    }
    if (!form.heightValue || !Number.isFinite(heightCm) || heightCm <= 0) {
      errorsOut.height = 'Enter a valid height';
    }
    const metricErrs = validateClientInputs({
      age: Number.isFinite(ageNum) ? ageNum : 25,
      weight: weightKg > 0 ? weightKg : 70,
      height: heightCm > 0 ? heightCm : 170,
    });
    if (metricErrs.age) errorsOut.age = errorsOut.age || metricErrs.age;
    if (metricErrs.weight) errorsOut.weight = errorsOut.weight || metricErrs.weight;
    if (metricErrs.height) errorsOut.height = errorsOut.height || metricErrs.height;

    const genderValid = form.gender === 'male' || form.gender === 'female';
    const activityValid = Boolean(form.activityLevel) && ACTIVITY_LEVELS.some((l) => l.value === form.activityLevel);
    const goalValid = Boolean(form.goal) && Object.prototype.hasOwnProperty.call(GOAL_PRESETS, form.goal);
    if (!genderValid || !activityValid || !goalValid) {
      toast.error('Please select gender, activity level, and goal before saving.');
      return;
    }

    if (Object.values(errorsOut).some((x) => x)) {
      setErrors(errorsOut);
      if (errorsOut.name) nameRef.current?.focus();
      else if (errorsOut.age) ageRef.current?.focus();
      else if (errorsOut.weight) weightRef.current?.focus();
      else if (errorsOut.height) heightRef.current?.focus();
      return;
    }
    setErrors({ name: '', email: '', age: '', weight: '', height: '', goal: '' });

    setSaving(true);
    try {
      const profileData = {
        name: cleanedName,
        email: form.email,
        gender: form.gender,
        age: ageNum,
        height: { value: Number(form.heightValue), unit: form.heightUnit },
        weight: { value: Number(form.weightValue), unit: form.weightUnit },
        activityLevel: form.activityLevel,
        goal: form.goal,
      };

      await updateUserClient(user.uid, profileData);

      const savedCalc = calculateAll({
        weight: profileData.weight.value,
        weightUnit: profileData.weight.unit,
        height: profileData.height.value,
        heightUnit: profileData.height.unit,
        age: profileData.age,
        gender: profileData.gender,
        activityLevel: profileData.activityLevel,
        goal: profileData.goal,
      });
      await setUserGoal(user.uid, {
        goalType: profileData.goal,
        targetCalories: Math.round(savedCalc.calories),
        macroSplit: {
          protein: Math.round(savedCalc.macros.protein),
          carbs: Math.round(savedCalc.macros.carbs),
          fats: Math.round(savedCalc.macros.fats),
        },
        bmr: Math.round(savedCalc.bmr),
        tdee: Math.round(savedCalc.tdee),
        source: 'profile',
        sourceCalculationId: null,
      });

      const marked = await markStatsConfigured(user.uid);
      if (marked) {
        setUserClient((prev) => (prev ? { ...prev, statsConfigured: true } : prev));
      }

      setActiveGoal({
        goalType: profileData.goal,
        targetCalories: Math.round(savedCalc.calories),
        source: 'profile',
        sourceCalculationId: null,
      });

      await refreshAccountName();
      toast.success('Profile updated!');
      const updated = { ...form, name: cleanedName };
      setForm(updated);
      setSavedSnapshot(updated);
    } catch {
      console.error('Failed to save profile');
      toast.error('Failed to save profile');
    } finally {
      setSaving(false);
    }
  };

  const inputClass =
    'w-full px-4 py-3 rounded-lg bg-surface border border-border-default text-text-primary placeholder:text-text-muted focus:outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/15';

  const roleLabel =
    role === 'super-admin' ? 'SUPER ADMIN' : role === 'admin' ? 'ADMIN' : 'MEMBER';

  const baselineInputs = {
    weight: toSafeNum(form.weightValue) || toSafeNum(savedSnapshot?.weightValue) || 0,
    weightUnit: form.weightValue ? form.weightUnit : savedSnapshot?.weightUnit || 'kg',
    height: toSafeNum(form.heightValue) || toSafeNum(savedSnapshot?.heightValue) || 0,
    heightUnit: form.heightValue ? form.heightUnit : savedSnapshot?.heightUnit || 'cm',
    age: Number(form.age) || Number(savedSnapshot?.age) || 0,
    gender: form.gender || savedSnapshot?.gender || '',
    activityLevel: form.activityLevel || savedSnapshot?.activityLevel || '',
    goal: form.goal || savedSnapshot?.goal || '',
  };
  const hasBaselineStats =
    baselineInputs.weight > 0 &&
    baselineInputs.height > 0 &&
    baselineInputs.age > 0 &&
    (baselineInputs.gender === 'male' || baselineInputs.gender === 'female') &&
    Boolean(baselineInputs.activityLevel) &&
    Boolean(baselineInputs.goal);
  const baselineRaw = hasBaselineStats ? calculateAll(baselineInputs) : null;
  const baseline = baselineRaw || {
    calories: 0,
    bmr: 0,
    tdee: 0,
    macros: { protein: 0, carbs: 0, fats: 0 },
    surplus: 0,
    weightKg: 0,
    heightCm: 0,
  };
  const savedProfileBaseline = savedSnapshot
    ? (() => {
        const w = toSafeNum(savedSnapshot.weightValue) || 0;
        const h = toSafeNum(savedSnapshot.heightValue) || 0;
        const a = Number(savedSnapshot.age) || 0;
        const g = savedSnapshot.gender || '';
        const act = savedSnapshot.activityLevel || '';
        const gl = savedSnapshot.goal || '';
        if (
          w > 0 &&
          h > 0 &&
          a > 0 &&
          (g === 'male' || g === 'female') &&
          Boolean(act) &&
          Boolean(gl)
        ) {
          return calculateAll({
            weight: w,
            weightUnit: savedSnapshot.weightUnit || 'kg',
            height: h,
            heightUnit: savedSnapshot.heightUnit || 'cm',
            age: a,
            gender: g,
            activityLevel: act,
            goal: gl,
          });
        }
        return null;
      })()
    : null;
  const goalDocCalories = Number(activeGoal?.targetCalories) || 0;
  const activeGoalIsCalculator =
    activeGoal?.source === 'calculator' || activeGoal?.sourceCalculationId != null;
  const activeGoalDiffersFromBaseline =
    Boolean(activeGoal) &&
    goalDocCalories > 0 &&
    savedProfileBaseline &&
    Math.abs(goalDocCalories - Math.round(savedProfileBaseline.calories)) > 25;
  const showGoalDriftNote = (activeGoalIsCalculator || activeGoalDiffersFromBaseline) && !isDirty;
  const bmi = baseline.heightCm > 0 ? baseline.weightKg / ((baseline.heightCm / 100) ** 2) : 0;
  const macroCalTotal = baseline.macros.protein * 4 + baseline.macros.carbs * 4 + baseline.macros.fats * 9;
  const macroTotal = macroCalTotal > 0 ? macroCalTotal : 1;
  const macroColors =
    theme === 'dark'
      ? { protein: '#ef4444', carbs: '#818cf8', fats: '#f59e0b' }
      : { protein: '#dc2626', carbs: '#4f46e5', fats: '#d97706' };

  const shouldReduce = useReducedMotion();
  const fadeIn = (delay = 0) =>
    shouldReduce
      ? {}
      : {
          initial: { opacity: 0, y: 12 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.32, delay },
        };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-red-600" />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <Motion.div {...fadeIn(0)}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-accent">
              <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
              Account & Baseline
            </p>
            <h1 className="mt-1 text-2xl font-bold text-text-primary">Profile & Preferences</h1>
            <p className="text-text-secondary text-sm mt-1">
              Manage your account identity and the baseline targets that power Dashboard & Nutrition.
            </p>
          </div>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-border-subtle bg-surface px-3 py-1.5 text-xs font-medium tabular-nums text-text-secondary">
            {isDirty ? (
              <>
                <span className="h-1.5 w-1.5 rounded-full bg-amber-500" aria-hidden="true" />
                Unsaved changes
              </>
            ) : (
              <>
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                All changes saved
              </>
            )}
          </div>
        </div>
      </Motion.div>

      {activeUserData ? (
        <Motion.div {...fadeIn(0.04)}>
          <div className="rounded-xl border border-warning-border bg-warning-subtle px-4 py-3 flex flex-wrap items-center gap-3">
            <p className="text-sm text-warning">
              You are currently viewing client data for <span className="font-semibold text-warning">{activeUserData.name}</span>. These profile settings apply to your main account.
            </p>
            <button
              type="button"
              onClick={() => switchToMainAccount(user.uid)}
              className="px-3 py-1.5 rounded-lg bg-warning text-white text-sm font-medium transition-colors hover:bg-warning/90"
            >
              Switch to main account
            </button>
          </div>
        </Motion.div>
      ) : null}

      <div className="grid grid-cols-1 xl:grid-cols-[0.82fr_1.18fr] gap-6 items-start">
        <div className="space-y-5 xl:sticky xl:top-24">
          <Motion.div {...fadeIn(0.08)}>
            <div className="relative overflow-hidden rounded-2xl bg-surface border border-border-subtle p-6 shadow-sm">
              <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-red-600" />
              <div aria-hidden="true" className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-red-600 opacity-[0.06] blur-3xl" />
              <div className="flex items-center gap-4">
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-red-600 font-black text-lg tracking-wider text-white shadow-sm shadow-red-600/25">
                  {monogram(form.name)}
                </div>
                <div className="min-w-0">
                  <p className="text-lg font-bold text-text-primary truncate">{form.name.trim() || 'Your Name'}</p>
                  <p className="mt-0.5 inline-flex rounded-full border border-accent/30 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-accent">
                    {roleLabel}
                  </p>
                  <p className="mt-1 text-xs text-text-muted break-all">{form.email || user?.email || ''}</p>
                </div>
              </div>

              <div className="mt-5 space-y-3 border-t border-border-subtle pt-4">
                {typeof user?.emailVerified === 'boolean' ? (
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-text-muted">Email status</span>
                    <span className="font-medium tabular-nums text-text-primary">{user.emailVerified ? 'Verified' : 'Standard'}</span>
                  </div>
                ) : null}
                {user?.metadata?.creationTime ? (
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-text-muted">Member since</span>
                    <span className="font-medium tabular-nums text-text-primary">{formatLocalDate(safeLocalDate(user.metadata.creationTime))}</span>
                  </div>
                ) : null}
                {userClient?.updatedAt ? (
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-text-muted">Profile updated</span>
                    <span className="font-medium tabular-nums text-text-primary">{formatLocalDate(safeLocalDate(userClient.updatedAt))}</span>
                  </div>
                ) : null}
              </div>

              <div className="mt-5 border-t border-border-subtle pt-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-text-muted">Appearance</span>
                  <div className="inline-flex rounded-lg bg-surface-muted p-1 border border-border-subtle">
                    <button
                      type="button"
                      aria-pressed={theme !== 'dark'}
                      aria-label="Switch to light mode"
                      onClick={() => {
                        if (theme === 'dark') toggleTheme();
                      }}
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold transition-colors ${
                        theme !== 'dark' ? 'bg-red-600 text-white shadow-sm' : 'text-text-secondary hover:text-text-primary'
                      }`}
                    >
                      <Sun size={14} aria-hidden="true" />
                      Light
                    </button>
                    <button
                      type="button"
                      aria-pressed={theme === 'dark'}
                      aria-label="Switch to dark mode"
                      onClick={() => {
                        if (theme !== 'dark') toggleTheme();
                      }}
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold transition-colors ${
                        theme === 'dark' ? 'bg-red-600 text-white shadow-sm' : 'text-text-secondary hover:text-text-primary'
                      }`}
                    >
                      <Moon size={14} aria-hidden="true" />
                      Dark
                    </button>
                  </div>
                </div>
              </div>

              <div className="mt-5 border-t border-border-subtle pt-4 flex flex-wrap gap-2">
                <Link
                  to="/dashboard"
                  className="inline-flex rounded-lg border border-border-default px-3 py-1.5 text-xs font-medium text-text-secondary transition-colors hover:border-accent hover:text-accent"
                >
                  Dashboard
                </Link>
                <Link
                  to="/calculator"
                  className="inline-flex rounded-lg border border-border-default px-3 py-1.5 text-xs font-medium text-text-secondary transition-colors hover:border-accent hover:text-accent"
                >
                  Fitness Calculator
                </Link>
              </div>
            </div>
          </Motion.div>

          <Motion.div {...fadeIn(0.12)}>
            <div className="rounded-2xl bg-surface border border-border-subtle p-6 shadow-sm">
              <div className="flex items-center justify-between gap-2 mb-3">
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-text-muted">Baseline Targets</p>
                <span className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium tabular-nums border border-border-subtle bg-surface-muted text-text-secondary">
                  {isDirty ? (
                    <>
                      <span className="h-1.5 w-1.5 rounded-full bg-amber-500" aria-hidden="true" />
                      Unsaved preview
                    </>
                  ) : (
                    <>
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                      Synced
                    </>
                  )}
                </span>
              </div>
              <div className="flex flex-col items-center py-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-text-muted">Daily Target</p>
                <p className="mt-1 text-3xl font-black tabular-nums text-text-primary">{Math.round(baseline.calories)}</p>
                <p className="text-xs text-text-muted tabular-nums">kcal / day</p>
              </div>
              <div className="mt-4 grid grid-cols-3 gap-2">
                <div className="rounded-xl bg-surface-muted p-3 text-center border border-border-subtle">
                  <p className="text-[11px] text-text-muted">BMR</p>
                  <p className="mt-0.5 text-base font-bold tabular-nums text-text-primary">{Math.round(baseline.bmr)}</p>
                </div>
                <div className="rounded-xl bg-surface-muted p-3 text-center border border-border-subtle">
                  <p className="text-[11px] text-text-muted">TDEE</p>
                  <p className="mt-0.5 text-base font-bold tabular-nums text-text-primary">{Math.round(baseline.tdee)}</p>
                </div>
                <div className="rounded-xl bg-surface-muted p-3 text-center border border-border-subtle">
                  <p className="text-[11px] text-text-muted">BMI</p>
                  <p className="mt-0.5 text-base font-bold tabular-nums text-text-primary">{bmi ? bmi.toFixed(1) : '—'}</p>
                </div>
              </div>
              <div className="mt-4">
                {showGoalDriftNote ? (
                  <p className="mb-3 rounded-xl border border-border-subtle bg-surface-muted px-3 py-2 text-[11px] leading-relaxed text-text-secondary">
                    Dashboard &amp; Nutrition are currently using your saved Calculator target ({goalDocCalories} kcal). Save Profile to switch back to your profile metrics.
                  </p>
                ) : null}
                <div className="h-2 rounded-full overflow-hidden flex bg-surface-muted">
                  <div style={{ width: `${Math.min((baseline.macros.protein * 4) / macroTotal * 100, 100)}%`, backgroundColor: macroColors.protein }} />
                  <div style={{ width: `${Math.min((baseline.macros.carbs * 4) / macroTotal * 100, 100)}%`, backgroundColor: macroColors.carbs }} />
                  <div style={{ width: `${Math.min((baseline.macros.fats * 9) / macroTotal * 100, 100)}%`, backgroundColor: macroColors.fats }} />
                </div>
                <div className="mt-2 grid grid-cols-3 gap-2 text-xs tabular-nums">
                  <div className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: macroColors.protein }} aria-hidden="true" />
                    <span className="text-text-secondary">Protein {baseline.macros.protein}g</span>
                    <span className="text-text-muted">{Math.round((baseline.macros.protein * 4) / macroTotal * 100)}%</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: macroColors.carbs }} aria-hidden="true" />
                    <span className="text-text-secondary">Carbs {baseline.macros.carbs}g</span>
                    <span className="text-text-muted">{Math.round((baseline.macros.carbs * 4) / macroTotal * 100)}%</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: macroColors.fats }} aria-hidden="true" />
                    <span className="text-text-secondary">Fats {baseline.macros.fats}g</span>
                    <span className="text-text-muted">{Math.round((baseline.macros.fats * 9) / macroTotal * 100)}%</span>
                  </div>
                </div>
              </div>
              <p className="mt-4 border-t border-border-subtle pt-3 text-xs text-text-muted">
                Want to test numbers without changing your baseline?{' '}
                <Link to="/calculator" className="text-accent font-medium hover:underline">Open Calculator →</Link>
              </p>
            </div>
          </Motion.div>
        </div>

        <div className="space-y-5 min-w-0">
          {userClient?.statsConfigured === false ? (
            <div className="flex items-start gap-2 rounded-xl border border-border-subtle bg-surface-muted px-3 py-2.5 text-xs text-text-secondary">
              <Info size={14} className="shrink-0 mt-0.5 text-accent" aria-hidden="true" />
              <span>
                No body stats saved yet — enter your stats below to personalize your targets.
              </span>
            </div>
          ) : null}
          <form noValidate onSubmit={handleSave} className="space-y-5">
            <Motion.div {...fadeIn(0.16)}>
              <div className="rounded-2xl bg-surface border border-border-subtle p-6 shadow-sm space-y-4">
                <div>
                  <h2 className="text-lg font-semibold text-text-primary">Account Identity</h2>
                  <p className="text-xs text-text-muted mt-1">How your name and sign-in account appear across Muscle Factory.</p>
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block text-sm text-text-secondary" htmlFor="profile-name">Name *</label>
                    {form.name.length >= 64 ? (
                      <span className={`tabular-nums text-[11px] ${form.name.length === PROFILE_LIMITS.name.max ? 'text-danger' : 'text-text-muted'}`}>
                        {form.name.length} / {PROFILE_LIMITS.name.max}
                      </span>
                    ) : null}
                  </div>
                  <input
                    id="profile-name"
                    ref={nameRef}
                    type="text"
                    maxLength={PROFILE_LIMITS.name.max}
                    autoComplete="name"
                    value={form.name}
                    onChange={(e) => handleChange('name', stripControlChars(e.target.value).slice(0, PROFILE_LIMITS.name.max))}
                    aria-invalid={Boolean(errors.name)}
                    aria-describedby={errors.name ? 'profile-name-error' : undefined}
                    className={inputClass}
                    placeholder="Full Name"
                    required
                  />
                  {errors.name ? (
                    <p id="profile-name-error" role="alert" className="mt-1.5 text-xs text-danger">{errors.name}</p>
                  ) : null}
                </div>

                <div>
                  <label className="block text-sm text-text-secondary mb-1" htmlFor="profile-email">Email</label>
                  <div className="relative">
                    <input
                      id="profile-email"
                      type="email"
                      value={form.email}
                      readOnly
                      autoComplete="email"
                      aria-invalid={Boolean(errors.email)}
                      aria-describedby={errors.email ? 'profile-email-error' : undefined}
                      className={`${inputClass} bg-surface-muted text-text-secondary cursor-not-allowed pr-20`}
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 text-xs font-medium text-accent">
                      <Lock size={12} aria-hidden="true" />
                      Linked
                    </span>
                  </div>
                  {errors.email ? (
                    <p id="profile-email-error" role="alert" className="mt-1.5 text-xs text-danger">{errors.email}</p>
                  ) : null}
                  <p className="text-xs text-text-muted mt-1">Email is linked to your account and cannot be edited here.</p>
                </div>
              </div>
            </Motion.div>

            <Motion.div {...fadeIn(0.2)}>
              <div className="rounded-2xl bg-surface border border-border-subtle p-6 shadow-sm space-y-5">
                <div>
                  <h2 className="text-lg font-semibold text-text-primary">Body Metrics</h2>
                  <p className="text-xs text-text-muted mt-1">Switching units converts your values automatically.</p>
                </div>

                <div>
                  <label className="block text-sm text-text-secondary mb-1">Gender</label>
                  <div className="inline-flex p-1 rounded-xl border border-border-subtle bg-surface-muted" role="group" aria-label="Gender">
                    {['male', 'female'].map((g) => (
                      <button
                        type="button"
                        aria-pressed={form.gender === g}
                        key={g}
                        onClick={() => handleChange('gender', g)}
                        className={`flex-1 rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
                          form.gender === g ? 'bg-red-600 text-white shadow-sm' : 'text-text-secondary hover:text-text-primary'
                        }`}
                      >
                        {g.charAt(0).toUpperCase() + g.slice(1)}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-sm text-text-secondary mb-1" htmlFor="profile-age">Age</label>
                  <input
                    id="profile-age"
                    ref={ageRef}
                    type="text"
                    inputMode="numeric"
                    maxLength={3}
                    value={form.age}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === '' || /^\d+$/.test(val)) {
                        handleChange('age', val.slice(0, 3));
                      }
                    }}
                    aria-invalid={Boolean(errors.age)}
                    aria-describedby={errors.age ? 'profile-age-error' : undefined}
                    className={inputClass}
                    placeholder="25"
                  />
                  {errors.age ? (
                    <p id="profile-age-error" role="alert" className="mt-1.5 text-xs text-danger">{errors.age}</p>
                  ) : null}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm text-text-secondary mb-1" htmlFor="profile-weight">Weight</label>
                    <div className="flex gap-2">
                      <input
                        id="profile-weight"
                        ref={weightRef}
                        type="text"
                        inputMode="decimal"
                        maxLength={7}
                        value={form.weightValue}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val === '' || /^\d{0,4}(\.\d{0,2})?$/.test(val)) {
                            handleChange('weightValue', val.slice(0, 7));
                          }
                        }}
                        aria-invalid={Boolean(errors.weight)}
                        aria-describedby={errors.weight ? 'profile-weight-error' : undefined}
                        className={`${inputClass} flex-1`}
                        placeholder="70"
                      />
                      <div className="inline-flex rounded-lg border border-border-subtle bg-surface-muted p-1">
                        {UNITS.weight.map((u) => (
                          <button
                            type="button"
                            aria-pressed={form.weightUnit === u}
                            key={u}
                            onClick={() => handleUnitToggle('weight', u)}
                            className={`px-2 py-1.5 text-xs font-medium rounded-md transition-colors ${
                              form.weightUnit === u ? 'bg-red-600 text-white shadow-sm' : 'text-text-secondary hover:text-text-primary'
                            }`}
                          >
                            {u}
                          </button>
                        ))}
                      </div>
                    </div>
                    {errors.weight ? (
                      <p id="profile-weight-error" role="alert" className="mt-1.5 text-xs text-danger">{errors.weight}</p>
                    ) : null}
                  </div>
                  <div>
                    <label className="block text-sm text-text-secondary mb-1" htmlFor="profile-height">Height</label>
                    <div className="flex gap-2">
                      <input
                        id="profile-height"
                        ref={heightRef}
                        type="text"
                        inputMode="decimal"
                        maxLength={7}
                        value={form.heightValue}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val === '' || /^\d{0,4}(\.\d{0,2})?$/.test(val)) {
                            handleChange('heightValue', val.slice(0, 7));
                          }
                        }}
                        aria-invalid={Boolean(errors.height)}
                        aria-describedby={errors.height ? 'profile-height-error' : undefined}
                        className={`${inputClass} flex-1`}
                        placeholder="170"
                      />
                      <div className="inline-flex rounded-lg border border-border-subtle bg-surface-muted p-1">
                        {UNITS.height.map((u) => (
                          <button
                            type="button"
                            aria-pressed={form.heightUnit === u}
                            key={u}
                            onClick={() => handleUnitToggle('height', u)}
                            className={`px-2 py-1.5 text-xs font-medium rounded-md transition-colors ${
                              form.heightUnit === u ? 'bg-red-600 text-white shadow-sm' : 'text-text-secondary hover:text-text-primary'
                            }`}
                          >
                            {u}
                          </button>
                        ))}
                      </div>
                    </div>
                    {errors.height ? (
                      <p id="profile-height-error" role="alert" className="mt-1.5 text-xs text-danger">{errors.height}</p>
                    ) : null}
                  </div>
                </div>
              </div>
            </Motion.div>

            <Motion.div {...fadeIn(0.24)}>
              <div className="rounded-2xl bg-surface border border-border-subtle p-6 shadow-sm space-y-5">
                <div>
                  <h2 className="text-lg font-semibold text-text-primary">Training & Goal</h2>
                  <p className="text-xs text-text-muted mt-1">Sets your daily calorie adjustment and macro split.</p>
                </div>

                <div>
                  <label className="block text-sm text-text-secondary mb-1" htmlFor="profile-activity">
                    <span className="inline-flex items-center gap-1.5">Activity Level <HelpTip term="activityLevel" /></span>
                  </label>
                  <select
                    id="profile-activity"
                    value={form.activityLevel}
                    onChange={(e) => handleChange('activityLevel', e.target.value)}
                    className={inputClass}
                  >
                    <option value="" className="bg-surface text-text-muted">Select activity level</option>
                    {ACTIVITY_LEVELS.map((l) => (
                      <option key={l.value} value={l.value} className="bg-surface text-text-primary">
                        {l.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm text-text-secondary mb-1">
                    <span className="inline-flex items-center gap-1.5">Fitness Goal <HelpTip term="dailyTarget" /></span>
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" role="group" aria-label="Fitness Goal">
                    {Object.entries(GOAL_PRESETS).map(([key, goal]) => {
                      const active = form.goal === key;
                      return (
                        <button
                          type="button"
                          aria-pressed={active}
                          key={key}
                          onClick={() => handleChange('goal', key)}
                          className={`relative rounded-xl border p-3 text-left transition-colors ${
                            active
                              ? 'border-red-500/60 bg-accent-subtle text-text-primary'
                              : 'border-border-subtle bg-surface-muted/70 text-text-secondary hover:border-border-default hover:text-text-primary'
                          }`}
                        >
                          {active ? (
                            <span aria-hidden="true" className="absolute right-2 top-2 flex h-4 w-4 items-center justify-center rounded-full bg-red-600 text-white">
                              <Check size={10} />
                            </span>
                          ) : null}
                          <p className="text-sm font-semibold">{goal.label}</p>
                          <p className="mt-0.5 text-xs tabular-nums text-text-muted">
                            {goal.calorieAdjust >= 0 ? '+' : ''}{goal.calorieAdjust} kcal/day
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </Motion.div>

            <Motion.div {...fadeIn(0.28)}>
              <div className="rounded-2xl bg-surface border border-border-subtle p-4 shadow-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="flex items-center gap-1.5 text-xs tabular-nums">
                  {isDirty ? (
                    <>
                      <span className="h-1.5 w-1.5 rounded-full bg-amber-500" aria-hidden="true" />
                      <span className="text-text-secondary">Unsaved changes — save to update Dashboard & Nutrition.</span>
                    </>
                  ) : (
                    <>
                      <Check size={12} className="text-emerald-500" aria-hidden="true" />
                      <span className="text-text-secondary">Profile baseline is up to date.</span>
                    </>
                  )}
                </div>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleReset}
                    disabled={!isDirty || saving}
                    className="rounded-lg border border-border-default bg-surface px-4 py-2.5 text-sm font-semibold text-text-secondary transition-colors hover:border-accent hover:text-accent disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Reset
                  </button>
                  <button
                    type="submit"
                    disabled={saving || !isDirty}
                    className="rounded-xl bg-red-600 px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-red-500 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {saving ? 'Saving…' : 'Save Profile'}
                  </button>
                </div>
              </div>
            </Motion.div>
          </form>
        </div>
      </div>
    </div>
  );
}
