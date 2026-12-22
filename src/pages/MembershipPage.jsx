import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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
import { AnimatePresence, motion as Motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Ban,
  Bell,
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  CreditCard,
  Eye,
  EyeOff,
  Filter,
  History,
  LayoutGrid,
  List,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { validateEmail, validateAlphabeticName } from '../utils/validators';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/useTheme';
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
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const CTRL_CHAR_CODES = [
  0, 1, 2, 3, 4, 5, 6, 7, 8, 11, 12, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 127,
];
const CTRL_CHARS_RE = new RegExp(`[${CTRL_CHAR_CODES.map((c) => `\\x${c.toString(16).padStart(2, '0')}`).join('')}]`, 'g');
const stripControlChars = (value) => value.replace(CTRL_CHARS_RE, '').replace(/[\r\n]/g, '');

const initialForm = {
  clientId: '',
  memberName: '',
  memberEmail: '',
  membershipType: 'Monthly',
  startDate: '',
  expirationDate: '',
  paymentMethod: 'Cash',
};

const initialFormErrors = {
  clientId: '',
  startDate: '',
  expirationDate: '',
  overlap: '',
};

const initialDeleteModal = {
  open: false,
  step: 1,
  record: null,
};

const normalizeEmail = (value) => (value || '').trim().toLowerCase();

const parseLocalDate = (dateStr) => {
  if (typeof dateStr !== 'string' || !DATE_RE.test(dateStr)) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return null;
  return date;
};

const formatYMD = (date) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const formatDisplayDate = (dateStr) => {
  const d = parseLocalDate(dateStr);
  if (!d) return '—';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
};

const getLocalDaysDiff = (dateStr) => {
  const expiry = parseLocalDate(dateStr);
  if (!expiry) return null;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((expiry.getTime() - today.getTime()) / 86400000);
};

const formatDaysLeft = (daysLeft, fallbackDate) => {
  if (daysLeft == null) return `on ${fallbackDate}`;
  if (daysLeft === 0) return 'today';
  if (daysLeft > 0) return `in ${daysLeft} day${daysLeft === 1 ? '' : 's'} (${fallbackDate})`;
  return `expired on ${formatDisplayDate(fallbackDate)}`;
};

const getBillingProgress = (record) => {
  const start = parseLocalDate(record?.startDate);
  const end = parseLocalDate(record?.expirationDate);
  if (!start || !end || end < start) return null;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const total = Math.max(1, Math.round((end.getTime() - start.getTime()) / 86400000) + 1);
  const rawElapsed = Math.round((today.getTime() - start.getTime()) / 86400000) + 1;
  const elapsed = Math.min(total, Math.max(0, rawElapsed));
  const pct = Math.min(100, Math.max(0, Math.round((elapsed / total) * 100)));
  return { elapsed, total, pct };
};

const addPlanDuration = (startDateStr, type) => {
  const start = parseLocalDate(startDateStr);
  if (!start) return '';
  const y = start.getFullYear();
  const m = start.getMonth();
  const d = start.getDate();

  if (type === 'Yearly') {
    const targetYear = y + 1;
    const maxDay = new Date(targetYear, m + 1, 0).getDate();
    return formatYMD(new Date(targetYear, m, Math.min(d, maxDay)));
  }

  const targetMonth = m + 1;
  const targetYear = y + Math.floor(targetMonth / 12);
  const normalizedMonth = targetMonth % 12;
  const maxDay = new Date(targetYear, normalizedMonth + 1, 0).getDate();
  return formatYMD(new Date(targetYear, normalizedMonth, Math.min(d, maxDay)));
};

const getRecordStatus = (record) => {
  if (isMembershipVoided(record)) return 'voided';
  if (isMembershipExpiringSoon(record)) return 'expiring';
  if (isMembershipActiveOn(record)) return 'active';
  if (isMembershipExpired(record)) return 'expired';
  return 'scheduled';
};

const getTimingLabel = (record, status) => {
  if (status === 'voided') return 'Voided';
  if (status === 'scheduled') {
    const startDiff = getLocalDaysDiff(record?.startDate);
    if (startDiff == null) return 'Scheduled';
    if (startDiff === 0) return 'Starts today';
    if (startDiff > 0) return `Starts in ${startDiff}d`;
    return 'Scheduled';
  }
  const diff = getLocalDaysDiff(record?.expirationDate);
  if (diff == null) return '—';
  if (diff === 0) return 'Today';
  if (diff > 0) return `${diff}d left`;
  return `${Math.abs(diff)}d ago`;
};

const formatOwnerDisplayName = (name) => {
  if (!name) return 'Member';
  if (name.includes('@')) return name;
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
};

const getInitials = (name) => {
  const cleaned = (name || '').trim();
  if (!cleaned) return 'MB';
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0].charAt(0) + words[words.length - 1].charAt(0)).toUpperCase();
};

const copyEmail = async (email) => {
  try {
    await navigator.clipboard.writeText(email);
    toast.success('Email copied');
  } catch {
    toast.error('Could not copy email');
  }
};

function useModalBehavior(isOpen, onClose, disabled = false) {
  useEffect(() => {
    if (!isOpen) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (disabled) return;
        e.preventDefault();
        onClose();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen, onClose, disabled]);
}

export default function MembershipPage() {
  const { user } = useAuth();
  const { theme } = useTheme();
  const shouldReduce = useReducedMotion();
  const isDark = theme === 'dark';

  const [records, setRecords] = useState([]);
  const [clients, setClients] = useState([]);
  const [showVoided, setShowVoided] = useState(false);
  const [historyRecord, setHistoryRecord] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sendingAlert, setSendingAlert] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [restoringId, setRestoringId] = useState(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [paymentFilter, setPaymentFilter] = useState('all');
  const [viewMode, setViewMode] = useState('table');
  const [pageSize, setPageSize] = useState(10);
  const [currentPage, setCurrentPage] = useState(1);

  const [editingId, setEditingId] = useState(null);
  const [sortConfig, setSortConfig] = useState({ key: 'memberName', direction: 'asc' });
  const [deleteModal, setDeleteModal] = useState(initialDeleteModal);
  const [showFormModal, setShowFormModal] = useState(false);
  const [renewalModal, setRenewalModal] = useState({ open: false, record: null, period: null });
  const [form, setForm] = useState(initialForm);
  const [formErrors, setFormErrors] = useState(initialFormErrors);

  const mountedRef = useRef(true);
  const clientSelectRef = useRef(null);
  const startDateRef = useRef(null);
  const expirationDateRef = useRef(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const ensureExpirationNotifications = useCallback(async (rows) => {
    if (!rows.length) return;

    const tasks = [];

    rows.forEach((record) => {
      if (isMembershipVoided(record)) return;
      if (!isMembershipExpiringSoon(record)) return;
      const daysLeft = getLocalDaysDiff(record.expirationDate);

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
  }, [user?.uid]);

  const fetchRecords = useCallback(async ({ silent = false } = {}) => {
    if (silent) {
      setIsRefreshing(true);
    } else {
      setLoading(true);
    }
    try {
      const data = await getMemberships();
      if (!mountedRef.current) return;
      setRecords(data);
      await ensureExpirationNotifications(data);
    } catch {
      console.error('Failed to load memberships');
      if (mountedRef.current) toast.error('Failed to load membership records');
    } finally {
      if (mountedRef.current) {
        setLoading(false);
        setIsRefreshing(false);
      }
    }
  }, [ensureExpirationNotifications]);

  useEffect(() => {
    if (!user?.uid) {
      setLoading(false);
      return undefined;
    }
    let cancelled = false;

    const load = async () => {
      setLoading(true);
      try {
        const [membershipRows, clientRows] = await Promise.all([
          getMemberships(),
          getClients(user.uid),
        ]);
        if (cancelled || !mountedRef.current) return;
        setRecords(membershipRows);
        setClients(clientRows);
        await ensureExpirationNotifications(membershipRows);
      } catch {
        console.error('Failed to load memberships');
        if (!cancelled && mountedRef.current) {
          toast.error('Failed to load membership records');
        }
      } finally {
        if (!cancelled && mountedRef.current) {
          setLoading(false);
        }
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [user?.uid, ensureExpirationNotifications]);

  const activeHistoryRecord = useMemo(() => {
    if (!historyRecord) return null;
    return records.find((r) => r.id === historyRecord.id) || historyRecord;
  }, [historyRecord, records]);

  const handleChange = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (key === 'startDate' || key === 'expirationDate') {
      setFormErrors((prev) => ({ ...prev, [key]: '', overlap: '' }));
    }
  };

  const handleClientChange = (clientId) => {
    const client = clients.find((entry) => entry.id === clientId);
    setForm((prev) => ({
      ...prev,
      clientId,
      memberName: client?.name || '',
      memberEmail: client?.email || '',
    }));
    setFormErrors((prev) => ({ ...prev, clientId: '', overlap: '' }));
  };

  const resetForm = useCallback(() => {
    setForm(initialForm);
    setFormErrors(initialFormErrors);
    setEditingId(null);
  }, []);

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
    setFormErrors(initialFormErrors);
    setShowFormModal(true);
  };

  const openCreateModal = () => {
    resetForm();
    setShowFormModal(true);
  };

  const closeFormModal = useCallback(() => {
    if (saving) return;
    setShowFormModal(false);
    resetForm();
  }, [saving, resetForm]);

  const handleDeleteClick = (record) => {
    setDeleteModal({ open: true, step: 1, record });
  };

  const handleCloseDeleteModal = useCallback(() => {
    if (deleting) return;
    setDeleteModal(initialDeleteModal);
  }, [deleting]);

  const handleDeleteStepForward = () => {
    setDeleteModal((prev) => ({ ...prev, step: 2 }));
  };

  const handleDeleteStepBack = () => {
    setDeleteModal((prev) => ({ ...prev, step: 1 }));
  };

  const closeRenewalModal = useCallback(() => {
    if (saving) return;
    setRenewalModal({ open: false, record: null, period: null });
  }, [saving]);

  const closeHistoryDrawer = useCallback(() => {
    setHistoryRecord(null);
  }, []);

  const hasSubModalOpen = showFormModal || deleteModal.open || renewalModal.open;
  useModalBehavior(Boolean(activeHistoryRecord) && !hasSubModalOpen, closeHistoryDrawer, false);
  useModalBehavior(showFormModal, closeFormModal, saving);
  useModalBehavior(deleteModal.open, handleCloseDeleteModal, deleting);
  useModalBehavior(renewalModal.open && Boolean(renewalModal.period), closeRenewalModal, saving);

  const handleDeleteConfirm = async () => {
    const recordId = deleteModal.record?.id;
    if (!recordId || deleting) return;

    setDeleting(true);
    try {
      await voidMembership(recordId);
      if (editingId === recordId) resetForm();
      toast.success('Membership record archived');
      setDeleteModal(initialDeleteModal);
      await fetchRecords({ silent: true });
    } catch {
      console.error('Failed to void membership');
      toast.error('Failed to void membership record');
    } finally {
      setDeleting(false);
    }
  };

  const handleRestore = async (record) => {
    if (restoringId) return;
    setRestoringId(record.id);
    try {
      await restoreMembership(record.id);
      toast.success('Membership restored');
      await fetchRecords({ silent: true });
    } catch {
      console.error('Failed to restore membership');
      toast.error('Failed to restore membership');
    } finally {
      setRestoringId(null);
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
    if (!record || saving) return;
    setSaving(true);
    try {
      await renewMembership(record.id);
      toast.success('Membership renewed as a new record');
      setRenewalModal({ open: false, record: null, period: null });
      await fetchRecords({ silent: true });
    } catch (err) {
      console.error('Failed to renew membership');
      const knownMessages = {
        'membership-overlap': 'This renewal overlaps an existing membership record.',
        'membership-voided': 'Voided memberships cannot be renewed. Restore the record first.',
        'client-not-found': 'The linked client record could not be found.',
        'invalid-membership-client': 'This client is archived or belongs to another admin account.',
      };
      toast.error(knownMessages[err?.code] || 'Failed to renew membership');
    } finally {
      setSaving(false);
    }
  };

  const getMembershipHistory = useCallback((record) => {
    if (!record) return [];
    if (record.clientId) {
      return records
        .filter((entry) => entry.clientId === record.clientId)
        .sort((a, b) => (b.startDate || '').localeCompare(a.startDate || ''));
    }

    return records
      .filter(
        (entry) =>
          !entry.clientId &&
          entry.memberName === record.memberName &&
          entry.memberEmail === record.memberEmail
      )
      .sort((a, b) => (b.startDate || '').localeCompare(a.startDate || ''));
  }, [records]);

  const handleSort = (key) => {
    setSortConfig((prev) => {
      if (prev.key === key) {
        return { key, direction: prev.direction === 'asc' ? 'desc' : 'asc' };
      }
      return { key, direction: 'asc' };
    });
    setCurrentPage(1);
  };

  const renderSortIcon = (key) => {
    if (sortConfig.key !== key) return <ArrowUpDown size={13} className="text-text-muted" aria-hidden="true" />;
    return sortConfig.direction === 'asc' ? (
      <ArrowUp size={13} className="text-accent" aria-hidden="true" />
    ) : (
      <ArrowDown size={13} className="text-accent" aria-hidden="true" />
    );
  };

  const liveOverlapWarning = useMemo(() => {
    if (!form.clientId || !form.startDate || !form.expirationDate) return false;
    const dateValidation = validateMembershipDates(form.startDate, form.expirationDate);
    if (!dateValidation.valid) return false;
    return hasOverlappingMembership(
      records,
      {
        clientId: form.clientId,
        startDate: form.startDate,
        expirationDate: form.expirationDate,
      },
      editingId
    );
  }, [form.clientId, form.startDate, form.expirationDate, records, editingId]);

  const statusCounts = useMemo(() => {
    const counts = {
      all: 0,
      active: 0,
      expiring: 0,
      expired: 0,
      scheduled: 0,
      voided: 0,
    };
    records.forEach((record) => {
      const status = getRecordStatus(record);
      counts[status] += 1;
      if (status !== 'voided') counts.all += 1;
    });
    return counts;
  }, [records]);

  const sortedRecords = useMemo(() => {
    const rows = [...records];
    const { key, direction } = sortConfig;

    rows.sort((a, b) => {
      let aValue;
      let bValue;

      if (key === 'startDate' || key === 'expirationDate') {
        const aDate = parseLocalDate(a[key]);
        const bDate = parseLocalDate(b[key]);
        aValue = aDate ? aDate.getTime() : 0;
        bValue = bDate ? bDate.getTime() : 0;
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

  const visibleRecords = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return sortedRecords.filter((record) => {
      const status = getRecordStatus(record);
      if (!showVoided && status === 'voided') return false;
      if (statusFilter !== 'all' && status !== statusFilter) return false;
      if (typeFilter !== 'all' && record.membershipType !== typeFilter) return false;
      if (paymentFilter !== 'all' && record.paymentMethod !== paymentFilter) return false;

      if (!term) return true;
      return (
        (record.memberName || '').toLowerCase().includes(term) ||
        (record.memberEmail || '').toLowerCase().includes(term) ||
        (record.membershipType || '').toLowerCase().includes(term) ||
        (record.startDate || '').toLowerCase().includes(term) ||
        (record.expirationDate || '').toLowerCase().includes(term) ||
        (record.paymentMethod || '').toLowerCase().includes(term)
      );
    });
  }, [sortedRecords, showVoided, statusFilter, typeFilter, paymentFilter, searchTerm]);

  const totalPages = Math.max(1, Math.ceil(visibleRecords.length / pageSize));
  useEffect(() => {
    if (currentPage > totalPages) setCurrentPage(totalPages);
  }, [currentPage, totalPages]);

  const paginatedRecords = useMemo(
    () => visibleRecords.slice((currentPage - 1) * pageSize, currentPage * pageSize),
    [visibleRecords, currentPage, pageSize]
  );

  const hasActiveFilters = Boolean(
    searchTerm.trim() || statusFilter !== 'all' || typeFilter !== 'all' || paymentFilter !== 'all'
  );

  const resetFilters = () => {
    setSearchTerm('');
    setStatusFilter('all');
    setTypeFilter('all');
    setPaymentFilter('all');
    setCurrentPage(1);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;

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

    const nextErrors = { ...initialFormErrors };

    if (!editingId && !payload.clientId) {
      nextErrors.clientId = 'Select an active client.';
    }
    if (!payload.memberName) {
      nextErrors.clientId = nextErrors.clientId || 'Member name is required.';
    } else if (!validateAlphabeticName(payload.memberName)) {
      nextErrors.clientId = nextErrors.clientId || 'Member name can only contain letters, spaces, hyphens, and apostrophes.';
    } else if (payload.memberEmail && !validateEmail(payload.memberEmail)) {
      nextErrors.clientId = nextErrors.clientId || 'Member email is invalid.';
    }

    const startParsed = parseLocalDate(payload.startDate);
    const expParsed = parseLocalDate(payload.expirationDate);
    if (!startParsed) {
      nextErrors.startDate = 'Enter a valid starting date.';
    }
    if (!expParsed) {
      nextErrors.expirationDate = 'Enter a valid expiration date.';
    } else if (startParsed && expParsed < startParsed) {
      nextErrors.expirationDate = 'Expiration date cannot be earlier than the starting date.';
    } else {
      const dateValidation = validateMembershipDates(payload.startDate, payload.expirationDate);
      if (!dateValidation.valid && !nextErrors.startDate && !nextErrors.expirationDate) {
        nextErrors.expirationDate = dateValidation.error;
      }
    }

    if (
      !nextErrors.startDate &&
      !nextErrors.expirationDate &&
      payload.clientId &&
      hasOverlappingMembership(records, payload, editingId)
    ) {
      nextErrors.overlap = 'This client already has an overlapping membership record.';
    }

    if (Object.values(nextErrors).some(Boolean)) {
      setFormErrors(nextErrors);
      if (nextErrors.clientId) clientSelectRef.current?.focus();
      else if (nextErrors.startDate) startDateRef.current?.focus();
      else if (nextErrors.expirationDate) expirationDateRef.current?.focus();
      return;
    }

    if (!payload.membershipType) return toast.error('Membership type is required');
    if (!payload.paymentMethod) return toast.error('Payment method is required');

    setFormErrors(initialFormErrors);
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
      setShowFormModal(false);
      await fetchRecords({ silent: true });
    } catch {
      console.error('Failed to save membership');
      toast.error('Failed to save membership record');
    } finally {
      setSaving(false);
    }
  };

  const handleSendAlert = async () => {
    if (!editingId || sendingAlert || saving) return;

    const memberName = form.memberName.trim();
    const memberEmail = normalizeEmail(form.memberEmail);

    if (!memberName) return toast.error('Member name is required');
    if (!validateAlphabeticName(memberName)) {
      return toast.error('Member name can only contain letters, spaces, hyphens, and apostrophes');
    }
    if (!memberEmail) return toast.error('Email is required to send alert');
    if (!validateEmail(memberEmail)) return toast.error('Enter a valid email address');

    setSendingAlert(true);
    try {
      const accountExists = await doesAccountEmailExist(memberEmail);
      if (!accountExists) {
        toast.error('Email is not registered to an account.');
        return;
      }

      const daysLeft = getLocalDaysDiff(form.expirationDate);
      const isExpired = daysLeft != null && daysLeft < 0;
      const expiryText = formatDaysLeft(daysLeft, form.expirationDate || 'soon');

      await createNotification({
        recipientEmail: memberEmail,
        recipientRole: 'member',
        type: 'manual-member-alert',
        title: 'Membership Alert',
        message: isExpired
          ? `Hi ${memberName}, this is a reminder that your membership ${expiryText}. Please contact the gym for renewal options.`
          : `Hi ${memberName}, this is a reminder that your membership expires ${expiryText}. Please contact the gym for renewal options.`,
        metadata: {
          membershipId: editingId,
          memberName,
          expirationDate: form.expirationDate || null,
          triggeredByAdminUid: user?.uid || null,
        },
      });
      toast.success('Alert sent to member');
    } catch {
      console.error('Failed to send membership alert');
      toast.error('Failed to send alert');
    } finally {
      setSendingAlert(false);
    }
  };

  const statusBadge = (status) => {
    const map = {
      active: {
        label: 'Active',
        cls: isDark
          ? 'bg-[rgba(16,185,129,0.16)] text-emerald-400 border border-emerald-500/25'
          : 'bg-[rgba(16,185,129,0.14)] text-emerald-700 border border-emerald-500/20',
      },
      expiring: {
        label: 'Expiring Soon',
        cls: isDark
          ? 'bg-[rgba(245,158,11,0.16)] text-amber-400 border border-amber-500/25'
          : 'bg-[rgba(245,158,11,0.14)] text-amber-700 border border-amber-500/20',
      },
      expired: {
        label: 'Expired',
        cls: isDark
          ? 'bg-[rgba(239,68,68,0.16)] text-red-400 border border-red-500/25'
          : 'bg-[rgba(239,68,68,0.12)] text-red-700 border border-red-500/20',
      },
      scheduled: {
        label: 'Scheduled',
        cls: isDark
          ? 'bg-[rgba(59,130,246,0.16)] text-blue-400 border border-blue-500/25'
          : 'bg-[rgba(59,130,246,0.12)] text-blue-700 border border-blue-500/20',
      },
      voided: {
        label: 'Voided',
        cls: 'bg-surface-muted text-text-secondary border border-border-subtle',
      },
    };
    const item = map[status] || map.scheduled;
    return (
      <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${item.cls}`}>
        {item.label}
      </span>
    );
  };

  const inputClass =
    'w-full px-4 py-2.5 rounded-xl bg-surface-subtle border border-border-default text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-red-500/25 focus:border-red-500';

  const fadeIn = (delay = 0) =>
    shouldReduce
      ? {}
      : {
          initial: { opacity: 0, y: 12 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.32, delay },
        };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-accent" />
      </div>
    );
  }

  const livePlansTotal = statusCounts.all;
  const activePct = livePlansTotal > 0 ? Math.round((statusCounts.active / livePlansTotal) * 100) : 0;
  const selectedClientMissing = Boolean(
    editingId && form.clientId && !clients.some((c) => c.id === form.clientId)
  );

  return (
    <div className="space-y-8">
      {/* Page Header */}
      <Motion.div {...fadeIn(0)}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-accent">
              <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
              ADMINISTRATION · SUBSCRIPTIONS
            </p>
            <h1 className="mt-1 text-2xl font-bold text-text-primary">Membership Management</h1>
            <p className="text-text-secondary text-sm mt-1">
              Track active plans, upcoming renewals, and member billing history.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => fetchRecords({ silent: true })}
              disabled={isRefreshing}
              aria-label="Refresh memberships"
              title="Refresh memberships"
              className="inline-flex items-center justify-center rounded-xl border border-border-default bg-surface p-2.5 text-text-secondary transition-colors hover:border-accent hover:text-accent disabled:opacity-50"
            >
              <RefreshCw size={16} className={isRefreshing ? 'animate-spin' : ''} aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-pressed={showVoided}
              onClick={() => {
                const next = !showVoided;
                if (!next && statusFilter === 'voided') {
                  setStatusFilter('all');
                }
                setShowVoided(next);
                setCurrentPage(1);
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2.5 text-sm font-medium transition-colors ${
                showVoided
                  ? 'border-accent/50 bg-accent-subtle text-accent'
                  : 'border-border-default bg-surface text-text-secondary hover:border-accent hover:text-accent'
              }`}
            >
              {showVoided ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
              <span>{showVoided ? 'Hide Voided' : 'Show Voided'}</span>
            </button>
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 font-semibold text-white shadow-sm shadow-red-600/20 transition-colors hover:bg-red-500"
            >
              <Plus size={18} aria-hidden="true" />
              Add Membership
            </button>
          </div>
        </div>
      </Motion.div>

      {/* 4-Tile KPI Strip */}
      <Motion.div {...fadeIn(0.04)}>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="relative overflow-hidden rounded-2xl bg-surface border border-border-subtle p-5 shadow-sm">
            <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-red-600" />
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted flex items-center gap-1.5">
              <CreditCard size={14} aria-hidden="true" />
              Total Records
            </p>
            <p className="mt-1 text-2xl font-black tabular-nums text-text-primary">{statusCounts.all}</p>
            <p className="mt-0.5 text-xs text-text-muted tabular-nums">
              {statusCounts.voided > 0 ? `${statusCounts.voided} voided` : 'No voided records'}
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setStatusFilter(statusFilter === 'active' ? 'all' : 'active');
              setCurrentPage(1);
            }}
            className="text-left rounded-2xl bg-surface border border-border-subtle p-5 shadow-sm transition-colors hover:border-border-default"
          >
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
              Active
            </p>
            <p className="mt-1 text-2xl font-black tabular-nums text-text-primary">{statusCounts.active}</p>
            <p className="mt-0.5 text-xs text-text-muted tabular-nums">
              {statusCounts.expiring > 0
                ? `${activePct}% of live · +${statusCounts.expiring} expiring`
                : `${activePct}% of live plans`}
            </p>
          </button>

          <button
            type="button"
            onClick={() => {
              setStatusFilter(statusFilter === 'expiring' ? 'all' : 'expiring');
              setCurrentPage(1);
            }}
            className="text-left rounded-2xl bg-surface border border-border-subtle p-5 shadow-sm transition-colors hover:border-border-default"
          >
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-amber-500" aria-hidden="true" />
              Expiring Soon
            </p>
            <p className="mt-1 text-2xl font-black tabular-nums text-text-primary">{statusCounts.expiring}</p>
            <p className="mt-0.5 text-xs text-text-muted tabular-nums">
              {statusCounts.expiring > 0 ? 'Needs renewal' : 'All clear'}
            </p>
          </button>

          <button
            type="button"
            onClick={() => {
              setStatusFilter(statusFilter === 'expired' ? 'all' : 'expired');
              setCurrentPage(1);
            }}
            className="text-left rounded-2xl bg-surface border border-border-subtle p-5 shadow-sm transition-colors hover:border-border-default"
          >
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-red-500" aria-hidden="true" />
              Expired
            </p>
            <p className="mt-1 text-2xl font-black tabular-nums text-text-primary">{statusCounts.expired}</p>
            <p className="mt-0.5 text-xs text-text-muted tabular-nums">
              {statusCounts.expired > 0 ? 'Follow up' : 'None overdue'}
            </p>
          </button>
        </div>
      </Motion.div>

      {/* Memberships Roster Card */}
      <Motion.div {...fadeIn(0.08)}>
        <section className="rounded-2xl bg-surface border border-border-subtle p-5 sm:p-6 shadow-sm space-y-4">
          <div className="flex flex-col-reverse gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center gap-1 flex-nowrap overflow-x-auto max-w-full rounded-xl bg-surface-muted p-1 border border-border-subtle">
              {[
                { id: 'all', label: 'All', count: statusCounts.all },
                { id: 'active', label: 'Active', count: statusCounts.active },
                { id: 'expiring', label: 'Expiring Soon', count: statusCounts.expiring },
                { id: 'expired', label: 'Expired', count: statusCounts.expired },
                { id: 'scheduled', label: 'Scheduled', count: statusCounts.scheduled },
                { id: 'voided', label: 'Voided', count: statusCounts.voided },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={statusFilter === item.id}
                  onClick={() => {
                    if (item.id === 'voided') setShowVoided(true);
                    setStatusFilter(item.id);
                    setCurrentPage(1);
                  }}
                  className={`shrink-0 whitespace-nowrap leading-normal rounded-lg px-2.5 py-1.5 text-xs font-semibold tabular-nums transition-colors ${
                    statusFilter === item.id
                      ? 'bg-red-600 text-white shadow-sm'
                      : 'text-text-secondary hover:text-text-primary'
                  }`}
                >
                  {item.label} ({item.count})
                </button>
              ))}
            </div>

            <span className="shrink-0 self-start lg:self-auto inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold tabular-nums border-border-subtle bg-surface-muted text-text-secondary">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              Memberships · {statusCounts.active} active
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px] sm:max-w-xs">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none" size={15} aria-hidden="true" />
              <input
                type="text"
                aria-label="Search membership records"
                maxLength={80}
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(stripControlChars(e.target.value).slice(0, 80));
                  setCurrentPage(1);
                }}
                placeholder="Search by member, email, plan, date, or payment..."
                className="w-full pl-9 pr-8 py-2 text-xs rounded-xl bg-surface-muted border border-border-default text-text-primary placeholder:text-text-muted focus:outline-none focus:border-red-500"
              />
              {searchTerm ? (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => {
                    setSearchTerm('');
                    setCurrentPage(1);
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-primary"
                >
                  <X size={14} aria-hidden="true" />
                </button>
              ) : null}
            </div>

            <div className="relative shrink-0">
              <Filter className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none" size={14} aria-hidden="true" />
              <select
                aria-label="Filter by membership type"
                value={typeFilter}
                onChange={(e) => {
                  setTypeFilter(e.target.value);
                  setCurrentPage(1);
                }}
                className="pl-8 pr-3 py-2 text-xs font-medium rounded-xl bg-surface border border-border-default text-text-primary"
              >
                <option value="all" className="bg-surface text-text-primary">All Types</option>
                {MEMBERSHIP_TYPES.map((t) => (
                  <option key={t} value={t} className="bg-surface text-text-primary">{t}</option>
                ))}
              </select>
            </div>

            <div className="relative shrink-0">
              <Filter className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none" size={14} aria-hidden="true" />
              <select
                aria-label="Filter by payment method"
                value={paymentFilter}
                onChange={(e) => {
                  setPaymentFilter(e.target.value);
                  setCurrentPage(1);
                }}
                className="pl-8 pr-3 py-2 text-xs font-medium rounded-xl bg-surface border border-border-default text-text-primary"
              >
                <option value="all" className="bg-surface text-text-primary">All Payments</option>
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m} className="bg-surface text-text-primary">{m}</option>
                ))}
              </select>
            </div>

            {hasActiveFilters ? (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 rounded-xl border border-border-default px-3 py-2 text-xs font-medium text-text-secondary transition-colors hover:border-accent hover:text-accent"
              >
                <RotateCcw size={12} aria-hidden="true" />
                Reset filters
              </button>
            ) : null}

            <div className="hidden md:inline-flex shrink-0 sm:ml-auto rounded-xl border border-border-subtle bg-surface-muted p-1">
              <button
                type="button"
                aria-pressed={viewMode === 'table'}
                aria-label="Table view"
                onClick={() => setViewMode('table')}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                  viewMode === 'table' ? 'bg-red-600 text-white shadow-sm' : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                <List size={14} aria-hidden="true" />
                Table
              </button>
              <button
                type="button"
                aria-pressed={viewMode === 'cards'}
                aria-label="Cards view"
                onClick={() => setViewMode('cards')}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                  viewMode === 'cards' ? 'bg-red-600 text-white shadow-sm' : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                <LayoutGrid size={14} aria-hidden="true" />
                Cards
              </button>
            </div>
          </div>
      {visibleRecords.length === 0 ? (
        <Motion.div {...fadeIn(0.12)}>
          <div className="p-12 text-center">
            <CreditCard size={32} className="mx-auto text-text-muted mb-2" aria-hidden="true" />
            <p className="text-text-muted mb-4">
              {hasActiveFilters ? 'No matching membership records found.' : 'No membership records yet.'}
            </p>
            {hasActiveFilters ? (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border-default px-4 py-2 text-xs font-semibold text-text-secondary transition-colors hover:border-accent hover:text-accent"
              >
                <RotateCcw size={13} aria-hidden="true" />
                Reset filters
              </button>
            ) : (
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-red-500"
              >
                <Plus size={16} aria-hidden="true" />
                Add Membership
              </button>
            )}
          </div>
        </Motion.div>
      ) : (
        <>
            {/* Cards View (Mobile or Desktop Cards mode) */}
            <div className={`grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 ${viewMode === 'table' ? 'md:hidden' : ''}`}>
              {paginatedRecords.map((record) => {
                const status = getRecordStatus(record);
                const timing = getTimingLabel(record, status);
                const progress = (status === 'active' || status === 'expiring') ? getBillingProgress(record) : null;
                return (
                  <div
                    key={record.id}
                    onClick={() => setHistoryRecord(record)}
                    className="rounded-2xl bg-surface-muted/50 border border-border-subtle p-5 flex flex-col h-full hover:border-border-default transition-colors cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-subtle text-accent font-bold tabular-nums">
                          {getInitials(record.memberName)}
                        </span>
                        <div className="min-w-0">
                          <p className="font-semibold text-text-primary truncate">{formatOwnerDisplayName(record.memberName)}</p>
                          <p className="text-xs text-text-muted truncate">{record.memberEmail || '—'}</p>
                        </div>
                      </div>
                      <div className="shrink-0">{statusBadge(status)}</div>
                    </div>

                    <dl className="mt-4 grid grid-cols-2 gap-2.5 rounded-xl bg-surface border border-border-subtle p-3 text-xs tabular-nums">
                      <div>
                        <dt className="text-[11px] text-text-muted">Plan</dt>
                        <dd className="mt-0.5 font-semibold text-text-primary">{record.membershipType || '—'}</dd>
                      </div>
                      <div>
                        <dt className="text-[11px] text-text-muted">Payment</dt>
                        <dd className="mt-0.5 font-semibold text-text-primary">{record.paymentMethod || '—'}</dd>
                      </div>
                      <div>
                        <dt className="text-[11px] text-text-muted">Start</dt>
                        <dd className="mt-0.5 font-semibold text-text-primary">{formatDisplayDate(record.startDate)}</dd>
                      </div>
                      <div>
                        <dt className="text-[11px] text-text-muted">Expires</dt>
                        <dd className="mt-0.5 font-semibold text-text-primary">{formatDisplayDate(record.expirationDate)}</dd>
                      </div>
                    </dl>

                    {progress ? (
                      <div className="mt-3 space-y-1">
                        <div className="flex items-center justify-between text-[11px] text-text-muted tabular-nums">
                          <span>Day {progress.elapsed} of {progress.total}</span>
                          <span>{timing}</span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-muted">
                          <div
                            className={`h-full rounded-full ${status === 'expiring' ? 'bg-amber-500' : 'bg-emerald-500'}`}
                            style={{ width: `${progress.pct}%` }}
                          />
                        </div>
                      </div>
                    ) : (
                      <p className="mt-3 text-xs text-text-muted tabular-nums">{timing}</p>
                    )}

                    <div className="mt-auto pt-4 flex flex-wrap items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        aria-label={`Edit ${record.memberName}`}
                        title="Edit"
                        onClick={() => handleEdit(record)}
                        className="p-2 rounded-lg border border-border-default bg-surface text-text-secondary transition-colors hover:border-accent hover:text-accent"
                      >
                        <Pencil size={15} aria-hidden="true" />
                      </button>
                      {!isMembershipVoided(record) && (
                        <button
                          type="button"
                          aria-label={`Renew ${record.memberName}`}
                          title="Renew"
                          onClick={() => handleRenewClick(record)}
                          disabled={saving}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-500/30 bg-[rgba(16,185,129,0.08)] text-emerald-600 text-xs font-semibold transition-colors hover:bg-[rgba(16,185,129,0.16)] disabled:opacity-40"
                        >
                          <RefreshCw size={13} aria-hidden="true" />
                          Renew
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label={`History for ${record.memberName}`}
                        title="History"
                        onClick={() => setHistoryRecord(record)}
                        className="p-2 rounded-lg border border-border-default bg-surface text-text-secondary transition-colors hover:border-accent hover:text-accent"
                      >
                        <History size={15} aria-hidden="true" />
                      </button>
                      {isMembershipVoided(record) ? (
                        <button
                          type="button"
                          aria-label={`Restore ${record.memberName}`}
                          title="Restore"
                          disabled={restoringId === record.id}
                          onClick={() => handleRestore(record)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-500/30 bg-[rgba(16,185,129,0.08)] text-emerald-600 text-xs font-semibold transition-colors hover:bg-[rgba(16,185,129,0.16)] disabled:opacity-40"
                        >
                          <RotateCcw size={13} className={restoringId === record.id ? 'animate-spin' : ''} aria-hidden="true" />
                          Restore
                        </button>
                      ) : (
                        <button
                          type="button"
                          aria-label={`Void ${record.memberName}`}
                          title="Void"
                          onClick={() => handleDeleteClick(record)}
                          className="p-2 rounded-lg border border-red-500/30 bg-[rgba(239,68,68,0.08)] text-red-600 transition-colors hover:bg-[rgba(239,68,68,0.16)]"
                        >
                          <Ban size={15} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table View */}
            <div className={`${viewMode === 'table' ? 'hidden md:block' : 'hidden'} overflow-x-auto`}>
              <table className="w-full text-sm text-left">
                <thead className="text-text-muted text-[11px] font-semibold uppercase tracking-[0.14em] border-b border-border-subtle">
                  <tr>
                    <th className="px-3 py-3.5 whitespace-nowrap text-left" aria-sort={sortConfig.key === 'memberName' ? sortConfig.direction : undefined}>
                      <button type="button" onClick={() => handleSort('memberName')} className="inline-flex items-center gap-1.5 hover:text-accent">
                        Member {renderSortIcon('memberName')}
                      </button>
                    </th>
                    <th className="px-3 py-3.5 whitespace-nowrap text-center" aria-sort={sortConfig.key === 'membershipType' ? sortConfig.direction : undefined}>
                      <button type="button" onClick={() => handleSort('membershipType')} className="inline-flex items-center gap-1.5 hover:text-accent">
                        Plan {renderSortIcon('membershipType')}
                      </button>
                    </th>
                    <th className="px-3 py-3.5 whitespace-nowrap text-center">Status</th>
                    <th className="px-3 py-3.5 whitespace-nowrap text-center" aria-sort={sortConfig.key === 'startDate' ? sortConfig.direction : undefined}>
                      <button type="button" onClick={() => handleSort('startDate')} className="inline-flex items-center gap-1.5 hover:text-accent">
                        Start {renderSortIcon('startDate')}
                      </button>
                    </th>
                    <th className="px-3 py-3.5 whitespace-nowrap text-center" aria-sort={sortConfig.key === 'expirationDate' ? sortConfig.direction : undefined}>
                      <button type="button" onClick={() => handleSort('expirationDate')} className="inline-flex items-center gap-1.5 hover:text-accent">
                        Expires {renderSortIcon('expirationDate')}
                      </button>
                    </th>
                    <th className="px-3 py-3.5 whitespace-nowrap text-center" aria-sort={sortConfig.key === 'paymentMethod' ? sortConfig.direction : undefined}>
                      <button type="button" onClick={() => handleSort('paymentMethod')} className="inline-flex items-center gap-1.5 hover:text-accent">
                        Payment {renderSortIcon('paymentMethod')}
                      </button>
                    </th>
                    <th className="px-3 py-3.5 whitespace-nowrap text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedRecords.map((record) => {
                    const status = getRecordStatus(record);
                    const timing = getTimingLabel(record, status);
                    return (
                      <tr
                        key={record.id}
                        onClick={() => setHistoryRecord(record)}
                        className="border-b border-border-subtle/50 hover:bg-surface-muted/50 cursor-pointer transition-colors"
                      >
                        <td className="px-3 py-3.5 whitespace-nowrap text-left">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-subtle text-accent font-bold tabular-nums">
                              {getInitials(record.memberName)}
                            </span>
                            <div className="min-w-0 max-w-[220px]" onClick={(e) => e.stopPropagation()}>
                              <button
                                type="button"
                                onClick={() => setHistoryRecord(record)}
                                className="font-semibold text-text-primary hover:text-accent text-left truncate w-full block"
                              >
                                {formatOwnerDisplayName(record.memberName)}
                              </button>
                              <p className="text-xs text-text-muted truncate">{record.memberEmail || '—'}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3.5 whitespace-nowrap text-center">
                          <span className="inline-flex rounded-full bg-surface-muted border border-border-subtle px-2.5 py-0.5 text-xs font-medium text-text-secondary">
                            {record.membershipType || '—'}
                          </span>
                        </td>
                        <td className="px-3 py-3.5 whitespace-nowrap text-center">
                          <div className="inline-flex flex-col items-center gap-0.5">
                            {statusBadge(status)}
                            <span className="text-[11px] text-text-muted tabular-nums">{timing}</span>
                          </div>
                        </td>
                        <td className="px-3 py-3.5 whitespace-nowrap text-center tabular-nums text-text-primary">
                          {formatDisplayDate(record.startDate)}
                        </td>
                        <td className="px-3 py-3.5 whitespace-nowrap text-center tabular-nums text-text-primary">
                          {formatDisplayDate(record.expirationDate)}
                        </td>
                        <td className="px-3 py-3.5 whitespace-nowrap text-center">
                          <span className="inline-flex rounded-full bg-surface-muted border border-border-subtle px-2.5 py-0.5 text-xs font-medium text-text-secondary">
                            {record.paymentMethod || '—'}
                          </span>
                        </td>
                        <td className="px-3 py-3.5 whitespace-nowrap text-right">
                          <div className="inline-flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              aria-label={`Edit ${record.memberName}`}
                              title="Edit membership"
                              onClick={() => handleEdit(record)}
                              className="p-2 rounded-lg border border-border-default bg-surface text-text-secondary transition-colors hover:border-accent hover:text-accent"
                            >
                              <Pencil size={15} aria-hidden="true" />
                            </button>
                            {!isMembershipVoided(record) && (
                              <button
                                type="button"
                                aria-label={`Renew ${record.memberName}`}
                                title="Renew membership"
                                onClick={() => handleRenewClick(record)}
                                disabled={saving}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-500/30 bg-[rgba(16,185,129,0.08)] text-emerald-600 text-xs font-semibold transition-colors hover:bg-[rgba(16,185,129,0.16)] disabled:opacity-40"
                              >
                                <RefreshCw size={13} aria-hidden="true" />
                                Renew
                              </button>
                            )}
                            <button
                              type="button"
                              aria-label={`History for ${record.memberName}`}
                              title="View membership history"
                              onClick={() => setHistoryRecord(record)}
                              className="p-2 rounded-lg border border-border-default bg-surface text-text-secondary transition-colors hover:border-accent hover:text-accent"
                            >
                              <History size={15} aria-hidden="true" />
                            </button>
                            {isMembershipVoided(record) ? (
                              <button
                                type="button"
                                aria-label={`Restore ${record.memberName}`}
                                title="Restore membership"
                                disabled={restoringId === record.id}
                                onClick={() => handleRestore(record)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-500/30 bg-[rgba(16,185,129,0.08)] text-emerald-600 text-xs font-semibold transition-colors hover:bg-[rgba(16,185,129,0.16)] disabled:opacity-40"
                              >
                                <RotateCcw size={13} className={restoringId === record.id ? 'animate-spin' : ''} aria-hidden="true" />
                                Restore
                              </button>
                            ) : (
                              <button
                                type="button"
                                aria-label={`Void ${record.memberName}`}
                                title="Void membership"
                                onClick={() => handleDeleteClick(record)}
                                className="p-2 rounded-lg border border-red-500/30 bg-[rgba(239,68,68,0.08)] text-red-600 transition-colors hover:bg-[rgba(239,68,68,0.16)]"
                              >
                                <Ban size={15} aria-hidden="true" />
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

            {/* Honest Pagination Footer */}
            <div className="mt-4 flex flex-col gap-3 border-t border-border-subtle pt-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-text-muted tabular-nums">
                Showing {visibleRecords.length === 0 ? 0 : (currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize, visibleRecords.length)} of {visibleRecords.length} {visibleRecords.length === 1 ? 'record' : 'records'}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Rows per page"
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setCurrentPage(1);
                  }}
                  className="rounded-lg border border-border-default bg-surface px-2 py-1.5 text-xs font-medium text-text-primary"
                >
                  {[10, 25, 50].map((size) => (
                    <option key={size} value={size} className="bg-surface text-text-primary">{size} / page</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  disabled={currentPage <= 1}
                  className="inline-flex items-center gap-1 rounded-lg border border-border-default px-2.5 py-1.5 text-xs font-medium text-text-secondary transition-colors hover:border-accent hover:text-accent disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <ChevronLeft size={14} aria-hidden="true" />
                  Prev
                </button>
                {totalPages > 1 ? (
                  <div className="inline-flex items-center gap-1">
                    {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => (
                      <button
                        key={page}
                        type="button"
                        aria-label={`Page ${page}`}
                        aria-current={currentPage === page ? 'page' : undefined}
                        onClick={() => setCurrentPage(page)}
                        className={`h-7 min-w-7 rounded-lg px-1.5 text-xs font-semibold tabular-nums transition-colors ${
                          currentPage === page
                            ? 'bg-red-600 text-white'
                            : 'border border-border-default bg-surface text-text-secondary hover:border-accent hover:text-accent'
                        }`}
                      >
                        {page}
                      </button>
                    ))}
                  </div>
                ) : null}
                <button
                  type="button"
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  disabled={currentPage >= totalPages}
                  className="inline-flex items-center gap-1 rounded-lg border border-border-default px-2.5 py-1.5 text-xs font-medium text-text-secondary transition-colors hover:border-accent hover:text-accent disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  Next
                  <ChevronRight size={14} aria-hidden="true" />
                 </button>
               </div>
             </div>
             </>
           )}
         </section>
       </Motion.div>

      {/* Portaled Slide-Over Membership History & Details Drawer */}
      {typeof document !== 'undefined' ? createPortal(
        <AnimatePresence>
          {activeHistoryRecord ? (() => {
            const status = getRecordStatus(activeHistoryRecord);
            const timing = getTimingLabel(activeHistoryRecord, status);
            const progress = (status === 'active' || status === 'expiring') ? getBillingProgress(activeHistoryRecord) : null;
            const historyList = getMembershipHistory(activeHistoryRecord);

            return (
              <Motion.div
                key="membership-history-backdrop"
                initial={shouldReduce ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={shouldReduce ? undefined : { opacity: 0 }}
                transition={{ duration: 0.2 }}
                className="fixed inset-0 z-[300] flex justify-end bg-black/60 backdrop-blur-sm"
                onClick={closeHistoryDrawer}
                role="dialog"
                aria-modal="true"
                aria-labelledby="drawer-member-name"
              >
                <Motion.aside
                  initial={shouldReduce ? false : { x: '100%' }}
                  animate={{ x: 0 }}
                  exit={shouldReduce ? undefined : { x: '100%' }}
                  transition={{ type: 'spring', stiffness: 340, damping: 34 }}
                  onClick={(e) => e.stopPropagation()}
                  className="flex h-full w-full max-w-md flex-col overflow-y-auto border-l border-border-subtle bg-surface shadow-2xl"
                >
                  <div className="flex items-start justify-between gap-3 border-b border-border-subtle p-6">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-accent-subtle text-base font-bold text-accent tabular-nums">
                        {getInitials(activeHistoryRecord.memberName)}
                      </span>
                      <div className="min-w-0">
                        <h2 id="drawer-member-name" className="text-lg font-bold text-text-primary truncate">
                          {formatOwnerDisplayName(activeHistoryRecord.memberName)}
                        </h2>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          {statusBadge(status)}
                          <span className="text-xs text-text-muted tabular-nums">{timing}</span>
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label="Close membership drawer"
                      onClick={closeHistoryDrawer}
                      className="rounded-lg p-2 text-text-secondary transition-colors hover:bg-surface-muted hover:text-text-primary"
                    >
                      <X size={20} aria-hidden="true" />
                    </button>
                  </div>

                  <div className="flex-1 space-y-5 p-6">
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-border-subtle bg-surface-muted/60 px-4 py-3">
                      <div className="min-w-0">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-text-muted">Email</p>
                        <p className="text-sm text-text-primary truncate">{activeHistoryRecord.memberEmail || 'No email on file'}</p>
                      </div>
                      {activeHistoryRecord.memberEmail ? (
                        <button
                          type="button"
                          onClick={() => copyEmail(activeHistoryRecord.memberEmail)}
                          aria-label="Copy member email"
                          title="Copy email"
                          className="shrink-0 inline-flex items-center gap-1.5 rounded-lg border border-border-default bg-surface px-2.5 py-1.5 text-xs font-medium text-text-secondary transition-colors hover:border-accent hover:text-accent"
                        >
                          <Copy size={13} aria-hidden="true" />
                          Copy
                        </button>
                      ) : null}
                    </div>

                    <div className="rounded-2xl border border-border-subtle bg-surface-muted/50 p-4 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted">Current Subscription</p>
                        <span className="inline-flex rounded-full bg-surface border border-border-subtle px-2.5 py-0.5 text-xs font-semibold text-text-primary">
                          {activeHistoryRecord.membershipType || '—'}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-3 text-xs tabular-nums">
                        <div>
                          <p className="text-text-muted">Period</p>
                          <p className="mt-0.5 font-semibold text-text-primary">
                            {formatDisplayDate(activeHistoryRecord.startDate)} → {formatDisplayDate(activeHistoryRecord.expirationDate)}
                          </p>
                        </div>
                        <div>
                          <p className="text-text-muted">Payment Method</p>
                          <p className="mt-0.5 font-semibold text-text-primary">{activeHistoryRecord.paymentMethod || '—'}</p>
                        </div>
                      </div>

                      {progress ? (
                        <div className="space-y-1.5 pt-1">
                          <div className="flex items-center justify-between text-[11px] text-text-muted tabular-nums">
                            <span>Day {progress.elapsed} of {progress.total}</span>
                            <span>{progress.pct}% elapsed</span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-surface">
                            <div
                              className={`h-full rounded-full ${status === 'expiring' ? 'bg-amber-500' : 'bg-emerald-500'}`}
                              style={{ width: `${progress.pct}%` }}
                            />
                          </div>
                        </div>
                      ) : null}
                    </div>

                    <div>
                      <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted">
                        Renewal Timeline ({historyList.length})
                      </p>
                      <div className="relative space-y-3 pl-5 before:absolute before:left-[7px] before:top-2 before:bottom-2 before:w-px before:bg-border-subtle">
                        {historyList.map((entry) => {
                          const entryStatus = getRecordStatus(entry);
                          const isSelected = entry.id === activeHistoryRecord.id;
                          return (
                            <div key={entry.id} className="relative">
                              <span
                                aria-hidden="true"
                                className={`absolute -left-5 top-3 h-3.5 w-3.5 rounded-full border-2 border-surface ${
                                  isSelected
                                    ? 'bg-red-600'
                                    : entryStatus === 'voided'
                                      ? 'bg-text-muted'
                                      : 'bg-emerald-500'
                                }`}
                              />
                              <button
                                type="button"
                                onClick={() => setHistoryRecord(entry)}
                                className={`w-full text-left rounded-xl border p-3 transition-colors ${
                                  isSelected
                                    ? 'border-red-500/50 bg-accent-subtle'
                                    : 'border-border-subtle bg-surface-muted/40 hover:border-border-default'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-xs font-semibold text-text-primary tabular-nums">
                                    {formatDisplayDate(entry.startDate)} → {formatDisplayDate(entry.expirationDate)}
                                  </span>
                                  <div className="flex items-center gap-1">
                                    {isSelected && (
                                      <span className="rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                                        Selected
                                      </span>
                                    )}
                                    {entry.previousMembershipId && (
                                      <span className="rounded-full bg-surface border border-border-subtle px-2 py-0.5 text-[10px] font-medium text-text-secondary">
                                        Renewal
                                      </span>
                                    )}
                                    {isMembershipVoided(entry) && (
                                      <span className="rounded-full bg-surface-muted border border-border-subtle px-2 py-0.5 text-[10px] font-medium text-text-muted">
                                        Voided
                                      </span>
                                    )}
                                  </div>
                                </div>
                                <p className="mt-1 text-[11px] text-text-muted">
                                  {entry.membershipType || '—'} · {entry.paymentMethod || '—'}
                                </p>
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  <div className="sticky bottom-0 border-t border-border-subtle bg-surface p-4 space-y-2">
                    {!isMembershipVoided(activeHistoryRecord) && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleRenewClick(activeHistoryRecord)}
                        className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-red-500 disabled:opacity-40"
                      >
                        <RefreshCw size={15} aria-hidden="true" />
                        Renew Plan
                      </button>
                    )}
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const target = activeHistoryRecord;
                          closeHistoryDrawer();
                          handleEdit(target);
                        }}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-border-default bg-surface px-3 py-2 text-xs font-semibold text-text-secondary transition-colors hover:border-accent hover:text-accent"
                      >
                        <Pencil size={14} aria-hidden="true" />
                        Edit Record
                      </button>
                      {isMembershipVoided(activeHistoryRecord) ? (
                        <button
                          type="button"
                          disabled={restoringId === activeHistoryRecord.id}
                          onClick={() => handleRestore(activeHistoryRecord)}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/30 bg-[rgba(16,185,129,0.08)] px-3 py-2 text-xs font-semibold text-emerald-600 transition-colors hover:bg-[rgba(16,185,129,0.16)] disabled:opacity-40"
                        >
                          <RotateCcw size={14} className={restoringId === activeHistoryRecord.id ? 'animate-spin' : ''} aria-hidden="true" />
                          Restore
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleDeleteClick(activeHistoryRecord)}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-red-500/30 bg-[rgba(239,68,68,0.08)] px-3 py-2 text-xs font-semibold text-red-600 transition-colors hover:bg-[rgba(239,68,68,0.16)]"
                        >
                          <Ban size={14} aria-hidden="true" />
                          Void
                        </button>
                      )}
                    </div>
                  </div>
                </Motion.aside>
              </Motion.div>
            );
          })() : null}
        </AnimatePresence>,
        document.body
      ) : null}

      {/* Portaled Add / Edit Membership Modal */}
      {showFormModal && typeof document !== 'undefined' ? createPortal(
        <div
          className="fixed inset-0 z-[300] flex items-center justify-center overflow-y-auto bg-black/60 backdrop-blur-sm p-4 sm:p-6"
          onClick={closeFormModal}
          role="dialog"
          aria-modal="true"
          aria-labelledby="membership-form-title"
        >
          <div
            className="my-auto max-h-[calc(100dvh-2rem)] overflow-y-auto w-full max-w-2xl rounded-2xl bg-surface border border-border-subtle p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-5 flex items-center justify-between gap-3">
              <div>
                <h2 id="membership-form-title" className="text-lg font-bold text-text-primary">
                  {editingId ? 'Edit Membership Record' : 'Add Membership Record'}
                </h2>
                <p className="text-xs text-text-muted mt-0.5">
                  Configure plan dates, billing method, and member snapshot.
                </p>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={closeFormModal}
                aria-label="Close modal"
                className="rounded-lg p-2 text-text-secondary transition-colors hover:bg-surface-muted hover:text-text-primary disabled:opacity-40"
              >
                <X size={20} aria-hidden="true" />
              </button>
            </div>

            <form noValidate onSubmit={handleSubmit} className="space-y-5">
              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <label htmlFor="membership-client" className="block text-sm text-text-secondary mb-1">
                    Active Client {!editingId ? <span className="text-danger" aria-hidden="true">*</span> : null}
                  </label>
                  <select
                    ref={clientSelectRef}
                    id="membership-client"
                    value={form.clientId}
                    onChange={(e) => handleClientChange(e.target.value)}
                    className={`${inputClass} pr-9 truncate ${formErrors.clientId ? 'border-danger focus:ring-danger' : ''}`}
                    required={!editingId}
                    aria-invalid={!!formErrors.clientId}
                    aria-describedby={formErrors.clientId ? 'membership-client-error' : undefined}
                  >
                    <option value="" className="bg-surface text-text-primary">Select an active client</option>
                    {selectedClientMissing ? (
                      <option value={form.clientId} className="bg-surface text-text-primary">
                        {form.memberName || 'Historical client'} {form.memberEmail ? `(${form.memberEmail})` : ''}
                      </option>
                    ) : null}
                    {clients.map((client) => (
                      <option key={client.id} value={client.id} className="bg-surface text-text-primary">
                        {formatOwnerDisplayName(client.name)} {client.email ? `(${client.email})` : ''}
                      </option>
                    ))}
                  </select>
                  {formErrors.clientId ? (
                    <p id="membership-client-error" role="alert" className="mt-1 text-xs text-danger">
                      {formErrors.clientId}
                    </p>
                  ) : null}
                  {editingId && !form.clientId && (
                    <p className="mt-1.5 text-xs text-amber-500">
                      This legacy record has no clientId. Select a client only if you intend to link it.
                    </p>
                  )}
                </div>

                <div className="rounded-xl border border-border-subtle bg-surface-muted/60 px-4 py-3 text-sm text-text-secondary">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-text-muted mb-1">Member Snapshot</p>
                  <p className="font-semibold text-text-primary truncate">{form.memberName ? formatOwnerDisplayName(form.memberName) : 'Select a client'}</p>
                  <p className="text-xs text-text-muted truncate">{form.memberEmail || '—'}</p>
                </div>

                <div>
                  <label className="block text-sm text-text-secondary mb-1">Membership Type</label>
                  <div className="inline-flex w-full rounded-xl border border-border-subtle bg-surface-muted p-1">
                    {MEMBERSHIP_TYPES.map((type) => (
                      <button
                        key={type}
                        type="button"
                        aria-pressed={form.membershipType === type}
                        onClick={() => handleChange('membershipType', type)}
                        className={`flex-1 rounded-lg py-2 text-xs font-semibold transition-colors ${
                          form.membershipType === type
                            ? 'bg-red-600 text-white shadow-sm'
                            : 'text-text-secondary hover:text-text-primary'
                        }`}
                      >
                        {type}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label htmlFor="membership-payment" className="block text-sm text-text-secondary mb-1">Payment Method</label>
                  <select
                    id="membership-payment"
                    value={form.paymentMethod}
                    onChange={(e) => handleChange('paymentMethod', e.target.value)}
                    className={inputClass}
                  >
                    {PAYMENT_METHODS.map((method) => (
                      <option key={method} value={method} className="bg-surface text-text-primary">
                        {method}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <div className="min-h-[26px] flex items-center justify-between gap-2 mb-1.5">
                    <label htmlFor="membership-start" className="block text-sm text-text-secondary whitespace-nowrap">
                      Start Date <span className="text-danger" aria-hidden="true">*</span>
                    </label>
                  </div>
                  <div className="relative">
                    <input
                      ref={startDateRef}
                      id="membership-start"
                      type="date"
                      value={form.startDate}
                      onChange={(e) => handleChange('startDate', e.target.value)}
                      className={`${inputClass} ${formErrors.startDate ? 'border-danger focus:ring-danger' : ''}`}
                      aria-invalid={!!formErrors.startDate}
                      aria-describedby={formErrors.startDate ? 'membership-start-error' : undefined}
                      required
                    />
                  </div>
                  {formErrors.startDate ? (
                    <p id="membership-start-error" role="alert" className="mt-1 text-xs text-danger">
                      {formErrors.startDate}
                    </p>
                  ) : null}
                </div>

                <div>
                  <div className="min-h-[26px] flex items-center justify-between gap-2 mb-1.5">
                    <label htmlFor="membership-expiration" className="block text-sm text-text-secondary whitespace-nowrap">
                      Expiration Date <span className="text-danger" aria-hidden="true">*</span>
                    </label>
                    {parseLocalDate(form.startDate) ? (
                      <button
                        type="button"
                        onClick={() => handleChange('expirationDate', addPlanDuration(form.startDate, form.membershipType))}
                        aria-label="Auto-fill expiration date"
                        className="shrink-0 whitespace-nowrap inline-flex items-center gap-1 rounded-md border border-border-default bg-surface-muted px-2 py-0.5 text-[11px] font-medium text-text-secondary transition-colors hover:border-accent hover:text-accent"
                      >
                        <Sparkles size={11} aria-hidden="true" />
                        {form.membershipType === 'Yearly' ? '+1 yr' : '+1 mo'}
                      </button>
                    ) : null}
                  </div>
                  <div className="relative">
                    <input
                      ref={expirationDateRef}
                      id="membership-expiration"
                      type="date"
                      value={form.expirationDate}
                      onChange={(e) => handleChange('expirationDate', e.target.value)}
                      className={`${inputClass} ${formErrors.expirationDate ? 'border-danger focus:ring-danger' : ''}`}
                      aria-invalid={!!formErrors.expirationDate}
                      aria-describedby={formErrors.expirationDate ? 'membership-expiration-error' : undefined}
                      required
                    />
                  </div>
                  {formErrors.expirationDate ? (
                    <p id="membership-expiration-error" role="alert" className="mt-1 text-xs text-danger">
                      {formErrors.expirationDate}
                    </p>
                  ) : null}
                </div>
              </div>

              {(formErrors.overlap || liveOverlapWarning) ? (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-amber-500/35 bg-[rgba(245,158,11,0.12)] px-4 py-3 text-xs text-amber-500"
                >
                  <AlertTriangle size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    {formErrors.overlap || 'This date range overlaps an existing active membership for the selected client.'}
                  </span>
                </div>
              ) : null}

              {editingId ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-subtle bg-surface-muted/50 px-4 py-3">
                  <div>
                    <p className="text-xs font-semibold text-text-primary">Member Reminder</p>
                    <p className="text-[11px] text-text-muted">Send a manual expiration reminder notification to this member.</p>
                  </div>
                  <button
                    type="button"
                    onClick={handleSendAlert}
                    disabled={sendingAlert || saving}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-border-default bg-surface px-3.5 py-2 text-xs font-semibold text-text-primary transition-colors hover:border-accent hover:text-accent disabled:opacity-50"
                  >
                    <Bell size={14} aria-hidden="true" />
                    {sendingAlert ? 'Sending...' : 'Send Alert'}
                  </button>
                </div>
              ) : null}

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-border-subtle">
                <button
                  type="button"
                  onClick={closeFormModal}
                  disabled={saving}
                  className="px-5 py-2.5 rounded-xl border border-border-default bg-surface hover:bg-surface-muted disabled:opacity-50 text-text-secondary text-sm font-semibold transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white text-sm font-semibold transition-colors"
                >
                  {saving ? 'Saving…' : editingId ? 'Update Record' : 'Save Record'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      ) : null}

      {/* Portaled 2-Step Void Modal */}
      {deleteModal.open && typeof document !== 'undefined' ? createPortal(
        <div
          className="fixed inset-0 z-[300] flex items-center justify-center overflow-y-auto bg-black/60 backdrop-blur-sm p-4"
          onClick={handleCloseDeleteModal}
          role="dialog"
          aria-modal="true"
          aria-labelledby="void-modal-title"
        >
          <div
            className="my-auto w-full max-w-md rounded-2xl bg-surface border border-border-subtle p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 mb-3">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-red-500/30 bg-[rgba(239,68,68,0.1)] px-2.5 py-0.5 text-[11px] font-semibold text-red-500">
                Step {deleteModal.step} of 2
              </span>
              <button
                type="button"
                disabled={deleting}
                onClick={handleCloseDeleteModal}
                aria-label="Close void modal"
                className="rounded-lg p-1.5 text-text-secondary hover:bg-surface-muted disabled:opacity-40"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <h3 id="void-modal-title" className="text-lg font-bold text-text-primary mb-2">Void Membership Record</h3>

            {deleteModal.step === 1 ? (
              <p className="text-sm text-text-secondary mb-6">
                You are about to void the record for{' '}
                <span className="font-semibold text-text-primary">
                  {formatOwnerDisplayName(deleteModal.record?.memberName)}
                </span>
                . Continue to final confirmation?
              </p>
            ) : (
              <p className="text-sm text-red-500 mb-6">
                Final confirmation: this will archive and hide the membership from active records while preserving its history. It can be restored anytime.
              </p>
            )}

            <div className="flex gap-3">
              {deleteModal.step === 1 ? (
                <>
                  <button
                    type="button"
                    onClick={handleCloseDeleteModal}
                    className="flex-1 py-2.5 rounded-xl border border-border-default bg-surface hover:bg-surface-muted text-text-secondary text-sm font-semibold transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleDeleteStepForward}
                    className="flex-1 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-sm font-semibold transition-colors"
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
                    className="flex-1 py-2.5 rounded-xl border border-border-default bg-surface hover:bg-surface-muted disabled:opacity-50 text-text-secondary text-sm font-semibold transition-colors"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={handleDeleteConfirm}
                    className="flex-1 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white text-sm font-semibold transition-colors"
                  >
                    {deleting ? 'Voiding...' : 'Void Membership'}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>,
        document.body
      ) : null}

      {/* Portaled Renewal Modal */}
      {renewalModal.open && renewalModal.period && typeof document !== 'undefined' ? createPortal(
        <div
          className="fixed inset-0 z-[300] flex items-center justify-center overflow-y-auto bg-black/60 backdrop-blur-sm p-4"
          onClick={closeRenewalModal}
          role="dialog"
          aria-modal="true"
          aria-labelledby="renew-modal-title"
        >
          <div
            className="my-auto w-full max-w-md rounded-2xl bg-surface border border-border-subtle p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-accent-subtle text-accent">
                  <Calendar size={16} aria-hidden="true" />
                </span>
                <h3 id="renew-modal-title" className="text-lg font-bold text-text-primary">Confirm Renewal</h3>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={closeRenewalModal}
                aria-label="Close renewal modal"
                className="rounded-lg p-1.5 text-text-secondary hover:bg-surface-muted disabled:opacity-40"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <p className="text-sm text-text-secondary mb-4">
              Renewing <span className="font-semibold text-text-primary">{formatOwnerDisplayName(renewalModal.record?.memberName)}</span> ({renewalModal.record?.membershipType || 'Plan'}) will create a new membership record.
            </p>

            <div className="rounded-xl border border-border-subtle bg-surface-muted/60 p-4 space-y-2.5 text-xs tabular-nums mb-5">
              <div>
                <p className="text-text-muted uppercase tracking-[0.12em] text-[10px] font-semibold">Current Period</p>
                <p className="mt-0.5 font-medium text-text-secondary">
                  {formatDisplayDate(renewalModal.record?.startDate)} → {formatDisplayDate(renewalModal.record?.expirationDate)}
                </p>
              </div>
              <div className="border-t border-border-subtle pt-2.5">
                <p className="text-emerald-500 uppercase tracking-[0.12em] text-[10px] font-semibold">New Period</p>
                <p className="mt-0.5 text-sm font-bold text-text-primary">
                  {formatDisplayDate(renewalModal.period.startDate)} → {formatDisplayDate(renewalModal.period.expirationDate)}
                </p>
              </div>
            </div>

            <div className="flex gap-3">
              <button
                type="button"
                disabled={saving}
                onClick={closeRenewalModal}
                className="flex-1 py-2.5 rounded-xl border border-border-default bg-surface hover:bg-surface-muted disabled:opacity-50 text-text-secondary text-sm font-semibold transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmRenew}
                disabled={saving}
                className="flex-1 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white text-sm font-semibold transition-colors"
              >
                {saving ? 'Renewing...' : 'Confirm Renewal'}
              </button>
            </div>
          </div>
        </div>,
        document.body
      ) : null}
    </div>
  );
}
