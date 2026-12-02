/**
 * Shared client & server validation + password strength engine.
 * Single source of truth for registration, login, OTP, password reset, and profile forms.
 */

const COMMON_WEAK_PASSWORDS = new Set([
  '12345678',
  '123456789',
  '1234567890',
  'password',
  'password1',
  'password123',
  'qwerty123',
  'qwertyuiop',
  'iloveyou',
  'admin123',
  'welcome123',
  'letmein123',
  'abc12345',
  'abcd1234',
  'deendrip',
  'deendrip1',
  'deendrip123',
  'nigeria123',
  'lagos123',
  '00000000',
  '11111111',
]);

export interface PasswordChecks {
  minLength: boolean;
  hasLowerAndUpper: boolean;
  hasNumber: boolean;
  hasSpecialOrLong: boolean;
  notCommon: boolean;
}

export interface PasswordStrengthResult {
  score: 0 | 1 | 2 | 3 | 4;
  label: 'Too weak' | 'Weak' | 'Fair' | 'Good' | 'Strong';
  isValid: boolean;
  checks: PasswordChecks;
  feedback?: string;
}

export function evaluatePasswordStrength(password: string): PasswordStrengthResult {
  const raw = String(password || '');
  const lower = raw.toLowerCase().trim();

  const minLength = raw.length >= 8 && raw.length <= 128;
  const hasLowerAndUpper = /[a-z]/.test(raw) && /[A-Z]/.test(raw);
  const hasNumber = /\d/.test(raw);
  const hasSpecialOrLong = /[^A-Za-z0-9]/.test(raw) || raw.length >= 12;
  const notCommon =
    raw.length > 0 &&
    !COMMON_WEAK_PASSWORDS.has(lower) &&
    !/^(.)\1{5,}$/.test(raw); // block repeated single characters like 'aaaaaaaa'

  const checks: PasswordChecks = {
    minLength,
    hasLowerAndUpper,
    hasNumber,
    hasSpecialOrLong,
    notCommon,
  };

  if (!raw) {
    return {
      score: 0,
      label: 'Too weak',
      isValid: false,
      checks,
      feedback: 'Password is required.',
    };
  }

  if (!notCommon) {
    return {
      score: 1,
      label: 'Weak',
      isValid: false,
      checks,
      feedback: 'This password is too common or easy to guess. Choose a unique password.',
    };
  }

  let points = 0;
  if (minLength) points += 1;
  if (hasLowerAndUpper) points += 1;
  if (hasNumber) points += 1;
  if (hasSpecialOrLong) points += 1;

  const score = Math.min(4, points) as 0 | 1 | 2 | 3 | 4;
  const labels: Record<0 | 1 | 2 | 3 | 4, PasswordStrengthResult['label']> = {
    0: 'Too weak',
    1: 'Weak',
    2: 'Fair',
    3: 'Good',
    4: 'Strong',
  };

  // Require at least 8 chars, letters + numbers (or uppercase+lowercase), not common, and >= 3 checks met
  const hasLetters = /[A-Za-z]/.test(raw);
  const isValid = minLength && hasLetters && hasNumber && notCommon && score >= 3;

  let feedback: string | undefined;
  if (!minLength) {
    feedback = raw.length > 128 ? 'Password cannot exceed 128 characters.' : 'Use at least 8 characters.';
  } else if (!hasLetters || !hasNumber) {
    feedback = 'Include both letters and at least one number.';
  } else if (score < 3) {
    feedback = 'Add an uppercase letter, symbol, or make it 12+ characters.';
  }

  return {
    score,
    label: labels[score],
    isValid,
    checks,
    feedback,
  };
}

export function normalizeEmailInput(email: unknown): string {
  if (typeof email !== 'string') return '';
  return email.trim().toLowerCase();
}

export function isValidEmailAddress(email: string): boolean {
  const clean = normalizeEmailInput(email);
  if (!clean || clean.length > 254) return false;
  return /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i.test(
    clean
  );
}

export function validateUsernameInput(username: string): { valid: boolean; normalized: string; error?: string } {
  const normalized = String(username || '').trim().toLowerCase();
  if (!normalized) {
    return { valid: false, normalized: '', error: 'Username is required.' };
  }
  if (normalized.length < 3 || normalized.length > 30) {
    return { valid: false, normalized, error: 'Username must be between 3 and 30 characters.' };
  }
  if (!/^[a-z0-9][a-z0-9_-]*$/.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'Use only letters, numbers, underscores (_), or hyphens (-).',
    };
  }
  return { valid: true, normalized };
}

export function validatePhoneInput(phone: string): { valid: boolean; normalized: string; error?: string } {
  const raw = String(phone || '').trim();
  if (!raw) {
    return { valid: false, normalized: '', error: 'Phone / WhatsApp number is required.' };
  }
  const compact = raw.replace(/[\s()-]/g, '');
  const digitsOnly = compact.replace(/^\+/, '');
  if (!/^\d{10,15}$/.test(digitsOnly)) {
    return {
      valid: false,
      normalized: raw,
      error: 'Enter a valid 10–15 digit phone number (e.g. 0803... or +234...).',
    };
  }
  return { valid: true, normalized: compact };
}

export function validateOtpCodeInput(code: string): boolean {
  return /^\d{6}$/.test(String(code || '').trim());
}
