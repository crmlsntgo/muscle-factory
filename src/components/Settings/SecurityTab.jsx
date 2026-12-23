import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Eye, EyeOff, LogOut, Mail, RefreshCw, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { logoutUser } from '../../services/authService';
import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  sendEmailVerification,
  sendPasswordResetEmail,
  updatePassword,
} from 'firebase/auth';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { auth, db, buildActionCodeSettings } from '../../services/firebase';
import PasswordRequirements from '../Common/PasswordRequirements';
import { evaluatePassword } from '../../utils/validators';

const ERROR_MESSAGES = {
  'auth/wrong-password': 'Current password is incorrect.',
  'auth/invalid-credential': 'Current password is incorrect.',
  'auth/weak-password': 'New password is too weak — use at least 8 characters.',
  'auth/requires-recent-login': 'Please sign out and sign back in, then retry.',
};

const SEND_COOLDOWN_MS = 60 * 1000;
const RATE_LIMIT_COOLDOWN_MS = 120 * 1000;

const cooldownStorageKey = (uid) => `mf_verify_email_cooldown_${uid}`;

export default function SecurityTab() {
  const { user, isAdmin, refreshAccountName } = useAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [changing, setChanging] = useState(false);
  const [changeError, setChangeError] = useState('');
  const [isVerified, setIsVerified] = useState(() => Boolean(user?.emailVerified));
  const [cooldownUntil, setCooldownUntil] = useState(null);
  const [cooldownSec, setCooldownSec] = useState(0);
  const [verificationSent, setVerificationSent] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [verifyMessage, setVerifyMessage] = useState('');
  const [focusedNew, setFocusedNew] = useState(false);
  const [samePasswordError, setSamePasswordError] = useState('');

  useEffect(() => {
    setIsVerified(Boolean(user?.emailVerified));
  }, [user?.emailVerified]);

  useEffect(() => {
    if (isVerified) {
      try {
        localStorage.removeItem(cooldownStorageKey(user?.uid || ''));
      } catch {
        // Ignore storage errors.
      }
      setCooldownUntil(null);
      setVerificationSent(false);
      setVerifyMessage('');
      return undefined;
    }
    let saved = null;
    try {
      const raw = localStorage.getItem(cooldownStorageKey(user?.uid || ''));
      if (raw) {
        const parsed = Number(raw);
        if (Number.isFinite(parsed) && parsed > Date.now()) saved = parsed;
        else localStorage.removeItem(cooldownStorageKey(user?.uid || ''));
      }
    } catch {
      saved = null;
    }
    if (saved) setCooldownUntil(saved);
    return undefined;
  }, [isVerified, user?.uid]);

  useEffect(() => {
    if (!cooldownUntil) return undefined;
    const tick = () => {
      const sec = Math.max(0, Math.ceil((cooldownUntil - Date.now()) / 1000));
      setCooldownSec(sec);
      if (sec <= 0) {
        try {
          localStorage.removeItem(cooldownStorageKey(user?.uid || ''));
        } catch {
          // Ignore storage errors.
        }
        setCooldownUntil(null);
      }
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => {
      clearInterval(timer);
    };
  }, [cooldownUntil, user?.uid]);

  const hasPasswordProvider = (user?.providerData || []).some((p) => p?.providerId === 'password');
  const hasGoogleProvider = (user?.providerData || []).some((p) => p?.providerId === 'google.com');

  const blank = (value) => !(value || '').trim();
  const currentBlank = blank(currentPassword);
  const newBlank = blank(newPassword);
  const confirmBlank = blank(confirmPassword);
  const passwordsMatch = newPassword === confirmPassword;
  const passwordCheck = evaluatePassword(newPassword);
  const newValid = passwordCheck.isValid;
  const samePassword = Boolean(currentPassword) && Boolean(newPassword) && newPassword === currentPassword;
  const invalidNew = !newBlank && !newValid;
  const canChange =
    !currentBlank &&
    !newBlank &&
    !confirmBlank &&
    newValid &&
    passwordsMatch &&
    !changing &&
    !samePassword;

  useEffect(() => {
    if (samePassword) {
      setSamePasswordError('New password must be different from your current password.');
    } else {
      setSamePasswordError('');
    }
  }, [samePassword]);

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
      const message = ERROR_MESSAGES[code] || 'Failed to update password';
      setChangeError(message);
      toast.error(message);
    } finally {
      setChanging(false);
    }
  };

  const startCooldown = (ms) => {
    const uid = user?.uid || '';
    const existing = cooldownUntil ? Number(cooldownUntil) : 0;
    const next = Math.max(existing, Date.now() + ms);
    try {
      localStorage.setItem(cooldownStorageKey(uid), String(next));
    } catch {
      // Ignore storage errors.
    }
    setCooldownUntil(next);
    setCooldownSec(Math.max(0, Math.ceil((next - Date.now()) / 1000)));
    setVerificationSent(true);
    return next;
  };

  const handleSendVerification = async () => {
    if (!auth.currentUser || verifying) return;
    if (cooldownUntil && cooldownUntil > Date.now()) return;
    setVerifying(true);
    setVerifyMessage('');
    try {
      await sendEmailVerification(auth.currentUser, buildActionCodeSettings('/settings?tab=security'));
      const next = startCooldown(SEND_COOLDOWN_MS);
      const sec = Math.max(0, Math.ceil((next - Date.now()) / 1000));
      setVerifyMessage(
        `Verification link sent to ${user?.email || 'your email'}. Check your inbox and spam folder. You can resend in ${sec}s.`
      );
      toast.success('Verification email sent');
    } catch (err) {
      if (err?.code === 'auth/too-many-requests') {
        const next = startCooldown(RATE_LIMIT_COOLDOWN_MS);
        const sec = Math.max(0, Math.ceil((next - Date.now()) / 1000));
        setVerifyMessage(
          `Please wait ${sec}s before requesting another email. Check your spam folder too.`
        );
        toast('Too many requests — please wait before requesting another email.');
        return;
      }
      if (err?.code === 'auth/unauthorized-continue-uri' && import.meta.env?.DEV) {
        console.warn('[auth] Unauthorized continue URI for verification:', err);
      }
      toast.error('Failed to send verification email');
    } finally {
      setVerifying(false);
    }
  };

  const handleRefreshStatus = async () => {
    if (!auth.currentUser || refreshing) return;
    setRefreshing(true);
    try {
      await auth.currentUser.reload();
      const nowVerified = Boolean(auth.currentUser.emailVerified);
      if (nowVerified) {
        await auth.currentUser.getIdToken(true);
        try {
          localStorage.removeItem(cooldownStorageKey(user?.uid || ''));
        } catch {
          // Ignore storage errors.
        }
        try {
          await updateDoc(doc(db, 'users', user?.uid || ''), {
            emailVerified: true,
            emailVerifiedAt: serverTimestamp(),
          });
        } catch {
          // Best-effort client-synced flag.
        }
        try {
          await refreshAccountName();
        } catch {
          // Best-effort context refresh.
        }
        setIsVerified(true);
        setCooldownUntil(null);
        setVerificationSent(false);
        setVerifyMessage('');
        toast.success('Email verified!');
      } else {
        toast('Not verified yet — click the link in your email and try again.');
      }
    } catch {
      toast.error('Failed to refresh verification status');
    } finally {
      setRefreshing(false);
    }
  };

  const handleSendReset = async () => {
    if (!user?.email) return;
    try {
      await sendPasswordResetEmail(auth, user.email, buildActionCodeSettings('/login'));
      toast.success('Password reset email sent');
    } catch (err) {
      if (err?.code === 'auth/unauthorized-continue-uri' && import.meta.env?.DEV) {
        console.warn('[auth] Unauthorized continue URI for password reset:', err);
      }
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

  const cooldownActive = Boolean(cooldownUntil) && cooldownUntil > Date.now();
  const primaryLabel = verifying
    ? 'Sending…'
    : cooldownActive
      ? `Resend in ${cooldownSec}s`
      : verificationSent || cooldownActive
        ? 'Resend Verification Email'
        : 'Send Verification Email';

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
                  onFocus={() => setFocusedNew(true)}
                  onBlur={() => setFocusedNew(false)}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full rounded-xl bg-surface-muted border border-border-default px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/15"
                />
                <button type="button" aria-label={showNew ? 'Hide new password' : 'Show new password'} onClick={() => setShowNew((p) => !p)} className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-primary">
                  {showNew ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
                </button>
              </div>
              <PasswordRequirements
                password={newPassword}
                visible={focusedNew || newPassword.length > 0 || Boolean(changeError) || invalidNew}
                idPrefix="sec-new"
              />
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
            {!newBlank && !newValid ? (
              <p role="alert" className="text-xs text-danger">Password does not meet all requirements below.</p>
            ) : null}
            {samePasswordError ? <p role="alert" className="text-xs text-danger">{samePasswordError}</p> : null}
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
            {isVerified ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-[rgba(16,185,129,0.1)] px-2 py-0.5 text-[11px] font-semibold text-emerald-600 border border-emerald-500/30">
                <ShieldCheck size={12} aria-hidden="true" />
                Verified
              </span>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={verifying || cooldownActive}
                  onClick={handleSendVerification}
                  className={`inline-flex items-center gap-1.5 rounded-lg border border-border-default px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    cooldownActive ? 'text-text-muted' : 'text-text-secondary hover:border-accent hover:text-accent'
                  } disabled:opacity-50 tabular-nums`}
                >
                  {verifying ? 'Sending…' : primaryLabel}
                </button>
                <button
                  type="button"
                  disabled={refreshing}
                  onClick={handleRefreshStatus}
                  className="inline-flex items-center gap-1 rounded-lg border border-border-default px-2.5 py-1 text-[11px] font-semibold text-text-secondary transition-colors hover:border-accent hover:text-accent disabled:opacity-50"
                >
                  <RefreshCw size={12} className={refreshing ? 'animate-spin' : ''} aria-hidden="true" />
                  Refresh status
                </button>
              </div>
              <p className="mt-1.5 text-[11px] text-text-muted">
                Check your Spam/Junk folder if the email doesn&apos;t arrive within a minute.
              </p>
              </>
            )}
          </div>
          {verifyMessage ? (
            <p role="status" className="text-xs text-text-secondary break-words">{verifyMessage}</p>
          ) : null}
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
