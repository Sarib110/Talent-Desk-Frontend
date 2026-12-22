import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** One ring: how full it is (0 to 1) and its chart colour (data-c in ui.css). */
export interface Ring {
  share: number;
  c: string;
}

/** Rings inside each other, one for each part of a result, with the result itself in the middle. */
@Component({
  selector: 'app-rings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg viewBox="0 0 172 172" aria-hidden="true">
      @for (r of drawn(); track $index) {
        <circle cx="86" cy="86" [attr.r]="r.radius" class="track" />
        @if (r.share > 0) {
          <circle cx="86" cy="86" [attr.r]="r.radius" class="value" [attr.data-c]="r.c" [attr.stroke-dasharray]="r.dash" transform="rotate(-90 86 86)" />
        }
      }
    </svg>
    <b>{{ text() }}</b>
  `,
  styles: `
    :host { position: relative; display: block; width: 172px; height: 172px; margin-inline: auto; }
    svg { width: 100%; height: 100%; }
    circle { fill: none; stroke-width: 10; }
    .track { stroke: var(--td-track); }
    .value { stroke: var(--c); stroke-linecap: round; transition: stroke-dasharray 0.4s ease; }
    b { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; font-size: 30px; font-weight: 700; letter-spacing: -0.03em; color: var(--td-ink); font-variant-numeric: tabular-nums; }
    @media (prefers-reduced-motion: reduce) { .value { transition: none; } }
  `,
})
export class RingsComponent {
  readonly rings = input.required<readonly Ring[]>();
  readonly text = input.required<string>();
  protected readonly drawn = computed(() =>
    this.rings().map((ring, i) => {
      const radius = 79 - i * 14;
      const length = 2 * Math.PI * radius;
      return { ...ring, radius, dash: `${Math.min(1, ring.share) * length} ${length}` };
    }),
  );
}
