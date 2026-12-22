import { createElement, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Lock, Settings } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useActiveUser } from '../../context/useActiveUser';
import { useLockdown } from '../../context/useLockdown';
import { useTheme } from '../../context/useTheme';
import { logoutUser } from '../../services/authService';
import ConfirmModal from '../Common/ConfirmModal';
import toast from 'react-hot-toast';
import {
  FaChevronRight,
  FaMoon,
  FaSignOutAlt,
  FaSun,
  FaUserCircle,
  FaUserShield,
} from 'react-icons/fa';
import { MdMenu, MdMenuOpen } from 'react-icons/md';
import {
  MEMBER_NAV_LINKS,
  getVisibleAdminLinks,
  isRouteDisabledDuringLockdown,
} from '../../utils/navigation';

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
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem('sidebarCollapsed') === 'true';
    } catch {
      return false;
    }
  });

  const effectiveCollapsed = collapsed || lockdownActive;

  useEffect(() => {
    if (lockdownActive) return;
    try {
      localStorage.setItem('sidebarCollapsed', String(collapsed));
    } catch {
      // ignore storage errors
    }
  }, [collapsed, lockdownActive]);

  const profileButtonRef = useRef(null);
  const menuRef = useRef(null);

  const currentUserName =
    activeUserData?.name ||
    accountName ||
    user?.displayName ||
    user?.email?.split('@')?.[0] ||
    'Account';

  const currentRoleLabel =
    role === 'super-admin' ? 'Super Admin' : role === 'admin' ? 'Admin' : 'User';

  const visibleAdminLinks = getVisibleAdminLinks(isSuperAdmin);
  const lockdownAdminLink = visibleAdminLinks.find(({ to }) => to === '/gym-logs') || null;

  const linkClass = (isActive) =>
    `flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
      isActive
        ? 'bg-red-600 text-white shadow-sm shadow-red-600/25'
        : 'text-text-secondary hover:bg-surface-subtle hover:text-text-primary'
    }`;

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (lockdownActive) setMenuOpen(false);
  }, [lockdownActive]);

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

  const handleLogoutConfirm = async () => {
    setLoggingOut(true);
    try {
      await logoutUser();
      clearActiveUser();
      setLogoutModalOpen(false);
      navigate('/login');
    } catch {
      console.error('Logout failed');
      toast.error('Failed to log out. Please try again.');
    } finally {
      setLoggingOut(false);
    }
  };

  if (!user) return null;

  return (
    <aside className={`hidden md:flex ${effectiveCollapsed ? 'md:w-16' : 'md:w-64'} md:shrink-0 md:flex-col md:border-r md:border-border-subtle md:bg-nav-surface md:sticky md:top-16 md:h-[calc(100vh-4rem)] md:z-30 transition-all duration-200`}>
      <div className={`flex flex-1 flex-col overflow-y-auto ${effectiveCollapsed ? 'px-2' : 'px-4'} py-5 space-y-6`}>
        {lockdownActive ? (
          <section>
            <div className="flex items-center justify-center px-1 mb-2">
              <span
                className="p-1 text-text-muted"
                aria-label="Sidebar locked during lockdown"
                title="Sidebar locked during lockdown"
              >
                <Lock size={16} aria-hidden="true" />
              </span>
            </div>
            <nav className="space-y-1">
              {lockdownAdminLink ? (
                <Link
                  to={lockdownAdminLink.to}
                  aria-current="page"
                  className={`${linkClass(location.pathname === lockdownAdminLink.to)} justify-center`}
                >
                  {createElement(lockdownAdminLink.icon, { className: 'text-sm shrink-0' })}
                  <span className="sr-only">{lockdownAdminLink.label}</span>
                </Link>
              ) : (
                <Link
                  to="/gym-logs"
                  aria-current="page"
                  className={`${linkClass(location.pathname === '/gym-logs')} justify-center`}
                >
                  <FaUserShield className="text-sm shrink-0" aria-hidden="true" />
                  <span className="sr-only">Gym Logs</span>
                </Link>
              )}
            </nav>
          </section>
        ) : (
          <>
            {/* Member Navigation */}
            <section>
              <div className={`flex items-center ${effectiveCollapsed ? 'justify-center' : 'justify-between'} px-1 mb-2`}>
                {!effectiveCollapsed && (
                  <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-text-muted">
                    Member Hub
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => setCollapsed((prev) => !prev)}
                  className={`p-1 rounded-md text-text-muted hover:bg-surface-subtle hover:text-text-primary transition-colors ${effectiveCollapsed ? '' : 'ml-auto'}`}
                  aria-label={effectiveCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                >
                  {effectiveCollapsed ? <MdMenu className="text-lg" /> : <MdMenuOpen className="text-lg" />}
                </button>
              </div>
              <nav className="space-y-1">
                {MEMBER_NAV_LINKS.map(({ to, label, icon }) => {
                  const isActive = location.pathname === to;
                  const disabled = isRouteDisabledDuringLockdown(to, lockdownActive);

                  if (disabled) {
                    return (
                      <span
                        key={to}
                        className={`flex items-center ${effectiveCollapsed ? 'justify-center' : 'gap-2.5'} px-3 py-2.5 rounded-lg text-sm font-medium text-text-muted opacity-45 cursor-not-allowed select-none`}
                      >
                        {createElement(icon, { className: 'text-sm shrink-0' })}
                        {!effectiveCollapsed && <span>{label}</span>}
                      </span>
                    );
                  }

                  return (
                    <Link
                      key={to}
                      to={to}
                      className={`${linkClass(isActive)} ${effectiveCollapsed ? 'justify-center' : ''}`}
                    >
                      {createElement(icon, { className: 'text-sm shrink-0' })}
                      {!effectiveCollapsed && <span>{label}</span>}
                    </Link>
                  );
                })}
              </nav>
            </section>

            {/* Admin Navigation */}
            {isAdmin && (
              <section className="border-t border-border-subtle pt-4">
                {!effectiveCollapsed && (
                  <p className="px-3 mb-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-text-muted">
                    Administration
                  </p>
                )}
                <nav className="space-y-1">
                  {visibleAdminLinks.map(({ to, label, icon }) => {
                    const isActive = location.pathname === to;

                    return (
                      <Link
                        key={to}
                        to={to}
                        className={`${linkClass(isActive)} ${effectiveCollapsed ? 'justify-center' : ''}`}
                      >
                        {createElement(icon, { className: 'text-sm shrink-0' })}
                        {!effectiveCollapsed && <span>{label}</span>}
                      </Link>
                    );
                  })}
                </nav>
              </section>
            )}
          </>
        )}
      </div>

      {/* User Card & Menu */}
      <div className="relative border-t border-border-subtle p-3 bg-surface">
        {lockdownActive ? (
          <div
            className={`flex items-center justify-center rounded-xl bg-surface-subtle px-3 py-2 text-text-muted ${
              effectiveCollapsed ? '' : 'gap-2'
            }`}
            aria-label="Account controls locked during lockdown"
            title="Account controls locked during lockdown"
          >
            <Lock size={16} aria-hidden="true" />
            {!effectiveCollapsed && (
              <span className="text-[11px] font-semibold uppercase tracking-wider">
                Locked
              </span>
            )}
          </div>
        ) : (
          <>
            <button
              ref={profileButtonRef}
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              className={`flex w-full items-center ${effectiveCollapsed ? 'justify-center' : 'justify-between'} rounded-xl bg-surface-subtle hover:bg-surface-muted px-3 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-accent`}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
            >
              <span className={`flex items-center ${effectiveCollapsed ? '' : 'gap-2.5 min-w-0'}`}>
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-accent text-accent-contrast shrink-0">
                  <FaUserCircle className="text-lg" />
                </span>
                {!effectiveCollapsed && (
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold truncate text-text-primary leading-tight">
                      {currentUserName}
                    </span>
                    <span className="block text-[11px] font-semibold uppercase tracking-wider text-text-muted leading-tight">
                      {currentRoleLabel}
                    </span>
                  </span>
                )}
              </span>
              {!effectiveCollapsed && (
                <FaChevronRight
                  className={`text-xs text-text-muted transition-transform duration-200 ${
                    menuOpen ? 'rotate-90' : ''
                  }`}
                />
              )}
            </button>

            {/* Popover User Menu */}
            {menuOpen && (
              <div
                ref={menuRef}
                className="absolute bottom-full left-3 right-3 mb-2 z-[9999] md:left-full md:right-auto md:bottom-2 md:mb-0 md:ml-2 w-auto md:w-44 rounded-xl p-1.5 shadow-2xl border border-border-default bg-surface whitespace-nowrap transition-colors"
                role="menu"
              >
                <button
                  type="button"
                  onClick={toggleTheme}
                  aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                  className="flex w-full items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm text-text-secondary hover:bg-surface-subtle hover:text-text-primary transition-colors text-left"
                  role="menuitem"
                >
                  {theme === 'dark' ? (
                    <FaSun className="text-amber-500 shrink-0" />
                  ) : (
                    <FaMoon className="text-indigo-600 shrink-0" />
                  )}
                  <span>Theme: {theme === 'dark' ? 'Dark' : 'Light'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => navigate('/profile')}
                  className="flex w-full items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm text-text-secondary hover:bg-surface-subtle hover:text-text-primary transition-colors text-left"
                  role="menuitem"
                >
                  <FaUserCircle className="text-accent shrink-0" />
                  <span>Profile</span>
                </button>

                <button
                  type="button"
                  onClick={() => navigate('/settings')}
                  className="flex w-full items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm text-text-secondary hover:bg-surface-subtle hover:text-text-primary transition-colors text-left"
                  role="menuitem"
                >
                  <Settings size={16} className="text-accent shrink-0" aria-hidden="true" />
                  <span>Settings</span>
                </button>

                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => navigate('/admin-control')}
                    className="flex w-full items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm text-text-secondary hover:bg-surface-subtle hover:text-text-primary transition-colors text-left"
                    role="menuitem"
                  >
                    <FaUserShield className="text-accent shrink-0" />
                    <span>Admin Control</span>
                  </button>
                )}

                {isSuperAdmin && (
                  <button
                    type="button"
                    onClick={() => navigate('/admin-users')}
                    className="flex w-full items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm text-text-secondary hover:bg-surface-subtle hover:text-text-primary transition-colors text-left"
                    role="menuitem"
                  >
                    <FaUserShield className="text-accent shrink-0" />
                    <span>Admin Users</span>
                  </button>
                )}

                <div className="my-1 border-t border-border-subtle" />

                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    setLogoutModalOpen(true);
                  }}
                  className="flex w-full items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm text-danger hover:bg-danger-subtle transition-colors text-left font-medium"
                  role="menuitem"
                >
                  <FaSignOutAlt className="shrink-0" />
                  <span>Log Out</span>
                </button>
              </div>
            )}
          </>
        )}
      </div>

      <ConfirmModal
        isOpen={logoutModalOpen}
        onClose={() => setLogoutModalOpen(false)}
        onConfirm={handleLogoutConfirm}
        title="Confirm Logout"
        message="Are you sure you want to log out?"
        loading={loggingOut}
        confirmLabel="Log Out"
        loadingLabel="Logging out..."
      />
    </aside>
  );
}
