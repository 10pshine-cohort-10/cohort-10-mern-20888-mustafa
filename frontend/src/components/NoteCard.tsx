import { useState, type CSSProperties, type ReactElement } from 'react';
import { Link } from 'react-router-dom';
import type { NoteDto } from '../types/api';
import { extractPlainTextPreview, formatFullNoteDate, formatNoteDate } from '../utils/notePreview';

function getTapeStyle(id: string): CSSProperties {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) {
    hash = (hash * 33 + id.charCodeAt(i)) ^ (i * 17);
  }
  const abs = Math.abs(hash);
  const rotate = ((abs % 7) - 3).toString();
  const offset = (30 + ((abs >> 3) % 41)).toString();
  return {
    '--tape-r': `${rotate}deg`,
    '--tape-x': `${offset}%`,
  } as CSSProperties;
}

export interface NoteCardProps {
  note: NoteDto;
  isDeleting: boolean;
  /** True while another note is being deleted; only one delete runs at a time. */
  deleteDisabled?: boolean;
  onDelete: (id: string) => Promise<void>;
}

export function NoteCard({
  note,
  isDeleting,
  deleteDisabled = false,
  onDelete,
}: NoteCardProps): ReactElement {
  const [confirming, setConfirming] = useState(false);
  const preview = extractPlainTextPreview(note.content);
  const formattedDate = formatNoteDate(note.updatedAt);
  const fullDate = formatFullNoteDate(note.updatedAt);
  const parsedDate = new Date(note.updatedAt);
  const isoAttr = Number.isNaN(parsedDate.getTime()) ? undefined : parsedDate.toISOString();

  const handleConfirmDelete = async (): Promise<void> => {
    await onDelete(note.id);
    setConfirming(false);
  };

  return (
    <li className="note-card-item">
      <article
        className="card card--taped note-card"
        style={getTapeStyle(note.id)}
        aria-busy={isDeleting}
      >
        <Link to={`/notes/${encodeURIComponent(note.id)}/edit`} className="note-card-body-link">
          <h2 className="note-card-title">{note.title}</h2>
          <p
            className={preview ? 'note-card-preview' : 'note-card-preview note-card-preview--empty'}
          >
            {preview || 'No content yet.'}
          </p>
        </Link>

        <footer className="note-card-footer">
          <time className="note-card-date" dateTime={isoAttr} title={fullDate}>
            {formattedDate}
          </time>

          <div className="note-card-actions">
            {confirming ? (
              <div
                className="note-confirm-group"
                role="group"
                aria-label={`Confirm deleting ${note.title}`}
              >
                <span className="note-confirm-label">Tear out page?</span>
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  disabled={isDeleting || deleteDisabled}
                  aria-label={`Confirm delete note ${note.title}`}
                  onClick={() => {
                    void handleConfirmDelete();
                  }}
                >
                  {isDeleting ? 'Deleting...' : 'Confirm'}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={isDeleting}
                  aria-label={`Cancel delete note ${note.title}`}
                  onClick={() => setConfirming(false)}
                >
                  Cancel
                </button>
              </div>
            ) : (
              <div className="note-card-btn-group">
                <Link
                  to={`/notes/${encodeURIComponent(note.id)}/edit`}
                  className="btn btn-ghost btn-sm"
                  aria-label={`Edit note ${note.title}`}
                >
                  Edit
                </Link>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm is-danger"
                  disabled={isDeleting || deleteDisabled}
                  aria-label={`Delete note ${note.title}`}
                  onClick={() => setConfirming(true)}
                >
                  Delete
                </button>
              </div>
            )}
          </div>
        </footer>
      </article>
    </li>
  );
}
