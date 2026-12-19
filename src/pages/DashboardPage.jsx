import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import toast from 'react-hot-toast';
import { motion as Motion, useReducedMotion } from 'motion/react';
import { ArrowRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useActiveUser } from '../context/useActiveUser';
import { useCalculations } from '../hooks/useCalculations';
import { useTheme } from '../context/useTheme';
import {
  getClient,
  getClients,
  getGymLogs,
  getMemberships,
  getNutritionLogs,
  getUserClient,
} from '../services/firestoreService';
import { formatNumber } from '../utils/formatters';
import { GOAL_PRESETS } from '../utils/constants';
import { OBSERVABILITY_SETTINGS } from '../utils/observabilitySettings';
import { isMembershipExpiringSoon } from '../utils/membership';
import { FaUserPlus } from 'react-icons/fa';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts';
import {
  HiOutlineClipboardList,
  HiOutlineFire,
  HiOutlineLightningBolt,
  HiOutlinePlus,
  HiOutlineScale,
  HiOutlineTrendingUp,
} from 'react-icons/hi';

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

const parseLogDate = (value) => {
  if (!value || typeof value !== 'string') return null;

  const [year, month, day] = value.split('-').map((part) => Number(part));
  if (!year || !month || !day) return null;

  const parsed = new Date(year, month - 1, day);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed;
};

function StatCard({ icon, label, value, sub, prominent = false }) {
  const IconComponent = icon;
  return (
    <div
      className={`bg-surface rounded-2xl border border-border-subtle p-5 shadow-sm transition-colors ${
        prominent ? 'border-t-2 border-accent pt-[18px]' : ''
      }`}
    >
      <div className="flex items-center gap-3 mb-2">
        <IconComponent className="text-2xl text-accent" />
        <span className="text-text-muted text-sm">{label}</span>
      </div>
      <p className="text-2xl font-bold tabular-nums text-text-primary">{value}</p>
      {sub && <p className="text-xs text-text-muted mt-1 tabular-nums">{sub}</p>}
    </div>
  );
}

export default function DashboardPage() {
  const { user, isAdmin } = useAuth();
  const { theme } = useTheme();
  const { activeUserId, activeUserData } = useActiveUser();
  const { inputs, results, setAllInputs } = useCalculations({ persist: false, cacheKey: null });
  const [client, setClient] = useState(null);
  const [loadingData, setLoadingData] = useState(true);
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

  const currentUserId = activeUserId || user?.uid;
  const isClientView = activeUserId && activeUserId !== user?.uid;

  const fetchData = async () => {
    if (!currentUserId) return;

    setLoadingData(true);
    setClient(null);

    if (isClientView) {
      // Clear previous account metrics while loading client-specific records.
      setAllInputs(DASHBOARD_DEFAULT_INPUTS);
    }

    try {
      const clientData = await (isClientView ? getClient(currentUserId) : getUserClient(currentUserId));

      setClient(clientData);

      // Sync client data into dashboard metric inputs.
      if (clientData) {
        setAllInputs({
          ...DASHBOARD_DEFAULT_INPUTS,
          weight: clientData.weight?.value ?? DASHBOARD_DEFAULT_INPUTS.weight,
          weightUnit: clientData.weight?.unit ?? DASHBOARD_DEFAULT_INPUTS.weightUnit,
          height: clientData.height?.value ?? DASHBOARD_DEFAULT_INPUTS.height,
          heightUnit: clientData.height?.unit ?? DASHBOARD_DEFAULT_INPUTS.heightUnit,
          age: clientData.age ?? DASHBOARD_DEFAULT_INPUTS.age,
          gender: clientData.gender ?? DASHBOARD_DEFAULT_INPUTS.gender,
          activityLevel: clientData.activityLevel ?? DASHBOARD_DEFAULT_INPUTS.activityLevel,
          goal: clientData.goal ?? DASHBOARD_DEFAULT_INPUTS.goal,
        });
      }
    } catch (err) {
      console.error('Dashboard fetch error', err);
    } finally {
      setLoadingData(false);
    }
  };

  useEffect(() => {
    if (!currentUserId) return;
    fetchData();
  }, [currentUserId, isClientView]);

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
            pendingApprovals: rows.filter((row) => !row.approved).length,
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
        }
      } catch (err) {
        console.error('Dashboard quick actions metrics error', err);
        if (!cancelled) {
          setQuickStats((prev) => ({ ...prev, loading: false }));
        }
      }
    };

    fetchQuickStats();

    return () => {
      cancelled = true;
    };
  }, [isAdmin, user?.uid]);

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
      icon: HiOutlinePlus,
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
      icon: HiOutlineClipboardList,
      adminOnly: true,
      badge: isAdmin ? (quickStats.loading ? '...' : `${quickStats.pendingApprovals}`) : null,
    },
    {
      label: 'Add Client',
      description: 'Create and manage member profiles for coaching.',
      tooltip: 'Open member management.',
      to: '/client',
      icon: FaUserPlus,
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
      icon: HiOutlineFire,
      adminOnly: true,
      badge: isAdmin && quickStats.expiringMemberships > 0 ? `${quickStats.expiringMemberships}` : null,
    },
  ];

  const macroData = [
    { name: 'Protein', value: results.macros.protein, unit: 'g' },
    { name: 'Carbs', value: results.macros.carbs, unit: 'g' },
    { name: 'Fats', value: results.macros.fats, unit: 'g' },
  ];

  const macroColors =
    theme === 'dark'
      ? { protein: '#ef4444', carbs: '#e2e8f0', fats: '#f59e0b' }
      : { protein: '#dc2626', carbs: '#1e293b', fats: '#d97706' };
  const chartColors = [macroColors.protein, macroColors.carbs, macroColors.fats];

  const tooltipCard =
    theme === 'dark'
      ? { backgroundColor: '#09090d', border: 'none', borderRadius: 8 }
      : { backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8 };
  const tooltipText = theme === 'dark' ? '#f8fafc' : '#0f172a';

  const totalMacroKcal =
    results.macros.protein * 4 + results.macros.carbs * 4 + results.macros.fats * 9;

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
        <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-red-600" />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Greeting */}
      <Motion.div {...fadeIn(0)}>
        <div>
          <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-accent">
            <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
            {isAdmin ? 'ADMIN OVERVIEW' : 'MEMBER OVERVIEW'}
          </p>
          <div className="mt-1 flex items-baseline gap-3 flex-wrap">
            <h1 className="text-2xl font-bold text-text-primary">Welcome back, {displayName}</h1>
            {!showClientEmptyState ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/30 bg-accent-subtle px-3 py-1 text-xs font-medium text-accent">
                <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
                Goal: <span className="font-semibold capitalize">{GOAL_PRESETS[inputs.goal]?.label ?? inputs.goal}</span>
              </span>
            ) : null}
          </div>
          {showClientEmptyState ? (
            <p className="text-text-secondary text-sm mt-1">No tracking data has been recorded for this client yet.</p>
          ) : null}
        </div>
      </Motion.div>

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

      {!showClientEmptyState && (
        <Motion.div {...fadeIn(0.2)}>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard icon={HiOutlineFire} label="BMR" value={formatNumber(results.bmr)} sub="kcal / day at rest" />
            <StatCard icon={HiOutlineLightningBolt} label="TDEE" value={formatNumber(results.tdee)} sub="kcal / day total" />
            <StatCard icon={HiOutlineScale} label="Daily Target" value={formatNumber(results.calories)} sub={`${results.surplus >= 0 ? '+' : ''}${results.surplus} kcal`} prominent />
            <StatCard icon={HiOutlineTrendingUp} label="Protein" value={`${results.macros.protein}g`} sub={`${results.macros.carbs}g carbs · ${results.macros.fats}g fats`} />
          </div>
        </Motion.div>
      )}

      {!showClientEmptyState && (
        <Motion.div {...fadeIn(0.25)}>
          <div className="grid md:grid-cols-2 lg:grid-cols-[0.95fr_1.05fr] gap-5">
            <div className="min-w-0 bg-surface rounded-2xl border border-border-subtle p-6 shadow-sm">
              <h2 className="text-lg font-semibold text-text-primary mb-4">Macro Split</h2>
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
                      stroke="none"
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
              <div className="mt-4 flex flex-wrap items-center justify-center gap-6 text-xs text-text-muted">
                {macroData.map((entry, i) => (
                  <div key={entry.name} className="flex items-center gap-1.5 tabular-nums">
                    <span className="h-3 w-3 rounded-full" style={{ backgroundColor: chartColors[i] }} aria-hidden="true" />
                    <span>{entry.name}</span>
                    <span>{entry.value}g</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="min-w-0 bg-surface rounded-2xl border border-border-subtle p-6 shadow-sm">
              <h2 className="text-lg font-semibold text-text-primary mb-4">Calorie Breakdown</h2>
              <div className="space-y-5">
                {[
                  { label: 'Protein', grams: results.macros.protein, cal: results.macros.protein * 4, key: 'protein' },
                  { label: 'Carbs', grams: results.macros.carbs, cal: results.macros.carbs * 4, key: 'carbs' },
                  { label: 'Fats', grams: results.macros.fats, cal: results.macros.fats * 9, key: 'fats' },
                ].map((m) => {
                  const pct = results.calories > 0 ? Math.round((m.cal / results.calories) * 100) : 0;
                  return (
                    <div key={m.label}>
                      <div className="flex justify-between text-sm mb-1">
                        <span className="text-text-secondary">{m.label}</span>
                        <span className="text-text-muted tabular-nums">{m.grams}g · {formatNumber(m.cal)} kcal ({pct}%)</span>
                      </div>
                      <div className="h-2.5 rounded-full overflow-hidden bg-surface-muted">
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{ width: `${pct}%`, backgroundColor: macroColors[m.key] }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="mt-5 border-t border-border-subtle pt-3 flex justify-between text-xs font-semibold text-text-secondary tabular-nums">
                <span>Total macros</span>
                <span>{formatNumber(totalMacroKcal)} kcal</span>
              </div>
            </div>
          </div>
        </Motion.div>
      )}
    </div>
  );
}
