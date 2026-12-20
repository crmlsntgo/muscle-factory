import { useState } from 'react';
import { Link } from 'react-router-dom';
import { FaBars, FaDumbbell } from 'react-icons/fa';
import NotificationsPopover from './NotificationsPopover';
import MobileNavDrawer from './MobileNavDrawer';
import { useLockdown } from '../../context/useLockdown';

export default function Navbar() {
  const { lockdownActive } = useLockdown();
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [prevLockdownActive, setPrevLockdownActive] = useState(lockdownActive);

  if (prevLockdownActive !== lockdownActive) {
    setPrevLockdownActive(lockdownActive);
    if (lockdownActive) setMobileDrawerOpen(false);
  }

  return (
    <>
      <header className="sticky top-0 z-50 w-full border-b border-border-subtle bg-nav-surface/95 backdrop-blur-md transition-colors">
        <div className="w-full px-4 sm:px-6">
          <div className="flex h-16 items-center justify-between gap-4">
            {/* Brand Logo */}
            <Link
              to={lockdownActive ? '/gym-logs' : '/dashboard'}
              className="flex items-center gap-2.5 text-text-primary font-black tracking-tight text-xl focus-visible:outline-2 focus-visible:outline-accent rounded-md px-1 py-0.5"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent text-accent-contrast shadow-xs">
                <FaDumbbell className="text-base" />
              </span>
              <span className="hidden sm:inline">Muscle Factory</span>
              <span className="sm:hidden">MF</span>
            </Link>

            {/* Right Controls */}
            <div className="flex items-center gap-2 sm:gap-3">
              {!lockdownActive && <NotificationsPopover />}

              {/* Mobile Menu Toggle Button */}
              {!lockdownActive && (
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(true)}
                  aria-label="Open navigation menu"
                  aria-expanded={mobileDrawerOpen}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-border-default bg-surface text-text-secondary transition-colors hover:bg-surface-subtle hover:text-text-primary md:hidden focus-visible:outline-2 focus-visible:outline-accent"
                >
                  <FaBars className="text-base" />
                </button>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Extracted Mobile Navigation Drawer */}
      {!lockdownActive && (
        <MobileNavDrawer
          isOpen={mobileDrawerOpen && !lockdownActive}
          onClose={() => setMobileDrawerOpen(false)}
        />
      )}
    </>
  );
}
