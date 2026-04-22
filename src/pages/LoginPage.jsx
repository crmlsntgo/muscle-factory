import { useState } from 'react';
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
  return validateEmail(normalized);
};

export default function LoginPage() {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [resetting, setResetting] = useState(false);
  const navigate = useNavigate();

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
    if (!isValidLoginIdentifier(identifier)) return toast.error('Enter a valid email address');
    if (password.length < 6) return toast.error('Password must be at least 6 characters');

    const loginEmail = resolveLoginEmail(identifier);

    setLoading(true);
    try {
      await loginUser(loginEmail, password);
      navigate('/dashboard', { state: { welcomeBack: true } });
    } catch (err) {
      toast.error(err.message?.replace('Firebase: ', '') || 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    const resetEmail = resolveLoginEmail(identifier);
    if (!validateEmail(resetEmail)) {
      return toast.error('Enter a valid email first to reset your password');
    }

    setResetting(true);
    try {
      await sendPasswordReset(resetEmail);
      toast.success('Password reset email sent');
    } catch (err) {
      toast.error(err.message?.replace('Firebase: ', '') || 'Failed to send reset email');
    } finally {
      setResetting(false);
    }
  };

  const handleGoogleLogin = async () => {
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
      toast.error(err.message?.replace('Firebase: ', '') || 'Google sign in failed');
    } finally {
      setGoogleLoading(false);
    }
  };

  const googleButtonDisabled = loading || googleLoading || resetting;

  return (
    <div className="min-h-screen bg-white text-slate-900">
      <MarketingNavbar />

      <div className="min-h-screen flex items-start justify-center px-4 pt-40 pb-10">
        <div className="w-full max-w-md">
          <div className="text-center mb-8">
            <FaDumbbell className="mx-auto text-red-700 text-5xl mb-3" />
            <h1 className="text-3xl font-bold text-slate-900">
              Welcome to <span className="text-red-700">Mutant</span>s Gym
            </h1>
            <p className="text-slate-600 mt-1">Sign in to continue your training journey</p>
          </div>

          <form onSubmit={handleSubmit} className="bg-white rounded-2xl p-8 shadow-xl border border-red-100 space-y-5">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Email</label>
              <input
                type="text"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                autoComplete="username"
                className="w-full px-4 py-3 rounded-lg bg-white border border-slate-300 text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-red-300 focus:border-red-500"
                placeholder="Email Address"
                required
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Password</label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-4 pr-12 py-3 rounded-lg bg-white border border-slate-300 text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-red-300 focus:border-red-500"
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
            </div>

            <div>
              <button
                type="button"
                onClick={handleForgotPassword}
                disabled={resetting}
                className="text-sm text-red-700 hover:underline disabled:opacity-50"
              >
                {resetting ? 'Sending reset email...' : 'Forgot password?'}
              </button>
            </div>

            <div className="space-y-3">
              <button
                type="submit"
                disabled={loading || googleLoading}
                className="w-full py-3 rounded-lg bg-red-700 hover:bg-red-800 disabled:opacity-50 text-white font-semibold transition-colors"
              >
                {loading ? 'Signing in…' : 'Sign In'}
              </button>

              <div className="relative py-0.5">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-red-100" />
                </div>
                <div className="relative flex justify-center">
                  <span className="bg-white px-3 text-xs font-semibold uppercase tracking-wide text-slate-500">Or</span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleGoogleLogin}
                disabled={googleButtonDisabled}
                className="w-full py-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-800 font-semibold transition-colors inline-flex items-center justify-center gap-2"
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

            <p className="text-center text-slate-600 text-sm">
              Don't have an account?{' '}
              <Link to="/register" className="text-red-700 hover:underline">
                Sign up
              </Link>
            </p>
          </form>
        </div>
      </div>
    </div>
  );
}
