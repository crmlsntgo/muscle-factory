import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { EmailAuthProvider, reauthenticateWithCredential } from 'firebase/auth';
import toast from 'react-hot-toast';
import { HiOutlineEye, HiOutlineEyeOff, HiOutlineLockClosed } from 'react-icons/hi';
import { useLockdown } from '../context/LockdownContext';
import { useAuth } from '../context/AuthContext';

export default function LockdownUnlockPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { lockdownActive, unlockWithPin, deactivateLockdown } = useLockdown();
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [recoveryPassword, setRecoveryPassword] = useState('');
  const [showRecoveryPassword, setShowRecoveryPassword] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [recovering, setRecovering] = useState(false);

  useEffect(() => {
    if (!lockdownActive) {
      navigate('/dashboard', { replace: true });
    }
  }, [lockdownActive, navigate]);

  const handleUnlock = async (e) => {
    e.preventDefault();

    if (!/^\d{6}$/.test(pin)) {
      toast.error('Enter the 6-digit unlock pin');
      return;
    }

    setUnlocking(true);
    try {
      const unlocked = unlockWithPin(pin);
      if (!unlocked) {
        toast.error('Invalid unlock pin');
        return;
      }

      toast.success('Lockdown disabled');
      navigate('/dashboard', { replace: true });
    } finally {
      setUnlocking(false);
    }
  };

  const handleRecoverWithPassword = async (e) => {
    e.preventDefault();

    if (!user?.email) {
      toast.error('Recovery requires an email-based admin account');
      return;
    }

    if (!recoveryPassword.trim()) {
      toast.error('Enter your account password for recovery');
      return;
    }

    setRecovering(true);
    try {
      const credential = EmailAuthProvider.credential(user.email, recoveryPassword);
      await reauthenticateWithCredential(user, credential);

      deactivateLockdown();
      toast.success('Lockdown disabled through account recovery');
      navigate('/dashboard', { replace: true });
    } catch (err) {
      console.error(err);
      toast.error('Recovery failed. Please check your password');
    } finally {
      setRecovering(false);
    }
  };

  if (!lockdownActive) return null;

  return (
    <div className="min-h-[70vh] flex items-center justify-center px-4">
      <div className="w-full max-w-md bg-white rounded-2xl p-8 ring-1 ring-red-100 shadow-lg">
        <div className="text-center mb-6">
          <HiOutlineLockClosed className="mx-auto text-red-700 text-4xl mb-2" />
          <h1 className="text-2xl font-bold">Unlock System</h1>
          <p className="text-sm text-slate-600 mt-1">
            Enter the secret 6-digit pin to disable lockdown mode.
          </p>
        </div>

        <form onSubmit={handleUnlock} className="space-y-4">
          <div>
            <label className="block text-sm text-slate-600 mb-1">Unlock Pin</label>
            <div className="relative">
              <input
                type={showPin ? 'text' : 'password'}
                value={pin}
                onChange={(e) => {
                  const next = e.target.value.replace(/\D/g, '').slice(0, 6);
                  setPin(next);
                }}
                inputMode="numeric"
                maxLength={6}
                placeholder="••••••"
                className="w-full px-4 pr-12 py-3 rounded-lg bg-rose-50 border border-red-200 text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-400 focus:border-transparent tracking-[0.35em]"
                required
              />
              <button
                type="button"
                onClick={() => setShowPin((prev) => !prev)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-600 hover:text-slate-800 transition-colors"
                aria-label={showPin ? 'Hide unlock pin' : 'Show unlock pin'}
              >
                {showPin ? <HiOutlineEyeOff size={18} /> : <HiOutlineEye size={18} />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={unlocking}
            className="w-full py-3 rounded-lg bg-red-700 hover:bg-red-800 disabled:opacity-50 text-white font-semibold transition-colors"
          >
            {unlocking ? 'Verifying...' : 'Disable Lockdown'}
          </button>
        </form>

        <div className="mt-6 pt-5 border-t border-red-100">
          <p className="text-sm font-semibold text-slate-800">Forgot your pin?</p>
          <p className="text-xs text-slate-600 mt-1">
            Recover access by verifying your admin account password.
          </p>

          <form onSubmit={handleRecoverWithPassword} className="mt-3 space-y-3">
            <div>
              <label className="block text-sm text-slate-600 mb-1">Admin Email</label>
              <input
                type="email"
                value={user?.email || ''}
                readOnly
                className="w-full px-4 py-3 rounded-lg bg-rose-50 border border-red-200 text-slate-900 opacity-80 cursor-not-allowed"
              />
            </div>

            <div>
              <label className="block text-sm text-slate-600 mb-1">Account Password</label>
              <div className="relative">
                <input
                  type={showRecoveryPassword ? 'text' : 'password'}
                  value={recoveryPassword}
                  onChange={(e) => setRecoveryPassword(e.target.value)}
                  className="w-full px-4 pr-12 py-3 rounded-lg bg-rose-50 border border-red-200 text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-400 focus:border-transparent"
                  placeholder="Enter account password"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowRecoveryPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-600 hover:text-slate-800 transition-colors"
                  aria-label={showRecoveryPassword ? 'Hide password' : 'Show password'}
                >
                  {showRecoveryPassword ? <HiOutlineEyeOff size={18} /> : <HiOutlineEye size={18} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={recovering}
              className="w-full py-3 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-semibold transition-colors"
            >
              {recovering ? 'Recovering...' : 'Recover Access'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
