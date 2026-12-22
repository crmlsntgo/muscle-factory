import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion as Motion, useReducedMotion } from 'motion/react';
import toast from 'react-hot-toast';
import { ArrowRight } from 'lucide-react';
import { serverTimestamp } from 'firebase/firestore';
import { useAuth } from '../context/AuthContext';
import {
  getUserClient,
  markStatsConfigured,
  saveOnboardingProgress,
  setUserGoal,
  updateUserClient,
  updateUserPreferences,
} from '../services/firestoreService';
import { calculateAll } from '../utils/calculators';
import { ACTIVITY_LEVELS, GOAL_PRESETS } from '../utils/constants';
import DiscoveryStep from '../components/Onboarding/DiscoveryStep';
import GoalStep from '../components/Onboarding/GoalStep';
import BodyStatsStep from '../components/Onboarding/BodyStatsStep';
import PlanRevealStep from '../components/Onboarding/PlanRevealStep';

const STEP_COMPONENTS = [DiscoveryStep, GoalStep, BodyStatsStep];
const TOTAL_WIZARD_STEPS = 3;

export default function OnboardingPage() {
  const { user, isAdmin, isSuperAdmin, loading } = useAuth();
  const navigate = useNavigate();
  const shouldReduce = useReducedMotion();
  const [step, setStep] = useState(0);
  const [onboardingDoc, setOnboardingDoc] = useState(null);
  const [wizard, setWizard] = useState({
    referralSource: null,
    referralOther: '',
    fitnessExperience: null,
    workoutDaysPerWeek: null,
    goal: null,
    gender: 'male',
    age: 25,
    heightValue: 170,
    heightUnit: 'cm',
    weightValue: 70,
    weightUnit: 'kg',
    activityLevel: 'moderate',
  });
  const [answeredAny, setAnsweredAny] = useState(false);
  const [activityTouched, setActivityTouched] = useState(false);
  const [statsConfigured, setStatsConfigured] = useState(false);
  const [statsResult, setStatsResult] = useState(null);
  const [docLoaded, setDocLoaded] = useState(false);
  const [clientDoc, setClientDoc] = useState(null);
  const exitingRef = useRef(false);
  const stepRef = useRef(null);

  useEffect(() => {
    const load = async () => {
      if (!user?.uid) return;
      try {
        const doc = await getUserClient(user.uid);
        setClientDoc(doc);
        if (doc?.onboarding) setOnboardingDoc(doc.onboarding);
        if (doc?.statsConfigured === true) setStatsConfigured(true);
        setWizard((prev) => ({
          ...prev,
          gender:
            doc?.gender === 'male' || doc?.gender === 'female' ? doc.gender : prev.gender || 'male',
          age: (doc?.age ?? 0) > 0 ? doc.age : prev.age || 25,
          heightValue: (doc?.height?.value ?? 0) > 0 ? doc.height.value : prev.heightValue || 170,
          heightUnit:
            doc?.height?.unit === 'cm' || doc?.height?.unit === 'ft' ? doc.height.unit : prev.heightUnit || 'cm',
          weightValue: (doc?.weight?.value ?? 0) > 0 ? doc.weight.value : prev.weightValue || 70,
          weightUnit:
            doc?.weight?.unit === 'kg' || doc?.weight?.unit === 'lb' ? doc.weight.unit : prev.weightUnit || 'kg',
          activityLevel:
            doc?.activityLevel && ACTIVITY_LEVELS.some((l) => l.value === doc.activityLevel)
              ? doc.activityLevel
              : prev.activityLevel || 'moderate',
          goal:
            doc?.goal && Object.prototype.hasOwnProperty.call(GOAL_PRESETS, doc.goal) ? doc.goal : null,
        }));
      } catch {
        // Ignore load errors.
      } finally {
        setDocLoaded(true);
      }
    };
    load();
  }, [user?.uid]);

  useEffect(() => {
    if (loading || !docLoaded) return undefined;
    const shouldExit =
      isAdmin ||
      isSuperAdmin ||
      clientDoc?.onboarding?.status !== 'pending';
    if (shouldExit) {
      navigate('/dashboard', { replace: true });
    }
    return undefined;
  }, [loading, docLoaded, isAdmin, isSuperAdmin, clientDoc, navigate]);

  const saveProgress = async (patch) => {
    if (!user?.uid) return false;
    try {
      return await saveOnboardingProgress(user?.uid, patch);
    } catch {
      return false;
    }
  };

  const handleNextStep = async () => {
    if (step === 0) {
      const source = wizard.referralSource;
      if (!source) {
        toast.error('Pick where you heard about Muscle Factory to continue.');
        return;
      }
      const other = source === 'other' ? wizard.referralOther || '' : '';
      const saved = await saveProgress({
        status: 'pending',
        currentStep: 1,
        referralSource: source,
        referralOther: other,
      });
      if (saved) setAnsweredAny(true);
      setStep(1);
      return;
    }
    if (step === 1) {
      if (!wizard.goal) {
        toast.error('Pick a goal to continue.');
        return;
      }
      const schedule = wizard.workoutDaysPerWeek;
      let suggested = null;
      if (schedule === '2-3') suggested = 'light';
      else if (schedule === '4' || schedule === '5') suggested = 'moderate';
      else if (schedule === '6+') suggested = 'active';
      if (schedule === null) {
        if (!activityTouched) setWizard((prev) => ({ ...prev, activityLevel: 'moderate' }));
      } else if (suggested && !activityTouched) {
        setWizard((prev) => ({ ...prev, activityLevel: suggested }));
      }
      const patch = {
        status: 'pending',
        currentStep: 2,
        fitnessExperience: wizard.fitnessExperience ?? null,
        workoutDaysPerWeek: schedule,
      };
      if (wizard.goal) patch.goal = wizard.goal;
      const saved = await saveProgress(patch);
      if (wizard.goal) {
        try {
          await updateUserClient(user?.uid || '', { goal: wizard.goal });
        } catch {
          // Best-effort goal sync; onboarding patch still persists.
        }
      }
      if (saved) setAnsweredAny(true);
      setStep(2);
      return;
    }
    if (step === 2) {
      stepRef.current?.next();
      return;
    }
  };

  const handleBodyStatsContinue = async (data) => {
    if (!user?.uid) return;
    if (!wizard.goal) {
      toast.error('Pick a goal on Step 2 before saving your plan.');
      return;
    }
    const ageNum = Number(data.age);
    const heightNum = Number(data.heightValue);
    const weightNum = Number(data.weightValue);
    const calc = calculateAll({
      weight: weightNum,
      weightUnit: data.weightUnit,
      height: heightNum,
      heightUnit: data.heightUnit,
      age: ageNum || 25,
      gender: data.gender,
      activityLevel: data.activityLevel,
      goal: wizard.goal,
    });
    try {
      await updateUserClient(user?.uid, {
        gender: data.gender,
        age: ageNum,
        height: { value: heightNum, unit: data.heightUnit },
        weight: { value: weightNum, unit: data.weightUnit },
        activityLevel: data.activityLevel,
        goal: wizard.goal,
      });
      await markStatsConfigured(user?.uid);
      await setUserGoal(user?.uid, {
        goalType: wizard.goal,
        targetCalories: Math.round(calc.calories),
        macroSplit: {
          protein: Math.round(calc.macros.protein),
          carbs: Math.round(calc.macros.carbs),
          fats: Math.round(calc.macros.fats),
        },
        bmr: Math.round(calc.bmr),
        tdee: Math.round(calc.tdee),
        source: 'onboarding',
        sourceCalculationId: null,
      });
      await updateUserPreferences(user?.uid, {
        weightUnit: data.weightUnit,
        heightUnit: data.heightUnit,
      }).catch(() => {});
      setStatsConfigured(true);
      setStatsResult({
        targetCalories: Math.round(calc.calories),
        bmr: Math.round(calc.bmr),
        tdee: Math.round(calc.tdee),
        macros: {
          protein: Math.round(calc.macros.protein),
          carbs: Math.round(calc.macros.carbs),
          fats: Math.round(calc.macros.fats),
        },
        goal: wizard.goal,
      });
      setStep(3);
    } catch {
      toast.error('Could not save your stats. Try again.');
    }
  };

  const handleSkipStep = async () => {
    const labels = ['discovery', 'goal', 'stats'][step];
    await saveProgress({
      status: 'pending',
      currentStep: Math.min(step + 1, 3),
      skippedSteps: [...((onboardingDoc?.skippedSteps || [])), labels],
    });
    if (step < 2) {
      setStep(step + 1);
    } else {
      setStep(3);
    }
  };

  const handleBack = () => {
    if (step > 0) setStep(step - 1);
  };

  const handleTopSkip = async () => {
    if (exitingRef.current) return;
    exitingRef.current = true;
    try {
      await saveProgress({ status: 'skipped', currentStep: step });
      toast.success('Setup skipped — finish it anytime from Profile.');
    } catch {
      console.error('Failed to save skip status');
    }
    navigate('/dashboard', { replace: true });
  };

  const handleGoDashboard = async (status) => {
    if (exitingRef.current) return;
    exitingRef.current = true;
    try {
      await saveProgress({
        status,
        currentStep: step,
        completedAt: serverTimestamp(),
      });
    } catch {
      console.error('Failed to save onboarding status');
    }
    navigate('/dashboard', { replace: true });
  };

  const handleSetStatsNow = () => {
    setStep(2);
  };

  const handleWizardChange = (next) => {
    const prevActivity = wizard.activityLevel;
    setWizard((prev) => ({ ...prev, ...next }));
    if ('activityLevel' in next && next.activityLevel !== prevActivity) {
      setActivityTouched(true);
    }
  };

  const ActiveStep = STEP_COMPONENTS[step];
  const progressWidth =
    step >= 3 ? '100%' : `${((step + 1) / TOTAL_WIZARD_STEPS) * 100}%`;
  const progressLabel = step >= 3 ? '100%' : `Step ${step + 1} of ${TOTAL_WIZARD_STEPS}`;

  const fadeSlide = (dir) =>
    shouldReduce
      ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.15 } }
      : {
          initial: { opacity: 0, x: dir * 24 },
          animate: { opacity: 1, x: 0 },
          exit: { opacity: 0, x: -dir * 24 },
          transition: { duration: 0.3, ease: 'easeOut' },
        };

  if (loading || !docLoaded) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#07080c]">
        <div className="h-10 w-10 animate-spin rounded-full border-2 border-red-600 border-t-transparent" aria-label="Loading setup" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#07080c] text-white">
      <div className="fixed inset-0 pointer-events-none overflow-hidden">
        <div className="absolute -top-48 -right-48 h-[520px] w-[520px] rounded-full bg-red-600/10 blur-3xl" aria-hidden="true" />
        <div className="absolute -bottom-48 -left-48 h-[420px] w-[420px] rounded-full bg-red-600/10 blur-3xl" aria-hidden="true" />
      </div>

      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0a0c11]/90 backdrop-blur-sm">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-3 text-white">
            <span className="text-lg font-black tracking-tight">Muscle Factory</span>
            <span className="hidden h-4 w-px bg-white/15 sm:block" aria-hidden="true" />
            <span className="hidden text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-400 sm:inline">Setup</span>
          </div>
          <div className="flex items-center gap-4">
            {step < 3 ? (
              <div className="flex items-center gap-3 text-xs text-zinc-300">
                <div className="h-1.5 w-24 overflow-hidden rounded-full bg-white/10">
                  <div className="h-full bg-red-500 transition-all" style={{ width: progressWidth }} />
                </div>
                <span className="tabular-nums">{progressLabel}</span>
              </div>
            ) : (
              <span className="tabular-nums text-xs text-zinc-300">100%</span>
            )}
            {step < 3 ? (
              <button
                type="button"
                onClick={handleTopSkip}
                className="rounded-full border border-white/15 bg-white/[0.03] px-3 py-1.5 text-xs font-semibold text-zinc-300 transition-colors hover:bg-white/[0.08] hover:text-white"
              >
                Skip setup
              </button>
            ) : null}
          </div>
        </div>
      </header>

      <main className="mx-auto flex min-h-[calc(100vh-10rem)] w-full max-w-6xl flex-col px-4 py-8 sm:px-6 sm:py-12">
        <AnimatePresence mode="wait" initial={false}>
          <Motion.div key={step} {...fadeSlide(1)} className="flex flex-1 flex-col">
            {step < 3 ? (
              <ActiveStep
                ref={stepRef}
                value={wizard}
                onChange={handleWizardChange}
                onNext={step === 2 ? handleBodyStatsContinue : () => {}}
              />
            ) : (
              <PlanRevealStep
                statsConfigured={statsConfigured || Boolean(statsResult)}
                stats={statsResult}
                answeredAny={answeredAny}
                onGoDashboard={handleGoDashboard}
                onSetStatsNow={handleSetStatsNow}
              />
            )}
          </Motion.div>
        </AnimatePresence>

        {step < 3 ? (
          <footer className="mt-8 border-t border-white/10 pt-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                {step > 0 ? (
                  <button
                    type="button"
                    onClick={handleBack}
                    className="rounded-full border border-white/15 px-4 py-2 text-xs font-semibold text-zinc-300 transition-colors hover:text-white"
                  >
                    Back
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={handleSkipStep}
                  className="text-xs font-semibold text-zinc-400 transition-colors hover:text-white"
                >
                  Skip
                </button>
              </div>
              <button
                type="button"
                onClick={handleNextStep}
                className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-red-500 shadow-lg shadow-red-600/20"
              >
                <span>{step === 2 ? 'Save & Preview Plan' : 'Next'}</span>
                <ArrowRight size={15} aria-hidden="true" />
              </button>
            </div>
          </footer>
        ) : null}
      </main>
    </div>
  );
}
