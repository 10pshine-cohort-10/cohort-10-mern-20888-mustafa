import { useState, type ReactElement } from 'react';
import type { NoteDto } from '../types/api';
import { extractPlainTextPreview, formatNoteDate } from '../utils/notePreview';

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
  const parsedDate = new Date(note.updatedAt);
  const isoAttr = Number.isNaN(parsedDate.getTime()) ? undefined : parsedDate.toISOString();

  const handleConfirmDelete = async (): Promise<void> => {
    await onDelete(note.id);
    setConfirming(false);
  };

  return (
    <li className="note-card-item">
      <article className="card card--taped note-card" aria-busy={isDeleting}>
        <h2 className="note-card-title">{note.title}</h2>
        <p className={preview ? 'note-card-preview' : 'note-card-preview note-card-preview--empty'}>
          {preview || 'No content yet.'}
        </p>

        <footer className="note-card-footer">
          <time className="note-card-date" dateTime={isoAttr}>
            Updated {formattedDate}
          </time>

          <div className="note-card-actions">
            {confirming ? (
              <div
                className="note-confirm-group"
                role="group"
                aria-label={`Confirm deleting ${note.title}`}
              >
                <span className="note-confirm-label">Delete?</span>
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
                  className="btn btn-secondary btn-sm"
                  disabled={isDeleting}
                  aria-label={`Cancel delete note ${note.title}`}
                  onClick={() => setConfirming(false)}
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={isDeleting || deleteDisabled}
                aria-label={`Delete note ${note.title}`}
                onClick={() => setConfirming(true)}
              >
                Delete
              </button>
            )}
          </div>
        </footer>
      </article>
    </li>
  );
}
