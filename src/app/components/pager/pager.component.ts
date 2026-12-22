import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { IconComponent } from '../ui/icon.component';
import { TranslationService } from '../../services/translation.service';

@Component({
  selector: 'app-pager',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent],
  template: `
    <div class="td-pager">
      <span class="page-label">
        {{ label() }}
      </span>
      <div class="flex items-center gap-2">
        <button type="button" class="td-btn td-btn--sm td-btn--icon" [disabled]="current() <= 1" (click)="pageChange.emit(current() - 1)"
          [attr.aria-label]="i18n.translate('pager.previous')" [title]="i18n.translate('pager.previous')"><app-icon name="back" /></button>
        <button type="button" class="td-btn td-btn--sm td-btn--icon" [disabled]="current() >= last()" (click)="pageChange.emit(current() + 1)"
          [attr.aria-label]="i18n.translate('pager.next')" [title]="i18n.translate('pager.next')"><app-icon name="next" /></button>
      </div>
    </div>
  `,
})
export class PagerComponent {
  protected readonly i18n = inject(TranslationService);

  /** The page shown, from 1. */
  readonly page = input.required<number>();
  /** How many pages there are. */
  readonly pages = input.required<number>();
  /** How many rows there are and how many a page shows: with both, the foot says "1 to 8 of 42". */
  readonly total = input<number>();
  readonly size = input<number>();
  readonly pageChange = output<number>();

  /** The page and the page count as shown: a page past the end (after rows were removed) shows as the last one. */
  protected readonly last = computed(() => Math.max(1, this.pages()));
  protected readonly current = computed(() => Math.min(Math.max(1, this.page()), this.last()));
  protected readonly label = computed(() => {
    const n = (value: number) => this.i18n.translateNumbers(value);
    const total = this.total();
    const size = this.size();
    if (total === undefined || !size) return this.i18n.translate('pager.pageOf', { page: n(this.current()), pages: n(this.last()) });
    const from = (this.current() - 1) * size;
    return this.i18n.translate('pager.range', { from: n(Math.min(from + 1, total)), to: n(Math.min(from + size, total)), total: n(total) });
  });
}
