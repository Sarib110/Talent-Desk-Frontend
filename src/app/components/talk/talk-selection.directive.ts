import { DOCUMENT } from '@angular/common';
import {
  DestroyRef,
  Directive,
  ElementRef,
  afterNextRender,
  effect,
  inject,
  output,
  signal,
} from '@angular/core';
import { TalkSection } from './talk.models';
import { TalkState } from './talk.state';

/** Touch and keyboard selections end without a mouseup: they are read once they rest this long. */
const SETTLE_MS = 700;
/** Fewer selected characters than this offer no button: a stray click-and-drag. */
const MIN_QUOTE = 2;
/**
 * Where the button goes, as on Shazam's case page: 40px above the words when they are more than
 * 48px from the window's top, else 8px below them, its centre at least 60px from the sides.
 */
const BUTTON_ABOVE = 40;
const BUTTON_BELOW = 8;
const BUTTON_ROOM = 48;
const BUTTON_EDGE = 60;
/** Where selecting does not offer the button: controls and form fields. */
const CONTROLS = [
  'button',
  'a',
  'input',
  'textarea',
  'select',
  'label',
  '[contenteditable]',
  'app-edit-actions',
].join(', ');

/** Where on the applicant page something is: its section, and its row (a requirement or a document) if any. */
export interface TalkSpot {
  section: TalkSection;
  row: string | null;
}

/** What selected words ask Gemini about. `section` is null for words across several sections. */
export interface TalkAsk {
  section: TalkSection | null;
  row: string | null;
  quote: string;
}

/** Words selected on the page, waiting for their Ask Gemini button, and where it shows. */
export interface PendingAsk {
  ask: TalkAsk;
  top: number;
  left: number;
}

/**
 * Selecting words on the results shows an "Ask Gemini" button by them, as Shazam's case page
 * does; only its click opens the chat: on the row or section the words are in, with the words as
 * the quote of the next message (the chat shows it above its message box). The selection goes,
 * as on Shazam's page: nothing stays marked on the page. Sections carry `data-section` and
 * table rows `data-row`; the page turns the spot into a focus (`talkAsk`) and shows the
 * button from `pending`.
 */
@Directive({
  selector: '[talkSelection]',
  standalone: true,
  exportAs: 'talkSelection',
})
export class TalkSelectionDirective {
  readonly talkAsk = output<TalkAsk>();
  /** The selection the button offers; null while there is no button. */
  readonly pending = signal<PendingAsk | null>(null);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly document = inject(DOCUMENT);
  private readonly state = inject(TalkState);

  private pointerDown = false;
  private settling: ReturnType<typeof setTimeout> | undefined;
  /** The words the button offers. */
  private range: Range | null = null;

  constructor() {
    const destroyRef = inject(DestroyRef);

    afterNextRender(() => {
      const view = this.document.defaultView;
      const listeners: [string, (event: Event) => void][] = [
        ['pointerdown', (event) => this.onPointerDown(event)],
        ['pointerup', (event) => this.onPointerUp(event as PointerEvent)],
        ['pointercancel', () => (this.pointerDown = false)],
        ['mouseup', (event) => this.onMouseUp(event as MouseEvent)],
        ['selectionchange', () => this.onSelectionChange()],
        ['keydown', (event) => (event as KeyboardEvent).key === 'Escape' && this.dismiss()],
      ];
      const dismiss = () => this.dismiss();
      listeners.forEach(([type, listener]) => this.document.addEventListener(type, listener));
      // The button stays by the words: when they move, it goes.
      view?.addEventListener('scroll', dismiss, true);
      view?.addEventListener('resize', dismiss);
      destroyRef.onDestroy(() => {
        listeners.forEach(([type, listener]) => this.document.removeEventListener(type, listener));
        view?.removeEventListener('scroll', dismiss, true);
        view?.removeEventListener('resize', dismiss);
        clearTimeout(this.settling);
      });
    });

    // No button while a reply is on its way.
    effect(() => {
      if (this.state.working()) this.dismiss();
    });
  }

  /** The button's click: a new conversation about the words, which the chat shows as its quote. */
  confirm(): void {
    const pending = this.pending();
    this.dismiss();
    this.document.getSelection()?.removeAllRanges();
    if (!pending || this.state.working()) return;
    this.talkAsk.emit(pending.ask);
  }

  private dismiss(): void {
    clearTimeout(this.settling);
    this.range = null;
    if (this.pending()) this.pending.set(null);
  }

  private onPointerDown(event: Event): void {
    this.pointerDown = true;
    // A press on the button keeps it; anywhere else it goes, as a new selection may start.
    const target = event.target instanceof Element ? event.target : null;
    if (!target?.closest('.selection-ask')) this.dismiss();
  }

  private onPointerUp(event: PointerEvent): void {
    this.pointerDown = false;
    // Mouse selections are read on mouseup, once the browser has settled them.
    if (event.pointerType !== 'mouse') this.schedule(SETTLE_MS);
  }

  private onMouseUp(event: MouseEvent): void {
    this.pointerDown = false;
    if (event.button !== 0) return;
    // Let the browser settle the selection (a click collapses it) before reading it.
    this.schedule(0);
  }

  private onSelectionChange(): void {
    const selection = this.document.getSelection();
    if (!selection || selection.isCollapsed) {
      // A tap on the button can clear the selection before its click lands: the button waits.
      if (!this.pointerDown) this.dismiss();
      return;
    }
    if (!this.pointerDown) this.schedule(SETTLE_MS);
  }

  private schedule(delay: number): void {
    clearTimeout(this.settling);
    this.settling = setTimeout(() => this.capture(), delay);
  }

  /** Offers the button for the current selection, when it is words on the results. */
  private capture(): void {
    if (this.state.working() || isFormField(this.document.activeElement)) return;
    const selection = this.document.getSelection();
    if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return;
    const range = selection.getRangeAt(0);
    if (this.range && sameRange(this.range, range)) return;
    const ask = askFor(range, this.host);
    if (!ask || ask.quote.length < MIN_QUOTE) {
      this.dismiss();
      return;
    }
    this.range = range.cloneRange();
    const width = this.document.defaultView?.innerWidth ?? 0;
    this.pending.set({ ask, ...buttonPlace(range.getBoundingClientRect(), width) });
  }

}

/** Where the button goes for words in `rect` (viewport coordinates); the button centres on `left`. */
export function buttonPlace(rect: DOMRect, viewWidth: number): { top: number; left: number } {
  const above = rect.top > BUTTON_ROOM;
  return {
    top: above ? rect.top - BUTTON_ABOVE : rect.bottom + BUTTON_BELOW,
    left: Math.min(Math.max(rect.left + rect.width / 2, BUTTON_EDGE), viewWidth - BUTTON_EDGE),
  };
}

/** The section and row of the page that hold a node, if it is in one of `host`'s sections. */
export function spotAt(node: Node, host: Element): TalkSpot | null {
  const element = node instanceof Element ? node : node.parentElement;
  const section = element?.closest<HTMLElement>('[data-section]');
  if (!element || !section || !host.contains(section)) return null;
  const row = element.closest<HTMLElement>('[data-row]');
  return {
    section: section.dataset['section'] as TalkSection,
    row: row && section.contains(row) ? (row.dataset['row'] ?? null) : null,
  };
}

/**
 * What selected words ask about: the row both ends are in, else the section, else (across
 * sections) the whole request. Nothing for words in controls or reaching outside the sections,
 * such as the header or Select All.
 */
export function askFor(range: Range, host: Element): TalkAsk | null {
  const quote = range.toString().trim();
  if (!quote || isControl(range.commonAncestorContainer)) return null;
  const ends = textEnds(range);
  if (!ends) return null;
  const start = spotAt(ends[0], host);
  const end = spotAt(ends[1], host);
  if (!start || !end) return null;
  if (start.section !== end.section) return { section: null, row: null, quote };
  return { section: start.section, row: start.row === end.row ? start.row : null, quote };
}

/**
 * The first and last text nodes the range selects visible text in. A triple-click ends at the
 * start of the next block, often in the next section, which holds none of the words.
 */
function textEnds(range: Range): [Node, Node] | null {
  const root = range.commonAncestorContainer;
  const walker = (root.ownerDocument ?? (root as Document)).createTreeWalker(
    root,
    NodeFilter.SHOW_TEXT,
  );
  let first: Node | null = null;
  let last: Node | null = null;
  let inside = false;
  for (let node: Node | null = walker.currentNode; node; node = walker.nextNode()) {
    if (node.nodeType !== Node.TEXT_NODE) continue;
    if (!range.intersectsNode(node)) {
      // The range's text nodes come one after another: past the last of them, stop.
      if (inside) break;
      continue;
    }
    inside = true;
    const text = node.textContent ?? '';
    const from = node === range.startContainer ? range.startOffset : 0;
    const to = node === range.endContainer ? range.endOffset : text.length;
    if (!text.slice(from, to).trim()) continue;
    first ??= node;
    last = node;
  }
  return first && last ? [first, last] : null;
}

function isControl(node: Node): boolean {
  const element = node instanceof Element ? node : node.parentElement;
  return !!element?.closest(CONTROLS);
}

function isFormField(element: Element | null): boolean {
  return !!element?.matches('input, textarea, select, [contenteditable]');
}

function sameRange(a: Range, b: Range): boolean {
  return (
    a.startContainer === b.startContainer &&
    a.startOffset === b.startOffset &&
    a.endContainer === b.endContainer &&
    a.endOffset === b.endOffset
  );
}
