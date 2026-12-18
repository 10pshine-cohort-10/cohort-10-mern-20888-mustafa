import type { ExportedNoteItem } from '../types/api';
import { formatFullNoteDate } from './notePreview';

const RULE = '='.repeat(48);
const THIN_RULE = '-'.repeat(48);
const BLOCK_TAGS = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'PRE', 'BLOCKQUOTE', 'UL', 'OL']);

/**
 * Turns stored note HTML into readable plain text: one line per paragraph,
 * "- " / "1. " for list items and "> " for quotes. Formatting like bold is dropped.
 */
export function noteHtmlToText(html: string): string {
  if (!html.trim() || typeof DOMParser === 'undefined') {
    return '';
  }
  const body = new DOMParser().parseFromString(html, 'text/html').body;
  const lines: string[] = [];

  const inlineText = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) {
      return (node.textContent ?? '').replace(/\s+/g, ' ');
    }
    if (node instanceof HTMLBRElement) {
      return '\n';
    }
    return Array.from(node.childNodes).map(inlineText).join('');
  };

  const pushText = (text: string): void => {
    for (const line of text.split('\n')) {
      if (line.trim()) {
        lines.push(line.trim());
      }
    }
  };

  const walk = (node: Node): void => {
    // inline content (text, bold, links...) between blocks is collected into one line
    let inline = '';
    const flush = (): void => {
      pushText(inline);
      inline = '';
    };
    for (const child of Array.from(node.childNodes)) {
      const isBlock =
        child instanceof HTMLElement && (BLOCK_TAGS.has(child.tagName) || child.tagName === 'LI');
      if (!isBlock) {
        inline += inlineText(child);
        continue;
      }
      flush();
      const el = child as HTMLElement;
      if (el.tagName === 'BLOCKQUOTE') {
        // prefix only the lines this quote produced
        const start = lines.length;
        walk(el);
        for (let i = start; i < lines.length; i += 1) {
          lines[i] = `> ${lines[i]}`;
        }
      } else if (el.tagName === 'UL' || el.tagName === 'OL') {
        Array.from(el.children).forEach((item, index) => {
          const marker = el.tagName === 'OL' ? `${index + 1}. ` : '- ';
          lines.push(marker + inlineText(item).replace(/\n/g, ' ').trim());
        });
      } else {
        pushText(inlineText(el));
      }
    }
    flush();
  };

  walk(body);
  return lines
    .map((line) => line.trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** A readable .txt version of an export: each note's title, dates and text. */
export function notesToText(notes: ExportedNoteItem[], exportedAt: string): string {
  const header = [
    'Paper Notes',
    `Exported ${formatFullNoteDate(exportedAt)} - ${notes.length} ${notes.length === 1 ? 'note' : 'notes'}`,
  ];
  const sections = notes.map((note) => {
    const dates = [
      note.createdAt ? `Created ${formatFullNoteDate(note.createdAt)}` : '',
      note.updatedAt ? `Updated ${formatFullNoteDate(note.updatedAt)}` : '',
    ]
      .filter(Boolean)
      .join(' - ');
    return [
      RULE,
      note.title,
      ...(dates ? [dates] : []),
      THIN_RULE,
      noteHtmlToText(note.content) || '(no content)',
    ].join('\n');
  });
  return [...header, '', ...sections, ''].join('\n');
}
