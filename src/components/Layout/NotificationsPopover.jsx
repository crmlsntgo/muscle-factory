import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { HiOutlineBell } from 'react-icons/hi';
import { useAuth } from '../../context/AuthContext';
import { useLockdown } from '../../context/useLockdown';
import {
  createNotificationIfMissing,
  getMemberships,
  getNotificationsForUser,
  markNotificationAsRead,
} from '../../services/firestoreService';

const MEMBER_SYSTEM_ALERTS = [];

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
    <div className="relative overflow-hidden border-b border-border-subtle last:border-b-0">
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
        className={`w-full text-left px-5 py-4 transition-colors hover:bg-surface-subtle ${
          notification.read ? 'bg-surface' : 'bg-accent-subtle/50'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <p className="text-sm font-semibold leading-5 text-text-primary">
            {notification.title || 'Notification'}
          </p>
          {!notification.read && (
            <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-accent" />
          )}
        </div>
        <p className="text-sm mt-1 leading-5 text-text-secondary">{notification.message}</p>
        <p className="text-xs mt-2 text-text-muted">{formatNotificationTime(notification.createdAt)}</p>
      </button>
    </div>
  );
}

export default function NotificationsPopover() {
  const { user, isAdmin, isSuperAdmin } = useAuth();
  const { lockdownActive } = useLockdown();
  const location = useLocation();

  const [notifications, setNotifications] = useState([]);
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [tab, setTab] = useState('all');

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

  const loadNotifications = async () => {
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
    } catch (err) {
      console.error('Failed to load notifications', err);
    }
  };

  const ensureAdminExpirationAlerts = async () => {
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
    } catch (err) {
      console.error('Failed to generate admin expiration alerts', err);
    }
  };

  const ensureMemberSystemAlerts = async () => {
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
  };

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
  }, [user?.uid, user?.email, isAdmin, isSuperAdmin, notificationsDisabled, accountCreatedAtMs]);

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

  const handleNotificationClick = async (notification) => {
    if (notificationsDisabled) return;
    if (!notification.id || notification.read) return;

    setNotifications((prev) =>
      prev.map((item) => (item.id === notification.id ? { ...item, read: true } : item))
    );

    try {
      await markNotificationAsRead(notification.id);
    } catch (err) {
      console.error('Failed to mark notification as read', err);
      await loadNotifications();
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
      } catch (err) {
        console.error('Failed to mark dismissed notification as read', err);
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

  return (
    <div className="relative">
      <button
        ref={bellButtonRef}
        type="button"
        onClick={() => setPopoverOpen((prev) => !prev)}
        className="relative inline-flex h-10 w-10 items-center justify-center rounded-full bg-accent-subtle text-text-secondary transition-colors hover:bg-surface-muted hover:text-text-primary focus-visible:outline-2 focus-visible:outline-accent"
        aria-label={notificationsDisabled ? 'Notifications disabled during lockdown' : 'Open notifications'}
        aria-expanded={popoverOpen}
      >
        <HiOutlineBell size={22} />
        {!notificationsDisabled && unreadCount > 0 && (
          <span className="absolute top-1.5 right-1.5 h-2.5 w-2.5 rounded-full bg-accent ring-2 ring-surface" />
        )}
      </button>

      {popoverOpen && (
        <div
          ref={popoverRef}
          className="absolute right-0 top-14 z-[220] w-[min(23rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border border-accent-muted bg-surface shadow-2xl"
          role="region"
          aria-label="Notifications popover"
        >
          {notificationsDisabled ? (
            <div className="px-4 py-6 text-sm text-text-secondary text-center">
              Lockdown active. Notifications are disabled.
            </div>
          ) : (
            <>
              <div className="border-b border-accent-muted bg-accent-subtle px-5 py-4">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-lg font-semibold text-text-primary">Notifications</p>
                  {popoverNotifications.length > 0 && (
                    <button
                      type="button"
                      onClick={handleClearAll}
                      className="text-sm font-semibold text-accent hover:underline underline-offset-2"
                    >
                      Clear all
                    </button>
                  )}
                </div>

                <div className="mt-3 inline-flex rounded-full bg-accent-muted p-1">
                  <button
                    type="button"
                    onClick={() => setTab('all')}
                    className={`rounded-full px-4 py-1.5 text-sm font-semibold transition-all ${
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
                    className={`rounded-full px-4 py-1.5 text-sm font-semibold transition-all ${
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
                <div className="notifications-list max-h-[24rem] overflow-y-auto divide-y divide-border-subtle">
                  {popoverNotifications.map((notification) => (
                    <SwipeableNotificationRow
                      key={notification.id}
                      notification={notification}
                      onOpen={handleNotificationClick}
                      onDismiss={handleDismissNotification}
                    />
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
