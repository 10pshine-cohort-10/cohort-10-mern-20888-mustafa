export interface ApiSuccessResponse<T> {
  status: 'success';
  data: T;
}

export interface ApiMessageResponse {
  status: 'success';
  message: string;
}

export interface ApiErrorResponse {
  status: 'error';
  message: string;
}

export interface HealthResponse {
  status: 'ok';
}

export interface AuthUser {
  id: string;
  username: string;
  email: string;
  createdAt: string;
}

export interface NoteDto {
  id: string;
  title: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export type NotesSortOption = 'updated' | 'created' | 'title';

export interface NotesListPayload {
  notes: NoteDto[];
  pagination: PaginationMeta;
}

export interface NotePayload {
  note: NoteDto;
}

export interface NoteVersionDto {
  id: string;
  title: string;
  content: string;
  savedAt: string;
}

export interface NoteVersionsPayload {
  versions: NoteVersionDto[];
}

export interface CreateNoteInput {
  title: string;
  content: string;
}

export interface UpdateNoteInput {
  title?: string;
  content?: string;
}

export interface ExportedNoteItem {
  title: string;
  content: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface NotesExportPayload {
  exportedAt: string;
  notes: ExportedNoteItem[];
}

export interface NotesImportPayload {
  importedCount: number;
  notes: NoteDto[];
}
