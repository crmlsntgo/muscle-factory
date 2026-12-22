import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import toast from 'react-hot-toast';
import { AnimatePresence, motion as Motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  Ban,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Dumbbell,
  Eye,
  EyeOff,
  FileText,
  Filter,
  Info,
  LayoutGrid,
  List,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  User,
  Users,
  X,
} from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import {
  checkOutGymLog,
  createGymLog,
  createGymLogChangeRequest,
  getClients,
  getGymLogAuditLogs,
  getGymLogChangeRequests,
  getGymLogs,
  getManilaTodayStr,
  getMemberships,
  resolveGymLogChangeRequest,
  restoreGymLog,
  setGymLogApproval,
  updateGymLog,
  voidGymLog,
} from '../services/firestoreService';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/useTheme';
import ConfirmModal from '../components/Common/ConfirmModal';
import DatePicker from '../components/ui/DatePicker';
import ChangeRequestModal from '../components/Attendance/ChangeRequestModal';
import OwnerAuditPanel from '../components/Attendance/OwnerAuditPanel';
import { useLockdown } from '../context/useLockdown';
import {
  evaluateMembershipEligibility,
  isMembershipExpiringSoon,
} from '../utils/membership';

const SUBSCRIPTION_OPTIONS = [
  { value: 'daily pass', label: 'Daily Pass' },
  { value: 'monthly subscription', label: 'Monthly Subscription' },
];

const SUBSCRIPTION_FILTER_OPTIONS = [
  { value: 'all', label: 'All Subscriptions' },
  { value: 'monthly subscription', label: 'Monthly Subscription' },
  { value: 'daily pass', label: 'Daily Pass' },
];

const ENTRY_COST = 70;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const MANAGER_PIN_MAX_ATTEMPTS = 5;
const MANAGER_PIN_COOLDOWN_MS = 30000;
const MANAGER_PIN_STORAGE_KEY = 'mf_manager_approval_pin_guard';
const SUPERADMIN_DEFAULT_REASON = 'Superadmin action';

const GYM_LOG_ERROR_TOASTS = {
  'audit-reason-required': 'A reason of at least 5 characters is required to edit attendance today.',
  'cash-downgrade-blocked':
    'Changing a Daily Pass into a Monthly Subscription is not allowed directly. Submit a change request instead.',
  'timeout-clear-blocked': 'An existing time-out cannot be cleared.',
  'review-note-required': 'Enter a rejection note of at least 3 characters.',
  'permission-denied': 'You do not have permission to perform this action.',
};

const gymLogErrorToast = (err, fallback) => GYM_LOG_ERROR_TOASTS[err?.code] || fallback;

const initialManagerModalState = {
  open: false,
  log: null,
  pin: '',
  showPin: false,
  error: '',
  verifying: false,
};

const readManagerPinGuard = () => {
  if (typeof window === 'undefined') return { count: 0, lockedUntilMs: 0 };
  try {
    const raw = sessionStorage.getItem(MANAGER_PIN_STORAGE_KEY);
    if (!raw) return { count: 0, lockedUntilMs: 0 };
    const parsed = JSON.parse(raw);
    const count =
      typeof parsed?.count === 'number' && Number.isFinite(parsed.count) && parsed.count > 0
        ? Math.floor(parsed.count)
        : 0;
    const lockedUntilMs =
      typeof parsed?.lockedUntilMs === 'number' &&
      Number.isFinite(parsed.lockedUntilMs) &&
      parsed.lockedUntilMs > 0
        ? parsed.lockedUntilMs
        : 0;
    return { count, lockedUntilMs };
  } catch {
    return { count: 0, lockedUntilMs: 0 };
  }
};

const writeManagerPinGuard = (guard) => {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.setItem(
      MANAGER_PIN_STORAGE_KEY,
      JSON.stringify({ count: guard.count, lockedUntilMs: guard.lockedUntilMs })
    );
  } catch {
    // Ignore storage errors.
  }
};

const CTRL_CHAR_CODES = [
  0, 1, 2, 3, 4, 5, 6, 7, 8, 11, 12, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 127,
];
const CTRL_CHARS_RE = new RegExp(`[${CTRL_CHAR_CODES.map((c) => `\\x${c.toString(16).padStart(2, '0')}`).join('')}]`, 'g');
const stripControlChars = (value) => value.replace(CTRL_CHARS_RE, '').replace(/[\r\n]/g, '');

const getCurrentTimeStr = () => {
  const now = new Date();
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
};

const parseLocalDate = (dateStr) => {
  if (typeof dateStr !== 'string' || !DATE_RE.test(dateStr)) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return null;
  return date;
};

const shiftLocalDateStr = (dateStr, deltaDays) => {
  const parsed = parseLocalDate(dateStr);
  if (!parsed) return getManilaTodayStr();
  const shifted = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate() + deltaDays);
  const y = shifted.getFullYear();
  const m = String(shifted.getMonth() + 1).padStart(2, '0');
  const d = String(shifted.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const formatDisplayDate = (dateStr) => {
  const d = parseLocalDate(dateStr);
  if (!d) return '—';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
};

const formatTimeDisplay = (timeStr, format) => {
  if (!timeStr) return '—';
  if (format === '24h') return timeStr;
  const match = TIME_RE.exec(String(timeStr).trim());
  if (!match) return timeStr;
  const hours = Number(match[1]);
  const minutes = match[2];
  const period = hours >= 12 ? 'PM' : 'AM';
  const displayHour = hours % 12 === 0 ? 12 : hours % 12;
  return `${displayHour}:${minutes} ${period}`;
};

const computeSessionDuration = (timeIn, timeOut) => {
  if (typeof timeIn !== 'string' || typeof timeOut !== 'string') return null;
  const inMatch = TIME_RE.exec(timeIn.trim());
  const outMatch = TIME_RE.exec(timeOut.trim());
  if (!inMatch || !outMatch) return null;

  const inMin = Number(inMatch[1]) * 60 + Number(inMatch[2]);
  let outMin = Number(outMatch[1]) * 60 + Number(outMatch[2]);
  let overnight = false;

  if (outMin < inMin) {
    outMin += 1440;
    overnight = true;
  }

  const diff = outMin - inMin;
  const hrs = Math.floor(diff / 60);
  const mins = diff % 60;
  const base = hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
  return overnight ? `${base} (+1d)` : base;
};

const formatOwnerDisplayName = (name) => {
  if (!name) return 'Guest';
  if (name.includes('@')) return name;
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
};

const getInitials = (name) => {
  const cleaned = (name || '').trim();
  if (!cleaned) return 'GY';
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0].charAt(0) + words[words.length - 1].charAt(0)).toUpperCase();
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
  return matched?.label ?? 'Daily Pass';
};

const isDailyPass = (value) => String(value || '').toLowerCase() === 'daily pass';

const CATEGORY_BADGE_BASE = 'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium';

const CategoryBadge = ({ subscriptionType, isVoid }) => {
  if (!isDailyPass(subscriptionType)) {
    return (
      <span className={`${CATEGORY_BADGE_BASE} border-indigo-500/25 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300`}>
        Monthly
      </span>
    );
  }
  return (
    <span className={`${CATEGORY_BADGE_BASE} border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300`}>
      <span>Daily Pass</span>
      {!isVoid && (
        <span className="border-l border-amber-500/30 pl-1.5 ml-1.5 tabular-nums font-semibold">
          +₱{ENTRY_COST}
        </span>
      )}
    </span>
  );
};

const buildInitialForm = () => ({
  clientId: '',
  memberName: '',
  subscriptionType: 'daily pass',
  date: getManilaTodayStr(),
  timeIn: '',
  timeOut: '',
  membershipOverride: false,
  membershipOverrideReason: '',
});

const initialFormErrors = {
  member: '',
  date: '',
  override: '',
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

export default function GymLogsPage() {
  const { user, isAdmin, isSuperAdmin } = useAuth();
  const { theme } = useTheme();
  const { lockdownActive, verifyLockdownPin } = useLockdown();
  const shouldReduce = useReducedMotion();
  const isDark = theme === 'dark';
  const [searchParams, setSearchParams] = useSearchParams();

  const [clients, setClients] = useState([]);
  const [memberships, setMemberships] = useState([]);
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [approvingId, setApprovingId] = useState(null);
  const [bulkApproving, setBulkApproving] = useState(false);
  const [checkingOutId, setCheckingOutId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [restoringId, setRestoringId] = useState(null);

  const [changeRequests, setChangeRequests] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [resolvingId, setResolvingId] = useState(null);
  const [changeRequestModal, setChangeRequestModal] = useState({
    open: false,
    log: null,
    action: 'edit',
    proposed: {},
  });
  const [reasonModal, setReasonModal] = useState({ open: false, logId: null, payload: null });
  const [submittingRequest, setSubmittingRequest] = useState(false);

  const [deleteModal, setDeleteModal] = useState({ open: false, logId: null, memberName: '' });
  const [overrideModal, setOverrideModal] = useState({
    open: false,
    reason: '',
    error: '',
    context: 'create',
  });
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportApprovalScope, setExportApprovalScope] = useState('approved');
  const [exportDateScope, setExportDateScope] = useState('today');
  const [managerModal, setManagerModal] = useState(initialManagerModalState);
  const [pinGuard, setPinGuard] = useState(() => readManagerPinGuard());
  const [pinNowMs, setPinNowMs] = useState(() => Date.now());

  const [dailyPassMode, setDailyPassMode] = useState('walkin');
  const [timeFormat, setTimeFormat] = useState(() => {
    try {
      const stored = localStorage.getItem('mf_gym_logs_time_format');
      return stored === '12h' || stored === '24h' ? stored : '24h';
    } catch {
      return '24h';
    }
  });
  const [todayDateStr, setTodayDateStr] = useState(() => getManilaTodayStr());
  const [selectedDate, setSelectedDate] = useState(() => getManilaTodayStr());
  const [searchTerm, setSearchTerm] = useState('');
  const [subscriptionFilter, setSubscriptionFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('active');
  const [viewMode, setViewMode] = useState('table');
  const [pageSize, setPageSize] = useState(10);
  const [currentPage, setCurrentPage] = useState(1);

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

  const [form, setForm] = useState(buildInitialForm);
  const [formErrors, setFormErrors] = useState(initialFormErrors);

  const mountedRef = useRef(true);
  const todayRef = useRef(todayDateStr);
  const memberSelectRef = useRef(null);
  const walkinInputRef = useRef(null);
  const overrideInputRef = useRef(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const syncDayRollover = () => {
      const currentToday = getManilaTodayStr();
      if (currentToday === todayRef.current) return;
      const prevToday = todayRef.current;
      todayRef.current = currentToday;
      setTodayDateStr(currentToday);
      setSelectedDate((prevSelected) =>
        prevSelected === prevToday ? currentToday : prevSelected
      );
    };

    const intervalId = window.setInterval(syncDayRollover, 60000);
    document.addEventListener('visibilitychange', syncDayRollover);
    window.addEventListener('focus', syncDayRollover);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', syncDayRollover);
      window.removeEventListener('focus', syncDayRollover);
    };
  }, []);

  useEffect(() => {
    setForm((prev) => (prev.date === todayDateStr ? prev : { ...prev, date: todayDateStr }));
    setFormErrors((prev) => (prev.date ? { ...prev, date: '' } : prev));
  }, [todayDateStr]);

  useEffect(() => {
    setCurrentPage(1);
    setEditingId(null);
  }, [selectedDate]);

  const handleTimeFormatChange = (nextFormat) => {
    if (nextFormat !== '12h' && nextFormat !== '24h') return;
    setTimeFormat(nextFormat);
    try {
      localStorage.setItem('mf_gym_logs_time_format', nextFormat);
    } catch {
      // Ignore storage errors.
    }
  };

  const fetchLogs = useCallback(async ({ silent = false } = {}) => {
    if (silent) {
      setIsRefreshing(true);
    } else {
      setLoading(true);
    }
    try {
      const rows = await getGymLogs();
      if (!mountedRef.current) return;
      setLogs(rows);
    } catch {
      console.error('Failed to load gym logs');
      if (mountedRef.current) toast.error('Failed to load gym logs');
    } finally {
      if (mountedRef.current) {
        setLoading(false);
        setIsRefreshing(false);
      }
    }
  }, []);

  const fetchChangeRequests = useCallback(async () => {
    try {
      const rows = await getGymLogChangeRequests();
      if (!mountedRef.current) return;
      setChangeRequests(rows);
    } catch {
      console.error('Failed to load change requests');
      if (mountedRef.current) toast.error('Failed to load change requests');
    }
  }, []);

  const fetchAuditLogs = useCallback(async () => {
    if (!isSuperAdmin) return;
    try {
      const rows = await getGymLogAuditLogs(150);
      if (!mountedRef.current) return;
      setAuditLogs(rows);
    } catch {
      console.error('Failed to load audit logs');
      if (mountedRef.current) toast.error('Failed to load audit logs');
    }
  }, [isSuperAdmin]);

  const refreshAll = useCallback(async () => {
    await fetchLogs({ silent: true });
    await fetchChangeRequests();
    await fetchAuditLogs();
  }, [fetchLogs, fetchChangeRequests, fetchAuditLogs]);

  useEffect(() => {
    if (!user?.uid) {
      setLoading(false);
      return undefined;
    }
    let cancelled = false;

    const loadAll = async () => {
      setLoading(true);
      try {
        const [rows, clientsData, membershipsData, requestsData, auditData] = await Promise.all([
          getGymLogs(),
          getClients(user.uid),
          getMemberships(),
          getGymLogChangeRequests(),
          isSuperAdmin ? getGymLogAuditLogs(150) : Promise.resolve([]),
        ]);
        if (cancelled || !mountedRef.current) return;
        setLogs(rows);
        setClients(clientsData);
        setMemberships(membershipsData);
        setChangeRequests(requestsData);
        setAuditLogs(auditData);
      } catch {
        console.error('Failed to load clients or memberships');
        if (!cancelled && mountedRef.current) {
          toast.error('Failed to load attendance data');
        }
      } finally {
        if (!cancelled && mountedRef.current) {
          setLoading(false);
        }
      }
    };

    loadAll();
    return () => {
      cancelled = true;
    };
  }, [user?.uid, isSuperAdmin]);

  useEffect(() => {
    if (!lockdownActive) return;
    setEditingId(null);
    setDeleteModal({ open: false, logId: null, memberName: '' });
    setOverrideModal({ open: false, reason: '', error: '', context: 'create' });
    setExportModalOpen(false);
  }, [lockdownActive]);

  const closeManagerModal = useCallback(() => {
    setManagerModal(initialManagerModalState);
  }, []);

  useEffect(() => {
    if (!lockdownActive) {
      setManagerModal(initialManagerModalState);
    }
  }, [lockdownActive]);

  useEffect(() => {
    if (!managerModal.open) return undefined;

    const remaining = pinGuard.lockedUntilMs - Date.now();
    if (remaining <= 0) return undefined;

    const interval = setInterval(() => {
      const now = Date.now();
      setPinNowMs(now);
      if (now >= pinGuard.lockedUntilMs) {
        clearInterval(interval);
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [managerModal.open, pinGuard.lockedUntilMs]);

  const pinCooldownRemainingMs = Math.max(0, pinGuard.lockedUntilMs - pinNowMs);
  const pinCooldownActive = pinCooldownRemainingMs > 0;
  const pinCooldownSeconds = Math.ceil(pinCooldownRemainingMs / 1000);

  const closeOverrideModal = useCallback(() => {
    setOverrideModal({ open: false, reason: '', error: '', context: 'create' });
  }, []);

  const closeExportModal = useCallback(() => {
    if (downloading) return;
    setExportModalOpen(false);
  }, [downloading]);

  useModalBehavior(overrideModal.open, closeOverrideModal, false);
  useModalBehavior(exportModalOpen, closeExportModal, downloading);
  useModalBehavior(managerModal.open, closeManagerModal, managerModal.verifying);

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

  const handleCategorySwitch = (nextType) => {
    setForm((prev) => ({
      ...prev,
      subscriptionType: nextType,
      membershipOverride: false,
      membershipOverrideReason: '',
    }));
    setFormErrors(initialFormErrors);
  };

  const handleDailyPassModeSwitch = (mode) => {
    setDailyPassMode(mode);
    setForm((prev) => ({
      ...prev,
      clientId: mode === 'walkin' ? '' : prev.clientId,
      memberName: mode === 'walkin' ? '' : prev.memberName,
      membershipOverride: false,
      membershipOverrideReason: '',
    }));
    setFormErrors(initialFormErrors);
  };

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
      setFormErrors((prev) => ({ ...prev, member: '', override: '' }));
      return;
    }

    setForm((prev) => ({
      ...prev,
      clientId: client.id,
      memberName: client.name || '',
      membershipOverride: false,
      membershipOverrideReason: '',
    }));
    setFormErrors((prev) => ({ ...prev, member: '', override: '' }));
  };

  const handleChange = (key, value) => {
    if (key === 'date' && value !== todayDateStr) return;
    const nextVal =
      key === 'memberName'
        ? stripControlChars(value).slice(0, 80)
        : key === 'membershipOverrideReason'
          ? stripControlChars(value).slice(0, 200)
          : value;
    setForm((prev) => ({ ...prev, [key]: nextVal }));
    if (key === 'memberName') setFormErrors((prev) => ({ ...prev, member: '' }));
    if (key === 'date') setFormErrors((prev) => ({ ...prev, date: '' }));
    if (key === 'membershipOverrideReason') setFormErrors((prev) => ({ ...prev, override: '' }));
  };

  const handleQuickCheckOut = async (logToClose) => {
    if (!logToClose?.id || checkingOutId) return;
    if (logToClose.timeOut || logToClose.status === 'void') return;
    const nowTime = getCurrentTimeStr();
    setCheckingOutId(logToClose.id);
    try {
      await checkOutGymLog(logToClose.id, nowTime);
      setLogs((prev) =>
        prev.map((row) => (row.id === logToClose.id ? { ...row, timeOut: nowTime } : row))
      );
      toast.success(`Checked out ${formatOwnerDisplayName(logToClose.memberName)} at ${nowTime}`);
    } catch (err) {
      console.error('Failed to update check-out time');
      toast.error(gymLogErrorToast(err, 'Failed to update check-out time'));
    } finally {
      setCheckingOutId(null);
    }
  };

  const canQuickCheckOut = (logRow) => !logRow.timeOut && logRow.status !== 'void';

  const isWalkInDailyPass = form.subscriptionType === 'daily pass' && dailyPassMode === 'walkin';

  const handleAddLog = async (e) => {
    e.preventDefault();
    if (saving) return;

    const cleanedName = form.memberName.replace(/\s+/g, ' ').trim();
    const cleanedOverrideReason = form.membershipOverrideReason.replace(/\s+/g, ' ').trim();

    const nextErrors = { ...initialFormErrors };
    if (isWalkInDailyPass) {
      if (!cleanedName) {
        nextErrors.member = 'Enter a walk-in guest name.';
      } else if (cleanedName.length > 80) {
        nextErrors.member = 'Guest name must be 80 characters or fewer.';
      }
    } else if (!form.clientId) {
      nextErrors.member = 'Select a registered member.';
    }

    if (form.date !== todayDateStr) {
      nextErrors.date = 'New check-ins can only be logged for today.';
    } else if (!parseLocalDate(form.date)) {
      nextErrors.date = 'Select a valid check-in date.';
    }
    if (!isWalkInDailyPass && form.subscriptionType === 'monthly subscription' && !clientEligibility?.eligible) {
      if (!form.membershipOverride || !cleanedOverrideReason) {
        nextErrors.override = 'Active monthly plan required, or authorize an admin override with a reason.';
      }
    } else if (!isWalkInDailyPass && form.membershipOverride && !cleanedOverrideReason) {
      nextErrors.override = 'Enter a reason for the membership override.';
    }

    if (Object.values(nextErrors).some(Boolean)) {
      setFormErrors(nextErrors);
      if (nextErrors.member) {
        if (isWalkInDailyPass) walkinInputRef.current?.focus();
        else memberSelectRef.current?.focus();
      } else if (nextErrors.date) document.getElementById('checkin-date')?.focus();
      else if (nextErrors.override) overrideInputRef.current?.focus();
      return;
    }

    const payload = isWalkInDailyPass
      ? {
          clientId: null,
          memberName: cleanedName,
          subscriptionType: 'daily pass',
          date: form.date,
          timeIn: form.timeIn || getCurrentTimeStr(),
          timeOut: form.timeOut || null,
          approved: false,
          membershipOverride: false,
          membershipOverrideReason: '',
        }
      : {
          clientId: form.clientId,
          memberName: cleanedName,
          subscriptionType: form.subscriptionType,
          date: form.date,
          timeIn: form.timeIn || getCurrentTimeStr(),
          timeOut: form.timeOut || null,
          approved: false,
          membershipOverride: form.membershipOverride,
          membershipOverrideReason: cleanedOverrideReason,
        };

    setFormErrors(initialFormErrors);
    setSaving(true);
    try {
      await createGymLog(payload);
      toast.success(`Check-in recorded for ${formatOwnerDisplayName(payload.memberName)}`);
      setForm((prev) => ({
        ...buildInitialForm(),
        subscriptionType: prev.subscriptionType,
        date: todayDateStr,
      }));
      if (selectedDate !== todayDateStr) setSelectedDate(todayDateStr);
      await fetchLogs({ silent: true });
    } catch (err) {
      console.error('Failed to record check-in');
      const knownMessages = {
        'duplicate-open-check-in': 'This member already has an open check-in for this date.',
        'archived-client': 'Archived members cannot receive new attendance records.',
        'membership-ineligible': 'This member does not have an active membership for the selected date.',
        'client-not-found': 'The selected member no longer exists.',
        'missing-member-name': 'Enter a walk-in guest name before recording attendance.',
      };
      toast.error(knownMessages[err?.code] || gymLogErrorToast(err, 'Failed to record check-in'));
    } finally {
      setSaving(false);
    }
  };

  const performApprovalToggle = async (log) => {
    if (approvingId || bulkApproving) return;
    setApprovingId(log.id);
    try {
      const nextApproved = !log.approved;
      const options = isSuperAdmin
        ? { isSuperAdmin: true, reason: SUPERADMIN_DEFAULT_REASON }
        : { isSuperAdmin: false };
      await setGymLogApproval(log.id, nextApproved, options);
      setLogs((prev) =>
        prev.map((row) => (row.id === log.id ? { ...row, approved: nextApproved } : row))
      );
      toast.success(!log.approved ? 'Log entry approved' : 'Approval removed');
    } catch (err) {
      console.error('Failed to update approval status');
      toast.error(gymLogErrorToast(err, 'Failed to update approval status'));
    } finally {
      setApprovingId(null);
    }
  };

  const handleApprovalToggle = (log) => {
    if (approvingId || bulkApproving) return;
    if (!log?.id) return;
    if (!isSuperAdmin && log.date !== todayDateStr) return;

    if (lockdownActive) {
      setPinNowMs(Date.now());
      setManagerModal({
        open: true,
        log,
        pin: '',
        showPin: false,
        error: '',
        verifying: false,
      });
      return;
    }

    performApprovalToggle(log);
  };

  const isApprovalLocked = (logRow) => !isSuperAdmin && logRow.date !== todayDateStr;

  const handleManagerPinChange = (value) => {
    const digits = String(value || '').replace(/\D/g, '').slice(0, 6);
    setManagerModal((prev) => ({ ...prev, pin: digits, error: '' }));
  };

  const handleManagerPinCancel = () => {
    if (managerModal.verifying) return;
    setManagerModal(initialManagerModalState);
  };

  const handleManagerApprove = async (event) => {
    event.preventDefault();
    if (!managerModal.open || !managerModal.log || managerModal.verifying) return;

    const currentGuard = readManagerPinGuard();
    const now = Date.now();
    setPinNowMs(now);

    if (currentGuard.lockedUntilMs > now) {
      const remainingSeconds = Math.ceil((currentGuard.lockedUntilMs - now) / 1000);
      setManagerModal((prev) => ({
        ...prev,
        error: `Too many incorrect attempts. Try again in ${remainingSeconds}s.`,
      }));
      return;
    }

    if (!/^\d{6}$/.test(managerModal.pin)) {
      setManagerModal((prev) => ({ ...prev, error: 'Enter the 6-digit manager PIN.' }));
      return;
    }

    setManagerModal((prev) => ({ ...prev, verifying: true, error: '' }));

    let isValid = false;
    try {
      isValid = Boolean(await verifyLockdownPin(managerModal.pin));
    } catch {
      isValid = false;
    }

    if (!isValid) {
      const failedCount = currentGuard.lockedUntilMs > now ? currentGuard.count : currentGuard.count + 1;
      const nextLockedUntilMs =
        failedCount >= MANAGER_PIN_MAX_ATTEMPTS ? now + MANAGER_PIN_COOLDOWN_MS : 0;
      const nextGuard = {
        count: nextLockedUntilMs ? 0 : failedCount,
        lockedUntilMs: nextLockedUntilMs,
      };
      writeManagerPinGuard(nextGuard);
      setPinGuard(nextGuard);
      setPinNowMs(now);

      const errorMessage = nextLockedUntilMs
        ? ''
        : `Incorrect manager PIN. ${MANAGER_PIN_MAX_ATTEMPTS - failedCount} attempt${
            MANAGER_PIN_MAX_ATTEMPTS - failedCount === 1 ? '' : 's'
          } remaining.`;

      setManagerModal((prev) => ({
        ...prev,
        pin: '',
        verifying: false,
        error: errorMessage,
      }));
      return;
    }

    const resetGuard = { count: 0, lockedUntilMs: 0 };
    writeManagerPinGuard(resetGuard);
    setPinGuard(resetGuard);

    const targetLog = managerModal.log;
    setManagerModal(initialManagerModalState);
    await performApprovalToggle(targetLog);
  };

  const handleDeleteClick = (log) => {
    if (!isSuperAdmin) {
      openChangeRequestModal(log, 'void');
      return;
    }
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
    if (!deleteModal.logId || deletingId) return;

    const logId = deleteModal.logId;
    setDeletingId(logId);
    try {
      await voidGymLog(logId, { isSuperAdmin: true, reason: SUPERADMIN_DEFAULT_REASON });
      setLogs((prev) =>
        prev.map((row) =>
          row.id === logId ? { ...row, status: 'void', voidedAt: new Date().toISOString() } : row
        )
      );

      if (editingId === logId) {
        setEditingId(null);
      }

      setDeleteModal({ open: false, logId: null, memberName: '' });
      toast.success('Log entry voided');
    } catch (err) {
      console.error('Failed to void gym log');
      toast.error(gymLogErrorToast(err, 'Failed to void gym log'));
    } finally {
      setDeletingId(null);
    }
  };

  const handleRestoreLog = async (log) => {
    if (!log?.id || restoringId) return;
    if (!isSuperAdmin) {
      openChangeRequestModal(log, 'restore');
      return;
    }
    setRestoringId(log.id);
    try {
      await restoreGymLog(log.id, { isSuperAdmin: true, reason: SUPERADMIN_DEFAULT_REASON });
      setLogs((prev) =>
        prev.map((row) =>
          row.id === log.id ? { ...row, status: 'active', voidedAt: null } : row
        )
      );
      toast.success('Log entry restored');
    } catch (err) {
      console.error('Failed to restore gym log');
      toast.error(
        err?.code === 'duplicate-open-check-in'
          ? 'Cannot restore: this member already has an open check-in on that date.'
          : gymLogErrorToast(err, 'Failed to restore gym log')
      );
    } finally {
      setRestoringId(null);
    }
  };

  const handleEditStart = (log) => {
    setEditingId(log.id);
    setEditForm({
      memberName: log.memberName || '',
      subscriptionType: log.subscriptionType || 'daily pass',
      date: log.date || getManilaTodayStr(),
      timeIn: log.timeIn || '',
      timeOut: log.timeOut || '',
      membershipOverride: !!log.membershipOverride,
      membershipOverrideReason: log.membershipOverrideReason || '',
    });
  };

  const handleEditChange = (key, value) => {
    const nextVal =
      key === 'membershipOverrideReason' ? stripControlChars(value).slice(0, 200) : value;
    setEditForm((prev) => ({ ...prev, [key]: nextVal }));
  };

  const handleEditSubscriptionChange = (e, log) => {
    const next = e.target.value;
    if (
      !isSuperAdmin &&
      log &&
      isDailyPass(log.subscriptionType) &&
      next === 'monthly subscription'
    ) {
      openChangeRequestModal(log, 'edit', { subscriptionType: 'monthly subscription' });
      return;
    }
    handleEditChange('subscriptionType', next);
  };

  const openChangeRequestModal = (log, action, proposed = {}) => {
    setChangeRequestModal({ open: true, log, action, proposed });
  };

  const closeChangeRequestModal = () => {
    setChangeRequestModal({ open: false, log: null, action: 'edit', proposed: {} });
  };

  const handleEditCancel = () => {
    if (updating) return;
    setEditingId(null);
  };

  const handleEditSave = async (logId) => {
    if (updating) return;
    const editingRow = logs.find((row) => row.id === logId) || null;

    const cleanedOverrideReason = editForm.membershipOverrideReason.replace(/\s+/g, ' ').trim();
    const payload = {
      subscriptionType: editForm.subscriptionType,
      date: editForm.date,
      timeIn: editForm.timeIn || null,
      timeOut: editForm.timeOut || null,
      membershipOverride: editForm.membershipOverride,
      membershipOverrideReason: cleanedOverrideReason,
    };

    if (!payload.subscriptionType) return toast.error('Membership category is required');
    if (!parseLocalDate(payload.date)) return toast.error('Valid date is required');

    if (!isSuperAdmin) {
      if (editingRow?.timeOut && !payload.timeOut) {
        return toast.error(GYM_LOG_ERROR_TOASTS['timeout-clear-blocked']);
      }
      const currentSub = String(editingRow?.subscriptionType || '').toLowerCase();
      const nextSub = String(payload.subscriptionType || '').toLowerCase();
      if (currentSub === 'daily pass' && nextSub === 'monthly subscription') {
        return toast.error(GYM_LOG_ERROR_TOASTS['cash-downgrade-blocked']);
      }
      if (payload.date !== editingRow?.date) {
        return toast.error('Date changes require a change request.');
      }
    }

    if (payload.subscriptionType === 'monthly subscription' && !editEligibility?.eligible) {
      if (!payload.membershipOverride || !cleanedOverrideReason) {
        return toast.error('No active monthly membership on that date. Authorize an override with a reason.');
      }
    }

    if (payload.membershipOverride && !cleanedOverrideReason) {
      return toast.error('Enter a reason for the membership override');
    }

    if (!isSuperAdmin) {
      setReasonModal({ open: true, logId, payload });
      return;
    }

    setUpdating(true);
    try {
      await updateGymLog(logId, payload, { isSuperAdmin: true, reason: SUPERADMIN_DEFAULT_REASON });
      setLogs((prev) => prev.map((row) => (row.id === logId ? { ...row, ...payload } : row)));
      toast.success('Log entry updated');
      setEditingId(null);
    } catch (err) {
      console.error('Failed to update gym log');
      const knownMessages = {
        'membership-ineligible': 'No active monthly membership on that date. Authorize an override with a reason.',
        'duplicate-open-check-in': 'This member already has another open check-in for that date.',
        'immutable-attendance-member': 'Attendance member name cannot be changed after check-in.',
        'immutable-attendance-client': 'Attendance member cannot be changed after check-in.',
      };
      toast.error(knownMessages[err?.code] || gymLogErrorToast(err, 'Failed to update gym log'));
    } finally {
      setUpdating(false);
    }
  };

  const handleReasonSubmit = async (reasonText) => {
    const { logId, payload } = reasonModal;
    if (!logId || !payload || updating) return;
    if (editingId !== logId) {
      setReasonModal({ open: false, logId: null, payload: null });
      return;
    }
    setReasonModal({ open: false, logId: null, payload: null });
    setUpdating(true);
    try {
      await updateGymLog(logId, payload, { reason: reasonText, isSuperAdmin: false });
      setLogs((prev) => prev.map((row) => (row.id === logId ? { ...row, ...payload } : row)));
      toast.success('Log entry updated');
      setEditingId(null);
    } catch (err) {
      console.error('Failed to update gym log');
      const knownMessages = {
        'membership-ineligible': 'No active monthly membership on that date. Authorize an override with a reason.',
        'duplicate-open-check-in': 'This member already has another open check-in for that date.',
        'immutable-attendance-member': 'Attendance member name cannot be changed after check-in.',
        'immutable-attendance-client': 'Attendance member cannot be changed after check-in.',
      };
      toast.error(knownMessages[err?.code] || gymLogErrorToast(err, 'Failed to update gym log'));
    } finally {
      setUpdating(false);
    }
  };

  const handleSubmitChangeRequest = async (data) => {
    const target = changeRequestModal.log;
    if (!target?.id || submittingRequest) return;
    setSubmittingRequest(true);
    try {
      await createGymLogChangeRequest({
        log: target,
        action: data.action,
        proposed: data.proposed || {},
        reason: data.reason,
      });
      toast.success('Change request submitted — the owner will review it.');
      closeChangeRequestModal();
      await fetchChangeRequests();
    } catch (err) {
      console.error('Failed to submit change request');
      toast.error(gymLogErrorToast(err, 'Failed to submit change request'));
    } finally {
      setSubmittingRequest(false);
    }
  };

  const handleResolveRequest = async (requestId, { decision, reviewNote }) => {
    setResolvingId(requestId);
    try {
      await resolveGymLogChangeRequest(requestId, { decision, reviewNote });
      toast.success(
        decision === 'approve' ? 'Change request approved and applied.' : 'Change request rejected.'
      );
      await refreshAll();
    } catch (err) {
      console.error('Failed to resolve change request');
      toast.error(gymLogErrorToast(err, 'Failed to resolve change request'));
    } finally {
      setResolvingId(null);
    }
  };

  const handleOverrideConfirm = () => {
    const reason = stripControlChars(overrideModal.reason).replace(/\s+/g, ' ').trim().slice(0, 200);
    if (!reason) {
      setOverrideModal((prev) => ({ ...prev, error: 'Override reason is required.' }));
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
      setFormErrors((prev) => ({ ...prev, override: '' }));
    }
    setOverrideModal({ open: false, reason: '', error: '', context: 'create' });
  };

  const isViewingToday = selectedDate === todayDateStr;

  const rawTab = searchParams.get('tab');
  const activeTab = useMemo(() => {
    if (rawTab === 'requests') return 'requests';
    if (rawTab === 'audit' && isSuperAdmin) return 'audit';
    return 'attendance';
  }, [rawTab, isSuperAdmin]);

  const pendingRequestCount = useMemo(() => {
    const pending = changeRequests.filter((req) => req.status === 'pending');
    if (isSuperAdmin) return pending.length;
    return pending.filter((req) => req.requestedByUid === user?.uid).length;
  }, [changeRequests, isSuperAdmin, user?.uid]);

  const myRequests = useMemo(() => {
    if (!user?.uid) return changeRequests;
    return changeRequests.filter((req) => req.requestedByUid === user?.uid);
  }, [changeRequests, user?.uid]);

  const pendingRequestByLogId = useMemo(() => {
    const map = new Map();
    changeRequests.forEach((req) => {
      if (req.status === 'pending' && req.logId) map.set(req.logId, req);
    });
    return map;
  }, [changeRequests]);

  const hasPendingRequest = (logId) => pendingRequestByLogId.has(logId);

  const logsForSelectedDate = useMemo(
    () => logs.filter((l) => l.date === selectedDate),
    [logs, selectedDate]
  );

  const statusCounts = useMemo(() => {
    const counts = {
      active: 0,
      present: 0,
      completed: 0,
      pending: 0,
      approved: 0,
      voided: 0,
    };
    logsForSelectedDate.forEach((log) => {
      if (log.status === 'void') {
        counts.voided += 1;
        return;
      }
      counts.active += 1;
      if (log.timeIn && !log.timeOut) counts.present += 1;
      if (log.timeOut) counts.completed += 1;
      if (log.approved) counts.approved += 1;
      else counts.pending += 1;
    });
    return counts;
  }, [logsForSelectedDate]);

  const otherDaysPendingCount = useMemo(
    () =>
      logs.filter(
        (l) => l.status !== 'void' && !l.approved && l.date !== selectedDate
      ).length,
    [logs, selectedDate]
  );

  const kpiStats = useMemo(() => {
    const activeForDate = logsForSelectedDate.filter((l) => l.status !== 'void');
    const currentlyInGym = activeForDate.filter((l) => l.timeIn && !l.timeOut).length;
    const totalForDate = activeForDate.length;
    const pendingApproval = statusCounts.pending;
    const dailyPassRevenue = activeForDate
      .filter((l) => isDailyPass(l.subscriptionType))
      .reduce((sum) => sum + ENTRY_COST, 0);

    return { currentlyInGym, totalForDate, pendingApproval, dailyPassRevenue };
  }, [logsForSelectedDate, statusCounts.pending]);

  const filteredLogs = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return logsForSelectedDate.filter((log) => {
      const subscriptionType = (log.subscriptionType || '').toLowerCase();
      const memberName = (log.memberName || '').toLowerCase();
      const date = (log.date || '').toLowerCase();
      const timeIn = (log.timeIn || '').toLowerCase();
      const timeOut = (log.timeOut || '').toLowerCase();
      const isApproved = !!log.approved;
      const isVoid = log.status === 'void';
      const isOpen = !isVoid && log.timeIn && !log.timeOut;
      const isCompleted = !isVoid && Boolean(log.timeOut);

      const matchesSubscription =
        subscriptionFilter === 'all' || subscriptionType === subscriptionFilter;
      if (!matchesSubscription) return false;

      if (statusFilter === 'active' && isVoid) return false;
      if (statusFilter === 'present' && !isOpen) return false;
      if (statusFilter === 'completed' && !isCompleted) return false;
      if (statusFilter === 'pending' && (isApproved || isVoid)) return false;
      if (statusFilter === 'approved' && (!isApproved || isVoid)) return false;
      if (statusFilter === 'voided' && !isVoid) return false;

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
  }, [logsForSelectedDate, searchTerm, subscriptionFilter, statusFilter]);

  const visiblePendingLogs = useMemo(
    () =>
      filteredLogs.filter(
        (log) =>
          log.status !== 'void' && !log.approved && (isSuperAdmin || log.date === todayDateStr)
      ),
    [filteredLogs, isSuperAdmin, todayDateStr]
  );

  const handleBulkApproveVisible = async () => {
    if (bulkApproving || !visiblePendingLogs.length || lockdownActive) return;
    setBulkApproving(true);
    try {
      const results = await Promise.allSettled(
        visiblePendingLogs.map((log) =>
          setGymLogApproval(
            log.id,
            true,
            isSuperAdmin
              ? { isSuperAdmin: true, reason: SUPERADMIN_DEFAULT_REASON }
              : { isSuperAdmin: false }
          )
        )
      );
      const succeededIds = new Set();
      let failCount = 0;
      results.forEach((res, idx) => {
        if (res.status === 'fulfilled') {
          succeededIds.add(visiblePendingLogs[idx].id);
        } else {
          failCount += 1;
        }
      });

      if (succeededIds.size > 0) {
        setLogs((prev) =>
          prev.map((row) => (succeededIds.has(row.id) ? { ...row, approved: true } : row))
        );
      }

      if (failCount === 0) {
        toast.success(`Approved ${succeededIds.size} attendance ${succeededIds.size === 1 ? 'log' : 'logs'}`);
      } else if (succeededIds.size > 0) {
        toast.error(`Approved ${succeededIds.size} logs; ${failCount} failed`);
      } else {
        toast.error('Failed to update approval status');
      }
    } catch (err) {
      console.error('Failed to update approval status');
      toast.error(gymLogErrorToast(err, 'Failed to update approval status'));
    } finally {
      setBulkApproving(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(filteredLogs.length / pageSize));
  useEffect(() => {
    if (currentPage > totalPages) setCurrentPage(totalPages);
  }, [currentPage, totalPages]);

  const paginatedLogs = useMemo(
    () => filteredLogs.slice((currentPage - 1) * pageSize, currentPage * pageSize),
    [filteredLogs, currentPage, pageSize]
  );

  const exportReportRows = useMemo(() => {
    let base;
    if (exportDateScope === 'today') {
      base = logs.filter((l) => l.status !== 'void' && l.date === selectedDate);
    } else if (exportDateScope === 'filtered') {
      base = filteredLogs.filter((l) => l.status !== 'void');
    } else {
      base = logs.filter((l) => l.status !== 'void');
    }

    if (exportApprovalScope === 'approved') {
      return base.filter((l) => !!l.approved);
    }
    return base;
  }, [logs, filteredLogs, exportDateScope, exportApprovalScope, selectedDate]);

  const exportSummary = useMemo(() => {
    const approvedCount = exportReportRows.filter((l) => !!l.approved).length;
    const pendingCount = exportReportRows.length - approvedCount;
    const dailyPassCount = exportReportRows.filter((l) => isDailyPass(l.subscriptionType)).length;
    const revenue = dailyPassCount * ENTRY_COST;
    return {
      total: exportReportRows.length,
      approvedCount,
      pendingCount,
      dailyPassCount,
      revenue,
    };
  }, [exportReportRows]);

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
    if (downloading || !exportReportRows.length) return;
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

      const approvalLabel = exportApprovalScope === 'approved' ? 'Approved Only' : 'All Active Logs';
      const dateLabel =
        exportDateScope === 'today'
          ? `${isViewingToday ? 'Today' : formatDisplayDate(selectedDate)} (${selectedDate})`
          : exportDateScope === 'filtered'
            ? 'Current Filtered View'
            : 'All Active Dates';

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(22);
      pdf.setTextColor(220, 38, 38);
      pdf.text('Muscle Factory', 110, 56);

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(11);
      pdf.setTextColor(71, 85, 105);
      pdf.text('Official gym attendance and front-desk log report.', 110, 74);
      pdf.text(`Scope: ${approvalLabel} | Date: ${dateLabel}`, 110, 90);
      pdf.text(`Generated on ${new Date().toLocaleString()}`, 110, 104);

      pdf.setDrawColor(226, 232, 240);
      pdf.line(40, 118, 555, 118);

      const bodyRows = exportReportRows.map((log, index) => [
        `${index + 1}`,
        log.memberName || '—',
        getSubscriptionLabel(log.subscriptionType),
        log.date || '—',
        log.timeIn || '—',
        log.timeOut || '—',
        log.approved ? 'Approved' : 'Pending',
        isDailyPass(log.subscriptionType) ? `PHP ${ENTRY_COST.toFixed(2)}` : 'PHP 0.00',
      ]);

      autoTable(pdf, {
        startY: 132,
        head: [['#', 'Member Name', 'Category', 'Date', 'Time In', 'Time Out', 'Approval', 'Entry Cost']],
        body: bodyRows,
        margin: { left: 40, right: 40 },
        styles: { fontSize: 9, cellPadding: 6, textColor: [15, 23, 42] },
        headStyles: { fillColor: [254, 242, 242], textColor: [185, 28, 28] },
        alternateRowStyles: { fillColor: [248, 250, 252] },
      });

      const totalY = (pdf.lastAutoTable?.finalY || 160) + 24;

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(10);
      pdf.setTextColor(71, 85, 105);
      pdf.text(
        `Records: ${exportSummary.total}   |   Approved: ${exportSummary.approvedCount}   |   Pending: ${exportSummary.pendingCount}   |   Daily Passes: ${exportSummary.dailyPassCount}`,
        40,
        totalY
      );

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(12);
      pdf.setTextColor(220, 38, 38);
      pdf.text(`Total Daily Pass Revenue: PHP ${exportSummary.revenue.toFixed(2)}`, 40, totalY + 18);

      pdf.save(`muscle-factory-attendance-${selectedDate}.pdf`);
      toast.success('Attendance PDF report downloaded');
      setExportModalOpen(false);
    } catch {
      console.error('Failed to export attendance PDF');
      toast.error('Failed to export attendance PDF');
    } finally {
      setDownloading(false);
    }
  };

  const statusBadge = (isVoid, isOpen) => {
    if (isVoid) {
      return (
        <span
          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${
            isDark
              ? 'bg-surface-muted text-text-muted border border-border-subtle'
              : 'bg-surface-muted text-text-secondary border border-border-subtle'
          }`}
        >
          Voided
        </span>
      );
    }
    if (isOpen) {
      return (
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
            isDark
              ? 'bg-[rgba(16,185,129,0.16)] text-emerald-400 border border-emerald-500/25'
              : 'bg-[rgba(16,185,129,0.14)] text-emerald-700 border border-emerald-500/20'
          }`}
        >
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" aria-hidden="true" />
          In Gym
        </span>
      );
    }
    return (
      <span className="inline-flex items-center rounded-full bg-surface-muted border border-border-subtle px-2.5 py-0.5 text-xs font-semibold text-text-secondary">
        Completed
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

  return (
    <div className="space-y-8">
      {/* Page Header */}
      <Motion.div {...fadeIn(0)}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-accent">
              <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
              ADMINISTRATION · FRONT DESK
            </p>
            <h1 className="mt-1 text-2xl font-bold text-text-primary flex flex-wrap items-center gap-2.5">
              <Dumbbell size={22} className="text-accent" aria-hidden="true" />
              Front-Desk Attendance
              {lockdownActive && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-red-500/30 bg-accent-subtle px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.1em] text-accent">
                  <Lock size={12} aria-hidden="true" />
                  Lockdown Active
                </span>
              )}
            </h1>
            <p className="mt-1 text-sm text-text-secondary">
              Log walk-in daily passes, verify monthly check-ins, approve logs, and export owner reports.
            </p>
            {isAdmin && !isSuperAdmin ? (
              <span className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-[rgba(245,158,11,0.1)] px-2.5 py-1 text-[11px] font-semibold tracking-wide text-amber-600">
                Manager Mode · Past dates locked
              </span>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-stretch rounded-xl border border-border-subtle bg-surface shadow-sm">
              <button
                type="button"
                onClick={() => setSelectedDate((prev) => shiftLocalDateStr(prev, -1))}
                aria-label="Previous day"
                title="Previous day"
                className="inline-flex items-center justify-center rounded-l-xl px-2 py-1.5 text-text-secondary transition-colors hover:bg-surface-muted hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <ChevronLeft size={16} aria-hidden="true" />
              </button>
              <DatePicker
                value={selectedDate}
                maxDate={todayDateStr}
                ariaLabel="Select attendance date"
                onChange={(next) =>
                  setSelectedDate(next > todayDateStr ? todayDateStr : next)
                }
                className="min-w-[9.5rem] sm:min-w-[10.5rem]"
                triggerClassName="w-full border-x border-border-subtle bg-surface px-2.5 py-1.5 text-xs font-medium tabular-nums text-text-primary transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                triggerContentClassName="justify-center"
                triggerDateFormat="numeric"
              />
              <button
                type="button"
                onClick={() =>
                  setSelectedDate((prev) => {
                    const next = shiftLocalDateStr(prev, 1);
                    return next > todayDateStr ? todayDateStr : next;
                  })
                }
                disabled={isViewingToday}
                aria-label="Next day"
                title="Next day"
                className="inline-flex items-center justify-center rounded-r-xl px-2 py-1.5 text-text-secondary transition-colors hover:bg-surface-muted hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            </div>

            {!isViewingToday && (
              <button
                type="button"
                onClick={() => setSelectedDate(todayDateStr)}
                className="inline-flex items-center rounded-lg border border-border-default bg-surface px-2.5 py-1.5 text-xs font-semibold text-text-secondary transition-colors hover:border-accent hover:text-accent"
              >
                Back to Today
              </button>
            )}

            <button
              type="button"
              onClick={refreshAll}
              disabled={isRefreshing || loading}
              aria-label="Refresh attendance logs"
              title="Refresh attendance logs"
              className="inline-flex items-center justify-center rounded-xl border border-border-default bg-surface p-2.5 text-text-secondary transition-colors hover:border-accent hover:text-accent disabled:opacity-50"
            >
              <RefreshCw size={16} className={isRefreshing ? 'animate-spin' : ''} aria-hidden="true" />
            </button>

            {!lockdownActive && (
              <button
                type="button"
                onClick={() => setExportModalOpen(true)}
                className="inline-flex items-center gap-2 rounded-xl border border-border-default bg-surface px-4 py-2.5 text-sm font-semibold text-text-primary transition-colors hover:border-accent hover:text-accent"
              >
                <Download size={16} aria-hidden="true" />
                <span>Export Attendance PDF</span>
              </button>
            )}
          </div>
        </div>
      </Motion.div>

      {/* Role Tab Strip */}
      <Motion.div {...fadeIn(0.02)}>
        <div className="inline-flex flex-wrap rounded-xl border border-border-subtle bg-surface-muted p-1">
          <button
            type="button"
            aria-pressed={activeTab === 'attendance'}
            onClick={() => setSearchParams({ tab: 'attendance' }, { replace: true })}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              activeTab === 'attendance' ? 'bg-red-600 text-white shadow-sm' : 'text-text-secondary hover:text-text-primary'
            }`}
          >
            Attendance
          </button>
          <button
            type="button"
            aria-pressed={activeTab === 'requests'}
            onClick={() => setSearchParams({ tab: 'requests' }, { replace: true })}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              activeTab === 'requests'
                ? 'bg-red-600 text-white shadow-sm'
                : 'text-text-secondary hover:text-text-primary'
            }`}
          >
            {isSuperAdmin ? 'Change Requests' : 'My Requests'}
            <span
              className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[10px] font-bold tabular-nums ${
                activeTab === 'requests'
                  ? 'bg-white text-red-600'
                  : pendingRequestCount > 0
                    ? 'bg-amber-500 text-white'
                    : 'bg-surface-muted text-text-muted border border-border-subtle'
              }`}
            >
              {pendingRequestCount}
            </span>
          </button>
          {isSuperAdmin ? (
            <button
              type="button"
              aria-pressed={activeTab === 'audit'}
              onClick={() => setSearchParams({ tab: 'audit' }, { replace: true })}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                activeTab === 'audit' ? 'bg-red-600 text-white shadow-sm' : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              Audit Log
            </button>
          ) : null}
        </div>
      </Motion.div>

      {activeTab !== 'attendance' ? (
        <Motion.div {...fadeIn(0.04)}>
          <section className="rounded-2xl bg-surface border border-border-subtle p-5 sm:p-6 shadow-sm space-y-4">
            <OwnerAuditPanel
              view={activeTab === 'audit' ? 'audit' : 'requests'}
              requests={isSuperAdmin ? changeRequests : myRequests}
              auditLogs={auditLogs}
              logs={logs}
              isSuperAdmin={isSuperAdmin}
              timeFormat={timeFormat}
              onResolve={handleResolveRequest}
              resolvingId={resolvingId}
              emptyRequestsLabel={
                isSuperAdmin
                  ? 'No change requests yet.'
                  : 'You have not filed any change requests yet.'
              }
            />
          </section>
        </Motion.div>
      ) : null}

      {/* KPI Strip */}
      <Motion.div {...fadeIn(0.04)} className={activeTab !== 'attendance' ? 'hidden' : ''}>
        <div
          className={`grid grid-cols-1 gap-4 ${
            lockdownActive ? 'sm:grid-cols-3' : 'sm:grid-cols-2 xl:grid-cols-4'
          }`}
        >
          <div className="relative overflow-hidden rounded-2xl bg-surface border border-border-subtle p-5 shadow-sm">
            <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-red-600" />
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted">
                {isViewingToday ? 'Currently On Floor' : 'Unclosed Entries'}
              </p>
              <span className="relative flex h-2.5 w-2.5" aria-hidden="true">
                {isViewingToday && kpiStats.currentlyInGym > 0 && (
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                )}
                <span className={`relative inline-flex rounded-full h-2.5 w-2.5 ${kpiStats.currentlyInGym > 0 ? 'bg-emerald-500' : 'bg-text-muted/40'}`} />
              </span>
            </div>
            <p className="mt-1 text-2xl font-black tabular-nums text-text-primary">{kpiStats.currentlyInGym}</p>
            <p className={`mt-0.5 text-xs text-text-muted ${isViewingToday ? '' : 'tabular-nums'}`}>
              {isViewingToday
                ? 'Active check-ins today'
                : `No time-out on ${formatDisplayDate(selectedDate)}`}
            </p>
          </div>

          <div className="rounded-2xl bg-surface border border-border-subtle p-5 shadow-sm">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted flex items-center gap-1.5">
              <Clock size={14} aria-hidden="true" />
              {isViewingToday ? 'Total Today' : 'Total Logged'}
            </p>
            <p className="mt-1 text-2xl font-black tabular-nums text-text-primary">{kpiStats.totalForDate}</p>
            <p className={`mt-0.5 text-xs text-text-muted ${isViewingToday ? '' : 'tabular-nums'}`}>
              {isViewingToday
                ? 'Arrivals logged'
                : `On ${formatDisplayDate(selectedDate)}`}
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setStatusFilter(statusFilter === 'pending' ? 'active' : 'pending');
              setCurrentPage(1);
            }}
            className="text-left rounded-2xl bg-surface border border-border-subtle p-5 shadow-sm transition-colors hover:border-border-default"
          >
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-amber-500" aria-hidden="true" />
              Pending Approval
            </p>
            <p className="mt-1 text-2xl font-black tabular-nums text-text-primary">{kpiStats.pendingApproval}</p>
            <p className="mt-0.5 text-xs text-text-muted">
              {kpiStats.pendingApproval > 0 ? 'Ready to review' : 'All approved'}
            </p>
            {otherDaysPendingCount > 0 && (
              <p className="mt-0.5 text-[11px] text-text-muted tabular-nums">
                {otherDaysPendingCount} pending on other dates
              </p>
            )}
          </button>

          {!lockdownActive && (
            <div className="rounded-2xl bg-surface border border-border-subtle p-5 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted">
                  Daily Pass Revenue
                </p>
                <span className="rounded-full border border-border-subtle bg-surface-muted px-2 py-0.5 text-[11px] font-semibold tabular-nums text-text-secondary">
                  ₱{ENTRY_COST}/pass
                </span>
              </div>
              <p className="mt-1 text-2xl font-black tabular-nums text-accent">
                ₱{kpiStats.dailyPassRevenue.toFixed(2)}
              </p>
              <p className={`mt-0.5 text-xs text-text-muted ${isViewingToday ? '' : 'tabular-nums'}`}>
                {isViewingToday
                  ? 'Collected today'
                  : `Collected on ${formatDisplayDate(selectedDate)}`}
              </p>
            </div>
          )}
        </div>
      </Motion.div>

      {/* Dual-Mode Check-In Card */}
      <Motion.div {...fadeIn(0.08)} className={activeTab !== 'attendance' ? 'hidden' : ''}>
        <section className="rounded-2xl bg-surface border border-border-subtle p-5 sm:p-6 shadow-sm space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle pb-3.5">
            <div className="flex items-center gap-2">
              <Plus size={18} className="text-accent" aria-hidden="true" />
              <h2 className="text-base font-bold text-text-primary">Record Member Check-in</h2>
            </div>
            <span className="inline-flex items-center rounded-full border border-border-subtle bg-surface-muted px-3 py-1 text-xs font-medium text-text-secondary tabular-nums">
              {form.subscriptionType === 'daily pass' ? `Walk-in ready · ₱${ENTRY_COST}` : 'Verifies active plan'}
            </span>
          </div>

          <form noValidate onSubmit={handleAddLog} className="space-y-5">
            {/* Step A: Category Segmented Cards FIRST */}
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted mb-2">
                1. Membership Category <span className="text-danger" aria-hidden="true">*</span>
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  aria-pressed={form.subscriptionType === 'daily pass'}
                  onClick={() => handleCategorySwitch('daily pass')}
                  className={`flex items-center justify-between rounded-xl border p-3.5 text-left transition-colors ${
                    form.subscriptionType === 'daily pass'
                      ? 'border-red-500/60 bg-accent-subtle text-text-primary'
                      : 'border-border-subtle bg-surface-muted/50 text-text-secondary hover:border-border-default'
                  }`}
                >
                  <div>
                    <p className="text-sm font-bold">Daily Pass</p>
                    <p className="text-xs text-text-muted tabular-nums">₱{ENTRY_COST} / session</p>
                  </div>
                  {form.subscriptionType === 'daily pass' && (
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-red-600 text-white" aria-hidden="true">
                      <Check size={12} />
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  aria-pressed={form.subscriptionType === 'monthly subscription'}
                  onClick={() => handleCategorySwitch('monthly subscription')}
                  className={`flex items-center justify-between rounded-xl border p-3.5 text-left transition-colors ${
                    form.subscriptionType === 'monthly subscription'
                      ? 'border-red-500/60 bg-accent-subtle text-text-primary'
                      : 'border-border-subtle bg-surface-muted/50 text-text-secondary hover:border-border-default'
                  }`}
                >
                  <div>
                    <p className="text-sm font-bold">Monthly Subscription</p>
                    <p className="text-xs text-text-muted">Subscription Plan</p>
                  </div>
                  {form.subscriptionType === 'monthly subscription' && (
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-red-600 text-white" aria-hidden="true">
                      <Check size={12} />
                    </span>
                  )}
                </button>
              </div>
            </div>

            {/* Step B: Smart Member Input */}
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <label
                  htmlFor={isWalkInDailyPass ? 'walkin-member-input' : 'member-select'}
                  className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted"
                >
                  2. {isWalkInDailyPass ? 'Walk-in Guest Name' : 'Registered Member'} <span className="text-danger" aria-hidden="true">*</span>
                </label>

                {form.subscriptionType === 'daily pass' && (
                  <div className="inline-flex rounded-lg border border-border-subtle bg-surface-muted p-0.5">
                    <button
                      type="button"
                      aria-pressed={dailyPassMode === 'walkin'}
                      onClick={() => handleDailyPassModeSwitch('walkin')}
                      className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                        dailyPassMode === 'walkin'
                          ? 'bg-red-600 text-white shadow-sm'
                          : 'text-text-secondary hover:text-text-primary'
                      }`}
                    >
                      <User size={12} aria-hidden="true" />
                      Walk-in Guest
                    </button>
                    <button
                      type="button"
                      aria-pressed={dailyPassMode === 'member'}
                      onClick={() => handleDailyPassModeSwitch('member')}
                      className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                        dailyPassMode === 'member'
                          ? 'bg-red-600 text-white shadow-sm'
                          : 'text-text-secondary hover:text-text-primary'
                      }`}
                    >
                      <Users size={12} aria-hidden="true" />
                      Registered Member
                    </button>
                  </div>
                )}
              </div>

              {isWalkInDailyPass ? (
                <div className="space-y-1.5">
                  <input
                    ref={walkinInputRef}
                    id="walkin-member-input"
                    type="text"
                    maxLength={80}
                    autoComplete="off"
                    value={form.memberName}
                    onChange={(e) => handleChange('memberName', e.target.value)}
                    placeholder="Enter walk-in guest name (e.g., Juan Dela Cruz)"
                    className={`${inputClass} ${formErrors.member ? 'border-danger focus:ring-danger' : ''}`}
                    aria-invalid={!!formErrors.member}
                    aria-describedby={formErrors.member ? 'walkin-member-error' : undefined}
                  />
                  {formErrors.member ? (
                    <p id="walkin-member-error" role="alert" className="text-xs text-danger">
                      {formErrors.member}
                    </p>
                  ) : null}
                  <p className="text-xs text-text-muted tabular-nums">
                    ₱{ENTRY_COST} standard entry — no account required.
                  </p>
                </div>
              ) : (
                <div>
                  <select
                    ref={memberSelectRef}
                    id="member-select"
                    value={form.clientId}
                    onChange={(e) => handleClientSelect(e.target.value)}
                    className={`${inputClass} ${formErrors.member ? 'border-danger focus:ring-danger' : ''}`}
                    aria-invalid={!!formErrors.member}
                    aria-describedby={formErrors.member ? 'member-select-error' : undefined}
                    required
                  >
                    <option value="" className="bg-surface text-text-primary">Choose an active member...</option>
                    {clients.map((client) => (
                      <option key={client.id} value={client.id} className="bg-surface text-text-primary">
                        {client.name} {client.email ? `(${client.email})` : ''}
                      </option>
                    ))}
                  </select>
                  {formErrors.member ? (
                    <p id="member-select-error" role="alert" className="mt-1 text-xs text-danger">
                      {formErrors.member}
                    </p>
                  ) : null}

                  {selectedClient && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs">
                      {form.subscriptionType === 'monthly subscription' ? (
                        clientEligibility?.eligible ? (
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-semibold ${
                              isDark
                                ? 'bg-[rgba(16,185,129,0.16)] text-emerald-400 border border-emerald-500/25'
                                : 'bg-[rgba(16,185,129,0.14)] text-emerald-700 border border-emerald-500/20'
                            }`}
                          >
                            <CheckCircle2 size={13} aria-hidden="true" />
                            <span>
                              Active Monthly Plan
                              {activeMembershipRecord?.expirationDate
                                ? ` (valid to ${formatDisplayDate(activeMembershipRecord.expirationDate)})`
                                : ''}
                            </span>
                            {isExpiringSoon && (
                              <span className="ml-1 font-bold underline">Expiring Soon!</span>
                            )}
                          </span>
                        ) : (
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-semibold ${
                              isDark
                                ? 'bg-[rgba(239,68,68,0.16)] text-red-400 border border-red-500/25'
                                : 'bg-[rgba(239,68,68,0.12)] text-red-700 border border-red-500/20'
                            }`}
                          >
                            <AlertTriangle size={13} aria-hidden="true" />
                            <span>No active membership on {formatDisplayDate(form.date)}</span>
                          </span>
                        )
                      ) : (
                        <span className="inline-flex items-center rounded-full border border-border-subtle bg-surface-muted px-2.5 py-1 font-medium text-text-secondary tabular-nums">
                          Daily Pass · Standard Entry ₱{ENTRY_COST.toFixed(2)}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Open Check-in Notice & Quick Checkout */}
            {openCheckInForSelected && (
              <div className="rounded-xl border border-amber-500/35 bg-[rgba(245,158,11,0.1)] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-500">
                <div className="flex items-center gap-2">
                  <AlertTriangle size={16} className="shrink-0" aria-hidden="true" />
                  <span>
                    <strong>Open Check-in:</strong> {formatOwnerDisplayName(selectedClient?.name)} checked in on{' '}
                    {formatDisplayDate(openCheckInForSelected.date)} at{' '}
                    <strong className="tabular-nums">{openCheckInForSelected.timeIn ? formatTimeDisplay(openCheckInForSelected.timeIn, timeFormat) : 'earlier'}</strong> without checking out.
                  </span>
                </div>
                <button
                  type="button"
                  disabled={checkingOutId === openCheckInForSelected.id}
                  onClick={() => handleQuickCheckOut(openCheckInForSelected)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-surface px-3 py-1.5 text-xs font-semibold text-text-primary transition-colors hover:border-amber-500 disabled:opacity-50 shrink-0 self-start sm:self-auto"
                >
                  <Clock size={13} aria-hidden="true" />
                  <span>{checkingOutId === openCheckInForSelected.id ? 'Updating...' : 'Time Out This Entry Now'}</span>
                </button>
              </div>
            )}

            {/* Ineligible Monthly Membership Override Panel */}
            {form.subscriptionType === 'monthly subscription' &&
              selectedClient &&
              !clientEligibility?.eligible && (
                <div className="rounded-xl border border-red-500/35 bg-[rgba(239,68,68,0.08)] p-4 space-y-3">
                  <div className="flex items-start gap-2.5 text-red-500">
                    <ShieldAlert size={18} className="shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <p className="font-bold text-sm">Membership Ineligible for Monthly Check-in</p>
                      <p className="text-xs text-text-secondary mt-0.5 leading-relaxed">
                        {formatOwnerDisplayName(selectedClient.name)} does not hold an active monthly subscription on{' '}
                        {formatDisplayDate(form.date)}. Switch to a Daily Pass or authorize an administrative override.
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => handleCategorySwitch('daily pass')}
                      className="rounded-lg border border-border-default bg-surface px-3 py-1.5 text-xs font-semibold text-text-primary transition-colors hover:border-accent hover:text-accent"
                    >
                      Switch to Daily Pass (₱{ENTRY_COST.toFixed(2)})
                    </button>

                    {!form.membershipOverride ? (
                      <button
                        type="button"
                        onClick={() =>
                          setOverrideModal({ open: true, reason: '', error: '', context: 'create' })
                        }
                        className="rounded-lg border border-amber-500/40 bg-[rgba(245,158,11,0.1)] px-3 py-1.5 text-xs font-semibold text-amber-500 transition-colors hover:bg-[rgba(245,158,11,0.18)]"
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
                        className="rounded-lg border border-red-500/35 px-3 py-1.5 text-xs font-semibold text-red-500 transition-colors hover:bg-[rgba(239,68,68,0.14)]"
                      >
                        Remove Override
                      </button>
                    )}
                  </div>

                  {form.membershipOverride && (
                    <div className="pt-2 border-t border-red-500/20">
                      <label htmlFor="create-override-reason" className="block text-xs font-semibold text-red-500 mb-1">
                        Mandatory Override Reason *
                      </label>
                      <input
                        ref={overrideInputRef}
                        id="create-override-reason"
                        type="text"
                        maxLength={200}
                        value={form.membershipOverrideReason}
                        onChange={(e) => handleChange('membershipOverrideReason', e.target.value)}
                        placeholder="e.g. Payment pending at counter, Manager guest pass, Trial session"
                        className={`${inputClass} text-xs`}
                        required
                      />
                      <p className="text-[11px] text-text-muted mt-1">
                        Reason will be permanently recorded in the attendance audit snapshot.
                      </p>
                    </div>
                  )}
                  {formErrors.override ? (
                    <p role="alert" className="text-xs text-danger">
                      {formErrors.override}
                    </p>
                  ) : null}
                </div>
              )}

            {/* Step C: Date & Time Row */}
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted mb-2">
                3. Date &amp; Time
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="checkin-date" className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted mb-1">
                  Date <span className="text-danger" aria-hidden="true">*</span>
                </label>
                <DatePicker
                  id="checkin-date"
                  value={form.date}
                  minDate={todayDateStr}
                  maxDate={todayDateStr}
                  onChange={(date) => handleChange('date', date)}
                  className="w-full"
                  triggerClassName={`${inputClass} ${formErrors.date ? 'border-danger focus:ring-danger' : ''}`}
                  triggerDateFormat="numeric"
                  ariaLabel="Check-in date"
                  ariaInvalid={!!formErrors.date}
                  ariaDescribedBy={formErrors.date ? 'checkin-date-error' : undefined}
                />
                {formErrors.date ? (
                  <p id="checkin-date-error" role="alert" className="mt-1 text-xs text-danger">
                    {formErrors.date}
                  </p>
                ) : null}
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="checkin-timein" className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted">
                    Time In
                  </label>
                  <button
                    type="button"
                    onClick={() => handleChange('timeIn', getCurrentTimeStr())}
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
                  className={inputClass}
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="checkin-timeout" className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted">
                    Time Out (Optional)
                  </label>
                  <button
                    type="button"
                    onClick={() => handleChange('timeOut', getCurrentTimeStr())}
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
                  className={inputClass}
                />
              </div>
            </div>
            </div>

            <div className="flex items-center justify-end pt-2">
              <button
                type="submit"
                disabled={
                  saving ||
                  (isWalkInDailyPass
                    ? !form.memberName.trim() || !form.date
                    : !form.clientId ||
                      (form.subscriptionType === 'monthly subscription' &&
                        !clientEligibility?.eligible &&
                        (!form.membershipOverride || !form.membershipOverrideReason.trim())))
                }
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-red-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm shadow-red-600/20 transition-colors hover:bg-red-500 disabled:opacity-50 disabled:cursor-not-allowed w-full sm:w-auto"
              >
                <Plus size={16} aria-hidden="true" />
                <span>
                  {saving
                    ? 'Recording Check-in...'
                    : isWalkInDailyPass
                      ? 'Check In Guest'
                      : 'Check In Member'}
                </span>
              </button>
            </div>
          </form>
        </section>
      </Motion.div>

      {/* Attendance Log Card */}
      <Motion.div {...fadeIn(0.12)} className={activeTab !== 'attendance' ? 'hidden' : ''}>
        <section className="rounded-2xl bg-surface border border-border-subtle p-5 sm:p-6 shadow-sm space-y-4">
          {/* Toolbar Row 1: Status Tabs + Date Context Pill */}
          <div className="flex flex-col-reverse gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center gap-1 flex-nowrap overflow-x-auto max-w-full rounded-xl bg-surface-muted p-1 border border-border-subtle">
              {[
                { id: 'active', label: 'All Active', count: statusCounts.active },
                { id: 'present', label: 'In Gym', count: statusCounts.present },
                { id: 'completed', label: 'Completed', count: statusCounts.completed },
                { id: 'pending', label: 'Pending', count: statusCounts.pending },
                { id: 'approved', label: 'Approved', count: statusCounts.approved },
                { id: 'voided', label: 'Voided', count: statusCounts.voided },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={statusFilter === tab.id}
                  onClick={() => {
                    setStatusFilter(tab.id);
                    setCurrentPage(1);
                  }}
                  className={`shrink-0 whitespace-nowrap leading-normal rounded-lg px-2.5 py-1.5 text-xs font-semibold tabular-nums transition-colors ${
                    statusFilter === tab.id
                      ? 'bg-red-600 text-white shadow-sm'
                      : 'text-text-secondary hover:text-text-primary'
                  }`}
                >
                  {tab.label} ({tab.count})
                </button>
              ))}
            </div>

            <span
              className={`shrink-0 self-start lg:self-auto inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold tabular-nums ${
                isViewingToday
                  ? 'border-border-subtle bg-surface-muted text-text-secondary'
                  : 'border-amber-500/35 bg-[rgba(245,158,11,0.1)] text-amber-600'
              }`}
            >
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 rounded-full ${isViewingToday ? 'bg-emerald-500' : 'bg-amber-500'}`}
              />
              {isViewingToday
                ? `Attendance for Today · ${formatDisplayDate(selectedDate)}`
                : `Viewing Past Date · ${formatDisplayDate(selectedDate)}`}
            </span>
          </div>

          {/* Toolbar Row 2: Search & Category Filter + View Toggles */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px] sm:max-w-xs">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none" size={15} aria-hidden="true" />
              <input
                type="text"
                aria-label="Search attendance logs"
                maxLength={80}
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(stripControlChars(e.target.value).slice(0, 80));
                  setCurrentPage(1);
                }}
                placeholder="Search member, time..."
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
                aria-label="Filter by subscription category"
                value={subscriptionFilter}
                onChange={(e) => {
                  setSubscriptionFilter(e.target.value);
                  setCurrentPage(1);
                }}
                className="pl-8 pr-3 py-2 text-xs font-medium rounded-xl bg-surface border border-border-default text-text-primary"
              >
                {SUBSCRIPTION_FILTER_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value} className="bg-surface text-text-primary">
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2 sm:ml-auto shrink-0">
              <div
                role="group"
                aria-label="Time format"
                className="inline-flex shrink-0 rounded-xl border border-border-subtle bg-surface-muted p-1"
              >
                {['12h', '24h'].map((option) => (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={timeFormat === option}
                    aria-label={`Use ${option} time format`}
                    onClick={() => handleTimeFormatChange(option)}
                    className={`inline-flex items-center rounded-lg px-2.5 py-1 text-xs font-semibold tabular-nums transition-colors ${
                      timeFormat === option ? 'bg-red-600 text-white shadow-sm' : 'text-text-secondary hover:text-text-primary'
                    }`}
                  >
                    {option}
                  </button>
                ))}
              </div>

              <div className="hidden md:inline-flex shrink-0 rounded-xl border border-border-subtle bg-surface-muted p-1">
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
          </div>

          {/* Manager Batch Approval Bar */}
          {!lockdownActive && visiblePendingLogs.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/25 bg-[rgba(16,185,129,0.08)] px-4 py-2.5">
              <p className="text-xs font-medium text-text-primary tabular-nums">
                <strong className="font-semibold">{visiblePendingLogs.length}</strong> pending check-{visiblePendingLogs.length === 1 ? 'in' : 'ins'} in current view
              </p>
              <button
                type="button"
                disabled={bulkApproving}
                onClick={handleBulkApproveVisible}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-surface px-3 py-1.5 text-xs font-semibold text-emerald-600 transition-colors hover:bg-[rgba(16,185,129,0.14)] disabled:opacity-50"
              >
                <CheckCheck size={14} aria-hidden="true" />
                <span>{bulkApproving ? 'Approving...' : `Approve All Visible (${visiblePendingLogs.length})`}</span>
              </button>
            </div>
          )}

          {/* Content */}
          {loading ? (
            <div className="flex items-center justify-center h-48">
              <div className="animate-spin rounded-full h-8 w-8 border-2 border-accent border-t-transparent" />
            </div>
          ) : filteredLogs.length === 0 ? (
            <div className="p-12 text-center text-text-muted">
              <Info size={30} className="mx-auto mb-2 opacity-60" aria-hidden="true" />
              {logsForSelectedDate.length === 0 ? (
                isViewingToday ? (
                  <>
                    <p className="font-semibold text-sm text-text-primary">No check-ins recorded today yet.</p>
                    <p className="text-xs mt-1">New walk-ins and monthly check-ins will appear here.</p>
                  </>
                ) : (
                  <>
                    <p className="font-semibold text-sm text-text-primary tabular-nums">
                      No attendance records for {formatDisplayDate(selectedDate)}.
                    </p>
                    <p className="text-xs mt-1 mb-4">Use the date switcher above to browse another day.</p>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedDate(todayDateStr);
                        setCurrentPage(1);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-border-default bg-surface px-4 py-2 text-xs font-semibold text-text-primary transition-colors hover:border-accent hover:text-accent"
                    >
                      Back to Today
                    </button>
                  </>
                )
              ) : statusFilter === 'active' && statusCounts.active === 0 && statusCounts.voided > 0 ? (
                <>
                  <p className="font-semibold text-sm text-text-primary">No active attendance records yet.</p>
                  <p className="text-xs mt-1 mb-4 tabular-nums">
                    {statusCounts.voided} voided {statusCounts.voided === 1 ? 'entry is' : 'entries are'} stored under the Voided tab.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setStatusFilter('voided');
                      setCurrentPage(1);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-border-default bg-surface px-4 py-2 text-xs font-semibold text-text-primary transition-colors hover:border-accent hover:text-accent"
                  >
                    View Voided Entries
                  </button>
                </>
              ) : (
                <>
                  <p className="font-semibold text-sm text-text-primary">No matching attendance records found.</p>
                  <p className="text-xs mt-1">Try adjusting your filters or search keywords.</p>
                </>
              )}
            </div>
          ) : (
            <>
              {/* Cards View (Mobile or Desktop Cards mode) */}
              <div className={`grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 ${viewMode === 'table' ? 'md:hidden' : ''}`}>
                {paginatedLogs.map((log) => {
                  const isVoid = log.status === 'void';
                  const isOpen = !isVoid && log.timeIn && !log.timeOut;
                  const isEditing = editingId === log.id;
                  const duration = computeSessionDuration(log.timeIn, log.timeOut);

                  return (
                    <div
                      key={log.id}
                      className={`rounded-2xl border p-4 flex flex-col h-full transition-colors ${
                        isVoid
                          ? 'opacity-65 bg-surface-muted/40 border-border-subtle'
                          : isOpen
                            ? 'border-emerald-500/35 bg-[rgba(16,185,129,0.04)]'
                            : 'bg-surface-muted/50 border-border-subtle'
                      }`}
                    >
                      {isEditing ? (
                        <div className="space-y-3">
                          <p className="text-xs font-bold uppercase tracking-wider text-accent">
                            Editing {formatOwnerDisplayName(log.memberName)}
                          </p>
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="text-[11px] font-semibold text-text-muted">Category</label>
                              <select
                                value={editForm.subscriptionType}
                                onChange={(e) => handleEditSubscriptionChange(e, log)}
                                title={
                                  !isSuperAdmin && isDailyPass(log.subscriptionType)
                                    ? 'Daily Pass to Monthly requires a change request.'
                                    : undefined
                                }
                                className="w-full rounded-lg border border-border-default bg-surface px-2.5 py-1.5 text-xs text-text-primary"
                              >
                                {SUBSCRIPTION_OPTIONS.map((opt) => (
                                  <option key={opt.value} value={opt.value} className="bg-surface text-text-primary">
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
                                max={todayDateStr}
                                disabled={!isSuperAdmin}
                                onChange={(e) => handleEditChange('date', e.target.value)}
                                title={!isSuperAdmin ? 'Date changes require a change request.' : undefined}
                                className="w-full rounded-lg border border-border-default bg-surface px-2.5 py-1.5 text-xs text-text-primary"
                              />
                            </div>
                          </div>

                          {editForm.subscriptionType === 'monthly subscription' && editingLog && (
                            <p className={`text-[11px] font-medium ${editEligibility?.eligible ? 'text-emerald-500' : 'text-red-500'}`}>
                              {editEligibility?.eligible
                                ? 'Eligible: active monthly membership on this date.'
                                : `Ineligible: no active monthly membership on ${formatDisplayDate(editForm.date)}. Override required.`}
                            </p>
                          )}

                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="text-[11px] font-semibold text-text-muted">Time In</label>
                              <input
                                type="time"
                                value={editForm.timeIn}
                                onChange={(e) => handleEditChange('timeIn', e.target.value)}
                                className="w-full rounded-lg border border-border-default bg-surface px-2.5 py-1.5 text-xs text-text-primary"
                              />
                            </div>
                            <div>
                              <label className="text-[11px] font-semibold text-text-muted">Time Out</label>
                              <input
                                type="time"
                                value={editForm.timeOut}
                                onChange={(e) => handleEditChange('timeOut', e.target.value)}
                                className="w-full rounded-lg border border-border-default bg-surface px-2.5 py-1.5 text-xs text-text-primary"
                              />
                            </div>
                          </div>

                          {isSuperAdmin ? (
                            <div>
                              {!editForm.membershipOverride ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setOverrideModal({ open: true, reason: '', error: '', context: 'edit' })
                                  }
                                  className="rounded-lg border border-amber-500/40 bg-[rgba(245,158,11,0.1)] px-2.5 py-1 text-xs font-semibold text-amber-500"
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
                                  className="rounded-lg border border-red-500/35 px-2.5 py-1 text-xs font-semibold text-red-500"
                                >
                                  Remove Override
                                </button>
                              )}
                              {editForm.membershipOverride && (
                                <input
                                  type="text"
                                  maxLength={200}
                                  value={editForm.membershipOverrideReason}
                                  onChange={(e) => handleEditChange('membershipOverrideReason', e.target.value)}
                                  placeholder="Override reason *"
                                  className="mt-1.5 w-full rounded-lg border border-border-default bg-surface px-2.5 py-1.5 text-xs text-text-primary"
                                  required
                                />
                              )}
                            </div>
                          ) : null}

                          <div className="flex gap-2 pt-1">
                            <button
                              type="button"
                              disabled={updating}
                              onClick={() => handleEditSave(log.id)}
                              className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-50"
                            >
                              <Check size={14} aria-hidden="true" />
                              <span>Save</span>
                            </button>
                            <button
                              type="button"
                              disabled={updating}
                              onClick={handleEditCancel}
                              className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-border-default bg-surface px-3 py-1.5 text-xs font-semibold text-text-secondary"
                            >
                              <X size={14} aria-hidden="true" />
                              <span>Cancel</span>
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent-subtle text-xs font-bold text-accent tabular-nums">
                                {getInitials(log.memberName)}
                              </span>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <p className="font-semibold text-sm text-text-primary truncate">
                                    {formatOwnerDisplayName(log.memberName)}
                                  </p>
                                  {!log.clientId && (
                                    <span className="rounded-full bg-surface border border-border-subtle px-1.5 py-0.5 text-[10px] font-medium text-text-muted">
                                      Walk-in
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs text-text-muted tabular-nums">
                                  {formatDisplayDate(log.date)}
                                </p>
                                <div className="mt-1">
                                  <CategoryBadge subscriptionType={log.subscriptionType} isVoid={isVoid} />
                                </div>
                              </div>
                            </div>
                            <div className="shrink-0 flex items-center gap-1.5">
                              {hasPendingRequest(log.id) ? (
                                <span className="inline-flex items-center rounded-full border border-amber-500/30 bg-[rgba(245,158,11,0.1)] px-1.5 py-0.5 text-[10px] font-semibold text-amber-600 whitespace-nowrap">
                                  Request Pending
                                </span>
                              ) : null}
                              {statusBadge(isVoid, isOpen)}
                            </div>
                          </div>

                          <div className="mt-3 flex items-center justify-between text-xs py-2 px-3 rounded-xl bg-surface border border-border-subtle tabular-nums">
                            <div className="flex items-center gap-3">
                              <span><strong className="text-text-muted">In:</strong> {formatTimeDisplay(log.timeIn, timeFormat)}</span>
                              <span><strong className="text-text-muted">Out:</strong> {formatTimeDisplay(log.timeOut, timeFormat)}</span>
                              {duration && <span className="text-text-muted">({duration})</span>}
                            </div>

                            {canQuickCheckOut(log) && !lockdownActive && (
                              <button
                                type="button"
                                disabled={checkingOutId === log.id}
                                onClick={() => handleQuickCheckOut(log)}
                                className="text-[11px] font-bold text-emerald-600 hover:underline disabled:opacity-50"
                              >
                                {checkingOutId === log.id ? 'Saving...' : 'Check Out'}
                              </button>
                            )}
                          </div>

                          {log.membershipOverride && (
                            <div className="mt-2 text-[11px] text-amber-500 bg-[rgba(245,158,11,0.1)] border border-amber-500/25 px-2.5 py-1.5 rounded-lg">
                              <strong>Override:</strong> {log.membershipOverrideReason || 'Authorized'}
                            </div>
                          )}

                          <div className="mt-auto pt-3 flex items-center justify-between border-t border-border-subtle text-xs">
                            <label className="flex items-center gap-1.5 text-text-secondary cursor-pointer">
                              <input
                                type="checkbox"
                                aria-label={`Approve check-in for ${log.memberName}`}
                                checked={!!log.approved}
                                disabled={isVoid || approvingId === log.id || bulkApproving || isApprovalLocked(log)}
                                title={isApprovalLocked(log) ? 'Past dates are locked. Submit a change request to modify.' : undefined}
                                onChange={() => handleApprovalToggle(log)}
                                className="h-4 w-4 rounded border-border-default text-accent focus:ring-accent"
                              />
                              <span>{log.approved ? 'Approved' : 'Pending'}</span>
                            </label>

                            {!lockdownActive && (
                              isSuperAdmin || log.date === todayDateStr ? (
                                isVoid ? (
                                  <button
                                    type="button"
                                    aria-label={`Restore ${log.memberName}`}
                                    disabled={restoringId === log.id}
                                    onClick={() => handleRestoreLog(log)}
                                    className="inline-flex items-center gap-1 rounded-lg border border-border-default bg-surface px-2.5 py-1 text-xs font-semibold text-text-secondary transition-colors hover:border-emerald-500/40 hover:text-emerald-600 disabled:opacity-50"
                                  >
                                    <RotateCcw size={13} className={restoringId === log.id ? 'animate-spin' : ''} aria-hidden="true" />
                                    <span>{restoringId === log.id ? 'Restoring...' : 'Restore'}</span>
                                  </button>
                                ) : (
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      aria-label={`Edit ${log.memberName}`}
                                      onClick={() => handleEditStart(log)}
                                      className="p-1.5 rounded-lg border border-border-default bg-surface text-text-secondary hover:border-accent hover:text-accent"
                                    >
                                      <Pencil size={14} aria-hidden="true" />
                                    </button>
                                    <button
                                      type="button"
                                      aria-label={`Void ${log.memberName}`}
                                      onClick={() => handleDeleteClick(log)}
                                      className="p-1.5 rounded-lg border border-red-500/30 bg-[rgba(239,68,68,0.08)] text-red-600 hover:bg-[rgba(239,68,68,0.16)]"
                                    >
                                      <Ban size={14} aria-hidden="true" />
                                    </button>
                                  </div>
                                )
                              ) : (
                                <button
                                  type="button"
                                  aria-label={`Request change for ${log.memberName}`}
                                  disabled={hasPendingRequest(log.id)}
                                  onClick={() => openChangeRequestModal(log, 'edit')}
                                  className="inline-flex items-center gap-1 rounded-lg border border-amber-500/35 bg-[rgba(245,158,11,0.1)] px-2 py-1 text-xs font-semibold text-amber-600 hover:bg-[rgba(245,158,11,0.2)] disabled:opacity-50"
                                >
                                  <span>{hasPendingRequest(log.id) ? 'Request Pending' : 'Request Change'}</span>
                                </button>
                              )
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table View */}
              <div className={`${viewMode === 'table' ? 'hidden md:block' : 'hidden'} overflow-x-auto`}>
                <table className="w-full text-sm text-left">
                  <thead className="text-text-muted text-[11px] font-semibold uppercase tracking-[0.14em] border-b border-border-subtle">
                    <tr>
                      <th className="px-3 py-3.5 text-center w-12">Appr</th>
                      <th className="px-3 py-3.5 text-center">Status</th>
                      <th className="px-3 py-3.5 text-left">Member</th>
                      <th className="px-3 py-3.5 text-center">Category</th>
                      <th className="px-3 py-3.5 text-center">Date</th>
                      <th className="px-3 py-3.5 text-center">Time In</th>
                      <th className="px-3 py-3.5 text-center">Time Out</th>
                      <th className="px-3 py-3.5 text-center">Duration</th>
                      {!lockdownActive && (
                        <th className="px-3 py-3.5 text-right">Actions</th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {paginatedLogs.map((log) => {
                      const isVoid = log.status === 'void';
                      const isOpen = !isVoid && log.timeIn && !log.timeOut;
                      const isEditing = editingId === log.id;
                      const duration = computeSessionDuration(log.timeIn, log.timeOut);

                      return (
                        <tr
                          key={log.id}
                          className={`border-b border-border-subtle/50 transition-colors ${
                            isVoid
                              ? 'opacity-65 bg-surface-muted/30'
                              : isOpen
                                ? 'bg-[rgba(16,185,129,0.04)] hover:bg-[rgba(16,185,129,0.08)]'
                                : 'hover:bg-surface-muted/50'
                          }`}
                        >
                          <td className="px-3 py-3.5 text-center">
                            <input
                              type="checkbox"
                              aria-label={`Approve check-in for ${log.memberName}`}
                              checked={!!log.approved}
                              disabled={
                                isVoid ||
                                approvingId === log.id ||
                                deletingId === log.id ||
                                bulkApproving ||
                                (updating && isEditing) ||
                                isApprovalLocked(log)
                              }
                              title={isApprovalLocked(log) ? 'Past dates are locked. Submit a change request to modify.' : undefined}
                              onChange={() => handleApprovalToggle(log)}
                              className="h-4 w-4 rounded border-border-default text-accent focus:ring-accent cursor-pointer"
                            />
                          </td>

                          <td className="px-3 py-3.5 text-center whitespace-nowrap">
                            {statusBadge(isVoid, isOpen)}
                          </td>

                          <td className="px-3 py-3.5 text-left whitespace-nowrap">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent-subtle text-xs font-bold text-accent tabular-nums">
                                {getInitials(log.memberName)}
                              </span>
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="font-semibold text-text-primary truncate max-w-[190px]">
                                  {formatOwnerDisplayName(log.memberName)}
                                </span>
                                {!log.clientId && (
                                  <span className="rounded-full bg-surface-muted border border-border-subtle px-2 py-0.5 text-[10px] font-medium text-text-muted">
                                    Walk-in
                                  </span>
                                )}
                                {hasPendingRequest(log.id) ? (
                                  <span className="inline-flex items-center rounded-full border border-amber-500/30 bg-[rgba(245,158,11,0.1)] px-1.5 py-0.5 text-[10px] font-semibold text-amber-600 whitespace-nowrap">
                                    Request Pending
                                  </span>
                                ) : null}
                              </div>
                            </div>
                          </td>

                          <td className="px-3 py-3.5 text-center whitespace-nowrap">
                            {isEditing ? (
                              <div className="space-y-1 text-left">
                                <select
                                  value={editForm.subscriptionType}
                                  onChange={(e) => handleEditSubscriptionChange(e, log)}
                                  title={
                                    !isSuperAdmin && isDailyPass(log.subscriptionType)
                                      ? 'Daily Pass to Monthly requires a change request.'
                                      : undefined
                                  }
                                  className="rounded-lg border border-border-default bg-surface px-2 py-1 text-xs text-text-primary"
                                >
                                  {SUBSCRIPTION_OPTIONS.map((opt) => (
                                    <option key={opt.value} value={opt.value} className="bg-surface text-text-primary">
                                      {opt.label}
                                    </option>
                                  ))}
                                </select>
                                {editForm.subscriptionType === 'monthly subscription' && (
                                  <p className={`text-[10px] font-medium ${editEligibility?.eligible ? 'text-emerald-500' : 'text-red-500'}`}>
                                    {editEligibility?.eligible ? 'Eligible on date' : 'Override required'}
                                  </p>
                                )}
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1.5">
                                <CategoryBadge subscriptionType={log.subscriptionType} isVoid={isVoid} />
                                {log.membershipOverride && (
                                  <span
                                    className="inline-flex rounded-full bg-[rgba(245,158,11,0.14)] border border-amber-500/25 px-2 py-0.5 text-[10px] font-semibold text-amber-500"
                                    title={log.membershipOverrideReason || 'Override'}
                                  >
                                    Override
                                  </span>
                                )}
                              </div>
                            )}
                          </td>

                          <td className="px-3 py-3.5 text-center whitespace-nowrap tabular-nums text-text-primary">
                            {isEditing ? (
                              <input
                                type="date"
                                value={editForm.date}
                                max={todayDateStr}
                                disabled={!isSuperAdmin}
                                onChange={(e) => handleEditChange('date', e.target.value)}
                                title={!isSuperAdmin ? 'Date changes require a change request.' : undefined}
                                className="rounded-lg border border-border-default bg-surface px-2 py-1 text-xs text-text-primary"
                              />
                            ) : (
                              formatDisplayDate(log.date)
                            )}
                          </td>

                          <td className="px-3 py-3.5 text-center whitespace-nowrap tabular-nums text-text-primary">
                            {isEditing ? (
                              <input
                                type="time"
                                value={editForm.timeIn}
                                onChange={(e) => handleEditChange('timeIn', e.target.value)}
                                className="rounded-lg border border-border-default bg-surface px-2 py-1 text-xs text-text-primary"
                              />
                            ) : (
                              formatTimeDisplay(log.timeIn, timeFormat)
                            )}
                          </td>

                          <td className="px-3 py-3.5 text-center whitespace-nowrap tabular-nums text-text-primary">
                            {isEditing ? (
                              <input
                                type="time"
                                value={editForm.timeOut}
                                onChange={(e) => handleEditChange('timeOut', e.target.value)}
                                className="rounded-lg border border-border-default bg-surface px-2 py-1 text-xs text-text-primary"
                              />
                            ) : canQuickCheckOut(log) && !lockdownActive ? (
                              <button
                                type="button"
                                disabled={checkingOutId === log.id}
                                onClick={() => handleQuickCheckOut(log)}
                                title="Set current time as checkout"
                                className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-[rgba(16,185,129,0.12)] px-2.5 py-0.5 text-xs font-semibold text-emerald-600 transition-colors hover:bg-[rgba(16,185,129,0.2)] disabled:opacity-50"
                              >
                                <Clock size={12} aria-hidden="true" />
                                <span>{checkingOutId === log.id ? 'Saving...' : 'Check Out'}</span>
                              </button>
                            ) : (
                              formatTimeDisplay(log.timeOut, timeFormat)
                            )}
                          </td>

                          <td className="px-3 py-3.5 text-center whitespace-nowrap tabular-nums text-xs text-text-secondary">
                            {duration || '—'}
                          </td>

                          {!lockdownActive && (
                            <td className="px-3 py-3.5 text-right whitespace-nowrap">
                              {isEditing ? (
                                <div className="inline-flex items-center justify-end gap-1.5">
                                  {isSuperAdmin && !editForm.membershipOverride ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setOverrideModal({ open: true, reason: '', error: '', context: 'edit' })
                                      }
                                      title="Authorize override"
                                      className="rounded-lg border border-amber-500/35 bg-[rgba(245,158,11,0.1)] px-2 py-1 text-xs font-semibold text-amber-500"
                                    >
                                      Override
                                    </button>
                                  ) : null}
                                  <button
                                    type="button"
                                    disabled={updating}
                                    onClick={() => handleEditSave(log.id)}
                                    className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-50"
                                  >
                                    <Check size={13} aria-hidden="true" />
                                    <span>{updating ? 'Saving...' : 'Save'}</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={updating}
                                    onClick={handleEditCancel}
                                    className="inline-flex items-center gap-1 rounded-lg border border-border-default bg-surface px-2.5 py-1 text-xs font-semibold text-text-secondary"
                                  >
                                    <X size={13} aria-hidden="true" />
                                    <span>Cancel</span>
                                  </button>
                                </div>
                              ) : (
                                <div className="inline-flex items-center justify-end gap-1.5">
                                  {isSuperAdmin || log.date === todayDateStr ? (
                                    isVoid ? (
                                      <button
                                        type="button"
                                        aria-label={`Restore ${log.memberName}`}
                                        title="Restore"
                                        disabled={restoringId === log.id}
                                        onClick={() => handleRestoreLog(log)}
                                        className="inline-flex items-center gap-1 rounded-lg border border-border-default bg-surface px-2.5 py-1.5 text-xs font-semibold text-text-secondary transition-colors hover:border-emerald-500/40 hover:text-emerald-600 disabled:opacity-50"
                                      >
                                        <RotateCcw size={13} className={restoringId === log.id ? 'animate-spin' : ''} aria-hidden="true" />
                                        <span>{restoringId === log.id ? 'Restoring...' : 'Restore'}</span>
                                      </button>
                                    ) : (
                                      <>
                                        <button
                                          type="button"
                                          aria-label={`Edit ${log.memberName}`}
                                          title="Edit"
                                          onClick={() => handleEditStart(log)}
                                          className="p-2 rounded-lg border border-border-default bg-surface text-text-secondary transition-colors hover:border-accent hover:text-accent"
                                        >
                                          <Pencil size={15} aria-hidden="true" />
                                        </button>
                                        <button
                                          type="button"
                                          aria-label={`Void ${log.memberName}`}
                                          title="Void"
                                          onClick={() => handleDeleteClick(log)}
                                          className="p-2 rounded-lg border border-red-500/30 bg-[rgba(239,68,68,0.08)] text-red-600 transition-colors hover:bg-[rgba(239,68,68,0.16)]"
                                        >
                                          <Ban size={15} aria-hidden="true" />
                                        </button>
                                      </>
                                    )
                                  ) : (
                                    <button
                                      type="button"
                                      aria-label={`Request change for ${log.memberName}`}
                                      title="Request Change"
                                      disabled={hasPendingRequest(log.id)}
                                      onClick={() => openChangeRequestModal(log, 'edit')}
                                      className="inline-flex items-center gap-1 rounded-lg border border-amber-500/35 bg-[rgba(245,158,11,0.1)] px-2 py-1 text-xs font-semibold text-amber-600 transition-colors hover:bg-[rgba(245,158,11,0.2)] disabled:opacity-50"
                                    >
                                      <span>{hasPendingRequest(log.id) ? 'Request Pending' : 'Request Change'}</span>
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

              {/* Honest Pagination Footer */}
              <div className="mt-4 flex flex-col gap-3 border-t border-border-subtle pt-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-text-muted tabular-nums">
                  Showing {filteredLogs.length === 0 ? 0 : (currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize, filteredLogs.length)} of {filteredLogs.length} {filteredLogs.length === 1 ? 'record' : 'records'}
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
                      <option key={size} value={size} className="bg-surface text-text-primary">
                        {size} / page
                      </option>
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

      {/* Portaled Override Confirmation Modal */}
      {overrideModal.open && typeof document !== 'undefined' ? createPortal(
        <div
          className="fixed inset-0 z-[300] flex items-center justify-center overflow-y-auto bg-black/60 backdrop-blur-sm p-4"
          onClick={closeOverrideModal}
          role="dialog"
          aria-modal="true"
          aria-labelledby="override-modal-title"
        >
          <div
            className="my-auto w-full max-w-md space-y-4 rounded-2xl bg-surface border border-border-subtle p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 id="override-modal-title" className="text-base font-bold text-text-primary">
                Confirm Membership Override
              </h3>
              <button
                type="button"
                aria-label="Close override modal"
                onClick={closeOverrideModal}
                className="rounded-lg p-1.5 text-text-secondary hover:bg-surface-muted"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <p className="text-sm text-text-secondary">
              Normal check-in was rejected because{' '}
              {overrideModal.context === 'edit'
                ? `there is no active monthly membership on ${formatDisplayDate(editForm.date)}.`
                : `there is no active monthly membership on ${formatDisplayDate(form.date)}.`}
            </p>

            <div>
              <label htmlFor="modal-override-reason" className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted mb-1.5">
                Mandatory Override Reason <span className="text-danger" aria-hidden="true">*</span>
              </label>
              <input
                id="modal-override-reason"
                type="text"
                maxLength={200}
                value={overrideModal.reason}
                onChange={(e) =>
                  setOverrideModal((prev) => ({
                    ...prev,
                    reason: stripControlChars(e.target.value).slice(0, 200),
                    error: '',
                  }))
                }
                placeholder="e.g. Payment pending at counter, Manager guest pass, Trial session"
                className={`${inputClass} ${overrideModal.error ? 'border-danger focus:ring-danger' : ''}`}
                aria-invalid={!!overrideModal.error}
                autoFocus
              />
              {overrideModal.error ? (
                <p role="alert" className="mt-1 text-xs text-danger">
                  {overrideModal.error}
                </p>
              ) : null}
              <p className="text-[11px] text-text-muted mt-1">
                Reason will be permanently recorded in the attendance audit snapshot.
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={closeOverrideModal}
                className="rounded-xl border border-border-default bg-surface px-4 py-2 text-xs font-semibold text-text-secondary hover:bg-surface-muted"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleOverrideConfirm}
                className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-500"
              >
                Confirm Override
              </button>
            </div>
          </div>
        </div>,
        document.body
      ) : null}

      {/* Portaled Manager PIN Confirmation Modal */}
      {managerModal.open && managerModal.log && typeof document !== 'undefined' ? createPortal(
        <Motion.div
          className="fixed inset-0 z-[300] flex items-center justify-center overflow-y-auto bg-black/60 backdrop-blur-sm p-4"
          onClick={handleManagerPinCancel}
          role="dialog"
          aria-modal="true"
          aria-labelledby="manager-approval-title"
          initial={shouldReduce ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.18 }}
        >
          <Motion.div
            className="my-auto w-full max-w-md flex flex-col overflow-hidden rounded-2xl bg-surface border border-border-subtle shadow-2xl"
            onClick={(e) => e.stopPropagation()}
            initial={shouldReduce ? false : { opacity: 0, y: 10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.2 }}
          >
            <form onSubmit={handleManagerApprove} noValidate>
              <div className="flex items-start justify-between gap-3 border-b border-border-subtle bg-surface-muted/50 px-5 py-4">
                <div className="flex items-start gap-3 min-w-0">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-subtle text-accent">
                    <ShieldCheck size={18} aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <h3 id="manager-approval-title" className="text-base font-bold text-text-primary">
                      {managerModal.log.approved ? 'Remove Approval' : 'Approve Attendance'}
                    </h3>
                    <p className="text-xs font-semibold uppercase tracking-[0.12em] text-text-muted mt-0.5">
                      Manager Verification Required
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={managerModal.verifying}
                  aria-label="Cancel manager verification"
                  onClick={handleManagerPinCancel}
                  className="shrink-0 rounded-lg p-1.5 text-text-secondary transition-colors hover:bg-surface-muted hover:text-text-primary disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <X size={18} aria-hidden="true" />
                </button>
              </div>

              <div className="space-y-4 p-5 sm:p-6">
                <div className="rounded-xl border border-border-subtle bg-surface-muted/60 p-4 space-y-1.5 text-xs">
                  <div className="flex items-start justify-between gap-3">
                    <span className="text-text-muted">Member</span>
                    <span className="font-semibold text-text-primary text-right break-words [overflow-wrap:anywhere]">
                      {formatOwnerDisplayName(managerModal.log.memberName)}
                    </span>
                  </div>
                  <div className="flex items-start justify-between gap-3">
                    <span className="text-text-muted">Category</span>
                    <span className="font-semibold text-text-primary text-right">
                      {getSubscriptionLabel(managerModal.log.subscriptionType)}
                    </span>
                  </div>
                  <div className="flex items-start justify-between gap-3">
                    <span className="text-text-muted">Date</span>
                    <span className="font-semibold text-text-primary text-right tabular-nums">
                      {formatDisplayDate(managerModal.log.date)}
                    </span>
                  </div>
                  <div className="flex items-start justify-between gap-3">
                    <span className="text-text-muted">Time In</span>
                    <span className="font-semibold text-text-primary text-right tabular-nums">
                      {formatTimeDisplay(managerModal.log.timeIn, timeFormat)}
                    </span>
                  </div>
                </div>

                <p className="text-xs leading-relaxed text-text-secondary">
                  Enter the 6-digit manager lockdown PIN to confirm this change. Lockdown will stay active.
                </p>

                <div>
                  <label
                    htmlFor="manager-approval-pin"
                    className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted mb-1.5"
                  >
                    Manager PIN
                  </label>
                  <div className="relative">
                    <input
                      id="manager-approval-pin"
                      type={managerModal.showPin ? 'text' : 'password'}
                      value={managerModal.pin}
                      onChange={(e) => handleManagerPinChange(e.target.value)}
                      inputMode="numeric"
                      maxLength={6}
                      autoComplete="off"
                      autoFocus
                      disabled={managerModal.verifying || pinCooldownActive}
                      placeholder="••••••"
                      aria-invalid={!!managerModal.error}
                      aria-describedby={managerModal.error ? 'manager-approval-error' : undefined}
                      className={`w-full px-4 pr-12 py-2.5 rounded-xl bg-surface-subtle border text-text-primary placeholder:text-text-muted tracking-[0.35em] focus:outline-none focus:ring-2 focus:ring-red-500/25 focus:border-red-500 disabled:opacity-50 ${
                        managerModal.error ? 'border-danger' : 'border-border-default'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setManagerModal((prev) => ({ ...prev, showPin: !prev.showPin }))
                      }
                      aria-label={managerModal.showPin ? 'Hide manager PIN' : 'Show manager PIN'}
                      disabled={managerModal.verifying}
                      className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-text-secondary transition-colors hover:text-text-primary disabled:opacity-40"
                    >
                      {managerModal.showPin ? (
                        <EyeOff size={16} aria-hidden="true" />
                      ) : (
                        <Eye size={16} aria-hidden="true" />
                      )}
                    </button>
                  </div>

                  {pinCooldownActive ? (
                    <p
                      role="alert"
                      className="mt-1.5 text-xs font-medium text-danger tabular-nums"
                    >
                      Too many incorrect attempts. Try again in {pinCooldownSeconds}s.
                    </p>
                  ) : managerModal.error ? (
                    <p id="manager-approval-error" role="alert" className="mt-1.5 text-xs text-danger">
                      {managerModal.error}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="flex gap-3 border-t border-border-subtle bg-surface-muted/50 px-5 py-4 sm:px-6">
                <button
                  type="button"
                  disabled={managerModal.verifying}
                  onClick={handleManagerPinCancel}
                  className="flex-1 py-2.5 rounded-xl border border-border-default bg-surface hover:bg-surface-muted disabled:opacity-50 text-text-secondary text-sm font-semibold transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={managerModal.verifying || pinCooldownActive || managerModal.pin.length !== 6}
                  className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold transition-colors"
                >
                  <Lock size={14} aria-hidden="true" />
                  <span>{managerModal.verifying ? 'Verifying...' : 'Confirm'}</span>
                </button>
              </div>
            </form>
          </Motion.div>
        </Motion.div>,
        document.body
      ) : null}

      {/* Portaled Export Attendance PDF Modal */}
      {typeof document !== 'undefined' ? createPortal(
        <AnimatePresence>
          {exportModalOpen && (
            <Motion.div
              key="export-pdf-backdrop"
              initial={shouldReduce ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={shouldReduce ? undefined : { opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="fixed inset-0 z-[300] flex items-center justify-center overflow-y-auto bg-black/60 backdrop-blur-sm p-4"
              onClick={closeExportModal}
              role="dialog"
              aria-modal="true"
              aria-labelledby="export-modal-title"
            >
              <Motion.div
                initial={shouldReduce ? false : { opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={shouldReduce ? undefined : { opacity: 0, scale: 0.96 }}
                transition={{ duration: 0.18 }}
                onClick={(e) => e.stopPropagation()}
                className="my-auto w-full max-w-lg space-y-5 rounded-2xl bg-surface border border-border-subtle p-6 shadow-2xl"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-subtle text-accent">
                      <FileText size={18} aria-hidden="true" />
                    </span>
                    <div>
                      <h3 id="export-modal-title" className="text-lg font-bold text-text-primary">
                        Export Attendance Report
                      </h3>
                      <p className="text-xs text-text-muted">
                        Choose approval and date scope before generating the owner PDF.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={downloading}
                    aria-label="Close export modal"
                    onClick={closeExportModal}
                    className="rounded-lg p-1.5 text-text-secondary hover:bg-surface-muted disabled:opacity-40"
                  >
                    <X size={18} aria-hidden="true" />
                  </button>
                </div>

                <div className="space-y-4">
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted mb-1.5">
                      Approval Scope
                    </label>
                    <div className="grid grid-cols-2 gap-2 rounded-xl border border-border-subtle bg-surface-muted p-1">
                      <button
                        type="button"
                        aria-pressed={exportApprovalScope === 'approved'}
                        onClick={() => setExportApprovalScope('approved')}
                        className={`rounded-lg py-2 px-3 text-xs font-semibold transition-colors ${
                          exportApprovalScope === 'approved'
                            ? 'bg-red-600 text-white shadow-sm'
                            : 'text-text-secondary hover:text-text-primary'
                        }`}
                      >
                        Approved Only
                      </button>
                      <button
                        type="button"
                        aria-pressed={exportApprovalScope === 'all'}
                        onClick={() => setExportApprovalScope('all')}
                        className={`rounded-lg py-2 px-3 text-xs font-semibold transition-colors ${
                          exportApprovalScope === 'all'
                            ? 'bg-red-600 text-white shadow-sm'
                            : 'text-text-secondary hover:text-text-primary'
                        }`}
                      >
                        All Active Logs
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted mb-1.5">
                      Date Scope
                    </label>
                    <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-border-subtle bg-surface-muted p-1">
                      {[
                        { id: 'today', label: isViewingToday ? 'Today' : formatDisplayDate(selectedDate) },
                        { id: 'filtered', label: 'Filtered View' },
                        { id: 'all', label: 'All Dates' },
                      ].map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={exportDateScope === opt.id}
                          onClick={() => setExportDateScope(opt.id)}
                          className={`rounded-lg py-2 px-2 text-xs font-semibold transition-colors ${
                            exportDateScope === opt.id
                              ? 'bg-red-600 text-white shadow-sm'
                              : 'text-text-secondary hover:text-text-primary'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Live Summary Preview */}
                  <div className="rounded-xl border border-border-subtle bg-surface-muted/60 p-4 space-y-2 text-xs tabular-nums">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted">
                      Report Summary Preview
                    </p>
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <div className="flex justify-between">
                        <span className="text-text-muted">Rows:</span>
                        <span className="font-semibold text-text-primary">{exportSummary.total}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-text-muted">Daily Passes:</span>
                        <span className="font-semibold text-text-primary">{exportSummary.dailyPassCount}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-text-muted">Approved:</span>
                        <span className="font-semibold text-emerald-500">{exportSummary.approvedCount}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-text-muted">Pending:</span>
                        <span className="font-semibold text-amber-500">{exportSummary.pendingCount}</span>
                      </div>
                    </div>
                    <div className="border-t border-border-subtle pt-2 flex items-center justify-between">
                      <span className="font-semibold text-text-secondary">Total Daily Pass Revenue:</span>
                      <span className="text-sm font-bold text-accent">PHP {exportSummary.revenue.toFixed(2)}</span>
                    </div>
                  </div>

                  {exportSummary.total === 0 && (
                    <p className="text-xs text-amber-500">
                      No records match this selection. Switch to &ldquo;All Active Logs&rdquo; or &ldquo;All Dates&rdquo; to include more entries.
                    </p>
                  )}
                </div>

                <div className="flex gap-3 pt-2 border-t border-border-subtle">
                  <button
                    type="button"
                    disabled={downloading}
                    onClick={closeExportModal}
                    className="flex-1 py-2.5 rounded-xl border border-border-default bg-surface hover:bg-surface-muted disabled:opacity-50 text-text-secondary text-sm font-semibold transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={downloading || exportSummary.total === 0}
                    onClick={handleDownloadLogs}
                    className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold transition-colors"
                  >
                    <Download size={15} aria-hidden="true" />
                    <span>{downloading ? 'Preparing PDF...' : 'Download PDF'}</span>
                  </button>
                </div>
              </Motion.div>
            </Motion.div>
          )}
        </AnimatePresence>,
        document.body
      ) : null}

      <ChangeRequestModal
        mode="request"
        isOpen={changeRequestModal.open}
        onClose={closeChangeRequestModal}
        log={changeRequestModal.log}
        action={changeRequestModal.action}
        proposed={changeRequestModal.proposed}
        onSubmit={handleSubmitChangeRequest}
        isSubmitting={submittingRequest}
        maxDate={todayDateStr}
      />

      <ChangeRequestModal
        mode="reason"
        isOpen={reasonModal.open}
        onClose={() => {
          if (updating) return;
          setReasonModal({ open: false, logId: null, payload: null });
        }}
        onSubmit={(data) => handleReasonSubmit(data.reason)}
        isSubmitting={updating}
        maxDate={todayDateStr}
      />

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
