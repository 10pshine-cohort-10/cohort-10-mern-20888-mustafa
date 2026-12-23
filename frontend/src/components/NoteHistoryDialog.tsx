import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { ApiError } from '../services/api';
import { listNoteVersions } from '../services/notes';
import type { NoteVersionDto } from '../types/api';
import { formatFullNoteDate } from '../utils/notePreview';
import { noteHtmlToText } from '../utils/noteText';
import { countWords, diffWords } from '../utils/textDiff';

interface NoteHistoryDialogProps {
  noteId: string;
  /** What is in the editor now; versions are compared with this. */
  current: { title: string; content: string };
  onRestore: (version: NoteVersionDto) => void;
  onClose: () => void;
  onSessionExpired: () => void;
}

function toText(note: { title: string; content: string }): string {
  return `${note.title}\n\n${noteHtmlToText(note.content)}`;
}

/** Earlier saves of a note, with what changed since and a way to bring one back. */
export function NoteHistoryDialog({
  noteId,
  current,
  onRestore,
  onClose,
  onSessionExpired,
}: NoteHistoryDialogProps): ReactElement {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [versions, setVersions] = useState<NoteVersionDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const load = async (): Promise<void> => {
      try {
        const loaded = await listNoteVersions(noteId, controller.signal);
        if (!controller.signal.aborted) {
          setVersions(loaded);
          setSelectedId(loaded[0]?.id ?? null);
        }
      } catch (loadError: unknown) {
        if (controller.signal.aborted) {
          return;
        }
        if (loadError instanceof ApiError && loadError.status === 401) {
          onSessionExpired();
          return;
        }
        setError(
          loadError instanceof ApiError
            ? loadError.message
            : 'Unable to load the history right now. Please try again.',
        );
      }
    };
    void load();
    return () => controller.abort();
  }, [noteId, onSessionExpired]);

  const selected = versions?.find((version) => version.id === selectedId) ?? null;
  const parts = useMemo(
    () => (selected ? diffWords(toText(selected), toText(current)) : []),
    [selected, current],
  );
  const added = countWords(parts, 'added');
  const removed = countWords(parts, 'removed');
  const sameText = parts.every((part) => part.type === 'same');

  return (
    <dialog
      ref={dialogRef}
      className="history-dialog"
      aria-labelledby="history-heading"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) {
          onClose(); // click on the backdrop
        }
      }}
    >
      <div className="history-panel">
        <header className="history-header">
          <h2 id="history-heading" className="history-title">
            Version history
          </h2>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            Close
          </button>
        </header>

        {error && (
          <p className="history-message" role="alert">
            {error}
          </p>
        )}
        {!error && versions === null && (
          <p className="history-message" role="status">
            Loading history...
          </p>
        )}
        {versions?.length === 0 && (
          <p className="history-message">
            No earlier versions yet. Each time you save a change, the version before it is kept
            here.
          </p>
        )}

        {versions && selected && (
          <div className="history-body">
            <ul className="history-list" aria-label="Earlier versions">
              {versions.map((version) => (
                <li key={version.id}>
                  <button
                    type="button"
                    className="history-item"
                    aria-current={version.id === selected.id}
                    onClick={() => setSelectedId(version.id)}
                  >
                    <span className="history-item-date">{formatFullNoteDate(version.savedAt)}</span>
                    <span className="history-item-title">{version.title}</span>
                  </button>
                </li>
              ))}
            </ul>

            <div className="history-detail">
              <p className="history-summary" role="status">
                {sameText ? (
                  selected.content === current.content ? (
                    'Same as the note now.'
                  ) : (
                    'Same words as the note now; only the formatting is different.'
                  )
                ) : (
                  <>
                    Since this version: <ins>+{added} added</ins> <del>−{removed} removed</del>
                  </>
                )}
              </p>
              <div className="history-diff" tabIndex={0} role="region" aria-label="Changes">
                {parts.map((part, index) => {
                  if (part.type === 'added') {
                    return <ins key={index}>{part.text}</ins>;
                  }
                  if (part.type === 'removed') {
                    return <del key={index}>{part.text}</del>;
                  }
                  return <span key={index}>{part.text}</span>;
                })}
              </div>
              <button type="button" className="btn btn-primary" onClick={() => onRestore(selected)}>
                Restore this version
              </button>
            </div>
          </div>
        )}
      </div>
    </dialog>
  );
}
