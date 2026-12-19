import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { updateProfile } from 'firebase/auth';
import { loginUser, loginWithGoogle, sendPasswordReset } from '../services/authService';
import { createUserClient, getUserClient, updateUserClient } from '../services/firestoreService';
import { validateEmail } from '../utils/validators';
import MarketingNavbar from '../components/Layout/MarketingNavbar';
import toast from 'react-hot-toast';
import { FaDumbbell } from 'react-icons/fa';
import { HiOutlineEye, HiOutlineEyeOff } from 'react-icons/hi';

const RAW_IDENTIFIER_EMAIL_MAP = import.meta.env.VITE_LOGIN_IDENTIFIER_EMAIL_MAP || '{}';

const parseIdentifierEmailMap = () => {
  try {
    const parsed = JSON.parse(RAW_IDENTIFIER_EMAIL_MAP);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};

    const normalizedMap = {};
    Object.entries(parsed).forEach(([identifier, email]) => {
      const normalizedIdentifier = String(identifier || '').trim().toLowerCase();
      const normalizedEmail = String(email || '').trim();
      if (!normalizedIdentifier) return;
      if (!validateEmail(normalizedEmail)) return;
      normalizedMap[normalizedIdentifier] = normalizedEmail;
    });

    return normalizedMap;
  } catch {
    return {};
  }
};

const LOGIN_IDENTIFIER_EMAIL_MAP = parseIdentifierEmailMap();

const AUTH_LIMITS = {
  name: { min: 2, max: 80 },
  email: { min: 5, max: 254 },
  password: { min: 8, max: 128 },
};
const RESET_COOLDOWN_MS = 30000;

const CTRL_CHAR_CODES = [
  0, 1, 2, 3, 4, 5, 6, 7, 8, 11, 12, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 127,
];
const CTRL_CHARS_RE = new RegExp(`[${CTRL_CHAR_CODES.map((c) => `\\x${c.toString(16).padStart(2, '0')}`).join('')}]`, 'g');

const stripControlChars = (value) => value.replace(CTRL_CHARS_RE, '').replace(/[\r\n]/g, '');

const stripEmailInput = (value) => stripControlChars(value).replace(/\s/g, '');

const isValidAuthEmail = (value) => {
  const trimmed = value.trim();
  if (trimmed.includes('..')) return false;
  if (trimmed.split('@').length !== 2) return false;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed)) return false;
  if (trimmed.length < AUTH_LIMITS.email.min || trimmed.length > AUTH_LIMITS.email.max) return false;
  return true;
};

const mapAuthError = (err) => {
  const code =
    err?.code ||
    (typeof err?.message === 'string' ? String(err.message.match(/auth\/[a-z-]+/)?.[0] || '') : '');
  const credentialCodes = [
    'auth/invalid-credential',
    'auth/user-not-found',
    'auth/wrong-password',
    'auth/invalid-login-credentials',
    'auth/email-not-found',
    'auth/invalid-password',
  ];
  if (credentialCodes.includes(code)) return 'Invalid email or password.';
  return 'Login failed. Please try again.';
};

const normalizeLoginIdentifier = (value = '') => value.trim();

const resolveLoginEmail = (identifier) => {
  const normalized = normalizeLoginIdentifier(identifier);
  const aliasKey = normalized.toLowerCase();
  return LOGIN_IDENTIFIER_EMAIL_MAP[aliasKey] ?? normalized;
};

const isValidLoginIdentifier = (identifier) => {
  const normalized = normalizeLoginIdentifier(identifier);
  const aliasKey = normalized.toLowerCase();
  if (!normalized) return false;
  if (Object.prototype.hasOwnProperty.call(LOGIN_IDENTIFIER_EMAIL_MAP, aliasKey)) return true;
  return isValidAuthEmail(normalized);
};

export default function LoginPage() {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetCooldownUntil, setResetCooldownUntil] = useState(0);
  const [loginErrors, setLoginErrors] = useState({ identifier: '', password: '' });
  const navigate = useNavigate();
  const identifierRef = useRef(null);
  const passwordRef = useRef(null);
  const [, setResetTick] = useState(0);

  const resetCoolingDown = Date.now() < resetCooldownUntil;

  useEffect(() => {
    if (resetCooldownUntil <= Date.now()) return undefined;
    const id = setInterval(() => setResetTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, [resetCooldownUntil]);

  const ensureGoogleUserProfile = async (firebaseUser, isNewUser = false) => {
    if (!firebaseUser?.uid) throw new Error('Google login returned an invalid user account.');

    const existingUser = await getUserClient(firebaseUser.uid);

    if (!existingUser) {
      if (!firebaseUser.email) {
        throw new Error('Google account must provide an email address.');
      }

      await createUserClient(firebaseUser.uid, {
        name: firebaseUser.displayName || 'Member',
        email: firebaseUser.email,
        gender: 'male',
        age: 25,
        height: { value: 170, unit: 'cm' },
        weight: { value: 70, unit: 'kg' },
        activityLevel: 'moderate',
        goal: 'maintain',
        onboardingCompleted: false,
      });
      return { requiresAboutYou: true };
    }

    const updates = {};
    const existingName = String(existingUser.name || '').trim();

    if (!existingName && firebaseUser.displayName) {
      updates.name = firebaseUser.displayName;
    }

    if (!existingUser.email && firebaseUser.email) {
      updates.email = firebaseUser.email;
    }

    if (Object.keys(updates).length > 0) {
      await updateUserClient(firebaseUser.uid, updates);
    }

    const preferredName = String(updates.name || existingName || '').trim();
    const hasCompletedOnboarding = existingUser.onboardingCompleted !== false;
    if (preferredName && preferredName !== String(firebaseUser.displayName || '').trim()) {
      await updateProfile(firebaseUser, { displayName: preferredName });
    }

    return { requiresAboutYou: !!isNewUser || !hasCompletedOnboarding || !existingName };
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    const errors = { identifier: '', password: '' };
    if (!identifier.trim()) errors.identifier = 'Enter your email.';
    else if (!isValidLoginIdentifier(identifier)) errors.identifier = 'Enter a valid email address.';
    if (!password) errors.password = 'Enter your password.';

    if (errors.identifier || errors.password) {
      setLoginErrors(errors);
      if (errors.identifier) identifierRef.current?.focus();
      else passwordRef.current?.focus();
      return;
    }
    setLoginErrors({ identifier: '', password: '' });

    const loginEmail = resolveLoginEmail(identifier);

    setIsSubmitting(true);
    setLoading(true);
    try {
      await loginUser(loginEmail, password);
      navigate('/dashboard', { state: { welcomeBack: true } });
    } catch (err) {
      toast.error(mapAuthError(err));
    } finally {
      setIsSubmitting(false);
      setLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    if (resetting || resetCoolingDown || isSubmitting) return;

    const resetEmail = resolveLoginEmail(identifier);
    if (!isValidAuthEmail(resetEmail)) {
      return toast.error('Enter a valid email first to reset your password');
    }

    setResetting(true);
    try {
      await sendPasswordReset(resetEmail);
      toast.success('Password reset email sent');
      setResetCooldownUntil(Date.now() + RESET_COOLDOWN_MS);
    } catch {
      toast.error('Failed to send reset email. Please try again.');
    } finally {
      setResetting(false);
    }
  };

  const handleGoogleLogin = async () => {
    if (isSubmitting || googleLoading) return;
    setGoogleLoading(true);
    try {
      const { user: googleUser, isNewUser } = await loginWithGoogle();
      const { requiresAboutYou } = await ensureGoogleUserProfile(googleUser, isNewUser);

      toast.success('Signed in with Google!');
      if (requiresAboutYou) {
        navigate('/about-you');
      } else {
        navigate('/dashboard', { state: { welcomeBack: true } });
      }
    } catch (err) {
      const code =
        err?.code ||
        (typeof err?.message === 'string' ? String(err.message.match(/auth\/[a-z-]+/)?.[0] || '') : '');
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return;
      }
      toast.error('Google sign in failed. Please try again.');
    } finally {
      setGoogleLoading(false);
    }
  };

  const googleButtonDisabled = loading || googleLoading || resetting || isSubmitting;

  return (
    <div className="auth-page">
      <MarketingNavbar />

      <div className="auth-layout">
        <section className="auth-brand-panel" aria-label="Muscle Factory introduction">
          <div className="auth-kicker">Train with intent</div>
          <h1>Build the <span>stronger</span> version of you.</h1>
          <p>One focused place for your workouts, nutrition, and progress. Your next level starts with showing up.</p>
          <div className="auth-benefits">
            <div className="auth-benefit"><span className="auth-benefit-icon"><FaDumbbell /></span> Track every session with clarity</div>
            <div className="auth-benefit"><span className="auth-benefit-icon">✦</span> Turn consistency into visible progress</div>
            <div className="auth-benefit"><span className="auth-benefit-icon">↗</span> Keep your goals moving forward</div>
          </div>
        </section>

        <div className="auth-form-wrap">
          <div className="auth-form-header">
            <h2>Welcome back</h2>
            <p>Sign in to continue your Muscle Factory journey.</p>
          </div>
          <form onSubmit={handleSubmit} noValidate className="auth-form space-y-5">
            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label htmlFor="login-identifier">Email</label>
                {identifier.length >= 204 ? (
                  <span
                    className={`tabular-nums text-[11px] ${identifier.length === AUTH_LIMITS.email.max ? 'text-red-400' : identifier.length >= AUTH_LIMITS.email.max * 0.9 ? 'text-amber-400' : 'text-zinc-400'}`}
                  >
                    {identifier.length} / {AUTH_LIMITS.email.max}
                  </span>
                ) : null}
              </div>
              <input
                id="login-identifier"
                ref={identifierRef}
                type="text"
                maxLength={AUTH_LIMITS.email.max}
                autoComplete="email"
                inputMode="email"
                value={identifier}
                onChange={(e) => {
                  const val = stripEmailInput(e.target.value).slice(0, AUTH_LIMITS.email.max);
                  setIdentifier(val);
                  const err =
                    !val.trim() ? 'Enter your email.' : !isValidLoginIdentifier(val) ? 'Enter a valid email address.' : '';
                  if (!err) setLoginErrors((prev) => ({ ...prev, identifier: '' }));
                }}
                onBlur={(e) => {
                  const val = e.currentTarget.value;
                  const err = !val.trim()
                    ? 'Enter your email.'
                    : !isValidLoginIdentifier(val)
                      ? 'Enter a valid email address.'
                      : '';
                  setLoginErrors((prev) => ({ ...prev, identifier: err }));
                }}
                aria-invalid={Boolean(loginErrors.identifier)}
                aria-describedby={loginErrors.identifier ? 'login-identifier-error' : undefined}
                className="auth-input"
                placeholder="you@example.com"
                required
              />
              {loginErrors.identifier ? (
                <p id="login-identifier-error" role="alert" className="mt-1.5 text-xs text-red-400">
                  {loginErrors.identifier}
                </p>
              ) : null}
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label htmlFor="login-password">Password</label>
                {password.length >= 102 ? (
                  <span
                    className={`tabular-nums text-[11px] ${password.length === AUTH_LIMITS.password.max ? 'text-red-400' : password.length >= AUTH_LIMITS.password.max * 0.9 ? 'text-amber-400' : 'text-zinc-400'}`}
                  >
                    {password.length} / {AUTH_LIMITS.password.max}
                  </span>
                ) : null}
              </div>
              <div className="relative">
                <input
                  id="login-password"
                  ref={passwordRef}
                  type={showPassword ? 'text' : 'password'}
                  maxLength={AUTH_LIMITS.password.max}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => {
                    const val = e.target.value.slice(0, AUTH_LIMITS.password.max);
                    setPassword(val);
                    if (val) setLoginErrors((prev) => ({ ...prev, password: '' }));
                  }}
                  onBlur={(e) => {
                    const err = !e.currentTarget.value ? 'Enter your password.' : '';
                    setLoginErrors((prev) => ({ ...prev, password: err }));
                  }}
                  aria-invalid={Boolean(loginErrors.password)}
                  aria-describedby={loginErrors.password ? 'login-password-error' : undefined}
                  className="auth-input pr-12"
                  placeholder="••••••••"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-600 hover:text-slate-800 transition-colors"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <HiOutlineEyeOff size={18} /> : <HiOutlineEye size={18} />}
                </button>
              </div>
              {loginErrors.password ? (
                <p id="login-password-error" role="alert" className="mt-1.5 text-xs text-red-400">
                  {loginErrors.password}
                </p>
              ) : null}
            </div>

            <div>
              <button
                type="button"
                onClick={handleForgotPassword}
                disabled={resetting || resetCoolingDown}
                className="auth-link text-sm disabled:opacity-50"
              >
                {resetting ? 'Sending reset email...' : resetCoolingDown ? 'Reset email sent — try again shortly' : 'Forgot password?'}
              </button>
            </div>

            <div className="space-y-3">
              <button
                type="submit"
                disabled={loading || googleLoading || isSubmitting}
                className="auth-submit"
              >
                {loading ? 'Signing in…' : 'Sign In'}
              </button>

              <div className="auth-divider">Or continue with</div>

              <button
                type="button"
                onClick={handleGoogleLogin}
                disabled={googleButtonDisabled}
                className="auth-google"
              >
                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" focusable="false">
                  <path fill="#EA4335" d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.9-5.4 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.2.8 3.9 1.5l2.7-2.6C16.9 3.3 14.6 2.4 12 2.4 6.8 2.4 2.6 6.6 2.6 11.8S6.8 21.2 12 21.2c6.9 0 9.1-4.8 9.1-7.3 0-.5-.1-.9-.1-1.3H12z" />
                  <path fill="#34A853" d="M3.7 7.3l3.2 2.4C7.7 8 9.7 6 12 6c1.9 0 3.2.8 3.9 1.5l2.7-2.6C16.9 3.3 14.6 2.4 12 2.4c-3.7 0-6.9 2.1-8.3 4.9z" />
                  <path fill="#4A90E2" d="M12 21.2c2.5 0 4.7-.8 6.3-2.3l-3-2.5c-.8.6-1.9 1-3.3 1-3.8 0-5.2-2.5-5.4-3.8l-3.2 2.5c1.4 2.8 4.6 5.1 8.6 5.1z" />
                  <path fill="#FBBC05" d="M3.4 16.1l3.2-2.5c-.2-.6-.3-1.2-.3-1.8s.1-1.2.3-1.8L3.4 7.3c-.6 1.2-.9 2.7-.9 4.5s.3 3.2.9 4.3z" />
                </svg>
                {googleLoading ? 'Signing in with Google…' : 'Continue with Google'}
              </button>
            </div>

            <p className="auth-form-footer">
              Don't have an account?{' '}
              <Link to="/register" className="auth-link">
                Sign up
              </Link>
            </p>
          </form>
        </div>
      </div>
    </div>
  );
}
