import { useState } from 'react';
import { LockdownContext } from './lockdownContextValue';

const LOCKDOWN_ACTIVE_KEY = 'mf_lockdown_active';
const LOCKDOWN_PIN_KEY = 'mf_lockdown_pin';

const getInitialState = () => {
  if (typeof window === 'undefined') {
    return { active: false, pin: '' };
  }

  const active = localStorage.getItem(LOCKDOWN_ACTIVE_KEY) === 'true';
  const pin = localStorage.getItem(LOCKDOWN_PIN_KEY) || '';

  if (!/^\d{6}$/.test(pin)) {
    localStorage.removeItem(LOCKDOWN_ACTIVE_KEY);
    localStorage.removeItem(LOCKDOWN_PIN_KEY);
    return { active: false, pin: '' };
  }

  return { active, pin };
};

export function LockdownProvider({ children }) {
  const initial = getInitialState();
  const [lockdownActive, setLockdownActive] = useState(initial.active);
  const [lockdownPin, setLockdownPin] = useState(initial.pin);

  const activateLockdown = (pin) => {
    if (!/^\d{6}$/.test(pin)) return false;

    setLockdownPin(pin);
    setLockdownActive(true);
    localStorage.setItem(LOCKDOWN_PIN_KEY, pin);
    localStorage.setItem(LOCKDOWN_ACTIVE_KEY, 'true');
    return true;
  };

  const deactivateLockdown = () => {
    setLockdownActive(false);
    setLockdownPin('');
    localStorage.removeItem(LOCKDOWN_ACTIVE_KEY);
    localStorage.removeItem(LOCKDOWN_PIN_KEY);
  };

  const unlockWithPin = (pin) => {
    if (!/^\d{6}$/.test(pin)) return false;
    if (pin !== lockdownPin) return false;

    deactivateLockdown();
    return true;
  };

  const value = {
    lockdownActive,
    activateLockdown,
    deactivateLockdown,
    unlockWithPin,
  };

  return <LockdownContext.Provider value={value}>{children}</LockdownContext.Provider>;
}
