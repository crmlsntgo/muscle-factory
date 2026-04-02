import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { registerUser } from '../services/authService';
import { createUserClient } from '../services/firestoreService';
import { validateEmail, validatePassword } from '../utils/validators';
import MarketingNavbar from '../components/Layout/MarketingNavbar';
import toast from 'react-hot-toast';
import { FaDumbbell } from 'react-icons/fa';
import { HiOutlineEye, HiOutlineEyeOff } from 'react-icons/hi';

export default function RegisterPage() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [acceptedLegal, setAcceptedLegal] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const handleEmailChange = (value) => {
    setEmail(value);
    if (value && !validateEmail(value)) {
      setEmailError('Enter a valid email address');
    } else {
      setEmailError('');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim()) return toast.error('Enter your name');
    if (!validateEmail(email)) {
      setEmailError('Enter a valid email address');
      return toast.error('Enter a valid email');
    }
    const pwErr = validatePassword(password);
    if (pwErr) return toast.error(pwErr);
    if (password !== confirm) return toast.error('Passwords do not match');
    if (!acceptedLegal) return toast.error('You must agree to the Terms of Use and Privacy Policy');

    setLoading(true);
    try {
      const user = await registerUser(email, password, name);
      await createUserClient(user.uid, {
        name,
        email,
        gender: 'male',
        age: 25,
        height: { value: 170, unit: 'cm' },
        weight: { value: 70, unit: 'kg' },
        activityLevel: 'moderate',
        goal: 'maintain',
      });
      toast.success('Account created!');
      navigate('/dashboard');
    } catch (err) {
      toast.error(err.message?.replace('Firebase: ', '') || 'Registration failed');
    } finally {
      setLoading(false);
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
              Create Your <span className="text-red-700">Mutant</span> Account
            </h1>
            <p className="text-slate-600 mt-1">Start your fitness journey</p>
          </div>

          <form onSubmit={handleSubmit} className="bg-white rounded-2xl p-8 shadow-xl border border-red-100 space-y-5">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-4 py-3 rounded-lg bg-white border border-slate-300 text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-red-300 focus:border-red-500"
                placeholder="Name"
                required
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => handleEmailChange(e.target.value)}
                className={`w-full px-4 py-3 rounded-lg bg-white border text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:border-red-500 ${
                  emailError ? 'border-red-500 focus:ring-red-300' : 'border-slate-300 focus:ring-red-300'
                }`}
                placeholder="Email Address"
                required
              />
              {emailError && <p className="mt-1 text-xs text-red-500">{emailError}</p>}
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
              <label className="block text-sm font-medium text-slate-700 mb-1">Confirm Password</label>
              <div className="relative">
                <input
                  type={showConfirmPassword ? 'text' : 'password'}
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  className="w-full px-4 pr-12 py-3 rounded-lg bg-white border border-slate-300 text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-red-300 focus:border-red-500"
                  placeholder="••••••••"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-600 hover:text-slate-800 transition-colors"
                  aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                >
                  {showConfirmPassword ? <HiOutlineEyeOff size={18} /> : <HiOutlineEye size={18} />}
                </button>
              </div>
            </div>

            <div className="rounded-lg border border-red-100 bg-rose-50 px-3 py-2.5">
              <label className="flex items-start gap-3 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={acceptedLegal}
                  onChange={(e) => setAcceptedLegal(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-red-700 focus:ring-red-400"
                  required
                />
                <span>
                  I understand and agree to the{' '}
                  <Link to="/legal/terms-and-privacy" className="text-red-700 hover:underline">
                    Terms of Use
                  </Link>{' '}
                  and{' '}
                  <Link to="/legal/terms-and-privacy" className="text-red-700 hover:underline">
                    Privacy Policy
                  </Link>
                  .
                </span>
              </label>
            </div>

            <button
              type="submit"
              disabled={loading || !acceptedLegal}
              className="w-full py-3 rounded-lg bg-red-700 hover:bg-red-800 disabled:opacity-50 text-white font-semibold transition-colors"
            >
              {loading ? 'Creating account…' : 'Create Account'}
            </button>

            

            <p className="text-center text-slate-600 text-sm">
              Already have an account?{' '}
              <Link to="/login" className="text-red-700 hover:underline">
                Sign in
              </Link>
            </p>
          </form>
        </div>
      </div>
    </div>
  );
}
