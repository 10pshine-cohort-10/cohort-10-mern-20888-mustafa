import { createContext } from 'react';
import type { AuthUser } from '../types/api';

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

export interface SignupResult {
  user: AuthUser;
  loggedIn: boolean;
}

export interface AuthContextValue {
  user: AuthUser | null;
  status: AuthStatus;
  login: (input: LoginInput) => Promise<AuthUser>;
  signup: (input: SignupInput) => Promise<SignupResult>;
  logout: () => Promise<void>;
  /** Clears the local session immediately, e.g. after the API answers 401. */
  expireSession: () => void;
}

export const AuthContext = createContext<AuthContextValue | undefined>(undefined);
