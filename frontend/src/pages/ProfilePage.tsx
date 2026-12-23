import { useEffect, useRef, useState, type ReactElement } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/useAuth';
import { ApiError } from '../services/api';
import { listNotes } from '../services/notes';
import { connectNotesSocket } from '../services/socket';
import { formatFullNoteDate } from '../utils/notePreview';

export function ProfilePage(): ReactElement {
  const { user, logout, expireSession } = useAuth();
  const navigate = useNavigate();

  const [noteCount, setNoteCount] = useState<number | null>(null);
  const [countError, setCountError] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    let controller: AbortController | null = null;

    // Initial load, socket events and reconnects all use this; starting a new
    // request cancels the previous one, so an older response can't overwrite a newer count.
    const refreshCount = async (): Promise<void> => {
      controller?.abort();
      const current = new AbortController();
      controller = current;
      try {
        const data = await listNotes(1, 1, current.signal);
        if (!isMountedRef.current || current.signal.aborted) {
          return;
        }
        setNoteCount(data.pagination.total);
        setCountError(false);
      } catch (error: unknown) {
        if (!isMountedRef.current || current.signal.aborted) {
          return;
        }
        if (error instanceof ApiError && error.status === 401) {
          expireSession();
          return;
        }
        setCountError(true);
      }
    };

    void refreshCount();

    const socket = connectNotesSocket();
    const handleRefresh = (): void => {
      void refreshCount();
    };
    socket.on('connect', handleRefresh);
    socket.on('notes:changed', handleRefresh);

    return () => {
      isMountedRef.current = false;
      controller?.abort();
      socket.off('connect', handleRefresh);
      socket.off('notes:changed', handleRefresh);
      socket.disconnect();
    };
  }, [expireSession]);

  const handleLogout = async (): Promise<void> => {
    setIsLoggingOut(true);
    setLogoutError(null);
    try {
      await logout();
      if (isMountedRef.current) {
        void navigate('/login', { replace: true });
      }
    } catch (error: unknown) {
      // logout() keeps the session when the request fails, so stay here and
      // let the user retry, like the header logout button.
      if (isMountedRef.current) {
        setLogoutError(
          error instanceof ApiError
            ? error.message
            : 'Unable to log out right now. Please try again.',
        );
      }
    } finally {
      if (isMountedRef.current) {
        setIsLoggingOut(false);
      }
    }
  };

  if (!user) {
    return (
      <section className="card card--taped" role="status" aria-live="polite">
        <h1 className="card-title">Loading profile...</h1>
      </section>
    );
  }

  const initial = user.username.trim().charAt(0).toUpperCase() || '?';

  return (
    <section className="profile-page" aria-labelledby="profile-heading">
      <div className="editor-top-bar">
        <Link to="/notes" className="editor-back">
          <span aria-hidden="true">←</span>
          <span>All notes</span>
        </Link>
      </div>

      <article className="card card--taped profile-card">
        <header className="profile-header">
          <div className="profile-avatar" aria-hidden="true">
            {initial}
          </div>
          <div>
            <h1 id="profile-heading" className="profile-title">
              {user.username}
            </h1>
            <p className="profile-subtitle">Personal Paper Notes account</p>
          </div>
        </header>

        <dl className="profile-details">
          <div className="profile-detail-row">
            <dt>Username</dt>
            <dd>{user.username}</dd>
          </div>
          <div className="profile-detail-row">
            <dt>Email</dt>
            <dd>{user.email}</dd>
          </div>
          <div className="profile-detail-row">
            <dt>Member since</dt>
            <dd>{formatFullNoteDate(user.createdAt)}</dd>
          </div>
          <div className="profile-detail-row">
            <dt>Saved notes</dt>
            <dd>
              {countError ? 'Unavailable' : noteCount === null ? 'Loading...' : String(noteCount)}
            </dd>
          </div>
        </dl>

        {logoutError && (
          <div className="alert-banner alert-banner--error" role="alert">
            <span aria-hidden="true">!</span>
            <span>{logoutError}</span>
          </div>
        )}

        <footer className="profile-actions">
          <Link to="/notes" className="btn btn-primary">
            Back to Notes
          </Link>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={isLoggingOut}
            onClick={() => {
              void handleLogout();
            }}
          >
            {isLoggingOut ? 'Logging out...' : 'Log out'}
          </button>
        </footer>
      </article>
    </section>
  );
}
