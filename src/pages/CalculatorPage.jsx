import { useAuth } from '../context/AuthContext';
import { useActiveUser } from '../context/ActiveUserContext';
import { useCalculations } from '../hooks/useCalculations';
import {
  saveCalculation,
  setUserGoal,
  getCalculations,
  deleteCalculation,
} from '../services/firestoreService';
import { ACTIVITY_LEVELS, GOAL_PRESETS, UNITS } from '../utils/constants';
import { formatNumber, formatDate } from '../utils/formatters';
import { validateClientInputs } from '../utils/validators';
import { kgToLb, lbToKg, cmToFt, ftToCm, calculateIdealWeightPlan } from '../utils/calculators';
import ConfirmModal from '../components/Common/ConfirmModal';
import toast from 'react-hot-toast';
import { useEffect, useState } from 'react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts';
import { HiOutlineEye, HiOutlinePencil, HiOutlineTrash } from 'react-icons/hi';

const COLORS = ['#6366f1', '#22d3ee', '#f59e0b'];

export default function CalculatorPage() {
  const { user } = useAuth();
  const { activeUserId } = useActiveUser();
  const { inputs, results, updateInput, setAllInputs } = useCalculations({
    cacheKey: 'fitcalc_calculator_inputs',
  });
  const [entryName, setEntryName] = useState('');
  const [saving, setSaving] = useState(false);
  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [deleteModal, setDeleteModal] = useState({ open: false, calcId: null, calcName: '' });
  const [deleting, setDeleting] = useState(false);

  const currentUserId = activeUserId || user?.uid;

  const fetchHistory = async () => {
    if (!currentUserId) {
      setHistory([]);
      setHistoryLoading(false);
      return;
    }

    setHistoryLoading(true);
    try {
      const rows = await getCalculations(currentUserId, 20);
      setHistory(rows);
    } catch (err) {
      console.error(err);
      toast.error('Failed to load calculation history');
    } finally {
      setHistoryLoading(false);
    }
  };

  useEffect(() => {
    fetchHistory();
  }, [currentUserId]);

  const handleUnitSwitch = (field, newUnit) => {
    if (field === 'weight') {
      const converted = newUnit === 'lb' ? kgToLb(inputs.weight) : lbToKg(inputs.weight);
      updateInput('weight', Math.round(converted * 10) / 10);
      updateInput('weightUnit', newUnit);
    } else {
      const converted = newUnit === 'ft' ? cmToFt(inputs.height) : ftToCm(inputs.height);
      updateInput('height', Math.round(converted * 10) / 10);
      updateInput('heightUnit', newUnit);
    }
  };

  const handleSave = async () => {
    const errs = validateClientInputs({ age: inputs.age, weight: inputs.weight, height: inputs.height });
    if (Object.keys(errs).length) return toast.error(Object.values(errs)[0]);

    setSaving(true);
    try {
      await Promise.all([
        saveCalculation({
          userId: currentUserId,
          name: entryName.trim() || null,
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
            goal: inputs.goal,
          },
          bmr: results.bmr,
          tdee: results.tdee,
          calories: results.calories,
          macros: results.macros,
          goal: inputs.goal,
        }),
        setUserGoal(currentUserId, {
          goalType: inputs.goal,
          targetCalories: results.calories,
          macroSplit: results.macros,
        }),
      ]);
      toast.success('Calculation saved!');
      await fetchHistory();
    } catch (err) {
      toast.error('Failed to save');
      console.error(err);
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

  const macroData = [
    { name: 'Protein', value: results.macros.protein },
    { name: 'Carbs', value: results.macros.carbs },
    { name: 'Fats', value: results.macros.fats },
  ];

  const idealPlan = calculateIdealWeightPlan({
    weightKg: results.weightKg,
    heightCm: results.heightCm,
    goal: inputs.goal,
  });

  const idealTimelineText = (() => {
    if (!idealPlan) return 'Enter valid weight and height to generate an estimate.';

    if (idealPlan.weeksToTarget === 0) {
      return 'You are already at the selected goal target based on your current stats.';
    }

    if (idealPlan.weeksToTarget == null) {
      if (inputs.goal === 'maintain') {
        return 'Maintenance keeps body weight stable. Choose cut or bulk to estimate movement to a new target.';
      }
      return 'The selected goal direction does not move toward this target from your current weight.';
    }

    const roundedWeeks = Math.max(1, Math.ceil(idealPlan.weeksToTarget));
    const roundedMonths = idealPlan.monthsToTarget.toFixed(1);
    return `Estimated timeline: about ${roundedWeeks} weeks (~${roundedMonths} months).`;
  })();

  const bmi = results.heightCm > 0 ? results.weightKg / ((results.heightCm / 100) ** 2) : null;

  const bmiStatus = (() => {
    if (!bmi || !Number.isFinite(bmi)) return 'N/A';
    if (bmi < 18.5) return 'Underweight';
    if (bmi < 25) return 'Healthy';
    if (bmi < 30) return 'Overweight';
    return 'Obesity';
  })();

  const dailyDirectionLabel =
    results.surplus > 0 ? 'Surplus mode' : results.surplus < 0 ? 'Deficit mode' : 'Maintenance mode';

  const coerceNumber = (value, fallback) => {
    const next = Number(value);
    return Number.isFinite(next) ? next : fallback;
  };

  const handleLoadHistoryRecord = (record) => {
    const snapshot = record.inputSnapshot || {};

    setAllInputs({
      age: coerceNumber(snapshot.age ?? record.age, inputs.age),
      gender: snapshot.gender || record.gender || inputs.gender,
      weight: coerceNumber(snapshot.weight ?? record.weight, inputs.weight),
      weightUnit: snapshot.weightUnit || record.weightUnit || inputs.weightUnit,
      height: coerceNumber(snapshot.height ?? record.height, inputs.height),
      heightUnit: snapshot.heightUnit || record.heightUnit || inputs.heightUnit,
      activityLevel: snapshot.activityLevel || record.activityLevel || inputs.activityLevel,
      goal: snapshot.goal || record.goal || inputs.goal,
    });

    setEntryName((record.name || '').trim());
    toast.success('Calculation loaded for editing');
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
    } catch (err) {
      toast.error('Failed to delete calculation');
      console.error(err);
    } finally {
      setDeleting(false);
    }
  };

  const inputClass =
    'w-full px-4 py-3 rounded-lg bg-rose-50 border border-red-200 text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-400 focus:border-transparent';

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold">Fitness Calculator</h1>
        <p className="text-slate-600 text-sm mt-1">Adjust inputs and results update instantly</p>
      </div>

      <div className="grid lg:grid-cols-2 gap-8">
        {/* Inputs */}
        <div className="bg-white rounded-2xl p-6 ring-1 ring-red-100 space-y-5 self-start">
          <h2 className="text-lg font-semibold">Your Details</h2>

          {/* Gender */}
          <div>
            <label className="block text-sm text-slate-600 mb-1">Gender</label>
            <div className="flex gap-3">
              {['male', 'female'].map((g) => (
                <button
                  key={g}
                  onClick={() => updateInput('gender', g)}
                  className={`flex-1 py-2 rounded-lg text-sm font-medium transition-colors ${
                    inputs.gender === g ? 'bg-red-700 text-white' : 'bg-rose-50 text-slate-600 hover:bg-rose-100'
                  }`}
                >
                  {g.charAt(0).toUpperCase() + g.slice(1)}
                </button>
              ))}
            </div>
          </div>

          {/* Name (optional) */}
          <div>
            <label className="block text-sm text-slate-600 mb-1">Name (Optional)</label>
            <input
              type="text"
              value={entryName}
              onChange={(e) => setEntryName(e.target.value)}
              className={inputClass}
              placeholder="Name"
            />
          </div>

          {/* Age */}
          <div>
            <label className="block text-sm text-slate-600 mb-1">Age</label>
            <input
              type="number"
              value={inputs.age}
              onChange={(e) => updateInput('age', Number(e.target.value))}
              onFocus={handleNumberInputFocus}
              onWheel={handleNumberInputWheel}
              min={10}
              max={120}
              className={inputClass}
            />
          </div>

          {/* Weight */}
          <div>
            <label className="block text-sm text-slate-600 mb-1">Weight</label>
            <div className="flex gap-2">
              <input
                type="number"
                value={inputs.weight}
                onChange={(e) => updateInput('weight', Number(e.target.value))}
                onFocus={handleNumberInputFocus}
                onWheel={handleNumberInputWheel}
                min={1}
                step="0.1"
                className={`${inputClass} flex-1`}
              />
              <div className="flex rounded-lg overflow-hidden border border-red-200">
                {UNITS.weight.map((u) => (
                  <button
                    key={u}
                    onClick={() => handleUnitSwitch('weight', u)}
                    className={`px-3 py-2 text-xs font-medium transition-colors ${
                      inputs.weightUnit === u ? 'bg-red-700 text-white' : 'bg-rose-50 text-slate-600 hover:bg-rose-100'
                    }`}
                  >
                    {u}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Height */}
          <div>
            <label className="block text-sm text-slate-600 mb-1">Height</label>
            <div className="flex gap-2">
              <input
                type="number"
                value={inputs.height}
                onChange={(e) => updateInput('height', Number(e.target.value))}
                onFocus={handleNumberInputFocus}
                onWheel={handleNumberInputWheel}
                min={1}
                step="0.1"
                className={`${inputClass} flex-1`}
              />
              <div className="flex rounded-lg overflow-hidden border border-red-200">
                {UNITS.height.map((u) => (
                  <button
                    key={u}
                    onClick={() => handleUnitSwitch('height', u)}
                    className={`px-3 py-2 text-xs font-medium transition-colors ${
                      inputs.heightUnit === u ? 'bg-red-700 text-white' : 'bg-rose-50 text-slate-600 hover:bg-rose-100'
                    }`}
                  >
                    {u}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Activity */}
          <div>
            <label className="block text-sm text-slate-600 mb-1">Activity Level</label>
            <select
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

          {/* Goal */}
          <div>
            <label className="block text-sm text-slate-600 mb-1">Fitness Goal</label>
            <div className="grid grid-cols-2 gap-2">
              {Object.entries(GOAL_PRESETS).map(([key, g]) => (
                <button
                  key={key}
                  onClick={() => updateInput('goal', key)}
                  className={`flex-1 py-2 rounded-lg text-sm font-medium transition-colors ${
                    inputs.goal === key ? 'bg-red-700 text-white' : 'bg-rose-50 text-slate-600 hover:bg-rose-100'
                  }`}
                >
                  {g.label}
                </button>
              ))}
            </div>
          </div>

          {/* Save button */}
          <button
            onClick={handleSave}
            disabled={saving}
            className="w-full py-3 rounded-lg bg-red-700 hover:bg-red-800 disabled:opacity-50 text-white font-semibold transition-colors"
          >
            {saving ? 'Saving…' : 'Save Calculation'}
          </button>

          <div className="rounded-xl bg-rose-50 ring-1 ring-red-100 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-red-700">Session Snapshot</h3>
              <span className="text-xs text-slate-600">Live status</span>
            </div>

            <div className="grid sm:grid-cols-3 gap-2">
              <div className="rounded-lg bg-white p-3 ring-1 ring-red-100">
                <p className="text-[11px] text-slate-500">Current BMI</p>
                <p className="text-sm font-bold text-slate-900">{bmi ? bmi.toFixed(1) : '—'}</p>
              </div>
              <div className="rounded-lg bg-white p-3 ring-1 ring-red-100">
                <p className="text-[11px] text-slate-500">BMI Status</p>
                <p className="text-sm font-bold text-slate-900">{bmiStatus}</p>
              </div>
              <div className="rounded-lg bg-white p-3 ring-1 ring-red-100">
                <p className="text-[11px] text-slate-500">Goal Pace</p>
                <p className="text-sm font-bold text-slate-900">
                  {idealPlan?.weeklyRateKg > 0 ? `${idealPlan.weeklyRateKg.toFixed(2)} kg/wk` : 'Steady'}
                </p>
              </div>
            </div>

            <p className="text-xs text-slate-700">
              {dailyDirectionLabel} with {Math.abs(results.surplus)} kcal/day from maintenance.
            </p>
          </div>
        </div>

        {/* Results */}
        <div className="space-y-6">
          {/* Numbers */}
          <div className="bg-white rounded-2xl p-6 ring-1 ring-red-100">
            <h2 className="text-lg font-semibold mb-4">Results</h2>
            <div className="grid grid-cols-2 gap-4">
              <div className="bg-rose-50 rounded-xl p-4">
                <p className="text-slate-600 text-xs mb-1">BMR</p>
                <p className="text-xl font-bold text-red-600">{formatNumber(results.bmr)} <span className="text-xs text-slate-500">kcal</span></p>
              </div>
              <div className="bg-rose-50 rounded-xl p-4">
                <p className="text-slate-600 text-xs mb-1">TDEE</p>
                <p className="text-xl font-bold text-rose-600">{formatNumber(results.tdee)} <span className="text-xs text-slate-500">kcal</span></p>
              </div>
              <div className="bg-rose-50 rounded-xl p-4">
                <p className="text-slate-600 text-xs mb-1">Daily Target</p>
                <p className="text-xl font-bold text-red-700">{formatNumber(results.calories)} <span className="text-xs text-slate-500">kcal</span></p>
              </div>
              <div className="bg-rose-50 rounded-xl p-4">
                <p className="text-slate-600 text-xs mb-1">Surplus / Deficit</p>
                <p className={`text-xl font-bold ${results.surplus >= 0 ? 'text-red-600' : 'text-red-400'}`}>
                  {results.surplus >= 0 ? '+' : ''}{results.surplus} <span className="text-xs text-slate-500">kcal</span>
                </p>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl p-6 ring-1 ring-red-100">
            <h2 className="text-lg font-semibold mb-2">Ideal Weight & Timeline</h2>
            <p className="text-sm text-slate-600 mb-4">
              Based on healthy BMI range (18.5-24.9) and your selected goal strategy.
            </p>

            {idealPlan ? (
              <>
                <div className="grid sm:grid-cols-3 gap-3">
                  <div className="bg-rose-50 rounded-xl p-4">
                    <p className="text-slate-600 text-xs mb-1">Ideal Weight Range</p>
                    <p className="text-base font-bold text-red-700">
                      {idealPlan.minIdealWeight.toFixed(1)}-{idealPlan.maxIdealWeight.toFixed(1)} kg
                    </p>
                  </div>
                  <div className="bg-rose-50 rounded-xl p-4">
                    <p className="text-slate-600 text-xs mb-1">Goal Target Weight</p>
                    <p className="text-base font-bold text-red-600">{idealPlan.targetWeight.toFixed(1)} kg</p>
                  </div>
                  <div className="bg-rose-50 rounded-xl p-4">
                    <p className="text-slate-600 text-xs mb-1">Change Needed</p>
                    <p className={`text-base font-bold ${idealPlan.weightDeltaKg >= 0 ? 'text-red-600' : 'text-red-700'}`}>
                      {idealPlan.weightDeltaKg >= 0 ? '+' : ''}{idealPlan.weightDeltaKg.toFixed(1)} kg
                    </p>
                  </div>
                </div>

                <div className="mt-4 rounded-xl bg-rose-50 ring-1 ring-red-100 p-4 space-y-1">
                  <p className="text-sm font-semibold text-red-700">{GOAL_PRESETS[inputs.goal]?.label ?? 'Selected Goal'}</p>
                  <p className="text-xs text-slate-700">
                    Calorie strategy: {idealPlan.dailyCalorieAdjust >= 0 ? '+' : ''}{idealPlan.dailyCalorieAdjust} kcal/day
                    {idealPlan.weeklyRateKg > 0 ? ` | Estimated pace: ${idealPlan.weeklyRateKg.toFixed(2)} kg/week` : ''}
                  </p>
                  <p className="text-sm text-slate-700">{idealTimelineText}</p>
                </div>
              </>
            ) : (
              <div className="rounded-xl bg-rose-50 ring-1 ring-red-100 p-4">
                <p className="text-sm text-slate-700">{idealTimelineText}</p>
              </div>
            )}
          </div>

          {/* Macro Pie */}
          <div className="bg-white rounded-2xl p-6 ring-1 ring-red-100">
            <h2 className="text-lg font-semibold mb-2">Macronutrient Breakdown</h2>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={macroData} cx="50%" cy="50%" innerRadius={50} outerRadius={80} dataKey="value" label={({ name, value }) => `${name} ${value}g`}>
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
            <div className="flex justify-center gap-6 text-sm mt-2">
              <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-indigo-500 inline-block" /> Protein {results.macros.protein}g</span>
              <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-cyan-500 inline-block" /> Carbs {results.macros.carbs}g</span>
              <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-amber-500 inline-block" /> Fats {results.macros.fats}g</span>
            </div>
          </div>
        </div>
      </div>

      <div className="bg-white rounded-2xl p-6 ring-1 ring-red-100">
        <h2 className="text-lg font-semibold mb-4">Calculation History</h2>

        {historyLoading ? (
          <div className="flex items-center justify-center h-28">
            <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-red-600" />
          </div>
        ) : history.length === 0 ? (
          <p className="text-sm text-slate-600">No saved calculations yet. Save one from the form above.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-slate-600 border-b border-red-100">
                <tr>
                  <th className="pb-2 pr-4">Date</th>
                  <th className="pb-2 pr-4">Name</th>
                  <th className="pb-2 pr-4">Goal</th>
                  <th className="pb-2 pr-4">BMR</th>
                  <th className="pb-2 pr-4">TDEE</th>
                  <th className="pb-2 pr-4">Calories</th>
                  <th className="pb-2 pr-4">P / C / F</th>
                  <th className="pb-2 pr-4">Action</th>
                </tr>
              </thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h.id} className="border-b border-red-100/50">
                    <td className="py-2 pr-4 text-slate-600">{formatDate(h.createdAt)}</td>
                    <td className="py-2 pr-4 font-medium">{h.name?.trim() || '—'}</td>
                    <td className="py-2 pr-4">{GOAL_PRESETS[h.goal]?.label ?? h.goal}</td>
                    <td className="py-2 pr-4">{formatNumber(h.bmr)}</td>
                    <td className="py-2 pr-4">{formatNumber(h.tdee)}</td>
                    <td className="py-2 pr-4 font-semibold text-red-700">{formatNumber(h.calories)}</td>
                    <td className="py-2 pr-4 text-slate-600">
                      {h.macros?.protein}g / {h.macros?.carbs}g / {h.macros?.fats}g
                    </td>
                    <td className="py-2 pr-4">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleLoadHistoryRecord(h)}
                          className="p-2 rounded-lg bg-red-100 hover:bg-red-200 text-red-700 transition-colors"
                          title="View/Edit calculation"
                        >
                          <span className="relative inline-flex">
                            <HiOutlineEye size={16} />
                            <HiOutlinePencil size={10} className="absolute -right-1 -bottom-1" />
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteClick(h)}
                          className="p-2 rounded-lg bg-red-600/10 hover:bg-red-600/20 text-red-400 transition-colors"
                          title="Delete calculation"
                        >
                          <HiOutlineTrash size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ConfirmModal
        isOpen={deleteModal.open}
        onClose={handleDeleteCancel}
        onConfirm={handleDeleteConfirm}
        title="Delete Calculation"
        message={`Are you sure you want to delete ${deleteModal.calcName}? This action cannot be undone.`}
        loading={deleting}
      />
    </div>
  );
}



