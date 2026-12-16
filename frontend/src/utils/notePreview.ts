const DEFAULT_PREVIEW_MAX_LENGTH = 160;

/**
 * Extracts a plain-text preview from sanitized HTML without executing scripts or
 * rendering raw markup.
 */
export function extractPlainTextPreview(
  html: string,
  maxLength = DEFAULT_PREVIEW_MAX_LENGTH,
): string {
  if (!html || html.trim().length === 0) {
    return '';
  }

  let text = '';
  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    doc.querySelectorAll('br').forEach((br) => br.replaceWith(' '));
    doc.querySelectorAll('p, li, div, blockquote, pre, h1, h2, h3, h4, h5, h6').forEach((el) => {
      el.before(' ');
      el.append(' ');
    });
    text = doc.body.textContent ?? '';
  } else {
    text = html.replace(/<[^>]*>/g, ' ');
  }

  const normalized = text.replace(/\s+/g, ' ').trim();
  // Count code points, not UTF-16 units, so an emoji is never cut in half.
  const chars = Array.from(normalized);
  if (chars.length <= maxLength) {
    return normalized;
  }

  return `${chars.slice(0, maxLength).join('').trimEnd()}...`;
}

/**
 * Formats an ISO timestamp for display (Today / Yesterday when recent) and falls
 * back safely on invalid dates.
 */
export function formatNoteDate(isoDate: string): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) {
    return 'Unknown date';
  }

  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const dateStart = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate()).getTime();
  const diffDays = Math.round((todayStart - dateStart) / 86_400_000);
  const timeStr = new Intl.DateTimeFormat(undefined, { timeStyle: 'short' }).format(parsed);

  if (diffDays === 0) {
    return `Today, ${timeStr}`;
  }
  if (diffDays === 1) {
    return `Yesterday, ${timeStr}`;
  }

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(parsed);
}

export function formatFullNoteDate(isoDate: string): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) {
    return 'Unknown date';
  }
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(parsed);
}
