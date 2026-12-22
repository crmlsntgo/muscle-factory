import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Shield, UserMinus, UserPlus, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  findUserByEmail,
  getStaffAccounts,
  grantAdminRole,
  revokeAdminRole,
} from '../../services/firestoreService';

export default function StaffRolesTab() {
  const { user, isSuperAdmin } = useAuth();
  const [owners, setOwners] = useState([]);
  const [managers, setManagers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState('');
  const [lookingUp, setLookingUp] = useState(false);
  const [preview, setPreview] = useState(null);
  const [lookupMessage, setLookupMessage] = useState('');
  const [granting, setGranting] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState(null);
  const [revoking, setRevoking] = useState(false);

  const loadStaff = async () => {
    setLoading(true);
    try {
      const data = await getStaffAccounts();
      setOwners(data.owners || []);
      setManagers(data.managers || []);
    } catch {
      toast.error('Failed to load staff accounts');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStaff();
    // Deps intentionally empty: staff list refreshes after actions.
  }, []);

  useEffect(() => {
    const handleKey = (e) => {
      if (e.key === 'Escape') setConfirmRevoke(null);
    };
    if (confirmRevoke) {
      document.addEventListener('keydown', handleKey);
    }
    return () => document.removeEventListener('keydown', handleKey);
  }, [confirmRevoke]);

  const normalizeEmail = (value) => (value || '').trim().toLowerCase();

  const handleLookup = async () => {
    const normalized = normalizeEmail(email);
    if (!normalized) {
      setLookupMessage('Enter the registered email address.');
      setPreview(null);
      return;
    }
    setLookingUp(true);
    setLookupMessage('');
    setPreview(null);
    try {
      const found = await findUserByEmail(normalized);
      if (!found) {
        setLookupMessage('No user account matches that email.');
        setPreview(null);
        return;
      }
      const alreadyManager = managers.some((m) => m.uid === found.uid);
      const alreadyOwner = owners.some((o) => o.uid === found.uid);
      if (alreadyManager || alreadyOwner) {
        setLookupMessage(alreadyOwner ? 'That user is already an Owner.' : 'That user is already a Manager.');
        setPreview(null);
        return;
      }
      setPreview(found);
    } catch {
      setLookupMessage('Could not look up that email. Permission denied or no access.');
      setPreview(null);
    } finally {
      setLookingUp(false);
    }
  };

  const handleGrant = async () => {
    if (!preview || granting) return;
    setGranting(true);
    try {
      await grantAdminRole({
        uid: preview.uid,
        name: preview.name || preview.displayName || '',
        email: preview.email || '',
      });
      toast.success(`${preview.name || 'Manager'} is now a Manager.`);
      setPreview(null);
      setEmail('');
      await loadStaff();
    } catch {
      toast.error('Failed to grant admin role.');
    } finally {
      setGranting(false);
    }
  };

  const handleRevoke = async () => {
    if (!confirmRevoke || revoking) return;
    setRevoking(true);
    try {
      await revokeAdminRole(confirmRevoke.uid);
      toast.success(`${confirmRevoke.name || 'Manager'} access revoked.`);
      setConfirmRevoke(null);
      await loadStaff();
    } catch {
      toast.error('Failed to revoke admin role.');
    } finally {
      setRevoking(false);
    }
  };

  if (!isSuperAdmin) return null;

  return (
    <div className="space-y-6">
      <section className="rounded-2xl bg-surface border border-border-subtle p-5 sm:p-6 shadow-sm space-y-4">
        <div>
          <h2 className="text-base font-bold text-text-primary">Staff & Roles</h2>
          <p className="mt-1 text-xs text-text-muted">Owners and Managers across Muscle Factory.</p>
        </div>

        <div className="space-y-3">
          <p className="text-[11px] uppercase tracking-[0.14em] text-text-muted">Owners (superAdmins)</p>
          {loading ? (
            <p className="text-xs text-text-muted">Loading…</p>
          ) : owners.length === 0 ? (
            <p className="text-xs text-text-muted">No owners found.</p>
          ) : (
            <div className="space-y-2">
              {owners.map((owner) => (
                <div key={owner.uid} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-subtle bg-surface-muted/40 px-3 py-2.5 text-xs">
                  <div className="min-w-0">
                    <p className="font-medium text-text-primary truncate">{owner.name || owner.email || 'Owner'}</p>
                    <p className="text-text-muted tabular-nums truncate">{owner.email || '—'} · {owner.uid}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {owner.uid === user?.uid ? (
                      <span className="rounded-full border border-border-subtle bg-surface px-2 py-0.5 text-[10px] font-semibold text-text-secondary">You</span>
                    ) : null}
                    <Shield size={14} className="text-accent shrink-0" aria-hidden="true" />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-3">
          <p className="text-[11px] uppercase tracking-[0.14em] text-text-muted">Managers (adminUsers)</p>
          {loading ? (
            <p className="text-xs text-text-muted">Loading…</p>
          ) : managers.length === 0 ? (
            <p className="text-xs text-text-muted">No managers found.</p>
          ) : (
            <div className="space-y-2">
              {managers.map((manager) => (
                <div key={manager.uid} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-subtle bg-surface-muted/40 px-3 py-2.5 text-xs">
                  <div className="min-w-0">
                    <p className="font-medium text-text-primary truncate">{manager.name || manager.email || 'Manager'}</p>
                    <p className="text-text-muted tabular-nums truncate">{manager.email || '—'} · {manager.uid}</p>
                  </div>
                  {manager.uid === user?.uid ? (
                    <span className="rounded-full border border-border-subtle bg-surface px-2 py-0.5 text-[10px] font-semibold text-text-secondary">You</span>
                  ) : (
                    <button
                      type="button"
                      aria-label={`Revoke access for ${manager.name || manager.email || 'manager'}`}
                      onClick={() => setConfirmRevoke({ uid: manager.uid, name: manager.name || manager.email || 'Manager' })}
                      className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 px-2 py-1 text-[11px] font-semibold text-red-600 transition-colors hover:bg-[rgba(239,68,68,0.08)]"
                    >
                      <UserMinus size={12} aria-hidden="true" />
                      Revoke Access
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-3">
          <p className="text-[11px] uppercase tracking-[0.14em] text-text-muted">Add Manager</p>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="email"
              aria-label="Manager email"
              placeholder="Registered member email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="flex-1 min-w-[200px] rounded-lg border border-border-default bg-surface px-3 py-2 text-xs text-text-primary focus:outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/15"
            />
            <button type="button" disabled={lookingUp || !normalizeEmail(email)} onClick={handleLookup} className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-500 disabled:opacity-50">
              <UserPlus size={14} aria-hidden="true" />
              Look up
            </button>
          </div>
          {lookupMessage ? <p role="alert" className="text-xs text-danger">{lookupMessage}</p> : null}
          {preview ? (
            <div className="rounded-lg border border-border-subtle bg-surface-muted/40 px-3 py-2.5 space-y-1.5 text-xs">
              <p className="font-medium text-text-primary">{preview.name || preview.displayName || 'Unnamed'}</p>
              <p className="text-text-muted tabular-nums">{preview.email || '—'}</p>
              <p className="text-text-muted tabular-nums break-words [overflow-wrap:anywhere]">{preview.uid}</p>
              <button type="button" disabled={granting} onClick={handleGrant} className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-500 disabled:opacity-50">
                {granting ? 'Granting…' : 'Grant Manager Access'}
              </button>
            </div>
          ) : null}
        </div>
      </section>

      {confirmRevoke ? (
        <div className="fixed inset-0 z-[400] flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-labelledby="revoke-confirm-title">
          <div className="w-full max-w-sm rounded-2xl bg-surface border border-border-subtle p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 id="revoke-confirm-title" className="text-sm font-bold text-text-primary">Revoke Manager Access</h3>
              <button type="button" aria-label="Cancel revoke" onClick={() => setConfirmRevoke(null)} className="rounded-lg p-1 text-text-secondary hover:text-text-primary">
                <X size={16} aria-hidden="true" />
              </button>
            </div>
            <p className="text-xs text-text-secondary">
              Remove <span className="font-semibold text-text-primary">{confirmRevoke.name}</span> from Managers? Attendance and membership records stay untouched.
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmRevoke(null)} className="rounded-lg border border-border-default px-4 py-2 text-xs font-semibold text-text-secondary transition-colors hover:border-accent hover:text-accent">
                Cancel
              </button>
              <button type="button" disabled={revoking} onClick={handleRevoke} className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-500 disabled:opacity-50">
                {revoking ? 'Revoking…' : 'Revoke'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
