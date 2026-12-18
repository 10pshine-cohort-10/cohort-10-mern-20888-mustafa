import type { ApiErrorResponse, HealthResponse } from '../types/api';

const DEFAULT_API_URL = 'http://localhost:5001';

function resolveApiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_URL?.trim();
  const base = configured && configured.length > 0 ? configured : DEFAULT_API_URL;
  let end = base.length;
  while (end > 0 && base[end - 1] === '/') {
    end -= 1;
  }
  return base.slice(0, end);
}

export const API_BASE_URL: string = resolveApiBaseUrl();

export class ApiError extends Error {
  public readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function parseErrorMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as Partial<ApiErrorResponse>;
    if (typeof body.message === 'string' && body.message.trim().length > 0) {
      return body.message;
    }
  } catch {
    // Response body is not JSON; fall back to status text.
  }
  return response.statusText || `Request failed with status ${response.status}`;
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const headers = new Headers(options.headers);

  if (typeof options.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${normalizedPath}`, {
      ...options,
      headers,
      credentials: 'include',
    });
  } catch (error: unknown) {
    throw new ApiError(
      0,
      error instanceof Error ? `Network error: ${error.message}` : 'Unable to reach the API server',
    );
  }

  if (!response.ok) {
    const message = await parseErrorMessage(response);
    throw new ApiError(response.status, message);
  }

  try {
    return (await response.json()) as T;
  } catch {
    throw new ApiError(response.status, 'Invalid JSON response from server');
  }
}

export async function checkHealth(signal?: AbortSignal): Promise<HealthResponse> {
  try {
    return await apiRequest<HealthResponse>('/api/health', { method: 'GET', signal });
  } catch (error: unknown) {
    if (error instanceof ApiError) {
      throw error;
    }
    throw new ApiError(0, 'Failed to check API health');
  }
}
