import { useRef, useState, type FormEvent, type ReactElement } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/useAuth';
import { ApiError } from '../services/api';
import { getSafeRedirectTarget } from '../utils/redirect';
import { validateLoginFields } from '../utils/validation';

interface LoginLocationState {
  email?: unknown;
  notice?: unknown;
}

function getInitialStringField(state: unknown, key: keyof LoginLocationState): string | null {
  if (!state || typeof state !== 'object') {
    return null;
  }
  const value = (state as LoginLocationState)[key];
  return typeof value === 'string' && value.trim().length > 0 ? value : null;
}

export function LoginPage(): ReactElement {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState(() => getInitialStringField(location.state, 'email') ?? '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(() =>
    getInitialStringField(location.state, 'notice'),
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);

  const targetPath = getSafeRedirectTarget(location.state);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setErrorMessage(null);
    setNoticeMessage(null);

    if (!validateLoginFields(email, password)) {
      setErrorMessage('Enter your email and password.');
      if (email.trim().length === 0) {
        emailRef.current?.focus();
      } else {
        passwordRef.current?.focus();
      }
      return;
    }

    setIsSubmitting(true);
    try {
      await login({ email: email.trim(), password });
      void navigate(targetPath, { replace: true });
    } catch (error: unknown) {
      const message =
        error instanceof ApiError ? error.message : 'Unable to log in right now. Please try again.';
      setErrorMessage(message);
      // Wait one tick so the alert element is rendered before moving focus.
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
            Welcome back. Open your notebook to pick up right where you left off.
          </p>
        </div>
        <ul className="auth-intro-highlights" aria-label="Highlights">
          <li>Private per-user notebook</li>
          <li>Rich text on ruled paper</li>
          <li>Light Paper &amp; Dark Night themes</li>
        </ul>
      </section>

      <section className="card card--taped" aria-label="Log in form">
        <nav className="auth-tabs" aria-label="Authentication">
          <Link to="/login" className="auth-tab auth-tab--active" aria-current="page">
            Log in
          </Link>
          <Link to="/signup" className="auth-tab">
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
          {noticeMessage && !errorMessage && (
            <div className="alert-banner alert-banner--success" role="status" aria-live="polite">
              <span aria-hidden="true">✓</span>
              <span>{noticeMessage}</span>
            </div>
          )}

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

          <div className="form-field">
            <label className="form-label" htmlFor="login-email">
              Email
            </label>
            <input
              ref={emailRef}
              id="login-email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              className="input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="login-password">
              Password
            </label>
            <div className="input-group">
              <input
                ref={passwordRef}
                id="login-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="Enter your password"
                className="input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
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
          </div>

          <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
            {isSubmitting ? 'Logging in...' : 'Log in'}
          </button>

          <p className="auth-switch-hint">
            New here?{' '}
            <Link to="/signup" className="auth-switch-link">
              Create an account
            </Link>
          </p>
        </form>
      </section>
    </div>
  );
}
