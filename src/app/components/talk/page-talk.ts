import {
  DestroyRef,
  Directive,
  ElementRef,
  HostListener,
  afterNextRender,
  afterRenderEffect,
  computed,
  inject,
  untracked,
} from '@angular/core';
import { AskBarComponent } from './ask-bar.component';
import { AskButtonComponent } from './ask-button.component';
import { AskIconComponent } from './ask-icon.component';
import { ChatsTabComponent } from './chats-tab.component';
import { SelectionAskComponent } from './selection-ask.component';
import { TalkActionsComponent } from './talk-actions.component';
import { TalkDialogsComponent } from './talk-dialogs.component';
import { TalkPanelComponent } from './talk-panel.component';
import { TalkAsk, TalkSelectionDirective } from './talk-selection.directive';
import { applyFocusBlur, clearFocusBlur } from './talk.focus';
import { PromptSet, TalkContext, TalkSection } from './talk.models';
import { TalkState } from './talk.state';

/** The backend's limits for a focus (shared/agent_chat FocusBody). */
const MAX_FOCUS_TITLE = 300;
const MAX_FOCUS_TEXT = 8000;

/**
 * What a page with Ask Gemini imports: the panel, Conversations, the ask bar, the pills and icons,
 * and Ask Gemini by selected words.
 */
export const PAGE_TALK_IMPORTS = [
  TalkPanelComponent,
  ChatsTabComponent,
  AskBarComponent,
  AskButtonComponent,
  AskIconComponent,
  TalkActionsComponent,
  TalkDialogsComponent,
  TalkSelectionDirective,
  SelectionAskComponent,
];

/**
 * The chat docked beside a page's main column, as on the claims history page (overview-history
 * page: gap 24px), and the drawer it becomes on narrow screens. Every page with Ask Gemini lists
 * these with its own styles.
 */
export const PAGE_TALK_STYLES = `
  .layout {
    display: flex;
    align-items: flex-start;
    gap: 24px;
  }
  .layout.is-expanded {
    --report-panel-width: clamp(560px, 45vw, 860px);
  }
  .main {
    flex: 1 1 auto;
    min-width: 0;
  }
  .panel {
    position: sticky;
    top: 24px;
    z-index: 20;
    flex: 0 0 var(--report-panel-width);
    min-width: 0;
    height: calc(100vh - 48px);
  }
  :host-context(.portal-embedded) .panel {
    height: 760px;
  }
  /* Below 1200px the panel is a drawer over the page. */
  @media (max-width: 1199.98px) {
    .panel {
      position: fixed;
      inset-block: 24px;
      inset-inline-start: 24px;
      z-index: 60;
      width: min(480px, calc(100vw - 48px));
      height: auto;
      border-radius: 24px;
      box-shadow: var(--report-drawer-shadow);
    }
  }
  @media (max-width: 767.98px) {
    .panel {
      inset: 0;
      width: 100%;
      border-radius: 0;
    }
  }
  /* A reopened chat scrolls its section into view, clear of the page's top. */
  [data-section] {
    scroll-margin-top: 72px;
  }
`;

/**
 * A section of the page, or one row of it (`row`), in focus: its title and the text the page shows
 * for it, which the backend reads with the question (TalkFocus).
 */
export function pageContext(
  section: TalkSection,
  title: string,
  text: string,
  prompts: PromptSet,
  row?: string,
): TalkContext {
  const label = title.trim().slice(0, MAX_FOCUS_TITLE);
  const context: TalkContext = {
    section,
    label,
    target: null,
    focus: { title: label, text: text.trim().slice(0, MAX_FOCUS_TEXT) },
    prompts,
  };
  if (row !== undefined) context.row = row;
  return context;
}

/** A row's cells as the page shows them, one "Heading: value" a line; empty cells are left out. */
export function rowText(cells: ReadonlyArray<readonly [string, unknown]>): string {
  return cells
    .map(([heading, value]) => [heading, value === null || value === undefined ? '' : String(value).trim()] as const)
    .filter(([, value]) => value !== '')
    .map(([heading, value]) => `${heading}: ${value}`)
    .join('\n');
}

/**
 * Ask Gemini on a page that answers only (the backend's page_talk.py), as the applicant page has it
 * for one applicant: the page provides TalkState, opens it on its scope (TalkState.openPage), and
 * asks about the whole page (null), a section (a pill) or one row (its icon), each a pageContext.
 * The section or row in focus keeps its highlight while the rest of the main column blurs
 * (talk.focus.ts); a click on the blur or Esc leaves focus. A chat reopened from Conversations finds
 * its focus again by title among talkContexts(), and scrolls to it.
 *
 * The page marks what can be in focus: `data-section` on a section, `data-row` on a row in it.
 */
@Directive()
export abstract class PageTalkHost {
  protected readonly talk = inject(TalkState);
  protected readonly talkHost = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly talkDestroyRef = inject(DestroyRef);
  /** The chat docks beside the page while it is open and the page shows its results. */
  protected readonly showsPanel = computed(() => this.talk.panelOpen() && this.talk.tab() === 'results');
  private dimmed: HTMLElement[] = [];
  private focusTarget: HTMLElement | null = null;

  /** Every section and row the page can be asked about now, for a chat reopened from Conversations. */
  protected abstract talkContexts(): TalkContext[];

  constructor() {
    this.talk.focusResolver = ({ focusTitle }) => {
      const title = focusTitle?.trim();
      if (!title) return null;
      return this.talkContexts().find((context) => (context.focus?.title ?? context.label) === title) ?? null;
    };
    afterRenderEffect(() => {
      const context = this.talk.reveal();
      if (!context) return;
      untracked(() => {
        this.spot(context)?.scrollIntoView({ block: context.row ? 'center' : 'start' });
        this.talk.reveal.set(null);
      });
    });
    afterRenderEffect(() => {
      const context = this.talk.context();
      const shown = this.talk.tab() === 'results';
      untracked(() => this.focusOn(context && shown ? this.spot(context) : null));
    });
    const leaveFocus = (event: MouseEvent) => {
      if (this.focusTarget && (event.target as Element | null)?.closest('.focus-dim')) {
        event.preventDefault();
        event.stopPropagation();
        this.talk.clearFocus();
      }
    };
    afterNextRender(() => this.talkHost.addEventListener('click', leaveFocus, true));
    this.talkDestroyRef.onDestroy(() => {
      this.talkHost.removeEventListener('click', leaveFocus, true);
      this.focusOn(null);
    });
  }

  @HostListener('document:keydown.escape')
  protected leaveTalkFocus(): void {
    this.talk.clearFocus();
  }

  /** Ask Gemini about a section or one row of it (`row`), or the whole page (null). */
  protected askAbout(context: TalkContext | null): void {
    this.talk.ask(context);
  }

  /**
   * Ask Gemini by words selected on the page: a new conversation about the row or section they are
   * in, with the words as its quote. Words across sections, or outside them, ask about the page.
   */
  protected askAt(ask: TalkAsk): void {
    const contexts = ask.section ? this.talkContexts().filter((c) => c.section === ask.section) : [];
    const context =
      (ask.row !== null ? contexts.find((c) => c.row === ask.row) : undefined) ??
      contexts.find((c) => c.row === undefined) ??
      null;
    this.talk.ask(context, ask.quote);
  }

  /** True while the chat is on this row of `section`: it keeps its highlight. */
  protected isFocusedRow(section: TalkSection, row: string): boolean {
    const context = this.talk.context();
    return context?.section === section && context.row === row;
  }

  /** True while the chat is on the whole of `section`. */
  protected focusesSection(section: TalkSection): boolean {
    const context = this.talk.context();
    return context?.section === section && context.row === undefined;
  }

  /** The element a focus points at: its row, else its section. */
  private spot(context: TalkContext): HTMLElement | null {
    const section = this.talkHost.querySelector<HTMLElement>(`[data-section="${CSS.escape(context.section)}"]`);
    if (!section || context.row === undefined) return section;
    return section.querySelector<HTMLElement>(`[data-row="${CSS.escape(context.row)}"]`) ?? section;
  }

  /** Blurs the main column around `target`, or clears it; a new target scrolls into view. */
  private focusOn(target: HTMLElement | null): void {
    const entering = target !== null && target !== this.focusTarget;
    clearFocusBlur(this.dimmed);
    this.dimmed = [];
    this.focusTarget = null;
    const root = this.talkHost.querySelector<HTMLElement>('.layout > .main');
    if (!target || !root?.contains(target)) return;
    this.dimmed = applyFocusBlur(target, root);
    this.focusTarget = target;
    if (entering) target.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
}
