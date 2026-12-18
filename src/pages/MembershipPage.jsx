import { useEffect, useMemo, useState } from 'react';
import {
  createMembership,
  createNotification,
  createNotificationIfMissing,
  doesAccountEmailExist,
  getMemberships,
  getClients,
  restoreMembership,
  renewMembership,
  updateMembership,
  voidMembership,
} from '../services/firestoreService';
import toast from 'react-hot-toast';
import { HiOutlinePencil, HiOutlineSearch, HiOutlineTrash, HiOutlineEye, HiOutlineEyeOff } from 'react-icons/hi';
import { FaSort, FaSortDown, FaSortUp } from 'react-icons/fa';
import { validateEmail, validateAlphabeticName } from '../utils/validators';
import { useAuth } from '../context/AuthContext';
import {
  hasOverlappingMembership,
  isMembershipActiveOn,
  isMembershipExpired,
  isMembershipExpiringSoon,
  isMembershipVoided,
  validateMembershipDates,
  calculateRenewalPeriod,
} from '../utils/membership';

const MEMBERSHIP_TYPES = ['Monthly', 'Yearly'];
const PAYMENT_METHODS = ['Cash', 'GCash', 'Card', 'Bank Transfer'];

const initialForm = {
  clientId: '',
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
  const [clients, setClients] = useState([]);
  const [showVoided, setShowVoided] = useState(false);
  const [historyRecord, setHistoryRecord] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [sendingAlert, setSendingAlert] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [sortConfig, setSortConfig] = useState({ key: 'memberName', direction: 'asc' });
  const [deleteModal, setDeleteModal] = useState(initialDeleteModal);
  const [showFormModal, setShowFormModal] = useState(false);
const [renewalModal, setRenewalModal] = useState({ open: false, record: null, period: null });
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
      if (isMembershipVoided(record)) return;
      if (!isMembershipExpiringSoon(record)) return;
      const daysLeft = getDaysUntilExpiration(record.expirationDate);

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
    const load = async () => {
      try {
        const [membershipRows, clientRows] = await Promise.all([
          getMemberships(),
          getClients(user.uid),
        ]);
        setRecords(membershipRows);
        setClients(clientRows);
        await ensureExpirationNotifications(membershipRows);
      } catch (err) {
        console.error(err);
        toast.error('Failed to load membership records');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const handleChange = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleClientChange = (clientId) => {
    const client = clients.find((entry) => entry.id === clientId);
    setForm((prev) => ({
      ...prev,
      clientId,
      memberName: client?.name || '',
      memberEmail: client?.email || '',
    }));
  };

  const resetForm = () => {
    setForm(initialForm);
    setEditingId(null);
  };

  const handleEdit = (record) => {
    setEditingId(record.id);
    setForm({
      clientId: record.clientId || '',
      memberName: record.memberName || '',
      memberEmail: record.memberEmail || '',
      membershipType: record.membershipType || 'Monthly',
      startDate: record.startDate || '',
      expirationDate: record.expirationDate || '',
      paymentMethod: record.paymentMethod || 'Cash',
    });
    setShowFormModal(true);
  };

  const openCreateModal = () => {
    resetForm();
    setShowFormModal(true);
  };

  const closeFormModal = () => {
    if (saving) return;
    setShowFormModal(false);
    resetForm();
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
      await voidMembership(recordId);
      if (editingId === recordId) resetForm();
      toast.success('Membership record archived');
      setDeleteModal(initialDeleteModal);
      await fetchRecords();
    } catch (err) {
      console.error(err);
      toast.error('Failed to delete membership record');
    } finally {
      setDeleting(false);
    }
  };

  const handleRestore = async (record) => {
    try {
      await restoreMembership(record.id);
      toast.success('Membership restored');
      await fetchRecords();
    } catch (err) {
      console.error(err);
      toast.error('Failed to restore membership');
    }
  };

  const handleRenewClick = (record) => {
    if (isMembershipVoided(record)) {
      toast.error('Voided memberships cannot be renewed.');
      return;
    }
    const period = calculateRenewalPeriod(record);
    setRenewalModal({ open: true, record, period });
  };

  const confirmRenew = async () => {
    const record = renewalModal.record;
    if (!record) return;
    setSaving(true);
    try {
      await renewMembership(record.id);
      toast.success('Membership renewed as a new record');
      setRenewalModal({ open: false, record: null, period: null });
      await fetchRecords();
    } catch (err) {
      console.error(err);
      toast.error(err.code === 'membership-overlap' ? err.message : 'Failed to renew membership');
    } finally {
      setSaving(false);
    }
  };

  const getMembershipHistory = (record) => {
    if (record.clientId) {
      return records
        .filter((entry) => entry.clientId === record.clientId)
        .sort((a, b) => (a.startDate || '').localeCompare(b.startDate || ''));
    }

    return records
      .filter(
        (entry) =>
          !entry.clientId &&
          entry.memberName === record.memberName &&
          entry.memberEmail === record.memberEmail
      )
      .sort((a, b) => (a.startDate || '').localeCompare(b.startDate || ''));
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
    if (sortConfig.key !== key) return <FaSort className="text-[11px] text-text-muted" />;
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

  const visibleRecords = useMemo(
    () => filteredRecords.filter((record) => showVoided || !isMembershipVoided(record)),
    [filteredRecords, showVoided]
  );

  const handleSubmit = async (e) => {
    e.preventDefault();

    const client = clients.find((entry) => entry.id === form.clientId);
    const normalizedMemberEmail = normalizeEmail(client?.email || form.memberEmail);

    const payload = {
      clientId: form.clientId || null,
      memberName: (client?.name || form.memberName).trim(),
      memberEmail: normalizedMemberEmail || '',
      membershipType: form.membershipType,
      startDate: form.startDate,
      expirationDate: form.expirationDate,
      paymentMethod: form.paymentMethod,
    };

    if (!editingId && !payload.clientId) return toast.error('Select an active client');
    if (!payload.memberName) return toast.error('Member name is required');
    if (!validateAlphabeticName(payload.memberName))
      return toast.error('Member name can only contain letters, spaces, hyphens, and apostrophes');
    if (payload.memberEmail && !validateEmail(payload.memberEmail)) return toast.error('Enter a valid email address');

    if (!payload.membershipType) return toast.error('Membership type is required');
    const dateValidation = validateMembershipDates(payload.startDate, payload.expirationDate);
    if (!dateValidation.valid) return toast.error(dateValidation.error);
    if (!payload.paymentMethod) return toast.error('Payment method is required');

    if (
      payload.clientId &&
      hasOverlappingMembership(records, payload, editingId)
    ) {
      return toast.error('This client already has an overlapping membership.');
    }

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
       setShowFormModal(false);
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
    if (!validateAlphabeticName(memberName))
      return toast.error('Member name can only contain letters, spaces, hyphens, and apostrophes');
    if (!memberEmail) return toast.error('Email is required to send alert');
    if (!validateEmail(memberEmail)) return toast.error('Enter a valid email address');

    const accountExists = await doesAccountEmailExist(memberEmail);
    if (!accountExists) return toast.error('Email is not registered to an account.');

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
    'w-full px-4 py-3 rounded-lg bg-surface-subtle border border-border-default text-text-primary focus:outline-none focus:ring-2 focus:ring-accent focus:border-transparent';

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-accent" />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Membership Management</h1>
          <p className="text-text-secondary text-sm mt-1">Manage member subscription records.</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={openCreateModal}
            className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-accent hover:bg-accent-hover text-white font-semibold transition-colors"
          >
            Add Membership
          </button>
          <button
            type="button"
            onClick={() => setShowVoided((prev) => !prev)}
            aria-label={showVoided ? 'Hide voided memberships' : 'View voided memberships'}
            title={showVoided ? 'Hide voided memberships' : 'View voided memberships'}
            className="group inline-flex h-10 w-10 shrink-0 items-center justify-center gap-0 overflow-hidden rounded-lg border border-border-default px-2 text-red-700 transition-[width,background-color] duration-200 hover:w-fit hover:justify-start hover:gap-2 hover:bg-red-50 focus-visible:w-fit focus-visible:justify-start focus-visible:gap-2 focus-visible:outline-2 focus-visible:outline-accent"
          >
            {showVoided ? <HiOutlineEyeOff aria-hidden="true" size={18} className="shrink-0" /> : <HiOutlineEye aria-hidden="true" size={18} className="shrink-0" />}
            <span className="w-0 overflow-hidden whitespace-nowrap opacity-0 transition-[width,opacity] duration-200 group-hover:w-auto group-hover:opacity-100 group-focus-visible:w-auto group-focus-visible:opacity-100">
              {showVoided ? 'Hide Voided' : 'View Voided'}
            </span>
          </button>
        </div>
      </div>

      {showFormModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={closeFormModal}>
          <div className="card-base w-full max-w-3xl max-h-[90vh] overflow-y-auto bg-surface p-6" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-text-primary">{editingId ? 'Edit Membership Record' : 'Add Membership Record'}</h2>
              <button type="button" onClick={closeFormModal} className="btn-ghost">Close</button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-4">

        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label className="block text-sm text-text-secondary mb-1">Active Client</label>
            <select
              value={form.clientId}
              onChange={(e) => handleClientChange(e.target.value)}
              className={inputClass}
              required={!editingId}
            >
              <option value="">Select an active client</option>
              {clients.map((client) => (
                <option key={client.id} value={client.id}>
                  {client.name} {client.email ? `(${client.email})` : ''}
                </option>
              ))}
            </select>
            {editingId && !form.clientId && (
              <p className="mt-1 text-xs text-amber-700">
                This legacy record has no clientId. Select a client only if you intend to link it.
              </p>
            )}
          </div>

          <div className="rounded-lg bg-surface-subtle px-4 py-3 text-sm text-text-secondary">
            <p><span className="font-semibold">Member:</span> {form.memberName || 'Select a client'}</p>
            <p><span className="font-semibold">Email:</span> {form.memberEmail || '—'}</p>
            <p className="mt-1 text-xs text-text-muted">Saved as a historical snapshot on the membership record.</p>
          </div>

          <div>
            <label className="block text-sm text-text-secondary mb-1">Membership Type</label>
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
            <label className="block text-sm text-text-secondary mb-1">Subscription Start Date</label>
            <input
              type="date"
              value={form.startDate}
              onChange={(e) => handleChange('startDate', e.target.value)}
              className={`${inputClass} calendar-icon-white`}
              required
            />
          </div>

          <div>
            <label className="block text-sm text-text-secondary mb-1">Subscription Expiration Date</label>
            <input
              type="date"
              value={form.expirationDate}
              onChange={(e) => handleChange('expirationDate', e.target.value)}
              className={`${inputClass} calendar-icon-white`}
              required
            />
          </div>

          <div>
            <label className="block text-sm text-text-secondary mb-1">Payment Method</label>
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
            className="px-5 py-2.5 rounded-lg bg-accent hover:bg-accent-hover disabled:opacity-50 text-white font-semibold transition-colors"
          >
            {saving ? 'Saving…' : editingId ? 'Update Record' : 'Save Record'}
          </button>
          {editingId && (
            <>
              <button
                type="button"
                onClick={resetForm}
                className="px-5 py-2.5 rounded-lg bg-surface-subtle hover:bg-surface-muted text-text-secondary font-semibold transition-colors"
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
          </div>
        </div>
      )}

      {/* Search Bar */}
      <div className="relative">
        <HiOutlineSearch className="absolute left-4 top-1/2 -translate-y-1/2 text-text-secondary" size={20} />
        <input
          type="text"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder="Search membership records..."
          className="w-full pl-12 pr-4 py-3 rounded-lg bg-white border border-border-subtle text-text-primary placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-accent focus:border-transparent"
        />
      </div>

        {visibleRecords.length === 0 ? (
          <div className="bg-white rounded-2xl p-12 ring-1 ring-red-100 text-center">
            <p className="text-text-muted mb-4">
              {searchTerm ? 'No matching membership records found.' : 'No membership records yet.'}
            </p>
          </div>
        ) : (
          <div className="card-base transition-none p-6 bg-surface">
{/* Mobile membership cards */}
            <div className="space-y-3 md:hidden">
              {visibleRecords.map((record) => {
                return (
                  <div key={record.id} className="card-base p-4 bg-surface">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-text-primary">{record.memberName}</p>
                        <p className="text-xs text-text-muted">{record.memberEmail || '—'}</p>
                      </div>
                      {isMembershipVoided(record) ? (
                        <span className="badge-base badge-danger">Voided</span>
                      ) : isMembershipExpiringSoon(record) ? (
                        <span className="badge-base badge-warning">Expiring Soon</span>
                      ) : isMembershipActiveOn(record) ? (
                        <span className="badge-base badge-success">Active</span>
                      ) : isMembershipExpired(record) ? (
                        <span className="badge-base badge-danger">Expired</span>
                      ) : (
                        <span className="badge-base badge-neutral">Scheduled</span>
                      )}
                    </div>
                    <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
                      <div>
                        <dt className="text-text-muted">Type</dt>
                        <dd className="text-text-primary">{record.membershipType}</dd>
                      </div>
                      <div>
                        <dt className="text-text-muted">Payment</dt>
                        <dd className="text-text-primary">{record.paymentMethod}</dd>
                      </div>
                      <div>
                        <dt className="text-text-muted">Start</dt>
                        <dd className="text-text-primary">{record.startDate || '—'}</dd>
                      </div>
                      <div>
                        <dt className="text-text-muted">Expires</dt>
                        <dd className="text-text-primary">{record.expirationDate || '—'}</dd>
                      </div>
                    </dl>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button type="button" onClick={() => handleEdit(record)} className="btn-secondary text-xs py-1.5 px-3">Edit</button>
                      {!isMembershipVoided(record) && (
                        <button type="button" onClick={() => handleRenewClick(record)} disabled={saving} className="btn-secondary text-xs py-1.5 px-3">Renew</button>
                      )}
                      <button type="button" onClick={() => setHistoryRecord(record)} className="btn-secondary text-xs py-1.5 px-3">History</button>
                      {isMembershipVoided(record) ? (
                        <button type="button" onClick={() => handleRestore(record)} className="btn-secondary text-xs py-1.5 px-3">Restore</button>
                      ) : (
                        <button type="button" onClick={() => handleDeleteClick(record)} className="btn-danger text-xs py-1.5 px-3">Void</button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-text-secondary border-b border-border-subtle">
                <tr>
                  <th className="pb-3 px-4 text-center">
                    <button
                      type="button"
                      onClick={() => handleSort('memberName')}
                      className="inline-flex items-center gap-1.5 hover:text-red-800 transition-colors"
                    >
                      Member Name {renderSortIcon('memberName')}
                    </button>
                  </th>
                  <th className="pb-3 px-4 text-center">
                    <button
                      type="button"
                      onClick={() => handleSort('memberEmail')}
                      className="inline-flex items-center gap-1.5 hover:text-red-800 transition-colors"
                    >
                      Email {renderSortIcon('memberEmail')}
                    </button>
                  </th>
                  <th className="pb-3 px-4 text-center">
                    <button
                      type="button"
                      onClick={() => handleSort('membershipType')}
                      className="inline-flex items-center gap-1.5 hover:text-red-800 transition-colors"
                    >
                      Membership Type {renderSortIcon('membershipType')}
                    </button>
                  </th>
                  <th className="pb-3 px-4 text-center">
                    <button
                      type="button"
                      onClick={() => handleSort('startDate')}
                      className="inline-flex items-center gap-1.5 hover:text-red-800 transition-colors"
                    >
                      Starting Date {renderSortIcon('startDate')}
                    </button>
                  </th>
                  <th className="pb-3 px-4 text-center">
                    <button
                      type="button"
                      onClick={() => handleSort('expirationDate')}
                      className="inline-flex items-center gap-1.5 hover:text-red-800 transition-colors"
                    >
                      Expiration Date {renderSortIcon('expirationDate')}
                    </button>
                  </th>
                  <th className="pb-3 px-4 text-center">
                    <button
                      type="button"
                      onClick={() => handleSort('paymentMethod')}
                      className="inline-flex items-center gap-1.5 hover:text-red-800 transition-colors"
                    >
                      Payment Method {renderSortIcon('paymentMethod')}
                    </button>
                  </th>
                  <th className="pb-3 px-4 text-center">Actions</th>
                </tr>
              </thead>
              <tbody>
                {visibleRecords.map((record) => {
                  return (
                  <tr key={record.id} className="border-b border-border-subtle/50">
                    <td className="py-3 pr-4 font-medium">{record.memberName}</td>
                    <td className="py-3 pr-4 text-text-secondary">{record.memberEmail || '—'}</td>
                    <td className="py-3 px-4 text-center">
                      {record.membershipType}
                      <span className="block mt-1">
                        {isMembershipVoided(record) ? (
                          <span className="badge-base badge-danger">Voided</span>
                        ) : isMembershipExpiringSoon(record) ? (
                          <span className="badge-base badge-warning">Expiring Soon</span>
                        ) : isMembershipActiveOn(record) ? (
                          <span className="badge-base badge-success">Active</span>
                        ) : isMembershipExpired(record) ? (
                          <span className="badge-base badge-danger">Expired</span>
                        ) : (
                          <span className="badge-base badge-neutral">Scheduled</span>
                        )}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-center">{record.startDate || '—'}</td>
                    <td className="py-3 px-4 text-center">{record.expirationDate}</td>
                    <td className="py-3 px-4 text-center">{record.paymentMethod}</td>
                    <td className="py-3 pr-4">
                      <div className="flex gap-2">
                        <button
                          onClick={() => handleEdit(record)}
                          className="p-2 rounded-lg bg-red-100 hover:bg-red-200 text-red-700 transition-colors"
                          title="Edit membership"
                        >
                          <HiOutlinePencil size={16} />
                        </button>
                        {!isMembershipVoided(record) && (
                          <button
                            onClick={() => handleRenewClick(record)}
                            disabled={saving}
                            className="px-3 py-2 rounded-lg bg-emerald-100 hover:bg-emerald-200 disabled:opacity-50 text-emerald-700 transition-colors"
                            title="Renew membership"
                          >
                            Renew
                          </button>
                        )}
                        <button
                          onClick={() => setHistoryRecord(record)}
                          className="px-3 py-2 rounded-lg bg-surface-subtle hover:bg-surface-muted text-text-primary transition-colors"
                          title="View membership history"
                        >
                          History
                        </button>
                        {isMembershipVoided(record) ? (
                          <button
                            onClick={() => handleRestore(record)}
                            className="px-3 py-2 rounded-lg bg-emerald-100 hover:bg-emerald-200 text-emerald-700 transition-colors"
                            title="Restore membership"
                          >
                            Restore
                          </button>
                        ) : (
                          <button
                            onClick={() => handleDeleteClick(record)}
                            className="p-2 rounded-lg bg-red-600/10 hover:bg-red-600/20 text-red-400 transition-colors"
                            title="Void membership"
                          >
                            <HiOutlineTrash size={16} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );

                })}

              </tbody>
            </table>
            </div>
          </div>
        )}


      {historyRecord && (
        <div className="card-base p-6 bg-surface">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-lg font-semibold">Membership History</h2>
              <p className="text-sm text-text-secondary">
                {historyRecord.memberName || 'Selected member'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setHistoryRecord(null)}
              className="px-3 py-2 rounded-lg bg-surface-subtle hover:bg-surface-muted text-text-secondary"
            >
              Close
            </button>
          </div>
          <div className="space-y-2">
            {getMembershipHistory(historyRecord).map((entry) => (
              <div key={entry.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-surface-subtle px-4 py-3 text-sm">
                <span>
                  {entry.startDate || 'Unknown start'} to {entry.expirationDate || 'Unknown expiration'}
                </span>
                <span className="text-text-secondary">
                  {isMembershipVoided(entry) ? 'Voided' : entry.id === historyRecord.id ? 'Selected record' : 'Renewal history'}
                  {entry.previousMembershipId ? ` · Previous: ${entry.previousMembershipId}` : ''}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {deleteModal.open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-red-900/20 backdrop-blur-sm p-4"
          onClick={handleCloseDeleteModal}
        >
          <div
            className="bg-white rounded-2xl p-6 max-w-md w-full ring-1 ring-red-100 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-semibold mb-2">Void Membership Record</h3>

            {deleteModal.step === 1 ? (
              <p className="text-sm text-text-secondary mb-6">
                You are about to delete the record for{' '}
                <span className="text-red-600 font-bold">{deleteModal.record?.memberName || 'this member'}</span>.
                Continue to final confirmation?
              </p>
            ) : (
              <p className="text-sm text-red-700 mb-6">
                Final confirmation: this will hide the membership from active records but preserve its history. It can be restored later.
              </p>
            )}

            <div className="flex gap-3">
              {deleteModal.step === 1 ? (
                <>
                  <button
                    type="button"
                    onClick={handleCloseDeleteModal}
                    className="flex-1 py-2.5 rounded-lg bg-surface-subtle hover:bg-surface-muted text-text-secondary font-medium transition-colors"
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
                    className="flex-1 py-2.5 rounded-lg bg-surface-subtle hover:bg-surface-muted disabled:opacity-50 text-text-secondary font-medium transition-colors"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={handleDeleteConfirm}
                    className="flex-1 py-2.5 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white font-medium transition-colors"
                  >
                    {deleting ? 'Voiding...' : 'Void Membership'}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {renewalModal.open && renewalModal.period && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setRenewalModal({ open: false, record: null, period: null })}>
          <div className="card-base w-full max-w-md bg-surface p-6" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-semibold text-text-primary mb-2">Confirm Renewal</h3>
            <p className="text-sm text-text-secondary mb-4">
              Renewing will create a new membership record. New period:
            </p>
            <div className="rounded-lg bg-surface-subtle p-3 text-sm mb-4">
              <p><span className="font-semibold">Start:</span> {renewalModal.period.startDate}</p>
              <p><span className="font-semibold">Expiration:</span> {renewalModal.period.expirationDate}</p>
            </div>
            <div className="flex gap-2 justify-end">
              <button type="button" onClick={() => setRenewalModal({ open: false, record: null, period: null })} className="btn-secondary text-xs">Cancel</button>
              <button type="button" onClick={confirmRenew} disabled={saving} className="btn-primary text-xs">{saving ? 'Renewing...' : 'Confirm Renewal'}</button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
