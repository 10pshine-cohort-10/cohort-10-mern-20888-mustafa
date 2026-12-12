import { apiRequest } from './api';
import type {
  ApiMessageResponse,
  ApiSuccessResponse,
  CreateNoteInput,
  NoteDto,
  NotePayload,
  NotesListPayload,
  UpdateNoteInput,
} from '../types/api';

export async function listNotes(
  page: number,
  limit: number,
  signal?: AbortSignal,
): Promise<NotesListPayload> {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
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

export async function deleteNote(id: string, signal?: AbortSignal): Promise<void> {
  await apiRequest<ApiMessageResponse>(`/api/notes/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    signal,
  });
}
