import { useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Lock, Unlock, Eye, EyeOff } from 'lucide-react';
import { useLockdown } from '../../context/useLockdown';
import { OBSERVABILITY_SETTINGS } from '../../utils/observabilitySettings';

export default function GymOpsTab() {
  const {
    lockdownActive,
    activateLockdown,
    deactivateLockdown,
    verifyLockdownPin,
  } = useLockdown();
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [activating, setActivating] = useState(false);
  const [deactivating, setDeactivating] = useState(false);
  const [checkPin, setCheckPin] = useState('');
  const [checkResult, setCheckResult] = useState(null);

  const handleActivate = () => {
    if (activating) return;
    if (!/^\d{6}$/.test(pin)) {
      toast.error('Manager PIN must be exactly 6 digits.');
      return;
    }
    setActivating(true);
    try {
      const ok = activateLockdown(pin);
      if (ok) {
        toast.success('Lockdown activated with a 6-digit Manager PIN.');
      } else {
        toast.error('Could not activate lockdown.');
      }
    } catch {
      toast.error('Could not activate lockdown.');
    } finally {
      setActivating(false);
    }
  };

  const handleDeactivate = () => {
    if (deactivating) return;
    setDeactivating(true);
    try {
      deactivateLockdown();
      toast.success('Lockdown deactivated.');
    } catch {
      toast.error('Could not deactivate lockdown.');
    } finally {
      setDeactivating(false);
    }
  };

  const handleVerifyDemo = () => {
    const ok = verifyLockdownPin(checkPin);
    setCheckResult(ok ? 'PIN accepted' : 'PIN rejected');
  };

  const storedPinExists = (() => {
    try {
      const raw = localStorage.getItem('mf_lockdown_pin');
      return typeof raw === 'string' && /^\d{6}$/.test(raw);
    } catch {
      return false;
    }
  })();

  return (
    <div className="space-y-6">
      <section className="rounded-2xl bg-surface border border-border-subtle p-5 sm:p-6 shadow-sm space-y-4">
        <div>
          <h2 className="text-base font-bold text-text-primary">Lockdown & Manager PIN</h2>
          <p className="mt-1 text-xs text-text-muted">
            Terminal lockdown is stored locally in this browser (localStorage keys{' '}
            <code className="rounded bg-surface-muted px-1">mf_lockdown_active</code>,{' '}
            <code className="rounded bg-surface-muted px-1">mf_lockdown_pin</code>) — it is not cloud-synced.
          </p>
        </div>
        <div className="rounded-xl border border-border-subtle bg-surface-muted/50 px-3 py-2.5 text-xs">
          <div className="flex items-center gap-2">
            {lockdownActive ? <Lock size={14} className="text-red-600 shrink-0" aria-hidden="true" /> : <Unlock size={14} className="text-emerald-600 shrink-0" aria-hidden="true" />}
            <span className="font-semibold text-text-primary">Status: {lockdownActive ? 'Active' : 'Unlocked'}</span>
          </div>
          <p className="mt-1 text-text-muted tabular-nums">
            Manager PIN on file: {storedPinExists ? '6-digit PIN set (local)' : 'none'}
          </p>
        </div>
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <input
                type={showPin ? 'text' : 'password'}
                placeholder="6-digit Manager PIN"
                maxLength={6}
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                className="w-40 rounded-lg border border-border-default bg-surface px-3 py-2 text-xs font-medium text-text-primary focus:outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/15"
              />
              <button type="button" aria-label={showPin ? 'Hide PIN' : 'Show PIN'} onClick={() => setShowPin((p) => !p)} className="absolute right-2 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-primary">
                {showPin ? <EyeOff size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />}
              </button>
            </div>
            <button type="button" disabled={activating || lockdownActive} onClick={handleActivate} className="rounded-lg border border-red-500/30 px-3 py-2 text-xs font-semibold text-red-600 transition-colors hover:bg-[rgba(239,68,68,0.08)] disabled:opacity-50">
              Activate Lockdown
            </button>
            <button type="button" disabled={deactivating || !lockdownActive} onClick={handleDeactivate} className="rounded-lg border border-border-default px-3 py-2 text-xs font-semibold text-text-secondary transition-colors hover:border-accent hover:text-accent disabled:opacity-50">
              Deactivate Lockdown
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input
              type="password"
              placeholder="Verify PIN (6 digits)"
              maxLength={6}
              value={checkPin}
              onChange={(e) => setCheckPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
              className="w-40 rounded-lg border border-border-default bg-surface px-3 py-2 text-xs font-medium text-text-primary focus:outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/15"
            />
            <button type="button" onClick={handleVerifyDemo} className="rounded-lg border border-border-default px-3 py-2 text-xs font-semibold text-text-secondary transition-colors hover:border-accent hover:text-accent">
              Check PIN
            </button>
            {checkResult ? <span className="tabular-nums text-text-muted">{checkResult}</span> : null}
          </div>
        </div>
      </section>

      <section className="rounded-2xl bg-surface border border-border-subtle p-5 sm:p-6 shadow-sm space-y-3">
        <div>
          <h2 className="text-base font-bold text-text-primary">System Policy</h2>
          <p className="mt-1 text-xs text-text-muted">Read-only operational defaults.</p>
        </div>
        <div className="space-y-2 text-xs">
          <div className="flex items-start justify-between gap-3">
            <span className="text-text-muted">Timezone</span>
            <span className="font-medium text-text-primary text-right">Asia/Manila — locked to server rules</span>
          </div>
          <div className="flex items-start justify-between gap-3">
            <span className="text-text-muted">Hard deletes</span>
            <span className="font-medium text-text-primary text-right flex items-center gap-1.5">
              Disabled — soft-void only
              <Link to="/gym-logs?tab=audit" className="text-accent hover:underline">Audit Log</Link>
            </span>
          </div>
        </div>
        <div className="space-y-2 text-xs">
          <p className="text-[11px] uppercase tracking-[0.14em] text-text-muted">Observability thresholds (read-only code defaults)</p>
          {Object.entries(OBSERVABILITY_SETTINGS).map(([key, value]) => (
            <div key={key} className="flex items-start justify-between gap-3">
              <span className="text-text-muted tabular-nums">{key}</span>
              <span className="font-medium text-text-primary tabular-nums">{String(value)}</span>
            </div>
          ))}
          <p className="text-[11px] text-text-muted">These are code defaults unless stored in Firestore; nothing is cloud-synced yet.</p>
        </div>
      </section>
    </div>
  );
}
