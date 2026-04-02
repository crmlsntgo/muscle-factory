import { useEffect, useMemo, useState } from 'react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import toast from 'react-hot-toast';
import {
  HiOutlineCheck,
  HiOutlineDownload,
  HiOutlineFilter,
  HiOutlinePencil,
  HiOutlinePlus,
  HiOutlineSearch,
  HiOutlineTrash,
  HiOutlineX,
} from 'react-icons/hi';
import {
  createGymLog,
  deleteGymLog,
  getGymLogs,
  updateGymLog,
} from '../services/firestoreService';
import ConfirmModal from '../components/Common/ConfirmModal';
import { useLockdown } from '../context/LockdownContext';

const SUBSCRIPTION_OPTIONS = [
  { value: 'daily pass', label: 'Daily pass' },
  { value: 'monthly subscription', label: 'Monthly Subscription' },
];

const SUBSCRIPTION_FILTER_OPTIONS = [
  { value: 'all', label: 'All Subscriptions' },
  { value: 'monthly subscription', label: 'Monthly Subscription' },
  { value: 'daily pass', label: 'Daily pass' },
];

const ENTRY_COST = 70;

const initialForm = {
  memberName: '',
  subscriptionType: 'daily pass',
  date: new Date().toISOString().slice(0, 10),
  timeIn: '',
  timeOut: '',
};

const blobToDataUrl = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });

const getSubscriptionLabel = (value) => {
  const matched = SUBSCRIPTION_OPTIONS.find((option) => option.value === value);
  return matched?.label ?? 'Daily pass';
};

const isDailyPass = (value) => String(value || '').toLowerCase() === 'daily pass';

export default function GymLogsPage() {
  const { lockdownActive } = useLockdown();
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [approvingId, setApprovingId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [deleteModal, setDeleteModal] = useState({ open: false, logId: null, memberName: '' });
  const [searchTerm, setSearchTerm] = useState('');
  const [subscriptionFilter, setSubscriptionFilter] = useState('all');
  const [editingId, setEditingId] = useState(null);
  const [updating, setUpdating] = useState(false);
  const [editForm, setEditForm] = useState({
    memberName: '',
    subscriptionType: 'daily pass',
    date: '',
    timeIn: '',
    timeOut: '',
  });
  const [form, setForm] = useState(initialForm);

  const fetchLogs = async () => {
    setLoading(true);
    try {
      const rows = await getGymLogs();
      setLogs(rows);
    } catch (err) {
      console.error(err);
      toast.error('Failed to load gym logs');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLogs();
  }, []);

  useEffect(() => {
    if (!lockdownActive) return;

    setEditingId(null);
    setDeleteModal({ open: false, logId: null, memberName: '' });
  }, [lockdownActive]);

  const handleChange = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleAddLog = async (e) => {
    e.preventDefault();

    const payload = {
      memberName: form.memberName.trim(),
      subscriptionType: form.subscriptionType,
      date: form.date,
      timeIn: form.timeIn || null,
      timeOut: form.timeOut || null,
      approved: false,
    };

    if (!payload.memberName) return toast.error('Member name is required');
    if (!payload.subscriptionType) return toast.error('Membership category is required');
    if (!payload.date) return toast.error('Date is required');

    setSaving(true);
    try {
      await createGymLog(payload);
      toast.success('Gym log entry added');
      setForm((prev) => ({ ...initialForm, date: prev.date }));
      await fetchLogs();
    } catch (err) {
      console.error(err);
      toast.error('Failed to add gym log entry');
    } finally {
      setSaving(false);
    }
  };

  const handleApprovalToggle = async (log) => {
    setApprovingId(log.id);
    try {
      await updateGymLog(log.id, { approved: !log.approved });
      setLogs((prev) =>
        prev.map((row) => (row.id === log.id ? { ...row, approved: !row.approved } : row))
      );
      toast.success(!log.approved ? 'Log entry approved' : 'Approval removed');
    } catch (err) {
      console.error(err);
      toast.error('Failed to update approval status');
    } finally {
      setApprovingId(null);
    }
  };

  const handleDeleteClick = (log) => {
    setDeleteModal({
      open: true,
      logId: log.id,
      memberName: log.memberName || 'this gym log entry',
    });
  };

  const handleDeleteCancel = () => {
    if (deletingId) return;
    setDeleteModal({ open: false, logId: null, memberName: '' });
  };

  const handleDeleteConfirm = async () => {
    if (!deleteModal.logId) return;

    const logId = deleteModal.logId;
    setDeletingId(logId);
    try {
      await deleteGymLog(logId);
      setLogs((prev) => prev.filter((row) => row.id !== logId));

      if (editingId === logId) {
        setEditingId(null);
        setEditForm({
          memberName: '',
          subscriptionType: 'daily pass',
          date: '',
          timeIn: '',
          timeOut: '',
        });
      }

      setDeleteModal({ open: false, logId: null, memberName: '' });
      toast.success('Log entry deleted');
    } catch (err) {
      console.error(err);
      toast.error('Failed to delete log entry');
    } finally {
      setDeletingId(null);
    }
  };

  const handleEditStart = (log) => {
    setEditingId(log.id);
    setEditForm({
      memberName: log.memberName || '',
      subscriptionType: log.subscriptionType || 'daily pass',
      date: log.date || new Date().toISOString().slice(0, 10),
      timeIn: log.timeIn || '',
      timeOut: log.timeOut || '',
    });
  };

  const handleEditChange = (key, value) => {
    setEditForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleEditCancel = () => {
    if (updating) return;
    setEditingId(null);
    setEditForm({
      memberName: '',
      subscriptionType: 'daily pass',
      date: '',
      timeIn: '',
      timeOut: '',
    });
  };

  const handleEditSave = async (logId) => {
    const payload = {
      memberName: editForm.memberName.trim(),
      subscriptionType: editForm.subscriptionType,
      date: editForm.date,
      timeIn: editForm.timeIn || null,
      timeOut: editForm.timeOut || null,
    };

    if (!payload.memberName) return toast.error('Member name is required');
    if (!payload.subscriptionType) return toast.error('Membership category is required');
    if (!payload.date) return toast.error('Date is required');

    setUpdating(true);
    try {
      await updateGymLog(logId, payload);
      setLogs((prev) => prev.map((row) => (row.id === logId ? { ...row, ...payload } : row)));
      toast.success('Log entry updated');
      setEditingId(null);
      setEditForm({
        memberName: '',
        subscriptionType: 'daily pass',
        date: '',
        timeIn: '',
        timeOut: '',
      });
    } catch (err) {
      console.error(err);
      toast.error('Failed to update log entry');
    } finally {
      setUpdating(false);
    }
  };

  const filteredLogs = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return logs.filter((log) => {
      const subscriptionType = (log.subscriptionType || '').toLowerCase();
      const memberName = (log.memberName || '').toLowerCase();
      const date = (log.date || '').toLowerCase();
      const timeIn = (log.timeIn || '').toLowerCase();
      const timeOut = (log.timeOut || '').toLowerCase();
      const status = log.approved ? 'approved' : 'pending';
      const matchesSubscription =
        subscriptionFilter === 'all' || subscriptionType === subscriptionFilter;

      if (!matchesSubscription) return false;
      if (!term) return true;

      return (
        subscriptionType.includes(term) ||
        memberName.includes(term) ||
        date.includes(term) ||
        timeIn.includes(term) ||
        timeOut.includes(term) ||
        status.includes(term)
      );
    });
  }, [logs, searchTerm, subscriptionFilter]);

  const resolveLogoDataUrl = async () => {
    try {
      const response = await fetch('/landinglogo.png');
      const blob = await response.blob();
      return await blobToDataUrl(blob);
    } catch {
      return null;
    }
  };

  const handleDownloadLogs = async () => {
    setDownloading(true);
    try {
      const logoSrc = await resolveLogoDataUrl();
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });

      if (logoSrc) {
        try {
          pdf.addImage(logoSrc, 'PNG', 40, 34, 58, 58);
        } catch {
          // Continue even if logo decoding fails.
        }
      }

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(22);
      pdf.setTextColor(127, 29, 29);
      pdf.text('Mutant Factory', 110, 58);

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(11);
      pdf.setTextColor(55, 65, 81);
      pdf.text('Gym attendance report containing member time in and time out records.', 110, 76);
      pdf.text(`Generated on ${new Date().toLocaleString()}`, 110, 92);

      pdf.setDrawColor(252, 165, 165);
      pdf.line(40, 108, 555, 108);

      const bodyRows = logs.length
        ? logs.map((log, index) => [
            `${index + 1}`,
            log.memberName || '—',
            getSubscriptionLabel(log.subscriptionType),
            log.date || '—',
            log.timeIn || '—',
            log.timeOut || '—',
            log.approved ? 'Approved' : 'Pending',
            isDailyPass(log.subscriptionType) ? `PHP ${ENTRY_COST.toFixed(2)}` : 'PHP 0.00',
          ])
        : [['-', 'No gym log entries', '-', '-', '-', '-', '-', '-']];

      autoTable(pdf, {
        startY: 122,
        head: [['#', 'Member Name', 'Subscription Type', 'Date', 'Time In', 'Time Out', 'Status', 'Entry Cost']],
        body: bodyRows,
        margin: { left: 40, right: 40 },
        styles: { fontSize: 9, cellPadding: 6, textColor: [17, 24, 39] },
        headStyles: { fillColor: [254, 226, 226], textColor: [127, 29, 29] },
        alternateRowStyles: { fillColor: [255, 242, 242] },
      });

      const totalRevenue = logs.reduce(
        (sum, log) => (isDailyPass(log.subscriptionType) ? sum + ENTRY_COST : sum),
        0
      );
      const totalY = (pdf.lastAutoTable?.finalY || 150) + 24;

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(12);
      pdf.setTextColor(127, 29, 29);
      pdf.text(`Total Revenue: PHP ${totalRevenue.toFixed(2)}`, 40, totalY);

      pdf.save(`mutant-factory-gym-logs-${new Date().toISOString().slice(0, 10)}.pdf`);

      toast.success('Gym logs PDF downloaded');
    } catch (err) {
      console.error(err);
      toast.error('Failed to download PDF logs');
    } finally {
      setDownloading(false);
    }
  };

  const inputClass =
    'w-full px-4 py-3 rounded-lg bg-rose-50 border border-red-200 text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-400 focus:border-transparent';

  const tableInputClass =
    'w-full rounded-lg bg-rose-50 border border-red-200 text-slate-900 px-2.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-400 focus:border-transparent';

  return (
    <div className="space-y-8">
      <div className="bg-white rounded-2xl p-6 ring-1 ring-red-100">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <img src="/landinglogo.png" alt="Muscle Factory" className="h-12 w-12 object-contain" />
            <div>
              <h1 className="text-2xl font-bold text-slate-900">Muscle Factory Gym Logs</h1>
              <p className="text-sm text-slate-600">
                Manage member attendance records and approval status for gym activity.
              </p>
            </div>
          </div>

          {!lockdownActive && (
            <button
              type="button"
              onClick={handleDownloadLogs}
              disabled={downloading}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-red-700 hover:bg-red-800 disabled:opacity-50 text-white font-semibold transition-colors"
            >
              <HiOutlineDownload size={18} />
              {downloading ? 'Preparing...' : 'Download Full PDF'}
            </button>
          )}
        </div>
      </div>

      <form onSubmit={handleAddLog} className="bg-white rounded-2xl p-6 ring-1 ring-red-100 space-y-4">
        <h2 className="text-lg font-semibold">Add Gym Log Entry</h2>

        <div className="grid gap-4 md:grid-cols-5">
          <div>
            <label className="block text-sm text-slate-600 mb-1">Member Name</label>
            <input
              type="text"
              value={form.memberName}
              onChange={(e) => handleChange('memberName', e.target.value)}
              className={inputClass}
              placeholder="Member name"
              required
            />
          </div>

          <div>
            <label className="block text-sm text-slate-600 mb-1">Membership Category</label>
            <select
              value={form.subscriptionType}
              onChange={(e) => handleChange('subscriptionType', e.target.value)}
              className={inputClass}
              required
            >
              {SUBSCRIPTION_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm text-slate-600 mb-1">Date</label>
            <input
              type="date"
              value={form.date}
              onChange={(e) => handleChange('date', e.target.value)}
              className={`${inputClass} calendar-icon-white`}
              required
            />
          </div>

          <div>
            <label className="block text-sm text-slate-600 mb-1">Time In</label>
            <input
              type="time"
              value={form.timeIn}
              onChange={(e) => handleChange('timeIn', e.target.value)}
              className={inputClass}
            />
          </div>

          <div>
            <label className="block text-sm text-slate-600 mb-1">Time Out</label>
            <input
              type="time"
              value={form.timeOut}
              onChange={(e) => handleChange('timeOut', e.target.value)}
              className={inputClass}
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-red-700 hover:bg-red-800 disabled:opacity-50 text-white font-semibold transition-colors"
        >
          <HiOutlinePlus size={18} />
          {saving ? 'Saving...' : 'Add Entry'}
        </button>
      </form>

      <div className="bg-white rounded-2xl p-6 ring-1 ring-red-100">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Gym Log Table</h2>
          <div className="flex w-full sm:w-auto items-center gap-2">
            <div className="relative w-full sm:w-56">
              <HiOutlineFilter className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-600" size={18} />
              <select
                value={subscriptionFilter}
                onChange={(e) => setSubscriptionFilter(e.target.value)}
                className="w-full appearance-none rounded-lg bg-rose-50 border border-red-200 text-slate-900 pl-10 pr-8 py-2.5 focus:outline-none focus:ring-2 focus:ring-red-400 focus:border-transparent"
              >
                {SUBSCRIPTION_FILTER_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="relative w-full sm:w-72">
              <HiOutlineSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-600" size={18} />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search logs..."
                className="w-full rounded-lg bg-rose-50 border border-red-200 text-slate-900 placeholder-slate-500 pl-10 pr-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-red-400 focus:border-transparent"
              />
            </div>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center h-40">
            <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-red-600" />
          </div>
        ) : filteredLogs.length === 0 ? (
          <p className="text-slate-600">
            {searchTerm || subscriptionFilter !== 'all' ? 'No matching log entries found.' : 'No log entries yet.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-slate-600 border-b border-red-100">
                <tr>
                  <th className="pb-3 pr-4">Approved</th>
                  <th className="pb-3 pr-4">Member Name</th>
                  <th className="pb-3 pr-4">Subscription Type</th>
                  <th className="pb-3 pr-4">Date</th>
                  <th className="pb-3 pr-4">Time In</th>
                  <th className="pb-3 pr-4">Time Out</th>
                  {!lockdownActive && <th className="pb-3 pr-4">Action</th>}
                </tr>
              </thead>
              <tbody>
                {filteredLogs.map((log) => (
                  <tr key={log.id} className="border-b border-red-100/60">
                    <td className="py-3 pr-4">
                      <input
                        type="checkbox"
                        checked={!!log.approved}
                        disabled={
                          approvingId === log.id ||
                          deletingId === log.id ||
                          (updating && editingId === log.id)
                        }
                        onChange={() => handleApprovalToggle(log)}
                        className="h-4 w-4 rounded border-red-300 text-red-700 focus:ring-red-500"
                      />
                    </td>
                    <td className="py-3 pr-4 font-medium">
                      {editingId === log.id ? (
                        <input
                          type="text"
                          value={editForm.memberName}
                          onChange={(e) => handleEditChange('memberName', e.target.value)}
                          className={tableInputClass}
                        />
                      ) : (
                        log.memberName
                      )}
                    </td>
                    <td className="py-3 pr-4">
                      {editingId === log.id ? (
                        <select
                          value={editForm.subscriptionType}
                          onChange={(e) => handleEditChange('subscriptionType', e.target.value)}
                          className={tableInputClass}
                        >
                          {SUBSCRIPTION_OPTIONS.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      ) : (
                        getSubscriptionLabel(log.subscriptionType)
                      )}
                    </td>
                    <td className="py-3 pr-4">
                      {editingId === log.id ? (
                        <input
                          type="date"
                          value={editForm.date}
                          onChange={(e) => handleEditChange('date', e.target.value)}
                          className={`${tableInputClass} calendar-icon-white`}
                        />
                      ) : (
                        log.date || '—'
                      )}
                    </td>
                    <td className="py-3 pr-4">
                      {editingId === log.id ? (
                        <input
                          type="time"
                          value={editForm.timeIn}
                          onChange={(e) => handleEditChange('timeIn', e.target.value)}
                          className={tableInputClass}
                        />
                      ) : (
                        log.timeIn || '—'
                      )}
                    </td>
                    <td className="py-3 pr-4">
                      {editingId === log.id ? (
                        <input
                          type="time"
                          value={editForm.timeOut}
                          onChange={(e) => handleEditChange('timeOut', e.target.value)}
                          className={tableInputClass}
                        />
                      ) : (
                        log.timeOut || '—'
                      )}
                    </td>
                    {!lockdownActive && (
                      <td className="py-3 pr-4">
                        {editingId === log.id ? (
                          <div className="flex gap-2">
                            <button
                              type="button"
                              disabled={updating}
                              onClick={() => handleEditSave(log.id)}
                              className="inline-flex items-center gap-1 rounded-lg bg-red-700 hover:bg-red-800 disabled:opacity-50 text-white px-2.5 py-1.5 text-xs font-semibold transition-colors"
                            >
                              <HiOutlineCheck size={14} />
                              {updating ? 'Saving' : 'Save'}
                            </button>
                            <button
                              type="button"
                              disabled={updating}
                              onClick={handleEditCancel}
                              className="inline-flex items-center gap-1 rounded-lg bg-rose-100 hover:bg-rose-200 disabled:opacity-50 text-slate-700 px-2.5 py-1.5 text-xs font-semibold transition-colors"
                            >
                              <HiOutlineX size={14} />
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="flex gap-2">
                            <button
                              type="button"
                              disabled={deletingId === log.id}
                              onClick={() => handleEditStart(log)}
                              className="inline-flex items-center gap-1 rounded-lg bg-red-100 hover:bg-red-200 disabled:opacity-50 text-red-700 px-2.5 py-1.5 text-xs font-semibold transition-colors"
                            >
                              <HiOutlinePencil size={14} />
                              Edit
                            </button>
                            <button
                              type="button"
                              disabled={deletingId === log.id}
                              onClick={() => handleDeleteClick(log)}
                              className="inline-flex items-center gap-1 rounded-lg bg-rose-100 hover:bg-rose-200 disabled:opacity-50 text-rose-700 px-2.5 py-1.5 text-xs font-semibold transition-colors"
                            >
                              <HiOutlineTrash size={14} />
                              {deletingId === log.id ? 'Deleting' : 'Delete'}
                            </button>
                          </div>
                        )}
                      </td>
                    )}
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
      title="Delete Gym Log"
      message={
      <span>
      Are you sure you want to delete <strong className="text-red-600">{deleteModal.memberName}</strong>? This action cannot be undone.
      </span>
  }
  loading={!!deletingId}
/>
    </div>
  );
}