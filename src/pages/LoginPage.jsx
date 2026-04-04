import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { loginUser, sendPasswordReset } from '../services/authService';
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
  const [resetting, setResetting] = useState(false);
  const navigate = useNavigate();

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

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-lg bg-red-700 hover:bg-red-800 disabled:opacity-50 text-white font-semibold transition-colors"
            >
              {loading ? 'Signing in…' : 'Sign In'}
            </button>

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
