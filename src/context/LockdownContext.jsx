import { useState } from 'react';
import { LockdownContext } from './lockdownContextValue';
import {
  UNLOCK_PATH_PREFIX,
  generateUnlockToken,
  isValidUnlockTokenFormat,
} from '../utils/lockdownConfig';

const LOCKDOWN_ACTIVE_KEY = 'mf_lockdown_active';
const LOCKDOWN_PIN_KEY = 'mf_lockdown_pin';
const LOCKDOWN_UNLOCK_TOKEN_KEY = 'mf_lockdown_unlock_token';

const persistUnlockToken = (token) => {
  try {
    if (token) {
      localStorage.setItem(LOCKDOWN_UNLOCK_TOKEN_KEY, token);
    } else {
      localStorage.removeItem(LOCKDOWN_UNLOCK_TOKEN_KEY);
    }
  } catch {
    // Ignore storage errors.
  }
};

const getInitialState = () => {
  if (typeof window === 'undefined') {
    return { active: false, pin: '', token: '' };
  }

  const active = localStorage.getItem(LOCKDOWN_ACTIVE_KEY) === 'true';
  const pin = localStorage.getItem(LOCKDOWN_PIN_KEY) || '';

  if (!/^\d{6}$/.test(pin)) {
    localStorage.removeItem(LOCKDOWN_ACTIVE_KEY);
    localStorage.removeItem(LOCKDOWN_PIN_KEY);
    const token = generateUnlockToken();
    if (token) persistUnlockToken(token);
    return { active: false, pin: '', token };
  }

  let token = localStorage.getItem(LOCKDOWN_UNLOCK_TOKEN_KEY) || '';
  if (!isValidUnlockTokenFormat(token)) {
    token = generateUnlockToken();
    if (token) persistUnlockToken(token);
  }

  return { active, pin, token };
};

const constantTimeEqual = (left, right) => {
  if (typeof left !== 'string' || typeof right !== 'string') return false;
  let diff = left.length ^ right.length;
  const maxLength = Math.max(left.length, right.length);
  for (let i = 0; i < maxLength; i += 1) {
    diff |= (left.charCodeAt(i) || 0) ^ (right.charCodeAt(i) || 0);
  }
  return diff === 0;
};

export function LockdownProvider({ children }) {
  const [initial] = useState(() => getInitialState());
  const [lockdownActive, setLockdownActive] = useState(initial.active);
  const [lockdownPin, setLockdownPin] = useState(initial.pin);
  const [unlockToken, setUnlockToken] = useState(initial.token);

  const unlockPath = unlockToken ? `${UNLOCK_PATH_PREFIX}${unlockToken}` : '';

  const activateLockdown = (pin, explicitToken = null) => {
    if (!/^\d{6}$/.test(pin)) return false;

    const nextToken = isValidUnlockTokenFormat(explicitToken)
      ? explicitToken
      : generateUnlockToken();
    if (!nextToken) return false;

    setLockdownPin(pin);
    setUnlockToken(nextToken);
    setLockdownActive(true);
    localStorage.setItem(LOCKDOWN_PIN_KEY, pin);
    localStorage.setItem(LOCKDOWN_ACTIVE_KEY, 'true');
    persistUnlockToken(nextToken);
    return true;
  };

  const deactivateLockdown = () => {
    setLockdownActive(false);
    setLockdownPin('');
    localStorage.removeItem(LOCKDOWN_ACTIVE_KEY);
    localStorage.removeItem(LOCKDOWN_PIN_KEY);

    const nextToken = generateUnlockToken();
    setUnlockToken(nextToken);
    persistUnlockToken(nextToken);
  };

  const unlockWithPin = (pin) => {
    if (!/^\d{6}$/.test(pin)) return false;
    if (pin !== lockdownPin) return false;

    deactivateLockdown();
    return true;
  };

  const verifyLockdownPin = (pin) => {
    if (!lockdownActive) return false;
    if (typeof pin !== 'string' || !/^\d{6}$/.test(pin)) return false;
    return pin === lockdownPin;
  };

  const isValidUnlockToken = (candidateToken) => {
    if (!lockdownActive || !unlockToken) return false;
    if (!isValidUnlockTokenFormat(candidateToken)) return false;
    return constantTimeEqual(candidateToken, unlockToken);
  };

  const rotateUnlockToken = () => {
    if (lockdownActive) return '';
    const nextToken = generateUnlockToken();
    if (!nextToken) return '';
    setUnlockToken(nextToken);
    persistUnlockToken(nextToken);
    return nextToken;
  };

  const value = {
    lockdownActive,
    unlockPath,
    activateLockdown,
    deactivateLockdown,
    unlockWithPin,
    verifyLockdownPin,
    isValidUnlockToken,
    rotateUnlockToken,
  };

  return <LockdownContext.Provider value={value}>{children}</LockdownContext.Provider>;
}
