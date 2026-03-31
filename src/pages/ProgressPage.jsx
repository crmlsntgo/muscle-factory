import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useActiveUser } from '../context/ActiveUserContext';
import { getProgressEntries, addProgressEntry, deleteProgressEntry } from '../services/firestoreService';
import { formatNumber, todayString } from '../utils/formatters';
import toast from 'react-hot-toast';
import ConfirmModal from '../components/Common/ConfirmModal';
import { HiOutlineTrash } from 'react-icons/hi';
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  BarChart, Bar,
} from 'recharts';

export default function ProgressPage() {
  const { user } = useAuth();
  const { activeUserId } = useActiveUser();
  const [entries, setEntries] = useState([]);
  const [weight, setWeight] = useState('');
  const [caloriesConsumed, setCaloriesConsumed] = useState('');
  const [date, setDate] = useState(todayString());
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [deleteModal, setDeleteModal] = useState({ open: false, entryId: null, entryDate: '' });
  const [deleting, setDeleting] = useState(false);

  const currentUserId = activeUserId || user?.uid;

  const fetchEntries = async () => {
    try {
      const data = await getProgressEntries(currentUserId, 90);
      setEntries(data.reverse()); // oldest first for chart
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (currentUserId) fetchEntries();
  }, [currentUserId]);

  const handleAdd = async (e) => {
    e.preventDefault();
    if (!weight || Number(weight) <= 0) return toast.error('Enter a valid weight');
    setSaving(true);
    try {
      await addProgressEntry({
        userId: currentUserId,
        weight: Number(weight),
        caloriesConsumed: Number(caloriesConsumed) || 0,
        date,
      });
      toast.success('Progress logged!');
      setWeight('');
      setCaloriesConsumed('');
      await fetchEntries();
    } catch (err) {
      toast.error('Failed to save');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteClick = (entry) => {
    setDeleteModal({ open: true, entryId: entry.id, entryDate: entry.date });
  };

  const handleDeleteConfirm = async () => {
    setDeleting(true);
    try {
      await deleteProgressEntry(deleteModal.entryId);
      toast.success('Entry deleted!');
      setDeleteModal({ open: false, entryId: null, entryDate: '' });
      await fetchEntries();
    } catch (err) {
      toast.error('Failed to delete');
      console.error(err);
    } finally {
      setDeleting(false);
    }
  };

  const handleDeleteCancel = () => {
    setDeleteModal({ open: false, entryId: null, entryDate: '' });
  };

  const inputClass =
    'w-full px-4 py-3 rounded-lg bg-rose-50 border border-red-200 text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-400 focus:border-transparent';

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold">Progress Tracking</h1>
        <p className="text-slate-600 text-sm mt-1">Log your weight and calorie intake over time</p>
      </div>

      {/* Input form */}
      <form onSubmit={handleAdd} className="bg-white rounded-2xl p-6 ring-1 ring-red-100">
        <h2 className="text-lg font-semibold mb-4">Log Entry</h2>
        <div className="grid sm:grid-cols-4 gap-4">
          <div>
            <label className="block text-sm text-slate-600 mb-1">Date</label>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className="block text-sm text-slate-600 mb-1">Weight (kg)</label>
            <input
              type="number"
              step="0.1"
              value={weight}
              onChange={(e) => setWeight(e.target.value)}
              placeholder="70.5"
              className={inputClass}
            />
          </div>
          <div>
            <label className="block text-sm text-slate-600 mb-1">Calories Consumed</label>
            <input
              type="number"
              value={caloriesConsumed}
              onChange={(e) => setCaloriesConsumed(e.target.value)}
              placeholder="2200"
              className={inputClass}
            />
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              disabled={saving}
              className="w-full py-3 rounded-lg bg-red-700 hover:bg-red-800 disabled:opacity-50 text-white font-semibold transition-colors"
            >
              {saving ? 'Saving…' : 'Add Entry'}
            </button>
          </div>
        </div>
      </form>

      {loading ? (
        <div className="flex justify-center py-12">
          <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-red-600" />
        </div>
      ) : entries.length === 0 ? (
        <div className="text-center text-slate-500 py-12">No progress entries yet. Start logging above!</div>
      ) : (
        <>
          {/* Weight chart */}
          <div className="bg-white rounded-2xl p-6 ring-1 ring-red-100">
            <h2 className="text-lg font-semibold mb-4">Weight Trend</h2>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={entries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#374151" />
                  <XAxis dataKey="date" tick={{ fill: '#9ca3af', fontSize: 12 }} />
                  <YAxis tick={{ fill: '#9ca3af', fontSize: 12 }} domain={['dataMin - 2', 'dataMax + 2']} />
                  <Tooltip contentStyle={{ backgroundColor: '#1f2937', border: 'none', borderRadius: 8 }} />
                  <Line type="monotone" dataKey="weight" stroke="#6366f1" strokeWidth={2} dot={{ r: 4, fill: '#6366f1' }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Calories chart */}
          <div className="bg-white rounded-2xl p-6 ring-1 ring-red-100">
            <h2 className="text-lg font-semibold mb-4">Calorie Intake</h2>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={entries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#374151" />
                  <XAxis dataKey="date" tick={{ fill: '#9ca3af', fontSize: 12 }} />
                  <YAxis tick={{ fill: '#9ca3af', fontSize: 12 }} />
                  <Tooltip cursor={false} contentStyle={{ backgroundColor: '#1f2937', border: 'none', borderRadius: 8 }} />
                  <Bar dataKey="caloriesConsumed" fill="#22d3ee" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Table */}
          <div className="bg-white rounded-2xl p-6 ring-1 ring-red-100">
            <h2 className="text-lg font-semibold mb-4">All Entries</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-slate-600 border-b border-red-100">
                  <tr>
                    <th className="pb-2 pr-4">Date</th>
                    <th className="pb-2 pr-4">Weight (kg)</th>
                    <th className="pb-2 pr-4">Calories</th>
                    <th className="pb-2 pr-4">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {[...entries].reverse().map((e) => (
                    <tr key={e.id} className="border-b border-red-100/50">
                      <td className="py-2 pr-4 text-slate-600">{e.date}</td>
                      <td className="py-2 pr-4">{e.weight} kg</td>
                      <td className="py-2 pr-4">{formatNumber(e.caloriesConsumed)} kcal</td>
                      <td className="py-2 pr-4">
                        <button
                          onClick={() => handleDeleteClick(e)}
                          className="p-2 rounded-lg bg-red-600/10 hover:bg-red-600/20 text-red-400 transition-colors"
                          title="Delete entry"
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
        title="Delete Progress Entry"
        message={`Are you sure you want to delete the entry from ${deleteModal.entryDate}? This action cannot be undone.`}
        loading={deleting}
      />
    </div>
  );
}



