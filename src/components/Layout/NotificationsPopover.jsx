import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { motion as Motion, useReducedMotion } from 'motion/react';
import {
  Bell,
  BellRing,
  CalendarClock,
  ChevronRight,
  CreditCard,
  Newspaper,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLockdown } from '../../context/useLockdown';
import {
  createNotificationIfMissing,
  getMemberships,
  getNotificationsForUser,
  markNotificationAsRead,
} from '../../services/firestoreService';

const MEMBER_SYSTEM_ALERTS = [];

const ATTENDANCE_NOTIFICATION_ROUTES = {
  'gym_log_change_request': '/gym-logs?tab=requests',
  'gym_log_change_request_resolved': '/gym-logs?tab=requests',
};

const getAttendanceNotificationRoute = (notification, isSuper) => {
  if (!notification?.type) return null;
  if (Object.prototype.hasOwnProperty.call(ATTENDANCE_NOTIFICATION_ROUTES, notification.type)) {
    return ATTENDANCE_NOTIFICATION_ROUTES[notification.type];
  }
  if (notification.type === 'gym_log_edit_alert' || notification.type === 'gym_log_override_alert') {
    return isSuper ? '/gym-logs?tab=audit' : '/gym-logs';
  }
  return null;
};

const NOTIFICATION_TYPE_META = {
  promotion: { label: 'Promotion', Icon: Sparkles },
  'gym-news': { label: 'Gym News', Icon: Newspaper },
  schedule: { label: 'Schedule', Icon: CalendarClock },
  maintenance: { label: 'Maintenance', Icon: Wrench },
  'membership-expiring': { label: 'Membership', Icon: CreditCard },
  'manual-member-alert': { label: 'Membership Alert', Icon: BellRing },
};

const getNotificationTypeMeta = (type) => {
  if (typeof type === 'string') {
    const meta = NOTIFICATION_TYPE_META[type];
    if (meta) return meta;
  }

  return { label: 'Notification', Icon: Bell };
};

const getAudienceLabel = (role) => {
  if (role === 'all') return 'All Users';
  if (role === 'admin') return 'Admins Only';
  return null;
};

const getDaysUntil = (dateString) => {
  if (!dateString) return null;

  const expiry = new Date(dateString);
  if (Number.isNaN(expiry.getTime())) return null;

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  expiry.setHours(0, 0, 0, 0);

  return Math.ceil((expiry.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
};

const formatNotificationTime = (value) => {
  if (!value) return 'Just now';

  const date = value.toDate ? value.toDate() : new Date(value);
  if (Number.isNaN(date.getTime())) return 'Just now';

  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
};

const readStoredHiddenIds = (key) => {
  if (!key) return [];
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
};

function SwipeableNotificationRow({ notification, onOpen, onDismiss }) {
  const [offsetX, setOffsetX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const startXRef = useRef(0);
  const movedRef = useRef(false);

  const typeMeta = getNotificationTypeMeta(notification.type);
  const TypeIcon = typeMeta.Icon;
  const isUnread = !notification.read;

  const handlePointerDown = (event) => {
    startXRef.current = event.clientX;
    movedRef.current = false;
    setDragging(true);

    if (event.currentTarget.setPointerCapture) {
      event.currentTarget.setPointerCapture(event.pointerId);
    }
  };

  const handlePointerMove = (event) => {
    if (!dragging) return;

    const delta = event.clientX - startXRef.current;
    if (Math.abs(delta) > 3) movedRef.current = true;
    setOffsetX(delta);
  };

  const endDrag = () => {
    if (!dragging) return;

    const shouldDismiss = Math.abs(offsetX) > 96;
    setDragging(false);

    if (shouldDismiss) {
      const direction = offsetX < 0 ? -1 : 1;
      setOffsetX(direction * 360);
      setTimeout(() => onDismiss(notification), 120);
      return;
    }

    setOffsetX(0);
  };

  const handleClick = () => {
    if (movedRef.current) return;
    onOpen(notification);
  };

  return (
    <div className="relative min-w-0 overflow-hidden bg-surface">
      <button
        type="button"
        onClick={handleClick}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        style={{
          transform: `translateX(${offsetX}px)`,
          transition: dragging ? 'none' : 'transform 180ms ease',
          touchAction: 'pan-y',
        }}
        className={`group flex w-full min-w-0 cursor-pointer items-center gap-3 overflow-hidden px-4 py-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent ${
          isUnread ? 'bg-accent-subtle/40 hover:bg-accent-subtle/70' : 'bg-surface hover:bg-surface-subtle'
        }`}
      >
        <span
          className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
            isUnread ? 'bg-accent-subtle text-accent' : 'bg-surface-muted text-text-muted'
          }`}
          aria-hidden="true"
        >
          <TypeIcon size={15} />
        </span>

        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-2">
            <span className="inline-flex shrink-0 items-center rounded-full border border-border-subtle bg-surface-muted px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-text-muted">
              {typeMeta.label}
            </span>
            {isUnread ? (
              <span className="h-2 w-2 shrink-0 rounded-full bg-red-600" aria-hidden="true" />
            ) : null}
            <span className="ml-auto shrink-0 text-[11px] text-text-muted tabular-nums">
              {formatNotificationTime(notification.createdAt)}
            </span>
          </span>

          <span
            className={`mt-1 block min-w-0 max-w-full line-clamp-2 break-words [overflow-wrap:anywhere] text-sm text-text-primary ${
              isUnread ? 'font-semibold' : 'font-medium'
            }`}
          >
            {notification.title || 'Notification'}
          </span>

          <span className="mt-1 block min-w-0 max-w-full line-clamp-2 break-words [overflow-wrap:anywhere] text-xs text-text-secondary">
            {notification.message || '—'}
          </span>
        </span>

        <ChevronRight
          size={16}
          className="shrink-0 text-text-muted transition-transform group-hover:translate-x-0.5"
          aria-hidden="true"
        />
      </button>
    </div>
  );
}

export default function NotificationsPopover() {
  const { user, isAdmin, isSuperAdmin } = useAuth();
  const { lockdownActive } = useLockdown();
  const location = useLocation();
  const navigate = useNavigate();
  const shouldReduce = useReducedMotion();

  const [notifications, setNotifications] = useState([]);
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [tab, setTab] = useState('all');
  const [selectedNotification, setSelectedNotification] = useState(null);

  const bellButtonRef = useRef(null);
  const popoverRef = useRef(null);

  const hiddenStorageKey = user?.uid ? `fit_notifications_hidden_${user.uid}` : null;
  const notificationsDisabled = lockdownActive;

  const [hiddenIds, setHiddenIds] = useState(() => readStoredHiddenIds(hiddenStorageKey));
  const [prevKey, setPrevKey] = useState(hiddenStorageKey);

  if (prevKey !== hiddenStorageKey) {
    setPrevKey(hiddenStorageKey);
    setHiddenIds(readStoredHiddenIds(hiddenStorageKey));
  }

  const [prevPath, setPrevPath] = useState(location.pathname);
  if (prevPath !== location.pathname) {
    setPrevPath(location.pathname);
    if (popoverOpen) {
      setPopoverOpen(false);
    }
  }

  const persistHiddenIds = (ids) => {
    setHiddenIds(ids);
    if (!hiddenStorageKey) return;

    try {
      localStorage.setItem(hiddenStorageKey, JSON.stringify(ids));
    } catch {
      // Ignore storage write errors.
    }
  };

  const visibleNotifications = useMemo(
    () => notifications.filter((notification) => !hiddenIds.includes(notification.id)),
    [notifications, hiddenIds]
  );

  const tabbedNotifications = useMemo(() => {
    if (tab === 'unread') {
      return visibleNotifications.filter((notification) => !notification.read);
    }
    return visibleNotifications;
  }, [tab, visibleNotifications]);

  const popoverNotifications = useMemo(() => tabbedNotifications.slice(0, 5), [tabbedNotifications]);

  const unreadCount = useMemo(
    () => visibleNotifications.filter((notification) => !notification.read).length,
    [visibleNotifications]
  );

  const accountCreatedAtMs = useMemo(() => {
    const createdAt = Date.parse(user?.metadata?.creationTime || '');
    return Number.isNaN(createdAt) ? 0 : createdAt;
  }, [user?.metadata?.creationTime]);

  const loadNotifications = useCallback(async () => {
    if (!user || notificationsDisabled) {
      setNotifications([]);
      return;
    }

    try {
      const rows = await getNotificationsForUser({
        userId: user.uid,
        email: user.email,
        isAdmin,
        isSuperAdmin,
        maxResults: 20,
        minCreatedAtMs: accountCreatedAtMs,
      });
      setNotifications(rows);
    } catch {
      console.error('Failed to load notifications');
    }
  }, [user, notificationsDisabled, isAdmin, isSuperAdmin, accountCreatedAtMs]);

  const ensureAdminExpirationAlerts = useCallback(async () => {
    if (!isAdmin || !user?.uid) return;

    try {
      const rows = await getMemberships();
      const tasks = [];

      rows.forEach((record) => {
        const daysLeft = getDaysUntil(record.expirationDate);
        if (daysLeft == null || daysLeft < 0 || daysLeft > 3) return;

        const memberName = record.memberName || 'Member';
        const dayText = daysLeft === 0 ? 'today' : `in ${daysLeft} day${daysLeft === 1 ? '' : 's'}`;
        const memberEmail = record.memberEmail?.trim().toLowerCase() || null;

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

        if (memberEmail) {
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
    } catch {
      console.error('Failed to generate admin expiration alerts');
    }
  }, [isAdmin, user]);

  const ensureMemberSystemAlerts = useCallback(async () => {
    if (!user?.uid || isAdmin) return;

    const normalizedEmail = user.email?.trim().toLowerCase() || null;
    const tasks = MEMBER_SYSTEM_ALERTS.map((alert) =>
      createNotificationIfMissing(`${alert.key}-${user.uid}`, {
        recipientUserId: user.uid,
        recipientEmail: normalizedEmail,
        recipientRole: 'member',
        type: alert.type,
        title: alert.title,
        message: alert.message,
      })
    );

    await Promise.allSettled(tasks);
  }, [isAdmin, user]);

  useEffect(() => {
    let disposed = false;

    const initialize = async () => {
      if (!user || notificationsDisabled) {
        setNotifications([]);
        return;
      }

      await Promise.allSettled([ensureAdminExpirationAlerts(), ensureMemberSystemAlerts()]);
      if (!disposed) {
        await loadNotifications();
      }
    };

    initialize();

    const interval = setInterval(() => {
      if (!disposed && user && !notificationsDisabled) {
        loadNotifications();
      }
    }, 60000);

    return () => {
      disposed = true;
      clearInterval(interval);
    };
  }, [
    user?.uid,
    user?.email,
    user,
    isAdmin,
    isSuperAdmin,
    notificationsDisabled,
    accountCreatedAtMs,
    ensureAdminExpirationAlerts,
    ensureMemberSystemAlerts,
    loadNotifications,
  ]);

  useEffect(() => {
    if (!popoverOpen) return;

    const handleOutsideClick = (event) => {
      if (
        popoverRef.current &&
        !popoverRef.current.contains(event.target) &&
        bellButtonRef.current &&
        !bellButtonRef.current.contains(event.target)
      ) {
        setPopoverOpen(false);
      }
    };

    const handleEscape = (event) => {
      if (event.key === 'Escape') setPopoverOpen(false);
    };

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);

    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [popoverOpen]);

  useEffect(() => {
    if (!selectedNotification) return undefined;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleEscape = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setSelectedNotification(null);
      }
    };

    document.addEventListener('keydown', handleEscape);

    return () => {
      document.removeEventListener('keydown', handleEscape);
      document.body.style.overflow = prevOverflow;
    };
  }, [selectedNotification]);

  const handleNotificationClick = async (notification) => {
    if (notificationsDisabled) return;
    if (!notification.id || notification.read) return;

    setNotifications((prev) =>
      prev.map((item) => (item.id === notification.id ? { ...item, read: true } : item))
    );

    try {
      await markNotificationAsRead(notification.id);
    } catch {
      console.error('Failed to mark notification as read');
      await loadNotifications();
    }
  };

  const handleNotificationOpen = async (notification) => {
    if (notificationsDisabled) return;

    const route = getAttendanceNotificationRoute(notification, isSuperAdmin);
    if (route) {
      setPopoverOpen(false);
      setSelectedNotification(null);
      try {
        await handleNotificationClick(notification);
      } catch {
        // Navigation still happens if marking read fails or it is already read.
      }
      navigate(route);
      return;
    }

    setPopoverOpen(false);
    setSelectedNotification(notification);
    if (!notification.read) {
      handleNotificationClick(notification);
    }
  };

  const handleDismissNotification = async (notification) => {
    if (notificationsDisabled) return;
    const nextHidden = [...new Set([...hiddenIds, notification.id])];
    persistHiddenIds(nextHidden);

    if (!notification.read) {
      setNotifications((prev) =>
        prev.map((item) => (item.id === notification.id ? { ...item, read: true } : item))
      );

      try {
        await markNotificationAsRead(notification.id);
      } catch {
        console.error('Failed to mark dismissed notification as read');
      }
    }
  };

  const handleClearAll = async () => {
    if (notificationsDisabled) return;
    if (!popoverNotifications.length) return;

    const idsToHide = popoverNotifications.map((notification) => notification.id);
    const nextHidden = [...new Set([...hiddenIds, ...idsToHide])];
    persistHiddenIds(nextHidden);

    const unreadToMark = popoverNotifications.filter((notification) => !notification.read);
    if (!unreadToMark.length) return;

    setNotifications((prev) =>
      prev.map((item) =>
        unreadToMark.some((candidate) => candidate.id === item.id) ? { ...item, read: true } : item
      )
    );

    await Promise.allSettled(unreadToMark.map((notification) => markNotificationAsRead(notification.id)));
  };

  const closeNotificationDetail = () => setSelectedNotification(null);

  const selectedTypeMeta = selectedNotification
    ? getNotificationTypeMeta(selectedNotification.type)
    : null;
  const SelectedTypeIcon = selectedTypeMeta?.Icon;
  const selectedAudienceLabel = selectedNotification
    ? getAudienceLabel(selectedNotification.recipientRole)
    : null;
  const selectedIsLocal = selectedNotification
    ? String(selectedNotification.id || '').startsWith('local-')
    : false;

  const backdropMotion = shouldReduce
    ? {}
    : {
        initial: { opacity: 0 },
        animate: { opacity: 1 },
        transition: { duration: 0.18, ease: 'easeOut' },
      };

  const cardMotion = shouldReduce
    ? {}
    : {
        initial: { opacity: 0, y: 12, scale: 0.98 },
        animate: { opacity: 1, y: 0, scale: 1 },
        transition: { duration: 0.22, ease: 'easeOut' },
      };

  return (
    <div className="relative">
      <button
        ref={bellButtonRef}
        type="button"
        onClick={() => setPopoverOpen((prev) => !prev)}
        className="relative inline-flex h-10 w-10 items-center justify-center rounded-full bg-accent-subtle text-text-secondary transition-colors hover:bg-surface-muted hover:text-text-primary focus-visible:outline-2 focus-visible:outline-accent"
        aria-label={notificationsDisabled ? 'Notifications disabled during lockdown' : 'Open notifications'}
        aria-expanded={popoverOpen}
        aria-haspopup="dialog"
      >
        <Bell size={20} aria-hidden="true" />
        {!notificationsDisabled && unreadCount > 0 && (
          <span
            className="absolute top-1.5 right-1.5 h-2.5 w-2.5 rounded-full bg-red-600 ring-2 ring-surface"
            aria-hidden="true"
          />
        )}
      </button>

      {popoverOpen && (
        <div
          ref={popoverRef}
          className="absolute right-0 top-14 z-[220] w-[22rem] sm:w-[24rem] max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-border-subtle bg-surface shadow-2xl"
          role="region"
          aria-label="Notifications popover"
        >
          {notificationsDisabled ? (
            <div className="px-4 py-6 text-sm text-text-secondary text-center">
              Lockdown active. Notifications are disabled.
            </div>
          ) : (
            <>
              <div className="border-b border-border-subtle bg-surface-muted/60 px-5 py-4">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-lg font-semibold text-text-primary">Notifications</p>
                  {popoverNotifications.length > 0 && (
                    <button
                      type="button"
                      onClick={handleClearAll}
                      className="rounded-md text-sm font-semibold text-accent hover:underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      Clear all
                    </button>
                  )}
                </div>

                <div className="mt-3 inline-flex rounded-full border border-border-subtle bg-surface-muted p-1">
                  <button
                    type="button"
                    onClick={() => setTab('all')}
                    className={`rounded-full px-4 py-1.5 text-sm font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                      tab === 'all'
                        ? 'bg-surface text-accent shadow-xs'
                        : 'text-text-secondary hover:text-text-primary'
                    }`}
                  >
                    All
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('unread')}
                    className={`rounded-full px-4 py-1.5 text-sm font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                      tab === 'unread'
                        ? 'bg-surface text-accent shadow-xs'
                        : 'text-text-secondary hover:text-text-primary'
                    }`}
                  >
                    Unread {unreadCount > 0 && `(${unreadCount})`}
                  </button>
                </div>
              </div>

              {popoverNotifications.length === 0 ? (
                <div className="px-4 py-8 text-center text-sm text-text-muted">
                  {tab === 'unread' ? 'No unread notifications.' : 'No notifications yet.'}
                </div>
              ) : (
                <div className="max-h-[26rem] overflow-y-auto overflow-x-hidden divide-y divide-border-subtle">
                  {popoverNotifications.map((notification) => (
                    <SwipeableNotificationRow
                      key={notification.id}
                      notification={notification}
                      onOpen={handleNotificationOpen}
                      onDismiss={handleDismissNotification}
                    />
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {selectedNotification && typeof document !== 'undefined'
        ? createPortal(
            <Motion.div
              className="fixed inset-0 z-[300] flex items-center justify-center overflow-y-auto bg-black/60 backdrop-blur-sm p-4"
              onClick={closeNotificationDetail}
              role="dialog"
              aria-modal="true"
              aria-labelledby="notification-detail-title"
              {...backdropMotion}
            >
              <Motion.div
                className="my-auto w-full max-w-lg max-h-[85vh] flex flex-col overflow-hidden rounded-2xl bg-surface border border-border-subtle shadow-2xl"
                onClick={(e) => e.stopPropagation()}
                {...cardMotion}
              >
                <div className="flex items-start justify-between gap-3 border-b border-border-subtle bg-surface-muted/50 px-5 py-4 sm:px-6">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/25 bg-accent-subtle px-2.5 py-0.5 text-[11px] font-semibold text-accent">
                        {SelectedTypeIcon ? <SelectedTypeIcon size={12} aria-hidden="true" /> : null}
                        {selectedTypeMeta?.label}
                      </span>
                      {selectedAudienceLabel ? (
                        <span className="inline-flex items-center rounded-full border border-border-subtle bg-surface px-2.5 py-0.5 text-[11px] font-medium text-text-secondary">
                          {selectedAudienceLabel}
                        </span>
                      ) : null}
                      {selectedIsLocal ? (
                        <span className="inline-flex items-center rounded-full border border-amber-500/25 bg-[rgba(245,158,11,0.14)] px-2.5 py-0.5 text-[11px] font-semibold text-amber-500">
                          Local only
                        </span>
                      ) : null}
                    </div>
                    <p className="text-xs text-text-muted tabular-nums">
                      {formatNotificationTime(selectedNotification.createdAt)}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="Close notification"
                    onClick={closeNotificationDetail}
                    className="shrink-0 rounded-lg p-1.5 text-text-secondary transition-colors hover:bg-surface-muted hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <X size={18} aria-hidden="true" />
                  </button>
                </div>

                <div className="overflow-y-auto p-5 sm:p-6 space-y-3 min-w-0">
                  <h3
                    id="notification-detail-title"
                    className="text-lg font-bold text-text-primary min-w-0 break-words [overflow-wrap:anywhere]"
                  >
                    {selectedNotification.title || 'Notification'}
                  </h3>
                  <p className="text-sm leading-relaxed text-text-secondary min-w-0 whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                    {selectedNotification.message || '—'}
                  </p>
                </div>

                <div className="flex items-center justify-end border-t border-border-subtle bg-surface-muted/50 px-5 py-4 sm:px-6">
                  <button
                    type="button"
                    onClick={closeNotificationDetail}
                    className="inline-flex items-center justify-center rounded-xl bg-red-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm shadow-red-600/20 transition-colors hover:bg-red-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
                  >
                    Close
                  </button>
                </div>
              </Motion.div>
            </Motion.div>,
            document.body
          )
        : null}
    </div>
  );
}
