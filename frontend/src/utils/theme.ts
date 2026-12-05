export type ThemeMode = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'cohort_theme';

export function readStoredTheme(): ThemeMode | null {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    return stored === 'light' || stored === 'dark' ? stored : null;
  } catch {
    // Storage access can throw in restricted browser contexts; fall back gracefully.
    return null;
  }
}

export function getPreferredTheme(): ThemeMode {
  try {
    if (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches
    ) {
      return 'dark';
    }
  } catch {
    return 'light';
  }
  return 'light';
}

// Keep in sync with the inline theme script in index.html.
export function resolveInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') {
    return 'light';
  }
  return readStoredTheme() ?? getPreferredTheme();
}

export function applyTheme(theme: ThemeMode): void {
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', theme);
  }
}

export function saveTheme(theme: ThemeMode): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage write failures so theme switching still works in memory.
  }
}
