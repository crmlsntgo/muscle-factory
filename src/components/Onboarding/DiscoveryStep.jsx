import { forwardRef, useImperativeHandle, useState } from 'react';
import { Building2, Music2, Search, Share2, Users, UserPlus, Wand2 } from 'lucide-react';

const DISCOVERY_OPTIONS = [
  { value: 'walk_in', label: 'Walk-in / Nearby Gym', icon: Building2 },
  { value: 'social_media', label: 'Facebook / Instagram', icon: Share2 },
  { value: 'tiktok', label: 'TikTok', icon: Music2 },
  { value: 'friend', label: 'Friend or Gym Buddy', icon: Users },
  { value: 'google', label: 'Google Search / Maps', icon: Search },
  { value: 'coach', label: 'Coach / Trainer', icon: UserPlus },
  { value: 'other', label: 'Other', icon: Wand2 },
];

function DiscoveryStep({ value, onChange, onNext }, ref) {
  const [otherText, setOtherText] = useState('');
  const [error, setError] = useState('');

  const handleSelect = (next) => {
    onChange({ referralSource: next, referralOther: next === 'other' ? otherText : '' });
  };

  const handleNext = () => {
    if (!value?.referralSource) {
      setError('Pick where you heard about Muscle Factory to continue.');
      return;
    }
    const source = value.referralSource;
    const other = source === 'other' ? otherText : '';
    onNext({ referralSource: source, referralOther: other });
  };

  useImperativeHandle(ref, () => ({ next: handleNext }));

  return (
    <div className="flex flex-1 flex-col justify-center space-y-8">
      <div className="space-y-2">
        <h1 className="text-2xl font-bold text-white sm:text-3xl">Where did you find us?</h1>
        <p className="text-zinc-300">Help us understand how new members discover Muscle Factory.</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
        {DISCOVERY_OPTIONS.map((option) => {
          const Icon = option.icon;
          const selected = value?.referralSource === option.value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={selected}
              onClick={() => handleSelect(option.value)}
              className={`flex items-center gap-3 rounded-xl border p-4 text-left transition-colors ${
                selected
                  ? 'border-red-500 bg-red-500/10 ring-1 ring-red-500/40 text-white'
                  : 'border-white/10 bg-white/[0.03] text-zinc-200 hover:bg-white/[0.06] hover:text-white'
              }`}
            >
              <Icon size={18} className="shrink-0" aria-hidden="true" />
              <span className="text-sm font-medium">{option.label}</span>
            </button>
          );
        })}
      </div>

      {value?.referralSource === 'other' ? (
        <div className="space-y-1.5">
          <label htmlFor="onboarding-referral-other" className="text-xs text-zinc-300">
            Tell us where you heard about Muscle Factory
          </label>
          <input
            id="onboarding-referral-other"
            type="text"
            maxLength={100}
            value={otherText}
            onChange={(e) => {
              const next = e.target.value.slice(0, 100);
              setOtherText(next);
              onChange({ referralSource: 'other', referralOther: next });
            }}
            placeholder="e.g. a poster near the gym"
            className="w-full max-w-md rounded-xl bg-[#0c0f15] border border-white/15 px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:border-red-500 focus:ring-2 focus:ring-red-500/25 focus:outline-none"
          />
        </div>
      ) : null}

      {error ? <p role="alert" className="text-sm text-red-400">{error}</p> : null}
    </div>
  );
}

export default forwardRef(DiscoveryStep);
