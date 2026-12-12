import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { ApiError, apiRequest } from '../services/api';
import type { ApiMessageResponse, ApiSuccessResponse, AuthUser } from '../types/api';
import {
  AuthContext,
  type AuthContextValue,
  type AuthStatus,
  type LoginInput,
  type SignupInput,
  type SignupResult,
} from './authContext';

interface AuthUserPayload {
  user: AuthUser;
}

export function AuthProvider({ children }: { children: ReactNode }): ReactElement {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [status, setStatus] = useState<AuthStatus>('loading');
  const isMountedRef = useRef(true);
  // Bumped on every login/expiry so a slow logout can't clear a newer session.
  const sessionVersionRef = useRef(0);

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
        // Only a confirmed 401 establishes the signed-out state; keep transient
        // failures unresolved so a valid session is not treated as logged out.
        if (error instanceof ApiError && error.status === 401) {
          setUser(null);
          setStatus('unauthenticated');
        }
      }
    }

    void restoreSession();

    return () => {
      isMountedRef.current = false;
      controller.abort();
    };
  }, []);

  const pendingLogoutRef = useRef<Promise<void> | null>(null);

  // A logout still in flight could clear the cookie a newer login just set,
  // so logins wait for it to finish first (its failure doesn't matter here).
  const waitForPendingLogout = async (): Promise<void> => {
    await pendingLogoutRef.current?.catch(() => undefined);
  };

  const login = useCallback(async (input: LoginInput): Promise<AuthUser> => {
    await waitForPendingLogout();
    const res = await apiRequest<ApiSuccessResponse<AuthUserPayload>>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    sessionVersionRef.current += 1;
    if (isMountedRef.current) {
      setUser(res.data.user);
      setStatus('authenticated');
    }
    return res.data.user;
  }, []);

  const signup = useCallback(async (input: SignupInput): Promise<SignupResult> => {
    const signupRes = await apiRequest<ApiSuccessResponse<AuthUserPayload>>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    // /api/auth/signup creates the account without setting the session cookie,
    // so log in right after to establish the HttpOnly cookie session.
    try {
      await waitForPendingLogout();
      const loginRes = await apiRequest<ApiSuccessResponse<AuthUserPayload>>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: input.email, password: input.password }),
      });
      sessionVersionRef.current += 1;
      if (isMountedRef.current) {
        setUser(loginRes.data.user);
        setStatus('authenticated');
      }
      return { user: loginRes.data.user, loggedIn: true };
    } catch {
      // Account creation succeeded; let the caller direct the user to /login.
      return { user: signupRes.data.user, loggedIn: false };
    }
  }, []);

  const logout = useCallback((): Promise<void> => {
    // Header and profile buttons share one request, so a late duplicate can't
    // clear the cookie of a login that happened in between.
    if (pendingLogoutRef.current) {
      return pendingLogoutRef.current;
    }
    const versionAtStart = sessionVersionRef.current;
    const request = (async (): Promise<void> => {
      try {
        await apiRequest<ApiMessageResponse>('/api/auth/logout', {
          method: 'POST',
        });
        if (isMountedRef.current && sessionVersionRef.current === versionAtStart) {
          setUser(null);
          setStatus('unauthenticated');
        }
      } finally {
        pendingLogoutRef.current = null;
      }
    })();
    pendingLogoutRef.current = request;
    return request;
  }, []);

  const expireSession = useCallback((): void => {
    sessionVersionRef.current += 1;
    setUser(null);
    setStatus('unauthenticated');
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      status,
      login,
      signup,
      logout,
      expireSession,
    }),
    [user, status, login, signup, logout, expireSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
