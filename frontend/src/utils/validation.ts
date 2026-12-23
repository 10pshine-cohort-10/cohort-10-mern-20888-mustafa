export interface ValidationRuleResult {
  id: string;
  label: string;
  passed: boolean;
}

export type PasswordStrengthLevel = 'weak' | 'fair' | 'good' | 'strong';

export interface PasswordStrengthResult {
  score: number;
  level: PasswordStrengthLevel;
  label: string;
}

const USERNAME_PATTERN = /^[A-Za-z0-9_]+$/;

// Same rule as the old /^[^\s@]+@[^\s@]+\.[^\s@]+$/ pattern, checked step by step
// so it runs in linear time (no regex backtracking).
function isEmailShaped(value: string): boolean {
  if (/\s/.test(value)) {
    return false;
  }
  const at = value.indexOf('@');
  if (at <= 0 || at !== value.lastIndexOf('@')) {
    return false;
  }
  // the domain needs a dot that is neither its first nor its last character
  return value.slice(at + 2, -1).includes('.');
}

export function validateUsername(username: string): ValidationRuleResult[] {
  const trimmed = username.trim();
  return [
    {
      id: 'username-length',
      label: '3 to 30 characters',
      passed: trimmed.length >= 3 && trimmed.length <= 30,
    },
    {
      id: 'username-chars',
      label: 'Only letters, numbers, and underscores (_)',
      passed: trimmed.length > 0 && USERNAME_PATTERN.test(trimmed),
    },
  ];
}

export function validateEmail(email: string): ValidationRuleResult[] {
  const trimmed = email.trim().toLowerCase();
  return [
    {
      id: 'email-format',
      label: 'Enter a valid email address',
      passed: trimmed.length > 0 && isEmailShaped(trimmed),
    },
  ];
}

export function validatePassword(
  password: string,
  username: string,
  email: string,
): ValidationRuleResult[] {
  const lowerPassword = password.toLowerCase();
  const trimmedPassword = lowerPassword.trim();
  const trimmedUsername = username.trim().toLowerCase();
  const trimmedEmail = email.trim().toLowerCase();
  const emailName = trimmedEmail.split('@')[0] ?? '';

  // Only compare against fields that are filled in: an empty username or email
  // can't be part of the password, so it shouldn't mark this rule as failed.
  const notEqualToIdentity =
    (trimmedUsername.length === 0 || trimmedPassword !== trimmedUsername) &&
    (trimmedEmail.length === 0 || trimmedPassword !== trimmedEmail);
  const doesNotContainUsername =
    trimmedUsername.length === 0 || !lowerPassword.includes(trimmedUsername);
  const doesNotContainEmailName = emailName.length < 3 || !lowerPassword.includes(emailName);

  return [
    {
      id: 'password-length',
      label: '10 to 128 characters',
      passed: password.length >= 10 && password.length <= 128,
    },
    {
      id: 'password-lower',
      label: 'At least one lowercase letter (a-z)',
      passed: /[a-z]/.test(password),
    },
    {
      id: 'password-upper',
      label: 'At least one uppercase letter (A-Z)',
      passed: /[A-Z]/.test(password),
    },
    {
      id: 'password-number',
      label: 'At least one number (0-9)',
      passed: /[0-9]/.test(password),
    },
    {
      id: 'password-symbol',
      label: 'At least one symbol (e.g. !@#$%)',
      passed: /[^A-Za-z0-9]/.test(password),
    },
    {
      id: 'password-identity',
      label: 'Must not be the same as or contain your username or email',
      passed:
        password.length > 0 &&
        notEqualToIdentity &&
        doesNotContainUsername &&
        doesNotContainEmailName,
    },
  ];
}

export function validateConfirmPassword(
  password: string,
  confirmPassword: string,
): ValidationRuleResult[] {
  return [
    {
      id: 'confirm-match',
      label: confirmPassword.length === 0 ? 'Must match password' : 'Passwords match',
      passed: confirmPassword.length > 0 && password === confirmPassword,
    },
  ];
}

export function getPasswordStrength(password: string): PasswordStrengthResult {
  if (password.length === 0) {
    return { score: 0, level: 'weak', label: 'Not set yet' };
  }

  let checks = 0;
  if (password.length >= 10) checks += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) checks += 1;
  if (/[0-9]/.test(password)) checks += 1;
  if (/[^A-Za-z0-9]/.test(password)) checks += 1;
  if (password.length >= 14) checks += 1;

  if (checks <= 1) {
    return { score: 1, level: 'weak', label: 'Weak' };
  }
  if (checks === 2) {
    return { score: 2, level: 'fair', label: 'Fair' };
  }
  if (checks === 3 || checks === 4) {
    return { score: 3, level: 'good', label: 'Good' };
  }
  return { score: 4, level: 'strong', label: 'Strong' };
}

export function areAllRulesPassed(rules: ValidationRuleResult[]): boolean {
  return rules.every((rule) => rule.passed);
}

export function validateLoginFields(email: string, password: string): boolean {
  return email.trim().length > 0 && password.length > 0;
}
