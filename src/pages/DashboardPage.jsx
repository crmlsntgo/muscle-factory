import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useActiveUser } from '../context/ActiveUserContext';
import { useCalculations } from '../hooks/useCalculations';
import { getUserClient, getClient } from '../services/firestoreService';
import { formatNumber } from '../utils/formatters';
import { GOAL_PRESETS } from '../utils/constants';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts';
import { HiOutlineFire, HiOutlineLightningBolt, HiOutlineScale, HiOutlineTrendingUp } from 'react-icons/hi';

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
  const { user } = useAuth();
  const { activeUserId, activeUserData } = useActiveUser();
  const { inputs, results, setAllInputs } = useCalculations({ persist: false, cacheKey: null });
  const [client, setClient] = useState(null);
  const [loadingData, setLoadingData] = useState(true);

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

  const displayName = client?.name || (isClientView ? activeUserData?.name : user?.displayName) || 'Athlete';
  const showClientEmptyState = isClientView && !client;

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



