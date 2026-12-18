const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export const parseMembershipDate = (value) => {
  if (typeof value !== 'string' || !DATE_PATTERN.test(value)) return null;

  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return null;
  const [year, month, day] = value.split('-').map(Number);
  if (date.getFullYear() !== year || date.getMonth() + 1 !== month || date.getDate() !== day) return null;
  return date;
};

export const validateMembershipDates = (startDate, expirationDate) => {
  const start = parseMembershipDate(startDate);
  const expiration = parseMembershipDate(expirationDate);

  if (!start || !expiration) {
    return { valid: false, error: 'Enter valid starting and expiration dates.' };
  }

  if (expiration < start) {
    return { valid: false, error: 'Expiration date cannot be earlier than the starting date.' };
  }

  return { valid: true, start, expiration };
};

export const isMembershipVoided = (record) => record?.status === 'void';

export const isMembershipActiveOn = (record, date = new Date()) => {
  if (!record || isMembershipVoided(record)) return false;

  const start = parseMembershipDate(record.startDate);
  const expiration = parseMembershipDate(record.expirationDate);
  if (!start || !expiration) return false;

  const current = new Date(date);
  current.setHours(0, 0, 0, 0);
  return current >= start && current <= expiration;
};

export const isMembershipExpired = (record, date = new Date()) => {
  if (!record || isMembershipVoided(record)) return false;

  const expiration = parseMembershipDate(record.expirationDate);
  if (!expiration) return false;

  const current = new Date(date);
  current.setHours(0, 0, 0, 0);
  return current > expiration;
};

export const periodsOverlap = (firstStart, firstEnd, secondStart, secondEnd) => {
  const first = validateMembershipDates(firstStart, firstEnd);
  const second = validateMembershipDates(secondStart, secondEnd);
  if (!first.valid || !second.valid) return false;
  return first.start <= second.expiration && second.start <= first.expiration;
};

export const hasOverlappingMembership = (records, candidate, excludedId = null) => {
  if (!candidate?.clientId || isMembershipVoided(candidate)) return false;

  return records.some(
    (record) =>
      record.id !== excludedId &&
      record.clientId === candidate.clientId &&
      !isMembershipVoided(record) &&
      periodsOverlap(
        record.startDate,
        record.expirationDate,
        candidate.startDate,
        candidate.expirationDate
      )
  );
};

const formatMembershipDate = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const addDays = (date, days) => {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
};

export const calculateRenewalPeriod = (record, today = new Date()) => {
  const dates = validateMembershipDates(record?.startDate, record?.expirationDate);
  if (!dates.valid) return { valid: false, error: dates.error };

  const current = new Date(today);
  current.setHours(0, 0, 0, 0);
  const start = current <= dates.expiration ? addDays(dates.expiration, 1) : current;
  const durationDays = Math.max(
    1,
    Math.round((dates.expiration.getTime() - dates.start.getTime()) / 86400000) + 1
  );
  const expiration = addDays(start, durationDays - 1);

  return {
    valid: true,
    startDate: formatMembershipDate(start),
    expirationDate: formatMembershipDate(expiration),
  };
};

export const evaluateMembershipEligibility = (
  records,
  { subscriptionType, date } = {}
) => {
  if (String(subscriptionType || '').toLowerCase() === 'daily pass') {
    return {
      eligible: true,
      reason: 'daily-pass',
      validMemberships: [],
      overlapping: false,
    };
  }

  const validMemberships = records.filter(
    (record) =>
      record?.clientId &&
      isMembershipActiveOn(record, parseMembershipDate(date))
  );
  return {
    eligible: validMemberships.length > 0,
    reason: validMemberships.length > 0 ? 'active-membership' : 'no-active-membership',
    validMemberships,
    overlapping: validMemberships.length > 1,
  };
};

export const hasValidMembershipOverride = (override, reason) =>
  !override || (typeof reason === 'string' && reason.trim().length > 0);

export const isMembershipExpiringSoon = (record, date = new Date(), days = 3) => {
  if (isMembershipVoided(record) || !record?.clientId) return false;
  const expiration = parseMembershipDate(record.expirationDate);
  const current = new Date(date);
  current.setHours(0, 0, 0, 0);
  if (!expiration || !parseMembershipDate(record.startDate)) return false;
  const daysUntil = Math.ceil((expiration.getTime() - current.getTime()) / 86400000);
  return isMembershipActiveOn(record, current) && daysUntil >= 0 && daysUntil <= days;
};
