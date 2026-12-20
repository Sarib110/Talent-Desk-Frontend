import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  computed,
  inject,
  input,
} from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { DiffSeg, wordDiff } from '../../utils/word-diff';

/** Markdown marks that stay outside the diff's tags, so tables, headings and lists keep their shape. */
const STRUCTURE = /^(?:\|+|[-:|]+|#{1,6}|[*+-]|\d+[.)])$/;

/** Bold marks show as bold in the rendered texts; the plain diff shows no asterisks. */
function plain(text: string): string {
  return text.replace(/\*\*/g, '');
}

/** Markdown as sanitised HTML, the way the page renders the AI Reasoning. */
function markdown(text: string): string {
  try {
    return DOMPurify.sanitize(marked.parse(text, { async: false, gfm: true }) as string);
  } catch {
    return DOMPurify.sanitize(text);
  }
}

/** The words of `text` in `tag`, its Markdown marks left out, so the line keeps its shape. */
function tagged(text: string, tag: 'del' | 'ins'): string {
  return text.replace(/\S+/g, (word) => (STRUCTURE.test(word) ? word : `<${tag}>${word}</${tag}>`));
}

/** A changed line: its removed and added words in their tags, in place. */
function changedLine(before: string, after: string): string {
  return wordDiff(before, after)
    .map(({ text, kind }: DiffSeg) =>
      kind === 'same' ? text : tagged(text, kind === 'removed' ? 'del' : 'ins'),
    )
    .join('');
}

/**
 * The two texts line by line, then rendered: unchanged lines as they are, a changed line with its
 * words marked in place, and lines only one text has with all their words marked. Matching lines
 * first keeps every heading, list item and table row whole: a word diff over the whole text
 * moved a reworded list item's last words out of the list.
 */
function markdownDiff(before: string, after: string): string {
  const a = before.split('\n');
  const b = after.split('\n');
  const lcs: number[][] = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }
  const lines: string[] = [];
  let removed: string[] = [];
  let added: string[] = [];
  // A run of changed lines: removed and added lines paired in order, the rest whole.
  const flush = () => {
    const pairs = Math.min(removed.length, added.length);
    for (let k = 0; k < pairs; k++) lines.push(changedLine(removed[k], added[k]));
    removed.slice(pairs).forEach((line) => lines.push(tagged(line, 'del')));
    added.slice(pairs).forEach((line) => lines.push(tagged(line, 'ins')));
    removed = [];
    added = [];
  };
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      flush();
      lines.push(b[j]);
      i++;
      j++;
    } else if (i < a.length && (j >= b.length || lcs[i + 1][j] >= lcs[i][j + 1])) {
      removed.push(a[i++]);
    } else {
      added.push(b[j++]);
    }
  }
  flush();
  return markdown(lines.join('\n'));
}

/**
 * A suggested edit's text: removed words struck through in red and added words in green
 * ("changes"), or the text as it would read ("final"). The AI Reasoning is Markdown with headings
 * and tables, so it shows rendered, as on the page, with its changed words marked in place;
 * a price shows as plain text. The rendered HTML goes in by innerHTML, which scoped styles
 * cannot reach, so this component's styles are global and all start with its tag.
 */
@Component({
  selector: 'app-edit-diff',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  template: `
    @if (markdown()) {
      <div class="text is-markdown" dir="auto" [innerHTML]="html()"></div>
    } @else {
      <p class="text" dir="auto">
        @if (mode() === 'final') {
          {{ final() }}
        } @else {
          @for (segment of segments(); track $index) {
            @switch (segment.kind) {
              @case ('removed') {
                <del>{{ segment.text }}</del>
              }
              @case ('added') {
                <ins>{{ segment.text }}</ins>
              }
              @default {
                <span>{{ segment.text }}</span>
              }
            }
          }
        }
      </p>
    }
  `,
  styles: [
    `
      app-edit-diff {
        display: block;
      }
      app-edit-diff .text {
        margin: 0;
        white-space: pre-line;
        overflow-wrap: anywhere;
      }
      app-edit-diff del {
        color: var(--report-rejected);
        text-decoration: line-through;
        text-decoration-color: color-mix(in srgb, var(--report-rejected) 70%, transparent);
      }
      app-edit-diff ins {
        border-radius: 3px;
        background: var(--report-approved-fill);
        font-weight: 600;
        text-decoration: none;
        color: var(--report-approved);
      }
      /* Rendered Markdown reads as the chat's answers do (app-answer). */
      app-edit-diff .text.is-markdown {
        white-space: normal;
      }
      app-edit-diff .is-markdown :is(p, ul, ol, table, blockquote, h1, h2, h3, h4) {
        margin: 0 0 10px;
      }
      app-edit-diff .is-markdown > :last-child {
        margin-bottom: 0;
      }
      app-edit-diff .is-markdown :is(h1, h2, h3, h4) {
        font-size: 13px;
        font-weight: 600;
        color: var(--report-text);
      }
      app-edit-diff .is-markdown :is(ul, ol) {
        padding-inline-start: 20px;
      }
      app-edit-diff .is-markdown ul {
        list-style: disc;
      }
      app-edit-diff .is-markdown ol {
        list-style: decimal;
      }
      app-edit-diff .is-markdown strong {
        font-weight: 600;
        color: var(--report-text);
      }
      app-edit-diff .is-markdown table {
        display: block;
        max-width: 100%;
        overflow-x: auto;
        border-collapse: collapse;
        font-size: 12px;
      }
      app-edit-diff .is-markdown :is(th, td) {
        padding: 6px 10px;
        border: 1px solid var(--talk-rule);
        text-align: start;
      }
      app-edit-diff .is-markdown th {
        font-weight: 600;
        color: var(--report-text);
      }
    `,
  ],
})
export class EditDiffComponent {
  readonly before = input.required<string>();
  readonly after = input.required<string>();
  readonly mode = input<'changes' | 'final'>('changes');
  /** The text is Markdown (the AI Reasoning): it shows rendered. */
  readonly markdown = input(false);

  private readonly sanitizer = inject(DomSanitizer);

  protected readonly segments = computed(() => wordDiff(plain(this.before()), plain(this.after())));
  protected readonly final = computed(() => plain(this.after()));
  /** DOMPurify sanitises the Markdown's HTML, so Angular's sanitiser is bypassed, as in app-answer. */
  protected readonly html = computed(() =>
    this.sanitizer.bypassSecurityTrustHtml(
      this.mode() === 'final'
        ? markdown(this.after())
        : markdownDiff(this.before(), this.after()),
    ),
  );
}
