import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  FaBars,
  FaDumbbell,
  FaSignOutAlt,
  FaTimes,
} from 'react-icons/fa';
import { HiOutlineBell } from 'react-icons/hi';
import toast from 'react-hot-toast';
import { useAuth } from '../../context/AuthContext';
import { useActiveUser } from '../../context/ActiveUserContext';
import { useLockdown } from '../../context/LockdownContext';
import { useTheme } from '../../context/ThemeContext';
import { logoutUser } from '../../services/authService';
import ConfirmModal from '../Common/ConfirmModal';
import {
  createNotificationIfMissing,
  getMemberships,
  getNotificationsForUser,
  markNotificationAsRead,
} from '../../services/firestoreService';

const MEMBER_PAGE_LINKS = [
  { to: '/dashboard', label: 'Dashboard' },
  { to: '/calculator', label: 'Calculator' },
  { to: '/progress', label: 'Progress' },
  { to: '/nutrition', label: 'Nutrition' },
  { to: '/food-log', label: 'Food Log' },
];

const ADMIN_PAGE_LINKS = [
  { to: '/client', label: 'Client' },
  { to: '/memberships', label: 'Memberships' },
  { to: '/gym-logs', label: 'Gym Logs' },
];

const SUPER_ADMIN_PAGE_LINKS = [{ to: '/admin-users', label: 'Admin Users' }];

// New accounts should not receive historical/system-seeded notifications.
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

function SwipeableNotificationRow({ notification, onOpen, onDismiss, isDark }) {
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
        className={`w-full text-left px-4 py-3 transition-colors ${
          isDark ? 'hover:bg-slate-800' : 'hover:bg-rose-50'
        } ${
          notification.read
            ? isDark
              ? 'bg-slate-900'
              : 'bg-white'
            : isDark
              ? 'bg-slate-800/70'
              : 'bg-red-50/40'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <p className={`text-sm font-semibold leading-5 ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>
            {notification.title || 'Notification'}
          </p>
          {!notification.read && <span className="mt-1 h-2 w-2 rounded-full bg-red-600" />}
        </div>
        <p className={`text-xs mt-1 leading-5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>{notification.message}</p>
        <p className={`text-[11px] mt-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>{formatNotificationTime(notification.createdAt)}</p>
      </button>
    </div>
  );
}

export default function Navbar() {
  const { user, isAdmin, isSuperAdmin, role } = useAuth();
  const { isDark } = useTheme();
  const { activeUserData, clearActiveUser } = useActiveUser();
  const { lockdownActive } = useLockdown();
  const location = useLocation();
  const navigate = useNavigate();

  const [notifications, setNotifications] = useState([]);
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [tab, setTab] = useState('all');
  const [hiddenIds, setHiddenIds] = useState([]);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const bellButtonRef = useRef(null);
  const popoverRef = useRef(null);

  const hiddenStorageKey = user?.uid ? `fit_notifications_hidden_${user.uid}` : null;

  const currentUserName =
    activeUserData?.name ||
    user?.displayName ||
    user?.email?.split('@')?.[0] ||
    'Account';

  const memberPageLinks = useMemo(() => MEMBER_PAGE_LINKS, []);

  const currentRoleLabel = role === 'super-admin' ? 'Super Admin' : role === 'admin' ? 'Admin' : 'User';

  const adminPageLinks = useMemo(() => {
    if (!isAdmin) return [];
    if (isSuperAdmin) return [...ADMIN_PAGE_LINKS, ...SUPER_ADMIN_PAGE_LINKS];
    return ADMIN_PAGE_LINKS;
  }, [isAdmin, isSuperAdmin]);

  const isPageDisabled = (to) => lockdownActive && to !== '/gym-logs';
  const notificationsDisabled = lockdownActive;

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

  useEffect(() => {
    setPopoverOpen(false);
    setMobileMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;

    if (mobileMenuOpen) {
      document.body.style.overflow = 'hidden';
    }

    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [mobileMenuOpen]);

  useEffect(() => {
    if (!mobileMenuOpen) return;

    const handleEscape = (event) => {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };

    const handleResize = () => {
      if (window.innerWidth >= 768) {
        setMobileMenuOpen(false);
      }
    };

    window.addEventListener('keydown', handleEscape);
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('keydown', handleEscape);
      window.removeEventListener('resize', handleResize);
    };
  }, [mobileMenuOpen]);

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

  const handleLogoutClick = () => {
    setMobileMenuOpen(false);
    setLogoutModalOpen(true);
  };

  const handleLogoutCancel = () => {
    if (loggingOut) return;
    setLogoutModalOpen(false);
  };

  const handleLogoutConfirm = async () => {
    setLoggingOut(true);
    setPopoverOpen(false);
    try {
      await logoutUser();
      clearActiveUser();
      setLogoutModalOpen(false);
      navigate('/login');
    } catch (err) {
      console.error(err);
      toast.error('Failed to log out. Please try again.');
    } finally {
      setLoggingOut(false);
    }
  };

  const closeMobileMenu = () => setMobileMenuOpen(false);

  const handleNavigate = (path) => {
    setMobileMenuOpen(false);
    navigate(path);
  };

  return (
    <>
      <nav className="bg-white shadow-lg sticky top-0 z-50 border-b border-red-100">
        <div className="w-full px-3 md:px-4">
          <div className="flex h-16 items-center justify-between gap-2">
            <Link to="/dashboard" className="flex items-center gap-2 text-slate-900 font-bold text-xl leading-none">
              <FaDumbbell className="text-red-700" />
              <span className="hidden sm:inline">Muscle Factory</span>
              <span className="sm:hidden">MF</span>
            </Link>

            <div className="relative flex items-center gap-2 sm:gap-3">
              <div className="relative">
                <button
                  ref={bellButtonRef}
                  type="button"
                  onClick={() => {
                    setPopoverOpen((prev) => !prev);
                  }}
                  className="relative inline-flex items-center justify-center h-10 w-10 rounded-full bg-rose-50 hover:bg-rose-100 text-slate-700 transition-colors"
                  aria-label={notificationsDisabled ? 'Notifications disabled during lockdown' : 'Open notifications'}
                >
                  <HiOutlineBell size={22} />
                  {!notificationsDisabled && unreadCount > 0 && (
                    <span className="absolute top-1.5 right-1.5 h-2.5 w-2.5 rounded-full bg-red-600 ring-2 ring-white" />
                  )}
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen((prev) => !prev);
                  setPopoverOpen(false);
                }}
                aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
                aria-expanded={mobileMenuOpen}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-slate-300 bg-white text-slate-700 transition-colors hover:border-red-300 hover:text-red-700 md:hidden"
              >
                <FaBars className="text-base" />
              </button>

              {popoverOpen && (
                <div
                  ref={popoverRef}
                  className="absolute right-0 top-14 z-[220] w-[min(20rem,calc(100vw-1rem))] rounded-xl border border-red-200 bg-white shadow-2xl overflow-hidden"
                >
                  {notificationsDisabled ? (
                    <div className="px-4 py-6 text-sm text-slate-700">
                      Lockdown active. Notification is disabled.
                    </div>
                  ) : (
                    <>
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
                              isDark={isDark}
                            />
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </nav>

      <div
        className={`fixed inset-0 z-[240] md:hidden transition-opacity duration-300 ${
          mobileMenuOpen ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
        }`}
        role="dialog"
        aria-modal="true"
        aria-label="Mobile navigation"
      >
        <button
          type="button"
          onClick={closeMobileMenu}
          aria-label="Close mobile menu"
          className={`absolute inset-0 bg-slate-900/30 backdrop-blur-[3px] transition-opacity duration-300 ${
            mobileMenuOpen ? 'opacity-100' : 'opacity-0'
          }`}
        />

        <aside
          className={`absolute right-0 top-0 h-full w-[min(82vw,22rem)] border-l border-slate-200 bg-white shadow-2xl transition-transform duration-300 ease-out ${
            mobileMenuOpen ? 'translate-x-0' : 'translate-x-full'
          }`}
        >
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-slate-500">Navigation</p>
            <button
              type="button"
              onClick={closeMobileMenu}
              aria-label="Close menu"
              className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-red-50 text-red-700 transition-colors duration-300 hover:bg-red-100"
            >
              <FaTimes className="text-xl" />
            </button>
          </div>

          <div className="h-[calc(100%-4.5rem)] overflow-y-auto px-4 py-5">
            <section>
              <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">Navigation</p>
              <nav className="space-y-2">
                {memberPageLinks.map(({ to, label }) => {
                  const disabled = isPageDisabled(to);
                  const active = location.pathname === to;

                  if (disabled) {
                    return (
                      <span
                        key={to}
                        className="block rounded-xl border border-slate-100 bg-slate-50 px-4 py-3 text-base font-semibold text-slate-400 cursor-not-allowed"
                      >
                        {label}
                      </span>
                    );
                  }

                  return (
                    <Link
                      key={to}
                      to={to}
                      onClick={closeMobileMenu}
                      className={`block rounded-xl border px-4 py-3 text-base font-semibold transition-all duration-300 ${
                        active
                          ? 'border-red-300 bg-red-50 text-red-700'
                          : 'border-transparent text-slate-700 hover:border-red-100 hover:bg-red-50 hover:text-red-700'
                      }`}
                    >
                      {label}
                    </Link>
                  );
                })}
              </nav>
            </section>

            {isAdmin && (
              <section className="mt-6">
                <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">Administration</p>
                <nav className="space-y-2">
                  {adminPageLinks.map(({ to, label }) => {
                    const disabled = isPageDisabled(to);
                    const active = location.pathname === to;

                    if (disabled) {
                      return (
                        <span
                          key={to}
                          className="block rounded-xl border border-slate-100 bg-slate-50 px-4 py-3 text-base font-semibold text-slate-400 cursor-not-allowed"
                        >
                          {label}
                        </span>
                      );
                    }

                    return (
                      <Link
                        key={to}
                        to={to}
                        onClick={closeMobileMenu}
                        className={`block rounded-xl border px-4 py-3 text-base font-semibold transition-all duration-300 ${
                          active
                            ? 'border-red-300 bg-red-50 text-red-700'
                            : 'border-transparent text-slate-700 hover:border-red-100 hover:bg-red-50 hover:text-red-700'
                        }`}
                      >
                        {label}
                      </Link>
                    );
                  })}
                </nav>
              </section>
            )}

            <section className="mt-6 border-t border-slate-200 pt-5">
              <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">User Menu</p>
              <button
                    type="button"
                    onClick={() => handleNavigate('/profile')}
                    className="w-full rounded-xl border border-transparent bg-white px-4 py-3 text-left text-base font-semibold text-slate-700 transition-all duration-300 hover:border-red-100 hover:bg-red-50 hover:text-red-700"
                  >
                    Profile
                  </button>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => handleNavigate('/admin-control')}
                      className="w-full rounded-xl border border-transparent bg-white px-4 py-3 text-left text-base font-semibold text-slate-700 transition-all duration-300 hover:border-red-100 hover:bg-red-50 hover:text-red-700"
                    >
                      Admin Control
                    </button>
                  )}
                  {isSuperAdmin && (
                    <button
                      type="button"
                      onClick={() => handleNavigate('/admin-users')}
                      className="w-full rounded-xl border border-transparent bg-white px-4 py-3 text-left text-base font-semibold text-slate-700 transition-all duration-300 hover:border-red-100 hover:bg-red-50 hover:text-red-700"
                    >
                      Admin Users
                    </button>
                  )}
              <p className="truncate text-xs font-semibold uppercase tracking-wide text-slate-500">Signed in as {currentUserName}</p>
              <p className="truncate text-[11px] font-semibold uppercase tracking-wide text-slate-400">Role: {currentRoleLabel}</p>
              {lockdownActive ? (
                <p className="mt-2 rounded-lg bg-red-100 px-3 py-2 text-xs text-red-700">
                  Lockdown active. Profile and account controls are disabled.
                </p>
              ) : (
                <div className="mt-3 space-y-2">
                  
                  <button
                    type="button"
                    onClick={handleLogoutClick}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-red-700 px-4 py-3 text-sm font-semibold text-white transition-colors duration-300 hover:bg-red-800"
                  >
                    <FaSignOutAlt className="text-sm" />
                    Logout
                  </button>
                </div>
              )}
            </section>
          </div>
        </aside>
      </div>

      <ConfirmModal
        isOpen={logoutModalOpen}
        onClose={handleLogoutCancel}
        onConfirm={handleLogoutConfirm}
        title="Confirm Logout"
        message="Are you sure you want to log out?"
        loading={loggingOut}
        confirmLabel="Confirm"
        loadingLabel="Confirming..."
      />
    </>
  );
}
