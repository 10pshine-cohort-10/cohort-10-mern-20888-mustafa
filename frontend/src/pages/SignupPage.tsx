import { useMemo, useRef, useState, type FormEvent, type ReactElement } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/useAuth';
import { ApiError } from '../services/api';
import {
  areAllRulesPassed,
  getPasswordStrength,
  validateConfirmPassword,
  validateEmail,
  validatePassword,
  validateUsername,
  type ValidationRuleResult,
} from '../utils/validation';

interface RuleChecklistProps {
  id: string;
  touched: boolean;
  rules: ValidationRuleResult[];
  columns?: 1 | 2;
}

function RuleChecklist({ id, touched, rules, columns = 1 }: RuleChecklistProps): ReactElement {
  return (
    <ul
      id={id}
      className={columns === 2 ? 'validation-list validation-list--two-col' : 'validation-list'}
      aria-live="polite"
    >
      {rules.map((rule) => {
        const stateClass = rule.passed
          ? 'validation-item--pass'
          : touched
            ? 'validation-item--fail'
            : 'validation-item--neutral';
        const icon = rule.passed ? '✓' : touched ? '✕' : '•';
        return (
          <li key={rule.id} className={`validation-item ${stateClass}`}>
            <span className="validation-icon" aria-hidden="true">
              {icon}
            </span>
            <span className="sr-only">{rule.passed ? 'Met: ' : 'Not met: '}</span>
            <span>{rule.label}</span>
          </li>
        );
      })}
    </ul>
  );
}

const STRENGTH_SEGMENTS = [1, 2, 3, 4] as const;

export function SignupPage(): ReactElement {
  const { signup } = useAuth();
  const navigate = useNavigate();

  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [touched, setTouched] = useState({
    username: false,
    email: false,
    password: false,
    confirmPassword: false,
  });

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const usernameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);

  const usernameRules = useMemo(() => validateUsername(username), [username]);
  const emailRules = useMemo(() => validateEmail(email), [email]);
  const passwordRules = useMemo(
    () => validatePassword(password, username, email),
    [password, username, email],
  );
  const confirmRules = useMemo(
    () => validateConfirmPassword(password, confirmPassword),
    [password, confirmPassword],
  );

  const usernameValid = areAllRulesPassed(usernameRules);
  const emailValid = areAllRulesPassed(emailRules);
  const passwordValid = areAllRulesPassed(passwordRules);
  const confirmValid = areAllRulesPassed(confirmRules);
  const formValid = usernameValid && emailValid && passwordValid && confirmValid;

  const strength = useMemo(() => getPasswordStrength(password), [password]);

  const markTouched = (field: keyof typeof touched): void => {
    setTouched((prev) => (prev[field] ? prev : { ...prev, [field]: true }));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setErrorMessage(null);
    setTouched({
      username: true,
      email: true,
      password: true,
      confirmPassword: true,
    });

    if (!formValid) {
      if (!usernameValid) {
        usernameRef.current?.focus();
      } else if (!emailValid) {
        emailRef.current?.focus();
      } else if (!passwordValid) {
        passwordRef.current?.focus();
      } else {
        confirmRef.current?.focus();
      }
      return;
    }

    setIsSubmitting(true);
    const normalizedEmail = email.trim().toLowerCase();
    try {
      const result = await signup({
        username: username.trim(),
        email: normalizedEmail,
        password,
      });
      if (result.loggedIn) {
        void navigate('/notes', { replace: true });
      } else {
        void navigate('/login', {
          replace: true,
          state: {
            email: normalizedEmail,
            notice: 'Account created! Please log in to continue.',
          },
        });
      }
    } catch (error: unknown) {
      const message =
        error instanceof ApiError
          ? error.message
          : 'Unable to create your account right now. Please try again.';
      setErrorMessage(message);
      requestAnimationFrame(() => {
        alertRef.current?.focus();
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="auth-layout">
      <section className="auth-intro">
        <div>
          <h1 className="auth-intro-title">Paper Notes</h1>
          <p className="auth-intro-tagline">your thoughts, written beautifully</p>
          <p className="auth-intro-welcome">
            Start your private paper journal. Keep your notes organized, calm, and always yours.
          </p>
        </div>
        <ul className="auth-intro-highlights" aria-label="Highlights">
          <li>Private per-user notebook</li>
          <li>Rich text on ruled paper</li>
          <li>Light Paper &amp; Dark Night themes</li>
        </ul>
      </section>

      <section className="card card--taped" aria-label="Sign up form">
        <nav className="auth-tabs" aria-label="Authentication">
          <Link to="/login" className="auth-tab">
            Log in
          </Link>
          <Link to="/signup" className="auth-tab auth-tab--active" aria-current="page">
            Sign up
          </Link>
        </nav>

        <form
          className="form-stack"
          noValidate
          onSubmit={(e) => {
            void handleSubmit(e);
          }}
        >
          {errorMessage && (
            <div
              ref={alertRef}
              className="alert-banner alert-banner--error"
              role="alert"
              tabIndex={-1}
            >
              <span aria-hidden="true">!</span>
              <span>{errorMessage}</span>
            </div>
          )}

          <div className="form-field" data-touched={touched.username ? 'true' : 'false'}>
            <label className="form-label" htmlFor="signup-username">
              Username
            </label>
            <input
              ref={usernameRef}
              id="signup-username"
              name="username"
              type="text"
              autoComplete="username"
              placeholder="e.g. journal_writer"
              className={`input ${touched.username && !usernameValid ? 'input--error' : ''}`}
              aria-describedby="username-rules"
              aria-invalid={touched.username && !usernameValid}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              onBlur={() => markTouched('username')}
              required
            />
            <RuleChecklist id="username-rules" touched={touched.username} rules={usernameRules} />
          </div>

          <div className="form-field" data-touched={touched.email ? 'true' : 'false'}>
            <label className="form-label" htmlFor="signup-email">
              Email
            </label>
            <input
              ref={emailRef}
              id="signup-email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              className={`input ${touched.email && !emailValid ? 'input--error' : ''}`}
              aria-describedby="email-rules"
              aria-invalid={touched.email && !emailValid}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onBlur={() => markTouched('email')}
              required
            />
            <RuleChecklist id="email-rules" touched={touched.email} rules={emailRules} />
          </div>

          <div className="form-field" data-touched={touched.password ? 'true' : 'false'}>
            <label className="form-label" htmlFor="signup-password">
              Password
            </label>
            <div className="input-group">
              <input
                ref={passwordRef}
                id="signup-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="At least 10 characters"
                className={`input ${touched.password && !passwordValid ? 'input--error' : ''}`}
                aria-describedby="password-strength password-rules"
                aria-invalid={touched.password && !passwordValid}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onBlur={() => markTouched('password')}
                required
              />
              <button
                type="button"
                className="input-toggle-btn"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                onClick={() => setShowPassword((prev) => !prev)}
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>

            {password.length > 0 && (
              <div id="password-strength" className="strength-meter" aria-live="polite">
                <div className="strength-header">
                  <span>Password strength</span>
                  <span className={`strength-label strength-label--${strength.level}`}>
                    {strength.label}
                  </span>
                </div>
                <div className="strength-track" aria-hidden="true">
                  {STRENGTH_SEGMENTS.map((segment) => (
                    <span
                      key={segment}
                      className={`strength-segment ${
                        strength.score >= segment ? `strength-segment--${strength.level}` : ''
                      }`}
                    />
                  ))}
                </div>
              </div>
            )}

            <RuleChecklist
              id="password-rules"
              touched={touched.password}
              rules={passwordRules}
              columns={2}
            />
          </div>

          <div className="form-field" data-touched={touched.confirmPassword ? 'true' : 'false'}>
            <label className="form-label" htmlFor="signup-confirm-password">
              Confirm password
            </label>
            <div className="input-group">
              <input
                ref={confirmRef}
                id="signup-confirm-password"
                name="confirmPassword"
                type={showConfirmPassword ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="Re-enter password"
                className={`input ${touched.confirmPassword && !confirmValid ? 'input--error' : ''}`}
                aria-describedby="confirm-rules"
                aria-invalid={touched.confirmPassword && !confirmValid}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                onBlur={() => markTouched('confirmPassword')}
                required
              />
              <button
                type="button"
                className="input-toggle-btn"
                aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                aria-pressed={showConfirmPassword}
                onClick={() => setShowConfirmPassword((prev) => !prev)}
              >
                {showConfirmPassword ? 'Hide' : 'Show'}
              </button>
            </div>
            <RuleChecklist
              id="confirm-rules"
              touched={touched.confirmPassword}
              rules={confirmRules}
            />
          </div>

          <button type="submit" className="btn btn-primary" disabled={!formValid || isSubmitting}>
            {isSubmitting ? 'Creating account...' : 'Sign up'}
          </button>

          {!formValid && (
            <p className="auth-form-hint">Complete all required fields above to sign up.</p>
          )}
        </form>
      </section>
    </div>
  );
}
