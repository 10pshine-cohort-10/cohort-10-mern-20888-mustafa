import {
  captureStructure,
  clearBlocks,
  currentBlockType,
  formatsInSelection,
  toggleBlocks,
  type BlockType,
} from '../src/utils/editorBlocks';

const LINES = '<p>one <b>bold</b></p><p>two</p><p>three</p>';
let editor: HTMLElement;

function setup(html: string): void {
  document.body.innerHTML = `<div id="editor">${html}</div>`;
  editor = document.getElementById('editor') as HTMLElement;
}

/** Selects from the start of one text to the end of another (or puts the caret in one). */
function select(from: string, to?: string): void {
  const find = (text: string): Node => {
    const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      if (walker.currentNode.textContent === text) {
        return walker.currentNode;
      }
    }
    throw new Error(`No text "${text}"`);
  };
  const start = find(from);
  const end = to ? find(to) : start;
  document.getSelection()?.setBaseAndExtent(start, to ? 0 : 1, end, to ? to.length : 1);
}

describe('toggleBlocks', () => {
  it.each<BlockType>(['h2', 'h3', 'blockquote', 'ul', 'ol'])(
    'a second click on %s brings back every selected line',
    (type) => {
      setup(LINES);
      select('one ', 'three');
      toggleBlocks(editor, type);
      expect(currentBlockType(editor)).toBe(type);
      expect(editor.querySelectorAll(type === 'ul' || type === 'ol' ? 'li' : type)).toHaveLength(3);
      toggleBlocks(editor, type);
      expect(editor.innerHTML).toBe(LINES);
    },
  );

  it('changes only the line with the caret, even when its text is not in a block yet', () => {
    setup('first<p>second</p>');
    select('first');
    toggleBlocks(editor, 'h3');
    expect(editor.innerHTML).toBe('<h3>first</h3><p>second</p>');
  });

  it('takes one item out of a list and joins the list again', () => {
    const list = '<ol><li>a</li><li>b</li><li>c</li></ol>';
    setup(list);
    select('b');
    toggleBlocks(editor, 'ol');
    expect(editor.innerHTML).toBe('<ol><li>a</li></ol><p>b</p><ol><li>c</li></ol>');
    toggleBlocks(editor, 'ol');
    expect(editor.innerHTML).toBe(list);
  });

  it('takes a nested item out without leaving an empty list behind', () => {
    setup('<ul><li>a<ul><li>b</li></ul></li><li>c</li></ul>');
    select('b');
    toggleBlocks(editor, 'ul');
    expect(editor.innerHTML).toBe('<ul><li>a</li></ul><p>b</p><ul><li>c</li></ul>');
  });

  it('gives mixed lines the same type first', () => {
    setup('<h3>a</h3><p>b</p>');
    select('a', 'b');
    expect(currentBlockType(editor)).toBeNull();
    toggleBlocks(editor, 'h3');
    expect(editor.innerHTML).toBe('<h3>a</h3><h3>b</h3>');
  });
});

describe('captureStructure', () => {
  it('undoes a block change', () => {
    setup(LINES);
    select('one ', 'three');
    const undo = captureStructure(editor);
    toggleBlocks(editor, 'ul');
    undo();
    expect(editor.innerHTML).toBe(LINES);
  });
});

describe('clear menu', () => {
  it('lists only the formatting in the selection', () => {
    setup('<h2>a</h2><p>b <b>c</b></p><ul><li><i>d</i></li></ul>');
    select('b ', 'c');
    expect(formatsInSelection(editor)).toEqual(['bold']);
    select('a', 'd');
    expect(formatsInSelection(editor)).toEqual(['bold', 'italic', 'h2', 'ul']);
  });

  it('uses the whole line when there is only a caret', () => {
    setup('<blockquote>b <b>c</b></blockquote>');
    select('b ');
    expect(formatsInSelection(editor)).toEqual(['bold', 'blockquote']);
  });

  it('removes one kind of block and leaves the others', () => {
    setup('<h2>a</h2><h3>b</h3>');
    select('a', 'b');
    clearBlocks(editor, 'h2');
    expect(editor.innerHTML).toBe('<p>a</p><h3>b</h3>');
    clearBlocks(editor, 'all');
    expect(editor.innerHTML).toBe('<p>a</p><p>b</p>');
  });

  it('keeps a heading when only the quote around it is removed, and the other way round', () => {
    setup('<blockquote><h2>a</h2></blockquote>');
    select('a');
    expect(formatsInSelection(editor)).toEqual(['h2', 'blockquote']);
    clearBlocks(editor, 'blockquote');
    expect(editor.innerHTML).toBe('<h2>a</h2>');
    setup('<blockquote><h2>a</h2></blockquote>');
    select('a');
    clearBlocks(editor, 'h2');
    expect(editor.innerHTML).toBe('<blockquote>a</blockquote>');
  });

  it('finds bold that was pasted as a style', () => {
    setup('<p><span style="font-weight:700">a</span></p>');
    select('a');
    expect(formatsInSelection(editor)).toEqual(['bold']);
  });

  it('keeps the whole note selected when the selection is on the editor itself', () => {
    setup('<h2>a</h2><p><b>b</b></p>');
    document.getSelection()?.setBaseAndExtent(editor, 0, editor, 2);
    clearBlocks(editor, 'all');
    expect(editor.innerHTML).toBe('<p>a</p><p><b>b</b></p>');
    expect(document.getSelection()?.toString()).toBe('ab');
  });
});

describe('lines inside other lines', () => {
  const NESTED = '<ul><li>a<ul><li><b>b</b></li></ul>c</li></ul>';

  it('changes the nested item the caret is in, not its parent', () => {
    setup(NESTED);
    select('b');
    toggleBlocks(editor, 'h2');
    expect(editor.querySelector('h2')?.innerHTML).toBe('<b>b</b>');
    expect(editor.textContent).toBe('abc');
  });

  it('keeps the order of the text when the parent item is changed', () => {
    setup(NESTED);
    select('a');
    toggleBlocks(editor, 'ul');
    expect(editor.innerHTML).toBe('<p>a</p><ul><li><b>b</b></li><li>c</li></ul>');
  });

  it('keeps a nested numbered list numbered when its parent item is changed', () => {
    setup('<ul><li>a<ol><li>b</li></ol></li><li>c</li></ul>');
    select('a');
    toggleBlocks(editor, 'h2');
    expect(editor.innerHTML).toBe('<h2>a</h2><ol><li>b</li></ol><ul><li>c</li></ul>');
  });

  it('keeps the items after a top-level item that is changed', () => {
    setup('<li>a<ol><li>b</li></ol>c</li>');
    select('a');
    toggleBlocks(editor, 'h2');
    expect(editor.innerHTML).toBe('<h2>a</h2><ol><li>b</li></ol><ul><li>c</li></ul>');
  });

  it('keeps a line break at the start of an item', () => {
    setup('<ul><li><br>a</li></ul>');
    select('a');
    toggleBlocks(editor, 'ul');
    expect(editor.innerHTML).toBe('<p><br>a</p>');
  });

  it('keeps two paragraphs of one item on separate lines', () => {
    setup('<ul><li><p>a</p><p>b</p></li></ul>');
    select('a');
    toggleBlocks(editor, 'ul');
    expect(editor.innerHTML).toBe('<p>a<br>b</p>');
  });

  it('changes every selected line when the selection ends on the editor itself', () => {
    setup('first<p>second</p>');
    const first = editor.firstChild as Text;
    document.getSelection()?.setBaseAndExtent(first, 2, editor, 2);
    toggleBlocks(editor, 'h2');
    expect(editor.innerHTML).toBe('<h2>first</h2><h2>second</h2>');
  });

  it('does not count formatting of a nested item for its parent', () => {
    setup(NESTED);
    select('a');
    expect(formatsInSelection(editor)).toEqual(['ul']);
  });

  it('keeps the caret when loose text in a quote gets its own paragraph', () => {
    setup('<blockquote><p>first</p>second</blockquote>');
    select('second');
    expect(formatsInSelection(editor)).toEqual(['blockquote']);
    expect(document.getSelection()?.anchorNode?.textContent).toBe('second');
    expect(document.getSelection()?.anchorOffset).toBe(1);
  });
});
