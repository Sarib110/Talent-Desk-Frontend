import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { TranslationService } from '../../services/translation.service';
import { StagePart, stageParts } from './adverts';
import { PART_LABEL } from './advert-words';

const ALWAYS: { key: StagePart['key']; c: string }[] = [
  { key: 'toScreen', c: '1' },
  { key: 'toReview', c: '2' },
  { key: 'sentBack', c: '4' },
  { key: 'decided', c: 'soft' },
  { key: 'other', c: 'none' },
];

/** Where people are: one bar for each step, as long as its share of the largest. */
@Component({
  selector: 'app-stage-bars',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (row of rows(); track row.key) {
      <div class="row"><span>{{ row.label }}</span><span class="td-bar"><span [attr.data-c]="row.c" [style.width.%]="row.share"></span></span><b>{{ row.count }}</b></div>
    }
  `,
  styles: `
    :host { display: grid; grid-template-columns: max-content minmax(40px, 1fr) max-content; align-items: center; gap: 11px 12px; margin-top: 12px; font-size: 14px; color: var(--td-t2); }
    .row { display: contents; }
    .td-bar { height: 10px; }
    b { font-weight: 600; color: var(--td-ink); text-align: end; font-variant-numeric: tabular-nums; }
    [data-c='none'] { --c: var(--td-t3); }
  `,
})
export class StageBarsComponent {
  private readonly i18n = inject(TranslationService);
  readonly of = input.required<{ toScreen: number; toReview: number; sentBack: number; reviewed: number }>();
  readonly total = input.required<number>();

  protected readonly rows = computed(() => {
    const parts = stageParts(this.of(), this.total());
    const largest = Math.max(1, ...parts.map((p) => p.count));
    const countOf = (key: StagePart['key']) => parts.find((p) => p.key === key)?.count ?? 0;
    return ALWAYS.filter(({ key }) => countOf(key) || (key !== 'sentBack' && key !== 'other')).map(({ key, c }) => ({
      key,
      c,
      label: this.i18n.translate(PART_LABEL[key]),
      count: this.i18n.translateNumbers(countOf(key)),
      share: (countOf(key) / largest) * 100,
    }));
  });
}
