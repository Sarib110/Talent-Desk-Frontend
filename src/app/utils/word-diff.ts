export interface DiffSeg {
  text: string;
  kind: 'same' | 'removed' | 'added';
}

/**
 * Word-level diff for suggested edits: the LCS over words of legal-analyst's word-diff.ts
 * (trailing whitespace kept with each word), returned as one list so removed and added words
 * read inline, in the order they replace each other.
 */
export function wordDiff(before: string, after: string): DiffSeg[] {
  const a = before.match(/\S+\s*/g) ?? [];
  const b = after.match(/\S+\s*/g) ?? [];
  // Very long texts skip the O(n*m) table: the whole text is shown as replaced.
  if (a.length * b.length > 250_000) {
    return [
      { text: before, kind: 'removed' },
      { text: after, kind: 'added' },
    ];
  }
  const key = (w: string) => w.trim();
  const lcs: number[][] = Array.from({ length: a.length + 1 }, () =>
    new Array(b.length + 1).fill(0),
  );
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lcs[i][j] =
        key(a[i]) === key(b[j]) ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }
  const out: DiffSeg[] = [];
  const push = (text: string, kind: DiffSeg['kind']) => {
    const last = out[out.length - 1];
    if (last?.kind === kind) last.text += text;
    else out.push({ text, kind });
  };
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && key(a[i]) === key(b[j])) {
      push(b[j], 'same');
      i++;
      j++;
    } else if (i < a.length && (j >= b.length || lcs[i + 1][j] >= lcs[i][j + 1])) {
      // Removed words first, so a replacement reads "old new".
      push(a[i++], 'removed');
    } else {
      push(b[j++], 'added');
    }
  }
  return out;
}
