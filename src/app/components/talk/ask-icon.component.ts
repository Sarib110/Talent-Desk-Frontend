import { ChangeDetectionStrategy, Component } from '@angular/core';
import { aiIcon } from '../../ai-brand';

/**
 * The round Gemini icon button at the end of a row (a requirement or a document):
 * `<button reportAskIcon type="button" [attr.aria-label]="…" (click)="…">`. Everywhere else
 * the button reads "Ask Gemini" (`reportAskButton`). The claims report's button, value for value.
 */
@Component({
  selector: 'button[reportAskIcon]',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<img [src]="aiIcon" alt="" width="16" height="16" />`,
  styles: [
    `
      :host {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 30px;
        height: 30px;
        border-radius: 50%;
        cursor: pointer;
        transition:
          background-color 0.2s ease,
          opacity 0.2s ease;
      }
      img {
        object-fit: contain;
      }
      :host(:hover:not(:disabled)) {
        background: var(--report-hover);
      }
      :host(:disabled) {
        opacity: 0.4;
        cursor: not-allowed;
      }
      :host(:focus-visible) {
        outline: 2px solid var(--report-focus);
        outline-offset: 1px;
      }
    `,
  ],
})
export class AskIconComponent {
  /** Assistant icon (Gemini or Copilot), see ai-brand.ts. */
  protected readonly aiIcon = aiIcon();
}
