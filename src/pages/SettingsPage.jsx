import { useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion as Motion, useReducedMotion } from 'motion/react';
import { useAuth } from '../context/AuthContext';
import AccountTab from '../components/Settings/AccountTab';
import SecurityTab from '../components/Settings/SecurityTab';
import PreferencesTab from '../components/Settings/PreferencesTab';
import NotificationsTab from '../components/Settings/NotificationsTab';
import GymOpsTab from '../components/Settings/GymOpsTab';
import StaffRolesTab from '../components/Settings/StaffRolesTab';

const PERSONAL_TABS = [
  { id: 'account', label: 'Account' },
  { id: 'security', label: 'Security' },
  { id: 'preferences', label: 'Preferences' },
  { id: 'notifications', label: 'Notifications' },
];

const ADMIN_TABS = [
  { id: 'gym-ops', label: 'Gym Operations' },
  { id: 'team', label: 'Staff & Roles' },
];

export default function SettingsPage() {
  const { isSuperAdmin } = useAuth();
  const shouldReduce = useReducedMotion();
  const [searchParams, setSearchParams] = useSearchParams();

  const rawTab = searchParams.get('tab');
  const activeTab = useMemo(() => {
    const personalIds = PERSONAL_TABS.map((t) => t.id);
    if (personalIds.includes(rawTab)) return rawTab;
    if (isSuperAdmin && (rawTab === 'gym-ops' || rawTab === 'team')) return rawTab;
    return 'account';
  }, [rawTab, isSuperAdmin]);

  const fadeIn = (delay = 0) =>
    shouldReduce
      ? {}
      : {
          initial: { opacity: 0 },
          animate: { opacity: 1 },
          exit: { opacity: 0 },
          transition: { duration: 0.18, delay },
        };

  const setTab = (tabId) => {
    setSearchParams({ tab: tabId }, { replace: true });
  };

  useEffect(() => {
    if (!isSuperAdmin && (rawTab === 'gym-ops' || rawTab === 'team')) {
      setSearchParams({ tab: 'account' }, { replace: true });
    }
  }, [rawTab, isSuperAdmin, setSearchParams]);

  const renderTab = () => {
    switch (activeTab) {
      case 'security':
        return <SecurityTab />;
      case 'preferences':
        return <PreferencesTab />;
      case 'notifications':
        return <NotificationsTab />;
      case 'gym-ops':
        return isSuperAdmin ? <GymOpsTab /> : null;
      case 'team':
        return isSuperAdmin ? <StaffRolesTab /> : null;
      default:
        return <AccountTab />;
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-accent">
          <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
          SETTINGS
        </p>
        <h1 className="mt-1 text-2xl font-bold text-text-primary">Settings</h1>
        <p className="text-text-secondary text-sm mt-1">Manage your account, security, preferences, and notifications.</p>
      </div>

      {/* Mobile pill tabs */}
      <div className="md:hidden -mx-4 px-4 overflow-x-auto">
        <div className="flex items-center gap-1.5 pb-2">
          {[...PERSONAL_TABS, ...(isSuperAdmin ? ADMIN_TABS : [])].map((tab) => (
            <button
              key={tab.id}
              type="button"
              aria-pressed={activeTab === tab.id}
              onClick={() => setTab(tab.id)}
              className={`shrink-0 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                activeTab === tab.id
                  ? 'border-red-500 bg-red-600 text-white'
                  : 'border-border-default bg-surface text-text-secondary hover:text-text-primary'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-[232px_1fr] lg:grid-cols-[232px_minmax(0,1fr)]">
        {/* Left rail */}
        <aside className="hidden md:block sticky top-6 self-start rounded-xl border border-border-subtle bg-surface p-3 space-y-4">
          <div>
            <p className="mb-1.5 px-2.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-text-muted">Personal</p>
            {PERSONAL_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                aria-pressed={activeTab === tab.id}
                onClick={() => setTab(tab.id)}
                className={`flex w-full items-center rounded-lg px-2.5 py-2 text-left text-xs font-semibold transition-colors ${
                  activeTab === tab.id
                    ? 'bg-accent-subtle text-accent'
                    : 'text-text-secondary hover:bg-surface-muted hover:text-text-primary'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          {isSuperAdmin ? (
            <div>
              <p className="mb-1.5 px-2.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-text-muted">Administration</p>
              {ADMIN_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={activeTab === tab.id}
                  onClick={() => setTab(tab.id)}
                  className={`flex w-full items-center rounded-lg px-2.5 py-2 text-left text-xs font-semibold transition-colors ${
                    activeTab === tab.id
                      ? 'bg-accent-subtle text-accent'
                      : 'text-text-secondary hover:bg-surface-muted hover:text-text-primary'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          ) : null}
        </aside>

        {/* Right column */}
        <main className="max-w-3xl space-y-6">
          <AnimatePresence mode="wait" initial={false}>
            <Motion.div key={activeTab} {...fadeIn(0.05)} className="space-y-6">
              {renderTab()}
            </Motion.div>
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
}
