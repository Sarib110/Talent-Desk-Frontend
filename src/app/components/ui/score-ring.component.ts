import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { TranslationService } from '../../services/translation.service';

const R = 21;
const LENGTH = 2 * Math.PI * R;

/**
 * A number in a ring. `percent` fills the ring by value / total; `parts` draws one piece for each thing to collect,
 * the received ones coloured, and says "2/6" in the middle.
 */
@Component({
  selector: 'app-score-ring',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[attr.data-tone]': 'tone()' },
  template: `
    <svg viewBox="0 0 48 48" role="img" [attr.width]="size()" [attr.height]="size()" [attr.aria-label]="label()">
      <title>{{ label() }}</title>
      @if (kind() === 'parts') {
        @for (part of parts(); track $index) {
          <path [attr.d]="part.d" [attr.class]="part.done ? 'value' : 'track'" />
        }
        <text x="24" y="24" class="of">{{ num(value() ?? 0) }}/{{ num(total()) }}</text>
      } @else {
        <circle cx="24" cy="24" r="21" class="track" />
        @if (value()) {
          <circle cx="24" cy="24" r="21" class="value" stroke-linecap="round" [attr.stroke-dasharray]="dash()" transform="rotate(-90 24 24)" />
        }
        <text x="24" y="24">{{ value() === null ? '–' : num(value()!) }}</text>
      }
    </svg>
  `,
  styles: `
    :host { display: inline-flex; flex: none; --tone: var(--td-c1); }
    :host([data-tone='wait']) { --tone: var(--td-c2); }
    :host([data-tone='bad']) { --tone: var(--td-c4); }
    :is(circle, path) { fill: none; stroke-width: 4; }
    .track { stroke: var(--td-track); }
    .value { stroke: var(--tone); }
    text { text-anchor: middle; dominant-baseline: central; font-size: 16px; font-weight: 700; fill: var(--td-ink); }
    text.of { font-size: 14px; }
  `,
})
export class ScoreRingComponent {
  private readonly i18n = inject(TranslationService);
  /** null: there is no number yet, shown as a dash. */
  readonly value = input.required<number | null>();
  readonly total = input(100);
  readonly kind = input<'percent' | 'parts'>('percent');
  readonly tone = input<string>('good');
  readonly size = input(48);
  readonly label = input('');

  protected readonly dash = computed(() => `${(Math.min(this.value() ?? 0, this.total()) / (this.total() || 1)) * LENGTH} ${LENGTH}`);

  protected readonly parts = computed(() => {
    const total = Math.max(1, this.total());
    const gap = total > 1 ? 0.16 : 0;
    const step = (2 * Math.PI) / total;
    const at = (angle: number) => `${(24 + R * Math.sin(angle)).toFixed(2)} ${(24 - R * Math.cos(angle)).toFixed(2)}`;
    return Array.from({ length: total }, (_, i) => {
      const from = i * step + gap / 2;
      const to = Math.min((i + 1) * step - gap / 2, from + 2 * Math.PI - 0.001);
      return { d: `M${at(from)}A${R} ${R} 0 ${to - from > Math.PI ? 1 : 0} 1 ${at(to)}`, done: i < (this.value() ?? 0) };
    });
  });

  protected num(value: number): string {
    return this.i18n.translateNumbers(value);
  }
}
