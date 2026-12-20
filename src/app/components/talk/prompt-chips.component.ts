import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TalkIconComponent } from './talk-icon.component';

/**
 * One-click questions in the Ask Gemini chat: the starter questions under the greeting, or the
 * follow-ups under the latest answer. They are Shazam's suggestion chips (legal-analyst
 * floating-legal-assistant .suggestion-chip), value for value, each coming in 70ms after the one
 * before.
 */
@Component({
  selector: 'app-prompt-chips',
  standalone: true,
  imports: [TalkIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (prompt of prompts(); track $index) {
      <button
        type="button"
        class="chip"
        [style.animation-delay.ms]="$index * 70"
        (click)="pick.emit(prompt)"
      >
        <app-talk-icon class="chip-icon flip-rtl" name="reply" [size]="14" />
        <span class="chip-text" dir="auto" [title]="prompt">{{ prompt }}</span>
      </button>
    }
  `,
  styles: [
    `
      /* With the message's 6px gap above it: Shazam's 12px under the text. */
      :host {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 8px;
        margin-top: 6px;
      }
      .chip {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 8px 14px;
        border: 1px solid var(--ast-border);
        border-radius: 16px;
        background: var(--ast-chip);
        font-family: 'Cairo', sans-serif;
        font-size: 12px;
        line-height: calc(1 / 0.75);
        text-align: start;
        color: var(--ast-text);
        cursor: pointer;
        transition-property: all;
        transition-duration: 150ms;
        transition-timing-function: cubic-bezier(0.4, 0, 0.2, 1);
        animation: chip-in 0.3s ease-out both;
      }
      @media (min-width: 768px) {
        .chip {
          font-size: 14px;
          line-height: calc(1.25 / 0.875);
        }
      }
      .chip:hover {
        background: var(--ast-chip-hover);
      }
      .chip:active {
        scale: 0.98;
      }
      .chip:focus-visible {
        outline: 2px solid var(--report-focus);
        outline-offset: 2px;
      }
      .chip-icon {
        color: var(--ast-muted);
      }
      .chip-text {
        display: -webkit-box;
        overflow: hidden;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 2;
      }
      @keyframes chip-in {
        from {
          opacity: 0;
          transform: translateY(4px);
        }
        to {
          opacity: 1;
          transform: none;
        }
      }
      @media (prefers-reduced-motion: reduce) {
        .chip {
          animation: none;
        }
      }
    `,
  ],
})
export class PromptChipsComponent {
  readonly prompts = input.required<string[]>();
  readonly pick = output<string>();
}
