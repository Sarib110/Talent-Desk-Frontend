import { ChangeDetectionStrategy, Component } from '@angular/core';
import { aiIcon } from '../../ai-brand';
import { TranslatePipe } from '../../pipes/translate.pipe';

/**
 * The "Ask Gemini" pill of a section, the AI summary and words selected on the page:
 * `<button reportAskButton type="button" (click)="…">`. Rows keep the round icon
 * (`reportAskIcon`). The claims report's button (claims-agent components/claims-report/talk-button),
 * value for value, as the bidder, bidder query and award pages carry it.
 */
@Component({
  selector: 'button[reportAskButton]',
  standalone: true,
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <img [src]="aiIcon" alt="" width="14" height="14" />
    {{ 'talk.askGemini' | translate }}
  `,
  styles: [
    `
      :host {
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
      img {
        object-fit: contain;
      }
      :host(:hover:not(:disabled)) {
        filter: brightness(1.2);
      }
      :host(:disabled) {
        opacity: 0.55;
        cursor: not-allowed;
      }
      :host(:focus-visible) {
        outline: 2px solid var(--report-focus);
        outline-offset: 2px;
      }
    `,
  ],
})
export class AskButtonComponent {
  /** Assistant icon (Gemini or Copilot), see ai-brand.ts. */
  protected readonly aiIcon = aiIcon();
}
