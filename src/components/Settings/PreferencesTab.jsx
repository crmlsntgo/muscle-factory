import { useState } from 'react';
import toast from 'react-hot-toast';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/useTheme';
import { updateUserPreferences } from '../../services/firestoreService';

const TIME_FORMAT_KEY = 'mf_gym_logs_time_format';

export default function PreferencesTab() {
  const { user, isAdmin } = useAuth();
  const { theme, setTheme } = useTheme();
  const [timeFormat, setTimeFormat] = useState(() => {
    try {
      const stored = localStorage.getItem(TIME_FORMAT_KEY);
      return stored === '12h' || stored === '24h' ? stored : '24h';
    } catch {
      return '24h';
    }
  });
  const [initialTimeFormat, setInitialTimeFormat] = useState(timeFormat);
  const [weightUnit, setWeightUnit] = useState('kg');
  const [heightUnit, setHeightUnit] = useState('cm');
  const [initialUnits, setInitialUnits] = useState({ weightUnit: 'kg', heightUnit: 'cm' });
  const [savingTime, setSavingTime] = useState(false);
  const [savingUnits, setSavingUnits] = useState(false);

  const timeDirty = timeFormat !== initialTimeFormat;
  const unitsDirty =
    weightUnit !== initialUnits.weightUnit || heightUnit !== initialUnits.heightUnit;

  const handleSaveTime = async () => {
    if (!user?.uid || savingTime) return;
    setSavingTime(true);
    try {
      localStorage.setItem(TIME_FORMAT_KEY, timeFormat);
      await updateUserPreferences(user.uid, { timeFormat });
      setInitialTimeFormat(timeFormat);
      toast.success('Time format saved');
    } catch {
      toast.error('Failed to save time format');
    } finally {
      setSavingTime(false);
    }
  };

  const handleSaveUnits = async () => {
    if (!user?.uid || savingUnits) return;
    setSavingUnits(true);
    try {
      await updateUserPreferences(user.uid, { weightUnit, heightUnit });
      setInitialUnits({ weightUnit, heightUnit });
      toast.success('Default units saved');
    } catch {
      toast.error('Failed to save default units');
    } finally {
      setSavingUnits(false);
    }
  };

  const showGuideAgain = () => {
    if (!user?.uid) return;
    try {
      localStorage.removeItem(`mf_welcome_dismissed_${user.uid}`);
      toast.success('Quick start guide will show again on next visit');
    } catch {
      toast.error('Could not reset the quick start guide');
    }
  };

  const segmented = (value, options, onChange) => (
    <div className="inline-flex rounded-xl border border-border-subtle bg-surface-muted p-1">
      {options.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={value === option}
          onClick={() => onChange(option)}
          className={`rounded-lg px-2.5 py-1 text-xs font-semibold tabular-nums transition-colors ${
            value === option ? 'bg-red-600 text-white shadow-sm' : 'text-text-secondary hover:text-text-primary'
          }`}
        >
          {option}
        </button>
      ))}
    </div>
  );

  return (
    <div className="space-y-6">
      <section className="rounded-2xl bg-surface border border-border-subtle p-5 sm:p-6 shadow-sm space-y-4">
        <div>
          <h2 className="text-base font-bold text-text-primary">Appearance</h2>
          <p className="mt-1 text-xs text-text-muted">Interface theme.</p>
        </div>
        {segmented(theme === 'dark' ? 'Dark' : 'Light', ['Dark', 'Light'], (next) =>
          setTheme(next === 'Dark' ? 'dark' : 'light')
        )}
      </section>

      <section className="rounded-2xl bg-surface border border-border-subtle p-5 sm:p-6 shadow-sm space-y-4">
        <div>
          <h2 className="text-base font-bold text-text-primary">Time format</h2>
          <p className="mt-1 text-xs text-text-muted">12h or 24h clocks across attendance views.</p>
        </div>
        {segmented(timeFormat, ['12h', '24h'], setTimeFormat)}
        <div className="flex justify-end">
          <button
            type="button"
            disabled={savingTime || !timeDirty}
            onClick={handleSaveTime}
            className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-500 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {savingTime ? 'Saving…' : 'Save Changes'}
          </button>
        </div>
        {timeDirty ? <p className="text-xs text-amber-600">Unsaved changes</p> : null}
      </section>

      {!isAdmin ? (
        <section className="rounded-2xl bg-surface border border-border-subtle p-5 sm:p-6 shadow-sm space-y-4">
          <div>
            <h2 className="text-base font-bold text-text-primary">Default Units</h2>
            <p className="mt-1 text-xs text-text-muted">Weight and height units for your profile.</p>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs text-text-secondary">
            <div className="flex items-center gap-2">
              <span>Weight</span>
              {segmented(weightUnit, ['kg', 'lb'], setWeightUnit)}
            </div>
            <div className="flex items-center gap-2">
              <span>Height</span>
              {segmented(heightUnit, ['cm', 'ft'], setHeightUnit)}
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              disabled={savingUnits || !unitsDirty}
              onClick={handleSaveUnits}
              className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-500 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {savingUnits ? 'Saving…' : 'Save Changes'}
            </button>
          </div>
          {unitsDirty ? <p className="text-xs text-amber-600">Unsaved changes</p> : null}
        </section>
      ) : null}

      {!isAdmin ? (
        <section className="rounded-2xl bg-surface border border-border-subtle p-5 sm:p-6 shadow-sm space-y-3">
          <h2 className="text-base font-bold text-text-primary">Quick Start Guide</h2>
          <p className="mt-1 text-xs text-text-muted">Replay the onboarding walkthrough.</p>
          <button
            type="button"
            onClick={showGuideAgain}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border-default px-4 py-2 text-xs font-semibold text-text-secondary transition-colors hover:border-accent hover:text-accent"
          >
            Show Quick Start Guide again
          </button>
        </section>
      ) : null}
    </div>
  );
}
