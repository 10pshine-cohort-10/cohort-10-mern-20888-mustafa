import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactElement } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { NoteHistoryDialog } from '../components/NoteHistoryDialog';
import { RichTextEditor } from '../components/RichTextEditor';
import { useAuth } from '../context/useAuth';
import { ApiError } from '../services/api';
import { createNote, getNote, updateNote } from '../services/notes';
import {
  getDraftKey,
  readDraft,
  removeDraft,
  removeDraftIfUnchanged,
  toCanonicalHtml,
  writeDraft,
} from '../utils/noteDraft';
import type { NoteVersionDto } from '../types/api';
import { extractPlainTextPreview, formatFullNoteDate } from '../utils/notePreview';

const MAX_TITLE_LENGTH = 200;
const MAX_CONTENT_LENGTH = 50_000;

type EditorLoadStatus = 'loading' | 'ready' | 'error';

export function NoteEditorPage(): ReactElement {
  const { id } = useParams<{ id: string }>();
  return <NoteEditorContent key={id ?? 'new'} noteId={id} />;
}

function NoteEditorContent({ noteId }: { noteId?: string }): ReactElement {
  const isEditMode = Boolean(noteId);
  const { user, expireSession } = useAuth();
  const navigate = useNavigate();
  const draftKey = user ? getDraftKey(user.id, noteId) : null;

  // A new note starts from any draft left in this tab (Back, reload, 401).
  const [startDraft] = useState(() => (!noteId && draftKey ? readDraft(draftKey) : null));

  const [loadStatus, setLoadStatus] = useState<EditorLoadStatus>(isEditMode ? 'loading' : 'ready');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [title, setTitle] = useState(startDraft?.title ?? '');
  const [initialTitle, setInitialTitle] = useState('');
  const [initialHtml, setInitialHtml] = useState('');
  const [content, setContent] = useState(startDraft?.content ?? '');
  // What the editor is hydrated with; differs from initialHtml when a draft is restored.
  const [seedHtml, setSeedHtml] = useState(startDraft?.content ?? '');
  const [editorKey, setEditorKey] = useState(0);
  const [draftRestored, setDraftRestored] = useState(startDraft !== null);
  const [historyOpen, setHistoryOpen] = useState(false);
  // The text a restored version replaced, so restoring can be undone.
  const [restored, setRestored] = useState<{
    savedAt: string;
    previous: { title: string; content: string };
  } | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const canonicalInitialHtml = useMemo(() => toCanonicalHtml(initialHtml), [initialHtml]);
  const canonicalContent = useMemo(() => toCanonicalHtml(content), [content]);
  const isDirty = title !== initialTitle || canonicalContent !== canonicalInitialHtml;

  // Keep a recoverable copy of unsaved changes; drop it once nothing is unsaved.
  useEffect(() => {
    if (!draftKey || loadStatus !== 'ready') {
      return;
    }
    if (isDirty) {
      writeDraft(draftKey, { title, content });
    } else {
      removeDraft(draftKey);
    }
  }, [draftKey, loadStatus, isDirty, title, content]);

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
        return;
      }
      if (draftKey) {
        removeDraft(draftKey);
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    document.addEventListener('click', handleLinkClick, true);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      document.removeEventListener('click', handleLinkClick, true);
    };
  }, [isDirty, draftKey]);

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
        setInitialTitle(note.title);
        setInitialHtml(note.content);
        const draft = draftKey ? readDraft(draftKey) : null;
        const hasDraft =
          draft !== null &&
          (draft.title !== note.title ||
            toCanonicalHtml(draft.content) !== toCanonicalHtml(note.content));
        setTitle(hasDraft ? draft.title : note.title);
        setContent(hasDraft ? draft.content : note.content);
        setSeedHtml(hasDraft ? draft.content : note.content);
        setDraftRestored(hasDraft);
        setLoadError(null);
        setLoadStatus('ready');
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
  }, [noteId, draftKey, expireSession]);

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

    const savedDraft = { title, content };
    setIsSaving(true);
    try {
      if (noteId) {
        await updateNote(noteId, { title: trimmedTitle, content });
      } else {
        await createNote({ title: trimmedTitle, content });
      }
      if (draftKey) {
        removeDraftIfUnchanged(draftKey, savedDraft);
      }
      if (isMountedRef.current) {
        void navigate('/notes', { replace: true });
      }
    } catch (error: unknown) {
      if (!isMountedRef.current) {
        return;
      }
      if (error instanceof ApiError && error.status === 401) {
        // The draft effect has already stored unsaved changes for after re-login.
        expireSession();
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

  const showInEditor = (next: { title: string; content: string }): void => {
    setTitle(next.title);
    setContent(next.content);
    setSeedHtml(next.content);
    setEditorKey((prev) => prev + 1);
    setDraftRestored(false);
  };

  const handleDiscardDraft = (): void => {
    if (draftKey) {
      removeDraft(draftKey);
    }
    showInEditor({ title: initialTitle, content: initialHtml });
    setRestored(null);
  };

  // Restoring only fills the editor; nothing is stored until the user saves.
  const handleRestoreVersion = (version: NoteVersionDto): void => {
    setRestored({ savedAt: version.savedAt, previous: { title, content } });
    showInEditor(version);
    setHistoryOpen(false);
  };

  const handleUndoRestore = (): void => {
    if (restored) {
      showInEditor(restored.previous);
      setRestored(null);
    }
  };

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
        {isEditMode && (
          <button
            type="button"
            className="editor-back"
            disabled={isSaving}
            onClick={() => setHistoryOpen(true)}
          >
            <span aria-hidden="true">↺</span>
            <span>History</span>
          </button>
        )}
      </div>

      {historyOpen && noteId && (
        <NoteHistoryDialog
          noteId={noteId}
          current={{ title, content }}
          onRestore={handleRestoreVersion}
          onClose={() => setHistoryOpen(false)}
          onSessionExpired={expireSession}
        />
      )}

      <div className="card card--taped editor-sheet">
        <form
          className="editor-form"
          noValidate
          onSubmit={(e) => {
            void handleSubmit(e);
          }}
        >
          {draftRestored && (
            <div className="alert-banner alert-banner--success" role="status">
              <span aria-hidden="true">✓</span>
              <span>Restored your unsaved changes from earlier.</span>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={isSaving}
                onClick={handleDiscardDraft}
              >
                Discard
              </button>
            </div>
          )}

          {restored && (
            <div className="alert-banner alert-banner--success" role="status">
              <span aria-hidden="true">↺</span>
              <span>
                Showing the version from {formatFullNoteDate(restored.savedAt)}. Save changes to
                keep it.
              </span>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={isSaving}
                onClick={handleUndoRestore}
              >
                Undo
              </button>
            </div>
          )}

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
              key={editorKey}
              id="note-content"
              labelledBy="note-content-label"
              describedBy="editor-status-text"
              initialHtml={seedHtml}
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
