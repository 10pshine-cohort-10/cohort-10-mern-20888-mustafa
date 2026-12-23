import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type InputEvent,
  type KeyboardEvent,
  type ReactElement,
} from 'react';
import {
  captureStructure,
  clearBlocks,
  currentBlockType,
  formatsInSelection,
  isBlockFormat,
  styleFormats,
  toggleBlocks,
  withLineSelected,
  type BlockType,
  type ClearableFormat,
  type InlineFormat,
} from '../utils/editorBlocks';
import { ClearFormatMenu } from './ClearFormatMenu';

export interface RichTextEditorProps {
  id: string;
  labelledBy: string;
  describedBy?: string;
  initialHtml: string;
  disabled?: boolean;
  onChange: (html: string) => void;
}

const ALLOWED_TAGS = new Set([
  'P',
  'BR',
  'STRONG',
  'B',
  'EM',
  'I',
  'U',
  'S',
  'BLOCKQUOTE',
  'CODE',
  'PRE',
  'UL',
  'OL',
  'LI',
  'H1',
  'H2',
  'H3',
  'A',
]);

// Removed together with their contents instead of being unwrapped.
const DROPPED_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'TEMPLATE',
  'IFRAME',
  'OBJECT',
  'EMBED',
  'NOSCRIPT',
]);

/**
 * Mirrors the backend link policy: http(s)/mailto or relative URLs are kept;
 * other schemes (javascript:, data:, ...) and protocol-relative //host are not.
 */
function isSafeHref(value: string): boolean {
  // Browsers ignore whitespace/control characters inside schemes ("java\tscript:").
  const compact = Array.from(value)
    .filter((ch) => ch.charCodeAt(0) > 0x20)
    .join('');
  // "//host", "\\host" and mixes are protocol-relative.
  if (/^[\\/]{2}/.test(compact)) {
    return false;
  }
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(compact);
  return !scheme || /^(https?|mailto)$/i.test(scheme[1]);
}

/**
 * Strips disallowed tags and event attributes before hydrating contentEditable.
 * The backend also enforces sanitize-html on every read and write.
 */
function sanitizeInitialHtml(rawHtml: string): string {
  if (!rawHtml.trim() || typeof DOMParser === 'undefined') {
    return '';
  }

  const doc = new DOMParser().parseFromString(rawHtml, 'text/html');
  const cleanNode = (node: Node): void => {
    const children = Array.from(node.childNodes);
    for (const child of children) {
      if (child.nodeType === Node.ELEMENT_NODE) {
        const el = child as Element;
        if (DROPPED_TAGS.has(el.tagName)) {
          el.remove();
          continue;
        }
        if (!ALLOWED_TAGS.has(el.tagName)) {
          // Unwrap unknown wrappers (e.g. <span>) but keep allowed formatting inside.
          cleanNode(el);
          el.replaceWith(...Array.from(el.childNodes));
          continue;
        }
        for (const attr of Array.from(el.attributes)) {
          const attrName = attr.name.toLowerCase();
          if (
            el.tagName === 'A' &&
            (attrName === 'href' || attrName === 'target' || attrName === 'rel')
          ) {
            if (attrName === 'href' && !isSafeHref(attr.value)) {
              el.removeAttribute(attr.name);
            }
          } else {
            el.removeAttribute(attr.name);
          }
        }
        cleanNode(el);
      }
    }
  };

  cleanNode(doc.body);
  return doc.body.innerHTML;
}

const FORMAT_TAGS: Record<InlineFormat, string> = {
  bold: 'b',
  italic: 'i',
  underline: 'u',
  strikeThrough: 's',
};

function normalizeEditorHtml(rawHtml: string, textContent: string): string {
  if (textContent.trim().length === 0) {
    return '';
  }
  if (typeof DOMParser === 'undefined') {
    return rawHtml;
  }
  // Chromium can wrap new lines in <div> and strike-through in <strike>; the
  // backend strips both, so convert them to <p> and <s> before saving.
  const doc = new DOMParser().parseFromString(rawHtml, 'text/html');
  const replacements: Array<[string, string]> = [
    ['div', 'p'],
    ['strike', 's'],
  ];
  let changed = false;
  for (const [from, to] of replacements) {
    for (const el of Array.from(doc.body.querySelectorAll(from))) {
      const next = doc.createElement(to);
      next.append(...Array.from(el.childNodes));
      el.replaceWith(next);
      changed = true;
    }
  }
  // Chromium sometimes stores formatting as a style, which the backend removes;
  // keep it as a tag instead.
  for (const el of Array.from(doc.body.querySelectorAll<HTMLElement>('[style]'))) {
    for (const format of styleFormats(el)) {
      const wrapper = doc.createElement(FORMAT_TAGS[format]);
      wrapper.append(...Array.from(el.childNodes));
      el.append(wrapper);
    }
    el.removeAttribute('style');
    changed = true;
  }
  return changed ? doc.body.innerHTML : rawHtml;
}

const NESTABLE_BLOCKS = new Set(['P', 'UL', 'OL', 'BLOCKQUOTE', 'H1', 'H2', 'H3', 'PRE']);

/**
 * Chrome's list command run on an empty paragraph nests the list inside it
 * (<p><ul>...</ul></p>), and everything typed after it stays trapped there.
 * Saved and reopened, the browser repairs that by leaving empty paragraphs
 * behind. This lifts such blocks back to the top level of their paragraph's
 * parent, keeping the caret where it was.
 */
function liftBlocksOutOfParagraphs(root: HTMLElement): void {
  const nested = Array.from(root.querySelectorAll('p')).filter((p) =>
    Array.from(p.children).some((child) => NESTABLE_BLOCKS.has(child.tagName)),
  );
  if (nested.length === 0) {
    return;
  }
  const selection = document.getSelection();
  const saved =
    selection && selection.rangeCount > 0 && selection.anchorNode && selection.focusNode
      ? ([
          selection.anchorNode,
          selection.anchorOffset,
          selection.focusNode,
          selection.focusOffset,
        ] as const)
      : null;

  for (const paragraph of nested) {
    const pieces = document.createDocumentFragment();
    let run: HTMLParagraphElement | null = null;
    for (const child of Array.from(paragraph.childNodes)) {
      if (child instanceof HTMLElement && NESTABLE_BLOCKS.has(child.tagName)) {
        run = null;
        pieces.append(child);
      } else {
        // loose text next to a block becomes its own paragraph
        if (!run) {
          run = document.createElement('p');
          pieces.append(run);
        }
        run.append(child);
      }
    }
    for (const piece of Array.from(pieces.childNodes)) {
      if (
        piece instanceof HTMLParagraphElement &&
        piece.childNodes.length > 0 &&
        !piece.textContent?.trim() &&
        !piece.querySelector('br')
      ) {
        piece.remove(); // whitespace-only leftovers
      }
    }
    paragraph.replaceWith(pieces);
  }

  if (saved && saved[0].isConnected && saved[2].isConnected) {
    selection?.setBaseAndExtent(saved[0], saved[1], saved[2], saved[3]);
  }
}

interface UndoneBlockChange {
  before: string;
  /** Browser undos that led back to the same HTML; their redos come first. */
  revisits: number;
  redo: () => void;
  change: BlockChange;
}

interface BlockChange {
  after: string;
  /** Later browser edits that led back to the same HTML and must be undone first. */
  revisits: number;
  undo: () => void;
}

export function RichTextEditor({
  id,
  labelledBy,
  describedBy,
  initialHtml,
  disabled = false,
  onChange,
}: RichTextEditorProps): ReactElement {
  const editorRef = useRef<HTMLDivElement>(null);
  const [activeMarks, setActiveMarks] = useState({
    bold: false,
    italic: false,
    underline: false,
    strikeThrough: false,
  });
  const [activeBlock, setActiveBlock] = useState<string | null>(null);
  const blockChangesRef = useRef<BlockChange[]>([]);
  const undoneChangesRef = useRef<UndoneBlockChange[]>([]);

  useEffect(() => {
    const el = editorRef.current;
    if (!el) {
      return;
    }
    el.innerHTML = sanitizeInitialHtml(initialHtml);
    blockChangesRef.current = [];
    undoneChangesRef.current = [];
  }, [initialHtml]);

  useEffect(() => {
    try {
      // Make Enter create <p> instead of <div> where the browser supports it.
      document.execCommand('defaultParagraphSeparator', false, 'p');
    } catch {
      // Not supported; normalizeEditorHtml still converts <div> blocks.
    }
  }, []);

  const syncActiveMarks = useCallback((): void => {
    const el = editorRef.current;
    const selection = document.getSelection();
    if (!el || !selection || !el.contains(selection.anchorNode)) {
      return;
    }
    try {
      setActiveMarks({
        bold: document.queryCommandState('bold'),
        italic: document.queryCommandState('italic'),
        underline: document.queryCommandState('underline'),
        strikeThrough: document.queryCommandState('strikeThrough'),
      });
      setActiveBlock(currentBlockType(el));
    } catch {
      // Some browsers throw if selection is unavailable.
    }
  }, []);

  useEffect(() => {
    document.addEventListener('selectionchange', syncActiveMarks);
    return () => {
      document.removeEventListener('selectionchange', syncActiveMarks);
    };
  }, [syncActiveMarks]);

  const emitChange = (): void => {
    const el = editorRef.current;
    if (!el) {
      return;
    }
    liftBlocksOutOfParagraphs(el);
    onChange(normalizeEditorHtml(el.innerHTML, el.textContent ?? ''));
  };

  const handleInput = (event: InputEvent<HTMLDivElement>): void => {
    emitChange();
    const last = blockChangesRef.current.at(-1);
    const { inputType } = event.nativeEvent;
    if (inputType !== 'historyUndo' && inputType !== 'historyRedo') {
      undoneChangesRef.current = []; // a new edit ends redo, as in any editor
    }
    const undone = undoneChangesRef.current.at(-1);
    if (undone && inputType === 'historyUndo' && undone.before === editorRef.current?.innerHTML) {
      undone.revisits += 1;
    }
    if (last && inputType !== 'historyUndo' && last.after === editorRef.current?.innerHTML) {
      last.revisits += 1;
    }
  };

  const runCommand = (command: string): void => {
    if (disabled) {
      return;
    }
    editorRef.current?.focus();
    document.execCommand(command);
    emitChange();
    syncActiveMarks();
  };

  // Headings, quote and lists are toggles: a second click gives plain paragraphs.
  const toggleBlock = (type: BlockType): void => changeBlocks((el) => toggleBlocks(el, type));

  const changeBlocks = (change: (el: HTMLElement) => void): void => {
    const el = editorRef.current;
    if (disabled || !el) {
      return;
    }
    el.focus();
    const undo = captureStructure(el);
    change(el);
    emitChange();
    blockChangesRef.current.push({ after: el.innerHTML, revisits: 0, undo });
    undoneChangesRef.current = [];
    syncActiveMarks();
  };

  // Removes one kind of formatting from the selection (or the caret's line), or all of it.
  const clearFormat = (format: ClearableFormat | 'all'): void => {
    const el = editorRef.current;
    if (disabled || !el) {
      return;
    }
    el.focus();
    const present = formatsInSelection(el);
    if (present.some((item) => isBlockFormat(item) && (format === 'all' || format === item))) {
      changeBlocks((root) => clearBlocks(root, format));
    }
    if (isBlockFormat(format)) {
      return;
    }
    withLineSelected(el, () => {
      if (format === 'all') {
        document.execCommand('removeFormat');
        if (present.includes('link')) {
          document.execCommand('unlink');
        }
      } else if (format === 'link') {
        document.execCommand('unlink');
      } else {
        // On partly formatted text the first toggle formats all of it, the next removes it.
        for (let i = 0; i < 3 && formatsInSelection(el).includes(format); i += 1) {
          document.execCommand(format);
        }
      }
    });
    emitChange();
    syncActiveMarks();
  };

  // The browser's undo and redo only know its own edits, so block changes are
  // handled here. Both return false when it is the browser's turn.
  const undoBlockChange = (el: HTMLElement): boolean => {
    const last = blockChangesRef.current.at(-1);
    if (!last || last.after !== el.innerHTML) {
      return false;
    }
    if (last.revisits > 0) {
      last.revisits -= 1; // e.g. a letter typed and deleted: the browser undoes that
      return false;
    }
    blockChangesRef.current.pop();
    const redo = captureStructure(el);
    last.undo();
    undoneChangesRef.current.push({ before: el.innerHTML, revisits: 0, redo, change: last });
    return true;
  };

  const redoBlockChange = (el: HTMLElement): boolean => {
    const last = undoneChangesRef.current.at(-1);
    if (!last || last.before !== el.innerHTML) {
      return false;
    }
    if (last.revisits > 0) {
      last.revisits -= 1; // the browser still has a later text edit to redo
      return false;
    }
    undoneChangesRef.current.pop();
    last.redo();
    blockChangesRef.current.push(last.change);
    return true;
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const el = editorRef.current;
    if (!el) {
      return;
    }
    const key = event.key.toLowerCase();
    if ((event.ctrlKey || event.metaKey) && (key === 'z' || key === 'y')) {
      const handled = key === 'y' || event.shiftKey ? redoBlockChange(el) : undoBlockChange(el);
      if (handled) {
        event.preventDefault();
        emitChange();
        syncActiveMarks();
      }
      return;
    }
    // Enter on an empty quote line leaves the quote, so it can't trap the caret.
    if (event.key === 'Enter' && !event.shiftKey && currentBlockType(el) === 'blockquote') {
      const anchor = document.getSelection()?.anchorNode;
      const start = anchor instanceof Element ? anchor : anchor?.parentElement;
      const line = start?.closest('p, blockquote');
      if (line && !line.textContent?.trim()) {
        event.preventDefault();
        toggleBlock('blockquote');
      }
    }
  };

  const blockButtonClass = (type: BlockType): string =>
    activeBlock === type ? 'editor-tool-btn editor-tool-btn--active' : 'editor-tool-btn';

  return (
    <div className="editor-wrapper">
      <div className="editor-toolbar" role="toolbar" aria-label="Text formatting">
        <button
          type="button"
          className={
            activeMarks.bold ? 'editor-tool-btn editor-tool-btn--active' : 'editor-tool-btn'
          }
          aria-label="Bold"
          aria-pressed={activeMarks.bold}
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => runCommand('bold')}
        >
          <strong>B</strong>
        </button>
        <button
          type="button"
          className={
            activeMarks.italic ? 'editor-tool-btn editor-tool-btn--active' : 'editor-tool-btn'
          }
          aria-label="Italic"
          aria-pressed={activeMarks.italic}
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => runCommand('italic')}
        >
          <em>I</em>
        </button>
        <button
          type="button"
          className={
            activeMarks.underline ? 'editor-tool-btn editor-tool-btn--active' : 'editor-tool-btn'
          }
          aria-label="Underline"
          aria-pressed={activeMarks.underline}
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => runCommand('underline')}
        >
          <u>U</u>
        </button>
        <button
          type="button"
          className={
            activeMarks.strikeThrough
              ? 'editor-tool-btn editor-tool-btn--active'
              : 'editor-tool-btn'
          }
          aria-label="Strikethrough"
          aria-pressed={activeMarks.strikeThrough}
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => runCommand('strikeThrough')}
        >
          <s>S</s>
        </button>

        <span className="editor-toolbar-divider" aria-hidden="true" />

        <button
          type="button"
          className={blockButtonClass('h2')}
          aria-label="Heading 2"
          aria-pressed={activeBlock === 'h2'}
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => toggleBlock('h2')}
        >
          H2
        </button>
        <button
          type="button"
          className={blockButtonClass('h3')}
          aria-label="Heading 3"
          aria-pressed={activeBlock === 'h3'}
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => toggleBlock('h3')}
        >
          H3
        </button>
        <button
          type="button"
          className="editor-tool-btn"
          aria-label="Paragraph"
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => toggleBlock('p')}
        >
          P
        </button>

        <span className="editor-toolbar-divider" aria-hidden="true" />

        <button
          type="button"
          className={blockButtonClass('ul')}
          aria-label="Bullet list"
          aria-pressed={activeBlock === 'ul'}
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => toggleBlock('ul')}
        >
          • List
        </button>
        <button
          type="button"
          className={blockButtonClass('ol')}
          aria-label="Numbered list"
          aria-pressed={activeBlock === 'ol'}
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => toggleBlock('ol')}
        >
          1. List
        </button>
        <button
          type="button"
          className={blockButtonClass('blockquote')}
          aria-label="Blockquote"
          aria-pressed={activeBlock === 'blockquote'}
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => toggleBlock('blockquote')}
        >
          Quote
        </button>
        <ClearFormatMenu
          disabled={disabled}
          getFormats={() => (editorRef.current ? formatsInSelection(editorRef.current) : [])}
          onClear={clearFormat}
        />
      </div>

      <div
        ref={editorRef}
        id={id}
        className="editor-surface"
        contentEditable={!disabled}
        tabIndex={0}
        role="textbox"
        aria-readonly={disabled || undefined}
        aria-multiline="true"
        aria-labelledby={labelledBy}
        aria-describedby={describedBy}
        data-placeholder="Write your thoughts here..."
        onInput={handleInput}
        onKeyDown={handleKeyDown}
        onKeyUp={syncActiveMarks}
        onMouseUp={syncActiveMarks}
      />
    </div>
  );
}
