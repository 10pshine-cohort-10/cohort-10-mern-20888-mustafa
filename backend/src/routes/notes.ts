import { Router } from 'express';
import type { Request, Response } from 'express';
import { Error as MongooseError, Types } from 'mongoose';
import type { z } from 'zod';
import { logger } from '../config/logger';
import { getAuthUser, requireAuth } from '../middleware/requireAuth';
import { Note } from '../models/Note';
import { MAX_VERSIONS_PER_NOTE } from '../models/NoteVersion';
import { emitNotesChanged } from '../realtime/socket';
import {
  createNoteSchema,
  importNotesSchema,
  listNotesQuerySchema,
  objectIdSchema,
  updateNoteSchema,
  type NotesSortOption,
} from '../schemas/notes';
import { AppError } from '../utils/AppError';
import { sanitizeRichText, toNoteResponse } from '../utils/sanitize';

export const notesRouter = Router();

notesRouter.use(requireAuth);

function parseWithSchema<T>(schema: z.ZodType<T>, input: unknown, fallbackMessage?: string): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    const message =
      fallbackMessage ?? [...new Set(parsed.error.issues.map((issue) => issue.message))].join('. ');
    throw new AppError(400, message);
  }
  return parsed.data;
}

function parseNoteId(rawId: unknown): string {
  return parseWithSchema(objectIdSchema, rawId, 'Invalid note id');
}

function handleNoteDbError(error: unknown): never {
  if (error instanceof MongooseError.CastError) {
    throw new AppError(400, 'Invalid note id');
  }
  throw error;
}

notesRouter.post('/', async (req: Request, res: Response): Promise<void> => {
  const { title, content } = parseWithSchema(createNoteSchema, req.body);
  const user = getAuthUser(res);

  try {
    const note = await Note.create({
      userId: user.id,
      title,
      content,
    });
    emitNotesChanged(user.id, { action: 'created' });

    res.status(201).json({
      status: 'success',
      data: { note: toNoteResponse(note) },
    });
  } catch (error: unknown) {
    handleNoteDbError(error);
  }
});

const NOTES_SORT_MAP: Record<NotesSortOption, Record<string, 1 | -1>> = {
  updated: { updatedAt: -1, _id: -1 },
  created: { createdAt: -1, _id: -1 },
  title: { title: 1, updatedAt: -1, _id: -1 },
};

function escapeRegexLiteral(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

notesRouter.get('/', async (req: Request, res: Response): Promise<void> => {
  const {
    page,
    limit,
    q = '',
    sort = 'updated',
  } = parseWithSchema(listNotesQuerySchema, req.query);
  const user = getAuthUser(res);
  const skip = (page - 1) * limit;

  const filter: { userId: string; $or?: Array<Record<string, RegExp>> } = { userId: user.id };
  if (q.length > 0) {
    const pattern = new RegExp(escapeRegexLiteral(q), 'i');
    filter.$or = [{ title: pattern }, { content: pattern }];
  }

  res.set('Cache-Control', 'no-store');

  try {
    const [notes, total] = await Promise.all([
      Note.find(filter).sort(NOTES_SORT_MAP[sort]).skip(skip).limit(limit).lean(),
      Note.countDocuments(filter),
    ]);

    const totalPages = total === 0 ? 0 : Math.ceil(total / limit);

    res.status(200).json({
      status: 'success',
      data: {
        notes: notes.map(toNoteResponse),
        pagination: { page, limit, total, totalPages },
      },
    });
  } catch (error: unknown) {
    handleNoteDbError(error);
  }
});

notesRouter.get('/export', async (_req: Request, res: Response): Promise<void> => {
  const user = getAuthUser(res);
  res.set('Cache-Control', 'no-store');

  try {
    // Export every note the user owns; a capped export would silently drop data.
    const notes = await Note.find({ userId: user.id }).sort({ updatedAt: -1, _id: -1 }).lean();

    res.status(200).json({
      status: 'success',
      data: {
        exportedAt: new Date().toISOString(),
        notes: notes.map((note) => {
          const clean = toNoteResponse(note);
          return {
            title: clean.title,
            content: clean.content,
            createdAt: clean.createdAt,
            updatedAt: clean.updatedAt,
          };
        }),
      },
    });
  } catch (error: unknown) {
    handleNoteDbError(error);
  }
});

notesRouter.post('/import', async (req: Request, res: Response): Promise<void> => {
  const { notes, expectedUserId } = parseWithSchema(importNotesSchema, req.body);
  const user = getAuthUser(res);

  if (expectedUserId !== undefined && expectedUserId !== user.id) {
    throw new AppError(409, 'A different account is now signed in, so the import was stopped.');
  }

  // Ids are assigned up front so a batch that fails part-way can be rolled back:
  // each batch is then all-or-nothing and the reported count is exact.
  const docs = notes.map((item) => ({
    _id: new Types.ObjectId(),
    userId: user.id,
    title: item.title,
    content: item.content,
  }));

  try {
    const created = await Note.insertMany(docs, { ordered: true });
    emitNotesChanged(user.id, { action: 'imported' });

    res.status(201).json({
      status: 'success',
      data: {
        importedCount: created.length,
        notes: created.map(toNoteResponse),
      },
    });
  } catch (error: unknown) {
    await Note.deleteMany({ _id: { $in: docs.map((doc) => doc._id) }, userId: user.id }).catch(
      (rollbackError: unknown) => {
        logger.error({ err: rollbackError }, 'Failed to roll back a partial import batch');
        // Some notes from this batch may remain, so let open tabs refetch the truth.
        emitNotesChanged(user.id, { action: 'imported' });
      },
    );
    handleNoteDbError(error);
  }
});

notesRouter.get('/:id', async (req: Request, res: Response): Promise<void> => {
  const noteId = parseNoteId(req.params.id);
  const user = getAuthUser(res);

  res.set('Cache-Control', 'no-store');

  try {
    const note = await Note.findOne({ _id: noteId, userId: user.id }).lean();
    if (!note) {
      throw new AppError(404, 'Note not found');
    }

    res.status(200).json({
      status: 'success',
      data: { note: toNoteResponse(note) },
    });
  } catch (error: unknown) {
    handleNoteDbError(error);
  }
});

notesRouter.get('/:id/versions', async (req: Request, res: Response): Promise<void> => {
  const noteId = parseNoteId(req.params.id);
  const user = getAuthUser(res);
  res.set('Cache-Control', 'no-store');

  try {
    const note = await Note.findOne({ _id: noteId, userId: user.id }).select('+history').lean();
    if (!note) {
      throw new AppError(404, 'Note not found');
    }

    res.status(200).json({
      status: 'success',
      data: {
        versions: (note.history ?? []).map((version) => ({
          id: version._id.toString(),
          title: version.title,
          content: sanitizeRichText(version.content),
          savedAt: version.savedAt,
        })),
      },
    });
  } catch (error: unknown) {
    handleNoteDbError(error);
  }
});

notesRouter.patch('/:id', async (req: Request, res: Response): Promise<void> => {
  const noteId = parseNoteId(req.params.id);
  const { title, content } = parseWithSchema(updateNoteSchema, req.body);
  const user = getAuthUser(res);

  // $literal keeps text such as "$title" from being read as a field name.
  const fields: { title?: object; content?: object } = {};
  if (title !== undefined) fields.title = { $literal: title };
  if (content !== undefined) fields.content = { $literal: content };
  const isChanged = {
    $or: Object.entries(fields).map(([field, value]) => ({ $ne: [`$${field}`, value] })),
  };
  const replaced = {
    _id: new Types.ObjectId(),
    title: '$title',
    content: { $ifNull: ['$content', ''] },
    savedAt: '$updatedAt',
  };
  const history = { $ifNull: ['$history', []] };

  try {
    // One atomic update saves the note and keeps the text it replaced, so
    // simultaneous saves or a delete can't lose, duplicate or orphan a version.
    const note = await Note.findOneAndUpdate(
      { _id: noteId, userId: user.id },
      [
        {
          $set: {
            ...fields,
            updatedAt: new Date(),
            history: {
              $cond: [
                isChanged,
                { $slice: [{ $concatArrays: [[replaced], history] }, MAX_VERSIONS_PER_NOTE] },
                history,
              ],
            },
          },
        },
      ],
      { returnDocument: 'after', updatePipeline: true, timestamps: false },
    ).lean();

    if (!note) {
      throw new AppError(404, 'Note not found');
    }
    emitNotesChanged(user.id, { action: 'updated' });

    res.status(200).json({
      status: 'success',
      data: { note: toNoteResponse(note) },
    });
  } catch (error: unknown) {
    handleNoteDbError(error);
  }
});

notesRouter.delete('/:id', async (req: Request, res: Response): Promise<void> => {
  const noteId = parseNoteId(req.params.id);
  const user = getAuthUser(res);

  try {
    const note = await Note.findOneAndDelete({ _id: noteId, userId: user.id }).lean();
    if (!note) {
      throw new AppError(404, 'Note not found');
    }
    emitNotesChanged(user.id, { action: 'deleted' });

    res.status(200).json({
      status: 'success',
      message: 'Note deleted',
    });
  } catch (error: unknown) {
    handleNoteDbError(error);
  }
});
