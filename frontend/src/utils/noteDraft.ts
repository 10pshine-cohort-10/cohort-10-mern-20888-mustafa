export interface NoteDraft {
  title: string;
  content: string;
}

/**
 * Unsaved editor drafts live in sessionStorage (per tab, cleared when the tab
 * closes) so they survive Back navigation, reloads and a re-login after 401.
 */
export function getDraftKey(userId: string, noteId?: string): string {
  return `paper-notes:draft:${userId}:${noteId ?? 'new'}`;
}

export function readDraft(key: string): NoteDraft | null {
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) {
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      typeof (parsed as NoteDraft).title === 'string' &&
      typeof (parsed as NoteDraft).content === 'string'
    ) {
      return { title: (parsed as NoteDraft).title, content: (parsed as NoteDraft).content };
    }
  } catch {
    // Storage blocked or corrupt entry; behave as if there is no draft.
  }
  return null;
}

export function writeDraft(key: string, draft: NoteDraft): void {
  try {
    window.sessionStorage.setItem(key, JSON.stringify(draft));
  } catch {
    // Storage full or blocked; the beforeunload warning still applies.
  }
}

export function removeDraft(key: string): void {
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // Ignore blocked storage.
  }
}

/**
 * Removes the stored draft only if it is still the one that was just saved, so a
 * slow save from an editor the user already left can't delete a newer draft.
 */
export function removeDraftIfUnchanged(key: string, saved: NoteDraft): void {
  const current = readDraft(key);
  if (current && current.title === saved.title && current.content === saved.content) {
    removeDraft(key);
  }
}

/**
 * Serializes HTML the same way the editor does (e.g. U+00A0 -> &nbsp;) so a
 * server value and its editor round-trip compare equal. Markup without any
 * text (such as <p><br></p>) counts as empty, like the editor's own output.
 */
export function toCanonicalHtml(html: string): string {
  if (!html || typeof DOMParser === 'undefined') {
    return html;
  }
  const body = new DOMParser().parseFromString(html, 'text/html').body;
  return (body.textContent ?? '').trim().length === 0 ? '' : body.innerHTML;
}
