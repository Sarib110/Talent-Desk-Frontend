import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { TranslationService } from '../../services/translation.service';

/** How many people have one AI match percentage and verdict (the job's matchSpread). */
export interface SpreadPoint {
  percent: number;
  status: string;
  people: number;
}

const COLUMNS = 40;
const ROWS = 6;
const STEP = 15.4;
const LEFT = 12;
const BASE = 104;
const ORDER = ['Not matching', 'Matching pending documents', 'Matching'];
const COLOUR: Record<string, string> = { 'Not matching': '4', 'Matching pending documents': '2', Matching: '1' };

function columnsOf(points: readonly SpreadPoint[]): SpreadPoint[][] {
  const columns = Array.from({ length: COLUMNS }, () => [] as SpreadPoint[]);
  for (const point of points) {
    columns[Math.max(0, Math.min(COLUMNS - 1, Math.floor((point.percent / 100) * COLUMNS)))].push(point);
  }
  return columns;
}

/** How many people one dot stands for: one, until a column of them would be too tall. */
export function peoplePerDot(points: readonly SpreadPoint[]): number {
  const tallest = Math.max(0, ...columnsOf(points).map((column) => column.reduce((sum, p) => sum + p.people, 0)));
  return Math.max(1, Math.ceil(tallest / ROWS));
}

/** Everyone's AI match along a line from 0 to 100: a dot is a person (or several, when a column would be too tall). */
@Component({
  selector: 'app-match-spread',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg viewBox="0 0 640 134" role="img" [attr.aria-label]="label()">
      @for (dot of dots(); track $index) {
        <circle [attr.cx]="dot.x" [attr.cy]="dot.y" r="6.2" [attr.data-c]="dot.c"><title>{{ dot.title }}</title></circle>
      }
      <path d="M8 113H632" />
      @for (mark of marks(); track mark.x) { <text [attr.x]="mark.x" y="130">{{ mark.text }}</text> }
    </svg>
  `,
  styles: `
    :host { display: block; container-type: inline-size; }
    svg { display: block; width: 100%; max-height: 150px; direction: ltr; }
    circle { fill: var(--c); }
    path { fill: none; stroke: var(--td-line); }
    text { text-anchor: middle; font-size: 13px; fill: var(--td-t3); }
    @container (max-width: 420px) { text { font-size: 20px; } }
  `,
})
export class MatchSpreadComponent {
  private readonly i18n = inject(TranslationService);
  readonly points = input.required<readonly SpreadPoint[]>();
  readonly label = input('');

  protected readonly dots = computed(() => {
    const per = peoplePerDot(this.points());
    return columnsOf(this.points()).flatMap((points, column) => {
      const sorted = [...points].sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || a.percent - b.percent);
      const people = sorted.flatMap((p) => Array.from({ length: p.people }, () => p));
      return people
        .filter((_, i) => i % per === 0)
        .map((p, i) => ({
          x: LEFT + (column + 0.5) * STEP,
          y: BASE - i * STEP,
          c: COLOUR[p.status] ?? 'soft',
          title: `${this.i18n.translateNumbers(p.percent)}%`,
        }));
    });
  });

  protected readonly marks = computed(() =>
    [0, 20, 40, 60, 80, 100].map((n) => ({ x: LEFT + (n / 100) * COLUMNS * STEP, text: this.i18n.translateNumbers(n) })),
  );
}
