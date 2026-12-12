import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from '../src/context/AuthContext';
import { NoteEditorPage } from '../src/pages/NoteEditorPage';
import { NotesDashboardPage } from '../src/pages/NotesDashboardPage';
import { ApiError } from '../src/services/api';
import type * as ApiModule from '../src/services/api';
import type * as NotesModule from '../src/services/notes';

// apiRequest is generic, so its mock resolves to unknown and each test supplies the payload.
const mockApiRequest = jest.fn<Promise<unknown>, Parameters<typeof ApiModule.apiRequest>>();
const mockListNotes = jest.fn<
  ReturnType<typeof NotesModule.listNotes>,
  Parameters<typeof NotesModule.listNotes>
>();
const mockDeleteNote = jest.fn<
  ReturnType<typeof NotesModule.deleteNote>,
  Parameters<typeof NotesModule.deleteNote>
>();
const mockCreateNote = jest.fn<
  ReturnType<typeof NotesModule.createNote>,
  Parameters<typeof NotesModule.createNote>
>();

jest.mock('../src/services/api', () => {
  const actual = jest.requireActual<typeof ApiModule>('../src/services/api');
  return {
    ...actual,
    apiRequest: (...args: Parameters<typeof ApiModule.apiRequest>) => mockApiRequest(...args),
  };
});

jest.mock('../src/services/notes', () => ({
  listNotes: (...args: Parameters<typeof NotesModule.listNotes>) => mockListNotes(...args),
  deleteNote: (...args: Parameters<typeof NotesModule.deleteNote>) => mockDeleteNote(...args),
  createNote: (...args: Parameters<typeof NotesModule.createNote>) => mockCreateNote(...args),
  exportNotes: jest.fn(),
  importNotes: jest.fn(),
  getNote: jest.fn(),
  updateNote: jest.fn(),
}));

jest.mock('../src/services/socket', () => ({
  connectNotesSocket: () => ({
    on: jest.fn(),
    off: jest.fn(),
    disconnect: jest.fn(),
  }),
}));

describe('NotesDashboardPage and NoteEditorPage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockApiRequest.mockResolvedValue({
      status: 'success',
      data: {
        user: {
          id: 'u1',
          username: 'dash_user',
          email: 'dash@example.com',
          createdAt: '2026-12-07T00:00:00.000Z',
        },
      },
    });
  });

  it('renders empty state when user has no notes', async () => {
    mockListNotes.mockResolvedValueOnce({
      notes: [],
      pagination: { page: 1, limit: 12, total: 0, totalPages: 0 },
    });

    render(
      <MemoryRouter initialEntries={['/notes']}>
        <AuthProvider>
          <Routes>
            <Route path="/notes" element={<NotesDashboardPage />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Nothing written yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Add to notebook' })).toHaveAttribute(
      'href',
      '/notes/new',
    );
  });

  it('supports inline two-step delete confirmation and error handling', async () => {
    const user = userEvent.setup();
    mockListNotes.mockResolvedValue({
      notes: [
        {
          id: 'note-1',
          title: 'Morning Note',
          content: '<p>Hello world</p>',
          createdAt: '2026-12-07T00:00:00.000Z',
          updatedAt: '2026-12-07T00:00:00.000Z',
        },
      ],
      pagination: { page: 1, limit: 12, total: 1, totalPages: 1 },
    });
    mockDeleteNote.mockRejectedValueOnce(new ApiError(500, 'Delete failed on server'));

    render(
      <MemoryRouter initialEntries={['/notes']}>
        <AuthProvider>
          <Routes>
            <Route path="/notes" element={<NotesDashboardPage />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Morning Note')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Delete note Morning Note' }));
    expect(screen.getByText('Tear out page?')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Confirm delete note Morning Note' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Delete failed on server');
  });

  it('validates empty title in NoteEditorPage and saves valid note', async () => {
    const user = userEvent.setup();
    mockCreateNote.mockResolvedValueOnce({
      id: 'new-1',
      title: 'My New Note',
      content: '',
      createdAt: '2026-12-07T00:00:00.000Z',
      updatedAt: '2026-12-07T00:00:00.000Z',
    });
    mockListNotes.mockResolvedValue({
      notes: [],
      pagination: { page: 1, limit: 12, total: 0, totalPages: 0 },
    });

    render(
      <MemoryRouter initialEntries={['/notes/new']}>
        <AuthProvider>
          <Routes>
            <Route path="/notes/new" element={<NoteEditorPage />} />
            <Route path="/notes" element={<NotesDashboardPage />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    await user.click(await screen.findByRole('button', { name: 'Save note' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Title is required.');

    await user.type(screen.getByLabelText('Title'), 'My New Note');
    await user.click(screen.getByRole('button', { name: 'Save note' }));

    await waitFor(() => {
      expect(mockCreateNote).toHaveBeenCalledWith({ title: 'My New Note', content: '' });
    });
  });
});
