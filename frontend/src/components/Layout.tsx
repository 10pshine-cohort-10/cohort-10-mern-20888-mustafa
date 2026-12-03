import type { ReactElement } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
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
            <div className="journal-header-inner">
              <div className="brand-group">
                <NavLink to="/" className="brand-link">
                  {brandTitle}
                </NavLink>
                <p className="brand-tagline">{tagline}</p>
              </div>

              <div className="header-controls">
                <nav className="nav-links" aria-label="Primary navigation">
                  <NavLink to="/notes" className={navLinkClass}>
                    Notes
                  </NavLink>
                  <NavLink to="/login" className={navLinkClass}>
                    Login
                  </NavLink>
                  <NavLink to="/signup" className={navLinkClass}>
                    Sign Up
                  </NavLink>
                </nav>
                <ThemeToggle />
              </div>
            </div>
          </header>

          <main className="journal-main">
            <div className="container">
              <Outlet />
            </div>
          </main>
        </div>
      </div>
    </div>
  );
}
