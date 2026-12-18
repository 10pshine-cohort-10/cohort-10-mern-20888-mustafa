import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ProtectedRoute, PublicOnlyRoute } from '../src/components/ProtectedRoute';
import { AuthProvider } from '../src/context/AuthContext';
import { LoginPage } from '../src/pages/LoginPage';
import { ProfilePage } from '../src/pages/ProfilePage';
import { SignupPage } from '../src/pages/SignupPage';
import { ApiError } from '../src/services/api';
import type * as ApiModule from '../src/services/api';
import type * as NotesModule from '../src/services/notes';

// apiRequest is generic, so its mock resolves to unknown and each test supplies the payload.
const mockApiRequest = jest.fn<Promise<unknown>, Parameters<typeof ApiModule.apiRequest>>();
const mockListNotes = jest.fn<
  ReturnType<typeof NotesModule.listNotes>,
  Parameters<typeof NotesModule.listNotes>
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
}));

jest.mock('../src/services/socket', () => ({
  connectNotesSocket: () => ({
    on: jest.fn(),
    off: jest.fn(),
    disconnect: jest.fn(),
  }),
}));

describe('Auth flows, ProtectedRoute, and ProfilePage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('redirects unauthenticated users from protected route to /login and preserves location', async () => {
    mockApiRequest.mockRejectedValueOnce(new ApiError(401, 'Please log in to continue'));

    render(
      <MemoryRouter initialEntries={['/notes?test=1']}>
        <AuthProvider>
          <Routes>
            <Route element={<ProtectedRoute />}>
              <Route path="/notes" element={<div>Notes View</div>} />
            </Route>
            <Route element={<PublicOnlyRoute />}>
              <Route path="/login" element={<LoginPage />} />
            </Route>
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByRole('button', { name: 'Log in' })).toBeInTheDocument();
  });

  it('logs in and returns the user to the page they first asked for', async () => {
    mockApiRequest
      .mockRejectedValueOnce(new ApiError(401, 'Please log in to continue'))
      .mockResolvedValueOnce({
        status: 'success',
        data: {
          user: {
            id: '507f1f77bcf86cd799439011',
            username: 'reader',
            email: 'reader@example.com',
            createdAt: '2026-12-01T00:00:00.000Z',
          },
        },
      });

    render(
      <MemoryRouter initialEntries={['/notes?page=2']}>
        <AuthProvider>
          <Routes>
            <Route element={<ProtectedRoute />}>
              <Route path="/notes" element={<div>Notes View</div>} />
            </Route>
            <Route element={<PublicOnlyRoute />}>
              <Route path="/login" element={<LoginPage />} />
            </Route>
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    const user = userEvent.setup();
    try {
      await user.type(await screen.findByLabelText('Email'), 'reader@example.com');
      await user.type(screen.getByLabelText('Password'), 'Str0ng!Passw0rd');
      await user.click(screen.getByRole('button', { name: 'Log in' }));

      expect(await screen.findByText('Notes View')).toBeInTheDocument();
      expect(mockApiRequest).toHaveBeenLastCalledWith(
        '/api/auth/login',
        expect.objectContaining({ method: 'POST' }),
      );
    } catch (error: unknown) {
      // rethrow with context so the test still fails with the original cause
      throw new Error('Login redirect test failed', { cause: error });
    }
  });

  it('handles Bug 1 (signup succeeds, follow-up login fails) by redirecting to /login with notice', async () => {
    const user = userEvent.setup();
    mockApiRequest.mockImplementation(async (path: string) => {
      if (path === '/api/auth/me') {
        throw new ApiError(401, 'Please log in to continue');
      }
      if (path === '/api/auth/signup') {
        return {
          status: 'success',
          data: {
            user: {
              id: 'u1',
              username: 'writer_1',
              email: 'writer@example.com',
              createdAt: '2026-12-07T00:00:00.000Z',
            },
          },
        };
      }
      if (path === '/api/auth/login') {
        throw new ApiError(429, 'Too many requests');
      }
      throw new Error(`Unexpected path: ${path}`);
    });

    render(
      <MemoryRouter initialEntries={['/signup']}>
        <AuthProvider>
          <Routes>
            <Route element={<PublicOnlyRoute />}>
              <Route path="/signup" element={<SignupPage />} />
              <Route path="/login" element={<LoginPage />} />
            </Route>
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    await user.type(await screen.findByLabelText('Username'), 'writer_1');
    await user.type(screen.getByLabelText('Email'), 'writer@example.com');
    await user.type(screen.getByLabelText('Password'), 'ComplexPass!99');
    await user.type(screen.getByLabelText('Confirm password'), 'ComplexPass!99');
    await user.click(screen.getByRole('button', { name: 'Sign up' }));

    expect(
      await screen.findByText('Account created! Please log in to continue.'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveValue('writer@example.com');
    expect(screen.getByLabelText('Password')).toHaveValue('');
  });

  it('renders ProfilePage with user details and note count', async () => {
    mockApiRequest.mockResolvedValueOnce({
      status: 'success',
      data: {
        user: {
          id: 'u1',
          username: 'profile_user',
          email: 'profile@example.com',
          createdAt: '2026-12-07T00:00:00.000Z',
        },
      },
    });
    mockListNotes.mockResolvedValueOnce({
      notes: [],
      pagination: { page: 1, limit: 1, total: 7, totalPages: 7 },
    });

    render(
      <MemoryRouter initialEntries={['/profile']}>
        <AuthProvider>
          <Routes>
            <Route element={<ProtectedRoute />}>
              <Route path="/profile" element={<ProfilePage />} />
            </Route>
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'profile_user' })).toBeInTheDocument();
    });
    expect(screen.getByText('profile@example.com')).toBeInTheDocument();
    expect(await screen.findByText('7')).toBeInTheDocument();
  });
});
