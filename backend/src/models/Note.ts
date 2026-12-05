import { Schema, Types, model } from 'mongoose';

export interface INote {
  userId: Types.ObjectId;
  title: string;
  content: string;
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
  },
  { timestamps: true },
);

// speeds up owner-scoped note listings ordered by most recently updated
noteSchema.index({ userId: 1, updatedAt: -1, _id: -1 });

export const Note = model<INote>('Note', noteSchema);
