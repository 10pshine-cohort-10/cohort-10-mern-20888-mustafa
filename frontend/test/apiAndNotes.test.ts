import { ApiError, apiRequest } from '../src/services/api';
import {
  createNote,
  deleteNote,
  exportNotes,
  getNote,
  importNotes,
  listNotes,
  updateNote,
} from '../src/services/notes';

describe('api and notes services', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('sends credentials: include and surfaces ApiError messages', async () => {
    globalThis.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 401,
      statusText: 'Unauthorized',
      json: async () => ({ status: 'error', message: 'Please log in to continue' }),
    } as unknown as Response);

    await expect(apiRequest('/api/auth/me')).rejects.toEqual(
      expect.objectContaining({ status: 401, message: 'Please log in to continue' }),
    );
    expect(globalThis.fetch).toHaveBeenCalledWith(
      expect.stringMatching(/\/api\/auth\/me$/),
      expect.objectContaining({ credentials: 'include' }),
    );
  });

  it('maps network failures to ApiError with status 0', async () => {
    globalThis.fetch = jest.fn().mockRejectedValue(new Error('offline'));

    await expect(apiRequest('/api/health')).rejects.toBeInstanceOf(ApiError);
    await expect(apiRequest('/api/health')).rejects.toMatchObject({ status: 0 });
  });

  it('calls notes CRUD, search/sort, and export/import endpoints', async () => {
    const sampleNote = {
      id: 'n1',
      title: 'Title',
      content: '<p>Body</p>',
      createdAt: '2026-12-07T00:00:00.000Z',
      updatedAt: '2026-12-07T00:00:00.000Z',
    };

    const fetchMock = jest.fn().mockImplementation(async (url: string) => {
      if (url.includes('/api/notes/export')) {
        return {
          ok: true,
          json: async () => ({
            status: 'success',
            data: { exportedAt: '2026-12-07T00:00:00.000Z', notes: [sampleNote] },
          }),
        } as unknown as Response;
      }
      if (url.includes('/api/notes/import')) {
        return {
          ok: true,
          json: async () => ({
            status: 'success',
            data: { importedCount: 1, notes: [sampleNote] },
          }),
        } as unknown as Response;
      }
      if (url.includes('/api/notes?')) {
        return {
          ok: true,
          json: async () => ({
            status: 'success',
            data: {
              notes: [sampleNote],
              pagination: { page: 1, limit: 12, total: 1, totalPages: 1 },
            },
          }),
        } as unknown as Response;
      }
      if (url.endsWith('/api/notes/n1')) {
        return {
          ok: true,
          json: async () => ({ status: 'success', data: { note: sampleNote } }),
        } as unknown as Response;
      }
      return {
        ok: true,
        json: async () => ({ status: 'success', data: { note: sampleNote } }),
      } as unknown as Response;
    });
    globalThis.fetch = fetchMock;

    const listed = await listNotes(1, 12, undefined, { q: 'coffee', sort: 'title' });
    expect(listed.notes).toHaveLength(1);
    expect(fetchMock.mock.calls[0]?.[0]).toContain('q=coffee&sort=title');

    expect((await getNote('n1')).id).toBe('n1');
    expect((await createNote({ title: 'Title', content: '<p>Body</p>' })).id).toBe('n1');
    expect((await updateNote('n1', { title: 'Updated' })).id).toBe('n1');
    await expect(deleteNote('n1')).resolves.toBeUndefined();
    expect((await exportNotes()).notes).toHaveLength(1);
    expect((await importNotes([{ title: 'Title', content: '' }])).importedCount).toBe(1);
  });
});
