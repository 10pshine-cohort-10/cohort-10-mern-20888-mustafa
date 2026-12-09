import { useEffect, useRef, useState, type FormEvent, type ReactElement } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { RichTextEditor } from '../components/RichTextEditor';
import { useAuth } from '../context/useAuth';
import { ApiError } from '../services/api';
import { createNote, getNote, updateNote } from '../services/notes';
import { extractPlainTextPreview } from '../utils/notePreview';

const MAX_TITLE_LENGTH = 200;
const MAX_CONTENT_LENGTH = 50_000;

type EditorLoadStatus = 'loading' | 'ready' | 'error';

export function NoteEditorPage(): ReactElement {
  const { id } = useParams<{ id: string }>();
  return <NoteEditorContent key={id ?? 'new'} noteId={id} />;
}

function NoteEditorContent({ noteId }: { noteId?: string }): ReactElement {
  const isEditMode = Boolean(noteId);
  const { logout, expireSession } = useAuth();
  const navigate = useNavigate();

  const [loadStatus, setLoadStatus] = useState<EditorLoadStatus>(isEditMode ? 'loading' : 'ready');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [initialTitle, setInitialTitle] = useState('');
  const [initialHtml, setInitialHtml] = useState('');
  const [content, setContent] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const isDirty = title !== initialTitle || content !== initialHtml;

  // Warn about unsaved changes until a save succeeds (successful saves navigate
  // with navigate(), which is not a link click, so they are not blocked).
  useEffect(() => {
    if (!isDirty) {
      return;
    }
    const handleBeforeUnload = (event: BeforeUnloadEvent): void => {
      event.preventDefault();
    };
    // BrowserRouter has no useBlocker, so catch in-app link clicks in the capture
    // phase, before React Router handles them.
    const handleLinkClick = (event: MouseEvent): void => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      const target = event.target instanceof Element ? event.target : null;
      const anchor = target?.closest<HTMLAnchorElement>('a[href]');
      if (!anchor || anchor.target === '_blank' || anchor.origin !== window.location.origin) {
        return;
      }
      if (!window.confirm('You have unsaved changes. Leave without saving?')) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    document.addEventListener('click', handleLinkClick, true);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      document.removeEventListener('click', handleLinkClick, true);
    };
  }, [isDirty]);

  const isMountedRef = useRef(true);
  const titleRef = useRef<HTMLInputElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    isMountedRef.current = true;
    if (!noteId) {
      return () => {
        isMountedRef.current = false;
      };
    }

    const controller = new AbortController();

    async function fetchNote(targetId: string): Promise<void> {
      try {
        const note = await getNote(targetId, controller.signal);
        if (!isMountedRef.current || controller.signal.aborted) {
          return;
        }
        setTitle(note.title);
        setInitialTitle(note.title);
        setInitialHtml(note.content);
        setContent(note.content);
        setLoadError(null);
        setLoadStatus('ready');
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
            : 'Unable to load this note right now. Please try again.';
        setLoadError(message);
        setLoadStatus('error');
      }
    }

    void fetchNote(noteId);

    return () => {
      isMountedRef.current = false;
      controller.abort();
    };
  }, [noteId, logout, expireSession]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setSubmitError(null);

    const trimmedTitle = title.trim();
    if (trimmedTitle.length === 0) {
      setSubmitError('Title is required.');
      titleRef.current?.focus();
      return;
    }

    if (trimmedTitle.length > MAX_TITLE_LENGTH) {
      setSubmitError(`Title must be at most ${MAX_TITLE_LENGTH} characters.`);
      titleRef.current?.focus();
      return;
    }

    if (content.length > MAX_CONTENT_LENGTH) {
      setSubmitError(
        `Content must be at most ${MAX_CONTENT_LENGTH.toLocaleString('en-US')} characters.`,
      );
      requestAnimationFrame(() => {
        alertRef.current?.focus();
      });
      return;
    }

    setIsSaving(true);
    try {
      if (noteId) {
        await updateNote(noteId, { title: trimmedTitle, content });
      } else {
        await createNote({ title: trimmedTitle, content });
      }
      if (isMountedRef.current) {
        navigate('/notes', { replace: true });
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
      const message =
        error instanceof ApiError
          ? error.message
          : 'Unable to save your note right now. Please try again.';
      setSubmitError(message);
      requestAnimationFrame(() => {
        alertRef.current?.focus();
      });
    } finally {
      if (isMountedRef.current) {
        setIsSaving(false);
      }
    }
  };

  if (loadStatus === 'loading') {
    return (
      <section className="card card--taped" role="status" aria-live="polite">
        <h1 className="card-title">Loading note...</h1>
        <p className="card-subtitle">Fetching your journal entry.</p>
      </section>
    );
  }

  if (loadStatus === 'error') {
    return (
      <section className="card card--taped" role="alert">
        <h1 className="card-title">Could not open note</h1>
        <p className="card-subtitle">{loadError}</p>
        <Link to="/notes" className="btn btn-primary">
          Back to Notes
        </Link>
      </section>
    );
  }

  const trimmedTitleLength = title.trim().length;
  const plainWordCount = extractPlainTextPreview(content, Number.POSITIVE_INFINITY)
    .split(' ')
    .filter(Boolean).length;

  return (
    <section className="editor-page" aria-labelledby="editor-heading">
      <div className="editor-top-bar">
        <Link to="/notes" className="editor-back">
          <span aria-hidden="true">←</span>
          <span>All notes</span>
        </Link>
        <h1 id="editor-heading" className="sr-only">
          {isEditMode ? 'Edit note' : 'New note'}
        </h1>
      </div>

      <div className="card card--taped editor-sheet">
        <form
          className="editor-form"
          noValidate
          onSubmit={(e) => {
            void handleSubmit(e);
          }}
        >
          {submitError && (
            <div
              ref={alertRef}
              className="alert-banner alert-banner--error"
              role="alert"
              tabIndex={-1}
            >
              <span aria-hidden="true">!</span>
              <span>{submitError}</span>
            </div>
          )}

          <div className="editor-title-wrap">
            <label className="sr-only" htmlFor="note-title">
              Title
            </label>
            <input
              ref={titleRef}
              id="note-title"
              name="title"
              type="text"
              maxLength={MAX_TITLE_LENGTH}
              className="editor-title-input"
              placeholder="Untitled page"
              value={title}
              disabled={isSaving}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
            {trimmedTitleLength >= MAX_TITLE_LENGTH * 0.8 && (
              <span className="editor-title-limit">
                {trimmedTitleLength} / {MAX_TITLE_LENGTH}
              </span>
            )}
          </div>

          <div className="editor-content-wrap">
            <span id="note-content-label" className="sr-only">
              Content
            </span>
            <RichTextEditor
              id="note-content"
              labelledBy="note-content-label"
              describedBy="editor-status-text"
              initialHtml={initialHtml}
              disabled={isSaving}
              onChange={setContent}
            />
          </div>

          <div className="editor-actions">
            <span id="editor-status-text" className="editor-actions-status">
              {plainWordCount} {plainWordCount === 1 ? 'word' : 'words'} ·{' '}
              {content.length.toLocaleString('en-US')} /{' '}
              {MAX_CONTENT_LENGTH.toLocaleString('en-US')}
            </span>
            <Link to="/notes" className="btn btn-ghost">
              Cancel
            </Link>
            <button type="submit" className="btn btn-primary" disabled={isSaving}>
              {isSaving ? 'Saving...' : isEditMode ? 'Save changes' : 'Save note'}
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}
