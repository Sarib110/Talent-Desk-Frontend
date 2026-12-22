import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** The icons, drawn on a 24px square with a round 2px line. */
const PATHS = {
  add: 'M12 5v14M5 12h14',
  back: 'M15 5l-7 7 7 7',
  chat: 'M4 5h16v11H10l-4 4v-4H4z',
  check: 'M4.500 12.500l5 5 10-11',
  clock: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 7.500V12l3 2',
  close: 'M6 6l12 12M18 6L6 18',
  compare: 'M7 20V9M12 20V4M17 20v-7',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  dots: 'M5 12h.01M12 12h.01M19 12h.01',
  down: 'M6 9l6 6 6-6',
  download: 'M12 4v11M7.500 11L12 15.500 16.500 11M5 20h14',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
  eye: 'M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12zM12 15a3 3 0 100-6 3 3 0 000 6z',
  eyeOff: 'M4 4l16 16M9.500 5.900A9.600 9.600 0 0112 5.500c6 0 9.500 6.500 9.500 6.500a17 17 0 01-2.900 3.600M6.200 7.500A16.600 16.600 0 002.500 12S6 18.500 12 18.500a9.500 9.500 0 004-.9M9.900 9.900a3 3 0 004.200 4.200',
  file: 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6',
  filter: 'M4 6h16M7 12h10M10 18h4',
  key: 'M8 19a4 4 0 100-8 4 4 0 000 8zM11 12.200L19.500 3.700M16 7.200l3 3',
  link: 'M10 14a4 4 0 005.700 0l3.100-3.100a4 4 0 00-5.700-5.700L12 6.300M14 10a4 4 0 00-5.700 0l-3.100 3.100a4 4 0 005.700 5.700L12 17.700',
  minus: 'M6 12h12',
  next: 'M9 5l7 7-7 7',
  people: 'M9 11.500a3.500 3.500 0 100-7 3.500 3.500 0 000 7zM2.500 20a6.500 6.500 0 0113 0M16 4.800a3.500 3.500 0 010 6.400M18 14.200a6.500 6.500 0 013.500 5.800',
  search: 'M11 18a7 7 0 100-14 7 7 0 000 14zM20 20l-4-4',
  sentBack: 'M9 7L4 12l5 5M4 12h11a5 5 0 015 5v1',
  share: 'M12 15V4M8 7.500L12 3.500l4 4M5 12v8h14v-8',
  moon: 'M20.500 14.200A8.500 8.500 0 119.800 3.500a6.800 6.800 0 0010.700 10.700z',
  signOut: 'M14 4H5v16h9M10 12h11M17 8l4 4-4 4',
  sliders: 'M4 8h9M17 8h3M4 16h3M11 16h9M15 6v4M9 14v4',
  sun: 'M12 16a4 4 0 100-8 4 4 0 000 8zM12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M6.700 17.300l-1.400 1.400M18.700 5.300l-1.400 1.400',
  sync: 'M20 11a8 8 0 00-14.500-3.500L4 9M4 4v5h5M4 13a8 8 0 0014.500 3.500L20 15M20 20v-5h-5',
  trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10.500 11v5M13.500 11v5',
  up: 'M12 19V6M6.500 11.500L12 6l5.500 5.500',
  warn: 'M12 4L2.500 20h19zM12 10v4.500M12 17.300v.2',
} as const;

export type IconName = keyof typeof PATHS;

/** The icon that goes with a tone, so a state never depends on its colour alone. */
export const TONE_ICON: Record<string, IconName> = { good: 'check', wait: 'warn', bad: 'close', info: 'sentBack', plain: 'clock' };

@Component({
  selector: 'app-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true', '[class.turns]': 'turns()' },
  template: `<svg viewBox="0 0 24 24" [attr.width]="size()" [attr.height]="size()"><path [attr.d]="path()" [attr.stroke-width]="name() === 'dots' ? 3 : 2" /></svg>`,
  styles: `
    :host { display: inline-flex; flex: none; }
    path { fill: none; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; }
    :host-context([dir='rtl']):host(.turns) svg { transform: scaleX(-1); }
  `,
})
export class IconComponent {
  readonly name = input.required<IconName>();
  readonly size = input(16);
  protected readonly path = computed(() => PATHS[this.name()]);
  /** Arrows turn for right-to-left. */
  protected readonly turns = computed(() => ['back', 'next', 'sentBack', 'signOut'].includes(this.name()));
}
