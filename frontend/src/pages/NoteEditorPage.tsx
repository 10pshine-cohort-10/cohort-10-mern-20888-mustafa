import { useEffect, useRef, useState, type FormEvent, type ReactElement } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { RichTextEditor } from '../components/RichTextEditor';
import { useAuth } from '../context/useAuth';
import { ApiError } from '../services/api';
import { createNote, getNote, updateNote } from '../services/notes';

const MAX_TITLE_LENGTH = 200;
const MAX_CONTENT_LENGTH = 50_000;

type EditorLoadStatus = 'loading' | 'ready' | 'error';

export function NoteEditorPage(): ReactElement {
  const { id } = useParams<{ id: string }>();
  return <NoteEditorContent key={id ?? 'new'} noteId={id} />;
}

function NoteEditorContent({ noteId }: { noteId?: string }): ReactElement {
  const isEditMode = Boolean(noteId);
  const { logout } = useAuth();
  const navigate = useNavigate();

  const [loadStatus, setLoadStatus] = useState<EditorLoadStatus>(isEditMode ? 'loading' : 'ready');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [initialHtml, setInitialHtml] = useState('');
  const [content, setContent] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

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
        setInitialHtml(note.content);
        setContent(note.content);
        setLoadError(null);
        setLoadStatus('ready');
      } catch (error: unknown) {
        if (!isMountedRef.current || controller.signal.aborted) {
          return;
        }
        if (error instanceof ApiError && error.status === 401) {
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
  }, [noteId, logout]);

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

  return (
    <section className="editor-page" aria-labelledby="editor-heading">
      <header className="dashboard-header">
        <h1 id="editor-heading" className="dashboard-title">
          {isEditMode ? 'Edit note' : 'New note'}
        </h1>
        <Link to="/notes" className="btn btn-secondary btn-sm">
          Back to Notes
        </Link>
      </header>

      <div className="card card--taped editor-card">
        <form
          className="form-stack"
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

          <div className="form-field">
            <div className="editor-label-row">
              <label className="form-label" htmlFor="note-title">
                Title
              </label>
              <span className="editor-char-count">
                {title.trim().length} / {MAX_TITLE_LENGTH}
              </span>
            </div>
            <input
              ref={titleRef}
              id="note-title"
              name="title"
              type="text"
              maxLength={MAX_TITLE_LENGTH}
              className="input"
              placeholder="Give this page a title..."
              value={title}
              disabled={isSaving}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
          </div>

          <div className="form-field">
            <div className="editor-label-row">
              <span id="note-content-label" className="form-label">
                Content
              </span>
              <span id="note-content-hint" className="editor-char-count">
                Rich text • {content.length.toLocaleString('en-US')} /{' '}
                {MAX_CONTENT_LENGTH.toLocaleString('en-US')}
              </span>
            </div>
            <RichTextEditor
              id="note-content"
              labelledBy="note-content-label"
              describedBy="note-content-hint"
              initialHtml={initialHtml}
              disabled={isSaving}
              onChange={setContent}
            />
          </div>

          <div className="editor-actions">
            <button type="submit" className="btn btn-primary" disabled={isSaving}>
              {isSaving ? 'Saving...' : isEditMode ? 'Save changes' : 'Create note'}
            </button>
            <Link to="/notes" className="btn btn-secondary">
              Cancel
            </Link>
          </div>
        </form>
      </div>
    </section>
  );
}
