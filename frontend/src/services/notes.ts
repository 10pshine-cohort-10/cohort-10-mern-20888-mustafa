import { apiRequest } from './api';
import type { ApiMessageResponse, ApiSuccessResponse, NotesListPayload } from '../types/api';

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

export async function deleteNote(id: string, signal?: AbortSignal): Promise<void> {
  await apiRequest<ApiMessageResponse>(`/api/notes/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    signal,
  });
}
