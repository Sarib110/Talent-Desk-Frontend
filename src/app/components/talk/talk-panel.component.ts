import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterRenderEffect,
  computed,
  inject,
  viewChild,
} from '@angular/core';
import {
  STARTER_PROMPTS,
  followUps,
} from './talk.prompts';
import { TalkState } from './talk.state';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { TalkIconComponent } from './talk-icon.component';
import { talkAsset } from './talk.assets';
import { aiIcon } from '../../ai-brand';
import { ProposalCardComponent } from './proposal-card.component';
import { AnswerComponent } from './answer.component';
import { EditPendingComponent } from './edit-pending.component';
import { PromptChipsComponent } from './prompt-chips.component';
import { TalkComposerComponent } from './talk-composer.component';
import { TypingDotsComponent } from './typing-dots.component';

/** The space left above a reply the chat shows from its start. */
const REPLY_TOP_GAP = 12;

/**
 * Ask Gemini: the chat docked beside the results (a drawer on smaller screens), at a fixed width
 * whatever it shows. It holds one conversation at a time, focused on a card, a row, a section or
 * the whole evaluation; "All conversations" opens the Conversations tab with the others. Like
 * Shazam's chat, it opens with Gemini's greeting as its first message and the starter questions
 * under it. Replies stream in as Markdown with their sources under them, follow-up questions and
 * suggested edits, which are applied from the chat only. A reply with a suggested edit shows
 * from its start, not from the questions under it.
 */
@Component({
  selector: 'app-talk-panel',
  standalone: true,
  imports: [
    TranslatePipe,
    AnswerComponent,
    EditPendingComponent,
    TalkIconComponent,
    ProposalCardComponent,
    PromptChipsComponent,
    TalkComposerComponent,
    TypingDotsComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './talk-panel.component.html',
  host: {
    role: 'complementary',
    '[attr.aria-label]': 'label()',
    '(keydown.escape)': 'state.escape()',
  },
  styles: [
    `
      /* Long lines in a reply or a suggested edit wrap or end in "…"; they never widen the panel. */
      :host {
        display: block;
        min-width: 0;
      }
      .panel {
        display: flex;
        flex-direction: column;
        min-width: 0;
        height: 100%;
        padding: 20px 20px 24px;
        overflow: hidden;
        border: 1px solid var(--talk-border);
        border-radius: 24px;
        background:
          radial-gradient(ellipse 80% 34% at 50% 34%, var(--talk-glow-top), transparent),
          radial-gradient(ellipse 80% 30% at 50% 74%, var(--talk-glow-bottom), transparent),
          var(--talk-bg);
        box-shadow: var(--talk-shadow);
      }
      .head {
        display: flex;
        align-items: center;
        gap: 6px;
      }
      .identity {
        display: flex;
        flex: 1;
        align-items: center;
        justify-content: center;
        gap: 8px;
        min-width: 0;
      }
      .logo {
        flex: none;
        width: 22px;
        height: 22px;
        object-fit: contain;
        color: var(--report-text);
      }
      .title {
        min-width: 0;
        margin: 0;
        overflow: hidden;
        font-size: 14px;
        font-weight: 600;
        text-overflow: ellipsis;
        white-space: nowrap;
        color: var(--report-text);
      }
      .back {
        display: inline-flex;
        align-self: flex-start;
        align-items: center;
        gap: 4px;
        height: 26px;
        margin-top: 12px;
        padding-inline: 6px 10px;
        border-radius: 999px;
        font-size: 12px;
        color: var(--report-text-soft);
        cursor: pointer;
        transition:
          color 0.2s ease,
          background-color 0.2s ease;
      }
      .back:hover {
        color: var(--report-text);
        background: var(--report-hover);
      }
      /* The chevron points to the end of the line; back points to its start. */
      .back-icon {
        transform: scaleX(-1);
      }
      :host-context([dir='rtl']) .back-icon {
        transform: none;
      }
      /* Shazam's focus banner (legal-analyst floating-legal-assistant .focus-banner), value for value. */
      .focus {
        display: flex;
        flex: none;
        align-items: center;
        gap: 8px;
        margin-top: 12px;
        padding-block: 6px;
        padding-inline: 12px 4px;
        border: 1px solid var(--ast-border);
        border-radius: 12px;
        background: var(--ast-chip);
        font-family: 'Cairo', sans-serif;
        font-size: 11px;
        color: var(--ast-muted);
      }
      .focus img {
        flex: none;
        width: 14px;
        height: 14px;
        object-fit: contain;
      }
      .focus-lead {
        flex: none;
      }
      .focus-label {
        min-width: 0;
        overflow: hidden;
        font-weight: 500;
        text-overflow: ellipsis;
        white-space: nowrap;
        color: var(--ast-text);
      }
      .focus-clear {
        display: inline-flex;
        flex: none;
        margin-inline-start: auto;
        padding: 4px;
        border-radius: 9999px;
        color: inherit;
        cursor: pointer;
      }
      .focus-clear:hover {
        background: var(--ast-hover);
        color: var(--ast-text);
      }
      /* Scrolls by wheel, touch and keyboard, with no scrollbar drawn. */
      .messages {
        display: flex;
        flex: 1;
        flex-direction: column;
        gap: 16px;
        min-height: 0;
        margin-top: 16px;
        overflow-y: auto;
        scrollbar-width: none;
      }
      .messages::-webkit-scrollbar {
        display: none;
      }
      /* The greeting reads as the answers do (app-answer). */
      .greeting {
        margin: 0;
        font-size: 14px;
        line-height: 1.6;
        overflow-wrap: anywhere;
        color: var(--talk-reply-text);
      }
      .question,
      .answer {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      /* Gemini's messages start in from the edge, as Shazam's answers (ps-4 md:ps-8). */
      .answer,
      app-typing-dots.waiting {
        padding-inline-start: 16px;
      }
      @media (min-width: 48rem) {
        .answer,
        app-typing-dots.waiting {
          padding-inline-start: 32px;
        }
      }
      .question {
        align-items: flex-end;
      }
      .bubble {
        max-width: 90%;
        padding: 10px 14px;
        border-radius: 14px;
        border-start-end-radius: 4px;
        background: var(--talk-bubble);
        color: var(--talk-bubble-text);
      }
      /* Shazam's quote of the selected words at the top of the user's message, value for value. */
      .bubble-quote {
        display: -webkit-box;
        margin-bottom: 6px;
        padding-inline-start: 8px;
        overflow: hidden;
        border-inline-start: 2px solid var(--ast-muted);
        font-family: 'Cairo', sans-serif;
        font-size: 11px;
        line-height: 1.625;
        overflow-wrap: anywhere;
        color: var(--ast-muted);
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 3;
      }
      @media (min-width: 768px) {
        .bubble-quote {
          font-size: 12px;
        }
      }
      .bubble-text {
        margin: 0;
        font-size: 13px;
        line-height: 1.6;
        white-space: pre-line;
        overflow-wrap: anywhere;
      }
      .sent-file {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        max-width: 100%;
        font-size: 11px;
        color: var(--report-text-soft);
      }
      .sent-file bdi {
        overflow: hidden;
        white-space: nowrap;
        text-overflow: ellipsis;
      }
      .reply {
        margin: 0;
        font-size: 14px;
        line-height: 1.6;
        white-space: pre-line;
        overflow-wrap: anywhere;
        color: var(--report-rejected);
      }
      .restart {
        align-self: flex-start;
        height: 28px;
        padding: 0 12px;
        border-radius: 999px;
        background: var(--talk-send);
        font-size: 12px;
        color: #ffffff;
        cursor: pointer;
      }
      .restart:disabled {
        opacity: 0.55;
        cursor: not-allowed;
      }
      /* Shazam's waiting dots sit where the answer will start; the dots while a conversation
         reopens stay at the edge, as Shazam's do (its own padding overrides ps-4 there). */
      app-typing-dots {
        align-self: flex-start;
      }
      .icon-button {
        display: inline-flex;
        flex: none;
        align-items: center;
        justify-content: center;
        width: 28px;
        height: 28px;
        border-radius: 8px;
        color: var(--report-text);
        cursor: pointer;
      }
      .icon-button:hover {
        background: var(--report-hover);
      }
      button:focus-visible {
        outline: 2px solid var(--report-focus);
        outline-offset: 2px;
      }
      @media (max-width: 767.98px) {
        .panel {
          border-radius: 0;
        }
      }
    `,
  ],
})
export class TalkPanelComponent {
  protected readonly state = inject(TalkState);
  protected readonly logo = aiIcon();
  protected readonly attachIcon = talkAsset('attach.svg');
  private readonly translationService = inject(TranslationService);

  protected readonly label = computed(() =>
    this.translationService.translate('talk.gemini'),
  );
  /** The focused item's starter prompts, or the page's own, in the page's language. */
  protected readonly starters = computed(() => {
    const language = this.translationService.language();
    const prompts = this.state.context()?.prompts ?? this.state.prompts();
    return STARTER_PROMPTS[prompts].map((p) => p[language]);
  });
  /**
   * The questions under the latest answer: its follow-ups, filled in from the starter prompts to
   * four, leaving out what was already asked. None under an answer that failed.
   */
  protected readonly followUps = computed(() => {
    const messages = this.state.messages();
    const last = messages[messages.length - 1];
    if (!last || last.role === 'user' || last.failed) return [];
    const asked = messages.filter((m) => m.role === 'user').map((m) => m.text);
    return followUps(last.suggestions ?? [], this.starters(), asked);
  });

  private readonly messages = viewChild<ElementRef<HTMLElement>>('messages');
  /** The reply with a suggested edit the chat last showed from its start, and whether its card was in. */
  private anchored: string | null = null;

  constructor() {
    // Keep the newest message in view. A reply that brings a suggested edit is shown from its
    // start instead: as the edit is being prepared, and once more as its card arrives (the reply
    // may only then be long enough to scroll). It reads from the top, and the user scrolls on to
    // the questions under it.
    afterRenderEffect(() => {
      const all = this.state.messages();
      this.state.working();
      const messages = this.messages()?.nativeElement;
      if (!messages) return;
      const last = all[all.length - 1];
      if (last?.role === 'agent' && (last.proposalId || last.proposing)) {
        const anchor = `${last.id}:${last.proposalId ?? ''}`;
        if (this.anchored === anchor) return;
        const reply = messages.querySelector<HTMLElement>(`[data-message="${last.id}"]`);
        if (reply) {
          this.anchored = anchor;
          messages.scrollTop +=
            reply.getBoundingClientRect().top - messages.getBoundingClientRect().top - REPLY_TOP_GAP;
          return;
        }
      }
      messages.scrollTop = messages.scrollHeight;
    });
  }

  /** A starter prompt or a follow-up question. */
  protected ask(text: string): void {
    if (this.state.working() || this.state.uploading()) return;
    this.state.send(text);
  }
}
