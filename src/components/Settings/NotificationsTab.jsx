import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../../services/firebase';
import { useAuth } from '../../context/AuthContext';
import { updateUserPreferences } from '../../services/firestoreService';

const MEMBER_TOGGLES = [
  { key: 'nutritionReviews', label: 'Nutrition log reviews' },
  { key: 'membershipExpiry', label: 'Membership expiry reminders' },
  { key: 'announcements', label: 'Gym broadcasts' },
];

const ADMIN_TOGGLES = [
  { key: 'requestDecisions', label: 'Change request decisions' },
  { key: 'membershipExpiry', label: 'Expiring memberships' },
  { key: 'pendingNutrition', label: 'Pending nutrition submissions' },
  { key: 'announcements', label: 'Gym broadcasts' },
];

const WATCHLIST_TOGGLES = [
  { key: 'changeRequests', label: 'Change Requests', critical: true },
  { key: 'todayEdits', label: 'Same-day manager edits' },
  { key: 'overrides', label: 'Membership overrides' },
];

export default function NotificationsTab() {
  const { user, isAdmin, isSuperAdmin } = useAuth();
  const [toggles, setToggles] = useState({});
  const [initialToggles, setInitialToggles] = useState({});
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      try {
        const snap = await getDoc(doc(db, 'users', user?.uid || ''));
        const prefs = snap.exists() ? snap.data()?.preferences : null;
        const notifs = prefs && typeof prefs === 'object' ? prefs.notifications : null;
        const base = notifs && typeof notifs === 'object' ? notifs : {};
        if (!cancelled) {
          setToggles(base);
          setInitialToggles(base);
        }
      } catch {
        if (!cancelled) {
          setToggles({});
          setInitialToggles({});
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [user?.uid]);

  const allKeys = [
    ...(isAdmin ? ADMIN_TOGGLES : MEMBER_TOGGLES).map((t) => t.key),
    ...(isSuperAdmin ? WATCHLIST_TOGGLES.map((t) => t.key) : []),
  ];
  const dirty = allKeys.some((key) => Boolean(toggles[key]) !== Boolean(initialToggles[key]));

  const toggle = (key) => {
    setToggles((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSave = async () => {
    if (!user?.uid || saving) return;
    setSaving(true);
    try {
      const payload = {};
      allKeys.forEach((key) => {
        payload[key] = Boolean(toggles[key]);
      });
      await updateUserPreferences(user?.uid, { notifications: payload });
      setInitialToggles(toggles);
      toast.success('Notification preferences saved');
    } catch {
      toast.error('Failed to save notification preferences');
    } finally {
      setSaving(false);
    }
  };

  const Switch = ({ checked, onChange, ariaLabel }) => (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors ${checked ? 'bg-red-600' : 'bg-surface-muted border border-border-default'}`}
    >
      <span
        aria-hidden="true"
        className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${checked ? 'translate-x-4' : 'translate-x-0'}`}
      />
    </button>
  );

  if (loading) {
    return <p className="text-xs text-text-muted">Loading notification preferences…</p>;
  }

  return (
    <section className="rounded-2xl bg-surface border border-border-subtle p-5 sm:p-6 shadow-sm space-y-4">
      <div>
        <h2 className="text-base font-bold text-text-primary">Notifications</h2>
        <p className="mt-1 text-xs text-text-muted">In-app notification preferences</p>
      </div>
      <div className="space-y-3">
        {(isAdmin ? ADMIN_TOGGLES : MEMBER_TOGGLES).map((item) => (
          <div key={item.key} className="flex items-center justify-between gap-3 rounded-lg border border-border-subtle bg-surface-muted/40 px-3 py-2.5">
            <span className="text-xs text-text-secondary">{item.label}</span>
            <Switch checked={Boolean(toggles[item.key])} onChange={() => toggle(item.key)} ariaLabel={item.label} />
          </div>
        ))}
      </div>
      {isSuperAdmin ? (
        <div className="space-y-3">
          <p className="text-[11px] uppercase tracking-[0.14em] text-text-muted">Attendance Watchlist</p>
          {WATCHLIST_TOGGLES.map((item) => (
            <div key={item.key} className="space-y-1">
              <div className="flex items-center justify-between gap-3 rounded-lg border border-border-subtle bg-surface-muted/40 px-3 py-2.5">
                <div className="flex items-center gap-2 text-xs text-text-secondary">
                  <span>{item.label}</span>
                  {item.critical ? (
                    <span className="rounded-full bg-[rgba(239,68,68,0.1)] px-1.5 py-0.5 text-[10px] font-semibold text-red-600 border border-red-500/30">Critical</span>
                  ) : null}
                </div>
                <Switch checked={Boolean(toggles[item.key])} onChange={() => toggle(item.key)} ariaLabel={item.label} />
              </div>
              {item.critical && !toggles[item.key] ? (
                <p className="px-3 text-[11px] text-amber-600">
                  Turning off Change Requests hides owner review alerts for pending attendance change requests.
                </p>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
      <div className="flex justify-end">
        <button
          type="button"
          disabled={saving || !dirty}
          onClick={handleSave}
          className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-500 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {saving ? 'Saving…' : 'Save Changes'}
        </button>
      </div>
      {dirty ? <p className="text-xs text-amber-600">Unsaved changes</p> : null}
    </section>
  );
}
