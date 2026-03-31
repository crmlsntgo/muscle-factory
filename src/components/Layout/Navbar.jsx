import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { FaDumbbell } from 'react-icons/fa';
import { HiOutlineBell } from 'react-icons/hi';
import { useAuth } from '../../context/AuthContext';
import {
  createNotificationIfMissing,
  getMemberships,
  getNotificationsForUser,
  markNotificationAsRead,
} from '../../services/firestoreService';

const MEMBER_SYSTEM_ALERTS = [
  {
    key: 'promo-april-2026',
    type: 'promotion',
    title: 'New Promotion Available',
    message: 'April promo is now live. Ask the front desk for current membership bundles.',
  },
  {
    key: 'news-equipment-2026',
    type: 'gym-news',
    title: 'Gym News Update',
    message: 'New training equipment and class schedules are now available this week.',
  },
];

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
    <div className="relative overflow-hidden border-b border-red-100/60">
      <div className="absolute inset-0 flex items-center justify-end pr-4 text-[11px] font-medium text-red-700">
        
      </div>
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
        className={`w-full text-left px-4 py-3 hover:bg-rose-50 transition-colors ${
          notification.read ? 'bg-white' : 'bg-red-50/40'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <p className="text-sm font-semibold text-slate-900 leading-5">{notification.title || 'Notification'}</p>
          {!notification.read && <span className="mt-1 h-2 w-2 rounded-full bg-red-600" />}
        </div>
        <p className="text-xs text-slate-700 mt-1 leading-5">{notification.message}</p>
        <p className="text-[11px] text-slate-500 mt-1">{formatNotificationTime(notification.createdAt)}</p>
      </button>
    </div>
  );
}

export default function Navbar() {
  const { user, isAdmin } = useAuth();
  const [notifications, setNotifications] = useState([]);
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [tab, setTab] = useState('all');
  const [hiddenIds, setHiddenIds] = useState([]);
  const bellButtonRef = useRef(null);
  const popoverRef = useRef(null);

  const hiddenStorageKey = user?.uid ? `fit_notifications_hidden_${user.uid}` : null;

  useEffect(() => {
    if (!hiddenStorageKey) {
      setHiddenIds([]);
      return;
    }

    try {
      const raw = localStorage.getItem(hiddenStorageKey);
      setHiddenIds(raw ? JSON.parse(raw) : []);
    } catch {
      setHiddenIds([]);
    }
  }, [hiddenStorageKey]);

  const persistHiddenIds = (ids) => {
    setHiddenIds(ids);
    if (!hiddenStorageKey) return;

    try {
      localStorage.setItem(hiddenStorageKey, JSON.stringify(ids));
    } catch {
      // Ignore local storage write errors.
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

  const loadNotifications = async () => {
    if (!user) {
      setNotifications([]);
      return;
    }

    try {
      const rows = await getNotificationsForUser({
        userId: user.uid,
        email: user.email,
        isAdmin,
        maxResults: 20,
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
      if (!user) {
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
      if (!disposed && user) {
        loadNotifications();
      }
    }, 60000);

    return () => {
      disposed = true;
      clearInterval(interval);
    };
  }, [user?.uid, user?.email, isAdmin]);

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
    <nav className="bg-white shadow-lg sticky top-0 z-50 border-b border-red-100">
      <div className="w-full px-3 md:px-4">
        <div className="flex items-center justify-between h-16 relative">
          <Link to="/dashboard" className="flex items-center gap-2 text-slate-900 font-bold text-xl leading-none">
            <FaDumbbell className="text-red-700" /> Muscle Factory
          </Link>

          <div className="relative">
            <button
              ref={bellButtonRef}
              type="button"
              onClick={() => setPopoverOpen((prev) => !prev)}
              className="relative inline-flex items-center justify-center h-10 w-10 rounded-full bg-rose-50 hover:bg-rose-100 text-slate-700 transition-colors"
              aria-label="Open notifications"
            >
              <HiOutlineBell size={22} />
              {unreadCount > 0 && (
                <span className="absolute top-1.5 right-1.5 h-2.5 w-2.5 rounded-full bg-red-600 ring-2 ring-white" />
              )}
            </button>

            {popoverOpen && (
              <div
                ref={popoverRef}
                className="absolute right-0 top-12 z-[220] w-80 rounded-xl border border-red-200 bg-white shadow-2xl overflow-hidden"
              >
                <div className="px-4 py-3 border-b border-red-100 bg-rose-50">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-sm font-semibold text-slate-900">Notifications</p>
                    <button
                      type="button"
                      onClick={handleClearAll}
                      className="text-xs font-semibold text-red-700 hover:text-red-800 underline underline-offset-2"
                    >
                      Clear all
                    </button>
                  </div>
                  <div className="mt-2 inline-flex rounded-full bg-rose-100 p-1">
                    <button
                      type="button"
                      onClick={() => setTab('all')}
                      className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                        tab === 'all' ? 'bg-white text-red-700 shadow-sm' : 'text-slate-600 hover:text-slate-800'
                      }`}
                    >
                      All
                    </button>
                    <button
                      type="button"
                      onClick={() => setTab('unread')}
                      className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                        tab === 'unread' ? 'bg-white text-red-700 shadow-sm' : 'text-slate-600 hover:text-slate-800'
                      }`}
                    >
                      Unread
                    </button>
                  </div>
                </div>

                {popoverNotifications.length === 0 ? (
                  <div className="px-4 py-6 text-sm text-slate-600">No notifications yet.</div>
                ) : (
                  <div className="max-h-80 overflow-y-auto">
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
              </div>
            )}
          </div>
        </div>
      </div>
    </nav>
  );
}


