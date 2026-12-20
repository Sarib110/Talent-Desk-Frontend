import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TalkSelectionDirective } from './talk-selection.directive';

/**
 * Ask Gemini by the words selected on a page, where TalkSelectionDirective places it: Shazam's
 * selection button (legal-analyst src/styles.css .selection-ask), value for value, as on the claims
 * report and the applicant page. Only its click opens the chat. Place it outside the page's
 * `.layout`, so the focus mode's blur never covers it.
 */
@Component({
  selector: 'app-selection-ask',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (selection().pending(); as pending) {
      <button
        type="button"
        class="selection-ask"
        [style.top.px]="pending.top"
        [style.left.px]="pending.left"
        (mousedown)="$event.preventDefault()"
        (click)="selection().confirm()"
      >
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M12 2l1.9 5.6L19.5 9.5l-5.6 1.9L12 17l-1.9-5.6L4.5 9.5l5.6-1.9z" />
        </svg>
        <span>{{ 'talk.askGemini' | translate }}</span>
      </button>
    }
  `,
  styles: [
    `
      .selection-ask {
        position: fixed;
        z-index: 60;
        transform: translateX(-50%);
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 6px 12px;
        border-radius: 999px;
        border: 1px solid rgba(129, 140, 248, 0.45);
        background: var(--selection-ask-bg);
        color: var(--selection-ask-text);
        font-size: 12px;
        font-weight: 600;
        font-family: 'Cairo', sans-serif;
        box-shadow: 0 6px 20px rgba(0, 0, 0, 0.25);
        cursor: pointer;
        animation: selection-ask-in 0.12s ease-out;
      }
      .selection-ask svg {
        display: block;
        width: 14px;
        height: 14px;
        color: #818cf8;
      }
      .selection-ask:hover {
        border-color: rgba(129, 140, 248, 0.8);
      }
      @keyframes selection-ask-in {
        from {
          opacity: 0;
          margin-top: 4px;
        }
      }
      @media (prefers-reduced-motion: reduce) {
        .selection-ask {
          animation: none;
        }
      }
    `,
  ],
})
export class SelectionAskComponent {
  readonly selection = input.required<TalkSelectionDirective>();
}
