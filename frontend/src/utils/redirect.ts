export interface RedirectLocationState {
  from?: {
    pathname?: string;
    search?: string;
    hash?: string;
  };
}

/**
 * Resolves a safe internal redirect path from router location state.
 * Rejects external or protocol-relative targets (e.g., "//evil.com").
 */
export function getSafeRedirectTarget(state: unknown, fallback = '/notes'): string {
  if (!state || typeof state !== 'object') {
    return fallback;
  }

  const { from } = state as RedirectLocationState;
  const pathname = from?.pathname;
  if (
    typeof pathname !== 'string' ||
    !pathname.startsWith('/') ||
    pathname.startsWith('//') ||
    pathname.startsWith('/\\')
  ) {
    return fallback;
  }

  const search = typeof from?.search === 'string' ? from.search : '';
  const hash = typeof from?.hash === 'string' ? from.hash : '';
  return `${pathname}${search}${hash}`;
}
