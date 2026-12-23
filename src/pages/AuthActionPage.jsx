import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle, Eye, EyeOff, KeyRound, MailCheck, ShieldCheck } from 'lucide-react';
import { auth } from '../services/firebase';
import { updateUserClient } from '../services/firestoreService';
import { serverTimestamp } from 'firebase/firestore';
import {
  applyActionCode,
  checkActionCode,
  confirmPasswordReset,
  verifyPasswordResetCode,
} from 'firebase/auth';

const ERROR_MESSAGES = {
  'auth/expired-action-code': 'This link has expired. Request a fresh one from the app.',
  'auth/invalid-action-code': 'This link is invalid or already used. Request a fresh one.',
  'auth/weak-password': 'Password must be at least 6 characters.',
};

const friendlyError = (err) => {
  const code = err?.code;
  if (code && ERROR_MESSAGES[code]) return ERROR_MESSAGES[code];
  if (code === 'auth/user-not-found') return 'No account matches that email.';
  if (code === 'auth/invalid-email') return 'Enter a valid email address.';
  return 'Something went wrong. Please try again.';
};

const safeContinueUrl = (raw) => {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/')) return null;
  if (trimmed.startsWith('//')) return null;
  try {
    const resolved = new URL(trimmed, window.location.origin);
    if (resolved.origin !== window.location.origin) return null;
    return trimmed;
  } catch {
    return null;
  }
};

const MODE_EYEBROW = {
  verifyEmail: 'Email Verification',
  resetPassword: 'Password Reset',
  recoverEmail: 'Account Recovery',
};

export default function AuthActionPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const mode = searchParams.get('mode');
  const oobCode = searchParams.get('oobCode');
  const continueUrlParam = searchParams.get('continueUrl');
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!mode || !oobCode) {
      setStatus('invalid');
      return undefined;
    }
    if (mode === 'verifyEmail') {
      setStatus('verifyLoading');
      const run = async () => {
        try {
          const info = await checkActionCode(auth, oobCode);
          if (!mountedRef.current) return;
          const data = info.data || {};
          setEmail(typeof data.email === 'string' && data.email ? data.email : (info.email || ''));
          setStatus('verifyReady');
        } catch (err) {
          if (!mountedRef.current) return;
          setError(friendlyError(err));
          setStatus('error');
        }
      };
      run();
      return undefined;
    }
    if (mode === 'resetPassword') {
      setStatus('resetLoading');
      const run = async () => {
        try {
          const info = await verifyPasswordResetCode(auth, oobCode);
          if (!mountedRef.current) return;
          setEmail(info || '');
          setStatus('resetReady');
        } catch (err) {
          if (!mountedRef.current) return;
          setError(friendlyError(err));
          setStatus('error');
        }
      };
      run();
      return undefined;
    }
    if (mode === 'recoverEmail' || mode === 'verifyAndChangeEmail') {
      setStatus('actionLoading');
      const run = async () => {
        try {
          const info = await checkActionCode(auth, oobCode);
          if (!mountedRef.current) return;
          const data = info.data || {};
          setEmail(typeof data.email === 'string' && data.email ? data.email : (info.email || ''));
          setStatus('actionReady');
        } catch (err) {
          if (!mountedRef.current) return;
          setError(friendlyError(err));
          setStatus('error');
        }
      };
      run();
      return undefined;
    }
    setStatus('unsupported');
    return undefined;
  }, [mode, oobCode]);

  const syncVerifiedEmail = async (expectedEmail) => {
    const current = auth.currentUser;
    if (!current?.uid) return;
    const currentEmail = (current.email || '').toLowerCase();
    const targetEmail = typeof expectedEmail === 'string' ? expectedEmail.toLowerCase() : '';
    if (targetEmail && currentEmail && currentEmail !== targetEmail) return;
    try {
      await updateUserClient(current.uid, {
        emailVerified: true,
        emailVerifiedAt: serverTimestamp(),
      });
    } catch {
      // Best-effort client-synced flag.
    }
  };

  const handleVerifyEmail = async () => {
    if (submitting || !oobCode) return;
    setSubmitting(true);
    setError('');
    try {
      await applyActionCode(auth, oobCode);
      let verified = false;
      const current = auth.currentUser;
      if (current) {
        try {
          await current.reload();
          verified = Boolean(current.emailVerified);
        } catch {
          verified = false;
        }
      }
      if (verified && current?.email) {
        await syncVerifiedEmail(email);
      }
      setStatus('verifySuccess');
    } catch (err) {
      setError(friendlyError(err));
      setStatus('error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    if (submitting || !oobCode) return;
    const blank = (value) => !(value || '').trim();
    if (blank(newPassword) || newPassword.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await confirmPasswordReset(auth, oobCode, newPassword);
      setStatus('resetSuccess');
    } catch (err) {
      setError(friendlyError(err));
      setStatus('error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecoverEmail = async () => {
    if (submitting || !oobCode) return;
    setSubmitting(true);
    setError('');
    try {
      await applyActionCode(auth, oobCode);
      setStatus('recoverSuccess');
    } catch (err) {
      setError(friendlyError(err));
      setStatus('error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUnsupportedAction = async () => {
    if (submitting || !oobCode) return;
    setSubmitting(true);
    setError('');
    try {
      await applyActionCode(auth, oobCode);
      setStatus('actionSuccess');
    } catch (err) {
      setError(friendlyError(err));
      setStatus('error');
    } finally {
      setSubmitting(false);
    }
  };

  const continuePath = safeContinueUrl(continueUrlParam);
  const signedIn = Boolean(auth.currentUser);

  const eyebrow = MODE_EYEBROW[mode] || 'Account Security';

  const stateIcon = () => {
    if (status === 'verifyReady' || status === 'verifyLoading') return { icon: MailCheck, color: 'text-red-400 bg-white/10' };
    if (status === 'resetReady' || status === 'resetLoading') return { icon: KeyRound, color: 'text-red-500 bg-[rgba(239,68,68,0.1)]' };
    if (status === 'actionReady') return { icon: MailCheck, color: 'text-red-400 bg-white/10' };
    if (status === 'verifySuccess' || status === 'resetSuccess' || status === 'recoverSuccess' || status === 'actionSuccess') {
      return { icon: ShieldCheck, color: 'text-emerald-500 bg-[rgba(16,185,129,0.12)]' };
    }
    return { icon: AlertTriangle, color: 'text-red-500 bg-[rgba(239,68,68,0.12)]' };
  };

  const iconMeta = stateIcon();
  const IconComponent = iconMeta.icon;

  const renderFooterButton = () => {
    if (
      status === 'verifySuccess' ||
      status === 'resetSuccess' ||
      status === 'recoverSuccess' ||
      status === 'actionSuccess'
    ) {
      if (signedIn && continuePath) {
        return (
          <button type="button" onClick={() => navigate(continuePath)} className="mx-auto w-full max-w-xs rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-red-500 disabled:opacity-50">
            Continue
          </button>
        );
      }
      if (signedIn) {
        return (
          <button type="button" onClick={() => navigate('/settings')} className="mx-auto w-full max-w-xs rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-red-500 disabled:opacity-50">
            Go to Settings
          </button>
        );
      }
      return (
        <button type="button" onClick={() => navigate('/login')} className="mx-auto w-full max-w-xs rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-red-500 disabled:opacity-50">
          Sign In
        </button>
      );
    }
    if (status === 'invalid' || status === 'error') {
      return (
        <button type="button" onClick={() => navigate(signedIn ? '/' : '/login')} className="mx-auto w-full max-w-xs rounded-xl border border-white/20 px-4 py-2 text-sm font-semibold text-zinc-300 transition-colors hover:border-white/40 hover:text-white disabled:opacity-50">
          Back to {signedIn ? 'Dashboard' : 'Sign In'}
        </button>
      );
    }
    return null;
  };

  if (status === 'loading' || status === 'verifyLoading' || status === 'resetLoading' || status === 'actionLoading') {
    return (
      <div className="auth-page flex min-h-screen items-center justify-center">
        <p className="text-sm text-zinc-400">Loading…</p>
      </div>
    );
  }

  return (
    <div className="auth-page flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-md">
        <div className="mb-5 text-center">
          <p className="text-lg font-black tracking-tight text-white">Muscle Factory</p>
          <p className="mt-1 text-[11px] uppercase tracking-[0.22em] text-zinc-400">{eyebrow}</p>
        </div>

        <div className="auth-form border-white/10 text-center space-y-5">
          <div className="flex justify-center">
            <span className={`inline-flex h-11 w-11 items-center justify-center rounded-full ${iconMeta.color}`} aria-hidden="true">
              <IconComponent size={20} />
            </span>
          </div>

          <div className="auth-form-header">
            <h2 className="text-lg">
              {status === 'verifyReady' ? 'Verify your email'
              : status === 'resetReady' ? 'Reset password'
              : status === 'recoverSuccess' ? 'Email restored'
              : status === 'resetSuccess' ? 'Password updated'
              : status === 'verifySuccess' ? 'Email verified!'
              : status === 'actionSuccess' ? 'Action completed'
              : status === 'invalid' ? 'Invalid link'
              : status === 'error' ? 'Action failed'
              : 'Confirm action'}
            </h2>
          </div>

          {email ? (
            <div className="flex justify-center">
              <span className="inline-flex rounded-full bg-white/5 border border-white/10 px-3 py-1 text-xs font-medium text-slate-200 break-all">
                {email}
              </span>
            </div>
          ) : null}

          {status === 'invalid' ? (
            <p role="alert" className="text-sm text-red-400">Invalid or incomplete verification link</p>
          ) : null}
          {error ? <p role="alert" className="text-sm text-red-400">{error}</p> : null}

          {status === 'verifyReady' ? (
            <div className="space-y-4">
              <p className="text-sm text-zinc-300">
                Confirm this account to finish verifying your email address.
              </p>
              <button
                type="button"
                disabled={submitting}
                onClick={handleVerifyEmail}
                className="mx-auto w-full max-w-xs rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-red-500 disabled:opacity-50"
              >
                {submitting ? 'Verifying…' : 'Verify My Email'}
              </button>
            </div>
          ) : null}

          {status === 'resetReady' ? (
            <form onSubmit={handleResetPassword} noValidate className="space-y-4">
              <div className="relative">
                <input
                  type={showNew ? 'text' : 'password'}
                  placeholder="New password"
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="auth-input"
                />
                <button
                  type="button"
                  aria-label={showNew ? 'Hide new password' : 'Show new password'}
                  onClick={() => setShowNew((p) => !p)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white"
                >
                  {showNew ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
                </button>
              </div>
              <div className="relative">
                <input
                  type={showConfirm ? 'text' : 'password'}
                  placeholder="Confirm new password"
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="auth-input"
                />
                <button
                  type="button"
                  aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
                  onClick={() => setShowConfirm((p) => !p)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white"
                >
                  {showConfirm ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
                </button>
              </div>
              <button type="submit" disabled={submitting} className="mx-auto w-full max-w-xs rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-red-500 disabled:opacity-50">
                {submitting ? 'Resetting…' : 'Set new password'}
              </button>
            </form>
          ) : null}

          {status === 'actionReady' && mode === 'recoverEmail' ? (
            <div className="space-y-4">
              <p className="text-sm text-zinc-300">
                Restore your previous email address to finish this action.
              </p>
              <button
                type="button"
                disabled={submitting}
                onClick={handleRecoverEmail}
                className="mx-auto w-full max-w-xs rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-red-500 disabled:opacity-50"
              >
                {submitting ? 'Applying…' : 'Restore email'}
              </button>
            </div>
          ) : null}

          {status === 'actionReady' && mode === 'verifyAndChangeEmail' ? (
            <div className="space-y-4">
              <p className="text-sm text-zinc-300">
                Apply this action to finish changing your email address.
              </p>
              <button
                type="button"
                disabled={submitting}
                onClick={handleUnsupportedAction}
                className="mx-auto w-full max-w-xs rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-red-500 disabled:opacity-50"
              >
                {submitting ? 'Applying…' : 'Apply action'}
              </button>
            </div>
          ) : null}

          {status === 'unsupported' ? (
            <div className="space-y-4">
              <p className="text-sm text-zinc-300">
                This action mode ({mode}) is not supported here. Retry from Settings &gt; Security, or sign in and use the in-app flows.
              </p>
              <button
                type="button"
                disabled={submitting || !oobCode}
                onClick={handleUnsupportedAction}
                className="mx-auto w-full max-w-xs rounded-xl border border-white/20 px-4 py-2 text-sm font-semibold text-zinc-300 transition-colors hover:border-white/40 hover:text-white disabled:opacity-50"
              >
                Apply action anyway
              </button>
            </div>
          ) : null}

          {status === 'verifySuccess' ? (
            <div className="mx-auto flex max-w-xs items-center justify-center gap-2 rounded-xl border border-emerald-500/30 bg-[rgba(16,185,129,0.1)] px-3 py-2 text-sm text-emerald-400">
              <ShieldCheck size={16} aria-hidden="true" />
              Email verified!
            </div>
          ) : null}
          {status === 'resetSuccess' ? (
            <div className="mx-auto max-w-xs rounded-xl border border-emerald-500/30 bg-[rgba(16,185,129,0.1)] px-3 py-2 text-sm text-emerald-400">
              Password updated — sign in with your new password.
            </div>
          ) : null}
          {status === 'recoverSuccess' ? (
            <div className="mx-auto max-w-xs rounded-xl border border-emerald-500/30 bg-[rgba(16,185,129,0.1)] px-3 py-2 text-sm text-emerald-400">
              Previous email restored.
            </div>
          ) : null}
          {status === 'actionSuccess' ? (
            <div className="mx-auto max-w-xs rounded-xl border border-emerald-500/30 bg-[rgba(16,185,129,0.1)] px-3 py-2 text-sm text-emerald-400">
              Action completed.
            </div>
          ) : null}

          <div className="pt-3">{renderFooterButton()}</div>

          <p className="text-[11px] text-zinc-400">
            Didn&apos;t request this? You can safely ignore this email.
          </p>
        </div>

        <div className="mt-4 text-center">
          <button
            type="button"
            onClick={() => navigate('/login')}
            className="text-xs font-medium text-zinc-400 transition-colors hover:text-white"
          >
            Back to Sign In
          </button>
        </div>
      </div>
    </div>
  );
}
