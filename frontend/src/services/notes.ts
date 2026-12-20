import { apiRequest } from './api';
import type {
  ApiMessageResponse,
  ApiSuccessResponse,
  CreateNoteInput,
  NoteDto,
  NotePayload,
  NotesExportPayload,
  NotesImportPayload,
  NotesListPayload,
  NotesSortOption,
  NoteVersionDto,
  NoteVersionsPayload,
  UpdateNoteInput,
} from '../types/api';

export interface ListNotesOptions {
  q?: string;
  sort?: NotesSortOption;
}

export async function listNotes(
  page: number,
  limit: number,
  signal?: AbortSignal,
  options?: ListNotesOptions,
): Promise<NotesListPayload> {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  const trimmedQuery = options?.q?.trim();
  if (trimmedQuery) {
    params.set('q', trimmedQuery);
  }
  if (options?.sort) {
    params.set('sort', options.sort);
  }
  const res = await apiRequest<ApiSuccessResponse<NotesListPayload>>(
    `/api/notes?${params.toString()}`,
    {
      method: 'GET',
      signal,
    },
  );
  return res.data;
}

export async function getNote(id: string, signal?: AbortSignal): Promise<NoteDto> {
  const res = await apiRequest<ApiSuccessResponse<NotePayload>>(
    `/api/notes/${encodeURIComponent(id)}`,
    {
      method: 'GET',
      signal,
    },
  );
  return res.data.note;
}

export async function createNote(input: CreateNoteInput, signal?: AbortSignal): Promise<NoteDto> {
  const res = await apiRequest<ApiSuccessResponse<NotePayload>>('/api/notes', {
    method: 'POST',
    body: JSON.stringify(input),
    signal,
  });
  return res.data.note;
}

export async function updateNote(
  id: string,
  input: UpdateNoteInput,
  signal?: AbortSignal,
): Promise<NoteDto> {
  const res = await apiRequest<ApiSuccessResponse<NotePayload>>(
    `/api/notes/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(input),
      signal,
    },
  );
  return res.data.note;
}

export async function listNoteVersions(
  id: string,
  signal?: AbortSignal,
): Promise<NoteVersionDto[]> {
  const res = await apiRequest<ApiSuccessResponse<NoteVersionsPayload>>(
    `/api/notes/${encodeURIComponent(id)}/versions`,
    {
      method: 'GET',
      signal,
    },
  );
  return res.data.versions;
}

export async function deleteNote(id: string, signal?: AbortSignal): Promise<void> {
  await apiRequest<ApiMessageResponse>(`/api/notes/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    signal,
  });
}

export async function exportNotes(signal?: AbortSignal): Promise<NotesExportPayload> {
  const res = await apiRequest<ApiSuccessResponse<NotesExportPayload>>('/api/notes/export', {
    method: 'GET',
    signal,
  });
  return res.data;
}

export async function importNotes(
  notes: CreateNoteInput[],
  signal?: AbortSignal,
  expectedUserId?: string,
): Promise<NotesImportPayload> {
  const res = await apiRequest<ApiSuccessResponse<NotesImportPayload>>('/api/notes/import', {
    method: 'POST',
    body: JSON.stringify({ notes, expectedUserId }),
    signal,
  });
  return res.data;
}
