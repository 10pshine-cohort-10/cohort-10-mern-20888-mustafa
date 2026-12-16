import {
  extractPlainTextPreview,
  formatFullNoteDate,
  formatNoteDate,
} from '../src/utils/notePreview';

describe('notePreview utilities', () => {
  it('extracts plain text with spaces between block elements and strips tags', () => {
    const html = '<ul><li>First item</li><li>Second item</li></ul><p>Closing note</p>';
    expect(extractPlainTextPreview(html)).toBe('First item Second item Closing note');
    expect(extractPlainTextPreview('')).toBe('');
  });

  it('truncates long plain text cleanly', () => {
    const longText = `<p>${'a'.repeat(200)}</p>`;
    const preview = extractPlainTextPreview(longText, 20);
    expect(preview).toBe(`${'a'.repeat(20)}...`);
  });

  it('formats dates safely and handles invalid timestamps', () => {
    expect(formatNoteDate('not-a-date')).toBe('Unknown date');
    expect(formatFullNoteDate('not-a-date')).toBe('Unknown date');

    const nowIso = new Date().toISOString();
    expect(formatNoteDate(nowIso)).toMatch(/^Today,/);
    expect(formatFullNoteDate(nowIso)).not.toBe('Unknown date');
  });
});
