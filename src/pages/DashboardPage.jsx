import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { useActiveUser } from '../context/ActiveUserContext';
import { useCalculations } from '../hooks/useCalculations';
import {
  getClient,
  getClients,
  getGymLogs,
  getNutritionLogs,
  getUserClient,
} from '../services/firestoreService';
import { formatNumber } from '../utils/formatters';
import { GOAL_PRESETS } from '../utils/constants';
import { OBSERVABILITY_SETTINGS } from '../utils/observabilitySettings';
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

const COLORS = ['#6366f1', '#22d3ee', '#f59e0b'];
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

const toDateKey = (value) => {
  const date = new Date(value);
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const buildHeatmapSeed = (days = 14) => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  return Array.from({ length: days }, (_, index) => {
    const date = new Date(today);
    date.setDate(today.getDate() - (days - 1 - index));

    return {
      key: toDateKey(date),
      shortLabel: date.toLocaleDateString('en-US', { weekday: 'short' }),
      fullLabel: date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      count: 0,
    };
  });
};

const resolveHeatTone = (count, maxCount) => {
  if (count <= 0) return 'bg-rose-50 text-slate-400 border border-red-100';

  const ratio = count / maxCount;
  if (ratio < 0.34) return 'bg-red-200 text-red-900';
  if (ratio < 0.67) return 'bg-red-400 text-white';
  return 'bg-red-700 text-white';
};

function StatCard({ icon: Icon, label, value, sub, color = 'indigo' }) {
  const ring = { indigo: 'ring-red-200', cyan: 'ring-rose-200', amber: 'ring-red-200', emerald: 'ring-red-200' };
  const text = { indigo: 'text-red-700', cyan: 'text-rose-600', amber: 'text-red-600', emerald: 'text-red-600' };
  return (
    <div className={`bg-white rounded-2xl p-5 ring-1 ${ring[color]}`}>
      <div className="flex items-center gap-3 mb-2">
        <Icon className={`text-2xl ${text[color]}`} />
        <span className="text-slate-600 text-sm">{label}</span>
      </div>
      <p className="text-2xl font-bold">{value}</p>
      {sub && <p className="text-xs text-slate-500 mt-1">{sub}</p>}
    </div>
  );
}

export default function DashboardPage() {
  const { user, isAdmin } = useAuth();
  const { activeUserId, activeUserData } = useActiveUser();
  const { inputs, results, setAllInputs } = useCalculations({ persist: false, cacheKey: null });
  const [client, setClient] = useState(null);
  const [loadingData, setLoadingData] = useState(true);
  const welcomeShownRef = useRef(false);
  const [quickStats, setQuickStats] = useState({
    loading: false,
    pendingApprovals: 0,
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
    heatmapDays: buildHeatmapSeed(OBSERVABILITY_SETTINGS.heatmapDays),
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
        heatmapDays: buildHeatmapSeed(OBSERVABILITY_SETTINGS.heatmapDays),
      });
      return;
    }

    let cancelled = false;

    const fetchQuickStats = async () => {
      setQuickStats((prev) => ({ ...prev, loading: true }));

      try {
        const [rows, clients] = await Promise.all([getGymLogs(), getClients(user.uid)]);
        const {
          heatmapDays,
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
          .filter((row) => !!row.parsedDate);

        const weeklyRows = gymRowsWithDate.filter(
          (row) => row.parsedDate >= weekStart && row.parsedDate < weekEnd
        );
        const previousWeeklyRows = gymRowsWithDate.filter(
          (row) => row.parsedDate >= previousWeekStart && row.parsedDate < weekStart
        );

        const heatmapCountByDay = gymRowsWithDate.reduce((acc, row) => {
          const dateKey = toDateKey(row.parsedDate);
          acc[dateKey] = (acc[dateKey] || 0) + 1;
          return acc;
        }, {});

        const heatmapRows = buildHeatmapSeed(heatmapDays).map((day) => ({
          ...day,
          count: heatmapCountByDay[day.key] || 0,
        }));

        const trailingWeek = heatmapRows.slice(-7);
        const avgCheckIns7 =
          trailingWeek.length > 0
            ? Number((trailingWeek.reduce((sum, day) => sum + day.count, 0) / trailingWeek.length).toFixed(1))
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

        if (!cancelled) {
          setQuickStats({
            loading: false,
            pendingApprovals: rows.filter((row) => !row.approved).length,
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
            heatmapDays: heatmapRows,
          });
        }
      } catch (err) {
        console.error('Dashboard quick actions metrics error', err);
        if (!cancelled) {
          setQuickStats((prev) => ({
            ...prev,
            loading: false,
            heatmapDays: buildHeatmapSeed(OBSERVABILITY_SETTINGS.heatmapDays),
          }));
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
    approvalRate >= 80 ? 'text-emerald-700' : approvalRate >= 50 ? 'text-amber-700' : 'text-red-700';
  const maxHeatCount = Math.max(1, ...quickStats.heatmapDays.map((day) => day.count));
  const trendTone =
    quickStats.weekTrend === 'up'
      ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
      : quickStats.weekTrend === 'down'
        ? 'text-red-700 bg-red-50 border-red-200'
        : 'text-slate-700 bg-slate-100 border-slate-200';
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
      label: 'Add Member',
      description: 'Create and manage member profiles for coaching.',
      tooltip: 'Open member management.',
      to: '/client',
      icon: FaUserPlus,
      adminOnly: true,
      badge: null,
    },
    {
      label: 'Go to Nutrition',
      description: 'Track meals, calories, and macro totals quickly.',
      tooltip: 'Open nutrition tracking.',
      to: '/nutrition',
      icon: HiOutlineFire,
      adminOnly: false,
      badge: null,
    },
  ];

  const macroData = [
    { name: 'Protein', value: results.macros.protein, unit: 'g' },
    { name: 'Carbs', value: results.macros.carbs, unit: 'g' },
    { name: 'Fats', value: results.macros.fats, unit: 'g' },
  ];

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
      <div>
        <h1 className="text-2xl font-bold">
          Welcome back, {displayName} 👋
        </h1>
        {showClientEmptyState ? (
          <p className="text-slate-600 text-sm mt-1">No tracking data has been recorded for this client yet.</p>
        ) : (
          <p className="text-slate-600 text-sm mt-1">
            Goal: <span className="font-semibold text-red-700 capitalize">{GOAL_PRESETS[inputs.goal]?.label ?? inputs.goal}</span>
          </p>
        )}
      </div>

      {isAdmin && (
        <section className="bg-white rounded-2xl p-5 md:p-6 ring-1 ring-red-100">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-red-700">Data Observability</p>
              <h2 className="mt-1 text-lg font-semibold text-slate-900">Gym Operations Pulse</h2>
              <p className="mt-1 text-sm text-slate-600">
                Monitor attendance flow, risk indicators, and client logging health in one place.
              </p>
            </div>

            <div className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold ${trendTone}`}>
              {quickStats.weekTrend === 'up' ? 'Trending up' : quickStats.weekTrend === 'down' ? 'Trending down' : 'Stable'}
            </div>
          </div>

          {quickStats.loading ? (
            <p className="mt-4 text-sm text-slate-600">Syncing gym and nutrition metrics...</p>
          ) : (
            <>
              <div className="mt-5 grid gap-4 lg:grid-cols-[1.35fr_1fr]">
                <div className="rounded-xl border border-red-100 bg-rose-50/60 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">Daily Gym Visits Heatmap</p>
                      <p className="text-xs text-slate-600">Last 14 days attendance intensity</p>
                    </div>
                    <p className="text-xs font-semibold text-slate-600">{trendLabel}</p>
                  </div>

                  <div className="mt-4 grid grid-cols-7 gap-2">
                    {quickStats.heatmapDays.map((day) => (
                      <div key={day.key} className="text-center" title={`${day.fullLabel}: ${day.count} visit${day.count === 1 ? '' : 's'}`}>
                        <div className={`h-9 rounded-md text-xs font-semibold flex items-center justify-center ${resolveHeatTone(day.count, maxHeatCount)}`}>
                          {day.count}
                        </div>
                        <p className="mt-1 text-[11px] text-slate-500">{day.shortLabel}</p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-red-100 bg-white p-4">
                  <p className="text-sm font-semibold text-slate-900">Quick Win KPIs</p>
                  <div className="mt-3 grid gap-3">
                    <div className="rounded-lg border border-red-100 bg-rose-50 px-3 py-2" title="Average check-ins recorded per day across the last 7 days.">
                      <p className="text-[11px] uppercase tracking-wide text-slate-600">7-day avg check-ins</p>
                      <p className="mt-1 text-lg font-bold text-red-700">{quickStats.avgCheckIns7}</p>
                    </div>
                    <div className="rounded-lg border border-red-100 bg-rose-50 px-3 py-2" title="Entries with missing time-out in the last 14 days.">
                      <p className="text-[11px] uppercase tracking-wide text-slate-600">No-show risk rate</p>
                      <p className="mt-1 text-lg font-bold text-red-700">{quickStats.noShowRiskRate}%</p>
                    </div>
                    <div className="rounded-lg border border-red-100 bg-rose-50 px-3 py-2" title="Clients with nutrition logs submitted in the last 48 hours.">
                      <p className="text-[11px] uppercase tracking-wide text-slate-600">Goal adherence</p>
                      <p className="mt-1 text-lg font-bold text-red-700">{quickStats.goalAdherenceRate}%</p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <div className="rounded-xl border border-red-100 bg-white p-4">
                  <p className="text-sm font-semibold text-slate-900">Pending Nutrition Approvals</p>
                  <p className="mt-1 text-2xl font-black text-red-700">{quickStats.pendingNutritionApprovals}</p>
                  <p className="mt-1 text-xs text-slate-600">
                    Latest submissions awaiting coach review from tracked clients.
                  </p>
                  <Link
                    to="/nutrition"
                    className="mt-3 inline-flex text-xs font-semibold text-red-700 transition-colors duration-200 hover:text-red-800"
                  >
                    Open nutrition page
                  </Link>
                </div>

                <div className="rounded-xl border border-red-100 bg-white p-4">
                  <p className="text-sm font-semibold text-slate-900">Clients With Overdue Log</p>
                  <p className="mt-1 text-2xl font-black text-red-700">
                    {quickStats.overdueClients.length}
                    <span className="ml-2 text-xs font-semibold text-slate-500">of {quickStats.trackedClients}</span>
                  </p>
                  <p className="mt-1 text-xs text-slate-600">No nutrition update in the last 3 days.</p>

                  {overduePreview.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {overduePreview.map((entry) => (
                        <span
                          key={entry.id}
                          className="inline-flex items-center rounded-full bg-rose-100 px-2.5 py-1 text-[11px] font-semibold text-red-700"
                        >
                          {entry.name}
                        </span>
                      ))}
                    </div>
                  )}

                  <Link
                    to="/client"
                    className="mt-3 inline-flex text-xs font-semibold text-red-700 transition-colors duration-200 hover:text-red-800"
                  >
                    Review clients
                  </Link>
                </div>
              </div>
            </>
          )}
        </section>
      )}

      {isAdmin && (
        <section className="bg-white rounded-2xl p-5 md:p-6 ring-1 ring-red-100">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-red-700">Quick Actions</p>
              <h2 className="mt-1 text-lg font-semibold text-slate-900">Jump into your most common tasks</h2>
              <p className="mt-1 text-sm text-slate-600">
                Reduce clicks by jumping straight into logging, approvals, member onboarding, and nutrition tracking.
              </p>
            </div>

            <div className="min-w-[220px] rounded-xl border border-red-200 bg-rose-50 px-4 py-3">
              <p className="text-xs font-semibold uppercase tracking-widest text-red-700">Weekly Performance</p>
              {quickStats.loading ? (
                <p className="mt-2 text-sm text-slate-600">Syncing latest gym log totals...</p>
              ) : (
                <>
                  <p className={`mt-2 text-2xl font-black ${performanceTone}`}>{quickStats.weeklyVisits}</p>
                  <p className="text-xs text-slate-600">total gym visits this week</p>
                  <p className="mt-1 text-xs text-slate-600">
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
                  title={action.tooltip}
                  className="rounded-xl border border-red-100 bg-white px-4 py-3 transition-all duration-200 hover:-translate-y-0.5 hover:border-red-300 hover:shadow-sm"
                >
                  <div className="flex items-start justify-between gap-3">
                    <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-red-100 text-red-700">
                      <ActionIcon className="text-lg" />
                    </span>
                    {action.badge !== null && (
                      <span className="inline-flex min-w-[2.25rem] items-center justify-center rounded-full bg-red-700 px-2 py-0.5 text-xs font-semibold text-white">
                        {action.badge}
                      </span>
                    )}
                  </div>
                  <p className="mt-3 text-sm font-semibold text-slate-900">{action.label}</p>
                  <p className="mt-1 text-xs text-slate-600">{action.description}</p>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {showClientEmptyState && (
        <div className="bg-white rounded-2xl p-8 ring-1 ring-red-100 text-center">
          <h2 className="text-lg font-semibold">No Client Records Yet</h2>
          <p className="text-slate-600 mt-2 text-sm">
            Ask the admin to save calculations, progress, or nutrition entries for this client to populate the dashboard.
          </p>
        </div>
      )}

      {!showClientEmptyState && (
        <>

      {/* Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard icon={HiOutlineFire} label="BMR" value={formatNumber(results.bmr)} sub="kcal / day at rest" color="amber" />
        <StatCard icon={HiOutlineLightningBolt} label="TDEE" value={formatNumber(results.tdee)} sub="kcal / day total" color="cyan" />
        <StatCard icon={HiOutlineScale} label="Daily Target" value={formatNumber(results.calories)} sub={`${results.surplus >= 0 ? '+' : ''}${results.surplus} kcal`} color="indigo" />
        <StatCard icon={HiOutlineTrendingUp} label="Protein" value={`${results.macros.protein}g`} sub={`${results.macros.carbs}g carbs · ${results.macros.fats}g fats`} color="emerald" />
      </div>

      {/* Macro Pie + Progress Bars */}
      <div className="grid md:grid-cols-2 gap-6">
        {/* Pie Chart */}
        <div className="bg-white rounded-2xl p-6 ring-1 ring-red-100">
          <h2 className="text-lg font-semibold mb-4">Macro Split</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={macroData} cx="50%" cy="50%" innerRadius={60} outerRadius={90} dataKey="value" label={({ name, value }) => `${name} ${value}g`}>
                  {macroData.map((_, i) => (
                    <Cell key={i} fill={COLORS[i]} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(v) => `${v}g`}
                  contentStyle={{ backgroundColor: '#1f2937', border: 'none', borderRadius: 8 }}
                  itemStyle={{ color: '#f9fafb' }}
                  labelStyle={{ color: '#f9fafb' }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Progress bars */}
        <div className="bg-white rounded-2xl p-6 ring-1 ring-red-100">
          <h2 className="text-lg font-semibold mb-4">Calorie Breakdown</h2>
          <div className="space-y-5">
            {[
              { label: 'Protein', grams: results.macros.protein, cal: results.macros.protein * 4, color: 'bg-indigo-500' },
              { label: 'Carbs', grams: results.macros.carbs, cal: results.macros.carbs * 4, color: 'bg-cyan-500' },
              { label: 'Fats', grams: results.macros.fats, cal: results.macros.fats * 9, color: 'bg-amber-500' },
            ].map((m) => {
              const pct = results.calories > 0 ? Math.round((m.cal / results.calories) * 100) : 0;
              return (
                <div key={m.label}>
                  <div className="flex justify-between text-sm mb-1">
                    <span className="text-slate-700">{m.label}</span>
                    <span className="text-slate-600">{m.grams}g · {formatNumber(m.cal)} kcal ({pct}%)</span>
                  </div>
                  <div className="h-3 bg-rose-50 rounded-full overflow-hidden">
                    <div className={`h-full ${m.color} rounded-full transition-all duration-500`} style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

        </>
      )}
    </div>
  );
}



