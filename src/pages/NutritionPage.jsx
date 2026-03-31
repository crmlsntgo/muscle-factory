import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useActiveUser } from '../context/ActiveUserContext';
import {
  saveNutritionLog,
  getNutritionLogs,
  getUserGoal,
  deleteNutritionLog,
  clearNutritionLogs,
} from '../services/firestoreService';
import { validateNutritionLog } from '../utils/validators';
import { formatNumber, todayString } from '../utils/formatters';
import toast from 'react-hot-toast';
import ConfirmModal from '../components/Common/ConfirmModal';
import { HiOutlineTrash } from 'react-icons/hi';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';

export default function NutritionPage() {
  const { user } = useAuth();
  const { activeUserId } = useActiveUser();
  const [logs, setLogs] = useState([]);
  const [goal, setGoal] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ date: todayString(), protein: '', carbs: '', fats: '' });
  const [deleteModal, setDeleteModal] = useState({ open: false, logId: null, logDate: '' });
  const [deleting, setDeleting] = useState(false);
  const [clearLogsStep, setClearLogsStep] = useState(0);
  const [clearingAll, setClearingAll] = useState(false);

  const currentUserId = activeUserId || user?.uid;

  const fetchData = async () => {
    try {
      const [logData, goalData] = await Promise.all([
        getNutritionLogs(currentUserId, 30),
        getUserGoal(currentUserId),
      ]);
      setLogs(logData.reverse());
      setGoal(goalData);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (currentUserId) fetchData();
  }, [currentUserId]);

  const handleChange = (e) => setForm((p) => ({ ...p, [e.target.name]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    const protein = Number(form.protein) || 0;
    const carbs = Number(form.carbs) || 0;
    const fats = Number(form.fats) || 0;
    const errs = validateNutritionLog({ protein, carbs, fats });
    if (Object.keys(errs).length) return toast.error(Object.values(errs)[0]);

    const totalCalories = protein * 4 + carbs * 4 + fats * 9;

    setSaving(true);
    try {
      await saveNutritionLog({
        userId: currentUserId,
        date: form.date,
        protein,
        carbs,
        fats,
        totalCalories,
      });
      toast.success('Nutrition log saved!');
      setForm({ date: todayString(), protein: '', carbs: '', fats: '' });
      await fetchData();
    } catch (err) {
      toast.error('Failed to save');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteClick = (log) => {
    setDeleteModal({ open: true, logId: log.id, logDate: log.date });
  };

  const handleDeleteConfirm = async () => {
    setDeleting(true);
    try {
      await deleteNutritionLog(deleteModal.logId);
      toast.success('Nutrition log deleted!');
      setDeleteModal({ open: false, logId: null, logDate: '' });
      await fetchData();
    } catch (err) {
      toast.error('Failed to delete');
      console.error(err);
    } finally {
      setDeleting(false);
    }
  };

  const handleDeleteCancel = () => {
    setDeleteModal({ open: false, logId: null, logDate: '' });
  };

  const handleClearLogsClick = () => {
    setClearLogsStep(1);
  };

  const handleClearLogsCancel = () => {
    if (clearingAll) return;
    setClearLogsStep(0);
  };

  const handleClearLogsStepOneConfirm = () => {
    setClearLogsStep(2);
  };

  const handleClearLogsConfirm = async () => {
    if (!currentUserId) return;

    setClearingAll(true);
    try {
      const cleared = await clearNutritionLogs(currentUserId);

      if (cleared === 0) {
        toast('No nutrition logs to clear');
      } else {
        toast.success(`Cleared ${cleared} nutrition ${cleared === 1 ? 'log' : 'logs'}`);
      }

      setClearLogsStep(0);
      await fetchData();
    } catch (err) {
      toast.error('Failed to clear logs');
      console.error(err);
    } finally {
      setClearingAll(false);
    }
  };

  const todayLog = logs.find((l) => l.date === todayString());
  const targetCal = goal?.targetCalories || 0;

  const inputClass =
    'w-full px-4 py-3 rounded-lg bg-rose-50 border border-red-200 text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-400 focus:border-transparent';

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold">Nutrition Log</h1>
        <p className="text-slate-600 text-sm mt-1">Track your daily macros and calories</p>
      </div>

      {/* Today summary */}
      {todayLog && (
        <div className="bg-white rounded-2xl p-6 ring-1 ring-red-100">
          <h2 className="text-lg font-semibold mb-3">Today's Summary</h2>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 text-center">
            <div>
              <p className="text-slate-600 text-xs">Calories</p>
              <p className="text-xl font-bold text-red-700">{formatNumber(todayLog.totalCalories)}</p>
              {targetCal > 0 && <p className="text-xs text-slate-500">/ {formatNumber(targetCal)}</p>}
            </div>
            <div>
              <p className="text-slate-600 text-xs">Protein</p>
              <p className="text-xl font-bold">{todayLog.protein}g</p>
            </div>
            <div>
              <p className="text-slate-600 text-xs">Carbs</p>
              <p className="text-xl font-bold">{todayLog.carbs}g</p>
            </div>
            <div>
              <p className="text-slate-600 text-xs">Fats</p>
              <p className="text-xl font-bold">{todayLog.fats}g</p>
            </div>
            {targetCal > 0 && (
              <div>
                <p className="text-slate-600 text-xs">Remaining</p>
                <p className={`text-xl font-bold ${targetCal - todayLog.totalCalories >= 0 ? 'text-red-600' : 'text-red-400'}`}>
                  {formatNumber(targetCal - todayLog.totalCalories)} kcal
                </p>
              </div>
            )}
          </div>
          {targetCal > 0 && (
            <div className="mt-4">
              <div className="h-3 bg-rose-50 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    todayLog.totalCalories > targetCal ? 'bg-red-500' : 'bg-indigo-500'
                  }`}
                  style={{ width: `${Math.min((todayLog.totalCalories / targetCal) * 100, 100)}%` }}
                />
              </div>
              <p className="text-xs text-slate-500 mt-1 text-right">
                {Math.round((todayLog.totalCalories / targetCal) * 100)}% of target
              </p>
            </div>
          )}
        </div>
      )}

      {/* Input form */}
      <form onSubmit={handleSubmit} className="bg-white rounded-2xl p-6 ring-1 ring-red-100">
        <h2 className="text-lg font-semibold mb-4">Add Entry</h2>
        <div className="grid sm:grid-cols-5 gap-4">
          <div>
            <label className="block text-sm text-slate-600 mb-1">Date</label>
            <input type="date" name="date" value={form.date} onChange={handleChange} className={inputClass} />
          </div>
          <div>
            <label className="block text-sm text-slate-600 mb-1">Protein (g)</label>
            <input type="number" name="protein" value={form.protein} onChange={handleChange} placeholder="150" className={inputClass} />
          </div>
          <div>
            <label className="block text-sm text-slate-600 mb-1">Carbs (g)</label>
            <input type="number" name="carbs" value={form.carbs} onChange={handleChange} placeholder="230" className={inputClass} />
          </div>
          <div>
            <label className="block text-sm text-slate-600 mb-1">Fats (g)</label>
            <input type="number" name="fats" value={form.fats} onChange={handleChange} placeholder="55" className={inputClass} />
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              disabled={saving}
              className="w-full py-3 rounded-lg bg-red-700 hover:bg-red-800 disabled:opacity-50 text-white font-semibold transition-colors"
            >
              {saving ? 'Saving…' : 'Log'}
            </button>
          </div>
        </div>
      </form>

      {loading ? (
        <div className="flex justify-center py-12">
          <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-red-600" />
        </div>
      ) : logs.length === 0 ? (
        <div className="text-center text-slate-500 py-12">No nutrition logs yet. Start tracking above!</div>
      ) : (
        <>
          {/* Stacked bar chart */}
          <div className="bg-white rounded-2xl p-6 ring-1 ring-red-100">
            <h2 className="text-lg font-semibold mb-4">Macro Intake Over Time</h2>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={logs}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#374151" />
                  <XAxis dataKey="date" tick={{ fill: '#9ca3af', fontSize: 12 }} />
                  <YAxis tick={{ fill: '#9ca3af', fontSize: 12 }} />
                  <Tooltip cursor={false} contentStyle={{ backgroundColor: '#1f2937', border: 'none', borderRadius: 8 }} />
                  <Legend />
                  <Bar dataKey="protein" stackId="a" fill="#6366f1" radius={[0, 0, 0, 0]} />
                  <Bar dataKey="carbs" stackId="a" fill="#22d3ee" />
                  <Bar dataKey="fats" stackId="a" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Log table */}
          <div className="bg-white rounded-2xl p-6 ring-1 ring-red-100">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="text-lg font-semibold">Log History</h2>
              <button
                type="button"
                onClick={handleClearLogsClick}
                disabled={clearingAll || deleting}
                className="inline-flex items-center gap-2 rounded-lg bg-red-700 hover:bg-red-800 disabled:opacity-50 text-white px-3 py-2 text-xs font-semibold transition-colors"
              >
                <HiOutlineTrash size={14} />
                {clearingAll ? 'Clearing...' : 'Clear Logs'}
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-slate-600 border-b border-red-100">
                  <tr>
                    <th className="pb-2 pr-4">Date</th>
                    <th className="pb-2 pr-4">Protein</th>
                    <th className="pb-2 pr-4">Carbs</th>
                    <th className="pb-2 pr-4">Fats</th>
                    <th className="pb-2 pr-4">Total Calories</th>
                    <th className="pb-2 pr-4">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {[...logs].reverse().map((l) => (
                    <tr key={l.id} className="border-b border-red-100/50">
                      <td className="py-2 pr-4 text-slate-600">{l.date}</td>
                      <td className="py-2 pr-4">{l.protein}g</td>
                      <td className="py-2 pr-4">{l.carbs}g</td>
                      <td className="py-2 pr-4">{l.fats}g</td>
                      <td className="py-2 pr-4 font-semibold text-red-700">{formatNumber(l.totalCalories)} kcal</td>
                      <td className="py-2 pr-4">
                        <button
                          type="button"
                          onClick={() => handleDeleteClick(l)}
                          disabled={clearingAll || deleting}
                          className="p-2 rounded-lg bg-red-600/10 hover:bg-red-600/20 text-red-400 transition-colors"
                          title="Delete log"
                        >
                          <HiOutlineTrash size={16} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      <ConfirmModal
        isOpen={deleteModal.open}
        onClose={handleDeleteCancel}
        onConfirm={handleDeleteConfirm}
        title="Delete Nutrition Log"
        message={`Are you sure you want to delete the log from ${deleteModal.logDate}? This action cannot be undone.`}
        loading={deleting}
      />
      <ConfirmModal
        isOpen={clearLogsStep === 1}
        onClose={handleClearLogsCancel}
        onConfirm={handleClearLogsStepOneConfirm}
        title="Clear Nutrition Logs"
        message="Clear all entries in Log History? This action cannot be undone."
        loading={clearingAll}
        confirmLabel="Continue"
        loadingLabel="Please wait..."
      />
      <ConfirmModal
        isOpen={clearLogsStep === 2}
        onClose={handleClearLogsCancel}
        onConfirm={handleClearLogsConfirm}
        title="Final Verification"
        message="Please confirm one more time to clear all nutrition logs."
        loading={clearingAll}
        confirmLabel="Clear Logs"
        loadingLabel="Clearing..."
      />
    </div>
  );
}



