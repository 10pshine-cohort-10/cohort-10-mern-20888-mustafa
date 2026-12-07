import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';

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
        if (!ALLOWED_TAGS.has(el.tagName)) {
          const text = doc.createTextNode(el.textContent ?? '');
          node.replaceChild(text, el);
          continue;
        }
        for (const attr of Array.from(el.attributes)) {
          const attrName = attr.name.toLowerCase();
          if (
            el.tagName === 'A' &&
            (attrName === 'href' || attrName === 'target' || attrName === 'rel')
          ) {
            if (attrName === 'href' && !/^(https?:|mailto:)/i.test(attr.value.trim())) {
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

function normalizeEditorHtml(rawHtml: string, textContent: string): string {
  if (textContent.trim().length === 0) {
    return '';
  }
  return rawHtml;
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
    unorderedList: false,
    orderedList: false,
  });

  useEffect(() => {
    const el = editorRef.current;
    if (!el) {
      return;
    }
    el.innerHTML = sanitizeInitialHtml(initialHtml);
  }, [initialHtml]);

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
        unorderedList: document.queryCommandState('insertUnorderedList'),
        orderedList: document.queryCommandState('insertOrderedList'),
      });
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
    onChange(normalizeEditorHtml(el.innerHTML, el.textContent ?? ''));
  };

  const runCommand = (command: string, value?: string): void => {
    if (disabled) {
      return;
    }
    editorRef.current?.focus();
    document.execCommand(command, false, value);
    emitChange();
    syncActiveMarks();
  };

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
          className="editor-tool-btn"
          aria-label="Heading 2"
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => runCommand('formatBlock', '<h2>')}
        >
          H2
        </button>
        <button
          type="button"
          className="editor-tool-btn"
          aria-label="Heading 3"
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => runCommand('formatBlock', '<h3>')}
        >
          H3
        </button>
        <button
          type="button"
          className="editor-tool-btn"
          aria-label="Paragraph"
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => runCommand('formatBlock', '<p>')}
        >
          P
        </button>

        <span className="editor-toolbar-divider" aria-hidden="true" />

        <button
          type="button"
          className={
            activeMarks.unorderedList
              ? 'editor-tool-btn editor-tool-btn--active'
              : 'editor-tool-btn'
          }
          aria-label="Bullet list"
          aria-pressed={activeMarks.unorderedList}
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => runCommand('insertUnorderedList')}
        >
          • List
        </button>
        <button
          type="button"
          className={
            activeMarks.orderedList ? 'editor-tool-btn editor-tool-btn--active' : 'editor-tool-btn'
          }
          aria-label="Numbered list"
          aria-pressed={activeMarks.orderedList}
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => runCommand('insertOrderedList')}
        >
          1. List
        </button>
        <button
          type="button"
          className="editor-tool-btn"
          aria-label="Blockquote"
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => runCommand('formatBlock', '<blockquote>')}
        >
          Quote
        </button>
        <button
          type="button"
          className="editor-tool-btn editor-tool-btn--clear"
          aria-label="Clear formatting"
          title="Clear formatting"
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => runCommand('removeFormat')}
        >
          Clear
        </button>
      </div>

      <div
        ref={editorRef}
        id={id}
        className="editor-surface"
        contentEditable={!disabled}
        role="textbox"
        aria-multiline="true"
        aria-labelledby={labelledBy}
        aria-describedby={describedBy}
        data-placeholder="Write your thoughts here..."
        onInput={emitChange}
        onKeyUp={syncActiveMarks}
        onMouseUp={syncActiveMarks}
      />
    </div>
  );
}
