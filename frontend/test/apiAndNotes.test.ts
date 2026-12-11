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

    const ok = (data: unknown): Response =>
      ({ ok: true, json: async () => ({ status: 'success', data }) }) as unknown as Response;

    // Only the exact method + path each service should call gets a response;
    // anything else fails the test, so a wrong URL or verb can't pass silently.
    const fetchMock = jest.fn(async (input: string, init?: RequestInit): Promise<Response> => {
      const { pathname } = new URL(input, 'http://localhost');
      const route = `${init?.method ?? 'GET'} ${pathname}`;
      switch (route) {
        case 'GET /api/notes':
          return ok({
            notes: [sampleNote],
            pagination: { page: 1, limit: 12, total: 1, totalPages: 1 },
          });
        case 'GET /api/notes/n1':
        case 'POST /api/notes':
        case 'PATCH /api/notes/n1':
          return ok({ note: sampleNote });
        case 'DELETE /api/notes/n1':
          return ok(undefined);
        case 'GET /api/notes/export':
          return ok({ exportedAt: '2026-12-07T00:00:00.000Z', notes: [sampleNote] });
        case 'POST /api/notes/import':
          return ok({ importedCount: 1, notes: [sampleNote] });
        default:
          throw new Error(`Unexpected request: ${route}`);
      }
    });
    const sentBody = (method: string, path: string): unknown => {
      const call = fetchMock.mock.calls.find(
        ([url, init]) =>
          init?.method === method && new URL(url, 'http://localhost').pathname === path,
      );
      return call?.[1]?.body === undefined ? undefined : JSON.parse(String(call[1].body));
    };
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const listed = await listNotes(1, 12, undefined, { q: 'coffee', sort: 'title' });
    expect(listed.notes).toHaveLength(1);
    expect(fetchMock.mock.calls[0]?.[0]).toContain('q=coffee&sort=title');

    expect((await getNote('n1')).id).toBe('n1');
    expect((await createNote({ title: 'Title', content: '<p>Body</p>' })).id).toBe('n1');
    expect((await updateNote('n1', { title: 'Updated' })).id).toBe('n1');
    await expect(deleteNote('n1')).resolves.toBeUndefined();
    expect((await exportNotes()).notes).toHaveLength(1);
    expect((await importNotes([{ title: 'Title', content: '' }])).importedCount).toBe(1);

    expect(sentBody('POST', '/api/notes')).toEqual({ title: 'Title', content: '<p>Body</p>' });
    expect(sentBody('PATCH', '/api/notes/n1')).toEqual({ title: 'Updated' });
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/api\/notes\/n1$/),
      expect.objectContaining({ method: 'DELETE' }),
    );
    expect(sentBody('POST', '/api/notes/import')).toEqual({
      notes: [{ title: 'Title', content: '' }],
    });
    expect(fetchMock).toHaveBeenCalledTimes(7);
  });
});
