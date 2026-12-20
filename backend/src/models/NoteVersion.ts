import { Schema, Types, model } from 'mongoose';

/** How many earlier versions are kept for each note; older ones are removed. */
export const MAX_VERSIONS_PER_NOTE = 20;

export interface INoteVersion {
  noteId: Types.ObjectId;
  userId: Types.ObjectId;
  title: string;
  content: string;
  /** When this version was saved by the user (not when it was replaced). */
  savedAt: Date;
}

const noteVersionSchema = new Schema<INoteVersion>({
  noteId: { type: Schema.Types.ObjectId, ref: 'Note', required: true },
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  title: { type: String, required: true, maxlength: 200 },
  content: { type: String, default: '', maxlength: 50_000 },
  savedAt: { type: Date, required: true },
});

// newest-first history of one note
noteVersionSchema.index({ noteId: 1, savedAt: -1, _id: -1 });

export const NoteVersion = model<INoteVersion>('NoteVersion', noteVersionSchema);
