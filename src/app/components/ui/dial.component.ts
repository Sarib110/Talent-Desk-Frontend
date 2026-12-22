import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

const LENGTH = 2 * Math.PI * 33;

/** A large ring with a short word or number in it: how long an advert stays open, or that it is closed. */
@Component({
  selector: 'app-dial',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg viewBox="0 0 76 76" aria-hidden="true">
      <circle cx="38" cy="38" r="33" class="track" />
      @if (share() > 0) {
        <circle cx="38" cy="38" r="33" class="value" [attr.data-c]="c()" [attr.stroke-dasharray]="dash()" transform="rotate(-90 38 38)" />
      }
    </svg>
    <span class="text"><b [class.word]="!caption()">{{ text() }}</b>@if (caption()) {<span>{{ caption() }}</span>}</span>
  `,
  styles: `
    :host { position: relative; display: inline-flex; flex: none; width: 76px; height: 76px; }
    svg { width: 100%; height: 100%; }
    circle { fill: none; stroke-width: 6; }
    .track { stroke: var(--td-track); }
    .value { stroke: var(--c); stroke-linecap: round; }
    [data-c='brand'] { --c: var(--td-brand); }
    [data-c='ink'] { --c: var(--td-t3); }
    .text { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; line-height: 1.1; color: var(--td-t2); }
    b { font-size: 22px; font-weight: 700; color: var(--td-ink); }
    b.word { max-width: 60px; text-align: center; font-size: 13px; }
    .text > span { font-size: 11px; }
  `,
})
export class DialComponent {
  /** How much of the ring is filled, 0 to 1. */
  readonly share = input(1);
  /** A chart colour (data-c in ui.css), 'brand' for what is soon over, 'ink' for what is over. */
  readonly c = input('1');
  readonly text = input.required<string>();
  readonly caption = input('');
  protected readonly dash = computed(() => `${Math.min(1, this.share()) * LENGTH} ${LENGTH}`);
}
