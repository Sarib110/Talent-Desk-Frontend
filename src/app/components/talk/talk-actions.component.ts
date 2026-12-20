import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { AskButtonComponent } from './ask-button.component';
import { TalkIconComponent } from './talk-icon.component';
import { TalkContext } from './talk.models';
import { TalkState } from './talk.state';

/**
 * Conversations and Ask Gemini at the top of a page's table, as on the claims history page
 * (claims-agent overview-history: its .chats-button beside the pill, value for value). Ask Gemini
 * opens a new conversation about `context`: the whole page when it is null. Never blurred in focus
 * mode (talk-keep), so the Conversations tab stays one click away.
 */
@Component({
  selector: 'app-talk-actions',
  imports: [TranslatePipe, AskButtonComponent, TalkIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'talk-keep' },
  template: `
    <button
      type="button"
      class="chats-button"
      [attr.aria-pressed]="state.tab() === 'chats'"
      (click)="state.openChats()"
    >
      <app-talk-icon name="chats" [size]="15" />
      {{ 'talk.conversations' | translate }}
    </button>
    <button reportAskButton type="button" [disabled]="state.working()" (click)="state.ask(context())"></button>
  `,
  styles: [
    `
      :host {
        display: inline-flex;
        align-items: center;
        gap: 12px;
      }
      /* Conversations, beside Ask Gemini and shaped as it is (ask-button.component.ts). */
      .chats-button {
        display: inline-flex;
        align-items: center;
        gap: 7px;
        height: 30px;
        padding: 0 13px 0 11px;
        border-radius: 999px;
        background: var(--report-talk-button);
        font-size: 12px;
        font-weight: 500;
        white-space: nowrap;
        color: var(--report-talk-button-text);
        cursor: pointer;
        transition: filter 0.2s ease;
      }
      .chats-button:hover {
        filter: brightness(1.2);
      }
      .chats-button[aria-pressed='true'] {
        box-shadow: inset 0 0 0 1px var(--talk-input-border);
      }
      .chats-button:focus-visible {
        outline: 2px solid var(--report-focus);
        outline-offset: 2px;
      }
    `,
  ],
})
export class TalkActionsComponent {
  protected readonly state = inject(TalkState);
  /** What Ask Gemini asks about; null asks about the whole page. */
  readonly context = input<TalkContext | null>(null);
}
