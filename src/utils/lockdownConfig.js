export const UNLOCK_PATH_PREFIX = '/unlock-control/';
export const UNLOCK_ROUTE_PATTERN = '/unlock-control/:token';
export const UNLOCK_TOKEN_LENGTH = 12;

const UNLOCK_TOKEN_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

export const generateUnlockToken = (length = UNLOCK_TOKEN_LENGTH) => {
  const size =
    Number.isInteger(length) && length > 0 ? length : UNLOCK_TOKEN_LENGTH;

  if (typeof window === 'undefined' || !window.crypto?.getRandomValues) {
    return '';
  }

  const alphabetLength = UNLOCK_TOKEN_ALPHABET.length;
  const limit = 256 - (256 % alphabetLength);
  const output = [];
  const buffer = new Uint8Array(size * 2);

  while (output.length < size) {
    window.crypto.getRandomValues(buffer);
    for (let i = 0; i < buffer.length && output.length < size; i += 1) {
      const byte = buffer[i];
      if (byte < limit) {
        output.push(UNLOCK_TOKEN_ALPHABET[byte % alphabetLength]);
      }
    }
  }

  return output.join('');
};

export const isValidUnlockTokenFormat = (token, length = UNLOCK_TOKEN_LENGTH) => {
  if (typeof token !== 'string' || token.length !== length) return false;
  for (let i = 0; i < token.length; i += 1) {
    if (!UNLOCK_TOKEN_ALPHABET.includes(token[i])) return false;
  }
  return true;
};
