/**
 * The part of the AI Reasoning a suggested edit changes, which its card shows instead of the whole
 * text (user, 2026-11-02: asked to shorten the award summary, or one selected line, the card
 * showed all of the AI Reasoning). The backend still saves the whole text; the card shows the
 * lines that differ, widened to whole paragraphs, list items and tables so they render, under the
 * heading of their section. A change across most of the text shows the whole text.
 */
export interface ReasoningPart {
  /** The heading of the section the change is in, shown above it; null when the part starts with it. */
  heading: string | null;
  /** The changed lines as they read before the edit, and in the suggestion. */
  before: string;
  after: string;
  /** The suggestion's text above and below the changed lines, which a reworded part goes between. */
  prefix: string;
  suffix: string;
}

const HEADING = /^#{1,6}\s/;
const LIST_ITEM = /^\s*(?:[*+-]|\d+[.)])\s/;
/** A change over more than this share of the lines shows the whole text. */
const WHOLE_SHARE = 0.75;

const blank = (line: string) => line.trim() === '';
const same = (a: string, b: string) => a.trimEnd() === b.trimEnd();

/** The part of `after` that differs from `before`; null when the whole text should show. */
export function reasoningPart(before: string, after: string): ReasoningPart | null {
  const a = before.replace(/\s+$/, '').split('\n');
  const b = after.replace(/\s+$/, '').split('\n');
  let start = 0;
  while (start < a.length && start < b.length && same(a[start], b[start])) start++;
  let tail = 0;
  while (
    tail < a.length - start &&
    tail < b.length - start &&
    same(a[a.length - 1 - tail], b[b.length - 1 - tail])
  ) {
    tail++;
  }
  if (start === a.length && start === b.length) return null;

  // Up to the line its block starts on: a heading or list item starts its own, a paragraph or
  // table starts after a blank line or heading. Down to the block's last line.
  const first = () => b[start] ?? a[start] ?? '';
  const opensBlock = (line: string) => HEADING.test(line) || LIST_ITEM.test(line);
  while (start > 0 && !blank(b[start - 1]) && !HEADING.test(b[start - 1]) && !opensBlock(first())) {
    start--;
  }
  while (tail > 0) {
    const next = b[b.length - tail];
    if (blank(next) || opensBlock(next)) break;
    tail--;
  }

  const changed = b.length - tail - start;
  if ((start === 0 && tail === 0) || changed > b.length * WHOLE_SHARE) return null;

  // The section it is in, unless the change starts with a heading of its own.
  let heading: string | null = null;
  if (!HEADING.test(b[start] ?? '') && !HEADING.test(a[start] ?? '')) {
    for (let line = start - 1; line >= 0; line--) {
      if (HEADING.test(b[line])) {
        heading = b[line];
        break;
      }
    }
  }
  return {
    heading,
    before: a.slice(start, a.length - tail).join('\n'),
    after: b.slice(start, b.length - tail).join('\n'),
    prefix: start ? `${b.slice(0, start).join('\n')}\n` : '',
    suffix: tail ? `\n${b.slice(b.length - tail).join('\n')}` : '',
  };
}

/**
 * The changed lines of a whole text built on the suggestion (the user's wording, or what was
 * saved); null when it no longer has the suggestion's text around them.
 */
export function partOf(part: ReasoningPart, whole: string): string | null {
  if (!whole.startsWith(part.prefix)) return null;
  const end = part.suffix ? whole.lastIndexOf(part.suffix) : whole.length;
  if (end < part.prefix.length) return null;
  if (part.suffix && !blank(whole.slice(end + part.suffix.length))) return null;
  return whole.slice(part.prefix.length, end);
}

/** The whole text with the changed lines in the user's wording. */
export function wholeWith(part: ReasoningPart, lines: string): string {
  return part.prefix + lines + part.suffix;
}

/** Changed lines as the card shows them: under their section's heading. */
export function underHeading(part: ReasoningPart, lines: string): string {
  return part.heading ? `${part.heading}\n\n${lines}` : lines;
}
