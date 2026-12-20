import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TypingDotsComponent } from './typing-dots.component';

/** Where a suggested edit's card will be, while the backend checks and saves it. */
@Component({
  selector: 'app-edit-pending',
  standalone: true,
  imports: [TranslatePipe, TypingDotsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'status' },
  template: `
    <app-typing-dots aria-hidden="true" />
    {{ 'talk.preparingEdit' | translate }}
  `,
  styles: [
    `
      :host {
        display: flex;
        align-items: center;
        gap: 10px;
        margin-top: 4px;
        padding: 12px 14px;
        border: 1px dashed color-mix(in srgb, var(--report-clarify) 60%, transparent);
        border-radius: 14px;
        font-size: 13px;
        color: var(--report-text-soft);
      }
    `,
  ],
})
export class EditPendingComponent {}
