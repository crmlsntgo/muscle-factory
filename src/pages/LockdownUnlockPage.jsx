import { useEffect, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { EmailAuthProvider, reauthenticateWithCredential } from 'firebase/auth';
import toast from 'react-hot-toast';
import { motion as Motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  ArrowLeft,
  Eye,
  EyeOff,
  Lock,
  ShieldQuestion,
} from 'lucide-react';
import { useLockdown } from '../context/useLockdown';
import { useAuth } from '../context/AuthContext';

const MANAGER_PIN_MAX_ATTEMPTS = 5;
const MANAGER_PIN_COOLDOWN_MS = 30000;
const MANAGER_PIN_STORAGE_KEY = 'mf_manager_approval_pin_guard';

const readManagerPinGuard = () => {
  if (typeof window === 'undefined') return { count: 0, lockedUntilMs: 0 };
  try {
    const raw = sessionStorage.getItem(MANAGER_PIN_STORAGE_KEY);
    if (!raw) return { count: 0, lockedUntilMs: 0 };
    const parsed = JSON.parse(raw);
    const count =
      typeof parsed?.count === 'number' && Number.isFinite(parsed.count) && parsed.count > 0
        ? Math.floor(parsed.count)
        : 0;
    const lockedUntilMs =
      typeof parsed?.lockedUntilMs === 'number' &&
      Number.isFinite(parsed.lockedUntilMs) &&
      parsed.lockedUntilMs > 0
        ? parsed.lockedUntilMs
        : 0;
    return { count, lockedUntilMs };
  } catch {
    return { count: 0, lockedUntilMs: 0 };
  }
};

const writeManagerPinGuard = (guard) => {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.setItem(
      MANAGER_PIN_STORAGE_KEY,
      JSON.stringify({ count: guard.count, lockedUntilMs: guard.lockedUntilMs })
    );
  } catch {
    // Ignore storage errors.
  }
};

export default function LockdownUnlockPage() {
  const navigate = useNavigate();
  const { token } = useParams();
  const { user, loading: authLoading } = useAuth();
  const {
    lockdownActive,
    unlockWithPin,
    deactivateLockdown,
    isValidUnlockToken,
  } = useLockdown();
  const shouldReduce = useReducedMotion();

  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [pinError, setPinError] = useState('');
  const [unlocking, setUnlocking] = useState(false);
  const [guard, setGuard] = useState(() => readManagerPinGuard());
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [recoveryPassword, setRecoveryPassword] = useState('');
  const [showRecoveryPassword, setShowRecoveryPassword] = useState(false);
  const [recoveryError, setRecoveryError] = useState('');
  const [recovering, setRecovering] = useState(false);

  const cooldownRemainingMs = Math.max(0, guard.lockedUntilMs - nowMs);
  const cooldownActive = cooldownRemainingMs > 0;
  const cooldownSeconds = Math.ceil(cooldownRemainingMs / 1000);

  useEffect(() => {
    if (!cooldownActive) return undefined;

    const interval = setInterval(() => {
      const now = Date.now();
      setNowMs(now);
      if (now >= guard.lockedUntilMs) {
        clearInterval(interval);
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [cooldownActive, guard.lockedUntilMs]);

  if (authLoading) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center">
        <div className="animate-spin rounded-full h-10 w-10 border-2 border-accent border-t-transparent" />
      </div>
    );
  }

  if (!lockdownActive) {
    return <Navigate to="/admin-control" replace />;
  }

  if (!isValidUnlockToken(token)) {
    return <Navigate to="/gym-logs" replace />;
  }

  const handleUnlock = async (e) => {
    e.preventDefault();

    const currentGuard = readManagerPinGuard();
    const now = Date.now();
    setNowMs(now);

    if (currentGuard.lockedUntilMs > now) {
      const remainingSeconds = Math.ceil((currentGuard.lockedUntilMs - now) / 1000);
      setPinError(`Too many incorrect attempts. Try again in ${remainingSeconds}s.`);
      return;
    }

    if (!/^\d{6}$/.test(pin)) {
      setPinError('Enter the 6-digit manager PIN.');
      return;
    }

    setUnlocking(true);
    setPinError('');
    try {
      let unlocked = false;
      try {
        unlocked = Boolean(await unlockWithPin(pin));
      } catch {
        unlocked = false;
      }

      if (!unlocked) {
        const failedCount = currentGuard.lockedUntilMs > now ? currentGuard.count : currentGuard.count + 1;
        const nextLockedUntilMs =
          failedCount >= MANAGER_PIN_MAX_ATTEMPTS ? now + MANAGER_PIN_COOLDOWN_MS : 0;
        const nextGuard = {
          count: nextLockedUntilMs ? 0 : failedCount,
          lockedUntilMs: nextLockedUntilMs,
        };
        writeManagerPinGuard(nextGuard);
        setGuard(nextGuard);
        setNowMs(now);
        setPin('');
        setPinError(
          nextLockedUntilMs
            ? ''
            : `Incorrect manager PIN. ${MANAGER_PIN_MAX_ATTEMPTS - failedCount} attempt${
                MANAGER_PIN_MAX_ATTEMPTS - failedCount === 1 ? '' : 's'
              } remaining.`
        );
        return;
      }

      writeManagerPinGuard({ count: 0, lockedUntilMs: 0 });
      setGuard({ count: 0, lockedUntilMs: 0 });
      setPin('');
      setShowPin(false);
      toast.success('Lockdown disabled');
      navigate('/dashboard', { replace: true });
    } finally {
      setUnlocking(false);
    }
  };

  const handleToggleRecovery = () => {
    setRecoveryOpen((prev) => !prev);
    setRecoveryPassword('');
    setShowRecoveryPassword(false);
    setRecoveryError('');
  };

  const handleRecoverWithPassword = async (e) => {
    e.preventDefault();

    if (!user?.email) {
      setRecoveryError('Recovery failed. Verify the signed-in admin email and password.');
      return;
    }

    const enteredEmail = recoveryEmail.trim().toLowerCase();
    if (!enteredEmail || enteredEmail !== user.email.trim().toLowerCase()) {
      setRecoveryError('Recovery failed. Verify the signed-in admin email and password.');
      return;
    }

    if (!recoveryPassword.trim()) {
      setRecoveryError('Enter your account password for recovery.');
      return;
    }

    setRecovering(true);
    setRecoveryError('');
    try {
      const credential = EmailAuthProvider.credential(user.email, recoveryPassword);
      await reauthenticateWithCredential(user, credential);

      setRecoveryPassword('');
      setShowRecoveryPassword(false);
      setRecoveryEmail('');
      setPin('');
      setShowPin(false);
      deactivateLockdown();
      toast.success('Lockdown disabled through account recovery');
      navigate('/dashboard', { replace: true });
    } catch {
      console.error('Lockdown recovery failed');
      setRecoveryPassword('');
      setShowRecoveryPassword(false);
      setRecoveryError('Recovery failed. Verify the signed-in admin email and password.');
    } finally {
      setRecovering(false);
    }
  };

  const cardMotion = shouldReduce
    ? {}
    : {
        initial: { opacity: 0, y: 12 },
        animate: { opacity: 1, y: 0 },
        transition: { duration: 0.28, ease: 'easeOut' },
      };

  return (
    <div className="min-h-[70vh] flex flex-col items-center justify-center px-4 py-6">
      <Motion.div className="max-w-md w-full mx-auto space-y-4" {...cardMotion}>
        <div className="rounded-2xl bg-surface border border-border-subtle shadow-2xl overflow-hidden">
          <div className="border-b border-border-subtle bg-surface-muted/50 px-6 py-5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-red-500/30 bg-accent-subtle px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.1em] text-accent">
              <Lock size={12} aria-hidden="true" />
              Lockdown Active
            </span>
            <h1 className="mt-3 text-2xl font-bold text-text-primary flex items-center gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-subtle text-accent">
                <Lock size={18} aria-hidden="true" />
              </span>
              Unlock System
            </h1>
            <p className="mt-1 text-sm text-text-secondary">
              Enter the 6-digit manager PIN to exit kiosk lockdown.
            </p>
          </div>

          <div className="p-5 sm:p-6 space-y-5">
            <form onSubmit={handleUnlock} noValidate className="space-y-4">
              <div>
                <label
                  htmlFor="lockdown-unlock-pin"
                  className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted mb-1.5"
                >
                  Manager PIN
                </label>
                <div className="relative">
                  <input
                    id="lockdown-unlock-pin"
                    type={showPin ? 'text' : 'password'}
                    value={pin}
                    onChange={(e) => {
                      const next = e.target.value.replace(/\D/g, '').slice(0, 6);
                      setPin(next);
                      setPinError('');
                    }}
                    inputMode="numeric"
                    maxLength={6}
                    autoComplete="off"
                    autoFocus
                    disabled={unlocking || cooldownActive}
                    placeholder="••••••"
                    aria-invalid={!!pinError}
                    aria-describedby={pinError || cooldownActive ? 'lockdown-unlock-error' : undefined}
                    className={`w-full px-4 pr-12 py-3 rounded-xl bg-surface-subtle border text-text-primary placeholder:text-text-muted tracking-[0.35em] focus:outline-none focus:ring-2 focus:ring-red-500/25 focus:border-red-500 disabled:opacity-50 ${
                      pinError || cooldownActive ? 'border-danger' : 'border-border-default'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPin((prev) => !prev)}
                    disabled={unlocking || cooldownActive}
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-text-secondary transition-colors hover:text-text-primary disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    aria-label={showPin ? 'Hide manager PIN' : 'Show manager PIN'}
                  >
                    {showPin ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                  </button>
                </div>

                {cooldownActive ? (
                  <p id="lockdown-unlock-error" role="alert" className="mt-1.5 text-xs font-medium text-danger tabular-nums">
                    Too many incorrect attempts. Try again in {cooldownSeconds}s.
                  </p>
                ) : pinError ? (
                  <p id="lockdown-unlock-error" role="alert" className="mt-1.5 text-xs text-danger">
                    {pinError}
                  </p>
                ) : null}
              </div>

              <button
                type="submit"
                disabled={unlocking || cooldownActive || pin.length !== 6}
                className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
              >
                <Lock size={15} aria-hidden="true" />
                <span>{unlocking ? 'Verifying...' : 'Disable Lockdown'}</span>
              </button>
            </form>

            <div className="border-t border-border-subtle pt-4">
              <button
                type="button"
                onClick={handleToggleRecovery}
                aria-expanded={recoveryOpen}
                aria-controls="lockdown-recovery-panel"
                className="inline-flex w-full items-center justify-between gap-2 rounded-lg px-1 py-1 text-left text-sm font-semibold text-text-secondary transition-colors hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-md"
              >
                <span className="inline-flex items-center gap-2">
                  <ShieldQuestion size={15} aria-hidden="true" />
                  Forgot your PIN? Recover with password
                </span>
                <span className="text-xs text-text-muted">{recoveryOpen ? 'Hide' : 'Show'}</span>
              </button>

              {recoveryOpen && (
                <div id="lockdown-recovery-panel" className="mt-3 space-y-3">
                  <div className="rounded-xl border border-amber-500/35 bg-[rgba(245,158,11,0.1)] p-3 flex items-start gap-2 text-xs text-amber-500">
                    <AlertTriangle size={14} className="shrink-0 mt-0.5" aria-hidden="true" />
                    <p>Recovery re-verifies the currently signed-in admin account. No other account can unlock this kiosk.</p>
                  </div>

                  <form onSubmit={handleRecoverWithPassword} noValidate className="space-y-3">
                    <div>
                      <label
                        htmlFor="lockdown-recovery-email"
                        className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted mb-1.5"
                      >
                        Admin Email
                      </label>
                      <input
                        id="lockdown-recovery-email"
                        type="email"
                        value={recoveryEmail}
                        onChange={(e) => {
                          setRecoveryEmail(e.target.value);
                          setRecoveryError('');
                        }}
                        autoComplete="off"
                        placeholder="admin@example.com"
                        disabled={recovering}
                        aria-invalid={!!recoveryError}
                        className="w-full px-4 py-2.5 rounded-xl bg-surface-subtle border border-border-default text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-red-500/25 focus:border-red-500 disabled:opacity-50"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="lockdown-recovery-password"
                        className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted mb-1.5"
                      >
                        Account Password
                      </label>
                      <div className="relative">
                        <input
                          id="lockdown-recovery-password"
                          type={showRecoveryPassword ? 'text' : 'password'}
                          value={recoveryPassword}
                          onChange={(e) => {
                            setRecoveryPassword(e.target.value);
                            setRecoveryError('');
                          }}
                          autoComplete="current-password"
                          placeholder="Enter account password"
                          disabled={recovering}
                          aria-invalid={!!recoveryError}
                          className="w-full px-4 pr-12 py-2.5 rounded-xl bg-surface-subtle border border-border-default text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-red-500/25 focus:border-red-500 disabled:opacity-50"
                        />
                        <button
                          type="button"
                          onClick={() => setShowRecoveryPassword((prev) => !prev)}
                          disabled={recovering}
                          className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-text-secondary transition-colors hover:text-text-primary disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                          aria-label={showRecoveryPassword ? 'Hide password' : 'Show password'}
                        >
                          {showRecoveryPassword ? (
                            <EyeOff size={16} aria-hidden="true" />
                          ) : (
                            <Eye size={16} aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    </div>

                    {recoveryError ? (
                      <p id="lockdown-recovery-error" role="alert" className="text-xs text-danger">
                        {recoveryError}
                      </p>
                    ) : null}

                    <button
                      type="submit"
                      disabled={recovering || !recoveryEmail.trim() || !recoveryPassword.trim()}
                      className="w-full py-2.5 rounded-xl border border-border-default bg-surface hover:bg-surface-muted disabled:opacity-50 disabled:cursor-not-allowed text-text-primary text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      {recovering ? 'Recovering...' : 'Recover Access'}
                    </button>
                  </form>
                </div>
              )}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => navigate('/gym-logs')}
          className="mx-auto inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-semibold text-text-secondary transition-colors hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <ArrowLeft size={14} aria-hidden="true" />
          Back to Gym Logs
        </button>
      </Motion.div>
    </div>
  );
}
