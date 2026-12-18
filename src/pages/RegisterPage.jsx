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
    <div className="auth-page">
      <MarketingNavbar />

      <div className="auth-layout">
        <section className="auth-brand-panel" aria-label="Muscle Factory introduction">
          <div className="auth-kicker">Your next chapter</div>
          <h1>Make <span>progress</span> impossible to ignore.</h1>
          <p>Set your baseline, build your rhythm, and watch the work compound. Muscle Factory keeps the important numbers close.</p>
          <div className="auth-benefits">
            <div className="auth-benefit"><span className="auth-benefit-icon"><FaDumbbell /></span> A plan built around your goals</div>
            <div className="auth-benefit"><span className="auth-benefit-icon">✦</span> Nutrition and training in one view</div>
            <div className="auth-benefit"><span className="auth-benefit-icon">↗</span> Momentum you can measure</div>
          </div>
        </section>

        <div className="auth-form-wrap">
          <div className="auth-form-header">
            <h2>Create your account</h2>
            <p>Start building a routine that lasts.</p>
          </div>
          <form onSubmit={handleSubmit} className="auth-form space-y-5">
            <div>
              <label htmlFor="register-name">Name</label>
              <input
                id="register-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="auth-input"
                placeholder="Your name"
                required
              />
            </div>

            <div>
              <label htmlFor="register-email">Email</label>
              <input
                id="register-email"
                type="email"
                value={email}
                onChange={(e) => handleEmailChange(e.target.value)}
                className={`auth-input ${
                  emailError ? 'border-red-500 focus:ring-red-300' : 'border-slate-300 focus:ring-red-300'
                }`}
                placeholder="you@example.com"
                required
              />
              {emailError && <p className="mt-1 text-xs text-red-400">{emailError}</p>}
            </div>

            <div>
              <label htmlFor="register-password">Password</label>
              <div className="relative">
                <input
                  id="register-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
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
            </div>

            <div>
              <label htmlFor="register-confirm-password">Confirm password</label>
              <div className="relative">
                <input
                  id="register-confirm-password"
                  type={showConfirmPassword ? 'text' : 'password'}
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  className="auth-input pr-12"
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

            <div className="auth-legal px-3 py-2.5">
              <label className="auth-legal-check">
                <input
                  type="checkbox"
                  checked={acceptedLegal}
                  onChange={(e) => setAcceptedLegal(e.target.checked)}
                  required
                />
                <span>
                  I understand and agree to the{' '}
                  <Link to="/legal/terms-and-privacy">
                    Terms of Use
                  </Link>{' '}
                  and{' '}
                  <Link to="/legal/terms-and-privacy">
                    Privacy Policy
                  </Link>
                  .
                </span>
              </label>
            </div>

            <button
              type="submit"
              disabled={loading || !acceptedLegal}
              className="auth-submit"
            >
              {loading ? 'Creating account…' : 'Create Account'}
            </button>

            

            <p className="auth-form-footer">
              Already have an account?{' '}
              <Link to="/login" className="auth-link">
                Sign in
              </Link>
            </p>
          </form>
        </div>
      </div>
    </div>
  );
}
