import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Copy, User } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  getMemberships,
  getUserClient,
  updateUserAccountName,
} from '../../services/firestoreService';

const normalizeEmail = (value) => (value || '').trim().toLowerCase();

const monogram = (name) => {
  const cleaned = (name || '').trim();
  if (!cleaned) return 'MF';
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0].charAt(0) + words[words.length - 1].charAt(0)).toUpperCase();
};

const roleLabel = (isAdmin, isSuperAdmin) => {
  if (isSuperAdmin) return 'Owner (Super Admin)';
  if (isAdmin) return 'Manager (Admin)';
  return 'Member';
};

export default function AccountTab() {
  const { user, isAdmin, isSuperAdmin, accountName, refreshAccountName } = useAuth();
  const [name, setName] = useState('');
  const [initialName, setInitialName] = useState('');
  const [saving, setSaving] = useState(false);
  const [membership, setMembership] = useState(null);
  const [membershipLoading, setMembershipLoading] = useState(true);

  useEffect(() => {
    const fallback = accountName || user?.displayName || '';
    setName(fallback);
    setInitialName(fallback);
  }, [accountName, user?.displayName]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setMembershipLoading(true);
      try {
        const client = await getUserClient(user?.uid || '').catch(() => null);
        const rows = await getMemberships().catch(() => []);
        if (cancelled) return;
        const email = normalizeEmail(user?.email);
        const linked =
          rows.find((r) => client && r.clientId === client.id) ||
          rows.find((r) => email && normalizeEmail(r.memberEmail) === email);
        setMembership(linked || null);
      } catch {
        setMembership(null);
      } finally {
        if (!cancelled) setMembershipLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [user?.uid, user?.email]);

  const trimmed = name.replace(/\s+/g, ' ').trim();
  const nameError = trimmed && trimmed.length > 80 ? 'Display name must be 80 characters or fewer.' : '';
  const dirty = trimmed !== initialName.replace(/\s+/g, ' ').trim();

  const handleSave = async () => {
    if (!trimmed || trimmed.length > 80 || saving) return;
    setSaving(true);
    try {
      await updateUserAccountName(user?.uid || '', trimmed, { isAdmin, isSuperAdmin });
      await refreshAccountName();
      setInitialName(trimmed);
      toast.success('Display name updated');
    } catch {
      toast.error('Failed to update display name');
    } finally {
      setSaving(false);
    }
  };

  const copyUid = () => {
    if (!user?.uid) return;
    try {
      navigator.clipboard.writeText(user.uid);
      toast.success('User ID copied');
    } catch {
      toast.error('Could not copy User ID');
    }
  };

  const initials = monogram(trimmed || accountName || user?.displayName);

  return (
    <div className="space-y-6">
      <section className="rounded-2xl bg-surface border border-border-subtle p-5 sm:p-6 shadow-sm space-y-4">
        <div>
          <h2 className="text-base font-bold text-text-primary">Account</h2>
          <p className="mt-1 text-xs text-text-muted">Your profile details and role across Muscle Factory.</p>
        </div>

        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-5">
          <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-accent-subtle text-xl font-bold text-accent tabular-nums">
            {initials}
          </span>
          <div className="min-w-0 flex-1 space-y-3">
            <div>
              <label htmlFor="settings-display-name" className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted mb-1">
                Display Name
              </label>
              <input
                id="settings-display-name"
                type="text"
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-xl bg-surface-muted border border-border-default px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/15"
              />
              {nameError ? <p role="alert" className="mt-1 text-xs text-danger">{nameError}</p> : null}
            </div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-border-subtle bg-surface-muted px-2.5 py-1 text-[11px] font-semibold tabular-nums text-text-secondary">
              <User size={12} aria-hidden="true" />
              {roleLabel(isAdmin, isSuperAdmin)}
            </div>
          </div>
        </div>

        <div className="space-y-1.5 text-xs">
          <div className="flex items-start justify-between gap-3">
            <span className="text-text-muted">Email</span>
            <span className="font-medium text-text-primary break-words [overflow-wrap:anywhere]">{user?.email || '—'}</span>
          </div>
          <p className="text-text-muted text-[11px]">
            Login email cannot be changed here — it is the credential tied to your account.
          </p>
          <div className="flex items-start justify-between gap-3">
            <span className="text-text-muted">User ID</span>
            <span className="inline-flex items-center gap-1.5 font-medium text-text-primary tabular-nums">
              {user?.uid || '—'}
              <button type="button" aria-label="Copy User ID" onClick={copyUid} className="rounded-lg p-1 text-text-muted hover:text-accent transition-colors">
                <Copy size={13} aria-hidden="true" />
              </button>
            </span>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            disabled={saving || !dirty || !!nameError || !trimmed}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-500 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {saving ? 'Saving…' : 'Save Changes'}
          </button>
        </div>
        {dirty ? <p className="text-xs text-amber-600">Unsaved changes</p> : null}
      </section>

      {!isAdmin ? (
        <section className="rounded-2xl bg-surface border border-border-subtle p-5 sm:p-6 shadow-sm space-y-4">
          <h2 className="text-base font-bold text-text-primary">Profile shortcut</h2>
          <p className="mt-1 text-xs text-text-muted">
            Body stats, height, weight & macro goals live in Profile.
          </p>
          <Link
            to="/profile"
            className="inline-flex items-center gap-1.5 rounded-xl border border-border-default px-4 py-2 text-xs font-semibold text-text-secondary transition-colors hover:border-accent hover:text-accent"
          >
            Open Profile
          </Link>
        </section>
      ) : null}

      {!isAdmin ? (
        <section className="rounded-2xl bg-surface border border-border-subtle p-5 sm:p-6 shadow-sm space-y-3">
          <h2 className="text-base font-bold text-text-primary">Membership summary</h2>
          {membershipLoading ? (
            <p className="text-xs text-text-muted">Loading membership…</p>
          ) : membership ? (
            <div className="space-y-1.5 text-xs">
              <div className="flex items-start justify-between gap-3">
                <span className="text-text-muted">Plan</span>
                <span className="font-medium text-text-primary">{membership.membershipType || '—'}</span>
              </div>
              <div className="flex items-start justify-between gap-3">
                <span className="text-text-muted">Payment</span>
                <span className="font-medium text-text-primary">{membership.paymentMethod || '—'}</span>
              </div>
              <div className="flex items-start justify-between gap-3">
                <span className="text-text-muted">Start</span>
                <span className="font-medium text-text-primary tabular-nums">{membership.startDate || '—'}</span>
              </div>
              <div className="flex items-start justify-between gap-3">
                <span className="text-text-muted">Expires</span>
                <span className="font-medium text-text-primary tabular-nums">{membership.expirationDate || '—'}</span>
              </div>
            </div>
          ) : (
            <p className="text-xs text-text-muted">No linked membership record found.</p>
          )}
        </section>
      ) : null}

      {isAdmin && !isSuperAdmin ? (
        <section className="rounded-2xl bg-surface border border-border-subtle p-5 sm:p-6 shadow-sm space-y-3">
          <h2 className="text-base font-bold text-text-primary">Desk Policy</h2>
          <p className="text-xs text-text-secondary">
            Today&apos;s edits notify owner · Past dates require change request · Hard-deleting logs is disabled
          </p>
        </section>
      ) : null}
    </div>
  );
}
