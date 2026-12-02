import type { ReactElement } from 'react';
import { NavLink, Outlet } from 'react-router-dom';

export interface LayoutProps {
  brandTitle?: string;
}

const navLinkClass = ({ isActive }: { isActive: boolean }): string =>
  isActive ? 'nav-link active' : 'nav-link';

export function Layout({ brandTitle = 'Cohort Notes' }: LayoutProps): ReactElement {
  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="app-header-inner">
          <NavLink to="/" className="brand-link">
            {brandTitle}
          </NavLink>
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
        </div>
      </header>
      <main className="app-main">
        <Outlet />
      </main>
    </div>
  );
}
