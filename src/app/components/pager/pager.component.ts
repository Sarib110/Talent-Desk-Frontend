import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { TranslationService } from '../../services/translation.service';

/**
 * A table's paging bar, as on claims' and Best Combination's history tables: "Page X of Y" with the previous and
 * next arrows and the page number, along the bottom of the table's card. The values are claims' own.
 */
@Component({
  selector: 'app-pager',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="pagination-dark flex items-center justify-between px-6 py-3 border-t rounded-b-xl">
      <span class="page-label text-[11px]">
        {{ i18n.translate('pager.pageOf', { page: i18n.translateNumbers(current()), pages: i18n.translateNumbers(last()) }) }}
      </span>
      <div class="flex items-center gap-2">
        <button type="button" [disabled]="current() <= 1" (click)="pageChange.emit(current() - 1)"
          [attr.aria-label]="i18n.translate('pager.previous')" [title]="i18n.translate('pager.previous')"
          class="page-btn-dark p-1.5 rounded disabled:opacity-20 disabled:cursor-not-allowed cursor-pointer transition-all">
          <svg class="w-4 h-4 rotate-180 rtl:-scale-x-100" fill="currentColor" viewBox="0 0 24 24">
            <path d="M8.59 16.59L13.17 12 8.59 7.41 10 6l6 6-6 6-1.41-1.41z" />
          </svg>
        </button>
        <span class="page-number text-xs px-2 font-medium min-w-[20px] text-center">{{ i18n.translateNumbers(current()) }}</span>
        <button type="button" [disabled]="current() >= last()" (click)="pageChange.emit(current() + 1)"
          [attr.aria-label]="i18n.translate('pager.next')" [title]="i18n.translate('pager.next')"
          class="page-btn-dark p-1.5 rounded disabled:opacity-20 disabled:cursor-not-allowed cursor-pointer transition-all">
          <svg class="w-4 h-4 rtl:-scale-x-100" fill="currentColor" viewBox="0 0 24 24">
            <path d="M8.59 16.59L13.17 12 8.59 7.41 10 6l6 6-6 6-1.41-1.41z" />
          </svg>
        </button>
      </div>
    </div>
  `,
  styles: [
    `
      .pagination-dark { background: #1e1e1e; border-color: rgba(255, 255, 255, 0.1); }
      :host-context(.light) .pagination-dark { background: #f8fafc; border-color: rgba(0, 0, 0, 0.08); }

      .page-label { color: rgba(254, 254, 254, 0.5); }
      :host-context(.light) .page-label { color: rgba(26, 32, 44, 0.5); }

      .page-number, .page-btn-dark { color: #fefefe; }
      :host-context(.light) .page-number, :host-context(.light) .page-btn-dark { color: #1a202c; }

      .page-btn-dark { background: rgba(255, 255, 255, 0.05); border-color: rgba(255, 255, 255, 0.1); }
      .page-btn-dark:not(:disabled):hover { background: rgba(254, 254, 254, 0.1); }
      :host-context(.light) .page-btn-dark { background: rgba(0, 0, 0, 0.04); border-color: rgba(0, 0, 0, 0.08); }
      :host-context(.light) .page-btn-dark:not(:disabled):hover { background: rgba(0, 0, 0, 0.08); }
    `,
  ],
})
export class PagerComponent {
  protected readonly i18n = inject(TranslationService);

  /** The page shown, from 1. */
  readonly page = input.required<number>();
  /** How many pages there are. */
  readonly pages = input.required<number>();
  readonly pageChange = output<number>();

  /** The page and the page count as shown: a page past the end (after rows were removed) shows as the last one. */
  protected readonly last = computed(() => Math.max(1, this.pages()));
  protected readonly current = computed(() => Math.min(Math.max(1, this.page()), this.last()));
}
