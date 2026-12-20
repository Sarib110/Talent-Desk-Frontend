import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { TalkState } from './talk.state';
import { VoiceInput } from './talk.voice';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TalkIconComponent } from './talk-icon.component';
import { aiIcon } from '../../ai-brand';

/**
 * "Ask me about this evaluation" ("Ask about all evaluations" on the history page): always on the
 * page, anchored to the bottom of the screen while the page scrolls; its question starts a new
 * conversation about the whole evaluation, and on the history page about every evaluation. It
 * steps aside while the chat, which has its own message box, is open. Place it as the last item
 * of the scrolling page. The claims pages' bar, value for value.
 */
@Component({
  selector: 'app-ask-bar',
  standalone: true,
  imports: [TranslatePipe, TalkIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [VoiceInput],
  host: {
    '[class.is-shown]': 'shown()',
    '[attr.inert]': 'shown() ? null : ""',
  },
  template: `
    <form class="bar" (submit)="send($event)">
      <img class="logo" [src]="logo" alt="" width="18" height="18" />
      <input
        #prompt
        class="prompt"
        type="text"
        dir="auto"
        maxlength="4000"
        [placeholder]="placeholder() | translate"
        [attr.aria-label]="placeholder() | translate"
        [value]="draft()"
        [disabled]="state.working()"
        (input)="draft.set(prompt.value)"
      />
      <button
        type="button"
        class="mic"
        [class.is-recording]="voice.state() === 'recording'"
        [class.is-busy]="voice.state() === 'transcribing'"
        [disabled]="
          state.working() || voice.state() === 'starting' || voice.state() === 'transcribing'
        "
        [attr.aria-pressed]="voice.state() === 'recording'"
        [attr.aria-label]="
          (voice.state() === 'recording' ? 'talk.stopRecording' : 'talk.voiceInput')
            | translate
        "
        (click)="dictate()"
      >
        <app-talk-icon [name]="voice.state() === 'recording' ? 'stop' : 'mic'" [size]="16" />
      </button>
      <button type="submit" class="send" [disabled]="!draft().trim() || state.working()">
        {{ 'talk.send' | translate }}
        <app-talk-icon class="flip-rtl" name="send" [size]="15" />
      </button>
    </form>
  `,
  styles: [
    `
      :host {
        position: sticky;
        bottom: 20px;
        z-index: 25;
        display: flex;
        justify-content: center;
        margin-top: 40px;
        pointer-events: none;
      }
      .bar {
        position: relative;
        display: flex;
        align-items: center;
        gap: 6px;
        width: min(980px, 100%);
        height: 56px;
        padding: 6px;
        padding-inline: 20px 8px;
        border-radius: 999px;
        background: var(--ask-bg);
        box-shadow: var(--ask-shadow);
        opacity: 0;
        visibility: hidden;
        transform: translateY(16px);
        transition:
          opacity 0.25s ease,
          transform 0.25s ease,
          visibility 0s linear 0.25s;
      }
      :host(.is-shown) .bar {
        opacity: 1;
        visibility: visible;
        transform: none;
        pointer-events: auto;
        transition:
          opacity 0.25s ease,
          transform 0.25s ease;
      }
      .bar::before {
        content: '';
        position: absolute;
        inset: 0;
        padding: 1px;
        border-radius: inherit;
        background: var(--ask-border);
        -webkit-mask:
          linear-gradient(#000 0 0) content-box,
          linear-gradient(#000 0 0);
        -webkit-mask-composite: xor;
        mask-composite: exclude;
        pointer-events: none;
      }
      .logo {
        flex: none;
        object-fit: contain;
      }
      .prompt {
        flex: 1;
        min-width: 0;
        height: 100%;
        padding-inline: 6px;
        background: transparent;
        outline: none;
        font-size: 14px;
        color: var(--report-text);
      }
      .prompt::placeholder {
        color: var(--talk-placeholder);
      }
      .mic,
      .send {
        display: inline-flex;
        flex: none;
        align-items: center;
        justify-content: center;
        cursor: pointer;
      }
      .mic {
        width: 36px;
        height: 36px;
        border-radius: 50%;
        color: var(--report-text-soft);
      }
      .mic:hover:not(:disabled) {
        background: var(--report-hover);
      }
      .mic.is-recording {
        color: var(--report-rejected);
        animation: ask-recording 1.4s ease-in-out infinite;
      }
      .mic.is-busy {
        cursor: progress;
        opacity: 0.55;
      }
      .send {
        gap: 8px;
        min-width: 92px;
        height: 100%;
        padding: 0 18px;
        border-radius: 999px;
        background: var(--talk-send);
        font-size: 12px;
        color: #ffffff;
      }
      .send:disabled {
        opacity: 0.55;
        cursor: not-allowed;
      }
      button:focus-visible {
        outline: 2px solid var(--report-focus);
        outline-offset: 2px;
      }
      @keyframes ask-recording {
        50% {
          background: var(--report-rejected-fill);
        }
      }
      @media (prefers-reduced-motion: reduce) {
        .bar,
        :host(.is-shown) .bar {
          transform: none;
          transition: none;
        }
        .mic.is-recording {
          animation: none;
        }
      }
    `,
  ],
})
export class AskBarComponent {
  /** The box's words before a question is typed, as a translation key; else the page's (TalkState.words). */
  readonly placeholderKey = input<string | null>(null);
  protected readonly logo = aiIcon();

  protected readonly state = inject(TalkState);
  protected readonly placeholder = computed(() => this.placeholderKey() ?? this.state.words().ask);
  protected readonly voice = inject(VoiceInput);
  protected readonly draft = signal('');

  protected readonly shown = computed(() => !this.state.panelOpen());

  private readonly prompt = viewChild.required<ElementRef<HTMLInputElement>>('prompt');

  protected send(event: Event): void {
    event.preventDefault();
    if (!this.draft().trim() || this.state.working()) return;
    this.state.askAnything(this.draft());
    this.draft.set('');
  }

  /** Records, then adds the words to the question. */
  protected dictate(): void {
    void this.voice.toggle((text) => {
      this.draft.update((draft) => (draft.trim() ? `${draft.trimEnd()} ${text}` : text));
      this.prompt().nativeElement.focus();
    });
  }
}
