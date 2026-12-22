import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { AccessService } from '../services/access.service';
import { TranslationService } from '../services/translation.service';

/** Says, by a record's name, that the person may read it but not change it (their role there is viewer). Nothing
 *  until the team is read, so it never flashes for the others. */
@Component({
  selector: 'app-view-only-tag',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (access.known()) {
      <span class="tag" [title]="i18n.translate('access.viewOnlyHint')" data-view-only>
        <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
        </svg>
        {{ i18n.translate('access.viewOnly') }}
      </span>
    }
  `,
  styles: [
    `
      :host { display: inline-flex; }
      .tag {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 2px 9px;
        border-radius: 999px;
        border: 1px solid rgba(148, 163, 184, 0.3);
        background: rgba(148, 163, 184, 0.12);
        font-size: 10.5px;
        font-weight: 500;
        line-height: 16px;
        color: var(--text-secondary);
        white-space: nowrap;
        cursor: help;
      }
      svg { width: 12px; height: 12px; }
    `,
  ],
})
export class ViewOnlyTagComponent {
  protected readonly access = inject(AccessService);
  protected readonly i18n = inject(TranslationService);
}
