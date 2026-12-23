import { getSafeRedirectTarget } from '../src/utils/redirect';
import {
  areAllRulesPassed,
  getPasswordStrength,
  validateConfirmPassword,
  validateEmail,
  validateLoginFields,
  validatePassword,
  validateUsername,
} from '../src/utils/validation';

describe('validation and redirect utilities', () => {
  it('validates usernames and emails according to schema rules', () => {
    expect(areAllRulesPassed(validateUsername('ab'))).toBe(false);
    expect(areAllRulesPassed(validateUsername('bad-name!'))).toBe(false);
    expect(areAllRulesPassed(validateUsername('valid_user_1'))).toBe(true);

    expect(areAllRulesPassed(validateEmail('not-an-email'))).toBe(false);
    expect(areAllRulesPassed(validateEmail('User@Example.com'))).toBe(true);
    expect(areAllRulesPassed(validateEmail('a b@example.com'))).toBe(false);
    expect(areAllRulesPassed(validateEmail('a@@example.com'))).toBe(false);
    expect(areAllRulesPassed(validateEmail('@example.com'))).toBe(false);
    expect(areAllRulesPassed(validateEmail('user@example'))).toBe(false);
    expect(areAllRulesPassed(validateEmail('user@.com'))).toBe(false);
    expect(areAllRulesPassed(validateEmail('user@mail.example.co'))).toBe(true);
    expect(validateLoginFields(' ', 'secret')).toBe(false);
    expect(validateLoginFields('user@example.com', 'secret')).toBe(true);
  });

  it('enforces password complexity, identity exclusion, and strength scoring', () => {
    expect(getPasswordStrength('')).toEqual({ score: 0, level: 'weak', label: 'Not set yet' });
    expect(getPasswordStrength('StrongPass!1234').level).toBe('strong');

    const leakedIdentity = validatePassword('Strong_user1!', 'strong_user', 'a@b.com');
    expect(areAllRulesPassed(leakedIdentity)).toBe(false);

    const valid = validatePassword('ComplexPass!99', 'journal_user', 'writer@example.com');
    expect(areAllRulesPassed(valid)).toBe(true);

    // an empty username or email does not fail the identity rule on its own
    const identityRule = (password: string, username: string, email: string) =>
      validatePassword(password, username, email).find((r) => r.id === 'password-identity')?.passed;
    expect(identityRule('Hazard@642', '', '12@gmail.com')).toBe(true);
    expect(identityRule('Hazard@642', 'mustafa', '')).toBe(true);
    expect(identityRule('Hazard@642', '', '')).toBe(true);
    expect(identityRule('', '', '')).toBe(false);
    // ...but it still fails once the password contains or equals a filled-in field
    expect(identityRule('Hazard@642', 'hazard', '')).toBe(false);
    expect(identityRule('writer@example.com', '', 'writer@example.com')).toBe(false);
    expect(identityRule('MyWriter!2026', '', 'writer@example.com')).toBe(false);

    expect(validateConfirmPassword('abc', '')[0]?.label).toBe('Must match password');
    expect(areAllRulesPassed(validateConfirmPassword('ComplexPass!99', 'ComplexPass!99'))).toBe(
      true,
    );
  });

  it('allows only safe internal redirect paths in getSafeRedirectTarget', () => {
    expect(getSafeRedirectTarget({ from: { pathname: '/notes', search: '?test=1' } })).toBe(
      '/notes?test=1',
    );
    expect(getSafeRedirectTarget({ from: { pathname: '//evil.com' } })).toBe('/notes');
    expect(getSafeRedirectTarget({ from: { pathname: '/\\evil.com' } })).toBe('/notes');
    expect(getSafeRedirectTarget({ from: { pathname: 'https://evil.com' } })).toBe('/notes');
    expect(getSafeRedirectTarget(null)).toBe('/notes');
  });
});
