import { useState, type ReactElement } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/useAuth';
import { ApiError } from '../services/api';
import { ThemeToggle } from './ThemeToggle';

export interface LayoutProps {
  brandTitle?: string;
  tagline?: string;
}

const SPINE_RINGS = [1, 2, 3, 4, 5] as const;

const navLinkClass = ({ isActive }: { isActive: boolean }): string =>
  isActive ? 'nav-link active' : 'nav-link';

export function Layout({
  brandTitle = 'Paper Notes',
  tagline = 'your thoughts, written beautifully',
}: LayoutProps): ReactElement {
  const { user, status, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const isAuthPage = location.pathname === '/login' || location.pathname === '/signup';
  const userInitial = user?.username.trim().charAt(0).toUpperCase() || '?';

  const handleLogout = async (): Promise<void> => {
    setIsLoggingOut(true);
    setLogoutError(null);
    try {
      await logout();
      void navigate('/login', { replace: true });
    } catch (error: unknown) {
      setLogoutError(
        error instanceof ApiError
          ? error.message
          : 'Unable to log out right now. Please try again.',
      );
    } finally {
      setIsLoggingOut(false);
    }
  };

  return (
    <div className="journal-desk">
      <div className="journal-book">
        {/* Decorative notebook spine and rope rings on wider viewports */}
        <aside className="journal-spine" aria-hidden="true">
          {SPINE_RINGS.map((ring) => (
            <span key={ring} className="journal-ring" />
          ))}
        </aside>

        <div className="journal-page">
          <header className="journal-header">
            <div className="container journal-header-inner">
              <div className="brand-group">
                <NavLink to={status === 'authenticated' ? '/notes' : '/'} className="brand-link">
                  {brandTitle}
                </NavLink>
                <p className="brand-tagline">{tagline}</p>
              </div>

              <div className="header-controls">
                <nav className="nav-links" aria-label="Primary navigation">
                  {status === 'authenticated' && user ? (
                    <>
                      <NavLink to="/notes" className={navLinkClass}>
                        Notes
                      </NavLink>
                      <NavLink to="/profile" className={navLinkClass}>
                        Profile
                      </NavLink>
                      <span className="header-user" aria-label={`Signed in as ${user.username}`}>
                        <span className="header-avatar" aria-hidden="true">
                          {userInitial}
                        </span>
                        <span className="header-username">{user.username}</span>
                      </span>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        disabled={isLoggingOut}
                        onClick={() => {
                          void handleLogout();
                        }}
                      >
                        {isLoggingOut ? 'Logging out...' : 'Log out'}
                      </button>
                    </>
                  ) : status === 'unauthenticated' && !isAuthPage ? (
                    <>
                      <NavLink to="/login" className={navLinkClass}>
                        Log in
                      </NavLink>
                      <NavLink to="/signup" className={navLinkClass}>
                        Sign up
                      </NavLink>
                    </>
                  ) : null}
                </nav>
                <ThemeToggle />
              </div>
            </div>
          </header>

          <main className="journal-main">
            <div className="container">
              {logoutError && (
                <div className="alert-banner alert-banner--error" role="alert">
                  <span aria-hidden="true">!</span>
                  <span>{logoutError}</span>
                </div>
              )}
              <Outlet />
            </div>
          </main>
        </div>
      </div>
    </div>
  );
}
