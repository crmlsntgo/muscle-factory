import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useActiveUser } from '../context/ActiveUserContext';
import { getUserClient, updateUserClient } from '../services/firestoreService';
import { ACTIVITY_LEVELS, GOAL_PRESETS, UNITS } from '../utils/constants';
import { validateClientInputs } from '../utils/validators';
import toast from 'react-hot-toast';

const initialForm = {
  name: '',
  email: '',
  gender: 'male',
  age: '',
  heightValue: '',
  heightUnit: 'cm',
  weightValue: '',
  weightUnit: 'kg',
  activityLevel: 'moderate',
  goal: 'maintain',
};

export default function ProfilePage() {
  const { user, refreshAccountName } = useAuth();
  const { activeUserData, switchToMainAccount } = useActiveUser();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(initialForm);

  useEffect(() => {
    const fetchProfile = async () => {
      if (!user) return;
      setLoading(true);
      try {
        const userClient = await getUserClient(user.uid);
        if (userClient) {
          setForm({
            name: userClient.name || user.displayName || '',
            email: userClient.email || user.email || '',
            gender: userClient.gender || 'male',
            age: userClient.age?.toString() || '',
            heightValue: userClient.height?.value?.toString() || '',
            heightUnit: userClient.height?.unit || 'cm',
            weightValue: userClient.weight?.value?.toString() || '',
            weightUnit: userClient.weight?.unit || 'kg',
            activityLevel: userClient.activityLevel || 'moderate',
            goal: userClient.goal || 'maintain',
          });
        } else {
          setForm((prev) => ({
            ...prev,
            name: user.displayName || '',
            email: user.email || '',
          }));
        }
      } catch (err) {
        console.error(err);
        toast.error('Failed to load profile');
      } finally {
        setLoading(false);
      }
    };

    fetchProfile();
  }, [user]);

  const handleChange = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));

  const handleSave = async (e) => {
    e.preventDefault();

    const age = form.age === '' ? null : Number(form.age);
    const weightValue = form.weightValue === '' ? null : Number(form.weightValue);
    const heightValue = form.heightValue === '' ? null : Number(form.heightValue);

    if (age !== null || weightValue !== null || heightValue !== null) {
      const errs = validateClientInputs({
        age: age || 25,
        weight: weightValue || 70,
        height: heightValue || 170,
      });
      if (Object.keys(errs).length) return toast.error(Object.values(errs)[0]);
    }

    if (!form.name.trim()) return toast.error('Name is required');
    if (!form.email.trim()) return toast.error('Email is required');

    setSaving(true);
    try {
      const profileData = {
        name: form.name,
        email: form.email,
        gender: form.gender,
        age: age || 25,
        height: { value: heightValue || 170, unit: form.heightUnit },
        weight: { value: weightValue || 70, unit: form.weightUnit },
        activityLevel: form.activityLevel,
        goal: form.goal,
      };

      await updateUserClient(user.uid, profileData);
      await refreshAccountName();
      toast.success('Profile updated!');
    } catch (err) {
      console.error(err);
      toast.error('Failed to save profile');
    } finally {
      setSaving(false);
    }
  };

  const inputClass =
    'w-full px-4 py-3 rounded-lg bg-rose-50 border border-red-200 text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-400 focus:border-transparent';

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-red-600" />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold">Profile Preferences</h1>
        <p className="text-slate-600 text-sm mt-1">Update your personal metrics, activity settings, and nutrition targets</p>
      </div>

      {activeUserData && (
        <div className="rounded-xl border border-red-200 bg-red-100 px-4 py-3 flex flex-wrap items-center gap-3">
          <p className="text-sm text-red-700">
            You are currently viewing client data for <span className="font-semibold text-red-700">{activeUserData.name}</span>. These profile settings apply to your main account.
          </p>
          <button
            onClick={() => switchToMainAccount(user.uid)}
            className="px-3 py-1.5 rounded-lg bg-red-700 hover:bg-red-800 text-white text-sm font-medium transition-colors"
          >
            Switch to main account
          </button>
        </div>
      )}

      <form onSubmit={handleSave} className="bg-white rounded-2xl p-6 ring-1 ring-red-100 space-y-5">
        <div>
          <label className="block text-sm text-slate-600 mb-1">Name *</label>
          <input
            type="text"
            value={form.name}
            onChange={(e) => handleChange('name', e.target.value)}
            className={inputClass}
            placeholder="Full Name"
            required
          />
        </div>

        <div>
          <label className="block text-sm text-slate-600 mb-1">Email</label>
          <input
            type="email"
            value={form.email}
            readOnly
            className={`${inputClass} cursor-not-allowed opacity-80`}
          />
          <p className="text-xs text-slate-500 mt-1">Email is linked to your account and cannot be edited here.</p>
        </div>

        <div>
          <label className="block text-sm text-slate-600 mb-1">Gender</label>
          <div className="flex gap-3">
            {['male', 'female'].map((g) => (
              <button
                type="button"
                key={g}
                onClick={() => handleChange('gender', g)}
                className={`flex-1 py-2 rounded-lg text-sm font-medium transition-colors ${
                  form.gender === g ? 'bg-red-700 text-white' : 'bg-rose-50 text-slate-600 hover:bg-rose-100'
                }`}
              >
                {g.charAt(0).toUpperCase() + g.slice(1)}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-sm text-slate-600 mb-1">Age</label>
          <input
            type="text"
            inputMode="numeric"
            value={form.age}
            onChange={(e) => {
              const val = e.target.value;
              if (val === '' || /^\d+$/.test(val)) {
                handleChange('age', val);
              }
            }}
            className={inputClass}
            placeholder="25"
          />
        </div>

        <div>
          <label className="block text-sm text-slate-600 mb-1">Weight</label>
          <div className="flex gap-2">
            <input
              type="text"
              inputMode="decimal"
              value={form.weightValue}
              onChange={(e) => {
                const val = e.target.value;
                if (val === '' || /^\d*\.?\d*$/.test(val)) {
                  handleChange('weightValue', val);
                }
              }}
              className={`${inputClass} flex-1`}
              placeholder="70"
            />
            <div className="flex rounded-lg overflow-hidden border border-red-200">
              {UNITS.weight.map((u) => (
                <button
                  type="button"
                  key={u}
                  onClick={() => handleChange('weightUnit', u)}
                  className={`px-3 py-2 text-xs font-medium transition-colors ${
                    form.weightUnit === u ? 'bg-red-700 text-white' : 'bg-rose-50 text-slate-600 hover:bg-rose-100'
                  }`}
                >
                  {u}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div>
          <label className="block text-sm text-slate-600 mb-1">Height</label>
          <div className="flex gap-2">
            <input
              type="text"
              inputMode="decimal"
              value={form.heightValue}
              onChange={(e) => {
                const val = e.target.value;
                if (val === '' || /^\d*\.?\d*$/.test(val)) {
                  handleChange('heightValue', val);
                }
              }}
              className={`${inputClass} flex-1`}
              placeholder="170"
            />
            <div className="flex rounded-lg overflow-hidden border border-red-200">
              {UNITS.height.map((u) => (
                <button
                  type="button"
                  key={u}
                  onClick={() => handleChange('heightUnit', u)}
                  className={`px-3 py-2 text-xs font-medium transition-colors ${
                    form.heightUnit === u ? 'bg-red-700 text-white' : 'bg-rose-50 text-slate-600 hover:bg-rose-100'
                  }`}
                >
                  {u}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div>
          <label className="block text-sm text-slate-600 mb-1">Activity Level</label>
          <select
            value={form.activityLevel}
            onChange={(e) => handleChange('activityLevel', e.target.value)}
            className={inputClass}
          >
            {ACTIVITY_LEVELS.map((l) => (
              <option key={l.value} value={l.value}>
                {l.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-sm text-slate-600 mb-1">Fitness Goal</label>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            {Object.entries(GOAL_PRESETS).map(([key, goal]) => (
              <button
                type="button"
                key={key}
                onClick={() => handleChange('goal', key)}
                className={`py-2 rounded-lg text-sm font-medium transition-colors ${
                  form.goal === key ? 'bg-red-700 text-white' : 'bg-rose-50 text-slate-600 hover:bg-rose-100'
                }`}
              >
                {goal.label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="w-full py-3 rounded-lg bg-red-700 hover:bg-red-800 disabled:opacity-50 text-white font-semibold transition-colors"
        >
          {saving ? 'Saving…' : 'Save Profile'}
        </button>
      </form>
    </div>
  );
}


