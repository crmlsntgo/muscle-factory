import { useEffect, useMemo, useState } from 'react';
import {
  createMembership,
  createNotification,
  createNotificationIfMissing,
  doesAccountEmailExist,
  deleteMembership,
  getMemberships,
  updateMembership,
} from '../services/firestoreService';
import toast from 'react-hot-toast';
import { HiOutlinePencil, HiOutlineSearch, HiOutlineTrash } from 'react-icons/hi';
import { FaSort, FaSortDown, FaSortUp } from 'react-icons/fa';
import { validateEmail } from '../utils/validators';
import { useAuth } from '../context/AuthContext';

const MEMBERSHIP_TYPES = ['Monthly', 'Yearly'];
const PAYMENT_METHODS = ['Cash', 'GCash', 'Card', 'Bank Transfer'];

const initialForm = {
  memberName: '',
  memberEmail: '',
  membershipType: 'Monthly',
  startDate: '',
  expirationDate: '',
  paymentMethod: 'Cash',
};

const initialDeleteModal = {
  open: false,
  step: 1,
  record: null,
};

export default function MembershipPage() {
  const { user } = useAuth();
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [sendingAlert, setSendingAlert] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [sortConfig, setSortConfig] = useState({ key: 'memberName', direction: 'asc' });
  const [deleteModal, setDeleteModal] = useState(initialDeleteModal);
  const [form, setForm] = useState(initialForm);

  const normalizeEmail = (value) => value.trim().toLowerCase();

  const getDaysUntilExpiration = (dateString) => {
    if (!dateString) return null;

    const expiry = new Date(dateString);
    if (Number.isNaN(expiry.getTime())) return null;

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    expiry.setHours(0, 0, 0, 0);

    return Math.ceil((expiry.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  };

  const formatDaysLeft = (daysLeft, fallbackDate) => {
    if (daysLeft == null) return `on ${fallbackDate}`;
    if (daysLeft === 0) return 'today';
    if (daysLeft > 0) return `in ${daysLeft} day${daysLeft === 1 ? '' : 's'} (${fallbackDate})`;
    return `on ${fallbackDate}`;
  };

  const ensureExpirationNotifications = async (rows) => {
    if (!rows.length) return;

    const tasks = [];

    rows.forEach((record) => {
      const daysLeft = getDaysUntilExpiration(record.expirationDate);
      if (daysLeft == null || daysLeft < 0 || daysLeft > 3) return;

      const memberName = record.memberName || 'Member';
      const dayText = daysLeft === 0 ? 'today' : `in ${daysLeft} day${daysLeft === 1 ? '' : 's'}`;
      const memberEmail = normalizeEmail(record.memberEmail || '');

      if (user?.uid) {
        tasks.push(
          createNotificationIfMissing(`admin-expiry-${user.uid}-${record.id}-${record.expirationDate}`, {
            recipientUserId: user.uid,
            recipientRole: 'admin',
            type: 'membership-expiring',
            title: 'Subscription Expiring Soon',
            message: `${memberName}'s subscription expires ${dayText} (${record.expirationDate}).`,
            metadata: {
              membershipId: record.id,
              memberName,
              expirationDate: record.expirationDate,
              daysLeft,
            },
          })
        );
      }

      if (memberEmail && validateEmail(memberEmail)) {
        tasks.push(
          createNotificationIfMissing(`member-expiry-${memberEmail}-${record.id}-${record.expirationDate}`, {
            recipientEmail: memberEmail,
            recipientRole: 'member',
            type: 'membership-expiring',
            title: 'Membership Renewal Reminder',
            message: `Hi ${memberName}, your membership expires ${dayText}. Please renew soon to avoid access interruption.`,
            metadata: {
              membershipId: record.id,
              memberName,
              expirationDate: record.expirationDate,
              daysLeft,
            },
          })
        );
      }
    });

    if (!tasks.length) return;
    await Promise.allSettled(tasks);
  };

  const fetchRecords = async () => {
    setLoading(true);
    try {
      const data = await getMemberships();
      setRecords(data);
      await ensureExpirationNotifications(data);
    } catch (err) {
      console.error(err);
      toast.error('Failed to load membership records');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRecords();
  }, []);

  const handleChange = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const resetForm = () => {
    setForm(initialForm);
    setEditingId(null);
  };

  const handleEdit = (record) => {
    setEditingId(record.id);
    setForm({
      memberName: record.memberName || '',
      memberEmail: record.memberEmail || '',
      membershipType: record.membershipType || 'Monthly',
      startDate: record.startDate || '',
      expirationDate: record.expirationDate || '',
      paymentMethod: record.paymentMethod || 'Cash',
    });
  };

  const handleDeleteClick = (record) => {
    setDeleteModal({ open: true, step: 1, record });
  };

  const handleCloseDeleteModal = () => {
    if (deleting) return;
    setDeleteModal(initialDeleteModal);
  };

  const handleDeleteStepForward = () => {
    setDeleteModal((prev) => ({ ...prev, step: 2 }));
  };

  const handleDeleteStepBack = () => {
    setDeleteModal((prev) => ({ ...prev, step: 1 }));
  };

  const handleDeleteConfirm = async () => {
    const recordId = deleteModal.record?.id;
    if (!recordId) return;

    setDeleting(true);
    try {
      await deleteMembership(recordId);
      if (editingId === recordId) resetForm();
      toast.success('Membership record deleted');
      setDeleteModal(initialDeleteModal);
      await fetchRecords();
    } catch (err) {
      console.error(err);
      toast.error('Failed to delete membership record');
    } finally {
      setDeleting(false);
    }
  };

  const handleSort = (key) => {
    setSortConfig((prev) => {
      if (prev.key === key) {
        return { key, direction: prev.direction === 'asc' ? 'desc' : 'asc' };
      }
      return { key, direction: 'asc' };
    });
  };

  const renderSortIcon = (key) => {
    if (sortConfig.key !== key) return <FaSort className="text-[11px] text-slate-500" />;
    return sortConfig.direction === 'asc' ? (
      <FaSortUp className="text-[11px] text-red-700" />
    ) : (
      <FaSortDown className="text-[11px] text-red-700" />
    );
  };

  const sortedRecords = useMemo(() => {
    const rows = [...records];
    const { key, direction } = sortConfig;

    rows.sort((a, b) => {
      let aValue;
      let bValue;

      if (key === 'startDate' || key === 'expirationDate') {
        aValue = a[key] ? new Date(a[key]).getTime() : 0;
        bValue = b[key] ? new Date(b[key]).getTime() : 0;
      } else {
        aValue = (a[key] || '').toString().toLowerCase();
        bValue = (b[key] || '').toString().toLowerCase();
      }

      if (aValue < bValue) return direction === 'asc' ? -1 : 1;
      if (aValue > bValue) return direction === 'asc' ? 1 : -1;
      return 0;
    });

    return rows;
  }, [records, sortConfig]);

  const filteredRecords = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return sortedRecords;

    return sortedRecords.filter((record) => {
      const name = (record.memberName || '').toLowerCase();
      const memberEmail = (record.memberEmail || '').toLowerCase();
      const membershipType = (record.membershipType || '').toLowerCase();
      const startDate = (record.startDate || '').toLowerCase();
      const expirationDate = (record.expirationDate || '').toLowerCase();
      const paymentMethod = (record.paymentMethod || '').toLowerCase();

      return (
        name.includes(term) ||
        memberEmail.includes(term) ||
        membershipType.includes(term) ||
        startDate.includes(term) ||
        expirationDate.includes(term) ||
        paymentMethod.includes(term)
      );
    });
  }, [searchTerm, sortedRecords]);

  const handleSubmit = async (e) => {
    e.preventDefault();

    const payload = {
      memberName: form.memberName.trim(),
      memberEmail: normalizeEmail(form.memberEmail),
      membershipType: form.membershipType,
      startDate: form.startDate,
      expirationDate: form.expirationDate,
      paymentMethod: form.paymentMethod,
    };

    if (!payload.memberName) return toast.error('Member name is required');
    if (!payload.memberEmail) return toast.error('Email is required');
    if (!validateEmail(payload.memberEmail)) return toast.error('Enter a valid email address');

    const accountExists = await doesAccountEmailExist(payload.memberEmail);
    if (!accountExists) {
      return toast.error('This email does not exist for any account');
    }

    if (!payload.membershipType) return toast.error('Membership type is required');
    if (!payload.startDate) return toast.error('Starting date is required');
    if (!payload.expirationDate) return toast.error('Expiration date is required');
    if (!payload.paymentMethod) return toast.error('Payment method is required');

    setSaving(true);
    try {
      if (editingId) {
        await updateMembership(editingId, payload);
        toast.success('Membership record updated');
      } else {
        await createMembership(payload);
        toast.success('Membership record added');
      }
      resetForm();
      await fetchRecords();
    } catch (err) {
      console.error(err);
      toast.error('Failed to save membership record');
    } finally {
      setSaving(false);
    }
  };

  const handleSendAlert = async () => {
    if (!editingId) return;

    const memberName = form.memberName.trim();
    const memberEmail = normalizeEmail(form.memberEmail);

    if (!memberName) return toast.error('Member name is required');
    if (!memberEmail) return toast.error('Email is required to send alert');
    if (!validateEmail(memberEmail)) return toast.error('Enter a valid email address');

    const daysLeft = getDaysUntilExpiration(form.expirationDate);
    const expiryText = formatDaysLeft(daysLeft, form.expirationDate || 'soon');

    setSendingAlert(true);
    try {
      await createNotification({
        recipientEmail: memberEmail,
        recipientRole: 'member',
        type: 'manual-member-alert',
        title: 'Membership Alert',
        message: `Hi ${memberName}, this is a reminder that your membership expires ${expiryText}. Please contact the gym for renewal options.`,
        metadata: {
          membershipId: editingId,
          memberName,
          expirationDate: form.expirationDate || null,
          triggeredByAdminUid: user?.uid || null,
        },
      });
      toast.success('Alert sent to member');
    } catch (err) {
      console.error(err);
      toast.error('Failed to send alert');
    } finally {
      setSendingAlert(false);
    }
  };

  const inputClass =
    'w-full px-4 py-3 rounded-lg bg-rose-50 border border-red-200 text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-400 focus:border-transparent';

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold">Membership Management</h1>
        <p className="text-slate-600 text-sm mt-1">Create and update member subscription records.</p>
      </div>

      <form onSubmit={handleSubmit} className="bg-white rounded-2xl p-6 ring-1 ring-red-100 space-y-4">
        <h2 className="text-lg font-semibold">{editingId ? 'Edit Member Record' : 'Add Member Record'}</h2>

        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label className="block text-sm text-slate-600 mb-1">Member Name</label>
            <input
              type="text"
              value={form.memberName}
              onChange={(e) => handleChange('memberName', e.target.value)}
              className={inputClass}
              placeholder="Full Name"
              required
            />
          </div>

          <div>
            <label className="block text-sm text-slate-600 mb-1">Member Email</label>
            <input
              type="email"
              value={form.memberEmail}
              onChange={(e) => handleChange('memberEmail', e.target.value)}
              className={inputClass}
              placeholder="member@email.com"
              required
            />
          </div>

          <div>
            <label className="block text-sm text-slate-600 mb-1">Membership Type</label>
            <select
              value={form.membershipType}
              onChange={(e) => handleChange('membershipType', e.target.value)}
              className={inputClass}
            >
              {MEMBERSHIP_TYPES.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm text-slate-600 mb-1">Subscription Start Date</label>
            <input
              type="date"
              value={form.startDate}
              onChange={(e) => handleChange('startDate', e.target.value)}
              className={`${inputClass} calendar-icon-white`}
              required
            />
          </div>

          <div>
            <label className="block text-sm text-slate-600 mb-1">Subscription Expiration Date</label>
            <input
              type="date"
              value={form.expirationDate}
              onChange={(e) => handleChange('expirationDate', e.target.value)}
              className={`${inputClass} calendar-icon-white`}
              required
            />
          </div>

          <div>
            <label className="block text-sm text-slate-600 mb-1">Payment Method</label>
            <select
              value={form.paymentMethod}
              onChange={(e) => handleChange('paymentMethod', e.target.value)}
              className={inputClass}
            >
              {PAYMENT_METHODS.map((method) => (
                <option key={method} value={method}>
                  {method}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap gap-3 pt-2">
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 rounded-lg bg-red-700 hover:bg-red-800 disabled:opacity-50 text-white font-semibold transition-colors"
          >
            {saving ? 'Saving…' : editingId ? 'Update Record' : 'Save Record'}
          </button>
          {editingId && (
            <>
              <button
                type="button"
                onClick={resetForm}
                className="px-5 py-2.5 rounded-lg bg-rose-100 hover:bg-rose-200 text-slate-700 font-semibold transition-colors"
              >
                Cancel Edit
              </button>
              <button
                type="button"
                onClick={handleSendAlert}
                disabled={sendingAlert || saving}
                className="px-5 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-semibold transition-colors"
              >
                {sendingAlert ? 'Sending...' : 'Send Alert'}
              </button>
            </>
          )}
        </div>
      </form>

      <div className="bg-white rounded-2xl p-6 ring-1 ring-red-100">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Membership Table</h2>
          <div className="relative w-full sm:w-72">
            <HiOutlineSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-600" size={18} />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search membership records..."
              className="w-full rounded-lg bg-rose-50 border border-red-200 text-slate-900 placeholder-gray-500 pl-10 pr-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-red-400 focus:border-transparent"
            />
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center h-40">
            <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-red-600" />
          </div>
        ) : filteredRecords.length === 0 ? (
          <p className="text-slate-600">{searchTerm ? 'No matching membership records found.' : 'No membership records yet.'}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-slate-600 border-b border-red-100">
                <tr>
                  <th className="pb-3 pr-4">
                    <button
                      type="button"
                      onClick={() => handleSort('memberName')}
                      className="inline-flex items-center gap-1.5 hover:text-red-800 transition-colors"
                    >
                      Member Name {renderSortIcon('memberName')}
                    </button>
                  </th>
                  <th className="pb-3 pr-4">
                    <button
                      type="button"
                      onClick={() => handleSort('memberEmail')}
                      className="inline-flex items-center gap-1.5 hover:text-red-800 transition-colors"
                    >
                      Email {renderSortIcon('memberEmail')}
                    </button>
                  </th>
                  <th className="pb-3 pr-4">
                    <button
                      type="button"
                      onClick={() => handleSort('membershipType')}
                      className="inline-flex items-center gap-1.5 hover:text-red-800 transition-colors"
                    >
                      Membership Type {renderSortIcon('membershipType')}
                    </button>
                  </th>
                  <th className="pb-3 pr-4">
                    <button
                      type="button"
                      onClick={() => handleSort('startDate')}
                      className="inline-flex items-center gap-1.5 hover:text-red-800 transition-colors"
                    >
                      Starting Date {renderSortIcon('startDate')}
                    </button>
                  </th>
                  <th className="pb-3 pr-4">
                    <button
                      type="button"
                      onClick={() => handleSort('expirationDate')}
                      className="inline-flex items-center gap-1.5 hover:text-red-800 transition-colors"
                    >
                      Expiration Date {renderSortIcon('expirationDate')}
                    </button>
                  </th>
                  <th className="pb-3 pr-4">
                    <button
                      type="button"
                      onClick={() => handleSort('paymentMethod')}
                      className="inline-flex items-center gap-1.5 hover:text-red-800 transition-colors"
                    >
                      Payment Method {renderSortIcon('paymentMethod')}
                    </button>
                  </th>
                  <th className="pb-3 pr-4">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredRecords.map((record) => (
                  <tr key={record.id} className="border-b border-red-100/50">
                    <td className="py-3 pr-4 font-medium">{record.memberName}</td>
                    <td className="py-3 pr-4 text-slate-600">{record.memberEmail || '—'}</td>
                    <td className="py-3 pr-4">{record.membershipType}</td>
                    <td className="py-3 pr-4">{record.startDate || '—'}</td>
                    <td className="py-3 pr-4">{record.expirationDate}</td>
                    <td className="py-3 pr-4">{record.paymentMethod}</td>
                    <td className="py-3 pr-4">
                      <div className="flex gap-2">
                        <button
                          onClick={() => handleEdit(record)}
                          className="p-2 rounded-lg bg-red-100 hover:bg-red-200 text-red-700 transition-colors"
                          title="Edit membership"
                        >
                          <HiOutlinePencil size={16} />
                        </button>
                        <button
                          onClick={() => handleDeleteClick(record)}
                          className="p-2 rounded-lg bg-red-600/10 hover:bg-red-600/20 text-red-400 transition-colors"
                          title="Delete membership"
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

      {deleteModal.open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-red-900/20 backdrop-blur-sm p-4"
          onClick={handleCloseDeleteModal}
        >
          <div
            className="bg-white rounded-2xl p-6 max-w-md w-full ring-1 ring-red-100 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-semibold mb-2">Delete Membership Record</h3>

            {deleteModal.step === 1 ? (
              <p className="text-sm text-slate-600 mb-6">
                You are about to delete the record for{' '}
                <span className="text-red-600 font-bold">{deleteModal.record?.memberName || 'this member'}</span>.
                Continue to final confirmation?
              </p>
            ) : (
              <p className="text-sm text-red-700 mb-6">
                Final confirmation: this action will permanently delete this membership record and cannot be undone.
              </p>
            )}

            <div className="flex gap-3">
              {deleteModal.step === 1 ? (
                <>
                  <button
                    type="button"
                    onClick={handleCloseDeleteModal}
                    className="flex-1 py-2.5 rounded-lg bg-rose-100 hover:bg-rose-200 text-slate-700 font-medium transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleDeleteStepForward}
                    className="flex-1 py-2.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-medium transition-colors"
                  >
                    Continue
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={handleDeleteStepBack}
                    className="flex-1 py-2.5 rounded-lg bg-rose-100 hover:bg-rose-200 disabled:opacity-50 text-slate-700 font-medium transition-colors"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={handleDeleteConfirm}
                    className="flex-1 py-2.5 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white font-medium transition-colors"
                  >
                    {deleting ? 'Deleting...' : 'Delete Permanently'}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}



