import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { TalkCitation, TalkSource } from './talk.models';
import { citedPages, renderAnswer } from './talk.answer';
import { TalkState } from './talk.state';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { displayFileName } from '../../utils/file-name';

/** A cited paragraph longer than this shows three lines, with Show all. */
const LONG_PARAGRAPH = 240;
/** Words of three letters or more; a paragraph needs three to be shown. */
const WORDS = /\p{L}{3,}/gu;

/**
 * A cited paragraph as shown. Answers saved before 2026-10-26 can hold a scanned table's empty
 * cells ('| | |'): those go, and a paragraph left without words is not shown.
 */
function readableParagraph(paragraph: string | null | undefined): string {
  const text = (paragraph ?? '').replace(/\|(?:\s*\|)+/g, '|').trim();
  return (text.match(WORDS)?.length ?? 0) >= 3 ? text : '';
}

/**
 * An Ask Gemini answer: Markdown without its citations, then Sources: each page it cites, by
 * file and page (opening it there), with the paragraph the answer rests on when the backend
 * found it. The files are named under the answer only, never inside it. renderAnswer sanitises
 * the HTML with DOMPurify, so Angular's sanitiser is bypassed. The HTML is inserted with
 * innerHTML, which scoped styles cannot reach, so this component's styles are global and all
 * start with its tag.
 */
@Component({
  selector: 'app-answer',
  standalone: true,
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  host: { dir: 'auto', '(click)': 'openCitation($event)' },
  template: `
    <div [innerHTML]="html()"></div>
    <!-- Shazam's cursor at the end of an answer while it streams in. -->
    @if (streaming() && text()) {
      <span class="answer-caret" aria-hidden="true"></span>
    }
    @if (cited().length) {
      <div class="answer-sources">
        <p class="answer-sources-title">{{ 'talk.sources' | translate }}</p>
        <ul>
          @for (item of cited(); track $index) {
            <li>
              <button
                type="button"
                class="cite"
                [attr.data-doc]="item.citation.document_id"
                [attr.data-page]="item.citation.page ?? 1"
                [title]="item.label"
              >
                <span class="cite-name">{{ item.name }}</span>
                @if (item.page) {
                  <span class="cite-page"> · {{ item.page }}</span>
                }
              </button>
              @if (item.paragraph) {
                <p
                  class="answer-source-paragraph"
                  dir="auto"
                  [class.is-clamped]="item.long && !expanded().has($index)"
                >
                  {{ item.paragraph }}
                </p>
                @if (item.long) {
                  <button
                    type="button"
                    class="answer-source-more"
                    [attr.aria-expanded]="expanded().has($index)"
                    (click)="toggle($index)"
                  >
                    {{
                      (expanded().has($index) ? 'talk.showLess' : 'talk.showAll')
                        | translate
                    }}
                  </button>
                }
              }
            </li>
          }
        </ul>
      </div>
    }
  `,
  styles: [
    `
      app-answer {
        display: block;
        font-size: 14px;
        line-height: 1.6;
        overflow-wrap: anywhere;
        color: var(--talk-reply-text);
      }
      app-answer :is(p, ul, ol, pre, table, blockquote, h1, h2, h3, h4) {
        margin: 0 0 10px;
      }
      app-answer > div > :last-child {
        margin-bottom: 0;
      }
      /* Shazam's (legal-analyst: inline-block w-1.5 h-3.5 bg-blue-400 ms-1 animate-pulse
         align-middle, Tailwind 4), value for value. */
      app-answer .answer-caret {
        display: inline-block;
        width: 6px;
        height: 14px;
        margin-inline-start: 4px;
        vertical-align: middle;
        background-color: oklch(70.7% 0.165 254.624);
        animation: answer-caret-pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite;
      }
      @keyframes answer-caret-pulse {
        50% {
          opacity: 0.5;
        }
      }
      app-answer :is(h1, h2, h3, h4) {
        font-size: 14px;
        font-weight: 600;
        color: var(--report-text);
      }
      app-answer :is(ul, ol) {
        padding-inline-start: 20px;
      }
      app-answer ul {
        list-style: disc;
      }
      app-answer ol {
        list-style: decimal;
      }
      app-answer li + li {
        margin-top: 4px;
      }
      app-answer strong {
        font-weight: 600;
        color: var(--report-text);
      }
      app-answer a {
        color: var(--talk-chip-text);
        text-decoration: underline;
      }
      app-answer code {
        padding: 1px 4px;
        border-radius: 4px;
        background: var(--talk-bubble);
        font-size: 12px;
      }
      app-answer blockquote {
        padding-inline-start: 10px;
        border-inline-start: 2px solid var(--talk-rule);
        color: var(--report-text-soft);
      }
      app-answer table {
        display: block;
        max-width: 100%;
        overflow-x: auto;
        border-collapse: collapse;
        font-size: 12px;
      }
      app-answer :is(th, td) {
        padding: 6px 10px;
        border: 1px solid var(--talk-rule);
        text-align: start;
      }
      app-answer th {
        font-weight: 600;
        color: var(--report-text);
      }
      app-answer button.cite {
        display: inline-flex;
        max-width: 100%;
        padding: 0 8px;
        border-radius: 999px;
        background: var(--talk-chip);
        font-size: 11px;
        font-weight: 500;
        line-height: 20px;
        vertical-align: baseline;
        white-space: nowrap;
        color: var(--talk-chip-text);
        cursor: pointer;
      }
      /* A long file name gives way; the page stays in view. */
      app-answer button.cite .cite-name {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      app-answer button.cite .cite-page {
        flex: none;
        white-space: pre;
      }
      app-answer button.cite:hover {
        filter: brightness(1.15);
      }
      app-answer :is(button.cite, .answer-source-more):focus-visible {
        outline: 2px solid var(--report-focus);
        outline-offset: 2px;
      }
      app-answer .answer-sources {
        margin-top: 12px;
        padding-top: 10px;
        border-top: 1px solid var(--talk-rule);
      }
      app-answer .answer-sources-title {
        margin: 0 0 6px;
        font-size: 12px;
        font-weight: 600;
        color: var(--report-text);
      }
      app-answer .answer-sources ul {
        display: flex;
        flex-direction: column;
        gap: 10px;
        margin: 0;
        padding: 0;
        list-style: none;
      }
      app-answer .answer-sources li + li {
        margin-top: 0;
      }
      app-answer .answer-source-paragraph {
        margin: 4px 0 0;
        padding-inline-start: 10px;
        border-inline-start: 2px solid var(--talk-rule);
        font-size: 12px;
        line-height: 1.5;
        color: var(--report-text-soft);
      }
      app-answer .answer-source-paragraph.is-clamped {
        display: -webkit-box;
        overflow: hidden;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 3;
      }
      app-answer .answer-source-more {
        margin-top: 2px;
        font-size: 12px;
        color: var(--talk-chip-text);
        cursor: pointer;
      }
    `,
  ],
})
export class AnswerComponent {
  readonly text = input.required<string>();
  readonly sources = input<TalkSource[] | undefined>([]);
  readonly citations = input<TalkCitation[] | undefined>([]);
  /** True while the reply streams in: a citation still being written stays out of the text. */
  readonly streaming = input(false);

  private readonly state = inject(TalkState);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly translationService = inject(TranslationService);

  protected readonly html = computed(() =>
    this.sanitizer.bypassSecurityTrustHtml(renderAnswer(this.text(), this.streaming())),
  );
  /**
   * The Sources list: each cited passage with its file, page and paragraph, then any other page
   * the answer cites (an answer saved before passages were kept, or a page whose paragraph was
   * not found), with its file and page only.
   */
  protected readonly cited = computed(() => {
    const citations = this.citations() ?? [];
    const sources = new Map((this.sources() ?? []).map((s) => [s.ref.toUpperCase(), s]));
    const listed = new Set(citations.map((c) => `${c.ref.toUpperCase()}|${c.page}`));
    const others: { citation: TalkCitation; pages: string }[] = [];
    for (const { ref, page, pages } of citedPages(this.text())) {
      const source = sources.get(ref);
      if (!source || listed.has(`${ref}|${page}`)) continue;
      listed.add(`${ref}|${page}`);
      others.push({ citation: { ...source, page, paragraph: '', quote: null }, pages });
    }
    return [
      ...citations.map((citation) => ({ citation, pages: citation.page?.toString() ?? null })),
      ...others,
    ].map(({ citation, pages }) => {
      const name = displayFileName(citation.filename) || citation.ref;
      const page = pages === null ? null : this.pageLabel(pages);
      const paragraph = readableParagraph(citation.paragraph);
      return {
        citation,
        name,
        page,
        label: page === null ? name : `${name} · ${page}`,
        paragraph,
        long: paragraph.length > LONG_PARAGRAPH,
      };
    });
  });
  /** The Sources entries whose whole paragraph is shown. */
  protected readonly expanded = signal<ReadonlySet<number>>(new Set());

  protected toggle(index: number): void {
    const expanded = new Set(this.expanded());
    if (!expanded.delete(index)) expanded.add(index);
    this.expanded.set(expanded);
  }

  private pageLabel(pages: string): string {
    return this.translationService.translate('talk.citationPage', { page: pages });
  }

  /** A citation chip opens its document at the cited page. */
  protected openCitation(event: MouseEvent): void {
    const chip = (event.target as Element | null)?.closest<HTMLElement>('button.cite');
    if (!chip) return;
    this.state.openCitation(chip.dataset['doc'] ?? '', Number(chip.dataset['page']) || 1);
  }
}
