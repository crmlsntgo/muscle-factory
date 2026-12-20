import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { motion as Motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  Ban,
  Bell,
  CalendarClock,
  Check,
  ClipboardList,
  Copy,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  Lock,
  Megaphone,
  Newspaper,
  RefreshCw,
  Send,
  Settings2,
  ShieldAlert,
  Sparkles,
  Trash2,
  Unlock,
  Wrench,
  X,
} from 'lucide-react';
import {
  createNotification,
  deleteNotification,
  getBroadcastNotifications,
  getGymLogs,
  getVoidableGymLogCount,
  voidGymLogs,
} from '../services/firestoreService';
import { useLockdown } from '../context/useLockdown';
import { UNLOCK_PATH_PREFIX } from '../utils/lockdownConfig';
import ConfirmModal from '../components/Common/ConfirmModal';
import { useAuth } from '../context/AuthContext';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const ALERT_TYPE_OPTIONS = [
  { value: 'promotion', label: 'Promotion', Icon: Sparkles },
  { value: 'gym-news', label: 'Gym News', Icon: Newspaper },
  { value: 'schedule', label: 'Schedule / Hours', Icon: CalendarClock },
  { value: 'maintenance', label: 'Maintenance', Icon: Wrench },
];

const AUDIENCE_OPTIONS = [
  { value: 'all', label: 'All Users' },
  { value: 'admin', label: 'Admins Only' },
];

const CTRL_CHAR_CODES = [
  0, 1, 2, 3, 4, 5, 6, 7, 8, 11, 12, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 127,
];
const CTRL_CHARS_RE = new RegExp(`[${CTRL_CHAR_CODES.map((c) => `\\x${c.toString(16).padStart(2, '0')}`).join('')}]`, 'g');
const stripControlChars = (value) => value.replace(CTRL_CHARS_RE, '').replace(/[\r\n]/g, '');
const stripControlCharsKeepNewlines = (value) =>
  value.replace(CTRL_CHARS_RE, '').replace(/\r\n?/g, '\n');

const getLocalTodayStr = () => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const getAlertMeta = (type) =>
  ALERT_TYPE_OPTIONS.find((option) => option.value === type) || ALERT_TYPE_OPTIONS[1];

const getAudienceLabel = (role) => (role === 'admin' ? 'Admins Only' : 'All Users');

const formatBroadcastDate = (value) => {
  if (!value) return '—';

  let ms = 0;
  if (typeof value === 'number') {
    ms = value;
  } else if (typeof value === 'string') {
    const parsed = Date.parse(value);
    if (!Number.isNaN(parsed)) ms = parsed;
  } else if (value instanceof Date) {
    ms = value.getTime();
  } else if (typeof value.toMillis === 'function') {
    ms = value.toMillis();
  } else if (typeof value.seconds === 'number') {
    ms = value.seconds * 1000 + Math.floor((value.nanoseconds || 0) / 1_000_000);
  }

  if (!ms || Number.isNaN(ms)) return '—';
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
};

const isTrivialPin = (pin) => {
  if (!/^\d{6}$/.test(pin)) return false;
  return /^(\d)\1{5}$/.test(pin) || pin === '123456' || pin === '654321';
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

const initialBroadcastForm = {
  type: 'promotion',
  audience: 'all',
  title: '',
  message: '',
};

const initialBroadcastErrors = {
  title: '',
  message: '',
};

export default function AdminControlPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { lockdownActive, unlockPath, activateLockdown, rotateUnlockToken } = useLockdown();
  const shouldReduce = useReducedMotion();

  const [logs, setLogs] = useState([]);
  const [broadcasts, setBroadcasts] = useState([]);
  const [broadcastFallback, setBroadcastFallback] = useState(false);
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const [voidModalOpen, setVoidModalOpen] = useState(false);
  const [voidScope, setVoidScope] = useState('today');
  const [voidConfirmText, setVoidConfirmText] = useState('');
  const [clearing, setClearing] = useState(false);
  const [lastVoidSummary, setLastVoidSummary] = useState(null);

  const [lockdownModalOpen, setLockdownModalOpen] = useState(false);
  const [lockdownPin, setLockdownPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showLockdownPin, setShowLockdownPin] = useState(false);
  const [showConfirmPin, setShowConfirmPin] = useState(false);
  const [pinErrors, setPinErrors] = useState({ pin: '', confirm: '' });
  const [activatingLockdown, setActivatingLockdown] = useState(false);

  const [unlockPathRevealed, setUnlockPathRevealed] = useState(false);
  const [pendingUnlockToken, setPendingUnlockToken] = useState('');
  const [lockdownLinkConfirmed, setLockdownLinkConfirmed] = useState(false);
  const [copiedKey, setCopiedKey] = useState('');

  const [broadcastForm, setBroadcastForm] = useState(initialBroadcastForm);
  const [broadcastErrors, setBroadcastErrors] = useState(initialBroadcastErrors);
  const [broadcasting, setBroadcasting] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const mountedRef = useRef(true);
  const copyTimerRef = useRef(null);
  const todayDateStr = useMemo(() => getLocalTodayStr(), []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const fetchOverview = useCallback(async ({ silent = false } = {}) => {
    if (silent) {
      setIsRefreshing(true);
    } else {
      setLoading(true);
    }

    try {
      const [logsResult, broadcastsResult] = await Promise.allSettled([
        getGymLogs(),
        getBroadcastNotifications(),
      ]);

      if (!mountedRef.current) return;

      if (logsResult.status === 'fulfilled') {
        setLogs(logsResult.value);
      } else {
        console.error('Failed to load gym logs overview');
        toast.error('Failed to load gym logs overview');
      }

      if (broadcastsResult.status === 'fulfilled') {
        const payload = broadcastsResult.value;
        setBroadcasts(Array.isArray(payload?.rows) ? payload.rows : []);
        setBroadcastFallback(Boolean(payload?.fromFallback));
      } else {
        console.error('Failed to load broadcast history');
        toast.error('Failed to load broadcast history');
      }
    } finally {
      if (mountedRef.current) {
        setLoading(false);
        setIsRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    fetchOverview();
  }, [fetchOverview]);

  const activeLogs = useMemo(() => logs.filter((log) => log.status !== 'void'), [logs]);
  const activeLogCount = activeLogs.length;

  const todayActiveCount = useMemo(
    () => activeLogs.filter((log) => log.date === todayDateStr).length,
    [activeLogs, todayDateStr]
  );

  const inGymToday = useMemo(
    () =>
      activeLogs.filter(
        (log) => log.date === todayDateStr && log.timeIn && !log.timeOut
      ).length,
    [activeLogs, todayDateStr]
  );

  const pendingApprovalCount = useMemo(
    () => activeLogs.filter((log) => !log.approved).length,
    [activeLogs]
  );

  const scopedVoidRows = useMemo(
    () =>
      voidScope === 'today'
        ? activeLogs.filter((log) => log.date === todayDateStr)
        : activeLogs,
    [activeLogs, voidScope, todayDateStr]
  );

  const scopedVoidCount = scopedVoidRows.length;
  const scopedOpenCount = useMemo(
    () => scopedVoidRows.filter((log) => log.timeIn && !log.timeOut).length,
    [scopedVoidRows]
  );
  const scopedPendingCount = useMemo(
    () => scopedVoidRows.filter((log) => !log.approved).length,
    [scopedVoidRows]
  );

  const copyText = async (text, key) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      if (!mountedRef.current) return;
      setCopiedKey(key);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => {
        if (mountedRef.current) setCopiedKey('');
      }, 1600);
    } catch {
      console.error('Failed to copy to clipboard');
      toast.error('Unable to copy to clipboard');
    }
  };

  const openVoidModal = () => {
    if (lockdownActive || activeLogCount === 0 || clearing) return;
    setVoidScope('today');
    setVoidConfirmText('');
    setVoidModalOpen(true);
  };

  const closeVoidModal = useCallback(() => {
    if (clearing) return;
    setVoidModalOpen(false);
  }, [clearing]);

  useModalBehavior(voidModalOpen, closeVoidModal, clearing);

  const handleVoidConfirm = async () => {
    if (clearing) return;
    if (voidConfirmText.trim().toUpperCase() !== 'VOID') {
      toast.error('Type VOID to confirm bulk voiding');
      return;
    }

    const scope = voidScope;
    const scopeDate = scope === 'today' ? todayDateStr : null;
    setClearing(true);
    try {
      let countToVoid = 0;
      try {
        countToVoid = await getVoidableGymLogCount({ date: scopeDate });
      } catch {
        console.error('Failed to re-verify voidable log count');
        toast.error('Failed to verify active gym logs');
        return;
      }

      if (!countToVoid) {
        if (mountedRef.current) {
          setVoidModalOpen(false);
          toast('No active entries to void in this scope');
        }
        await fetchOverview({ silent: true });
        return;
      }

      const voided = await voidGymLogs({ date: scopeDate });
      if (!mountedRef.current) return;

      setLastVoidSummary({
        scope,
        count: voided,
        at: new Date().toLocaleString('en-US', {
          month: 'short',
          day: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
        }),
      });
      setVoidModalOpen(false);
      setVoidConfirmText('');

      if (voided === 0) {
        toast('No entries to void');
      } else {
        toast.success(`Voided ${voided} gym log ${voided === 1 ? 'entry' : 'entries'}`);
      }

      await fetchOverview({ silent: true });
    } catch {
      console.error('Failed to void gym logs');
      toast.error('Failed to void gym logs');
    } finally {
      if (mountedRef.current) setClearing(false);
    }
  };

  const openLockdownModal = () => {
    if (lockdownActive) {
      toast('Lockdown is already active');
      return;
    }
    const freshToken = rotateUnlockToken();
    setPendingUnlockToken(freshToken);
    setLockdownLinkConfirmed(false);
    setUnlockPathRevealed(false);
    setLockdownModalOpen(true);
  };

  const closeLockdownModal = useCallback(() => {
    if (activatingLockdown) return;
    setLockdownModalOpen(false);
    setLockdownPin('');
    setConfirmPin('');
    setShowLockdownPin(false);
    setShowConfirmPin(false);
    setPinErrors({ pin: '', confirm: '' });
    setPendingUnlockToken('');
    setLockdownLinkConfirmed(false);
  }, [activatingLockdown]);

  useModalBehavior(lockdownModalOpen, closeLockdownModal, activatingLockdown);

  const handleActivateLockdown = (e) => {
    e.preventDefault();
    if (activatingLockdown) return;

    const nextErrors = { pin: '', confirm: '' };
    if (!/^\d{6}$/.test(lockdownPin)) {
      nextErrors.pin = 'PIN must be exactly 6 digits.';
    }
    if (!/^\d{6}$/.test(confirmPin)) {
      nextErrors.confirm = 'Confirm the 6-digit PIN.';
    } else if (lockdownPin !== confirmPin) {
      nextErrors.confirm = 'PIN confirmation does not match.';
    }

    if (nextErrors.pin || nextErrors.confirm) {
      setPinErrors(nextErrors);
      toast.error(nextErrors.pin || nextErrors.confirm);
      return;
    }

    if (!pendingUnlockToken) {
      toast.error('Generate an unlock link before activating lockdown');
      return;
    }

    if (!lockdownLinkConfirmed) {
      toast.error('Confirm that you have copied or saved the unlock link');
      return;
    }

    setPinErrors({ pin: '', confirm: '' });
    setActivatingLockdown(true);
    try {
      const activated = activateLockdown(lockdownPin, pendingUnlockToken);
      if (!activated) {
        toast.error('Failed to activate lockdown');
        return;
      }

      toast.success('Lockdown activated');
      setLockdownModalOpen(false);
      setLockdownPin('');
      setConfirmPin('');
      setShowLockdownPin(false);
      setShowConfirmPin(false);
      setPendingUnlockToken('');
      setLockdownLinkConfirmed(false);
      navigate('/gym-logs', { replace: true });
    } finally {
      if (mountedRef.current) setActivatingLockdown(false);
    }
  };

  const handleBroadcastChange = (key, value) => {
    let nextValue = value;
    if (key === 'title') nextValue = stripControlChars(value).slice(0, 80);
    if (key === 'message') nextValue = stripControlCharsKeepNewlines(value).slice(0, 500);

    setBroadcastForm((prev) => ({ ...prev, [key]: nextValue }));
    if (key === 'title' || key === 'message') {
      setBroadcastErrors((prev) => ({ ...prev, [key]: '' }));
    }
  };

  const handleBroadcastSend = async (e) => {
    e.preventDefault();
    if (broadcasting) return;

    const title = broadcastForm.title.trim();
    const message = broadcastForm.message.trim();
    const nextErrors = { title: '', message: '' };

    if (!title) nextErrors.title = 'Alert title is required.';
    if (!message) nextErrors.message = 'Alert message is required.';

    if (nextErrors.title || nextErrors.message) {
      setBroadcastErrors(nextErrors);
      toast.error(nextErrors.title || nextErrors.message);
      return;
    }

    setBroadcastErrors(initialBroadcastErrors);
    setBroadcasting(true);
    try {
      const createdId = await createNotification({
        recipientRole: broadcastForm.audience,
        type: broadcastForm.type,
        title,
        message,
        metadata: {
          broadcast: true,
          sentByAdminUid: user?.uid || null,
        },
      });

      if (!mountedRef.current) return;

      if (String(createdId || '').startsWith('local-')) {
        toast(
          'Saved locally only — live users were not notified. Check connection or permissions.',
          {
            icon: <AlertTriangle size={16} className="text-amber-500" aria-hidden="true" />,
            duration: 6000,
            style: {
              border: '1px solid rgba(245,158,11,0.4)',
              background: 'rgba(245,158,11,0.12)',
              color: '#f59e0b',
            },
          }
        );
      } else {
        toast.success(
          broadcastForm.audience === 'admin'
            ? 'Broadcast sent to admins only'
            : 'Broadcast sent to all users'
        );
      }

      setBroadcastForm((prev) => ({
        ...prev,
        title: '',
        message: '',
      }));

      await fetchOverview({ silent: true });
    } catch {
      console.error('Failed to send broadcast notification');
      toast.error('Failed to send broadcast notification');
    } finally {
      if (mountedRef.current) setBroadcasting(false);
    }
  };

  const handleDeleteOpen = (item) => {
    if (lockdownActive) return;
    setDeleteTarget(item);
  };

  const handleDeleteCancel = useCallback(() => {
    if (deleting) return;
    setDeleteTarget(null);
  }, [deleting]);

  const handleDeleteConfirm = async () => {
    if (!deleteTarget || deleting) return;

    const targetId = deleteTarget.id;
    setDeleting(true);
    try {
      await deleteNotification(targetId);
      if (!mountedRef.current) return;
      setBroadcasts((prev) => prev.filter((item) => item.id !== targetId));
      setDeleteTarget(null);
      toast.success('Broadcast deleted');
      await fetchOverview({ silent: true });
    } catch (err) {
      console.error('Failed to delete broadcast');
      const knownMessages = {
        'invalid-notification-id': 'This broadcast could not be identified.',
        'permission-denied': 'You do not have permission to delete broadcasts.',
      };
      toast.error(knownMessages[err?.code] || 'Failed to delete broadcast');
    } finally {
      if (mountedRef.current) setDeleting(false);
    }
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

  const previewTypeMeta = getAlertMeta(broadcastForm.type);
  const PreviewIcon = previewTypeMeta.Icon;
  const previewTitle = broadcastForm.title.trim() || 'Your alert title appears here';
  const previewMessage =
    broadcastForm.message.trim() ||
    'Write a short, clear message so members know what is happening at Muscle Factory.';

  const pendingUnlockPath = pendingUnlockToken
    ? `${UNLOCK_PATH_PREFIX}${pendingUnlockToken}`
    : '';
  const unlockOrigin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin.replace(/\/+$/, '')
      : '';
  const pendingUnlockUrl = pendingUnlockPath ? `${unlockOrigin}${pendingUnlockPath}` : '';
  const displayUnlockPath = unlockPath;

  const handleCopyUnlockPath = () => {
    copyText(displayUnlockPath, 'unlock-path');
  };

  const handleCopyPendingUnlockPath = () => {
    if (!pendingUnlockUrl) return;
    copyText(pendingUnlockUrl, 'lockdown-modal-path');
  };

  const handleRotateUnlockPath = () => {
    if (lockdownActive) return;
    const nextToken = rotateUnlockToken();
    if (!nextToken) {
      toast.error('Unable to rotate unlock link');
      return;
    }
    setUnlockPathRevealed(true);
    toast.success('Unlock link rotated');
  };

  const pinHintVisible = isTrivialPin(lockdownPin);
  const voidConfirmValid = voidConfirmText.trim().toUpperCase() === 'VOID';

  return (
    <div className="space-y-8">
      <Motion.div {...fadeIn(0)}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-accent">
              <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
              ADMINISTRATION · OPERATIONS
            </p>
            <h1 className="mt-1 text-2xl font-bold text-text-primary flex items-center gap-2.5">
              <ShieldAlert size={22} className="text-accent" aria-hidden="true" />
              Admin Control
            </h1>
            <p className="mt-1 text-sm text-text-secondary">
              Manage daily attendance resets, front-desk terminal lockdown, and member broadcasts.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => fetchOverview({ silent: true })}
              disabled={isRefreshing || loading}
              aria-label="Refresh admin overview"
              title="Refresh admin overview"
              className="inline-flex items-center justify-center rounded-xl border border-border-default bg-surface p-2.5 text-text-secondary transition-colors hover:border-accent hover:text-accent disabled:opacity-50"
            >
              <RefreshCw size={16} className={isRefreshing ? 'animate-spin' : ''} aria-hidden="true" />
            </button>
          </div>
        </div>
      </Motion.div>

      {loading ? (
        <div className="flex items-center justify-center h-64">
          <div className="animate-spin rounded-full h-8 w-8 border-2 border-accent border-t-transparent" />
        </div>
      ) : (
        <>
          <Motion.div {...fadeIn(0.04)}>
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              <div className="relative overflow-hidden rounded-2xl bg-surface border border-border-subtle p-5 shadow-sm">
                <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-red-600" />
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted flex items-center gap-1.5">
                  <ClipboardList size={14} aria-hidden="true" />
                  Active Gym Logs
                </p>
                <p className="mt-1 text-2xl font-black tabular-nums text-text-primary">{activeLogCount}</p>
                <p className="mt-0.5 text-xs text-text-muted tabular-nums">
                  {todayActiveCount} active today
                </p>
              </div>

              <div className="rounded-2xl bg-surface border border-border-subtle p-5 shadow-sm">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted">
                    In Gym Today
                  </p>
                  <span className="relative flex h-2.5 w-2.5" aria-hidden="true">
                    {inGymToday > 0 && (
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                    )}
                    <span
                      className={`relative inline-flex rounded-full h-2.5 w-2.5 ${
                        inGymToday > 0 ? 'bg-emerald-500' : 'bg-text-muted/40'
                      }`}
                    />
                  </span>
                </div>
                <p className="mt-1 text-2xl font-black tabular-nums text-text-primary">{inGymToday}</p>
                <p className="mt-0.5 text-xs text-text-muted">Open check-ins today</p>
              </div>

              <button
                type="button"
                onClick={() => navigate('/gym-logs')}
                className="text-left rounded-2xl bg-surface border border-border-subtle p-5 shadow-sm transition-colors hover:border-accent"
              >
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-amber-500" aria-hidden="true" />
                  Pending Approval
                </p>
                <p className="mt-1 text-2xl font-black tabular-nums text-text-primary">{pendingApprovalCount}</p>
                <p className="mt-0.5 text-xs text-text-muted">
                  {pendingApprovalCount > 0 ? 'Review in Gym Logs' : 'All approved'}
                </p>
              </button>

              <div className="rounded-2xl bg-surface border border-border-subtle p-5 shadow-sm">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted flex items-center gap-1.5">
                  {lockdownActive ? (
                    <Lock size={14} aria-hidden="true" />
                  ) : (
                    <Unlock size={14} aria-hidden="true" />
                  )}
                  Terminal Lockdown
                </p>
                <p
                  className={`mt-1 text-2xl font-black ${
                    lockdownActive ? 'text-red-600' : 'text-emerald-500'
                  }`}
                >
                  {lockdownActive ? 'Active' : 'Unlocked'}
                </p>
                <p className="mt-0.5 text-xs text-text-muted">Browser kiosk lock</p>
              </div>
            </div>
          </Motion.div>

          <Motion.div {...fadeIn(0.08)}>
            <section className="rounded-2xl bg-surface border border-border-subtle p-5 sm:p-6 shadow-sm space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle pb-3.5">
                <div className="flex items-center gap-2">
                  <Settings2 size={18} className="text-accent" aria-hidden="true" />
                  <h2 className="text-base font-bold text-text-primary">System Management</h2>
                </div>
                <span className="inline-flex items-center rounded-full border border-border-subtle bg-surface-muted px-3 py-1 text-xs font-medium text-text-secondary tabular-nums">
                  {activeLogCount} active {activeLogCount === 1 ? 'log' : 'logs'}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <button
                  type="button"
                  onClick={() => navigate('/gym-logs')}
                  className="flex items-start gap-3 rounded-xl border border-border-subtle bg-surface-muted/50 p-4 text-left transition-colors hover:border-accent"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-subtle text-accent">
                    <ClipboardList size={18} aria-hidden="true" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-bold text-text-primary">View Gym Logs</span>
                    <span className="mt-0.5 block text-xs text-text-muted">
                      Open attendance records, approvals, and the Voided tab.
                    </span>
                  </span>
                </button>

                <button
                  type="button"
                  onClick={openVoidModal}
                  disabled={lockdownActive || activeLogCount === 0 || clearing}
                  title={
                    lockdownActive
                      ? 'Voiding is disabled while lockdown is active'
                      : activeLogCount === 0
                        ? 'No active gym logs to void'
                        : 'Void gym logs'
                  }
                  className="flex items-start gap-3 rounded-xl border border-red-500/30 bg-[rgba(239,68,68,0.06)] p-4 text-left transition-colors hover:border-red-500/60 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-subtle text-danger">
                    <Ban size={18} aria-hidden="true" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-bold text-text-primary">
                      {clearing ? 'Voiding...' : 'Void Gym Logs'}
                    </span>
                    <span className="mt-0.5 block text-xs text-text-muted">
                      Reset today&apos;s or all active logs for the next day.
                    </span>
                  </span>
                </button>

                <button
                  type="button"
                  onClick={openLockdownModal}
                  disabled={lockdownActive}
                  title={lockdownActive ? 'Lockdown is already active' : 'Activate terminal lockdown'}
                  className="flex items-start gap-3 rounded-xl border border-border-subtle bg-surface-muted/50 p-4 text-left transition-colors hover:border-accent disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-subtle text-accent">
                    {lockdownActive ? (
                      <Lock size={18} aria-hidden="true" />
                    ) : (
                      <ShieldAlert size={18} aria-hidden="true" />
                    )}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-bold text-text-primary">
                      {lockdownActive ? 'Lockdown Active' : 'Activate Lockdown'}
                    </span>
                    <span className="mt-0.5 block text-xs text-text-muted">
                      Restrict this browser to Gym Logs until the PIN is entered.
                    </span>
                  </span>
                </button>
              </div>

              {lastVoidSummary ? (
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-emerald-500/25 bg-[rgba(16,185,129,0.08)] px-4 py-2.5 text-xs text-text-primary">
                  <Check size={14} className="text-emerald-500 shrink-0" aria-hidden="true" />
                  <span className="tabular-nums">
                    Last bulk void: <strong>{lastVoidSummary.count}</strong>{' '}
                    {lastVoidSummary.count === 1 ? 'entry' : 'entries'} voided (
                    {lastVoidSummary.scope === 'today' ? `Today only · ${todayDateStr}` : 'All active dates'})
                    at {lastVoidSummary.at}.
                  </span>
                </div>
              ) : null}

              <div className="rounded-xl border border-border-subtle bg-surface-muted/60 p-3.5 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted">
                    <Unlock size={13} aria-hidden="true" />
                    Unlock Path
                  </span>
                  <code className="flex-1 min-w-[140px] truncate rounded-lg border border-border-default bg-surface px-2.5 py-1 font-mono text-xs text-text-primary">
                    {unlockPathRevealed ? displayUnlockPath : '••••••••••••••'}
                  </code>
                  <button
                    type="button"
                    onClick={() => setUnlockPathRevealed((prev) => !prev)}
                    aria-label={unlockPathRevealed ? 'Hide unlock path' : 'Show unlock path'}
                    title={unlockPathRevealed ? 'Hide unlock path' : 'Show unlock path'}
                    className="rounded-lg border border-border-default bg-surface p-1.5 text-text-secondary transition-colors hover:border-accent hover:text-accent"
                  >
                    {unlockPathRevealed ? (
                      <EyeOff size={14} aria-hidden="true" />
                    ) : (
                      <Eye size={14} aria-hidden="true" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyUnlockPath}
                    aria-label="Copy unlock path"
                    title={copiedKey === 'unlock-path' ? 'Copied' : 'Copy unlock path'}
                    className="rounded-lg border border-border-default bg-surface p-1.5 text-text-secondary transition-colors hover:border-accent hover:text-accent"
                  >
                    {copiedKey === 'unlock-path' ? (
                      <Check size={14} className="text-emerald-500" aria-hidden="true" />
                    ) : (
                      <Copy size={14} aria-hidden="true" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleRotateUnlockPath}
                    disabled={lockdownActive}
                    aria-label="Rotate unlock link"
                    title={lockdownActive ? 'Unlock link is locked while lockdown is active' : 'Rotate unlock link'}
                    className="rounded-lg border border-border-default bg-surface p-1.5 text-text-secondary transition-colors hover:border-accent hover:text-accent disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <RefreshCw size={14} aria-hidden="true" />
                  </button>
                </div>
                <p className="text-xs text-text-muted">
                  One-time link. Keep this path private for unlocking; it rotates after every use.
                </p>
              </div>
            </section>
          </Motion.div>

          <Motion.div {...fadeIn(0.12)}>
            <section className="rounded-2xl bg-surface border border-border-subtle p-5 sm:p-6 shadow-sm space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle pb-3.5">
                <div className="flex items-center gap-2">
                  <Megaphone size={18} className="text-accent" aria-hidden="true" />
                  <h2 className="text-base font-bold text-text-primary">
                    Promotions &amp; Gym News Broadcast
                  </h2>
                </div>
                <span className="inline-flex items-center rounded-full border border-border-subtle bg-surface-muted px-3 py-1 text-xs font-medium text-text-secondary">
                  Notification bell delivery
                </span>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <form noValidate onSubmit={handleBroadcastSend} className="lg:col-span-7 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="broadcast-type"
                        className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted mb-1.5"
                      >
                        Alert Type
                      </label>
                      <select
                        id="broadcast-type"
                        value={broadcastForm.type}
                        onChange={(e) => handleBroadcastChange('type', e.target.value)}
                        className={inputClass}
                      >
                        {ALERT_TYPE_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value} className="bg-surface text-text-primary">
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <span id="broadcast-audience-label" className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted mb-1.5">
                        Audience
                      </span>
                      <div
                        role="group"
                        aria-labelledby="broadcast-audience-label"
                        className="grid grid-cols-2 gap-1 rounded-xl border border-border-subtle bg-surface-muted p-1"
                      >
                        {AUDIENCE_OPTIONS.map((option) => (
                          <button
                            key={option.value}
                            type="button"
                            aria-pressed={broadcastForm.audience === option.value}
                            onClick={() => handleBroadcastChange('audience', option.value)}
                            className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                              broadcastForm.audience === option.value
                                ? 'bg-red-600 text-white shadow-sm'
                                : 'text-text-secondary hover:text-text-primary'
                            }`}
                          >
                            {option.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <label
                        htmlFor="broadcast-title"
                        className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted"
                      >
                        Title <span className="text-danger" aria-hidden="true">*</span>
                      </label>
                      <span className="text-[11px] tabular-nums text-text-muted">
                        {broadcastForm.title.length}/80
                      </span>
                    </div>
                    <input
                      id="broadcast-title"
                      type="text"
                      maxLength={80}
                      autoComplete="off"
                      value={broadcastForm.title}
                      onChange={(e) => handleBroadcastChange('title', e.target.value)}
                      className={`${inputClass} ${broadcastErrors.title ? 'border-danger focus:ring-danger' : ''}`}
                      placeholder="e.g. Holiday Hours This Weekend"
                      aria-invalid={!!broadcastErrors.title}
                      aria-describedby={broadcastErrors.title ? 'broadcast-title-error' : undefined}
                      required
                    />
                    {broadcastErrors.title ? (
                      <p id="broadcast-title-error" role="alert" className="mt-1 text-xs text-danger">
                        {broadcastErrors.title}
                      </p>
                    ) : null}
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <label
                        htmlFor="broadcast-message"
                        className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted"
                      >
                        Message <span className="text-danger" aria-hidden="true">*</span>
                      </label>
                      <span className="text-[11px] tabular-nums text-text-muted">
                        {broadcastForm.message.length}/500
                      </span>
                    </div>
                    <textarea
                      id="broadcast-message"
                      rows={5}
                      maxLength={500}
                      value={broadcastForm.message}
                      onChange={(e) => handleBroadcastChange('message', e.target.value)}
                      className={`${inputClass} resize-y ${broadcastErrors.message ? 'border-danger focus:ring-danger' : ''}`}
                      placeholder="Write a clear update for the Muscle Factory community."
                      aria-invalid={!!broadcastErrors.message}
                      aria-describedby={broadcastErrors.message ? 'broadcast-message-error' : undefined}
                      required
                    />
                    {broadcastErrors.message ? (
                      <p id="broadcast-message-error" role="alert" className="mt-1 text-xs text-danger">
                        {broadcastErrors.message}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex items-center justify-end pt-1">
                    <button
                      type="submit"
                      disabled={broadcasting}
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-red-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm shadow-red-600/20 transition-colors hover:bg-red-500 disabled:opacity-50 disabled:cursor-not-allowed w-full sm:w-auto"
                    >
                      <Send size={15} aria-hidden="true" />
                      <span>
                        {broadcasting
                          ? 'Sending...'
                          : broadcastForm.audience === 'admin'
                            ? 'Send to Admins Only'
                            : 'Send to All Users'}
                      </span>
                    </button>
                  </div>
                </form>

                <div className="lg:col-span-5 min-w-0">
                  <div className="rounded-2xl border border-border-subtle bg-surface-muted/50 p-4 space-y-3 h-full min-w-0">
                    <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted">
                      <Bell size={14} className="text-accent" aria-hidden="true" />
                      Live Bell Preview
                    </div>

                    <div className="rounded-xl border border-border-subtle bg-surface p-4 shadow-sm space-y-2.5 min-w-0 overflow-hidden">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/25 bg-accent-subtle px-2.5 py-0.5 text-[11px] font-semibold text-accent">
                          <PreviewIcon size={12} aria-hidden="true" />
                          {previewTypeMeta.label}
                        </span>
                        <span className="inline-flex items-center rounded-full border border-border-subtle bg-surface-muted px-2.5 py-0.5 text-[11px] font-medium text-text-secondary">
                          {getAudienceLabel(broadcastForm.audience)}
                        </span>
                      </div>
                      <p
                        className={`text-sm font-bold min-w-0 max-w-full break-words [overflow-wrap:anywhere] ${
                          broadcastForm.title.trim() ? 'text-text-primary' : 'text-text-muted'
                        }`}
                      >
                        {previewTitle}
                      </p>
                      <p
                        className={`text-xs leading-relaxed min-w-0 max-w-full whitespace-pre-wrap break-words [overflow-wrap:anywhere] ${
                          broadcastForm.message.trim() ? 'text-text-secondary' : 'text-text-muted'
                        }`}
                      >
                        {previewMessage}
                      </p>
                      <p className="pt-1 text-[11px] text-text-muted tabular-nums border-t border-border-subtle">
                        Just now
                      </p>
                    </div>

                    <p className="text-[11px] text-text-muted flex items-start gap-1.5">
                      <Info size={13} className="shrink-0 mt-0.5" aria-hidden="true" />
                      Broadcasts are delivered through each user&apos;s notification bell.
                    </p>
                  </div>
                </div>
              </div>
            </section>
          </Motion.div>

          <Motion.div {...fadeIn(0.16)}>
            <section className="rounded-2xl bg-surface border border-border-subtle p-5 sm:p-6 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle pb-3.5">
                <div className="flex items-center gap-2">
                  <Newspaper size={18} className="text-accent" aria-hidden="true" />
                  <h2 className="text-base font-bold text-text-primary">Recent Broadcasts</h2>
                </div>
                <span className="inline-flex items-center rounded-full border border-border-subtle bg-surface-muted px-3 py-1 text-xs font-medium text-text-secondary tabular-nums">
                  {broadcasts.length} {broadcasts.length === 1 ? 'broadcast' : 'broadcasts'}
                </span>
              </div>

              {broadcastFallback ? (
                <div className="rounded-xl border border-amber-500/35 bg-[rgba(245,158,11,0.1)] p-3.5 flex items-start gap-2 text-xs text-amber-500">
                  <AlertTriangle size={15} className="shrink-0 mt-0.5" aria-hidden="true" />
                  <p>
                    Live Firestore broadcasts could not be fetched. Showing local fallback entries stored on this browser only.
                  </p>
                </div>
              ) : null}

              {broadcasts.length === 0 ? (
                <div className="p-12 text-center text-text-muted">
                  <Bell size={30} className="mx-auto mb-2 opacity-60" aria-hidden="true" />
                  <p className="font-semibold text-sm text-text-primary">No broadcasts sent yet.</p>
                  <p className="text-xs mt-1">
                    Send a promotion or gym news alert above to reach the notification bell.
                  </p>
                </div>
              ) : (
                <ul className="space-y-3">
                  {broadcasts.map((item) => {
                    const meta = getAlertMeta(item.type);
                    const TypeIcon = meta.Icon;
                    const isLocal = String(item.id || '').startsWith('local-');

                    return (
                      <li
                        key={item.id}
                        className="rounded-xl border border-border-subtle bg-surface-muted/50 p-4 space-y-2.5 min-w-0"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/25 bg-accent-subtle px-2.5 py-0.5 text-[11px] font-semibold text-accent">
                              <TypeIcon size={12} aria-hidden="true" />
                              {meta.label}
                            </span>
                            <span className="inline-flex items-center rounded-full border border-border-subtle bg-surface px-2.5 py-0.5 text-[11px] font-medium text-text-secondary">
                              {getAudienceLabel(item.recipientRole)}
                            </span>
                            {isLocal ? (
                              <span className="inline-flex items-center rounded-full border border-amber-500/25 bg-[rgba(245,158,11,0.14)] px-2 py-0.5 text-[10px] font-semibold text-amber-500">
                                Local only
                              </span>
                            ) : null}
                          </div>

                          <div className="flex items-center gap-2">
                            <span className="text-[11px] text-text-muted tabular-nums">
                              {formatBroadcastDate(item.createdAt)}
                            </span>
                            {!lockdownActive ? (
                              <button
                                type="button"
                                aria-label={`Delete broadcast ${item.title || ''}`.trim()}
                                title="Delete broadcast"
                                onClick={() => handleDeleteOpen(item)}
                                className="rounded-lg border border-red-500/30 bg-surface p-1.5 text-danger transition-colors hover:border-red-500/60 hover:bg-accent-subtle"
                              >
                                <Trash2 size={14} aria-hidden="true" />
                              </button>
                            ) : null}
                          </div>
                        </div>

                        <div className="min-w-0">
                          <p className="text-sm font-bold text-text-primary min-w-0 break-words [overflow-wrap:anywhere]">
                            {item.title || 'Untitled broadcast'}
                          </p>
                          <p className="mt-1 text-xs text-text-secondary leading-relaxed whitespace-pre-wrap min-w-0 break-words [overflow-wrap:anywhere] line-clamp-4">
                            {item.message || '—'}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </Motion.div>
        </>
      )}

      {voidModalOpen && typeof document !== 'undefined'
        ? createPortal(
            <div
              className="fixed inset-0 z-[300] flex items-center justify-center overflow-y-auto bg-black/60 backdrop-blur-sm p-4"
              onClick={closeVoidModal}
              role="dialog"
              aria-modal="true"
              aria-labelledby="void-logs-modal-title"
            >
              <div
                className="my-auto w-full max-w-lg space-y-5 rounded-2xl bg-surface border border-border-subtle p-6 shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-subtle text-danger">
                      <Ban size={18} aria-hidden="true" />
                    </span>
                    <div>
                      <h3 id="void-logs-modal-title" className="text-lg font-bold text-text-primary">
                        Void Gym Logs
                      </h3>
                      <p className="text-xs text-text-muted">
                        Choose the scope, then confirm with the safeguard phrase.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={clearing}
                    aria-label="Close void logs modal"
                    onClick={closeVoidModal}
                    className="rounded-lg p-1.5 text-text-secondary hover:bg-surface-muted disabled:opacity-40"
                  >
                    <X size={18} aria-hidden="true" />
                  </button>
                </div>

                <div className="space-y-2">
                  <span id="void-scope-label" className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted">
                    Void Scope
                  </span>
                  <div
                    role="group"
                    aria-labelledby="void-scope-label"
                    className="grid grid-cols-2 gap-1 rounded-xl border border-border-subtle bg-surface-muted p-1"
                  >
                    <button
                      type="button"
                      aria-pressed={voidScope === 'today'}
                      onClick={() => {
                        setVoidScope('today');
                        setVoidConfirmText('');
                      }}
                      className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                        voidScope === 'today'
                          ? 'bg-red-600 text-white shadow-sm'
                          : 'text-text-secondary hover:text-text-primary'
                      }`}
                    >
                      Today Only
                    </button>
                    <button
                      type="button"
                      aria-pressed={voidScope === 'all'}
                      onClick={() => {
                        setVoidScope('all');
                        setVoidConfirmText('');
                      }}
                      className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                        voidScope === 'all'
                          ? 'bg-red-600 text-white shadow-sm'
                          : 'text-text-secondary hover:text-text-primary'
                      }`}
                    >
                      All Active Dates
                    </button>
                  </div>
                  <p className="text-xs text-text-muted tabular-nums">
                    {voidScope === 'today' ? `Scope date: ${todayDateStr}` : 'Scope: every non-voided date'} ·{' '}
                    <strong className="text-text-primary">{scopedVoidCount}</strong>{' '}
                    non-voided {scopedVoidCount === 1 ? 'entry' : 'entries'} will be voided.
                  </p>
                </div>

                {scopedOpenCount > 0 || scopedPendingCount > 0 ? (
                  <div className="rounded-xl border border-amber-500/35 bg-[rgba(245,158,11,0.1)] p-3.5 flex items-start gap-2 text-xs text-amber-500">
                    <AlertTriangle size={15} className="shrink-0 mt-0.5" aria-hidden="true" />
                    <p className="tabular-nums">
                      This scope includes
                      {scopedOpenCount > 0 ? ` ${scopedOpenCount} open (In Gym) ` : ' '}
                      {scopedOpenCount > 0 && scopedPendingCount > 0 ? 'and' : ''}
                      {scopedPendingCount > 0 ? ` ${scopedPendingCount} pending-approval ` : ' '}
                      {scopedOpenCount + scopedPendingCount === 1 ? 'entry' : 'entries'}. Voiding closes them out of active reports.
                    </p>
                  </div>
                ) : null}

                <div>
                  <label
                    htmlFor="void-confirm-input"
                    className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted mb-1.5"
                  >
                    Type <span className="text-danger">VOID</span> to confirm{' '}
                    <span className="text-danger" aria-hidden="true">*</span>
                  </label>
                  <input
                    id="void-confirm-input"
                    type="text"
                    value={voidConfirmText}
                    onChange={(e) => setVoidConfirmText(stripControlChars(e.target.value).slice(0, 8))}
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="VOID"
                    className={`${inputClass} font-mono uppercase tracking-[0.2em]`}
                    aria-describedby="void-confirm-hint"
                  />
                  <p id="void-confirm-hint" className="mt-1 text-xs text-text-muted">
                    Voided logs are preserved under the Voided tab in Gym Logs and can be restored individually.
                  </p>
                </div>

                <div className="flex gap-3 pt-2 border-t border-border-subtle">
                  <button
                    type="button"
                    disabled={clearing}
                    onClick={closeVoidModal}
                    className="flex-1 py-2.5 rounded-xl border border-border-default bg-surface hover:bg-surface-muted disabled:opacity-50 text-text-secondary text-sm font-semibold transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={clearing || !voidConfirmValid || scopedVoidCount === 0}
                    onClick={handleVoidConfirm}
                    className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold transition-colors"
                  >
                    <Ban size={15} aria-hidden="true" />
                    <span>{clearing ? 'Voiding...' : 'Void Logs'}</span>
                  </button>
                </div>
              </div>
            </div>,
            document.body
          )
        : null}

      {lockdownModalOpen && typeof document !== 'undefined'
        ? createPortal(
            <div
              className="fixed inset-0 z-[300] flex items-center justify-center overflow-y-auto bg-black/60 backdrop-blur-sm p-4"
              onClick={closeLockdownModal}
              role="dialog"
              aria-modal="true"
              aria-labelledby="lockdown-modal-title"
            >
              <div
                className="my-auto w-full max-w-lg space-y-5 rounded-2xl bg-surface border border-border-subtle p-6 shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-subtle text-accent">
                      <Lock size={18} aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <h3 id="lockdown-modal-title" className="text-lg font-bold text-text-primary">
                        Activate Lockdown Mode
                      </h3>
                      <p className="text-xs text-text-muted">
                        Set a 6-digit PIN to restrict this browser session to Gym Logs.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={activatingLockdown}
                    aria-label="Close lockdown modal"
                    onClick={closeLockdownModal}
                    className="shrink-0 rounded-lg p-1.5 text-text-secondary hover:bg-surface-muted disabled:opacity-40"
                  >
                    <X size={18} aria-hidden="true" />
                  </button>
                </div>

                <form noValidate onSubmit={handleActivateLockdown} className="space-y-4">
                  <div>
                    <label
                      htmlFor="lockdown-pin"
                      className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted mb-1.5"
                    >
                      Secret 6-Digit PIN <span className="text-danger" aria-hidden="true">*</span>
                    </label>
                    <div className="relative">
                      <input
                        id="lockdown-pin"
                        type={showLockdownPin ? 'text' : 'password'}
                        inputMode="numeric"
                        autoComplete="new-password"
                        maxLength={6}
                        value={lockdownPin}
                        onChange={(e) => {
                          setLockdownPin(e.target.value.replace(/\D/g, '').slice(0, 6));
                          setPinErrors((prev) => ({ ...prev, pin: '' }));
                        }}
                        className={`${inputClass} pr-11 tracking-[0.35em] ${
                          pinErrors.pin ? 'border-danger focus:ring-danger' : ''
                        }`}
                        placeholder="••••••"
                        aria-invalid={!!pinErrors.pin}
                        aria-describedby={pinErrors.pin ? 'lockdown-pin-error' : undefined}
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowLockdownPin((prev) => !prev)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-primary transition-colors"
                        aria-label={showLockdownPin ? 'Hide PIN' : 'Show PIN'}
                      >
                        {showLockdownPin ? (
                          <EyeOff size={16} aria-hidden="true" />
                        ) : (
                          <Eye size={16} aria-hidden="true" />
                        )}
                      </button>
                    </div>
                    {pinErrors.pin ? (
                      <p id="lockdown-pin-error" role="alert" className="mt-1 text-xs text-danger">
                        {pinErrors.pin}
                      </p>
                    ) : null}
                  </div>

                  <div>
                    <label
                      htmlFor="lockdown-confirm-pin"
                      className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted mb-1.5"
                    >
                      Confirm PIN <span className="text-danger" aria-hidden="true">*</span>
                    </label>
                    <div className="relative">
                      <input
                        id="lockdown-confirm-pin"
                        type={showConfirmPin ? 'text' : 'password'}
                        inputMode="numeric"
                        autoComplete="new-password"
                        maxLength={6}
                        value={confirmPin}
                        onChange={(e) => {
                          setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 6));
                          setPinErrors((prev) => ({ ...prev, confirm: '' }));
                        }}
                        className={`${inputClass} pr-11 tracking-[0.35em] ${
                          pinErrors.confirm ? 'border-danger focus:ring-danger' : ''
                        }`}
                        placeholder="••••••"
                        aria-invalid={!!pinErrors.confirm}
                        aria-describedby={pinErrors.confirm ? 'lockdown-confirm-pin-error' : undefined}
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPin((prev) => !prev)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-primary transition-colors"
                        aria-label={showConfirmPin ? 'Hide PIN confirmation' : 'Show PIN confirmation'}
                      >
                        {showConfirmPin ? (
                          <EyeOff size={16} aria-hidden="true" />
                        ) : (
                          <Eye size={16} aria-hidden="true" />
                        )}
                      </button>
                    </div>
                    {pinErrors.confirm ? (
                      <p id="lockdown-confirm-pin-error" role="alert" className="mt-1 text-xs text-danger">
                        {pinErrors.confirm}
                      </p>
                    ) : null}
                  </div>

                  {pinHintVisible ? (
                    <div className="rounded-xl border border-amber-500/35 bg-[rgba(245,158,11,0.1)] p-3 flex items-start gap-2 text-xs text-amber-500">
                      <AlertTriangle size={14} className="shrink-0 mt-0.5" aria-hidden="true" />
                      <p>This PIN is easy to guess. Consider a less predictable 6-digit combination.</p>
                    </div>
                  ) : null}

                  <div className="rounded-xl border border-border-subtle bg-surface-muted/60 p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted">
                        <KeyRound size={13} aria-hidden="true" />
                        One-Time Unlock URL
                      </span>
                      <span className="rounded-full border border-amber-500/30 bg-[rgba(245,158,11,0.12)] px-2 py-0.5 text-[10px] font-semibold text-amber-500">
                        Works once
                      </span>
                    </div>
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2 min-w-0">
                      <input
                        type="text"
                        readOnly
                        value={pendingUnlockUrl || 'Generating secure link...'}
                        aria-label="One-time unlock URL"
                        onFocus={(e) => e.currentTarget.select()}
                        className="min-w-0 flex-1 rounded-lg border border-border-default bg-surface px-2.5 py-2 font-mono text-xs text-text-primary overflow-x-auto whitespace-nowrap select-all focus:outline-none focus:ring-2 focus:ring-red-500/25 focus:border-red-500"
                      />
                      <button
                        type="button"
                        onClick={handleCopyPendingUnlockPath}
                        disabled={!pendingUnlockUrl}
                        className="shrink-0 whitespace-nowrap inline-flex items-center justify-center gap-1.5 rounded-lg border border-border-default bg-surface px-3 py-2 text-xs font-semibold text-text-primary transition-colors hover:border-accent hover:text-accent disabled:opacity-50"
                      >
                        {copiedKey === 'lockdown-modal-path' ? (
                          <Check size={14} className="text-emerald-500" aria-hidden="true" />
                        ) : (
                          <Copy size={14} aria-hidden="true" />
                        )}
                        <span>{copiedKey === 'lockdown-modal-path' ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                    <p className="text-[11px] leading-relaxed text-text-muted">
                      Save this link now—it expires after unlock and stays hidden during lockdown.
                    </p>
                  </div>

                  <label className="flex items-start gap-2.5 rounded-xl border border-border-subtle bg-surface-subtle p-3 text-xs text-text-secondary cursor-pointer transition-colors hover:border-border-default hover:bg-surface-muted">
                    <input
                      type="checkbox"
                      checked={lockdownLinkConfirmed}
                      onChange={(e) => setLockdownLinkConfirmed(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-border-default text-accent focus:ring-accent"
                    />
                    <span>I have copied or saved this unlock link</span>
                  </label>

                  <div className="flex gap-3 pt-2 border-t border-border-subtle">
                    <button
                      type="button"
                      onClick={closeLockdownModal}
                      disabled={activatingLockdown}
                      className="flex-1 py-2.5 rounded-xl border border-border-default bg-surface hover:bg-surface-muted disabled:opacity-50 text-text-secondary text-sm font-semibold transition-colors"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={activatingLockdown || !pendingUnlockToken || !lockdownLinkConfirmed}
                      className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold transition-colors"
                    >
                      <Lock size={15} aria-hidden="true" />
                      <span>{activatingLockdown ? 'Activating...' : 'Confirm Lockdown'}</span>
                    </button>
                  </div>
                </form>
              </div>
            </div>,
            document.body
          )
        : null}

      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        onClose={handleDeleteCancel}
        onConfirm={handleDeleteConfirm}
        title="Delete Broadcast"
        message={
          deleteTarget
            ? `Are you sure you want to delete "${deleteTarget.title || 'this broadcast'}"? It will be removed from the Recent Broadcasts history${
                String(deleteTarget.id || '').startsWith('local-') ? ' on this browser' : ''
              }.`
            : ''
        }
        loading={deleting}
        confirmLabel="Delete Broadcast"
        loadingLabel="Deleting..."
      />
    </div>
  );
}
