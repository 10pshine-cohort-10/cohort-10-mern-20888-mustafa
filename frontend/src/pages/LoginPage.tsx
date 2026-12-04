import { useRef, useState, type FormEvent, type ReactElement } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ApiError } from '../services/api';
import { validateLoginFields } from '../utils/validation';

interface LocationState {
  from?: {
    pathname?: string;
    search?: string;
  };
}

export function LoginPage(): ReactElement {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);

  const state = location.state as LocationState | null;
  const targetPath = state?.from?.pathname
    ? `${state.from.pathname}${state.from.search ?? ''}`
    : '/notes';

  const handleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setErrorMessage(null);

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
      navigate(targetPath, { replace: true });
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
        <h1 className="auth-intro-title">Paper Notes</h1>
        <p className="auth-intro-tagline">your thoughts, written beautifully</p>
        <p className="auth-intro-welcome">
          Welcome back. Open your notebook to pick up right where you left off.
        </p>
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
        </form>
      </section>
    </div>
  );
}
