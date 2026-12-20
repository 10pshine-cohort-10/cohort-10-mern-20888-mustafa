import { Schema, Types, model } from 'mongoose';
import { noteVersionSchema, type INoteVersion } from './NoteVersion';

export interface INote {
  userId: Types.ObjectId;
  title: string;
  content: string;
  /** Earlier versions, newest first. Only loaded with `.select('+history')`. */
  history?: INoteVersion[];
  createdAt: Date;
  updatedAt: Date;
}

const noteSchema = new Schema<INote>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 200,
    },
    content: {
      type: String,
      default: '',
      maxlength: 50_000,
    },
    // Kept inside the note, so saving, trimming and deleting history are always
    // one step with the note itself and nothing can be left behind.
    history: {
      type: [noteVersionSchema],
      select: false,
    },
  },
  { timestamps: true },
);

// speeds up owner-scoped note listings ordered by most recently updated
noteSchema.index({ userId: 1, updatedAt: -1, _id: -1 });

export const Note = model<INote>('Note', noteSchema);
