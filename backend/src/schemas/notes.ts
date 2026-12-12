import { z } from 'zod';
import { sanitizeRichText } from '../utils/sanitize';

export const MAX_NOTE_TITLE_LENGTH = 200;
export const MAX_NOTE_CONTENT_LENGTH = 50_000;

export const objectIdSchema = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid note id');

const sanitizedContentSchema = z
  .string()
  .max(
    MAX_NOTE_CONTENT_LENGTH,
    `Content must be at most ${MAX_NOTE_CONTENT_LENGTH.toLocaleString('en-US')} characters`,
  )
  .transform((value: string): string => sanitizeRichText(value))
  .refine(
    (sanitized: string): boolean => sanitized.length <= MAX_NOTE_CONTENT_LENGTH,
    `Content must be at most ${MAX_NOTE_CONTENT_LENGTH.toLocaleString('en-US')} characters after sanitization`,
  );

export const createNoteSchema = z.strictObject({
  title: z
    .string()
    .trim()
    .min(1, 'Title is required')
    .max(MAX_NOTE_TITLE_LENGTH, `Title must be at most ${MAX_NOTE_TITLE_LENGTH} characters`),
  content: sanitizedContentSchema.default(''),
});

export const updateNoteSchema = z
  .strictObject({
    title: z
      .string()
      .trim()
      .min(1, 'Title cannot be empty')
      .max(MAX_NOTE_TITLE_LENGTH, `Title must be at most ${MAX_NOTE_TITLE_LENGTH} characters`)
      .optional(),
    content: sanitizedContentSchema.optional(),
  })
  .refine((data) => data.title !== undefined || data.content !== undefined, {
    message: 'Provide a title or content to update',
  });

export const NOTES_SORT_VALUES = ['updated', 'created', 'title'] as const;
export type NotesSortOption = (typeof NOTES_SORT_VALUES)[number];

export const listNotesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  q: z.string().trim().max(100).optional(),
  sort: z.enum(NOTES_SORT_VALUES).optional(),
});

export const importNotesSchema = z.strictObject({
  notes: z
    .array(createNoteSchema)
    .min(1, 'Provide at least 1 note to import')
    .max(100, 'Cannot import more than 100 notes at once'),
  // Account that started the import, so a batch can't land in another account
  // if a different user logs in (in another tab) while the import is running.
  expectedUserId: z
    .string()
    .regex(/^[0-9a-f]{24}$/i, 'Invalid account id')
    .optional(),
});

export type CreateNoteInput = z.infer<typeof createNoteSchema>;
export type UpdateNoteInput = z.infer<typeof updateNoteSchema>;
export type ListNotesQuery = z.infer<typeof listNotesQuerySchema>;
export type ImportNotesInput = z.infer<typeof importNotesSchema>;
