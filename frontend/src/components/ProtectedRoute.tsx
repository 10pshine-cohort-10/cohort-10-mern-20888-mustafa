import type { ReactElement } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

function SessionLoadingCard(): ReactElement {
  return (
    <section className="card card--taped" role="status" aria-live="polite">
      <h1 className="card-title">Opening your journal...</h1>
      <p className="card-subtitle">Checking your session.</p>
    </section>
  );
}

export function ProtectedRoute(): ReactElement {
  const { status } = useAuth();
  const location = useLocation();

  if (status === 'loading') {
    return <SessionLoadingCard />;
  }

  if (status === 'unauthenticated') {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return <Outlet />;
}

export function PublicOnlyRoute(): ReactElement {
  const { status } = useAuth();

  if (status === 'loading') {
    return <SessionLoadingCard />;
  }

  if (status === 'authenticated') {
    return <Navigate to="/notes" replace />;
  }

  return <Outlet />;
}
