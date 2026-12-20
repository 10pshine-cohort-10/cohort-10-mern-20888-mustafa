import { Schema, Types } from 'mongoose';

/** How many earlier versions are kept for each note; older ones are dropped. */
export const MAX_VERSIONS_PER_NOTE = 20;

export interface INoteVersion {
  _id: Types.ObjectId;
  title: string;
  content: string;
  /** When the user saved this version (not when it was replaced). */
  savedAt: Date;
}

// Stored inside the note it belongs to, see `history` in Note.ts.
export const noteVersionSchema = new Schema<INoteVersion>({
  title: { type: String, required: true, maxlength: 200 },
  content: { type: String, default: '', maxlength: 50_000 },
  savedAt: { type: Date, required: true },
});
