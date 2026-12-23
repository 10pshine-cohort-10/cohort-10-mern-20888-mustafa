import { noteHtmlToText, notesToText } from '../src/utils/noteText';

describe('noteHtmlToText', () => {
  it('puts each block on its own line and drops inline formatting', () => {
    expect(noteHtmlToText('<h2>Plan</h2><p>Buy <strong>milk</strong> and <em>eggs</em></p>')).toBe(
      'Plan\nBuy milk and eggs',
    );
  });

  it('marks list items and keeps numbered order', () => {
    expect(
      noteHtmlToText('<ul><li>one</li><li>two</li></ul><ol><li>first</li><li>second</li></ol>'),
    ).toBe('- one\n- two\n1. first\n2. second');
  });

  it('puts nested list items on their own indented lines', () => {
    expect(
      noteHtmlToText('<ul><li>parent<ul><li>child</li><li>other</li></ul></li><li>next</li></ul>'),
    ).toBe('- parent\n  - child\n  - other\n- next');
  });

  it('keeps line breaks and indentation inside code blocks', () => {
    expect(noteHtmlToText('<pre>one\n  two</pre><p>after   text</p>')).toBe(
      'one\n  two\nafter text',
    );
    expect(noteHtmlToText('<pre>one<br>  two</pre>')).toBe('one\n  two');
  });

  it('keeps text after a nested list after it', () => {
    expect(noteHtmlToText('<ul><li>before<ul><li>child</li></ul>after</li></ul>')).toBe(
      '- before\n  - child\n  after',
    );
  });

  it('keeps paragraphs and line breaks of a list item apart', () => {
    expect(noteHtmlToText('<ol><li><p>one</p><p>two</p></li><li>a<br>b</li></ol>')).toBe(
      '1. one\n  two\n2. a\n  b',
    );
  });

  it('keeps blank lines inside code blocks', () => {
    const many = '\n'.repeat(40_000);
    const started = Date.now();
    expect(noteHtmlToText(`<pre>${many}a${many}b${many}</pre>`)).toBe(`a${many}b`);
    expect(Date.now() - started).toBeLessThan(500);
    expect(noteHtmlToText('<pre>one\n\n\n  two</pre>')).toBe('one\n\n\n  two');
  });

  it('prefixes only the quoted lines with "> "', () => {
    expect(
      noteHtmlToText('<p>Before</p><blockquote>a <b>bold</b> quote</blockquote><p>After</p>'),
    ).toBe('Before\n> a bold quote\nAfter');
  });

  it('splits lines at <br> and handles empty content', () => {
    expect(noteHtmlToText('<p>line one<br>line two</p>')).toBe('line one\nline two');
    expect(noteHtmlToText('')).toBe('');
    expect(noteHtmlToText('<p><br></p>')).toBe('');
  });
});

describe('notesToText', () => {
  it('writes a header and one section per note with title, dates and text', () => {
    const text = notesToText(
      [
        {
          title: 'Groceries',
          content: '<ul><li>milk</li></ul>',
          createdAt: '2026-12-01T10:00:00.000Z',
          updatedAt: '2026-12-02T10:00:00.000Z',
        },
        { title: 'Empty', content: '' },
      ],
      '2026-12-18T09:00:00.000Z',
    );

    expect(text.startsWith('Paper Notes\nExported ')).toBe(true);
    expect(text).toContain('2 notes');
    expect(text).toContain('Groceries\nCreated ');
    expect(text).toContain('- milk');
    // no dates in the export item: no date line
    expect(text).toContain('Empty\n' + '-'.repeat(48));
    expect(text).toContain('(no content)');
    expect(text.match(/^={48}$/gm)).toHaveLength(2);
  });
});
