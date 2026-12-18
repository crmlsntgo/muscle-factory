import { useEffect, useMemo, useState } from 'react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import toast from 'react-hot-toast';
import {
  HiOutlineCheck,
  HiOutlineClock,
  HiOutlineDownload,
  HiOutlineExclamationCircle,
  HiOutlineFilter,
  HiOutlineInformationCircle,
  HiOutlinePencil,
  HiOutlinePlus,
  HiOutlineSearch,
  HiOutlineTrash,
  HiOutlineUser,
  HiOutlineX,
} from 'react-icons/hi';
import { FaDumbbell } from 'react-icons/fa';
import {
  createGymLog,
  getClients,
  getGymLogs,
  getMemberships,
  updateGymLog,
  voidGymLog,
} from '../services/firestoreService';
import { useAuth } from '../context/AuthContext';
import ConfirmModal from '../components/Common/ConfirmModal';
import { useLockdown } from '../context/useLockdown';
import {
  evaluateMembershipEligibility,
  isMembershipExpiringSoon,
} from '../utils/membership';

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

const getCurrentTimeStr = () => {
  const now = new Date();
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
};

const getTodayDateStr = () => new Date().toISOString().slice(0, 10);

const initialForm = {
  clientId: '',
  memberName: '',
  subscriptionType: 'daily pass',
  date: getTodayDateStr(),
  timeIn: '',
  timeOut: '',
  membershipOverride: false,
  membershipOverrideReason: '',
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
  const { user } = useAuth();
  const { lockdownActive } = useLockdown();

  const [clients, setClients] = useState([]);
  const [memberships, setMemberships] = useState([]);
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [approvingId, setApprovingId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [deleteModal, setDeleteModal] = useState({ open: false, logId: null, memberName: '' });
const [overrideModal, setOverrideModal] = useState({ open: false, reason: '', context: 'create' });

  const [searchTerm, setSearchTerm] = useState('');
  const [subscriptionFilter, setSubscriptionFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  const [editingId, setEditingId] = useState(null);
  const [updating, setUpdating] = useState(false);
  const [editForm, setEditForm] = useState({
    memberName: '',
    subscriptionType: 'daily pass',
    date: '',
    timeIn: '',
    timeOut: '',
    membershipOverride: false,
    membershipOverrideReason: '',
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
  }, [user?.uid]);

  useEffect(() => {
    if (!user?.uid) return;

    const fetchSupportingData = async () => {
      try {
        const [clientsData, membershipsData] = await Promise.all([
          getClients(user.uid),
          getMemberships(),
        ]);
        setClients(clientsData);
        setMemberships(membershipsData);
      } catch (err) {
        console.error(err);
        toast.error('Failed to load membership or client data');
      }
    };

    fetchSupportingData();
  }, [user?.uid]);

  useEffect(() => {
    if (!lockdownActive) return;

    setEditingId(null);
    setDeleteModal({ open: false, logId: null, memberName: '' });
  }, [lockdownActive]);

  // Real-time eligibility evaluation for selected client and date
  const selectedClient = useMemo(
    () => clients.find((entry) => entry.id === form.clientId) || null,
    [clients, form.clientId]
  );

  const selectedClientMemberships = useMemo(() => {
    if (!form.clientId) return [];
    return memberships.filter((m) => m.clientId === form.clientId);
  }, [memberships, form.clientId]);

  const clientEligibility = useMemo(() => {
    if (!form.clientId) return null;
    return evaluateMembershipEligibility(selectedClientMemberships, {
      subscriptionType: form.subscriptionType,
      date: form.date,
    });
  }, [selectedClientMemberships, form.clientId, form.subscriptionType, form.date]);

  const activeMembershipRecord = useMemo(() => {
    if (!clientEligibility?.validMemberships?.length) return null;
    return clientEligibility.validMemberships[0];
  }, [clientEligibility]);

  const isExpiringSoon = useMemo(() => {
    if (!activeMembershipRecord) return false;
    return isMembershipExpiringSoon(activeMembershipRecord, form.date, 3);
  }, [activeMembershipRecord, form.date]);

  // Open check-in detection for selected member on current date
  const openCheckInForSelected = useMemo(() => {
    if (!form.clientId || !form.date) return null;
    return logs.find(
      (log) =>
        log.clientId === form.clientId &&
        log.date === form.date &&
        log.status !== 'void' &&
        !log.timeOut
    );
  }, [logs, form.clientId, form.date]);

  const editingLog = useMemo(() => logs.find((log) => log.id === editingId) || null, [logs, editingId]);

const editClientMemberships = useMemo(() => {
  if (!editingLog?.clientId) return [];
  return memberships.filter((m) => m.clientId === editingLog.clientId);
}, [memberships, editingLog]);

const editEligibility = useMemo(() => {
  if (!editingLog) return null;
  return evaluateMembershipEligibility(editClientMemberships, {
    subscriptionType: editForm.subscriptionType,
    date: editForm.date,
  });
}, [editClientMemberships, editingLog, editForm.subscriptionType, editForm.date]);
  const handleClientSelect = (clientId) => {
    const client = clients.find((c) => c.id === clientId);
    if (!client) {
      setForm((prev) => ({
        ...prev,
        clientId: '',
        memberName: '',
        membershipOverride: false,
        membershipOverrideReason: '',
      }));
      return;
    }

    // Check if client has active membership today
    const clientMems = memberships.filter((m) => m.clientId === client.id);
    const testEligibility = evaluateMembershipEligibility(clientMems, {
      subscriptionType: 'monthly subscription',
      date: form.date || getTodayDateStr(),
    });

    const defaultSub = testEligibility.eligible ? 'monthly subscription' : 'daily pass';

    setForm((prev) => ({
      ...prev,
      clientId: client.id,
      memberName: client.name || '',
      subscriptionType: defaultSub,
      membershipOverride: false,
      membershipOverrideReason: '',
    }));
  };

  const handleChange = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleSetTimeInNow = () => {
    handleChange('timeIn', getCurrentTimeStr());
  };

  const handleSetTimeOutNow = () => {
    handleChange('timeOut', getCurrentTimeStr());
  };

  const handleQuickCheckOut = async (logToClose) => {
    if (!logToClose?.id) return;
    const nowTime = getCurrentTimeStr();
    try {
      await updateGymLog(logToClose.id, { timeOut: nowTime });
      setLogs((prev) =>
        prev.map((row) => (row.id === logToClose.id ? { ...row, timeOut: nowTime } : row))
      );
      toast.success(`Checked out ${logToClose.memberName} at ${nowTime}`);
    } catch (err) {
      console.error(err);
      toast.error('Failed to update time out');
    }
  };

  const handleAddLog = async (e) => {
    e.preventDefault();
    if (saving) return;

    const payload = {
      clientId: form.clientId,
      memberName: form.memberName.trim(),
      subscriptionType: form.subscriptionType,
      date: form.date,
      timeIn: form.timeIn || getCurrentTimeStr(),
      timeOut: form.timeOut || null,
      approved: false,
      membershipOverride: form.membershipOverride,
      membershipOverrideReason: form.membershipOverrideReason,
    };

    if (!payload.clientId) return toast.error('Select an active member');
    if (!payload.subscriptionType) return toast.error('Membership category is required');
    if (!payload.date) return toast.error('Date is required');

    // Frontend validation for ineligible monthly check-in without override
    if (
      payload.subscriptionType === 'monthly subscription' &&
      !clientEligibility?.eligible
    ) {
      if (!payload.membershipOverride || !payload.membershipOverrideReason.trim()) {
        return toast.error(
          'This member does not have an active membership for the selected date. An authorized override reason is required.'
        );
      }
    }

    if (payload.membershipOverride && !payload.membershipOverrideReason.trim()) {
      return toast.error('Enter a reason for the membership override');
    }

    setSaving(true);
    try {
      await createGymLog(payload);
      toast.success(`Check-in recorded for ${payload.memberName}`);
      setForm((prev) => ({
        ...initialForm,
        date: prev.date,
        timeIn: '',
        timeOut: '',
      }));
      await fetchLogs();
    } catch (err) {
      console.error(err);
      toast.error(err?.message || 'Failed to add gym log entry');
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
      await voidGymLog(logId);
      setLogs((prev) =>
        prev.map((row) =>
          row.id === logId ? { ...row, status: 'void', voidedAt: new Date().toISOString() } : row
        )
      );

      if (editingId === logId) {
        setEditingId(null);
        setEditForm({
          memberName: '',
          subscriptionType: 'daily pass',
          date: '',
          timeIn: '',
          timeOut: '',
          membershipOverride: false,
          membershipOverrideReason: '',
        });
      }

      setDeleteModal({ open: false, logId: null, memberName: '' });
      toast.success('Log entry voided');
    } catch (err) {
      console.error(err);
      toast.error('Failed to void log entry');
    } finally {
      setDeletingId(null);
    }
  };

  const handleEditStart = (log) => {
    setEditingId(log.id);
    setEditForm({
      memberName: log.memberName || '',
      subscriptionType: log.subscriptionType || 'daily pass',
      date: log.date || getTodayDateStr(),
      timeIn: log.timeIn || '',
      timeOut: log.timeOut || '',
      membershipOverride: !!log.membershipOverride,
      membershipOverrideReason: log.membershipOverrideReason || '',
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
      membershipOverride: false,
      membershipOverrideReason: '',
    });
  };

  const handleEditSave = async (logId) => {
    const payload = {
      memberName: editForm.memberName.trim(),
      subscriptionType: editForm.subscriptionType,
      date: editForm.date,
      timeIn: editForm.timeIn || null,
      timeOut: editForm.timeOut || null,
      membershipOverride: editForm.membershipOverride,
      membershipOverrideReason: editForm.membershipOverrideReason,
    };

    if (!payload.memberName) return toast.error('Member name is required');
    if (!payload.subscriptionType) return toast.error('Membership category is required');
    if (!payload.date) return toast.error('Date is required');
    if (payload.membershipOverride && !payload.membershipOverrideReason.trim()) {
      return toast.error('Enter a reason for the membership override');
    }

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
        membershipOverride: false,
        membershipOverrideReason: '',
      });
    } catch (err) {
      console.error(err);
      toast.error('Failed to update log entry');
    } finally {
      setUpdating(false);
    }
  };

  const handleOverrideConfirm = () => {
    const reason = overrideModal.reason.trim();
    if (!reason) {
      toast.error('Enter a reason for the membership override');
      return;
    }
    if (overrideModal.context === 'edit') {
      handleEditChange('membershipOverride', true);
      handleEditChange('membershipOverrideReason', reason);
    } else {
      setForm((prev) => ({
        ...prev,
        membershipOverride: true,
        membershipOverrideReason: reason,
      }));
    }
    setOverrideModal({ open: false, reason: '', context: 'create' });
  };
  const todayDateStr = getTodayDateStr();
  const kpiStats = useMemo(() => {
    const todayLogs = logs.filter((l) => l.date === todayDateStr && l.status !== 'void');
    const currentlyInGym = todayLogs.filter((l) => l.timeIn && !l.timeOut).length;
    const totalToday = todayLogs.length;
    const dailyPassRevenue = todayLogs
      .filter((l) => isDailyPass(l.subscriptionType))
      .reduce((sum) => sum + ENTRY_COST, 0);

    return { currentlyInGym, totalToday, dailyPassRevenue };
  }, [logs, todayDateStr]);

  // Filtered attendance list
  const filteredLogs = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return logs.filter((log) => {
      const subscriptionType = (log.subscriptionType || '').toLowerCase();
      const memberName = (log.memberName || '').toLowerCase();
      const date = (log.date || '').toLowerCase();
      const timeIn = (log.timeIn || '').toLowerCase();
      const timeOut = (log.timeOut || '').toLowerCase();
      const isApproved = !!log.approved;
      const isVoid = log.status === 'void';
      const isOpen = !isVoid && log.timeIn && !log.timeOut;
      const isCompleted = !isVoid && Boolean(log.timeOut);

      // Subscription Filter
      const matchesSubscription =
        subscriptionFilter === 'all' || subscriptionType === subscriptionFilter;
      if (!matchesSubscription) return false;

      // Status Filter
      if (statusFilter === 'present' && !isOpen) return false;
      if (statusFilter === 'completed' && !isCompleted) return false;
      if (statusFilter === 'pending' && (isApproved || isVoid)) return false;
      if (statusFilter === 'voided' && !isVoid) return false;
      if (statusFilter === 'active' && isVoid) return false;

      if (!term) return true;

      return (
        subscriptionType.includes(term) ||
        memberName.includes(term) ||
        date.includes(term) ||
        timeIn.includes(term) ||
        timeOut.includes(term) ||
        (isApproved ? 'approved' : 'pending').includes(term)
      );
    });
  }, [logs, searchTerm, subscriptionFilter, statusFilter]);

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
          // Continue if logo decoding fails
        }
      }

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(22);
      pdf.setTextColor(220, 38, 38);
      pdf.text('Muscle Factory', 110, 58);

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(11);
      pdf.setTextColor(71, 85, 105);
      pdf.text('Official gym attendance and front-desk log report.', 110, 76);
      pdf.text(`Generated on ${new Date().toLocaleString()}`, 110, 92);

      pdf.setDrawColor(226, 232, 240);
      pdf.line(40, 108, 555, 108);

      const reportLogs = logs.filter((log) => log.status !== 'void');
      const bodyRows = reportLogs.length
        ? reportLogs.map((log, index) => [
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
        head: [['#', 'Member Name', 'Category', 'Date', 'Time In', 'Time Out', 'Approval', 'Entry Cost']],
        body: bodyRows,
        margin: { left: 40, right: 40 },
        styles: { fontSize: 9, cellPadding: 6, textColor: [15, 23, 42] },
        headStyles: { fillColor: [254, 242, 242], textColor: [185, 28, 28] },
        alternateRowStyles: { fillColor: [248, 250, 252] },
      });

      const totalRevenue = reportLogs.reduce(
        (sum, log) => (isDailyPass(log.subscriptionType) ? sum + ENTRY_COST : sum),
        0
      );
      const totalY = (pdf.lastAutoTable?.finalY || 150) + 24;

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(12);
      pdf.setTextColor(220, 38, 38);
      pdf.text(`Total Daily Pass Revenue: PHP ${totalRevenue.toFixed(2)}`, 40, totalY);

      pdf.save(`muscle-factory-attendance-${getTodayDateStr()}.pdf`);
      toast.success('Gym attendance PDF report downloaded');
    } catch (err) {
      console.error(err);
      toast.error('Failed to download PDF logs');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* ─── Header & Operational Glance ─── */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-text-primary flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent text-accent-contrast shadow-xs">
              <FaDumbbell className="text-base" />
            </span>
            <span>Front-Desk Attendance</span>
          </h1>
          <p className="mt-1 text-sm text-text-secondary">
            Manage member arrivals, check-in eligibility, and floor attendance logs.
          </p>
        </div>

        {!lockdownActive && (
          <button
            type="button"
            onClick={handleDownloadLogs}
            disabled={downloading}
            className="btn-secondary self-start sm:self-auto"
          >
            <HiOutlineDownload className="text-base" />
            <span>{downloading ? 'Preparing PDF...' : 'Export Attendance PDF'}</span>
          </button>
        )}
      </div>

      {/* ─── Quick KPI Glance Badges ─── */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="card-base flex items-center justify-between p-4 bg-surface">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-text-muted">
              Currently On Floor
            </p>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-2xl font-black text-text-primary">
                {kpiStats.currentlyInGym}
              </span>
              <span className="text-xs text-text-secondary">active check-ins</span>
            </div>
          </div>
          <span className="relative flex h-3 w-3">
            {kpiStats.currentlyInGym > 0 && (
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
            )}
            <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500" />
          </span>
        </div>

        <div className="card-base flex items-center justify-between p-4 bg-surface">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-text-muted">
              Total Today
            </p>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-2xl font-black text-text-primary">
                {kpiStats.totalToday}
              </span>
              <span className="text-xs text-text-secondary">arrivals logged</span>
            </div>
          </div>
          <HiOutlineClock className="text-xl text-text-muted" />
        </div>

        <div className="card-base flex items-center justify-between p-4 bg-surface">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-text-muted">
              Daily Pass Revenue
            </p>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-2xl font-black text-accent">
                ₱{kpiStats.dailyPassRevenue.toFixed(2)}
              </span>
              <span className="text-xs text-text-secondary">today</span>
            </div>
          </div>
          <span className="badge-base badge-accent font-bold">₱{ENTRY_COST}/pass</span>
        </div>
      </div>

      {/* ─── Front-Desk Check-in Quick Action Area ─── */}
      <section className="card-base p-5 sm:p-6 bg-surface shadow-xs">
        <div className="flex items-center justify-between border-b border-border-subtle pb-3.5 mb-5">
          <div className="flex items-center gap-2">
            <HiOutlinePlus className="text-lg text-accent" />
            <h2 className="text-base font-bold text-text-primary">Record Member Check-in</h2>
          </div>
          <span className="text-xs text-text-muted hidden sm:inline">
            Active registration snapshot applied automatically
          </span>
        </div>

        <form onSubmit={handleAddLog} className="space-y-5">
          {/* Top Row: Member Selector & Category Segmented Control */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Member Selector */}
            <div>
              <label htmlFor="member-select" className="block text-xs font-semibold uppercase tracking-wider text-text-muted mb-1.5">
                Active Member *
              </label>
              <div className="relative">
                <select
                  id="member-select"
                  value={form.clientId}
                  onChange={(e) => handleClientSelect(e.target.value)}
                  className="input-base"
                  required
                >
                  <option value="">Choose an active member...</option>
                  {clients.map((client) => (
                    <option key={client.id} value={client.id}>
                      {client.name} {client.email ? `(${client.email})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              {/* Real-time Member Status Indicator */}
              {selectedClient && (
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                  {form.subscriptionType === 'monthly subscription' ? (
                    clientEligibility?.eligible ? (
                      <span className="badge-base badge-success flex items-center gap-1">
                        <HiOutlineCheck className="text-sm" />
                        <span>
                          Active Monthly Plan
                          {activeMembershipRecord?.expirationDate
                            ? ` (valid to ${activeMembershipRecord.expirationDate})`
                            : ''}
                        </span>
                        {isExpiringSoon && (
                          <span className="ml-1 font-bold underline">Expiring Soon!</span>
                        )}
                      </span>
                    ) : (
                      <span className="badge-base badge-danger flex items-center gap-1">
                        <HiOutlineExclamationCircle className="text-sm" />
                        <span>No active membership on {form.date}</span>
                      </span>
                    )
                  ) : (
                    <span className="badge-base badge-neutral">
                      Daily Pass · Standard Entry ₱{ENTRY_COST.toFixed(2)}
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Category Segmented Buttons */}
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-text-muted mb-1.5">
                Membership Category *
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleChange('subscriptionType', 'daily pass')}
                  className={`flex flex-col items-center justify-center py-2.5 px-3 rounded-lg border text-xs font-semibold transition-all ${
                    form.subscriptionType === 'daily pass'
                      ? 'border-accent bg-accent-subtle text-accent shadow-xs'
                      : 'border-border-default bg-surface text-text-secondary hover:bg-surface-subtle'
                  }`}
                >
                  <span className="font-bold text-sm">Daily Pass</span>
                  <span className="opacity-75 text-[11px]">₱70 / session</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleChange('subscriptionType', 'monthly subscription')}
                  className={`flex flex-col items-center justify-center py-2.5 px-3 rounded-lg border text-xs font-semibold transition-all ${
                    form.subscriptionType === 'monthly subscription'
                      ? 'border-accent bg-accent-subtle text-accent shadow-xs'
                      : 'border-border-default bg-surface text-text-secondary hover:bg-surface-subtle'
                  }`}
                >
                  <span className="font-bold text-sm">Monthly</span>
                  <span className="opacity-75 text-[11px]">Subscription Plan</span>
                </button>
              </div>
            </div>
          </div>

          {/* Open Check-in Notice & Quick Checkout */}
          {openCheckInForSelected && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-200">
              <div className="flex items-center gap-2">
                <HiOutlineExclamationCircle className="text-lg text-amber-600 dark:text-amber-400 shrink-0" />
                <span>
                  <strong>Open Check-in:</strong> {selectedClient?.name || 'This member'} checked in today at{' '}
                  <strong>{openCheckInForSelected.timeIn || 'earlier'}</strong> without checking out.
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleQuickCheckOut(openCheckInForSelected)}
                className="btn-secondary py-1.5 px-3 text-xs shrink-0 self-start sm:self-auto"
              >
                <HiOutlineClock className="text-sm" />
                <span>Time Out This Entry Now</span>
              </button>
            </div>
          )}

          {/* Ineligible Monthly Membership Override Panel */}
          {form.subscriptionType === 'monthly subscription' &&
            selectedClient &&
            !clientEligibility?.eligible && (
              <div className="rounded-xl border border-danger-border bg-danger-subtle p-4 space-y-3">
                <div className="flex items-start gap-2.5 text-danger">
                  <HiOutlineExclamationCircle className="text-xl shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold text-sm">
                      Membership Ineligible for Monthly Check-in
                    </p>
                    <p className="text-xs opacity-90 mt-0.5 leading-relaxed">
                      {selectedClient.name} does not hold an active monthly subscription on {form.date}.
                      To proceed, switch to a Daily Pass or authorize an administrative override.
                    </p>
                  </div>
                </div>

<div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => handleChange('subscriptionType', 'daily pass')}
                      className="btn-secondary text-xs py-1.5 px-3"
                    >
                      Switch to Daily Pass (₱70.00)
                    </button>

                    {!form.membershipOverride ? (
                      <button
                        type="button"
                        onClick={() =>
                          setOverrideModal({ open: true, reason: '', context: 'create' })
                        }
                        className="btn-secondary text-xs py-1.5 px-3 border-warning text-warning hover:bg-warning-subtle"
                      >
                        Authorize Admin Override
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            membershipOverride: false,
                            membershipOverrideReason: '',
                          }))
                        }
                        className="btn-ghost text-xs py-1.5 px-3 text-danger hover:bg-danger-subtle"
                      >
                        Remove Override
                      </button>
                    )}
                  </div>

                  {form.membershipOverride && (
                    <div className="pt-2 border-t border-danger-border/60">
                      <label className="block text-xs font-semibold text-danger mb-1">
                        Mandatory Override Reason *
                      </label>
                      <input
                        type="text"
                        value={form.membershipOverrideReason}
                        onChange={(e) => handleChange('membershipOverrideReason', e.target.value)}
                        placeholder="e.g. Payment pending at counter, Manager guest pass, Trial session"
                        className="input-base text-xs bg-surface"
                        required
                      />
                      <p className="text-[11px] text-text-muted mt-1">
                        Reason will be permanently recorded in the attendance audit snapshot.
                      </p>
                    </div>
                  )}
              </div>
            )}

          {/* Date & Time Row */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {/* Date */}
            <div>
              <label htmlFor="checkin-date" className="block text-xs font-semibold uppercase tracking-wider text-text-muted mb-1">
                Date *
              </label>
              <input
                id="checkin-date"
                type="date"
                value={form.date}
                onChange={(e) => handleChange('date', e.target.value)}
                className="input-base calendar-icon-white"
                required
              />
            </div>

            {/* Time In with 'Now' button */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="checkin-timein" className="block text-xs font-semibold uppercase tracking-wider text-text-muted">
                  Time In
                </label>
                <button
                  type="button"
                  onClick={handleSetTimeInNow}
                  className="text-[11px] font-semibold text-accent hover:underline"
                >
                  Set Now
                </button>
              </div>
              <input
                id="checkin-timein"
                type="time"
                value={form.timeIn}
                onChange={(e) => handleChange('timeIn', e.target.value)}
                placeholder="--:--"
                className="input-base"
              />
            </div>

            {/* Time Out with 'Now' button */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="checkin-timeout" className="block text-xs font-semibold uppercase tracking-wider text-text-muted">
                  Time Out (Optional)
                </label>
                <button
                  type="button"
                  onClick={handleSetTimeOutNow}
                  className="text-[11px] font-semibold text-accent hover:underline"
                >
                  Set Now
                </button>
              </div>
              <input
                id="checkin-timeout"
                type="time"
                value={form.timeOut}
                onChange={(e) => handleChange('timeOut', e.target.value)}
                placeholder="--:--"
                className="input-base"
              />
            </div>
          </div>

          {/* Form Actions */}
          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="submit"
              disabled={
                saving ||
                !form.clientId ||
                (form.subscriptionType === 'monthly subscription' &&
                  !clientEligibility?.eligible &&
                  (!form.membershipOverride || !form.membershipOverrideReason.trim()))
              }
              className="btn-primary w-full sm:w-auto px-6"
            >
              <HiOutlinePlus className="text-base" />
              <span>{saving ? 'Recording Check-in...' : 'Check In Member'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* ─── Attendance Log Table & Cards ─── */}
      <section className="card-base p-5 sm:p-6 bg-surface shadow-xs space-y-4">
        {/* Controls Bar: Search, Filters, Tabs */}
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'all', label: 'All' },
              { id: 'present', label: `In Gym (${kpiStats.currentlyInGym})` },
              { id: 'completed', label: 'Completed' },
              { id: 'pending', label: 'Pending Approval' },
              { id: 'voided', label: 'Voided' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  statusFilter === tab.id
                    ? 'bg-accent text-accent-contrast shadow-xs'
                    : 'text-text-secondary hover:bg-surface-subtle hover:text-text-primary'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            {/* Category Filter */}
            <div className="relative sm:w-44">
              <HiOutlineFilter className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" size={16} />
              <select
                value={subscriptionFilter}
                onChange={(e) => setSubscriptionFilter(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-xs rounded-lg bg-surface border border-border-subtle text-text-primary focus:outline-none focus:ring-2 focus:ring-accent focus:border-transparent"
              >
                {SUBSCRIPTION_FILTER_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Search Input */}
            <div className="relative sm:w-64">
              <HiOutlineSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" size={16} />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search member, date..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-lg bg-surface border border-border-subtle text-text-primary focus:outline-none focus:ring-2 focus:ring-accent focus:border-transparent"
              />
            </div>
          </div>
        </div>

        {/* Loading State */}
        {loading ? (
          <div className="flex items-center justify-center h-48">
            <div className="animate-spin rounded-full h-8 w-8 border-2 border-accent border-t-transparent" />
          </div>
        ) : filteredLogs.length === 0 ? (
          <div className="p-12 text-center text-text-muted">
            <HiOutlineInformationCircle className="mx-auto text-3xl mb-2 opacity-50" />
            <p className="font-semibold text-sm">No matching attendance records found.</p>
            <p className="text-xs mt-1">Try adjusting your filters or search keywords.</p>
          </div>
        ) : (
          <>
            {/* ─── Mobile View (< md): Responsive Card List ─── */}
            <div className="block md:hidden space-y-3">
              {filteredLogs.map((log) => {
                const isVoid = log.status === 'void';
                const isOpen = !isVoid && log.timeIn && !log.timeOut;
                const isEditing = editingId === log.id;

                return (
                  <div
                    key={log.id}
                    className={`card-base p-4 border transition-all ${
                      isVoid
                        ? 'opacity-60 bg-surface-subtle border-border-subtle'
                        : isOpen
                        ? 'border-emerald-500/40 bg-emerald-500/5'
                        : 'bg-surface'
                    }`}
                  >
                    {isEditing ? (
                      /* Mobile Card Inline Edit */
                      <div className="space-y-3">
                        <p className="text-xs font-bold uppercase tracking-wider text-accent">
                          Editing {log.memberName}
                        </p>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="text-[11px] font-semibold text-text-muted">Category</label>
                            <select
                              value={editForm.subscriptionType}
                              onChange={(e) => handleEditChange('subscriptionType', e.target.value)}
                              className="input-base text-xs py-1.5"
                            >
                              {SUBSCRIPTION_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="text-[11px] font-semibold text-text-muted">Date</label>
                            <input
                              type="date"
                              value={editForm.date}
                              onChange={(e) => handleEditChange('date', e.target.value)}
                              className="input-base text-xs py-1.5 calendar-icon-white"
                            />
                          </div>
                        </div>

{editForm.subscriptionType === 'monthly subscription' && editingLog && (
                            <p className={`text-[11px] font-medium ${editEligibility?.eligible ? 'text-success' : 'text-danger'}`}>
                              {editEligibility?.eligible
                                ? 'Eligible: active monthly membership on this date.'
                                : `Ineligible: no active monthly membership on ${editForm.date || 'selected date'}. Override required.`}
                            </p>
                          )}

                         <div className="grid grid-cols-2 gap-2">
                           <div>
                             <label className="text-[11px] font-semibold text-text-muted">Time In</label>
                            <input
                              type="time"
                              value={editForm.timeIn}
                              onChange={(e) => handleEditChange('timeIn', e.target.value)}
                              className="input-base text-xs py-1.5"
                            />
                          </div>
                          <div>
                            <label className="text-[11px] font-semibold text-text-muted">Time Out</label>
                            <input
                              type="time"
                              value={editForm.timeOut}
                              onChange={(e) => handleEditChange('timeOut', e.target.value)}
                              className="input-base text-xs py-1.5"
                            />
                          </div>
                        </div>

<div>
                           <label className="flex items-center gap-1.5 text-xs text-text-secondary cursor-pointer">
                             {!editForm.membershipOverride ? (
                               <button
                                 type="button"
                                 onClick={() =>
                                   setOverrideModal({ open: true, reason: '', context: 'edit' })
                                 }
                                 className="btn-secondary text-xs py-1 px-2"
                               >
                                 Authorize Override
                               </button>
                             ) : (
                               <button
                                 type="button"
                                 onClick={() => {
                                   handleEditChange('membershipOverride', false);
                                   handleEditChange('membershipOverrideReason', '');
                                 }}
                                 className="btn-ghost text-xs py-1 px-2 text-danger"
                               >
                                 Remove Override
                               </button>
                             )}
                           </label>
                           {editForm.membershipOverride && (
                             <input
                               type="text"
                               value={editForm.membershipOverrideReason}
                               onChange={(e) => handleEditChange('membershipOverrideReason', e.target.value)}
                               placeholder="Override reason *"
                               className="input-base text-xs mt-1.5"
                               required
                             />
                           )}
                         </div>

                        <div className="flex gap-2 pt-1">
                          <button
                            type="button"
                            disabled={updating}
                            onClick={() => handleEditSave(log.id)}
                            className="btn-primary text-xs py-1.5 flex-1"
                          >
                            <HiOutlineCheck />
                            <span>Save</span>
                          </button>
                          <button
                            type="button"
                            disabled={updating}
                            onClick={handleEditCancel}
                            className="btn-secondary text-xs py-1.5 flex-1"
                          >
                            <HiOutlineX />
                            <span>Cancel</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      /* Mobile Card Standard View */
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-bold text-sm text-text-primary">
                              {log.memberName}
                            </p>
                            <p className="text-xs text-text-muted mt-0.5">
                              {log.date} · {getSubscriptionLabel(log.subscriptionType)}
                            </p>
                          </div>

                          {/* Status Badge */}
                          {isVoid ? (
                            <span className="badge-base badge-danger">Voided</span>
                          ) : isOpen ? (
                            <span className="badge-base badge-success flex items-center gap-1">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                              <span>In Gym</span>
                            </span>
                          ) : (
                            <span className="badge-base badge-neutral">Completed</span>
                          )}
                        </div>

                        {/* Times & Check-out Action */}
                        <div className="flex items-center justify-between text-xs py-1.5 px-2.5 rounded-lg bg-surface-subtle">
                          <div className="flex items-center gap-3">
                            <span>
                              <strong className="text-text-muted">In:</strong> {log.timeIn || '—'}
                            </span>
                            <span>
                              <strong className="text-text-muted">Out:</strong> {log.timeOut || '—'}
                            </span>
                          </div>

                          {isOpen && !lockdownActive && (
                            <button
                              type="button"
                              onClick={() => handleQuickCheckOut(log)}
                              className="text-[11px] font-bold text-emerald-600 hover:underline dark:text-emerald-400"
                            >
                              Check Out
                            </button>
                          )}
                        </div>

                        {/* Override note if applicable */}
                        {log.membershipOverride && (
                          <div className="text-[11px] text-amber-700 dark:text-amber-300 bg-amber-500/10 p-1.5 rounded-md">
                            <strong>Override:</strong> {log.membershipOverrideReason || 'Authorized'}
                          </div>
                        )}

                        {/* Card Actions & Approval */}
                        <div className="flex items-center justify-between pt-1 border-t border-border-subtle text-xs">
                          <label className="flex items-center gap-1.5 text-text-secondary cursor-pointer">
                            <input
                              type="checkbox"
                              checked={!!log.approved}
                              disabled={isVoid || approvingId === log.id}
                              onChange={() => handleApprovalToggle(log)}
                              className="h-4 w-4 rounded border-border-default text-accent focus:ring-accent"
                            />
                            <span>{log.approved ? 'Approved' : 'Pending'}</span>
                          </label>

                          {!lockdownActive && !isVoid && (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleEditStart(log)}
                                className="btn-secondary py-1 px-2.5 text-xs"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteClick(log)}
                                className="btn-ghost text-danger hover:bg-danger-subtle py-1 px-2 text-xs"
                              >
                                Void
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* ─── Desktop View (>= md): Scan-Friendly Table with Sticky Header ─── */}
            <div className="hidden md:block overflow-x-auto rounded-xl border border-border-subtle">
              <table className="w-full text-sm text-left border-collapse">
                <thead className="sticky top-0 bg-surface-subtle text-text-muted border-b border-border-subtle text-xs uppercase tracking-wider select-none z-10">
                  <tr>
                    <th className="py-3 px-4 font-semibold w-12 text-center">Appr</th>
                    <th className="py-3 px-4 font-semibold w-28">Status</th>
                    <th className="py-3 px-4 font-semibold">Member Name</th>
                    <th className="py-3 px-4 font-semibold">Category</th>
                    <th className="py-3 px-4 font-semibold">Date</th>
                    <th className="py-3 px-4 font-semibold">Time In</th>
                    <th className="py-3 px-4 font-semibold">Time Out</th>
                    {!lockdownActive && (
                      <th className="py-3 px-4 font-semibold text-right w-36">Actions</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle bg-surface">
                  {filteredLogs.map((log) => {
                    const isVoid = log.status === 'void';
                    const isOpen = !isVoid && log.timeIn && !log.timeOut;
                    const isEditing = editingId === log.id;

                    return (
                      <tr
                        key={log.id}
                        className={`transition-colors ${
                          isVoid
                            ? 'opacity-60 bg-surface-subtle/50'
                            : isOpen
                            ? 'bg-emerald-500/5 hover:bg-emerald-500/10'
                            : 'hover:bg-surface-subtle/70'
                        }`}
                      >
                        {/* Approval Checkbox */}
                        <td className="py-3 px-4 text-center">
                          <input
                            type="checkbox"
                            checked={!!log.approved}
                            disabled={
                              isVoid ||
                              approvingId === log.id ||
                              deletingId === log.id ||
                              (updating && isEditing)
                            }
                            onChange={() => handleApprovalToggle(log)}
                            className="h-4 w-4 rounded border-border-default text-accent focus:ring-accent cursor-pointer"
                          />
                        </td>

                        {/* Status Badge */}
                        <td className="py-3 px-4">
                          {isVoid ? (
                            <span className="badge-base badge-danger">Voided</span>
                          ) : isOpen ? (
                            <span className="badge-base badge-success flex items-center gap-1">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                              <span>In Gym</span>
                            </span>
                          ) : (
                            <span className="badge-base badge-neutral">Completed</span>
                          )}
                        </td>

                        {/* Member Name */}
                        <td className="py-3 px-4 font-bold text-text-primary">
                          {log.memberName}
                        </td>

                        {/* Category & Override Note */}
                        <td className="py-3 px-4">
{isEditing ? (
                             <div className="space-y-1">
                               <select
                                 value={editForm.subscriptionType}
                                 onChange={(e) => handleEditChange('subscriptionType', e.target.value)}
                                 className="input-base text-xs py-1.5"
                               >
                                 {SUBSCRIPTION_OPTIONS.map((opt) => (
                                   <option key={opt.value} value={opt.value}>
                                     {opt.label}
                                   </option>
                                 ))}
                               </select>
                               {editForm.subscriptionType === 'monthly subscription' && (
                                 <p className={`text-[10px] font-medium ${editEligibility?.eligible ? 'text-success' : 'text-danger'}`}>
                                   {editEligibility?.eligible
                                     ? 'Eligible on selected date'
                                     : 'Ineligible; override required'}
                                 </p>
                               )}
                             </div>
                           ) : (
                            <div>
                              <span>{getSubscriptionLabel(log.subscriptionType)}</span>
                              {log.membershipOverride && (
                                <span
                                  className="ml-2 badge-base badge-warning text-[10px]"
                                  title={log.membershipOverrideReason || 'Override'}
                                >
                                  Override
                                </span>
                              )}
                            </div>
                          )}
                        </td>

                        {/* Date */}
                        <td className="py-3 px-4 text-text-secondary whitespace-nowrap">
                          {isEditing ? (
                            <input
                              type="date"
                              value={editForm.date}
                              onChange={(e) => handleEditChange('date', e.target.value)}
                              className="input-base text-xs py-1.5 calendar-icon-white"
                            />
                          ) : (
                            log.date || '—'
                          )}
                        </td>

                        {/* Time In */}
                        <td className="py-3 px-4 text-text-secondary font-mono text-xs">
                          {isEditing ? (
                            <input
                              type="time"
                              value={editForm.timeIn}
                              onChange={(e) => handleEditChange('timeIn', e.target.value)}
                              className="input-base text-xs py-1.5"
                            />
                          ) : (
                            log.timeIn || '—'
                          )}
                        </td>

                        {/* Time Out with Quick Check-out button if open */}
                        <td className="py-3 px-4 text-text-secondary font-mono text-xs">
                          {isEditing ? (
                            <input
                              type="time"
                              value={editForm.timeOut}
                              onChange={(e) => handleEditChange('timeOut', e.target.value)}
                              className="input-base text-xs py-1.5"
                            />
                          ) : isOpen && !lockdownActive ? (
                            <button
                              type="button"
                              onClick={() => handleQuickCheckOut(log)}
                              className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 text-xs font-semibold hover:bg-emerald-500/25 transition-colors"
                              title="Set current time as checkout"
                            >
                              <HiOutlineClock className="text-xs" />
                              <span>Check Out</span>
                            </button>
                          ) : (
                            log.timeOut || '—'
                          )}
                        </td>

                        {/* Actions */}
                        {!lockdownActive && (
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            {isEditing ? (
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  disabled={updating}
                                  onClick={() => handleEditSave(log.id)}
                                  className="btn-primary text-xs py-1 px-2.5"
                                >
                                  <HiOutlineCheck size={14} />
                                  <span>{updating ? 'Saving...' : 'Save'}</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={updating}
                                  onClick={handleEditCancel}
                                  className="btn-secondary text-xs py-1 px-2.5"
                                >
                                  <HiOutlineX size={14} />
                                  <span>Cancel</span>
                                </button>
                              </div>
                            ) : (
                              <div className="flex items-center justify-end gap-1.5">
                                {!isVoid && (
                                  <button
                                    type="button"
                                    onClick={() => handleEditStart(log)}
                                    className="btn-secondary text-xs py-1 px-2.5"
                                  >
                                    <HiOutlinePencil size={13} />
                                    <span>Edit</span>
                                  </button>
                                )}
                                {!isVoid && (
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteClick(log)}
                                    className="btn-ghost text-danger hover:bg-danger-subtle text-xs py-1 px-2"
                                  >
                                    <HiOutlineTrash size={13} />
                                    <span>Void</span>
                                  </button>
                                )}
                              </div>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* ─── Override Confirmation Modal ─── */}
      {overrideModal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="card-base w-full max-w-md space-y-4 bg-surface p-5 shadow-lg">
            <h3 className="text-base font-bold text-text-primary">Confirm Membership Override</h3>
            <p className="text-sm text-text-secondary">
              Normal check-in was rejected because{' '}
              {overrideModal.context === 'edit'
                ? `there is no active monthly membership on ${editForm.date || 'the selected date'}.`
                : `there is no active monthly membership on ${form.date || 'the selected date'}.`}
            </p>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-text-muted mb-1.5">
                Mandatory Override Reason *
              </label>
              <input
                type="text"
                value={overrideModal.reason}
                onChange={(e) =>
                  setOverrideModal((prev) => ({ ...prev, reason: e.target.value }))
                }
                placeholder="e.g. Payment pending at counter, Manager guest pass, Trial session"
                className="input-base"
                autoFocus
              />
              <p className="text-[11px] text-text-muted mt-1">
                Reason will be permanently recorded in the attendance audit snapshot.
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setOverrideModal({ open: false, reason: '', context: 'create' })}
                className="btn-secondary text-xs py-1.5 px-3"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleOverrideConfirm}
                className="rounded-lg bg-warning px-4 py-2 text-xs font-semibold text-white hover:opacity-90"
              >
                Confirm Override
              </button>
            </div>
          </div>
        </div>
      )}
      <ConfirmModal
        isOpen={deleteModal.open}
        onClose={handleDeleteCancel}
        onConfirm={handleDeleteConfirm}
        title="Void Attendance Entry"
        message={`Are you sure you want to void the attendance record for "${deleteModal.memberName}"? This entry will be removed from active reports but preserved for historical audit purposes.`}
        loading={!!deletingId}
        confirmLabel="Void Entry"
        loadingLabel="Voiding..."
      />
    </div>
  );
}
