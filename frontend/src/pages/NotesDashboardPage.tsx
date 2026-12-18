import { useEffect, useRef, useState, type ChangeEvent, type ReactElement } from 'react';
import { Link } from 'react-router-dom';
import { NoteCard } from '../components/NoteCard';
import { Pagination } from '../components/Pagination';
import { useAuth } from '../context/useAuth';
import { ApiError } from '../services/api';
import { deleteNote, exportNotes, importNotes, listNotes } from '../services/notes';
import { notesToText } from '../utils/noteText';
import { connectNotesSocket } from '../services/socket';
import type { CreateNoteInput, NoteDto, NotesSortOption, PaginationMeta } from '../types/api';

const NOTES_PAGE_LIMIT = 12;
const MAX_IMPORT_FILE_BYTES = 10 * 1024 * 1024;
const MAX_IMPORT_NOTES = 5_000;
// Each request stays under the server's limits: 100 notes and a 2 MB JSON body.
const MAX_NOTES_PER_REQUEST = 100;
const MAX_REQUEST_BYTES = 1_500_000;

/** Splits notes into batches that respect the import endpoint's count and size limits. */
function chunkNotesForImport(notes: CreateNoteInput[]): CreateNoteInput[][] {
  const encoder = new TextEncoder();
  const batches: CreateNoteInput[][] = [];
  let current: CreateNoteInput[] = [];
  let currentBytes = 0;
  for (const note of notes) {
    const noteBytes = encoder.encode(JSON.stringify(note)).length + 1;
    if (
      current.length > 0 &&
      (current.length >= MAX_NOTES_PER_REQUEST || currentBytes + noteBytes > MAX_REQUEST_BYTES)
    ) {
      batches.push(current);
      current = [];
      currentBytes = 0;
    }
    current.push(note);
    currentBytes += noteBytes;
  }
  if (current.length > 0) {
    batches.push(current);
  }
  return batches;
}

function parseImportedNotes(rawText: string): CreateNoteInput[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Invalid JSON file. Please select a valid notes export file.');
  }

  let candidateList: unknown = parsed;
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && 'notes' in parsed) {
    candidateList = (parsed as { notes: unknown }).notes;
  }

  if (!Array.isArray(candidateList) || candidateList.length === 0) {
    throw new Error('No notes found in file. Expected an array of notes.');
  }

  if (candidateList.length > MAX_IMPORT_NOTES) {
    throw new Error(
      `Cannot import more than ${MAX_IMPORT_NOTES.toLocaleString('en-US')} notes at once.`,
    );
  }

  return candidateList.map((entry, index) => {
    if (!entry || typeof entry !== 'object') {
      throw new Error(`Note at position ${index + 1} is not a valid object.`);
    }
    const item = entry as { title?: unknown; content?: unknown };
    if (typeof item.title !== 'string' || item.title.trim().length === 0) {
      throw new Error(`Note at position ${index + 1} is missing a valid title.`);
    }
    if (item.content !== undefined && typeof item.content !== 'string') {
      throw new Error(`Note at position ${index + 1} has invalid content.`);
    }
    return {
      title: item.title.trim(),
      content: item.content ?? '',
    };
  });
}

type DashboardStatus = 'loading' | 'success' | 'error';

export function NotesDashboardPage(): ReactElement {
  const { user, expireSession } = useAuth();

  const [notes, setNotes] = useState<NoteDto[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta | null>(null);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<DashboardStatus>('loading');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [sort, setSort] = useState<NotesSortOption>('updated');
  const [isExporting, setIsExporting] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [transferNotice, setTransferNotice] = useState<string | null>(null);

  const isMountedRef = useRef(true);
  const shouldFocusHeadingRef = useRef(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const deleteAlertRef = useRef<HTMLDivElement>(null);
  const deleteInFlightRef = useRef(false);
  const importAbortRef = useRef<AbortController | null>(null);

  // Leaving the page (including logout) stops any import still sending batches,
  // so later batches can't run under a different session.
  useEffect(() => {
    return () => {
      importAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery((prev) => {
        const next = searchInput.trim();
        if (prev !== next) {
          // Show loading instead of the previous query's results while fetching.
          setStatus('loading');
          setPage(1);
        }
        return next;
      });
    }, 250);
    return () => {
      window.clearTimeout(timer);
    };
  }, [searchInput]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      event.preventDefault();
      searchInputRef.current?.focus();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    const controller = new AbortController();

    async function fetchPage(): Promise<void> {
      try {
        const data = await listNotes(page, NOTES_PAGE_LIMIT, controller.signal, {
          q: debouncedQuery,
          sort,
        });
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
  }, [page, reloadToken, debouncedQuery, sort, expireSession]);

  useEffect(() => {
    const socket = connectNotesSocket();
    const handleNotesChanged = (): void => {
      if (isMountedRef.current) {
        setReloadToken((prev) => prev + 1);
      }
    };
    // Events aren't replayed, so refetch whenever the socket (re)connects to catch
    // changes made before joining the room or while disconnected.
    socket.on('connect', handleNotesChanged);
    socket.on('notes:changed', handleNotesChanged);

    return () => {
      socket.off('connect', handleNotesChanged);
      socket.off('notes:changed', handleNotesChanged);
      socket.disconnect();
    };
  }, []);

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
    setTransferNotice(null);
    setStatus('loading');
    setReloadToken((prev) => prev + 1);
  };

  // format 'json' is the backup that Import reads back; 'txt' is a readable copy.
  const handleExportNotes = async (format: 'json' | 'txt'): Promise<void> => {
    setDeleteError(null);
    setTransferNotice(null);
    setIsExporting(true);
    try {
      const payload = await exportNotes();
      if (!isMountedRef.current) {
        return;
      }
      const blob =
        format === 'json'
          ? new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
          : new Blob([notesToText(payload.notes, payload.exportedAt)], {
              type: 'text/plain;charset=utf-8',
            });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `paper-notes-${new Date().toISOString().slice(0, 10)}.${format}`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      setTransferNotice(
        `Exported ${payload.notes.length} ${payload.notes.length === 1 ? 'note' : 'notes'} as ${format === 'json' ? 'a JSON backup' : 'a text file'}.`,
      );
    } catch (error: unknown) {
      if (!isMountedRef.current) {
        return;
      }
      if (error instanceof ApiError && error.status === 401) {
        expireSession();
        return;
      }
      setDeleteError(
        error instanceof ApiError ? error.message : 'Unable to export notes right now.',
      );
      requestAnimationFrame(() => {
        deleteAlertRef.current?.focus();
      });
    } finally {
      if (isMountedRef.current) {
        setIsExporting(false);
      }
    }
  };

  const handleImportFile = async (event: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    setDeleteError(null);
    setTransferNotice(null);

    if (file.size > MAX_IMPORT_FILE_BYTES) {
      setDeleteError('Import file is too large (maximum 10 MB).');
      event.target.value = '';
      requestAnimationFrame(() => {
        deleteAlertRef.current?.focus();
      });
      return;
    }

    const controller = new AbortController();
    importAbortRef.current = controller;
    // Every batch names the account that started the import; the API rejects it
    // if another account has logged in since (e.g. in another tab).
    const startedBy = user?.id;
    setIsImporting(true);
    let importedCount = 0;
    let totalCount = 0;
    try {
      const text = await file.text();
      const parsed = parseImportedNotes(text);
      totalCount = parsed.length;
      // Send in batches so large exports can be re-imported; stop at the first failure.
      for (const batch of chunkNotesForImport(parsed)) {
        if (controller.signal.aborted) {
          return;
        }
        const result = await importNotes(batch, controller.signal, startedBy);
        importedCount += result.importedCount;
      }
      if (!isMountedRef.current || controller.signal.aborted) {
        return;
      }
      setTransferNotice(`Imported ${importedCount} ${importedCount === 1 ? 'note' : 'notes'}.`);
      setPage(1);
      setReloadToken((prev) => prev + 1);
    } catch (error: unknown) {
      if (!isMountedRef.current || controller.signal.aborted) {
        return;
      }
      if (error instanceof ApiError && error.status === 401) {
        expireSession();
        return;
      }
      const reason =
        error instanceof ApiError || error instanceof Error
          ? error.message
          : 'Unable to import notes right now.';
      // The API rolls back a failed batch, so importedCount is exact. Importing the
      // same file again would re-add the notes already saved, so say so.
      const message =
        importedCount > 0
          ? `Imported ${importedCount} of ${totalCount} notes, then stopped: ${reason} The rest were not saved; remove the imported notes from the file before trying again, so nothing is duplicated.`
          : reason;
      if (importedCount > 0) {
        setPage(1);
      }
      setReloadToken((prev) => prev + 1);
      setDeleteError(message);
      requestAnimationFrame(() => {
        deleteAlertRef.current?.focus();
      });
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      if (isMountedRef.current) {
        setIsImporting(false);
      }
    }
  };

  const handleDeleteNote = async (noteId: string): Promise<void> => {
    // Only one delete at a time, so one request can't clear another's busy state.
    if (deleteInFlightRef.current) {
      return;
    }
    deleteInFlightRef.current = true;
    setDeleteError(null);
    setDeletingId(noteId);

    // After a delete just refetch: the list request already steps back a page when
    // the current one no longer exists, so a socket-triggered refetch racing this
    // response can't move the page twice.

    try {
      await deleteNote(noteId);
      if (!isMountedRef.current) {
        return;
      }
      setReloadToken((prev) => prev + 1);
    } catch (error: unknown) {
      if (!isMountedRef.current) {
        return;
      }
      if (error instanceof ApiError && error.status === 401) {
        expireSession();
        return;
      }
      if (error instanceof ApiError && error.status === 404) {
        // Note is already gone on the server; treat it as removed and refetch.
        setReloadToken((prev) => prev + 1);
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

        <div className="dashboard-controls">
          <div className="search-field">
            <label htmlFor="notes-search" className="sr-only">
              Search notes
            </label>
            <input
              ref={searchInputRef}
              id="notes-search"
              type="search"
              className="input search-input"
              placeholder="Search notes... (press /)"
              value={searchInput}
              maxLength={100}
              onChange={(e) => setSearchInput(e.target.value)}
            />
            {searchInput.length > 0 && (
              <button
                type="button"
                className="search-clear-btn"
                aria-label="Clear search"
                onClick={() => {
                  setSearchInput('');
                  if (debouncedQuery !== '') {
                    setStatus('loading');
                  }
                  setDebouncedQuery('');
                  setPage(1);
                  searchInputRef.current?.focus();
                }}
              >
                ×
              </button>
            )}
          </div>

          <label htmlFor="notes-sort" className="sr-only">
            Sort notes
          </label>
          <select
            id="notes-sort"
            className="input sort-select"
            value={sort}
            onChange={(e) => {
              setStatus('loading');
              setSort(e.target.value as NotesSortOption);
              setPage(1);
            }}
          >
            <option value="updated">Sort: Recently updated</option>
            <option value="created">Sort: Recently created</option>
            <option value="title">Sort: Title (A–Z)</option>
          </select>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={isExporting || status !== 'success'}
            title="Backup that Import can read back"
            onClick={() => {
              void handleExportNotes('json');
            }}
          >
            {isExporting ? 'Exporting...' : 'Export JSON'}
          </button>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={isExporting || status !== 'success'}
            title="Readable plain-text copy of all notes"
            onClick={() => {
              void handleExportNotes('txt');
            }}
          >
            Export text
          </button>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={isImporting}
            onClick={() => fileInputRef.current?.click()}
          >
            {isImporting ? 'Importing...' : 'Import'}
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className="sr-only"
            aria-label="Import notes JSON file"
            onChange={(e) => {
              void handleImportFile(e);
            }}
          />

          <Link to="/notes/new" className="btn btn-primary">
            New note
          </Link>
        </div>
      </header>

      <p className="sr-only" role="status" aria-live="polite">
        {liveStatusText}
      </p>

      {transferNotice && !deleteError && (
        <div className="alert-banner alert-banner--success" role="status" aria-live="polite">
          <span aria-hidden="true">✓</span>
          <span>{transferNotice}</span>
        </div>
      )}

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
        <ul className="notes-grid" role="status" aria-live="polite" aria-label="Loading notes">
          <li className="sr-only">Loading your notes...</li>
          {[1, 2, 3].map((slot) => (
            <li key={slot} className="note-card-item" aria-hidden="true">
              <div className="card card--taped note-card note-card--skeleton">
                <div className="skeleton skeleton--title" />
                <div className="skeleton skeleton--line" />
                <div className="skeleton skeleton--line skeleton--short" />
                <div className="note-card-footer">
                  <div className="skeleton skeleton--meta" />
                </div>
              </div>
            </li>
          ))}
        </ul>
      ) : status === 'error' ? (
        <div className="card card--taped" role="alert">
          <h2 className="card-title">Could not load your notes</h2>
          <p className="card-subtitle">{errorMessage}</p>
          <button type="button" className="btn btn-primary" onClick={handleRetry}>
            Retry
          </button>
        </div>
      ) : notes.length === 0 ? (
        debouncedQuery.length > 0 ? (
          <div className="card card--taped empty-journal-card">
            <h2 className="card-title">No matching notes</h2>
            <p className="card-subtitle">
              No notes matched &ldquo;{debouncedQuery}&rdquo;. Try another keyword or clear your
              search.
            </p>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setSearchInput('');
                if (debouncedQuery !== '') {
                  setStatus('loading');
                }
                setDebouncedQuery('');
                setPage(1);
              }}
            >
              Clear search
            </button>
          </div>
        ) : (
          <div className="card card--taped card--tilted empty-journal-card">
            <h2 className="card-title">Nothing written yet</h2>
            <p className="card-subtitle">Your first page is waiting.</p>
            <Link to="/notes/new" className="btn btn-primary">
              Add to notebook
            </Link>
          </div>
        )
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
            <li className="note-card-item">
              <Link to="/notes/new" className="note-card note-card--new">
                <span className="note-card-new-icon" aria-hidden="true">
                  +
                </span>
                <span>New note</span>
              </Link>
            </li>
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
