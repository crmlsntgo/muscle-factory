import { useState } from 'react';
import toast from 'react-hot-toast';
import { Eye, EyeOff, LogOut, Mail, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { logoutUser } from '../../services/authService';
import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  sendEmailVerification,
  sendPasswordResetEmail,
  updatePassword,
} from 'firebase/auth';
import { auth } from '../../services/firebase';

const ERROR_MESSAGES = {
  'auth/wrong-password': 'Current password is incorrect.',
  'auth/invalid-credential': 'Current password is incorrect.',
  'auth/weak-password': 'New password is too weak — use at least 8 characters.',
  'auth/requires-recent-login': 'Please sign out and sign back in, then retry.',
};

const strengthOf = (password) => {
  if (!password) return 0;
  let score = 0;
  if (password.length >= 8) score += 1;
  if (/[A-Z]/.test(password)) score += 1;
  if (/[0-9]/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password)) score += 1;
  return score;
};

export default function SecurityTab() {
  const { user, isAdmin } = useAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [changing, setChanging] = useState(false);
  const [changeError, setChangeError] = useState('');
  const [verifying, setVerifying] = useState(false);

  const hasPasswordProvider = (user?.providerData || []).some((p) => p?.providerId === 'password');
  const hasGoogleProvider = (user?.providerData || []).some((p) => p?.providerId === 'google.com');

  const blank = (value) => !(value || '').trim();
  const currentBlank = blank(currentPassword);
  const newBlank = blank(newPassword);
  const confirmBlank = blank(confirmPassword);
  const passwordsMatch = newPassword === confirmPassword;
  const newValid = !newBlank && newPassword.length >= 8;
  const strength = strengthOf(newPassword);
  const canChange =
    !currentBlank && !newBlank && !confirmBlank && newValid && passwordsMatch && !changing;

  const handleChangePassword = async () => {
    if (!canChange) return;
    setChanging(true);
    setChangeError('');
    try {
      const credential = EmailAuthProvider.credential(user?.email || '', currentPassword);
      await reauthenticateWithCredential(auth.currentUser, credential);
      await updatePassword(auth.currentUser, newPassword);
      toast.success('Password updated');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      const code = err?.code;
      setChangeError(ERROR_MESSAGES[code] || 'Failed to update password');
      toast.error(ERROR_MESSAGES[code] || 'Failed to update password');
    } finally {
      setChanging(false);
    }
  };

  const handleSendVerification = async () => {
    if (!auth.currentUser || verifying) return;
    setVerifying(true);
    try {
      await sendEmailVerification(auth.currentUser);
      toast.success('Verification email sent');
    } catch {
      toast.error('Failed to send verification email');
    } finally {
      setVerifying(false);
    }
  };

  const handleSendReset = async () => {
    if (!user?.email) return;
    try {
      await sendPasswordResetEmail(auth, user.email);
      toast.success('Password reset email sent');
    } catch {
      toast.error('Failed to send password reset email');
    }
  };

  const handleSignOut = async () => {
    try {
      await logoutUser();
      toast.success('Signed out');
    } catch {
      toast.error('Failed to sign out');
    }
  };

  const strengthLabel = ['Weak', 'Fair', 'Good', 'Strong', 'Very strong'][strength];

  return (
    <div className="space-y-6">
      <section className="rounded-2xl bg-surface border border-border-subtle p-5 sm:p-6 shadow-sm space-y-4">
        <div>
          <h2 className="text-base font-bold text-text-primary">Authentication</h2>
          <p className="mt-1 text-xs text-text-muted">Provider, verification, and credentials.</p>
        </div>

        {hasPasswordProvider ? (
          <div className="space-y-3">
            <p className="text-xs font-semibold text-text-primary">Change Password</p>
            <div className="space-y-2.5">
              <div className="relative">
                <input
                  type={showCurrent ? 'text' : 'password'}
                  placeholder="Current password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full rounded-xl bg-surface-muted border border-border-default px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/15"
                />
                <button type="button" aria-label={showCurrent ? 'Hide current password' : 'Show current password'} onClick={() => setShowCurrent((p) => !p)} className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-primary">
                  {showCurrent ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
                </button>
              </div>
              <div className="relative">
                <input
                  type={showNew ? 'text' : 'password'}
                  placeholder="New password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full rounded-xl bg-surface-muted border border-border-default px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/15"
                />
                <button type="button" aria-label={showNew ? 'Hide new password' : 'Show new password'} onClick={() => setShowNew((p) => !p)} className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-primary">
                  {showNew ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
                </button>
              </div>
              <div className="relative">
                <input
                  type={showConfirm ? 'text' : 'password'}
                  placeholder="Confirm new password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full rounded-xl bg-surface-muted border border-border-default px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/15"
                />
                <button type="button" aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'} onClick={() => setShowConfirm((p) => !p)} className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-primary">
                  {showConfirm ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
                </button>
              </div>
            </div>
            {newPassword ? (
              <div className="space-y-1">
                <div className="flex h-1.5 gap-1">
                  {[0, 1, 2, 3, 4].map((i) => (
                    <div key={i} className={`h-full flex-1 rounded-full ${i < strength ? 'bg-accent' : 'bg-surface-muted'}`} />
                  ))}
                </div>
                <p className="text-[11px] text-text-muted tabular-nums">{strengthLabel}</p>
              </div>
            ) : null}
            {!newBlank && !newValid ? <p role="alert" className="text-xs text-danger">Password must be at least 8 characters.</p> : null}
            {!confirmBlank && !passwordsMatch ? <p role="alert" className="text-xs text-danger">Passwords do not match.</p> : null}
            {changeError ? <p role="alert" className="text-xs text-danger">{changeError}</p> : null}
            <div className="flex justify-end">
              <button type="button" disabled={!canChange} onClick={handleChangePassword} className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-500 disabled:opacity-50 disabled:cursor-not-allowed">
                {changing ? 'Updating…' : 'Save Changes'}
              </button>
            </div>
          </div>
        ) : null}

        {hasGoogleProvider && !hasPasswordProvider ? (
          <div className="rounded-xl border border-border-subtle bg-surface-muted/50 px-3 py-2.5 text-xs text-text-secondary">
            Password is managed in your Google Account — sign in with Google to continue.
          </div>
        ) : null}

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-subtle bg-surface-muted/50 px-3 py-2.5">
            <div className="flex items-center gap-2 text-xs">
              <Mail size={14} className="text-text-muted shrink-0" aria-hidden="true" />
              <span className="text-text-primary">Email verification</span>
            </div>
            {user?.emailVerified ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-[rgba(16,185,129,0.1)] px-2 py-0.5 text-[11px] font-semibold text-emerald-600 border border-emerald-500/30">
                <ShieldCheck size={12} aria-hidden="true" />
                Verified
              </span>
            ) : (
              <button type="button" disabled={verifying} onClick={handleSendVerification} className="rounded-lg border border-border-default px-2.5 py-1 text-[11px] font-semibold text-text-secondary transition-colors hover:border-accent hover:text-accent disabled:opacity-50">
                Send Verification Email
              </button>
            )}
          </div>
          <button type="button" onClick={handleSendReset} className="rounded-lg border border-border-default px-3 py-1.5 text-xs font-semibold text-text-secondary transition-colors hover:border-accent hover:text-accent">
            Send password reset email
          </button>
        </div>
      </section>

      <section className="rounded-2xl bg-surface border border-border-subtle p-5 sm:p-6 shadow-sm space-y-3">
        <h2 className="text-base font-bold text-text-primary">Session</h2>
        <p className="mt-1 text-xs text-text-muted">End this session on this device.</p>
        <button type="button" onClick={handleSignOut} className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/30 px-4 py-2 text-xs font-semibold text-red-600 transition-colors hover:bg-[rgba(239,68,68,0.08)]">
          <LogOut size={14} aria-hidden="true" />
          Sign out
        </button>
      </section>

      {!isAdmin ? (
        <section className="rounded-2xl bg-surface border border-border-subtle p-5 sm:p-6 shadow-sm space-y-3">
          <h2 className="text-base font-bold text-text-primary">Account deactivation</h2>
          <p className="mt-1 text-xs text-text-secondary">
            Need account deactivation? Ask the gym front desk — attendance history is preserved.
          </p>
        </section>
      ) : null}
    </div>
  );
}
