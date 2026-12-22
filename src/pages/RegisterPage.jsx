import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { registerUser } from '../services/authService';
import { createUserClient } from '../services/firestoreService';
import MarketingNavbar from '../components/Layout/MarketingNavbar';
import PasswordRequirements from '../components/Common/PasswordRequirements';
import { evaluatePassword } from '../utils/validators';
import toast from 'react-hot-toast';
import { FaDumbbell } from 'react-icons/fa';
import { HiOutlineEye, HiOutlineEyeOff } from 'react-icons/hi';

const AUTH_LIMITS = {
  name: { min: 2, max: 80 },
  email: { min: 5, max: 254 },
  password: { min: 8, max: 128 },
};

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

const NAME_CHARS_RE = /^[\p{L}\p{M}\s.'-,]*$/u;

const validateNameField = (raw) => {
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'Enter your name.';
  if (!/\p{L}/u.test(cleaned)) return 'Please enter a valid name.';
  if (!NAME_CHARS_RE.test(cleaned)) return 'Please enter a valid name.';
  if (cleaned.length < AUTH_LIMITS.name.min) return `Name must be at least ${AUTH_LIMITS.name.min} characters.`;
  if (cleaned.length > AUTH_LIMITS.name.max) return `Name must be at most ${AUTH_LIMITS.name.max} characters.`;
  return '';
};

const validateEmailField = (value) => {
  const cleaned = value.trim();
  if (!cleaned) return 'Enter your email.';
  if (!isValidAuthEmail(cleaned)) return 'Enter a valid email address.';
  return '';
};

const validatePasswordField = (value) => {
  if (!value) return 'Enter a password.';
  if (value.length > AUTH_LIMITS.password.max) return `Password must be at most ${AUTH_LIMITS.password.max} characters.`;
  if (!evaluatePassword(value).isValid) return 'Password does not meet all requirements below.';
  return '';
};

const mapRegisterError = (err) => {
  const code =
    err?.code ||
    (typeof err?.message === 'string' ? String(err.message.match(/auth\/[a-z-]+/)?.[0] || '') : '');
  if (code === 'auth/email-already-in-use') return 'An account with this email already exists.';
  if (code === 'auth/weak-password') return 'Your password is too weak. Please choose a stronger one.';
  if (code === 'auth/network-request-failed' || code === 'auth/internal-error') {
    return 'Network error. Please check your connection and try again.';
  }
  return 'Registration failed. Please try again.';
};

export default function RegisterPage() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [acceptedLegal, setAcceptedLegal] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errors, setErrors] = useState({ name: '', email: '', password: '', confirm: '' });
  const [touched, setTouched] = useState({ name: false, email: false, password: false, confirm: false });
  const [focusedPassword, setFocusedPassword] = useState(false);
  const navigate = useNavigate();
  const nameRef = useRef(null);
  const emailRef = useRef(null);
  const passwordRef = useRef(null);
  const confirmRef = useRef(null);

  useEffect(() => {
    if ((confirm.length > 1 || touched.confirm) && confirm.length > 0) {
      setErrors((prev) => ({ ...prev, confirm: password !== confirm ? 'Passwords do not match.' : '' }));
    }
  }, [password, confirm, touched.confirm]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    const nameErr = validateNameField(name);
    const emailErr = validateEmailField(email);
    const pwErr = validatePasswordField(password);
    const confirmErr = !confirm ? 'Enter your password again.' : password !== confirm ? 'Passwords do not match.' : '';
    setErrors({ name: nameErr, email: emailErr, password: pwErr, confirm: confirmErr });
    setTouched({ name: true, email: true, password: true, confirm: true });

    if (nameErr || emailErr || pwErr || confirmErr) {
      if (nameErr) nameRef.current?.focus();
      else if (emailErr) emailRef.current?.focus();
      else if (pwErr) passwordRef.current?.focus();
      else confirmRef.current?.focus();
      return;
    }
    if (!acceptedLegal) return toast.error('You must agree to the Terms of Use and Privacy Policy');

    const cleanedName = name.replace(/\s+/g, ' ').trim();
    const cleanedEmail = email.trim();

    setIsSubmitting(true);
    try {
      const user = await registerUser(cleanedEmail, password, cleanedName);
      await createUserClient(user.uid, {
        name: cleanedName,
        email: cleanedEmail,
        gender: 'male',
        age: 25,
        height: { value: 170, unit: 'cm' },
        weight: { value: 70, unit: 'kg' },
        activityLevel: 'moderate',
        goal: 'maintain',
        statsConfigured: false,
        onboarding: {
          status: 'pending',
          currentStep: 0,
          skippedSteps: [],
          referralSource: null,
          referralOther: '',
          fitnessExperience: null,
          workoutDaysPerWeek: null,
          completedAt: null,
        },
      });
      toast.success('Account created!');
      navigate('/onboarding');
    } catch (err) {
      toast.error(mapRegisterError(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <MarketingNavbar />

      <div className="auth-layout">
        <section className="auth-brand-panel" aria-label="Muscle Factory introduction">
          <div className="auth-kicker">Your next chapter</div>
          <h1>Make <span>progress</span> impossible to ignore.</h1>
          <p className="text-balance" style={{ maxWidth: '30rem' }}>Set your baseline, build your rhythm, and watch the work compound. Muscle Factory keeps the important numbers close.</p>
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
          <form onSubmit={handleSubmit} noValidate className="auth-form space-y-5">
            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label htmlFor="register-name">Name</label>
                {name.length >= 64 ? (
                  <span
                    className={`tabular-nums text-[11px] ${name.length === AUTH_LIMITS.name.max ? 'text-red-400' : name.length >= AUTH_LIMITS.name.max * 0.9 ? 'text-amber-400' : 'text-zinc-400'}`}
                  >
                    {name.length} / {AUTH_LIMITS.name.max}
                  </span>
                ) : null}
              </div>
              <input
                id="register-name"
                ref={nameRef}
                type="text"
                maxLength={AUTH_LIMITS.name.max}
                autoComplete="name"
                value={name}
                onChange={(e) => {
                  const val = stripControlChars(e.target.value).slice(0, AUTH_LIMITS.name.max);
                  setName(val);
                  if (!validateNameField(val)) setErrors((prev) => ({ ...prev, name: '' }));
                }}
                onBlur={(e) => {
                  const val = e.currentTarget.value;
                  setTouched((prev) => ({ ...prev, name: true }));
                  const err = validateNameField(val);
                  setErrors((prev) => ({ ...prev, name: err }));
                }}
                aria-invalid={Boolean(errors.name)}
                aria-describedby={errors.name ? 'register-name-error' : undefined}
                className="auth-input"
                placeholder="Your name"
                required
              />
              {errors.name && touched.name ? (
                <p id="register-name-error" role="alert" className="mt-1.5 text-xs text-red-400">
                  {errors.name}
                </p>
              ) : null}
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label htmlFor="register-email">Email</label>
                {email.length >= 204 ? (
                  <span
                    className={`tabular-nums text-[11px] ${email.length === AUTH_LIMITS.email.max ? 'text-red-400' : email.length >= AUTH_LIMITS.email.max * 0.9 ? 'text-amber-400' : 'text-zinc-400'}`}
                  >
                    {email.length} / {AUTH_LIMITS.email.max}
                  </span>
                ) : null}
              </div>
              <input
                id="register-email"
                ref={emailRef}
                type="email"
                maxLength={AUTH_LIMITS.email.max}
                autoComplete="email"
                inputMode="email"
                value={email}
                onChange={(e) => {
                  const val = stripEmailInput(e.target.value).slice(0, AUTH_LIMITS.email.max);
                  setEmail(val);
                  if (!validateEmailField(val)) setErrors((prev) => ({ ...prev, email: '' }));
                }}
                onBlur={(e) => {
                  const val = e.currentTarget.value;
                  setTouched((prev) => ({ ...prev, email: true }));
                  const err = validateEmailField(val);
                  setErrors((prev) => ({ ...prev, email: err }));
                }}
                aria-invalid={Boolean(errors.email)}
                aria-describedby={errors.email ? 'register-email-error' : undefined}
                className={`auth-input ${
                  errors.email ? 'border-red-500 focus:ring-red-300' : 'border-slate-300 focus:ring-red-300'
                }`}
                placeholder="you@example.com"
                required
              />
              {errors.email && touched.email ? (
                <p id="register-email-error" role="alert" className="mt-1.5 text-xs text-red-400">
                  {errors.email}
                </p>
              ) : null}
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label htmlFor="register-password">Password</label>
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
                  id="register-password"
                  ref={passwordRef}
                  type={showPassword ? 'text' : 'password'}
                  maxLength={AUTH_LIMITS.password.max}
                   autoComplete="new-password"
                   value={password}
                  onFocus={() => setFocusedPassword(true)}
                  onChange={(e) => {
                    const val = e.target.value.slice(0, AUTH_LIMITS.password.max);
                    setPassword(val);
                    if (!validatePasswordField(val)) setErrors((prev) => ({ ...prev, password: '' }));
                  }}
                  onBlur={(e) => {
                    setFocusedPassword(false);
                    const val = e.currentTarget.value;
                    setTouched((prev) => ({ ...prev, password: true }));
                    const err = validatePasswordField(val);
                    setErrors((prev) => ({ ...prev, password: err }));
                  }}
                  aria-invalid={Boolean(errors.password)}
                  aria-describedby={errors.password ? 'register-password-error' : undefined}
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
               <PasswordRequirements
                 password={password}
                 visible={focusedPassword || password.length > 0 || Boolean(errors.password)}
                 idPrefix="register"
                 variant="dark"
                 className="mt-3"
               />
              {errors.password && touched.password ? (
                <p id="register-password-error" role="alert" className="mt-1.5 text-xs text-red-400">
                  {errors.password}
                </p>
              ) : null}
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label htmlFor="register-confirm-password">Confirm password</label>
                {confirm.length >= 102 ? (
                  <span
                    className={`tabular-nums text-[11px] ${confirm.length === AUTH_LIMITS.password.max ? 'text-red-400' : confirm.length >= AUTH_LIMITS.password.max * 0.9 ? 'text-amber-400' : 'text-zinc-400'}`}
                  >
                    {confirm.length} / {AUTH_LIMITS.password.max}
                  </span>
                ) : null}
              </div>
              <div className="relative">
                <input
                  id="register-confirm-password"
                  ref={confirmRef}
                  type={showConfirmPassword ? 'text' : 'password'}
                  maxLength={AUTH_LIMITS.password.max}
                  autoComplete="new-password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value.slice(0, AUTH_LIMITS.password.max))}
                  onBlur={(e) => {
                    const val = e.currentTarget.value;
                    setTouched((prev) => ({ ...prev, confirm: true }));
                    const err = !val ? 'Enter your password again.' : password !== val ? 'Passwords do not match.' : '';
                    setErrors((prev) => ({ ...prev, confirm: err }));
                  }}
                  aria-invalid={Boolean(errors.confirm)}
                  aria-describedby={errors.confirm ? 'register-confirm-error' : undefined}
                  className="auth-input pr-12"
                  placeholder="••••••••"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-600 hover:text-slate-800 transition-colors"
                  aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                >
                  {showConfirmPassword ? <HiOutlineEyeOff size={18} /> : <HiOutlineEye size={18} />}
                </button>
              </div>
              {errors.confirm && (touched.confirm || confirm.length > 1) ? (
                <p id="register-confirm-error" role="alert" className="mt-1.5 text-xs text-red-400">
                  {errors.confirm}
                </p>
              ) : null}
            </div>

            <div className="auth-legal px-3 py-2.5">
              <label className="auth-legal-check">
                <input
                  type="checkbox"
                  checked={acceptedLegal}
                  onChange={(e) => setAcceptedLegal(e.target.checked)}
                  className="accent-red-500"
                  style={{ accentColor: '#ef4444' }}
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
              disabled={isSubmitting || !acceptedLegal}
              className="auth-submit disabled:bg-red-600/40 disabled:text-white/65 disabled:cursor-not-allowed"
            >
              {isSubmitting ? 'Creating account…' : 'Create Account'}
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
