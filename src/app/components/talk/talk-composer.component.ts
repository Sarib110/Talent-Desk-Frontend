import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterRenderEffect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { TalkState } from './talk.state';
import { VoiceInput } from './talk.voice';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TalkIconComponent } from './talk-icon.component';

/**
 * The message box of the Ask Gemini chat: the selected words as a quote chip, the microphone
 * (which dictates into the box) and Send. No Attach: files are not sent from these chats (user,
 * 2026-11-03); the files of earlier messages still show in the conversation.
 */
@Component({
  selector: 'app-talk-composer',
  standalone: true,
  imports: [TranslatePipe, TalkIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [VoiceInput],
  template: `
    @if (state.quote(); as quote) {
      <div class="quote-chip">
        <app-talk-icon name="lines" [size]="14" />
        <bdi class="quote-text" [title]="quote">“{{ quote }}”</bdi>
        <button
          type="button"
          class="quote-clear"
          [attr.aria-label]="'talk.removeQuote' | translate"
          (click)="state.quote.set(null)"
        >
          <app-talk-icon name="clear" [size]="12" />
        </button>
      </div>
    }
    <div class="rule"></div>

    <form class="input-row" (submit)="send($event)">
      <input
        #prompt
        class="prompt"
        type="text"
        dir="auto"
        maxlength="4000"
        [placeholder]="'talk.askAnything' | translate"
        [attr.aria-label]="'talk.askAnything' | translate"
        [value]="draft()"
        (input)="draft.set(prompt.value)"
      />
      <button
        type="button"
        class="mic"
        [class.is-recording]="voice.state() === 'recording'"
        [class.is-busy]="voice.state() === 'transcribing'"
        [disabled]="voice.state() === 'starting' || voice.state() === 'transcribing'"
        [attr.aria-pressed]="voice.state() === 'recording'"
        [attr.aria-label]="
          (voice.state() === 'recording' ? 'talk.stopRecording' : 'talk.voiceInput')
            | translate
        "
        (click)="dictate()"
      >
        <app-talk-icon [name]="voice.state() === 'recording' ? 'stop' : 'mic'" [size]="16" />
      </button>
      <button
        type="submit"
        class="send"
        [disabled]="!draft().trim() || state.working() || state.uploading()"
      >
        {{ 'talk.send' | translate }}
        <app-talk-icon class="flip-rtl" name="send" [size]="15" />
      </button>
    </form>
  `,
  styles: [
    `
      :host {
        display: block;
        padding-top: 16px;
      }
      .rule {
        height: 1px;
        margin-bottom: 14px;
        background: var(--talk-rule);
      }
      /* Shazam's chip of the selected words (legal-analyst .focus-chip), value for value; the
         message box sits 16px below it there too. */
      .quote-chip {
        display: flex;
        align-items: center;
        gap: 6px;
        width: fit-content;
        max-width: 100%;
        margin-bottom: 16px;
        padding-block: 4px;
        padding-inline: 12px 4px;
        border: 1px solid var(--ast-border);
        border-radius: 9999px;
        background: var(--ast-chip);
        font-family: 'Cairo', sans-serif;
        font-size: 11px;
        color: var(--ast-muted);
      }
      .quote-text {
        min-width: 0;
        overflow: hidden;
        font-weight: 500;
        text-overflow: ellipsis;
        white-space: nowrap;
        color: var(--ast-text);
      }
      .quote-clear {
        display: inline-flex;
        flex: none;
        padding: 4px;
        border-radius: 9999px;
        color: inherit;
        cursor: pointer;
      }
      .quote-clear:hover {
        background: var(--ast-hover);
        color: var(--ast-text);
      }
      .input-row {
        display: flex;
        align-items: center;
        gap: 4px;
        height: 46px;
        padding: 4px;
        border: 1px solid var(--talk-input-border);
        border-radius: 999px;
        background: var(--talk-input);
      }
      .mic,
      .send {
        display: inline-flex;
        flex: none;
        align-items: center;
        justify-content: center;
        cursor: pointer;
      }
      .mic:hover {
        background: var(--report-hover);
      }
      .send {
        gap: 7px;
        height: 100%;
        padding: 0 16px;
        border-radius: 999px;
        background: var(--talk-send);
        font-size: 12px;
        color: #ffffff;
      }
      .send:disabled {
        opacity: 0.55;
        cursor: not-allowed;
      }
      /* First in the box now Attach is gone: clear of its rounded end. */
      .prompt {
        flex: 1;
        min-width: 0;
        height: 100%;
        padding-block: 0;
        padding-inline: 14px 10px;
        background: transparent;
        outline: none;
        font-size: 13px;
        color: var(--report-text);
      }
      .prompt::placeholder {
        color: var(--talk-placeholder);
      }
      .mic {
        width: 32px;
        height: 32px;
        border-radius: 50%;
        color: var(--report-text-soft);
      }
      .mic.is-recording {
        color: var(--report-rejected);
        animation: talk-recording 1.4s ease-in-out infinite;
      }
      .mic.is-busy {
        cursor: progress;
        opacity: 0.55;
      }
      @keyframes talk-recording {
        50% {
          background: var(--report-rejected-fill);
        }
      }
      button:focus-visible {
        outline: 2px solid var(--report-focus);
        outline-offset: 2px;
      }
      @media (prefers-reduced-motion: reduce) {
        .mic.is-recording {
          animation: none;
          opacity: 0.6;
        }
      }
    `,
  ],
})
export class TalkComposerComponent {
  protected readonly state = inject(TalkState);
  protected readonly voice = inject(VoiceInput);

  protected readonly draft = signal('');
  private readonly prompt = viewChild.required<ElementRef<HTMLInputElement>>('prompt');

  constructor() {
    // Ready to type when the chat opens, and whenever the focus or the quote changes.
    afterRenderEffect(() => {
      this.state.context();
      this.state.quote();
      this.prompt().nativeElement.focus();
    });
  }

  protected send(event: Event): void {
    event.preventDefault();
    if (!this.draft().trim() || this.state.working() || this.state.uploading()) return;
    this.state.send(this.draft());
    this.draft.set('');
  }

  /** Records, then adds the words to the message box. */
  protected dictate(): void {
    void this.voice.toggle((text) => {
      this.draft.update((draft) => (draft.trim() ? `${draft.trimEnd()} ${text}` : text));
      this.prompt().nativeElement.focus();
    });
  }
}
