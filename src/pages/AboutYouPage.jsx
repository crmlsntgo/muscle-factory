import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import MarketingNavbar from '../components/Layout/MarketingNavbar';
import { useAuth } from '../context/AuthContext';
import { createUserClient, getUserClient, updateUserClient } from '../services/firestoreService';
import { validateAlphabeticName } from '../utils/validators';
import toast from 'react-hot-toast';
import { FaDumbbell } from 'react-icons/fa';

const normalizeName = (value) => value.trim();

const toAgeNumber = (value) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

export default function AboutYouPage() {
  const { user, refreshAccountName } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [age, setAge] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const loadProfile = async () => {
      if (!user?.uid) {
        setLoading(false);
        return;
      }

      try {
        const existing = await getUserClient(user.uid);
        setName(existing?.name || user.displayName || '');
        setAge(existing?.age ? String(existing.age) : '');
      } catch (err) {
        console.error(err);
        toast.error('Failed to load your account details');
      } finally {
        setLoading(false);
      }
    };

    loadProfile();
  }, [user?.displayName, user?.uid]);

  const handleSubmit = async (e) => {
    e.preventDefault();

    const normalizedName = normalizeName(name);
    const ageNumber = toAgeNumber(age);

    if (!normalizedName) return toast.error('Name is required');
    if (!validateAlphabeticName(normalizedName)) return toast.error('Name must contain letters only');
    if (!ageNumber || ageNumber < 10 || ageNumber > 120) return toast.error('Age must be between 10 and 120');

    if (!user?.uid || !user?.email) {
      return toast.error('Please sign in again to continue');
    }

    setSaving(true);

    try {
      const existing = await getUserClient(user.uid);

      if (!existing) {
        await createUserClient(user.uid, {
          name: normalizedName,
          email: user.email,
          gender: 'male',
          age: ageNumber,
          height: { value: 170, unit: 'cm' },
          weight: { value: 70, unit: 'kg' },
          activityLevel: 'moderate',
          goal: 'maintain',
          onboardingCompleted: true,
        });
      } else {
        await updateUserClient(user.uid, {
          name: normalizedName,
          age: ageNumber,
          onboardingCompleted: true,
        });
      }

      await refreshAccountName();

      toast.success('Account setup complete!');
      navigate('/dashboard', { state: { welcomeBack: true } });
    } catch (err) {
      console.error(err);
      toast.error('Failed to finish account setup');
    } finally {
      setSaving(false);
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
              Tell Us <span className="text-red-700">About You</span>
            </h1>
            <p className="text-slate-600 mt-1">Complete your account setup before entering the dashboard</p>
          </div>

          <form onSubmit={handleSubmit} className="bg-white rounded-2xl p-8 shadow-xl border border-red-100 space-y-5">
            {loading ? (
              <div className="flex items-center justify-center py-8">
                <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-red-600" />
              </div>
            ) : (
              <>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Name</label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full px-4 py-3 rounded-lg bg-white border border-slate-300 text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-red-300 focus:border-red-500"
                    placeholder="Your Name"
                    required
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Age</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={age}
                    onChange={(e) => {
                      const value = e.target.value;
                      if (value === '' || /^\d+$/.test(value)) {
                        setAge(value);
                      }
                    }}
                    className="w-full px-4 py-3 rounded-lg bg-white border border-slate-300 text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-red-300 focus:border-red-500"
                    placeholder="25"
                    required
                  />
                </div>

                <p className="text-xs text-slate-600 leading-relaxed">
                  By clicking "Finish creating account", you agree to our{' '}
                  <Link to="/legal/terms-and-privacy" className="text-red-700 hover:underline">
                    Terms of Use
                  </Link>{' '}
                  and acknowledge that you have read our{' '}
                  <Link to="/legal/terms-and-privacy" className="text-red-700 hover:underline">
                    Privacy Policy
                  </Link>
                  .
                </p>

                <button
                  type="submit"
                  disabled={saving}
                  className="w-full py-3 rounded-lg bg-red-700 hover:bg-red-800 disabled:opacity-50 text-white font-semibold transition-colors"
                >
                  {saving ? 'Finishing setup…' : 'Finish creating account'}
                </button>
              </>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}
