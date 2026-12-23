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

/**
 * Puts loose text (e.g. the first typed line) into paragraphs so every line has
 * a block. Returns whether anything moved.
 */
function wrapLooseText(parent: HTMLElement): boolean {
  let run: HTMLElement | null = null;
  let changed = false;
  for (const child of Array.from(parent.childNodes)) {
    if (isBlock(child)) {
      run = null;
    } else if (!run && child.nodeType === Node.TEXT_NODE && isBlank(child)) {
      child.remove(); // whitespace between blocks
      changed = true;
    } else {
      if (!run) {
        run = document.createElement('p');
        child.before(run);
      }
      run.append(child);
      changed = true;
    }
  }
  return changed;
}

/** Remembers a selection endpoint by the nodes around it, so it survives moving them. */
function trackPoint(node: Node, offset: number): () => [Node, number] {
  if (node instanceof Text) {
    return () => [node, offset];
  }
  const after = Array.from(node.childNodes).slice(offset);
  return () => {
    const next = after.find((child) => child.parentNode && node.contains(child));
    return next?.parentNode
      ? [next.parentNode, Array.from(next.parentNode.childNodes).indexOf(next)]
      : [node, node.childNodes.length];
  };
}

/** Wraps loose text in the whole note; moving nodes resets the selection, so it is put back. */
function wrapAllLooseText(editor: HTMLElement): void {
  const selection = document.getSelection();
  const {
    anchorNode = null,
    anchorOffset = 0,
    focusNode = null,
    focusOffset = 0,
  } = selection ?? {};
  const points =
    editor.contains(anchorNode) && editor.contains(focusNode) && anchorNode && focusNode
      ? [trackPoint(anchorNode, anchorOffset), trackPoint(focusNode, focusOffset)]
      : null;
  let changed = wrapLooseText(editor);
  editor.querySelectorAll('blockquote').forEach((quote) => {
    if (Array.from(quote.children).some(isBlock)) {
      changed = wrapLooseText(quote) || changed;
    }
  });
  if (changed && points) {
    const [anchor, focus] = points.map((point) => point());
    if (editor.contains(anchor[0]) && editor.contains(focus[0])) {
      selection?.setBaseAndExtent(...anchor, ...focus);
    }
  }
}

function clampOffset(node: Node, offset: number): number {
  return Math.min(offset, node instanceof Text ? node.length : node.childNodes.length);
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
    // an item without a list around it (possible in imported notes) counts as a bullet
    return isList(line.parentElement) ? line.parentElement.tagName.toLowerCase() : 'ul';
  }
  return line.closest('blockquote') ? 'blockquote' : line.tagName.toLowerCase();
}

/** The parts of the note a line covers; text after a nested list is a second part. */
function ownRanges(line: HTMLElement): Range[] {
  const ranges: Range[] = [];
  let previous: ChildNode | null = null;
  for (const node of ownNodes(line)) {
    if (!previous || previous.nextSibling !== node) {
      const range = document.createRange();
      range.setStartBefore(node);
      ranges.push(range);
    }
    ranges[ranges.length - 1].setEndAfter(node);
    previous = node;
  }
  if (ranges.length === 0) {
    const range = document.createRange();
    range.setStart(line, 0);
    ranges.push(range);
  }
  return ranges;
}

function touches(range: Range, part: Range): boolean {
  return (
    range.compareBoundaryPoints(Range.END_TO_START, part) <= 0 &&
    range.compareBoundaryPoints(Range.START_TO_END, part) >= 0
  );
}

/** Whether the selection covers at least one character of the line's own text. */
function coversText(range: Range, line: HTMLElement): boolean {
  return ownRanges(line).some((part) => {
    if (!touches(range, part)) {
      return false;
    }
    if (range.compareBoundaryPoints(Range.START_TO_START, part) > 0) {
      part.setStart(range.startContainer, range.startOffset);
    }
    if (range.compareBoundaryPoints(Range.END_TO_END, part) < 0) {
      part.setEnd(range.endContainer, range.endOffset);
    }
    return part.toString() !== '';
  });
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

  const lines = collectLines(editor);
  if (range.collapsed) {
    // the innermost line around the caret, so a nested item wins over its parent
    for (let node: Node | null = range.startContainer; node && node !== editor;) {
      if (lines.includes(node as HTMLElement)) {
        return [node as HTMLElement];
      }
      node = node.parentNode;
    }
  }
  const touched = lines.filter((line) => ownRanges(line).some((part) => touches(range, part)));
  if (range.collapsed || touched.length < 2) {
    return touched.slice(0, 1);
  }

  // A selection can end right at the edge of a line without covering any of it
  // (triple-click does this); such a line is not part of the selection.
  const last = touched[touched.length - 1];
  const covered = touched.filter(
    (line) =>
      coversText(range, line) ||
      (ownNodes(line).every(isBlank) && !(line === last && line.contains(range.endContainer))),
  );
  return covered.length > 0 ? covered : [touched[0]];
}

/** Every block format on a line; a heading or list item can also be inside a quote. */
function lineFormats(line: HTMLElement): string[] {
  const own = line.tagName === 'LI' ? lineType(line) : line.tagName.toLowerCase();
  return [
    ...(['p', 'div', 'blockquote'].includes(own) ? [] : [own]),
    ...(line.closest('blockquote') ? ['blockquote'] : []),
  ];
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

/** Moves the items of same-type lists directly after `list` into it. */
function absorbNextLists(list: HTMLElement): void {
  for (
    let next = list.nextElementSibling;
    list.isConnected && next?.tagName === list.tagName;
    next = list.nextElementSibling
  ) {
    list.append(...Array.from(next.childNodes));
    next.remove();
  }
}

/** Turns one line into `type`, splitting the list or quote it was part of. */
function convertLine(editor: HTMLElement, line: HTMLElement, type: string): HTMLElement {
  const next = document.createElement(type === 'ul' || type === 'ol' ? 'li' : type);
  let block: HTMLElement = next;
  if (next.tagName === 'LI') {
    block = document.createElement(type);
    block.append(next);
  }

  // Lists nested under an item follow it and keep their type; text after them
  // becomes an item of its own, so nothing changes order.
  const following: HTMLElement[] = [];
  if (line.tagName === 'LI') {
    const children = Array.from(line.childNodes);
    const firstList = children.findIndex(isList);
    let rest: HTMLElement | null = null;
    for (const node of firstList < 0 ? [] : children.slice(firstList)) {
      if (isList(node)) {
        node.remove();
        following.push(node);
        rest = null;
      } else if (rest) {
        rest.append(node);
      } else if (!isBlank(node)) {
        rest = document.createElement('li');
        rest.append(node);
        const list = document.createElement(lineType(line));
        list.append(rest);
        following.push(list);
      }
    }
  }

  let top = line;
  while (top.parentElement && top.parentElement !== editor) {
    top = top.parentElement;
  }
  if (top === line) {
    line.before(block);
    block.after(...following);
    following.forEach(absorbNextLists);
  } else {
    const rest = document.createRange();
    rest.setStartAfter(line);
    rest.setEndAfter(top);
    const tail = rest.extractContents();
    const tailNodes = Array.from(tail.childNodes);
    top.after(block, ...following, tail);
    tailNodes.forEach(tidy);
    following.forEach(absorbNextLists);
  }

  // an imported item can hold several paragraphs; a line break keeps them apart
  let needsBreak = false;
  for (const child of Array.from(line.childNodes)) {
    if (isBlock(child) && next.hasChildNodes()) {
      needsBreak = true;
    }
    const hasBreak =
      child.nodeName === 'BR' || (child instanceof Element && child.querySelector('br'));
    if (isBlank(child) && !hasBreak && (needsBreak || isBlock(child.nextSibling ?? document))) {
      continue; // whitespace or an empty block between them
    }
    if (needsBreak) {
      next.append(document.createElement('br'));
    }
    next.append(...(isBlock(child) ? Array.from(child.childNodes) : [child]));
    needsBreak = isBlock(child);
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
  const target = lines.every((line) => lineType(line) === type) ? 'p' : type;
  convertLines(editor, lines, () => target);
}

/**
 * Removes one block format from the selected lines, or all of them. Removing just
 * one keeps the other: a heading in a quote stays a heading when the quote goes.
 */
export function clearBlocks(editor: HTMLElement, type: string): void {
  const lines = selectedLines(editor).filter((line) =>
    type === 'all' ? lineFormats(line).length > 0 : lineFormats(line).includes(type),
  );
  convertLines(editor, lines, (line) =>
    type === 'all' ? 'p' : (lineFormats(line).find((format) => format !== type) ?? 'p'),
  );
}

function convertLines(
  editor: HTMLElement,
  lines: HTMLElement[],
  targetOf: (line: HTMLElement) => string,
): void {
  const selection = document.getSelection();
  if (!selection || lines.length === 0) {
    return;
  }
  const { anchorNode, anchorOffset, focusNode, focusOffset } = selection;
  const range = selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
  const backwards =
    range !== null && (range.startContainer !== anchorNode || range.startOffset !== anchorOffset);

  // An endpoint on the editor itself (Select all can do this) means "before/after
  // this child", so remember the line there; its position may change below.
  const allLines = collectLines(editor);
  const lineAtEdge = (offset: number, atStart: boolean): HTMLElement | undefined => {
    const child = editor.childNodes[atStart ? offset : offset - 1] ?? null;
    const inside = allLines.filter((line) => child?.contains(line));
    return atStart ? (inside[0] ?? allLines.at(-1)) : (inside.at(-1) ?? allLines[0]);
  };
  const collapsed = anchorNode === focusNode && anchorOffset === focusOffset;
  const anchorLine = lineAtEdge(anchorOffset, collapsed || !backwards);
  const focusLine = lineAtEdge(focusOffset, collapsed || backwards);

  const converted = new Map<Node, HTMLElement>();
  for (const line of lines) {
    converted.set(line, convertLine(editor, line, targetOf(line)));
  }
  const results = [...converted.values()];
  results.forEach(joinLists);

  // Text nodes were moved, not copied, so most selections are still valid.
  const restore = (
    node: Node | null,
    offset: number,
    edge: HTMLElement | undefined,
    atStart: boolean,
  ): [Node, number] => {
    const origin = node === editor ? (edge ?? null) : node;
    const moved = origin ? (converted.get(origin) ?? origin) : null;
    if (moved && editor.contains(moved) && !isList(moved)) {
      const wanted = node !== editor ? offset : atStart ? 0 : Infinity;
      return [moved, clampOffset(moved, wanted)];
    }
    return atStart
      ? [results[0], 0]
      : [results[results.length - 1], results[results.length - 1].childNodes.length];
  };
  selection.setBaseAndExtent(
    ...restore(anchorNode, anchorOffset, anchorLine, collapsed || !backwards),
    ...restore(focusNode, focusOffset, focusLine, collapsed || backwards),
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

export type InlineFormat = 'bold' | 'italic' | 'underline' | 'strikeThrough';
export type ClearableFormat = InlineFormat | 'link' | 'h1' | 'pre' | Exclude<BlockType, 'p'>;

const INLINE_FORMATS: ClearableFormat[] = ['bold', 'italic', 'underline', 'strikeThrough', 'link'];
const BLOCK_FORMATS: ClearableFormat[] = ['h1', 'h2', 'h3', 'pre', 'blockquote', 'ul', 'ol'];

const TAG_FORMATS: Partial<Record<string, ClearableFormat>> = {
  B: 'bold',
  STRONG: 'bold',
  I: 'italic',
  EM: 'italic',
  U: 'underline',
  S: 'strikeThrough',
  STRIKE: 'strikeThrough',
  A: 'link',
};

export function isBlockFormat(format: string): boolean {
  return (BLOCK_FORMATS as string[]).includes(format);
}

/** Formatting an element has through its style attribute instead of a tag. */
export function styleFormats(el: HTMLElement): InlineFormat[] {
  const { fontWeight, fontStyle, textDecoration, textDecorationLine } = el.style;
  const decoration = `${textDecoration} ${textDecorationLine}`;
  const formats: InlineFormat[] = [];
  if (fontWeight === 'bold' || Number(fontWeight) >= 600) formats.push('bold');
  if (fontStyle === 'italic') formats.push('italic');
  if (decoration.includes('underline')) formats.push('underline');
  if (decoration.includes('line-through')) formats.push('strikeThrough');
  return formats;
}

/** The selection, or the caret's whole line (without items nested under it). */
function selectedRanges(editor: HTMLElement): Range[] {
  const selection = document.getSelection();
  if (!selection || selection.rangeCount === 0 || !editor.contains(selection.anchorNode)) {
    return [];
  }
  const range = selection.getRangeAt(0);
  return range.collapsed ? selectedLines(editor).flatMap(ownRanges) : [range];
}

/** The formatting found in the selected text, for the Clear menu. */
export function formatsInSelection(editor: HTMLElement): ClearableFormat[] {
  wrapAllLooseText(editor);
  const ranges = selectedRanges(editor);
  if (ranges.length === 0) {
    return [];
  }
  const found = new Set<string>(selectedLines(editor).flatMap(lineFormats));
  const isSelected = (text: Text): boolean =>
    ranges.some((range) => {
      const start = text === range.startContainer ? range.startOffset : 0;
      const end = text === range.endContainer ? range.endOffset : text.length;
      return range.intersectsNode(text) && end > start;
    });
  const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const text = walker.currentNode as Text;
    if (!isSelected(text)) {
      continue;
    }
    for (let el = text.parentElement; el && el !== editor; el = el.parentElement) {
      const byTag = TAG_FORMATS[el.tagName];
      if (byTag) {
        found.add(byTag);
      }
      styleFormats(el).forEach((format) => found.add(format));
    }
  }
  return [...INLINE_FORMATS, ...BLOCK_FORMATS].filter((format) => found.has(format));
}

/** Selects the caret's whole line while `action` runs, then puts the caret back. */
export function withLineSelected(editor: HTMLElement, action: () => void): void {
  const selection = document.getSelection();
  const line = selection?.isCollapsed ? selectedLines(editor)[0] : undefined;
  if (!selection || !line) {
    action();
    return;
  }
  const beforeCaret = document.createRange();
  beforeCaret.selectNodeContents(line);
  beforeCaret.setEnd(selection.anchorNode ?? line, selection.anchorOffset);
  let offset = beforeCaret.toString().length;

  for (const part of ownRanges(line)) {
    selection.setBaseAndExtent(
      part.startContainer,
      part.startOffset,
      part.endContainer,
      part.endOffset,
    );
    if (!selection.isCollapsed) {
      action();
    }
  }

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
