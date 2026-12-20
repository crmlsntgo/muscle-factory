import { createElement, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  FaMoon,
  FaSignOutAlt,
  FaSun,
  FaTimes,
  FaUserCircle,
  FaUserShield,
} from 'react-icons/fa';
import toast from 'react-hot-toast';
import { useAuth } from '../../context/AuthContext';
import { useActiveUser } from '../../context/useActiveUser';
import { useLockdown } from '../../context/useLockdown';
import { useTheme } from '../../context/useTheme';
import { logoutUser } from '../../services/authService';
import ConfirmModal from '../Common/ConfirmModal';
import {
  MEMBER_NAV_LINKS,
  getVisibleAdminLinks,
  isRouteDisabledDuringLockdown,
} from '../../utils/navigation';

export default function MobileNavDrawer({ isOpen, onClose }) {
  const { user, isAdmin, isSuperAdmin, role, accountName } = useAuth();
  const { activeUserData, clearActiveUser } = useActiveUser();
  const { lockdownActive } = useLockdown();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();

  const [logoutModalOpen, setLogoutModalOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const currentUserName =
    activeUserData?.name ||
    accountName ||
    user?.displayName ||
    user?.email?.split('@')?.[0] ||
    'Account';

  const currentRoleLabel =
    role === 'super-admin' ? 'Super Admin' : role === 'admin' ? 'Admin' : 'User';

  const visibleAdminLinks = getVisibleAdminLinks(isSuperAdmin);

  // Force-close the drawer if lockdown mode activates while it is open.
  useEffect(() => {
    if (lockdownActive && isOpen) onClose();
  }, [lockdownActive, isOpen, onClose]);

  // Lock body scroll and listen for Escape when open
  useEffect(() => {
    if (!isOpen) return;

    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  const handleLogoutConfirm = async () => {
    setLoggingOut(true);
    try {
      await logoutUser();
      clearActiveUser();
      setLogoutModalOpen(false);
      onClose();
      navigate('/login');
    } catch {
      console.error('Logout failed');
      toast.error('Failed to log out. Please try again.');
    } finally {
      setLoggingOut(false);
    }
  };

  if (!user || lockdownActive) return null;

  return (
    <>
      <div
        className={`fixed inset-0 z-[240] md:hidden transition-opacity duration-300 ${
          isOpen ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
        }`}
        role="dialog"
        aria-modal="true"
        aria-label="Mobile navigation"
      >
        {/* Backdrop */}
        <div
          onClick={onClose}
          className={`absolute inset-0 bg-slate-950/60 backdrop-blur-xs transition-opacity duration-300 ${
            isOpen ? 'opacity-100' : 'opacity-0'
          }`}
          aria-hidden="true"
        />

        {/* Drawer Panel */}
        <aside
          className={`absolute right-0 top-0 h-full w-[min(82vw,22rem)] border-l border-border-subtle bg-nav-surface shadow-2xl transition-transform duration-300 ease-out flex flex-col ${
            isOpen ? 'translate-x-0' : 'translate-x-full'
          }`}
        >
          {/* Header */}
          <div className="flex h-16 shrink-0 items-center justify-between border-b border-border-subtle px-5">
            <p className="text-xs font-bold uppercase tracking-[0.15em] text-text-muted">
              Navigation
            </p>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close menu"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-surface-subtle text-text-secondary transition-colors hover:bg-surface-muted hover:text-text-primary"
            >
              <FaTimes className="text-base" />
            </button>
          </div>

          {/* Links Body */}
          <div className="flex-1 overflow-y-auto px-4 py-5 space-y-6">
            <section>
              <p className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-text-muted">
                Member Hub
              </p>
              <nav className="space-y-1">
                {MEMBER_NAV_LINKS.map(({ to, label, icon }) => {
                  const active = location.pathname === to;
                  const disabled = isRouteDisabledDuringLockdown(to, lockdownActive);

                  if (disabled) {
                    return (
                      <span
                        key={to}
                        className="flex items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium text-text-muted opacity-50 cursor-not-allowed"
                      >
                        {createElement(icon, { className: 'text-sm shrink-0' })}
                        <span>{label}</span>
                      </span>
                    );
                  }

                  return (
                    <Link
                      key={to}
                      to={to}
                      onClick={onClose}
                      className={`flex items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors ${
                        active
                          ? 'bg-red-600 text-white shadow-sm shadow-red-600/25'
                          : 'text-text-secondary hover:bg-surface-subtle hover:text-text-primary'
                      }`}
                    >
                      {createElement(icon, { className: 'text-sm shrink-0' })}
                      <span>{label}</span>
                    </Link>
                  );
                })}
              </nav>
            </section>

            {isAdmin && (
              <section>
                <p className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-text-muted">
                  Administration
                </p>
                <nav className="space-y-1">
                  {visibleAdminLinks.map(({ to, label, icon }) => {
                    const active = location.pathname === to;
                    const disabled = isRouteDisabledDuringLockdown(to, lockdownActive);

                    if (disabled) {
                      return (
                        <span
                          key={to}
                          className="flex items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium text-text-muted opacity-50 cursor-not-allowed"
                        >
                          {createElement(icon, { className: 'text-sm shrink-0' })}
                          <span>{label}</span>
                        </span>
                      );
                    }

                    return (
                      <Link
                        key={to}
                        to={to}
                        onClick={onClose}
                        className={`flex items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors ${
                          active
                            ? 'bg-red-600 text-white shadow-sm shadow-red-600/25'
                            : 'text-text-secondary hover:bg-surface-subtle hover:text-text-primary'
                        }`}
                      >
                        {createElement(icon, { className: 'text-sm shrink-0' })}
                        <span>{label}</span>
                      </Link>
                    );
                  })}
                </nav>
              </section>
            )}

            <section className="border-t border-border-subtle pt-5">
              <p className="mb-2.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-text-muted">
                Account & Preferences
              </p>
              <div className="space-y-1">
                <button
                  type="button"
                  onClick={toggleTheme}
                  aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                  className="flex w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-left text-sm font-medium text-text-secondary hover:bg-surface-subtle hover:text-text-primary transition-colors"
                >
                  {theme === 'dark' ? (
                    <FaSun className="text-amber-500" />
                  ) : (
                    <FaMoon className="text-indigo-600" />
                  )}
                  <span>Theme: {theme === 'dark' ? 'Dark' : 'Light'}</span>
                </button>

                {!lockdownActive && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        navigate('/profile');
                      }}
                      className="flex w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-left text-sm font-medium text-text-secondary hover:bg-surface-subtle hover:text-text-primary transition-colors"
                    >
                      <FaUserCircle className="text-base text-accent" />
                      <span>Profile</span>
                    </button>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          navigate('/admin-control');
                        }}
                        className="flex w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-left text-sm font-medium text-text-secondary hover:bg-surface-subtle hover:text-text-primary transition-colors"
                      >
                        <FaUserShield className="text-base text-accent" />
                        <span>Admin Control</span>
                      </button>
                    )}
                    {isSuperAdmin && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          navigate('/admin-users');
                        }}
                        className="flex w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-left text-sm font-medium text-text-secondary hover:bg-surface-subtle hover:text-text-primary transition-colors"
                      >
                        <FaUserShield className="text-base text-accent" />
                        <span>Admin Users</span>
                      </button>
                    )}
                  </>
                )}
              </div>
            </section>
          </div>

          {/* Drawer Footer */}
          <div className="shrink-0 border-t border-border-subtle bg-surface-subtle p-4">
            <div className="mb-3">
              <p className="truncate text-xs font-semibold text-text-primary">
                {currentUserName}
              </p>
              <p className="text-[11px] font-medium uppercase tracking-wider text-text-muted">
                {currentRoleLabel}
              </p>
            </div>

            {lockdownActive ? (
              <p className="rounded-md bg-danger-subtle p-2 text-xs font-medium text-danger border border-danger-border">
                Lockdown active. Account actions disabled.
              </p>
            ) : (
              <button
                type="button"
                onClick={() => setLogoutModalOpen(true)}
                className="btn-danger w-full py-2 text-xs"
              >
                <FaSignOutAlt />
                <span>Log Out</span>
              </button>
            )}
          </div>
        </aside>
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
    </>
  );
}
