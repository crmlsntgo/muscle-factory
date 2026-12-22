import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { motion as Motion, useReducedMotion } from 'motion/react';
import {
  Activity,
  Apple,
  ArrowRight,
  Beef,
  Calculator,
  CheckCircle2,
  ClipboardList,
  Clock,
  Flame,
  Plus,
  RefreshCw,
  Scale,
  Target,
  UserPlus,
  UtensilsCrossed,
  Zap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useActiveUser } from '../context/useActiveUser';
import { useCalculations } from '../hooks/useCalculations';
import { useTheme } from '../context/useTheme';
import {
  getCalculations,
  getClient,
  getClients,
  getFoodLogs,
  getGymLogAuditLogs,
  getGymLogChangeRequests,
  getGymLogs,
  getManilaTodayStr,
  getMemberships,
  getNutritionLogs,
  getProgressEntries,
  getUserClient,
  getUserGoal,
} from '../services/firestoreService';
import { formatNumber } from '../utils/formatters';
import { ACTIVITY_LEVELS, GOAL_PRESETS } from '../utils/constants';
import { resolveUserTargets, isValidGoalType } from '../utils/resolveUserTargets';
import HelpTip from '../components/Common/HelpTip';
import QuickGuideModal from '../components/Common/QuickGuideModal';
import { OBSERVABILITY_SETTINGS } from '../utils/observabilitySettings';
import { isMembershipExpiringSoon } from '../utils/membership';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts';

const DASHBOARD_DEFAULT_INPUTS = {
  weight: 70,
  weightUnit: 'kg',
  height: 170,
  heightUnit: 'cm',
  age: 25,
  gender: 'male',
  activityLevel: 'moderate',
  goal: 'maintain',
};

const MEMBER_QUICK_LINKS = [
  { label: 'Log Food', to: '/food-log', icon: UtensilsCrossed },
  { label: 'Log Weight', to: '/progress', icon: Scale },
  { label: 'Nutrition Log', to: '/nutrition', icon: Apple },
  { label: 'Calculator', to: '/calculator', icon: Calculator },
];

const parseLogDate = (value) => {
  if (!value || typeof value !== 'string') return null;

  const [year, month, day] = value.split('-').map((part) => Number(part));
  if (!year || !month || !day) return null;

  const parsed = new Date(year, month - 1, day);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed;
};

const getLocalTodayYmd = () => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const toSafeNumber = (value) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const clampPercent = (value) => Math.max(0, Math.min(100, value));

const formatShortYmd = (value) => {
  const parsed = parseLogDate(value);
  if (!parsed) return '—';
  return parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
};

const formatTimestampDate = (value) => {
  if (!value) return '';
  const date = typeof value.toDate === 'function' ? value.toDate() : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
};

function StatCard({ icon, label, value, sub, prominent = false, helpTerm = null }) {
  const IconComponent = icon;
  return (
    <div
      className={`min-w-0 bg-surface rounded-2xl border border-border-subtle p-5 shadow-sm transition-colors tabular-nums ${
        prominent ? 'border-t-2 border-accent pt-[18px]' : ''
      }`}
    >
      <div className="flex items-center gap-3 mb-2 min-w-0">
        <IconComponent className="h-5 w-5 shrink-0 text-accent" aria-hidden="true" />
        <span className="text-text-muted text-sm truncate">{label}</span>
        {helpTerm ? <HelpTip term={helpTerm} /> : null}
      </div>
      <p className="text-2xl font-bold tabular-nums text-text-primary truncate">{value}</p>
      {sub && <p className="text-xs text-text-muted mt-1 tabular-nums break-words">{sub}</p>}
    </div>
  );
}

export default function DashboardPage() {
  const { user, isAdmin, isSuperAdmin } = useAuth();
  const { theme } = useTheme();
  const navigate = useNavigate();
  const { activeUserId, activeUserData } = useActiveUser();
  const { setAllInputs } = useCalculations({ persist: false, cacheKey: null });
  const [client, setClient] = useState(null);
  const [resolvedTargets, setResolvedTargets] = useState(() => resolveUserTargets(null, null));
  const [hasGoal, setHasGoal] = useState(false);
  const [targetsUpdatedAt, setTargetsUpdatedAt] = useState('');
  const [loadingData, setLoadingData] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [dataError, setDataError] = useState(false);
  const [todayFoodLogs, setTodayFoodLogs] = useState([]);
  const [progressEntries, setProgressEntries] = useState([]);
  const [nutritionLogs, setNutritionLogs] = useState([]);
  const [hasProfileGoal, setHasProfileGoal] = useState(false);
  const [welcomeDismissed, setWelcomeDismissed] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const mountedRef = useRef(true);
  const welcomeShownRef = useRef(false);
  const [quickStats, setQuickStats] = useState({
    loading: false,
    pendingApprovals: 0,
    expiringMemberships: 0,
    weeklyVisits: 0,
    weeklyApproved: 0,
    weekDelta: 0,
    weekTrend: 'flat',
    avgCheckIns7: 0,
    noShowRiskRate: 0,
    goalAdherenceRate: 0,
    pendingNutritionApprovals: 0,
    overdueClients: [],
    trackedClients: 0,
  });
  const [ownerWatch, setOwnerWatch] = useState({ requests: [], audit: [], loaded: false });

  const currentUserId = activeUserId || user?.uid;
  const isClientView = Boolean(activeUserId && activeUserId !== user?.uid);
  const localToday = getLocalTodayYmd();
  const manilaToday = getManilaTodayStr();
  const pendingRequestCount = ownerWatch.requests.filter((req) => req.status === 'pending').length;
  const managerEditsToday = ownerWatch.audit.filter(
    (entry) =>
      (entry.action === 'edit_today' || entry.action === 'create_override') &&
      entry.logDate === manilaToday
  ).length;
  const welcomeStorageKey = user?.uid ? `mf_welcome_dismissed_${user.uid}` : null;

  useEffect(() => {
    if (!welcomeStorageKey) {
      setWelcomeDismissed(false);
      return;
    }
    try {
      setWelcomeDismissed(localStorage.getItem(welcomeStorageKey) === 'true');
    } catch {
      setWelcomeDismissed(false);
    }
  }, [welcomeStorageKey]);

  const handleDismissWelcome = () => {
    setWelcomeDismissed(true);
    if (!welcomeStorageKey) return;
    try {
      localStorage.setItem(welcomeStorageKey, 'true');
    } catch {
      // Ignore storage write errors.
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const fetchData = useCallback(async ({ silent = false } = {}) => {
    if (!currentUserId) return;

    if (silent) {
      setRefreshing(true);
    } else {
      setLoadingData(true);
      setClient(null);
      if (isClientView) {
        setAllInputs(DASHBOARD_DEFAULT_INPUTS);
      }
    }

    setDataError(false);

    try {
      const [clientResult, goalResult, calculationsResult, foodResult, progressResult, nutritionResult] =
        await Promise.allSettled([
          isClientView ? getClient(currentUserId) : getUserClient(currentUserId),
          getUserGoal(currentUserId),
          getCalculations(currentUserId, 5),
          getFoodLogs(currentUserId, localToday),
          getProgressEntries(currentUserId, 14),
          getNutritionLogs(currentUserId, 7),
        ]);

      if (!mountedRef.current) return;

      const clientData = clientResult.status === 'fulfilled' ? clientResult.value : null;
      const goalData = goalResult.status === 'fulfilled' ? goalResult.value : null;
      const calculationRows =
        calculationsResult.status === 'fulfilled' && Array.isArray(calculationsResult.value)
          ? calculationsResult.value
          : [];
      const latestCalculation = calculationRows[0] || null;

      setClient(clientData);

      if (
        !isAdmin &&
        !isClientView &&
        clientData &&
        clientData?.onboarding?.status === 'pending'
      ) {
        navigate('/onboarding', { replace: true });
      }

      const nextResolved = resolveUserTargets(goalData, clientData);
      setResolvedTargets(nextResolved);
      setHasProfileGoal(
        Boolean(
          clientData?.statsConfigured === true ||
          (clientData?.statsConfigured !== false &&
            clientData?.goal &&
            clientData?.weight?.value > 0 &&
            clientData?.height?.value > 0)
        )
      );

      setAllInputs({
        ...DASHBOARD_DEFAULT_INPUTS,
        weight: (clientData?.weight?.value ?? 0) > 0 ? clientData.weight.value : DASHBOARD_DEFAULT_INPUTS.weight,
        weightUnit: clientData?.weight?.unit && ['kg', 'lb'].includes(clientData.weight.unit) ? clientData.weight.unit : DASHBOARD_DEFAULT_INPUTS.weightUnit,
        height: (clientData?.height?.value ?? 0) > 0 ? clientData.height.value : DASHBOARD_DEFAULT_INPUTS.height,
        heightUnit: clientData?.height?.unit && ['cm', 'ft'].includes(clientData.height.unit) ? clientData.height.unit : DASHBOARD_DEFAULT_INPUTS.heightUnit,
        age: (clientData?.age ?? 0) > 0 ? clientData.age : DASHBOARD_DEFAULT_INPUTS.age,
        gender:
          clientData?.gender === 'male' || clientData?.gender === 'female' ? clientData.gender : DASHBOARD_DEFAULT_INPUTS.gender,
        activityLevel:
          clientData?.activityLevel && ACTIVITY_LEVELS.some((l) => l.value === clientData.activityLevel)
            ? clientData.activityLevel
            : DASHBOARD_DEFAULT_INPUTS.activityLevel,
        goal: isValidGoalType(nextResolved.goalType) ? nextResolved.goalType : DASHBOARD_DEFAULT_INPUTS.goal,
      });

      const hasStoredCalculation = Boolean(
        latestCalculation && Number.isFinite(Number(latestCalculation.calories))
      );
      setHasGoal(nextResolved.targetCalories > 0 || hasStoredCalculation);
      setTargetsUpdatedAt(formatTimestampDate(nextResolved.updatedAt));

      setTodayFoodLogs(foodResult.status === 'fulfilled' && Array.isArray(foodResult.value) ? foodResult.value : []);
      setProgressEntries(
        progressResult.status === 'fulfilled' && Array.isArray(progressResult.value) ? progressResult.value : []
      );
      setNutritionLogs(
        nutritionResult.status === 'fulfilled' && Array.isArray(nutritionResult.value) ? nutritionResult.value : []
      );

      if (
        [clientResult, goalResult, calculationsResult, foodResult, progressResult, nutritionResult].some(
          (r) => r.status === 'rejected'
        )
      ) {
        console.error('Dashboard data partially failed to load');
      }
    } catch {
      console.error('Failed to load dashboard data');
      if (mountedRef.current) setDataError(true);
    } finally {
      if (mountedRef.current) {
        setLoadingData(false);
        setRefreshing(false);
      }
    }
   }, [currentUserId, isClientView, localToday, setAllInputs, isAdmin, navigate]);

  useEffect(() => {
    if (!currentUserId) return;
    fetchData();
  }, [currentUserId, isClientView, fetchData]);

  useEffect(() => {
    if (!isAdmin || !user?.uid) {
      setQuickStats({
        loading: false,
        pendingApprovals: 0,
        expiringMemberships: 0,
        weeklyVisits: 0,
        weeklyApproved: 0,
        weekDelta: 0,
        weekTrend: 'flat',
        avgCheckIns7: 0,
        noShowRiskRate: 0,
        goalAdherenceRate: 0,
        pendingNutritionApprovals: 0,
        overdueClients: [],
        trackedClients: 0,
      });
      return;
    }

    let cancelled = false;

    const fetchQuickStats = async () => {
      setQuickStats((prev) => ({ ...prev, loading: true }));

      try {
        const [rows, clients, memberships] = await Promise.all([
          getGymLogs(),
          getClients(user.uid),
          getMemberships(),
        ]);

        let watchRequests = [];
        let watchAudit = [];
        if (isSuperAdmin) {
          const [requestsResult, auditResult] = await Promise.allSettled([
            getGymLogChangeRequests(),
            getGymLogAuditLogs(50),
          ]);
          watchRequests =
            requestsResult.status === 'fulfilled' && Array.isArray(requestsResult.value)
              ? requestsResult.value
              : [];
          watchAudit =
            auditResult.status === 'fulfilled' && Array.isArray(auditResult.value)
              ? auditResult.value
              : [];
        }
        const {
          noShowWindowDays,
          adherenceWindowDays,
          overdueLogWindowDays,
          pendingReviewWindowDays,
        } = OBSERVABILITY_SETTINGS;

        const weekStart = new Date();
        weekStart.setHours(0, 0, 0, 0);
        const weekdayOffset = (weekStart.getDay() + 6) % 7;
        weekStart.setDate(weekStart.getDate() - weekdayOffset);
        const weekEnd = new Date(weekStart);
        weekEnd.setDate(weekStart.getDate() + 7);
        const previousWeekStart = new Date(weekStart);
        previousWeekStart.setDate(weekStart.getDate() - 7);

        const gymRowsWithDate = rows
          .map((row) => ({ ...row, parsedDate: parseLogDate(row.date) }))
          .filter((row) => row.status !== 'void')
          .filter((row) => !!row.parsedDate);

        const weeklyRows = gymRowsWithDate.filter(
          (row) => row.parsedDate >= weekStart && row.parsedDate < weekEnd
        );
        const previousWeeklyRows = gymRowsWithDate.filter(
          (row) => row.parsedDate >= previousWeekStart && row.parsedDate < weekStart
        );

        const trailingWeekStart = new Date();
        trailingWeekStart.setHours(0, 0, 0, 0);
        trailingWeekStart.setDate(trailingWeekStart.getDate() - 6);
        const trailingWeekRows = gymRowsWithDate.filter((row) => row.parsedDate >= trailingWeekStart);
        const avgCheckIns7 =
          trailingWeekRows.length > 0
            ? Number((trailingWeekRows.length / 7).toFixed(1))
            : 0;

        const noShowWindowStart = new Date();
        noShowWindowStart.setHours(0, 0, 0, 0);
        noShowWindowStart.setDate(noShowWindowStart.getDate() - (noShowWindowDays - 1));

        const noShowWindowRows = gymRowsWithDate.filter((row) => row.parsedDate >= noShowWindowStart);
        const noShowRows = noShowWindowRows.filter((row) => !row.timeOut).length;
        const noShowRiskRate =
          noShowWindowRows.length > 0 ? Math.round((noShowRows / noShowWindowRows.length) * 100) : 0;

        const adherenceCutoff = new Date();
        adherenceCutoff.setHours(0, 0, 0, 0);
        adherenceCutoff.setDate(adherenceCutoff.getDate() - adherenceWindowDays);

        const overdueCutoff = new Date();
        overdueCutoff.setHours(0, 0, 0, 0);
        overdueCutoff.setDate(overdueCutoff.getDate() - overdueLogWindowDays);

        const pendingCutoff = new Date();
        pendingCutoff.setHours(0, 0, 0, 0);
        pendingCutoff.setDate(pendingCutoff.getDate() - pendingReviewWindowDays);

        const clientSnapshots = await Promise.all(
          clients.map(async (entry) => {
            const logs = await getNutritionLogs(entry.id, 14);
            const sortedLogs = [...logs].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
            const latestLog = sortedLogs[0] || null;
            const latestDate = parseLogDate(latestLog?.date);

            return {
              client: entry,
              latestLog,
              latestDate,
            };
          })
        );

        let pendingNutritionApprovals = 0;
        let adherentClients = 0;
        const overdueClients = [];

        clientSnapshots.forEach(({ client: clientRow, latestLog, latestDate }) => {
          const logReviewStatus =
            latestLog?.reviewStatus || (latestLog?.approved === true ? 'approved' : 'pending');

          if (latestDate && latestDate >= adherenceCutoff) {
            adherentClients += 1;
          }

          if (latestDate && latestDate >= pendingCutoff && logReviewStatus === 'pending') {
            pendingNutritionApprovals += 1;
          }

          if (!latestDate || latestDate < overdueCutoff) {
            overdueClients.push({ id: clientRow.id, name: clientRow.name || 'Unnamed client' });
          }
        });

        const goalAdherenceRate =
          clients.length > 0 ? Math.round((adherentClients / clients.length) * 100) : 0;

        const weekDelta = weeklyRows.length - previousWeeklyRows.length;
        const weekTrend = weekDelta > 0 ? 'up' : weekDelta < 0 ? 'down' : 'flat';
        const expiringMemberships = memberships.filter((record) => {
          return isMembershipExpiringSoon(record);
        }).length;

        if (!cancelled) {
          setQuickStats({
            loading: false,
            pendingApprovals: rows.filter((row) => row.status !== 'void' && !row.approved).length,
            expiringMemberships,
            weeklyVisits: weeklyRows.length,
            weeklyApproved: weeklyRows.filter((row) => !!row.approved).length,
            weekDelta,
            weekTrend,
            avgCheckIns7,
            noShowRiskRate,
            goalAdherenceRate,
            pendingNutritionApprovals,
            overdueClients,
            trackedClients: clients.length,
          });
          setOwnerWatch({ requests: watchRequests, audit: watchAudit, loaded: true });
        }
      } catch {
        console.error('Dashboard quick actions metrics error');
        if (!cancelled) {
          setQuickStats((prev) => ({ ...prev, loading: false }));
        }
      }
    };

    fetchQuickStats();

    return () => {
      cancelled = true;
    };
  }, [isAdmin, user?.uid, isSuperAdmin]);

  const location = useLocation();

  useEffect(() => {
    if (location.state?.welcomeBack && !welcomeShownRef.current) {
      welcomeShownRef.current = true;
      toast.success('Welcome back!');
      window.history.replaceState({}, document.title);
    }
  }, [location.state?.welcomeBack]);

  const displayName = client?.name || (isClientView ? activeUserData?.name : user?.displayName) || 'Athlete';
  const showClientEmptyState = isClientView && !client;
  const approvalRate =
    quickStats.weeklyVisits > 0 ? Math.round((quickStats.weeklyApproved / quickStats.weeklyVisits) * 100) : 0;
  const performanceTone =
    approvalRate >= 80 ? 'text-success' : approvalRate >= 50 ? 'text-warning' : 'text-danger';
  const trendTone =
    quickStats.weekTrend === 'up'
      ? 'text-success bg-success-subtle border-success-border'
      : quickStats.weekTrend === 'down'
        ? 'text-danger bg-danger-subtle border-danger-border'
        : 'text-text-secondary bg-surface-subtle border-border-subtle';
  const trendLabel =
    quickStats.weekTrend === 'up'
      ? `+${quickStats.weekDelta} vs last week`
      : quickStats.weekTrend === 'down'
        ? `${quickStats.weekDelta} vs last week`
        : 'No change vs last week';
  const overduePreview = quickStats.overdueClients.slice(0, 4);

  const quickActions = [
    {
      label: 'New Gym Log',
      description: 'Open attendance logging and create a new member entry.',
      tooltip: 'Create a new gym attendance log.',
      to: '/gym-logs',
      icon: ClipboardList,
      adminOnly: true,
      badge: null,
    },
    {
      label: 'Review Pending Entries',
      description:
        isAdmin && !quickStats.loading
          ? quickStats.pendingApprovals > 0
            ? `${quickStats.pendingApprovals} pending approval${quickStats.pendingApprovals === 1 ? '' : 's'} waiting.`
            : 'Everything is approved right now.'
          : 'Open gym logs and review pending approvals.',
      tooltip: 'Review and approve pending gym logs.',
      to: '/gym-logs',
      icon: ClipboardList,
      adminOnly: true,
      badge: isAdmin ? (quickStats.loading ? '...' : `${quickStats.pendingApprovals}`) : null,
    },
    {
      label: 'Add Client',
      description: 'Create and manage member profiles for coaching.',
      tooltip: 'Open member management.',
      to: '/client',
      icon: UserPlus,
      adminOnly: true,
      badge: null,
    },
    {
      label: 'Go to Memberships',
      description:
        isAdmin && !quickStats.loading
          ? quickStats.expiringMemberships > 0
            ? `${quickStats.expiringMemberships} membership${quickStats.expiringMemberships === 1 ? '' : 's'} nearing expiration.`
            : 'No memberships are near expiration right now.'
          : 'Manage plans, renewals, and upcoming expirations.',
      tooltip: 'Open memberships page.',
      to: '/memberships',
      state:
        isAdmin && quickStats.expiringMemberships > 0
          ? { highlightExpiringMemberships: true }
          : null,
      icon: Flame,
      adminOnly: true,
      badge: isAdmin && quickStats.expiringMemberships > 0 ? `${quickStats.expiringMemberships}` : null,
    },
  ];

  const activeGoals = resolvedTargets;
  const activeMacros = activeGoals.targetMacros;

  const macroData = [
    { name: 'Protein', value: activeMacros.protein, unit: 'g' },
    { name: 'Carbs', value: activeMacros.carbs, unit: 'g' },
    { name: 'Fats', value: activeMacros.fats, unit: 'g' },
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
    protein: activeMacros.protein * 4,
    carbs: activeMacros.carbs * 4,
    fats: activeMacros.fats * 9,
  };
  const macroSum = macroCalories.protein + macroCalories.carbs + macroCalories.fats;
  const macroRoundingDiff = Math.round(macroSum - activeGoals.targetCalories);

  const goalPreset = GOAL_PRESETS[activeGoals.goalType] ?? GOAL_PRESETS.maintain;
  const goalAdjustmentLabel =
    goalPreset.calorieAdjust > 0
      ? `+${goalPreset.calorieAdjust} surplus`
      : goalPreset.calorieAdjust < 0
        ? `${goalPreset.calorieAdjust} deficit`
        : 'maintenance';

  const latestWeightKg = (() => {
    const sortedProgress = [...progressEntries].sort((a, b) =>
      String(a.date || '').localeCompare(String(b.date || ''))
    );
    for (let i = sortedProgress.length - 1; i >= 0; i -= 1) {
      const weight = toSafeNumber(sortedProgress[i].weight);
      if (weight > 0) return weight;
    }
    const profileWeight = toSafeNumber(client?.weight?.value);
    if (profileWeight > 0) {
      return client?.weight?.unit === 'lb' ? profileWeight * 0.453592 : profileWeight;
    }
    return null;
  })();

  const proteinSecondary =
    latestWeightKg != null
      ? `${(activeMacros.protein / latestWeightKg).toFixed(1)} g/kg body weight`
      : `${activeMacros.carbs}g carbs · ${activeMacros.fats}g fats`;

  const todayIntake = todayFoodLogs.reduce(
    (acc, entry) => ({
      calories: acc.calories + toSafeNumber(entry.calories),
      protein: acc.protein + toSafeNumber(entry.protein),
      carbs: acc.carbs + toSafeNumber(entry.carbs),
      fats: acc.fats + toSafeNumber(entry.fats),
    }),
    { calories: 0, protein: 0, carbs: 0, fats: 0 }
  );
  const intakeRemaining = activeGoals.targetCalories - todayIntake.calories;
  const intakeProgressPct =
    activeGoals.targetCalories > 0
      ? clampPercent((todayIntake.calories / activeGoals.targetCalories) * 100)
      : 0;

  const sortedProgressEntries = [...progressEntries].sort((a, b) =>
    String(a.date || '').localeCompare(String(b.date || ''))
  );
  const latestProgress = sortedProgressEntries[sortedProgressEntries.length - 1] || null;
  const previousProgress = sortedProgressEntries[sortedProgressEntries.length - 2] || null;
  const latestWeight = latestProgress ? toSafeNumber(latestProgress.weight) : 0;
  const weightUnit = latestProgress?.unit || 'kg';
  const weightDelta =
    latestProgress && previousProgress
      ? latestWeight - toSafeNumber(previousProgress.weight)
      : null;
  const sparklineEntries = sortedProgressEntries
    .filter((entry) => toSafeNumber(entry.weight) > 0)
    .slice(-7);

  const sortedNutritionLogs = [...nutritionLogs].sort((a, b) =>
    String(b.date || '').localeCompare(String(a.date || '')) ||
    (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0)
  );
  const latestNutritionLog = sortedNutritionLogs[0] || null;
  const latestNutritionStatus = latestNutritionLog
    ? latestNutritionLog.reviewStatus ||
      (latestNutritionLog.approved === true ? 'approved' : 'pending')
    : null;

  const shouldReduce = useReducedMotion();
  const fadeIn = (delay = 0) =>
    shouldReduce
      ? {}
      : {
          initial: { opacity: 0, y: 12 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.35, delay },
        };

  if (loadingData) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-10 w-10 border-2 border-accent border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Greeting */}
      <Motion.div {...fadeIn(0)}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-accent">
              <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
              {isAdmin ? 'ADMIN OVERVIEW' : 'MEMBER OVERVIEW'}
            </p>
            <div className="mt-1 flex items-baseline gap-3 flex-wrap">
              <h1 className="text-2xl font-bold text-text-primary truncate">Welcome back, {displayName}</h1>
              {!showClientEmptyState ? (
                <span className="inline-flex items-center rounded-full border border-accent/30 bg-accent-subtle px-3 py-1 text-xs font-medium text-accent">
                  Goal: <span className="font-semibold capitalize">{goalPreset.label ?? activeGoals.goalType}</span>
                </span>
              ) : null}
            </div>
            {showClientEmptyState ? (
              <p className="text-text-secondary text-sm mt-1">No tracking data has been recorded for this client yet.</p>
            ) : targetsUpdatedAt ? (
              <p className="text-text-muted text-xs mt-1 tabular-nums">Targets updated {targetsUpdatedAt}</p>
            ) : null}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => fetchData({ silent: true })}
              disabled={refreshing}
              aria-label="Refresh dashboard data"
              title="Refresh dashboard data"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border-default bg-surface text-text-secondary transition-colors hover:border-accent hover:text-accent disabled:opacity-50"
            >
              <RefreshCw size={16} className={refreshing ? 'animate-spin' : ''} aria-hidden="true" />
            </button>
            <Link
              to="/calculator"
              className="inline-flex items-center gap-2 rounded-xl border border-border-default bg-surface px-3.5 py-2.5 text-sm font-semibold text-text-primary transition-colors hover:border-accent hover:text-accent"
            >
              <Calculator size={15} aria-hidden="true" />
              <span className="hidden sm:inline">Recalculate</span>
            </Link>
          </div>
        </div>
      </Motion.div>

      {dataError ? (
        <div className="rounded-xl border border-red-500/30 bg-accent-subtle px-4 py-3 text-xs font-medium text-accent flex flex-wrap items-center justify-between gap-2">
          <span>Some dashboard data could not be refreshed. Showing the last available values.</span>
          <button
            type="button"
            onClick={() => fetchData({ silent: true })}
            className="rounded-lg border border-border-default bg-surface px-2.5 py-1 font-semibold text-text-primary hover:border-accent hover:text-accent"
          >
            Retry
          </button>
        </div>
      ) : null}

      {!isAdmin && !isClientView && !welcomeDismissed ? (
        <Motion.div {...fadeIn(0.02)}>
          <section className="min-w-0 overflow-hidden rounded-2xl border border-border-subtle bg-surface p-5 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-accent">New here?</p>
                <h2 className="mt-0.5 text-base font-bold text-text-primary">Get started in 3 steps</h2>
              </div>
              <button
                type="button"
                onClick={handleDismissWelcome}
                className="shrink-0 rounded-lg border border-border-default bg-surface px-2.5 py-1 text-xs font-semibold text-text-secondary transition-colors hover:border-accent hover:text-accent"
              >
                Dismiss
              </button>
            </div>

            <ul className="mt-4 space-y-2">
              {[
                {
                  done: hasProfileGoal,
                  label: 'Set your body stats & goal',
                  to: '/profile',
                },
                {
                  done: todayFoodLogs.length > 0,
                  label: "Log today's first food",
                  to: '/food-log',
                },
                {
                  done: nutritionLogs.length > 0,
                  label: 'Review your macro split',
                  to: '/nutrition',
                },
              ].map((item, index) => (
                <li key={item.label}>
                  <Link
                    to={item.to}
                    className="flex items-center gap-2.5 rounded-xl border border-border-subtle bg-surface-muted/50 px-3 py-2 text-sm transition-colors hover:border-accent"
                  >
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                        item.done
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : 'bg-accent-subtle text-accent'
                      }`}
                      aria-label={item.done ? 'Completed' : `Step ${index + 1}`}
                    >
                      {item.done ? <CheckCircle2 size={12} aria-hidden="true" /> : index + 1}
                    </span>
                    <span className={`min-w-0 flex-1 ${item.done ? 'text-text-muted line-through' : 'text-text-primary'}`}>
                      {item.label}
                    </span>
                    <ArrowRight size={13} className="shrink-0 text-text-muted" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] text-text-muted">Unsure what BMR, TDEE, or macros mean? Open the quick guide.</p>
              <button
                type="button"
                onClick={() => setGuideOpen(true)}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-border-default bg-surface px-3 py-1.5 text-xs font-semibold text-text-primary transition-colors hover:border-accent hover:text-accent"
              >
                Open Quick Guide
              </button>
            </div>
          </section>
        </Motion.div>
      ) : null}

      {isAdmin && (
        <Motion.div {...fadeIn(0.05)}>
          <section className="bg-surface rounded-2xl border border-border-subtle p-5 md:p-6 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-accent">Data Observability</p>
                <h2 className="mt-1 text-lg font-semibold text-text-primary">Gym Operations Pulse</h2>
                <p className="mt-1 text-sm text-text-secondary">
                  Monitor attendance flow, risk indicators, and client logging health in one place.
                </p>
              </div>

              <div className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold tabular-nums ${trendTone}`}>
                {quickStats.weekTrend === 'up' ? 'Trending up' : quickStats.weekTrend === 'down' ? 'Trending down' : 'Stable'}
              </div>
            </div>

            {quickStats.loading ? (
              <p className="mt-4 text-sm text-text-secondary">Syncing gym and nutrition metrics...</p>
            ) : (
              <>
                <div className="mt-5 rounded-xl border border-border-subtle bg-surface p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-text-primary">Quick Win KPIs</p>
                      <p className="text-xs text-text-muted">Operational indicators from recent gym and nutrition activity.</p>
                    </div>
                    <p className="text-xs font-semibold text-text-muted tabular-nums">{trendLabel}</p>
                  </div>

                  <div className="mt-3 grid gap-3 sm:grid-cols-3">
                    <div className="rounded-lg bg-surface-subtle px-4 py-3 border border-border-subtle" title="Average check-ins recorded per day across the last 7 days.">
                      <p className="text-[11px] uppercase tracking-wide text-text-muted font-semibold">7-day avg check-ins</p>
                      <p className="mt-1 text-2xl sm:text-3xl font-black tabular-nums text-text-primary">{quickStats.avgCheckIns7}</p>
                    </div>
                    <div className="rounded-lg bg-surface-subtle px-4 py-3 border border-border-subtle" title="Entries with missing time-out in the last 14 days.">
                      <p className="text-[11px] uppercase tracking-wide text-text-muted font-semibold">No-show risk rate</p>
                      <p className="mt-1 text-2xl sm:text-3xl font-black tabular-nums text-text-primary">{quickStats.noShowRiskRate}%</p>
                    </div>
                    <div className="rounded-lg bg-surface-subtle px-4 py-3 border border-border-subtle" title="Clients with nutrition logs submitted in the last 48 hours.">
                      <p className="text-[11px] uppercase tracking-wide text-text-muted font-semibold">Goal adherence</p>
                      <p className="mt-1 text-2xl sm:text-3xl font-black tabular-nums text-text-primary">{quickStats.goalAdherenceRate}%</p>
                    </div>
                  </div>
                </div>

                <div className="mt-4 grid gap-4 md:grid-cols-2">
                  <div className="rounded-xl border border-border-subtle bg-surface p-4">
                    <p className="text-sm font-semibold text-text-primary">Pending Nutrition Approvals</p>
                    <p className="mt-1 text-2xl font-black tabular-nums text-accent">{quickStats.pendingNutritionApprovals}</p>
                    <p className="mt-1 text-xs text-text-muted">
                      Latest submissions awaiting coach review from tracked clients.
                    </p>
                    <Link
                      to="/nutrition"
                      className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-accent transition-colors duration-200 hover:text-accent-hover"
                    >
                      Open nutrition page
                      <ArrowRight className="h-3 w-3" />
                    </Link>
                  </div>

                  <div className="rounded-xl border border-border-subtle bg-surface p-4">
                    <p className="text-sm font-semibold text-text-primary">Clients With Overdue Log</p>
                    <div className="mt-1 border-l-2 border-accent pl-3">
                      <p className="text-2xl font-black tabular-nums text-accent">
                        {quickStats.overdueClients.length}
                        <span className="ml-2 text-xs font-semibold text-text-muted">of {quickStats.trackedClients}</span>
                      </p>
                    </div>
                    <p className="mt-1 text-xs text-text-muted">No nutrition update in the last 3 days.</p>

                    {overduePreview.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {overduePreview.map((entry) => (
                          <span
                            key={entry.id}
                            className="inline-flex items-center rounded-full bg-surface-muted px-2.5 py-1 text-xs font-medium capitalize text-text-secondary"
                          >
                            {entry.name}
                          </span>
                        ))}
                      </div>
                    )}

                    <Link
                      to="/client"
                      className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-accent transition-colors duration-200 hover:text-accent-hover"
                    >
                      Review clients
                      <ArrowRight className="h-3 w-3" />
                     </Link>
                  </div>
                </div>
              </>
            )}
            {isSuperAdmin ? (
              <div className="mt-5 rounded-xl border border-border-subtle bg-surface p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <p className="text-sm font-semibold text-text-primary">Owner Watchlist</p>
                  <p className="text-xs text-text-muted tabular-nums">
                    {ownerWatch.loaded ? 'Synced from attendance' : 'Syncing…'}
                  </p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Link
                    to="/gym-logs?tab=requests"
                    className={`group rounded-xl border p-4 transition-colors ${
                      pendingRequestCount > 0
                        ? 'border-amber-500/40 bg-[rgba(245,158,11,0.08)] hover:border-amber-500'
                        : 'border-border-subtle bg-surface-muted/40 hover:border-border-default'
                    }`}
                  >
                    <p className="text-[11px] uppercase tracking-wide font-semibold text-text-muted">
                      Pending Change Requests
                    </p>
                    <p className="mt-1 text-2xl font-black tabular-nums text-text-primary">
                      {pendingRequestCount}
                    </p>
                    <p className="mt-1 text-xs text-text-secondary">Awaiting owner review</p>
                  </Link>
                  <Link
                    to="/gym-logs?tab=audit"
                    className="group rounded-xl border border-border-subtle bg-surface-muted/40 p-4 transition-colors hover:border-border-default"
                  >
                    <p className="text-[11px] uppercase tracking-wide font-semibold text-text-muted">
                      Manager Edits &amp; Overrides Today
                    </p>
                    <p className="mt-1 text-2xl font-black tabular-nums text-text-primary">
                      {managerEditsToday}
                    </p>
                    <p className="mt-1 text-xs text-text-secondary">Audited manager actions today</p>
                  </Link>
                </div>
              </div>
            ) : null}
          </section>
        </Motion.div>
      )}

      {isAdmin && (
        <Motion.div {...fadeIn(0.1)}>
          <section className="bg-surface rounded-2xl border border-border-subtle p-5 md:p-6 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-accent">Quick Actions</p>
                <h2 className="mt-1 text-lg font-semibold text-text-primary">Jump into your most common tasks</h2>
                <p className="mt-1 text-sm text-text-secondary">
                  Reduce clicks by jumping straight into logging, approvals, member onboarding, and nutrition tracking.
                </p>
              </div>

              <div className="min-w-[220px] rounded-xl border border-accent-muted bg-accent-subtle px-4 py-3">
                <p className="text-xs font-semibold uppercase tracking-widest text-accent">Weekly Performance</p>
                {quickStats.loading ? (
                  <p className="mt-2 text-sm text-text-secondary">Syncing latest gym log totals...</p>
                ) : (
                  <>
                    <p className={`mt-2 text-2xl font-black tabular-nums ${performanceTone}`}>{quickStats.weeklyVisits}</p>
                    <p className="text-xs text-text-muted">total gym visits this week</p>
                    <p className="mt-1 text-xs text-text-muted tabular-nums">
                      {quickStats.weeklyApproved} approved · {approvalRate}% approval rate
                    </p>
                  </>
                )}
              </div>
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {quickActions.map((action) => {
                const ActionIcon = action.icon;

                return (
                  <Link
                    key={action.label}
                    to={action.to}
                    state={action.state || undefined}
                    title={action.tooltip}
                    className="group rounded-xl border border-border-subtle bg-surface px-4 py-3 transition-all duration-200 hover:-translate-y-0.5 hover:border-red-500/40 hover:shadow-sm"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-accent-subtle text-accent">
                        <ActionIcon className="text-lg" />
                      </span>
                      {action.badge !== null && (
                        <span className="inline-flex min-w-[2.25rem] items-center justify-center rounded-full bg-red-600 px-2 py-0.5 text-xs font-semibold tabular-nums text-white">
                          {action.badge}
                        </span>
                      )}
                    </div>
                    <p className="mt-3 text-sm font-semibold text-text-primary">{action.label}</p>
                    <p className="mt-1 text-xs text-text-muted">{action.description}</p>
                    <span className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-accent opacity-0 transition-opacity duration-200 group-hover:opacity-100">
                      Open
                      <ArrowRight className="h-3 w-3" />
                    </span>
                  </Link>
                );
              })}
            </div>
          </section>
        </Motion.div>
      )}

      {showClientEmptyState && (
        <Motion.div {...fadeIn(0.15)}>
          <div className="bg-surface rounded-2xl border border-border-subtle p-8 shadow-sm text-center">
            <h2 className="text-lg font-semibold text-text-primary">No Client Records Yet</h2>
            <p className="text-text-muted mt-2 text-sm">
              Ask the admin to save calculations, progress, or nutrition entries for this client to populate the dashboard.
            </p>
          </div>
        </Motion.div>
      )}

      {!showClientEmptyState && !hasGoal && (
        <Motion.div {...fadeIn(0.2)}>
          <div className="bg-surface rounded-2xl border border-border-subtle p-6 sm:p-8 shadow-sm">
            <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-accent-subtle text-accent mb-3">
                  <Target size={20} aria-hidden="true" />
                </span>
                <h2 className="text-lg font-bold text-text-primary">Set up your daily targets</h2>
                <p className="mt-1 text-sm text-text-secondary max-w-xl">
                  Save your body stats and goal in the Calculator to unlock your calorie target, macro split, and daily intake tracking.
                </p>
              </div>
              <Link
                to="/calculator"
                className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-red-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm shadow-red-600/20 transition-colors hover:bg-red-500"
              >
                <Calculator size={15} aria-hidden="true" />
                Open Calculator
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </Motion.div>
      )}

      {!showClientEmptyState && hasGoal && (
        <>
          <Motion.div {...fadeIn(0.2)}>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <StatCard icon={Flame} label="BMR" value={formatNumber(activeGoals.bmr)} sub="kcal / day at rest" helpTerm="bmr" />
              <StatCard icon={Zap} label="TDEE" value={formatNumber(activeGoals.tdee)} sub="kcal / day total" helpTerm="tdee" />
              <StatCard
                icon={Target}
                label="Daily Target"
                value={formatNumber(activeGoals.targetCalories)}
                sub={`kcal / day · ${goalAdjustmentLabel}`}
                prominent
                helpTerm="dailyTarget"
              />
              <StatCard
                icon={Beef}
                label="Protein"
                value={`${activeMacros.protein}g`}
                sub={proteinSecondary}
                helpTerm="protein"
              />
            </div>
          </Motion.div>

          {/* Today & Progress Strip */}
          <Motion.div {...fadeIn(0.22)}>
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
              {/* Today's Intake */}
              <div className="min-w-0 overflow-hidden bg-surface rounded-2xl border border-border-subtle p-5 shadow-sm flex flex-col">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="text-sm font-bold text-text-primary flex items-center gap-2">
                      <UtensilsCrossed size={15} className="text-accent shrink-0" aria-hidden="true" />
                      Today&apos;s Intake
                    </h2>
                    <p className="text-[11px] text-text-muted tabular-nums mt-0.5">{formatShortYmd(localToday)}</p>
                  </div>
                  <span className="shrink-0 inline-flex items-center rounded-full border border-border-subtle bg-surface-muted px-2.5 py-0.5 text-[11px] font-semibold text-text-secondary tabular-nums">
                    {todayFoodLogs.length} {todayFoodLogs.length === 1 ? 'meal' : 'meals'}
                  </span>
                </div>

                <div className="mt-4">
                  <p className="text-xl font-black tabular-nums text-text-primary">
                    {formatNumber(todayIntake.calories)}
                    <span className="text-sm font-semibold text-text-muted"> / {formatNumber(activeGoals.targetCalories)} kcal</span>
                  </p>
                  <p className={`mt-0.5 text-xs font-medium tabular-nums ${intakeRemaining < 0 ? 'text-danger' : 'text-text-muted'}`}>
                    {intakeRemaining < 0
                      ? `${formatNumber(Math.abs(intakeRemaining))} kcal over`
                      : `${formatNumber(intakeRemaining)} kcal remaining`}
                  </p>
                  <div className="mt-2.5 h-2.5 rounded-full overflow-hidden bg-surface-muted">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${intakeRemaining < 0 ? 'bg-red-600' : 'bg-accent'}`}
                      style={{ width: `${intakeProgressPct}%` }}
                    />
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-3 gap-2.5">
                  {[
                    { label: 'Protein', logged: todayIntake.protein, target: activeMacros.protein, color: macroColors.protein },
                    { label: 'Carbs', logged: todayIntake.carbs, target: activeMacros.carbs, color: macroColors.carbs },
                    { label: 'Fats', logged: todayIntake.fats, target: activeMacros.fats, color: macroColors.fats },
                  ].map((macro) => {
                    const pct = macro.target > 0 ? clampPercent((macro.logged / macro.target) * 100) : 0;
                    return (
                      <div key={macro.label} className="min-w-0">
                        <p className="text-[11px] font-semibold text-text-secondary truncate">{macro.label}</p>
                        <p className="text-xs font-bold text-text-primary tabular-nums truncate">
                          {formatNumber(macro.logged)}<span className="font-medium text-text-muted">/{formatNumber(macro.target)}g</span>
                        </p>
                        <div className="mt-1 h-1.5 rounded-full overflow-hidden bg-surface-muted">
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{ width: `${pct}%`, backgroundColor: macro.color }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="mt-auto pt-4 flex items-center justify-between gap-2">
                  {todayFoodLogs.length === 0 ? (
                    <p className="text-[11px] text-text-muted">No meals logged today yet</p>
                  ) : (
                    <span className="text-[11px] text-text-muted">Synced from Food Log</span>
                  )}
                  <Link
                    to="/food-log"
                    className="shrink-0 inline-flex items-center gap-1.5 rounded-lg border border-border-default bg-surface px-3 py-1.5 text-xs font-semibold text-text-primary transition-colors hover:border-accent hover:text-accent"
                  >
                    <Plus size={13} aria-hidden="true" />
                    Log Food
                  </Link>
                </div>
              </div>

              {/* Weight Progress */}
              <div className="min-w-0 overflow-hidden bg-surface rounded-2xl border border-border-subtle p-5 shadow-sm flex flex-col">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="text-sm font-bold text-text-primary flex items-center gap-2">
                      <Scale size={15} className="text-accent shrink-0" aria-hidden="true" />
                      Weight Progress
                    </h2>
                    <p className="text-[11px] text-text-muted tabular-nums mt-0.5">
                      {latestProgress ? `Last logged ${formatShortYmd(latestProgress.date)}` : 'No weigh-ins yet'}
                    </p>
                  </div>
                  {weightDelta != null ? (
                    <span
                      className={`shrink-0 inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                        Math.abs(weightDelta) < 0.05
                          ? 'border-border-subtle bg-surface-muted text-text-secondary'
                          : weightDelta > 0
                            ? 'border-amber-500/30 bg-[rgba(245,158,11,0.12)] text-amber-500'
                            : 'border-emerald-500/30 bg-[rgba(16,185,129,0.12)] text-emerald-500'
                      }`}
                    >
                      {Math.abs(weightDelta) < 0.05
                        ? 'No change'
                        : `${weightDelta > 0 ? '+' : '−'}${Math.abs(weightDelta).toFixed(1)} ${weightUnit}`}
                    </span>
                  ) : null}
                </div>

                <div className="mt-4">
                  {latestProgress && latestWeight > 0 ? (
                    <p className="text-2xl font-black tabular-nums text-text-primary">
                      {latestWeight.toFixed(1)}
                      <span className="text-sm font-semibold text-text-muted"> {weightUnit}</span>
                    </p>
                  ) : (
                    <p className="text-sm font-semibold text-text-muted">No weight recorded yet</p>
                  )}
                </div>

                <div className="mt-4 h-16 min-w-0">
                  {sparklineEntries.length >= 2 ? (
                    (() => {
                      const weights = sparklineEntries.map((entry) => toSafeNumber(entry.weight));
                      const minWeight = Math.min(...weights);
                      const maxWeight = Math.max(...weights);
                      const range = maxWeight - minWeight || 1;
                      const points = weights
                        .map((weight, index) => {
                          const x = weights.length === 1 ? 50 : (index / (weights.length - 1)) * 100;
                          const y = 28 - ((weight - minWeight) / range) * 24;
                          return `${x.toFixed(2)},${y.toFixed(2)}`;
                        })
                        .join(' ');
                      return (
                        <svg viewBox="0 0 100 32" preserveAspectRatio="none" className="w-full h-full" role="img" aria-label="Weight trend">
                          <polyline
                            fill="none"
                            stroke={macroColors.carbs}
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            vectorEffect="non-scaling-stroke"
                            points={points}
                          />
                        </svg>
                      );
                    })()
                  ) : (
                    <div className="h-full flex items-center justify-center rounded-lg border border-dashed border-border-default text-[11px] text-text-muted">
                      Log at least 2 weigh-ins to see your trend
                    </div>
                  )}
                </div>

                <div className="mt-auto pt-4 flex items-center justify-end">
                  <Link
                    to="/progress"
                    className="shrink-0 inline-flex items-center gap-1.5 rounded-lg border border-border-default bg-surface px-3 py-1.5 text-xs font-semibold text-text-primary transition-colors hover:border-accent hover:text-accent"
                  >
                    <Plus size={13} aria-hidden="true" />
                    Log Weight
                  </Link>
                </div>
              </div>

              {/* Nutrition Check-in & Quick Actions */}
              <div className="min-w-0 overflow-hidden bg-surface rounded-2xl border border-border-subtle p-5 shadow-sm flex flex-col">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="text-sm font-bold text-text-primary flex items-center gap-2">
                      <Activity size={15} className="text-accent shrink-0" aria-hidden="true" />
                      Nutrition Check-in
                    </h2>
                    <p className="text-[11px] text-text-muted tabular-nums mt-0.5">
                      {latestNutritionLog ? `Last logged ${formatShortYmd(latestNutritionLog.date)}` : 'No check-ins yet'}
                    </p>
                  </div>
                  {latestNutritionStatus ? (
                    <span
                      className={`shrink-0 inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold capitalize ${
                        latestNutritionStatus === 'approved'
                          ? 'border-emerald-500/30 bg-[rgba(16,185,129,0.12)] text-emerald-500'
                          : latestNutritionStatus === 'rejected'
                            ? 'border-red-500/30 bg-accent-subtle text-accent'
                            : 'border-amber-500/30 bg-[rgba(245,158,11,0.12)] text-amber-500'
                      }`}
                    >
                      {latestNutritionStatus === 'approved' ? <CheckCircle2 size={11} aria-hidden="true" /> : null}
                      {latestNutritionStatus}
                    </span>
                  ) : null}
                </div>

                <div className="mt-4">
                  {latestNutritionLog ? (
                    <>
                      <p className="text-xl font-black tabular-nums text-text-primary">
                        {formatNumber(latestNutritionLog.totalCalories)}
                        <span className="text-sm font-semibold text-text-muted"> kcal</span>
                      </p>
                      <p className="mt-1 text-xs text-text-secondary tabular-nums">
                        {formatNumber(latestNutritionLog.protein)}g P · {formatNumber(latestNutritionLog.carbs)}g C · {formatNumber(latestNutritionLog.fats)}g F
                      </p>
                    </>
                  ) : (
                    <p className="text-sm font-semibold text-text-muted flex items-center gap-2">
                      <Clock size={14} aria-hidden="true" />
                      No nutrition check-ins yet
                    </p>
                  )}
                </div>

                <div className="mt-auto pt-4 grid grid-cols-2 gap-2">
                  {MEMBER_QUICK_LINKS.map((link) => {
                    const LinkIcon = link.icon;
                    return (
                      <Link
                        key={link.label}
                        to={link.to}
                        className="inline-flex min-w-0 items-center gap-2 rounded-lg border border-border-subtle bg-surface-muted/60 px-3 py-2 text-xs font-semibold text-text-secondary transition-colors hover:border-accent hover:text-accent"
                      >
                        <LinkIcon size={13} className="shrink-0" aria-hidden="true" />
                        <span className="truncate">{link.label}</span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            </div>
          </Motion.div>

          {/* Macro Split & Calorie Breakdown */}
          <Motion.div {...fadeIn(0.25)}>
            <div className="grid md:grid-cols-2 lg:grid-cols-[0.95fr_1.05fr] gap-5 items-stretch">
              <div className="min-w-0 overflow-hidden bg-surface rounded-2xl border border-border-subtle p-6 shadow-sm flex flex-col">
                <h2 className="text-lg font-semibold text-text-primary mb-4 flex items-center gap-2">Macro Split <HelpTip term="macroSplit" /></h2>
                <div className="relative h-64 min-w-0">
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
                    <p className="text-2xl font-black tabular-nums text-text-primary">{formatNumber(activeGoals.targetCalories)}</p>
                    <p className="text-xs text-text-muted tabular-nums">kcal / day</p>
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-text-muted">
                  {macroData.map((entry, i) => (
                    <div key={entry.name} className="flex items-center gap-1.5 tabular-nums">
                      <span className="h-3 w-3 rounded-full" style={{ backgroundColor: chartColors[i] }} aria-hidden="true" />
                      <span>{entry.name}</span>
                      <span className="font-semibold text-text-secondary">{entry.value}g</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="min-w-0 overflow-hidden bg-surface rounded-2xl border border-border-subtle p-6 shadow-sm flex flex-col">
                <h2 className="text-lg font-semibold text-text-primary mb-4">Calorie Breakdown</h2>
                <div className="space-y-5">
                  {[
                    { label: 'Protein', grams: activeMacros.protein, cal: macroCalories.protein, key: 'protein' },
                    { label: 'Carbs', grams: activeMacros.carbs, cal: macroCalories.carbs, key: 'carbs' },
                    { label: 'Fats', grams: activeMacros.fats, cal: macroCalories.fats, key: 'fats' },
                  ].map((m) => {
                    const pct = activeGoals.targetCalories > 0 ? Math.round((m.cal / activeGoals.targetCalories) * 100) : 0;
                    return (
                      <div key={m.label} className="min-w-0">
                        <div className="flex justify-between gap-2 text-sm mb-1">
                          <span className="text-text-secondary font-medium">{m.label}</span>
                          <span className="text-text-muted tabular-nums text-right">
                            {m.grams}g · {formatNumber(m.cal)} kcal ({pct}%)
                          </span>
                        </div>
                        <div className="h-2.5 rounded-full overflow-hidden bg-surface-muted">
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{ width: `${clampPercent(pct)}%`, backgroundColor: macroColors[m.key] }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="mt-5 grid grid-cols-3 gap-2 rounded-xl border border-border-subtle bg-surface-muted/60 p-3 text-center">
                  {[
                    { label: 'Protein kcal', value: macroCalories.protein, pct: activeGoals.targetCalories > 0 ? Math.round((macroCalories.protein / activeGoals.targetCalories) * 100) : 0 },
                    { label: 'Carbs kcal', value: macroCalories.carbs, pct: activeGoals.targetCalories > 0 ? Math.round((macroCalories.carbs / activeGoals.targetCalories) * 100) : 0 },
                    { label: 'Fats kcal', value: macroCalories.fats, pct: activeGoals.targetCalories > 0 ? Math.round((macroCalories.fats / activeGoals.targetCalories) * 100) : 0 },
                  ].map((item) => (
                    <div key={item.label} className="min-w-0">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-text-muted truncate">{item.label}</p>
                      <p className="mt-0.5 text-sm font-bold text-text-primary tabular-nums">{formatNumber(item.value)}</p>
                      <p className="text-[11px] text-text-muted tabular-nums">{item.pct}%</p>
                    </div>
                  ))}
                </div>

                <div className="mt-auto pt-4 border-t border-border-subtle flex justify-between text-xs font-semibold text-text-secondary tabular-nums">
                  <span>Total from macros</span>
                  <span>{formatNumber(macroSum)} kcal</span>
                </div>
                {Math.abs(macroRoundingDiff) > 0 ? (
                  <p className="mt-1 text-[11px] text-text-muted tabular-nums">
                    Rounded to nearest gram · {formatNumber(Math.abs(macroRoundingDiff))} kcal {macroRoundingDiff > 0 ? 'above' : 'below'} target
                  </p>
                ) : null}
              </div>
            </div>
          </Motion.div>
        </>
      )}

      <QuickGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} theme={theme} />
    </div>
  );
}
