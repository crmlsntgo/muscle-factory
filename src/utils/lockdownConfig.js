const sanitizeUnlockPath = (value) => {
  if (typeof value !== 'string') return '';

  const trimmed = value.trim();
  if (!trimmed) return '';

  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
};

export const LOCKDOWN_UNLOCK_PATH =
  sanitizeUnlockPath(import.meta.env.VITE_LOCKDOWN_UNLOCK_PATH) || '/unlock-control';
