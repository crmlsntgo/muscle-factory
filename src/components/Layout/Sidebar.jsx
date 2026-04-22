import { createElement, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useActiveUser } from '../../context/ActiveUserContext';
import { useLockdown } from '../../context/LockdownContext';
import { useTheme } from '../../context/ThemeContext';
import { logoutUser } from '../../services/authService';
import ConfirmModal from '../Common/ConfirmModal';
import toast from 'react-hot-toast';
import {
  FaChartLine,
  FaDumbbell,
  FaCalculator,
  FaUserCircle,
  FaUtensils,
  FaTachometerAlt,
  FaSignOutAlt,
  FaMoon,
  FaSun,
  FaChevronRight,
  FaIdCard,
  FaUserShield,
  FaClipboardCheck,
} from 'react-icons/fa';

const memberLinks = [
  { to: '/dashboard', label: 'Dashboard', icon: FaTachometerAlt },
  { to: '/calculator', label: 'Calculator', icon: FaCalculator },
  { to: '/progress', label: 'Progress', icon: FaChartLine },
  { to: '/nutrition', label: 'Nutrition', icon: FaDumbbell },
  { to: '/food-log', label: 'Food Log', icon: FaUtensils },
];

const adminLinks = [
  { to: '/client', label: 'Client', icon: FaUserCircle },
  { to: '/memberships', label: 'Memberships', icon: FaIdCard },
  { to: '/gym-logs', label: 'Gym Logs', icon: FaClipboardCheck },
];

export default function Sidebar() {
  const { user, isAdmin, isSuperAdmin, role, accountName } = useAuth();
  const { lockdownActive } = useLockdown();
  const { theme, toggleTheme } = useTheme();
  const { activeUserData, clearActiveUser } = useActiveUser();
  const location = useLocation();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const profileButtonRef = useRef(null);
  const menuRef = useRef(null);

  const currentUserName =
    activeUserData?.name ||
    accountName ||
    user?.displayName ||
    user?.email?.split('@')?.[0] ||
    'Account';

  const currentRoleLabel = role === 'super-admin' ? 'Super Admin' : role === 'admin' ? 'Admin' : 'User';

  const visibleAdminLinks = isSuperAdmin
    ? [...adminLinks, { to: '/admin-users', label: 'Admin Users', icon: FaUserShield }]
    : adminLinks;

  const isDark = theme === 'dark';

  const linkClass = (isActive) =>
    `whitespace-nowrap px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
      isActive
        ? 'bg-red-700 text-white'
        : isDark
          ? 'text-slate-200 hover:bg-slate-800 hover:text-red-300'
          : 'text-slate-700 hover:bg-rose-50 hover:text-red-800'
    }`;

  const isLinkDisabled = (to) => lockdownActive && to !== '/gym-logs';

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!menuOpen) return;

    const handleOutsideClick = (event) => {
      if (
        menuRef.current &&
        !menuRef.current.contains(event.target) &&
        profileButtonRef.current &&
        !profileButtonRef.current.contains(event.target)
      ) {
        setMenuOpen(false);
      }
    };

    const handleEscape = (event) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [menuOpen]);

  const handleLogoutClick = () => {
    setMenuOpen(false);
    setLogoutModalOpen(true);
  };

  const handleLogoutCancel = () => {
    if (loggingOut) return;
    setLogoutModalOpen(false);
  };

  const handleLogoutConfirm = async () => {
    setLoggingOut(true);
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

  if (!user) return null;

  return (
    <aside
      className={`hidden md:block md:w-64 md:shrink-0 md:border-r md:sticky md:top-0 md:h-full md:relative md:z-[180] ${
        isDark ? 'border-slate-700 bg-slate-950/95' : 'border-red-100 bg-white/90'
      }`}
    >
      <div className="h-full flex flex-col px-4 py-4 md:py-6">
        <div className="md:sticky md:top-4 space-y-4">
          <div>
            <p className={`text-xs font-semibold uppercase tracking-wide mb-3 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              Navigation
            </p>
            <nav className="flex gap-2 overflow-x-auto pb-1 md:flex-col md:overflow-visible md:pb-0">
              {memberLinks.map(({ to, label, icon }) => {
                const isActive = location.pathname === to;
                const disabled = isLinkDisabled(to);

                if (disabled) {
                  return (
                    <span key={to} className={`${linkClass(false)} opacity-45 cursor-not-allowed pointer-events-none`}>
                      <span className="inline-flex items-center gap-2">
                        {createElement(icon, { className: 'text-xs' })}
                        <span>{label}</span>
                      </span>
                    </span>
                  );
                }

                return (
                  <Link key={to} to={to} className={linkClass(isActive)}>
                    <span className="inline-flex items-center gap-2">
                      {createElement(icon, { className: 'text-xs' })}
                      <span>{label}</span>
                    </span>
                  </Link>
                );
              })}
            </nav>
          </div>

          {isAdmin && (
            <div>
              <p className={`text-xs font-semibold uppercase tracking-wide mb-3 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                Administration
              </p>
              <nav className="flex gap-2 overflow-x-auto pb-1 md:flex-col md:overflow-visible md:pb-0">
                {visibleAdminLinks.map(({ to, label, icon }) => {
                  const isActive = location.pathname === to;
                  const disabled = isLinkDisabled(to);

                  if (disabled) {
                    return (
                      <span key={to} className={`${linkClass(false)} opacity-45 cursor-not-allowed pointer-events-none`}>
                        <span className="inline-flex items-center gap-2">
                          {createElement(icon, { className: 'text-xs' })}
                          <span>{label}</span>
                        </span>
                      </span>
                    );
                  }

                  return (
                    <Link key={to} to={to} className={linkClass(isActive)}>
                      <span className="inline-flex items-center gap-2">
                        {createElement(icon, { className: 'text-xs' })}
                        <span>{label}</span>
                      </span>
                    </Link>
                  );
                })}
              </nav>
            </div>
          )}
        </div>

        <div
          className={`relative mt-4 pt-4 md:mt-auto md:sticky md:bottom-4 border-t ${
            isDark ? 'border-slate-700 bg-slate-950/95' : 'border-red-100 bg-white/95'
          }`}
        >
          <button
            ref={profileButtonRef}
            onClick={() => setMenuOpen((prev) => !prev)}
            className={`w-full flex items-center justify-between rounded-xl px-3 py-2.5 text-left transition-colors ${
              isDark
                ? 'bg-slate-800 hover:bg-slate-700 text-slate-100'
                : 'bg-rose-100/90 hover:bg-rose-50 text-slate-900'
            }`}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
          >
            <span className="flex items-center gap-2 min-w-0">
              <FaUserCircle className="text-lg text-rose-600 shrink-0" />
                <span className="min-w-0">
                  <span className={`block text-sm font-medium truncate ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>{currentUserName}</span>
                  <span className={`block text-[11px] uppercase tracking-wide ${isDark ? 'text-slate-300' : 'text-slate-500'}`}>{currentRoleLabel}</span>
                </span>
            </span>
            <FaChevronRight className={`text-xs transition-transform ${isDark ? 'text-slate-300' : 'text-slate-600'} ${menuOpen ? 'rotate-90' : ''}`} />
          </button>

          {menuOpen && (
            <div
              ref={menuRef}
              className={`absolute left-0 right-0 bottom-full mb-2 z-[9999] md:left-full md:right-auto md:bottom-0 md:mb-0 md:ml-2 w-auto md:w-56 rounded-xl border p-2 shadow-2xl ${
                isDark ? 'border-slate-700 bg-slate-900' : 'border-red-200 bg-white'
              }`}
              role="menu"
            >
              <button
                onClick={toggleTheme}
                className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-colors ${
                  isDark ? 'text-slate-100 hover:bg-slate-800' : 'text-slate-800 hover:bg-rose-50'
                }`}
                role="menuitem"
              >
                {theme === 'dark' ? <FaSun className="text-amber-500" /> : <FaMoon className="text-indigo-600" />}
                Theme: {theme === 'dark' ? 'Dark' : 'Light'}
              </button>

              {lockdownActive ? (
                <div className={`mt-2 px-3 py-2 text-xs rounded-lg ${isDark ? 'text-red-200 bg-red-900/40' : 'text-red-700 bg-red-100'}`}>
                  Lockdown active. Profile and account controls are disabled.
                </div>
              ) : (
                <>
                  <button
                    onClick={() => navigate('/profile')}
                    className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-colors ${
                      isDark ? 'text-slate-100 hover:bg-slate-800' : 'text-slate-800 hover:bg-rose-50'
                    }`}
                    role="menuitem"
                  >
                    <FaUserCircle className="text-rose-600" />
                    Profile
                  </button>
                  {isAdmin && (
                    <button
                      onClick={() => navigate('/admin-control')}
                      className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-colors ${
                        isDark ? 'text-slate-100 hover:bg-slate-800' : 'text-slate-800 hover:bg-rose-50'
                      }`}
                      role="menuitem"
                    >
                      <FaUserShield className="text-red-700" />
                      Admin Control
                    </button>
                  )}
                  {isSuperAdmin && (
                    <button
                      onClick={() => navigate('/admin-users')}
                      className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-colors ${
                        isDark ? 'text-slate-100 hover:bg-slate-800' : 'text-slate-800 hover:bg-rose-50'
                      }`}
                      role="menuitem"
                    >
                      <FaUserShield className="text-red-700" />
                      Admin Users
                    </button>
                  )}
                  <button
                    onClick={handleLogoutClick}
                    className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-colors ${
                      isDark ? 'text-red-300 hover:bg-red-900/40' : 'text-red-700 hover:bg-red-100'
                    }`}
                    role="menuitem"
                  >
                    <FaSignOutAlt className="text-red-600" />
                    Logout
                  </button>
                </>
              )}
            </div>
          )}
        </div>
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
    </aside>
  );
}


