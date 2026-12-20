export interface DiffPart {
  type: 'same' | 'added' | 'removed';
  text: string;
}

// Above this many word pairs the comparison would freeze the page.
const MAX_COMPARISONS = 4_000_000;

/** Word-by-word difference between two texts (longest common subsequence). */
export function diffWords(before: string, after: string): DiffPart[] {
  const a = before.match(/\s+|\S+/g) ?? [];
  const b = after.match(/\s+|\S+/g) ?? [];
  const parts: DiffPart[] = [];
  const add = (type: DiffPart['type'], text: string): void => {
    const last = parts.at(-1);
    if (!text) {
      return;
    }
    if (last?.type === type) {
      last.text += text;
    } else {
      parts.push({ type, text });
    }
  };

  // Most edits touch one spot, so skip the equal start and end first.
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) {
    start += 1;
  }
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA -= 1;
    endB -= 1;
  }
  add('same', a.slice(0, start).join(''));

  const oldWords = a.slice(start, endA);
  const newWords = b.slice(start, endB);
  const width = newWords.length + 1;
  if (oldWords.length * newWords.length > MAX_COMPARISONS) {
    add('removed', oldWords.join(''));
    add('added', newWords.join(''));
  } else {
    // common[i * width + j]: length of the longest match of oldWords[i..] and newWords[j..]
    const common = new Uint32Array((oldWords.length + 1) * width);
    for (let i = oldWords.length - 1; i >= 0; i -= 1) {
      for (let j = newWords.length - 1; j >= 0; j -= 1) {
        common[i * width + j] =
          oldWords[i] === newWords[j]
            ? common[(i + 1) * width + j + 1] + 1
            : Math.max(common[(i + 1) * width + j], common[i * width + j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while (i < oldWords.length || j < newWords.length) {
      if (i < oldWords.length && j < newWords.length && oldWords[i] === newWords[j]) {
        add('same', oldWords[i]);
        i += 1;
        j += 1;
      } else if (
        i < oldWords.length &&
        (j === newWords.length || common[(i + 1) * width + j] >= common[i * width + j + 1])
      ) {
        add('removed', oldWords[i]);
        i += 1;
      } else {
        add('added', newWords[j]);
        j += 1;
      }
    }
  }

  add('same', a.slice(endA).join(''));
  return parts;
}

export function countWords(parts: DiffPart[], type: DiffPart['type']): number {
  return parts
    .filter((part) => part.type === type)
    .reduce((total, part) => total + (part.text.match(/\S+/g)?.length ?? 0), 0);
}
