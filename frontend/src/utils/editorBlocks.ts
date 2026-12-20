/**
 * Block formatting for the note editor (headings, quote, lists).
 *
 * The browser's own formatBlock/list commands merge several selected lines into
 * one block and turn a removed list into loose styled text, so a second click
 * could not bring the original lines back. These helpers change one line at a
 * time and move the existing nodes, which keeps inline formatting and the caret.
 */
export type BlockType = 'p' | 'h2' | 'h3' | 'blockquote' | 'ul' | 'ol';

const BLOCK_TAGS = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'PRE', 'BLOCKQUOTE', 'UL', 'OL', 'LI']);

function isBlock(node: Node): node is HTMLElement {
  return node instanceof HTMLElement && BLOCK_TAGS.has(node.tagName);
}

function isList(node: Node | null): node is HTMLElement {
  return node instanceof HTMLElement && (node.tagName === 'UL' || node.tagName === 'OL');
}

function isBlank(node: Node): boolean {
  return !node.textContent?.trim();
}

/** Puts loose text (e.g. the first typed line) into paragraphs so every line has a block. */
function wrapLooseText(parent: HTMLElement): void {
  let run: HTMLElement | null = null;
  for (const child of Array.from(parent.childNodes)) {
    if (isBlock(child)) {
      run = null;
    } else if (!run && child.nodeType === Node.TEXT_NODE && isBlank(child)) {
      child.remove(); // whitespace between blocks
    } else {
      if (!run) {
        run = document.createElement('p');
        child.before(run);
      }
      run.append(child);
    }
  }
}

/** Wraps loose text in the whole note; moving nodes resets the selection, so it is put back. */
function wrapAllLooseText(editor: HTMLElement): void {
  const selection = document.getSelection();
  const { anchorNode, anchorOffset, focusNode, focusOffset } = selection ?? {};
  const before = editor.childNodes.length;
  const wasLoose = Array.from(editor.childNodes).some((node) => !isBlock(node));
  wrapLooseText(editor);
  editor.querySelectorAll('blockquote').forEach((quote) => {
    if (Array.from(quote.children).some(isBlock)) {
      wrapLooseText(quote);
    }
  });
  if (
    (wasLoose || editor.childNodes.length !== before) &&
    anchorNode &&
    focusNode &&
    anchorNode !== editor &&
    focusNode !== editor &&
    editor.contains(anchorNode) &&
    editor.contains(focusNode)
  ) {
    selection?.setBaseAndExtent(anchorNode, anchorOffset ?? 0, focusNode, focusOffset ?? 0);
  }
}

/** Every line of the note: a paragraph, heading, quote or list item. */
function collectLines(parent: HTMLElement): HTMLElement[] {
  return Array.from(parent.children).flatMap((child) => {
    if (!isBlock(child)) {
      return [];
    }
    if (child.tagName === 'LI') {
      return [child, ...Array.from(child.children).filter(isList).flatMap(collectLines)];
    }
    return Array.from(child.children).some(isBlock) ? collectLines(child) : [child];
  });
}

/** A line's own content, without any list nested under it. */
function ownNodes(line: HTMLElement): ChildNode[] {
  return Array.from(line.childNodes).filter((node) => !isList(node));
}

function lineType(line: HTMLElement): string {
  if (line.tagName === 'LI') {
    return line.parentElement?.tagName.toLowerCase() ?? 'ul';
  }
  return line.closest('blockquote') ? 'blockquote' : line.tagName.toLowerCase();
}

function selectedLines(editor: HTMLElement): HTMLElement[] {
  const selection = document.getSelection();
  if (!selection || selection.rangeCount === 0) {
    return [];
  }
  const range = selection.getRangeAt(0);
  if (!editor.contains(range.commonAncestorContainer)) {
    return [];
  }

  const touched = collectLines(editor).filter((line) => {
    const nodes = ownNodes(line);
    const span = document.createRange();
    span.selectNodeContents(line);
    if (nodes.length > 0) {
      span.setEndAfter(nodes[nodes.length - 1]);
    }
    return (
      range.compareBoundaryPoints(Range.END_TO_START, span) <= 0 &&
      range.compareBoundaryPoints(Range.START_TO_END, span) >= 0
    );
  });
  if (range.collapsed || touched.length < 2) {
    return touched.slice(0, 1);
  }

  // A selection can end right at the edge of a line without covering any of it
  // (triple-click does this); such a line is not part of the selection.
  const edgeText = (line: HTMLElement, edge: 'start' | 'end'): string => {
    const part = document.createRange();
    part.selectNodeContents(line);
    if (edge === 'start') {
      part.setStart(range.startContainer, range.startOffset);
    } else {
      part.setEnd(range.endContainer, range.endOffset);
    }
    return part.toString();
  };
  const first = touched[0];
  const last = touched[touched.length - 1];
  const covered = touched.filter(
    (line) =>
      !(line === last && line.contains(range.endContainer) && !edgeText(line, 'end')) &&
      !(
        line === first &&
        line.contains(range.startContainer) &&
        !isBlank(line) &&
        !edgeText(line, 'start')
      ),
  );
  return covered.length > 0 ? covered : [first];
}

/** The type shared by all selected lines, or null when they differ. */
export function currentBlockType(editor: HTMLElement): string | null {
  const types = new Set(selectedLines(editor).map(lineType));
  return types.size === 1 ? [...types][0] : null;
}

/** Removes wrappers left empty after a line was taken out of them. */
function tidy(node: Node | null): void {
  if (!(node instanceof HTMLElement)) {
    return;
  }
  for (const item of Array.from(node.querySelectorAll('li'))) {
    const nested = Array.from(item.children).filter(isList);
    if (nested.length > 0 && ownNodes(item).every(isBlank)) {
      item.replaceWith(...nested.flatMap((list) => Array.from(list.childNodes)));
    }
  }
  for (const list of [node, ...Array.from(node.querySelectorAll('ul, ol'))]) {
    if (isBlank(list) && !list.querySelector('br')) {
      list.remove();
    }
  }
}

/** Turns one line into `type`, splitting the list or quote it was part of. */
function convertLine(editor: HTMLElement, line: HTMLElement, type: BlockType): HTMLElement {
  const next = document.createElement(type === 'ul' || type === 'ol' ? 'li' : type);
  let block: HTMLElement = next;
  if (next.tagName === 'LI') {
    block = document.createElement(type);
    block.append(next);
  }

  if (line.tagName === 'LI') {
    // items nested under this one move up a level and follow it
    const nested = Array.from(line.children).filter(isList);
    line.after(...nested.flatMap((list) => Array.from(list.childNodes)));
    nested.forEach((list) => list.remove());
  }

  let top = line;
  while (top.parentElement && top.parentElement !== editor) {
    top = top.parentElement;
  }
  if (top === line) {
    line.before(block);
  } else {
    const rest = document.createRange();
    rest.setStartAfter(line);
    rest.setEndAfter(top);
    const tail = rest.extractContents();
    const tailNodes = Array.from(tail.childNodes);
    top.after(block, tail);
    tailNodes.forEach(tidy);
  }

  for (const child of Array.from(line.childNodes)) {
    next.append(...(isBlock(child) ? Array.from(child.childNodes) : [child]));
  }
  if (!next.hasChildNodes()) {
    next.append(document.createElement('br'));
  }
  line.remove();
  if (top !== line) {
    tidy(top);
  }
  return next;
}

/** Joins lists of the same kind that ended up next to each other, so numbering continues. */
function joinLists(item: HTMLElement): void {
  const list = item.parentElement;
  if (!isList(list)) {
    return;
  }
  const previous = list.previousElementSibling;
  const following = list.nextElementSibling;
  if (previous?.tagName === list.tagName) {
    list.prepend(...Array.from(previous.childNodes));
    previous.remove();
  }
  if (following?.tagName === list.tagName) {
    list.append(...Array.from(following.childNodes));
    following.remove();
  }
}

/** Applies a block type to the selected lines; if they all have it already, removes it. */
export function toggleBlocks(editor: HTMLElement, type: BlockType): void {
  wrapAllLooseText(editor);
  if (!editor.hasChildNodes()) {
    const empty = document.createElement('p');
    empty.append(document.createElement('br'));
    editor.append(empty);
  }

  const selected = selectedLines(editor);
  const lines = selected.length > 0 ? selected : collectLines(editor).slice(0, 1);
  convertLines(editor, lines, lines.every((line) => lineType(line) === type) ? 'p' : type);
}

/** Turns the selected lines of one kind (or of every kind) back into paragraphs. */
export function clearBlocks(editor: HTMLElement, type: string): void {
  const lines = selectedLines(editor).filter((line) =>
    type === 'all' ? lineType(line) !== 'p' : lineType(line) === type,
  );
  convertLines(editor, lines, 'p');
}

function convertLines(editor: HTMLElement, lines: HTMLElement[], target: BlockType): void {
  const selection = document.getSelection();
  if (!selection || lines.length === 0) {
    return;
  }
  const { anchorNode, anchorOffset, focusNode, focusOffset } = selection;
  const range = selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
  const backwards =
    range !== null && (range.startContainer !== anchorNode || range.startOffset !== anchorOffset);

  const converted = new Map<Node, HTMLElement>();
  for (const line of lines) {
    converted.set(line, convertLine(editor, line, target));
  }
  const results = [...converted.values()];
  results.forEach(joinLists);

  // Text nodes were moved, not copied, so most selections are still valid.
  const restore = (node: Node | null, offset: number, atStart: boolean): [Node, number] => {
    const moved = node ? (converted.get(node) ?? node) : null;
    if (moved && moved !== editor && editor.contains(moved) && !isList(moved)) {
      return [moved, Math.min(offset, moved.childNodes.length || (moved.textContent ?? '').length)];
    }
    return atStart
      ? [results[0], 0]
      : [results[results.length - 1], results[results.length - 1].childNodes.length];
  };
  const collapsed = anchorNode === focusNode && anchorOffset === focusOffset;
  selection.setBaseAndExtent(
    ...restore(anchorNode, anchorOffset, collapsed || !backwards),
    ...restore(focusNode, focusOffset, collapsed || backwards),
  );
}

/** Records which nodes sit where, so a block change can be undone in place. */
export function captureStructure(editor: HTMLElement): () => void {
  const structure = [editor, ...Array.from(editor.querySelectorAll<HTMLElement>('*'))].map(
    (el) => [el, Array.from(el.childNodes)] as const,
  );
  const selection = document.getSelection();
  const saved =
    selection?.anchorNode && selection.focusNode
      ? ([
          selection.anchorNode,
          selection.anchorOffset,
          selection.focusNode,
          selection.focusOffset,
        ] as const)
      : null;
  return () => {
    structure.forEach(([el]) => el.replaceChildren());
    structure.forEach(([el, children]) => el.append(...children));
    if (saved && editor.contains(saved[0]) && editor.contains(saved[2])) {
      selection?.setBaseAndExtent(...saved);
    }
  };
}

export type ClearableFormat =
  | 'bold'
  | 'italic'
  | 'underline'
  | 'strikeThrough'
  | 'link'
  | 'h1'
  | 'pre'
  | Exclude<BlockType, 'p'>;

const INLINE_SELECTORS: Array<[ClearableFormat, string]> = [
  ['bold', 'b, strong, [style*="font-weight: bold"]'],
  ['italic', 'i, em, [style*="font-style: italic"]'],
  ['underline', 'u, [style*="underline"]'],
  ['strikeThrough', 's, strike, [style*="line-through"]'],
  ['link', 'a'],
];
const BLOCK_FORMATS: ClearableFormat[] = ['h1', 'h2', 'h3', 'pre', 'blockquote', 'ul', 'ol'];

export function isBlockFormat(format: string): boolean {
  return (BLOCK_FORMATS as string[]).includes(format);
}

/** With only a caret, the line it is in counts as the selection. */
function selectedRange(editor: HTMLElement): Range | null {
  const selection = document.getSelection();
  if (!selection || selection.rangeCount === 0 || !editor.contains(selection.anchorNode)) {
    return null;
  }
  const range = selection.getRangeAt(0);
  if (!range.collapsed) {
    return range;
  }
  const [line] = selectedLines(editor);
  if (!line) {
    return null;
  }
  const whole = document.createRange();
  const nodes = ownNodes(line);
  whole.selectNodeContents(line);
  if (nodes.length > 0) {
    whole.setEndAfter(nodes[nodes.length - 1]);
  }
  return whole;
}

/** The formatting found in the selected text, for the Clear menu. */
export function formatsInSelection(editor: HTMLElement): ClearableFormat[] {
  wrapAllLooseText(editor);
  const range = selectedRange(editor);
  if (!range) {
    return [];
  }
  const found = new Set<string>(selectedLines(editor).map(lineType));
  const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const text = walker.currentNode as Text;
    const start = text === range.startContainer ? range.startOffset : 0;
    const end = text === range.endContainer ? range.endOffset : text.length;
    if (range.intersectsNode(text) && end > start) {
      for (const [format, selector] of INLINE_SELECTORS) {
        const match = text.parentElement?.closest(selector);
        if (match && match !== editor && editor.contains(match)) {
          found.add(format);
        }
      }
    }
  }
  return [...INLINE_SELECTORS.map(([format]) => format), ...BLOCK_FORMATS].filter((format) =>
    found.has(format),
  );
}

/** Selects the caret's whole line while `action` runs, then puts the caret back. */
export function withLineSelected(editor: HTMLElement, action: () => void): void {
  const selection = document.getSelection();
  const line = selection?.isCollapsed ? selectedLines(editor)[0] : undefined;
  const whole = line ? selectedRange(editor) : null;
  if (!selection || !line || !whole) {
    action();
    return;
  }
  const beforeCaret = document.createRange();
  beforeCaret.selectNodeContents(line);
  beforeCaret.setEnd(selection.anchorNode ?? line, selection.anchorOffset);
  let offset = beforeCaret.toString().length;

  selection.setBaseAndExtent(
    whole.startContainer,
    whole.startOffset,
    whole.endContainer,
    whole.endOffset,
  );
  action();

  const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const { length } = walker.currentNode as Text;
    if (offset <= length) {
      selection.collapse(walker.currentNode, offset);
      return;
    }
    offset -= length;
  }
  selection.collapse(line, 0);
}
