import { useEffect, useRef, useState, type ReactElement } from 'react';
import { NoteCard } from '../components/NoteCard';
import { Pagination } from '../components/Pagination';
import { useAuth } from '../context/useAuth';
import { ApiError } from '../services/api';
import { deleteNote, listNotes } from '../services/notes';
import type { NoteDto, PaginationMeta } from '../types/api';

const NOTES_PAGE_LIMIT = 12;

type DashboardStatus = 'loading' | 'success' | 'error';

export function NotesDashboardPage(): ReactElement {
  const { logout, expireSession } = useAuth();

  const [notes, setNotes] = useState<NoteDto[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta | null>(null);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<DashboardStatus>('loading');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const isMountedRef = useRef(true);
  const shouldFocusHeadingRef = useRef(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const deleteAlertRef = useRef<HTMLDivElement>(null);
  const deleteInFlightRef = useRef(false);

  useEffect(() => {
    isMountedRef.current = true;
    const controller = new AbortController();

    async function fetchPage(): Promise<void> {
      try {
        const data = await listNotes(page, NOTES_PAGE_LIMIT, controller.signal);
        if (!isMountedRef.current || controller.signal.aborted) {
          return;
        }

        if (data.pagination.totalPages > 0 && page > data.pagination.totalPages) {
          setPage(data.pagination.totalPages);
          return;
        }

        setNotes(data.notes);
        setPagination(data.pagination);
        setErrorMessage(null);
        setStatus('success');

        if (shouldFocusHeadingRef.current) {
          shouldFocusHeadingRef.current = false;
          requestAnimationFrame(() => {
            headingRef.current?.focus();
          });
        }
      } catch (error: unknown) {
        if (!isMountedRef.current || controller.signal.aborted) {
          return;
        }
        if (error instanceof ApiError && error.status === 401) {
          expireSession();
          void logout().catch(() => {});
          return;
        }
        const message =
          error instanceof ApiError
            ? error.message
            : 'Unable to load your notes right now. Please try again.';
        setErrorMessage(message);
        setStatus('error');
      }
    }

    void fetchPage();

    return () => {
      isMountedRef.current = false;
      controller.abort();
    };
  }, [page, reloadToken, logout, expireSession]);

  const handlePageChange = (nextPage: number): void => {
    if (nextPage === page || nextPage < 1) {
      return;
    }
    shouldFocusHeadingRef.current = true;
    setDeleteError(null);
    setStatus('loading');
    setPage(nextPage);
  };

  const handleRetry = (): void => {
    setErrorMessage(null);
    setDeleteError(null);
    setStatus('loading');
    setReloadToken((prev) => prev + 1);
  };

  const handleDeleteNote = async (noteId: string): Promise<void> => {
    // Only one delete at a time, so one request can't clear another's busy state.
    if (deleteInFlightRef.current) {
      return;
    }
    deleteInFlightRef.current = true;
    setDeleteError(null);
    setDeletingId(noteId);

    const isLastItemOnLaterPage = notes.length === 1 && page > 1;

    try {
      await deleteNote(noteId);
      if (!isMountedRef.current) {
        return;
      }
      if (isLastItemOnLaterPage) {
        setStatus('loading');
        setPage((prev) => prev - 1);
      } else {
        setReloadToken((prev) => prev + 1);
      }
    } catch (error: unknown) {
      if (!isMountedRef.current) {
        return;
      }
      if (error instanceof ApiError && error.status === 401) {
        expireSession();
        void logout().catch(() => {});
        return;
      }
      if (error instanceof ApiError && error.status === 404) {
        // Note is already gone on the server; treat it as removed and refetch.
        if (isLastItemOnLaterPage) {
          setStatus('loading');
          setPage((prev) => prev - 1);
        } else {
          setReloadToken((prev) => prev + 1);
        }
        return;
      }

      const message =
        error instanceof ApiError
          ? error.message
          : 'Unable to delete that note right now. Please try again.';
      setDeleteError(message);
      requestAnimationFrame(() => {
        deleteAlertRef.current?.focus();
      });
    } finally {
      deleteInFlightRef.current = false;
      if (isMountedRef.current) {
        setDeletingId(null);
      }
    }
  };

  const totalCount = pagination?.total;
  const countLabel =
    totalCount === undefined ? null : totalCount === 1 ? '1 note' : `${totalCount} notes`;

  const liveStatusText =
    status === 'loading'
      ? 'Loading your notes...'
      : status === 'error'
        ? 'Could not load notes.'
        : totalCount === 0
          ? 'No notes found.'
          : pagination
            ? `Showing ${notes.length} of ${pagination.total} notes, page ${pagination.page} of ${pagination.totalPages}.`
            : '';

  return (
    <section className="dashboard" aria-labelledby="notes-heading">
      <header className="dashboard-header">
        <div className="dashboard-title-group">
          <h1 id="notes-heading" ref={headingRef} className="dashboard-title" tabIndex={-1}>
            Notes
          </h1>
          {countLabel && <span className="dashboard-count">{countLabel}</span>}
        </div>
      </header>

      <p className="sr-only" role="status" aria-live="polite">
        {liveStatusText}
      </p>

      {deleteError && (
        <div
          ref={deleteAlertRef}
          className="alert-banner alert-banner--error"
          role="alert"
          tabIndex={-1}
        >
          <span aria-hidden="true">!</span>
          <span>{deleteError}</span>
        </div>
      )}

      {status === 'loading' ? (
        <div className="card card--taped" role="status" aria-live="polite">
          <h2 className="card-title">Loading your notes...</h2>
          <p className="card-subtitle">Opening your notebook pages.</p>
        </div>
      ) : status === 'error' ? (
        <div className="card card--taped" role="alert">
          <h2 className="card-title">Could not load your notes</h2>
          <p className="card-subtitle">{errorMessage}</p>
          <button type="button" className="btn btn-primary" onClick={handleRetry}>
            Retry
          </button>
        </div>
      ) : notes.length === 0 ? (
        <div className="card card--taped card--tilted">
          <h2 className="card-title">Your notebook is empty</h2>
          <p className="card-subtitle">
            You do not have any saved notes yet. Once note creation is added, your pages will appear
            here.
          </p>
        </div>
      ) : (
        <>
          <ul className="notes-grid" aria-label="Saved notes">
            {notes.map((note) => (
              <NoteCard
                key={note.id}
                note={note}
                isDeleting={deletingId === note.id}
                deleteDisabled={deletingId !== null}
                onDelete={handleDeleteNote}
              />
            ))}
          </ul>

          {pagination && (
            <Pagination
              page={pagination.page}
              totalPages={pagination.totalPages}
              disabled={deletingId !== null}
              onPageChange={handlePageChange}
            />
          )}
        </>
      )}
    </section>
  );
}
