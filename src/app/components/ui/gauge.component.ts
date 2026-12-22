import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { TranslationService } from '../../services/translation.service';

export interface GaugePart {
  count: number;
  /** What the legend says ("20 match"). */
  label: string;
  /** The chart colour (data-c in ui.css). */
  c: string;
}

const LENGTH = Math.PI * 64;

/** What the AI found over a group of applicants: a half circle of the verdicts, the share that match in its middle. */
@Component({
  selector: 'app-gauge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg viewBox="0 0 160 86" role="img" [attr.aria-label]="percent() + '% ' + caption()">
      <path class="track" d="M16 78A64 64 0 0 1 144 78" />
      @for (part of arcs(); track part.label) {
        <path [attr.data-c]="part.c" class="part" d="M16 78A64 64 0 0 1 144 78" [attr.stroke-dasharray]="part.dash" [attr.stroke-dashoffset]="part.offset">
          <title>{{ part.label }}</title>
        </path>
      }
      <text x="80" y="67" class="figure">{{ percent() }}%</text>
      <text x="80" y="83" class="caption">{{ caption() }}</text>
    </svg>
    <ul class="td-legend td-legend--col">
      @for (part of parts(); track part.label) {
        <li><span class="td-dot" [attr.data-c]="part.c"></span>{{ part.label }}</li>
      }
      <ng-content />
    </ul>
  `,
  styles: `
    :host { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
    svg { width: 150px; height: 82px; flex: none; }
    path { fill: none; stroke-width: 16; }
    .track { stroke: var(--td-track); }
    .part { stroke: var(--c); }
    text { text-anchor: middle; }
    .figure { font-size: 26px; font-weight: 700; fill: var(--td-ink); }
    .caption { font-size: 12px; fill: var(--td-t3); }
    ul { margin: 0; padding: 0; list-style: none; }
  `,
})
export class GaugeComponent {
  private readonly i18n = inject(TranslationService);
  /** The first part is the one the percentage names. */
  readonly parts = input.required<GaugePart[]>();
  readonly caption = input('');

  private readonly total = computed(() => this.parts().reduce((sum, p) => sum + p.count, 0));
  protected readonly percent = computed(() =>
    this.i18n.translateNumbers(this.total() ? Math.round(((this.parts()[0]?.count ?? 0) / this.total()) * 100) : 0),
  );
  protected readonly arcs = computed(() => {
    let from = 0;
    return this.parts().filter((p) => p.count > 0).map((p) => {
      const share = p.count / this.total();
      // Each part ends 2px short, so the colours never touch.
      const arc = { ...p, dash: `${Math.max(0, share * LENGTH - 2)} ${LENGTH * 2}`, offset: -from * LENGTH };
      from += share;
      return arc;
    });
  });
}
