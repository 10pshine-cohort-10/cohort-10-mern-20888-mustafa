import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { ApiError, apiRequest } from '../services/api';
import type { ApiMessageResponse, ApiSuccessResponse, AuthUser } from '../types/api';

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';

export interface LoginInput {
  email: string;
  password: string;
}

export interface SignupInput {
  username: string;
  email: string;
  password: string;
}

export interface AuthContextValue {
  user: AuthUser | null;
  status: AuthStatus;
  login: (input: LoginInput) => Promise<AuthUser>;
  signup: (input: SignupInput) => Promise<AuthUser>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

interface AuthUserPayload {
  user: AuthUser;
}

export function AuthProvider({ children }: { children: ReactNode }): ReactElement {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [status, setStatus] = useState<AuthStatus>('loading');
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    const controller = new AbortController();

    async function restoreSession(): Promise<void> {
      try {
        const res = await apiRequest<ApiSuccessResponse<AuthUserPayload>>('/api/auth/me', {
          method: 'GET',
          signal: controller.signal,
        });
        if (!isMountedRef.current || controller.signal.aborted) {
          return;
        }
        setUser(res.data.user);
        setStatus('authenticated');
      } catch (error: unknown) {
        if (!isMountedRef.current || controller.signal.aborted) {
          return;
        }
        // 401 means there is no active session, not an unexpected error.
        if (!(error instanceof ApiError && error.status === 401)) {
          // Non-401 failures still leave the user unauthenticated on initial load.
        }
        setUser(null);
        setStatus('unauthenticated');
      }
    }

    void restoreSession();

    return () => {
      isMountedRef.current = false;
      controller.abort();
    };
  }, []);

  const login = useCallback(async (input: LoginInput): Promise<AuthUser> => {
    const res = await apiRequest<ApiSuccessResponse<AuthUserPayload>>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    if (isMountedRef.current) {
      setUser(res.data.user);
      setStatus('authenticated');
    }
    return res.data.user;
  }, []);

  const signup = useCallback(async (input: SignupInput): Promise<AuthUser> => {
    await apiRequest<ApiSuccessResponse<AuthUserPayload>>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    // /api/auth/signup creates the account without setting the session cookie,
    // so log in right after to establish the HttpOnly cookie session.
    const loginRes = await apiRequest<ApiSuccessResponse<AuthUserPayload>>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: input.email, password: input.password }),
    });
    if (isMountedRef.current) {
      setUser(loginRes.data.user);
      setStatus('authenticated');
    }
    return loginRes.data.user;
  }, []);

  const logout = useCallback(async (): Promise<void> => {
    try {
      await apiRequest<ApiMessageResponse>('/api/auth/logout', {
        method: 'POST',
      });
    } finally {
      if (isMountedRef.current) {
        setUser(null);
        setStatus('unauthenticated');
      }
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      status,
      login,
      signup,
      logout,
    }),
    [user, status, login, signup, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
