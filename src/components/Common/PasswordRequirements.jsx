import { useMemo } from 'react';
import { Check, Circle } from 'lucide-react';
import { evaluatePassword } from '../../utils/validators';

const STRENGTH_LABELS = {
  weak: 'Weak',
  fair: 'Fair',
  good: 'Good',
  strong: 'Strong',
};

const STRENGTH_COLORS = {
  weak: 'bg-red-500',
  fair: 'bg-amber-500',
  good: 'bg-emerald-500',
  strong: 'bg-emerald-500',
};

export default function PasswordRequirements({ password = '', visible = true, idPrefix = 'pw', className = '', variant = 'auto' }) {
  const result = useMemo(() => evaluatePassword(password), [password]);
  const dark = variant === 'dark';

  if (!visible) return null;

  const fillCount =
    result.strength === 'weak' ? 1 : result.strength === 'fair' ? 2 : result.strength === 'good' ? 3 : result.strength === 'strong' ? 4 : 0;
  const strengthLabel =
    result.strength === 'empty' ? '' : STRENGTH_LABELS[result.strength] || '';
  const labelColor = dark
    ? result.strength === 'empty'
      ? 'text-zinc-400'
      : result.strength === 'weak'
        ? 'text-red-400'
        : result.strength === 'fair'
          ? 'text-amber-400'
          : 'text-emerald-400'
    : result.strength === 'empty'
      ? 'text-text-muted'
      : result.strength === 'weak'
        ? 'text-red-500'
        : result.strength === 'fair'
          ? 'text-amber-500'
          : 'text-emerald-500';
  const activeBarColor = dark
    ? result.strength === 'weak'
      ? 'bg-red-500'
      : result.strength === 'fair'
        ? 'bg-amber-400'
        : result.strength === 'good'
          ? 'bg-emerald-400'
          : 'bg-emerald-500'
    : STRENGTH_COLORS[result.strength === 'empty' ? 'weak' : result.strength];

  return (
    <div className={`rounded-xl border ${dark ? 'border-white/10 bg-[#12161f]' : 'border-border-subtle bg-surface-muted/40'} p-3 text-xs ${className}`}>
      <div className="flex items-center gap-2">
        <div className="flex h-1.5 flex-1 gap-1">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className={`h-full flex-1 rounded-full ${i < fillCount ? activeBarColor : dark ? 'bg-white/15' : 'bg-surface-muted'}`}
            />
          ))}
        </div>
        <span aria-live="polite" className={`shrink-0 text-[11px] font-semibold tabular-nums ${labelColor}`}>
          {result.strength === 'empty' ? 'Password strength' : strengthLabel}
        </span>
      </div>
      <ul className="mt-2 grid gap-x-4 gap-y-1 sm:grid-cols-2">
        {result.checks.map((check) => (
          <li id={`${idPrefix}-rule-${check.id}`} key={check.id} className="flex items-start gap-1.5 min-w-0">
            {check.passed ? (
              <Check size={13} className={`shrink-0 mt-0.5 ${dark ? 'text-emerald-400' : 'text-emerald-500'}`} aria-hidden="true" />
            ) : (
              <Circle size={13} className={`shrink-0 mt-0.5 ${dark ? 'text-zinc-500' : 'text-text-muted'}`} aria-hidden="true" />
            )}
            <span className={`break-words ${check.passed ? (dark ? 'text-zinc-100' : 'text-text-primary') : dark ? 'text-zinc-400' : 'text-text-secondary'}`}>
              {check.label}
            </span>
          </li>
        ))}
      </ul>
      <p className={`mt-2 text-[11px] ${dark ? 'text-zinc-400' : 'text-text-muted'}`}>Spaces are allowed for passphrases.</p>
    </div>
  );
}
