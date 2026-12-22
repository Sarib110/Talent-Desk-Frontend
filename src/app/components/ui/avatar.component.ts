import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** The first letters of a name's first and last words. */
export function initialsOf(name: string): string {
  const words = (name || '').trim().split(/[\s.@_]+/).filter(Boolean);
  const last = words.length > 1 ? words[words.length - 1].replace(/^(al-|ال)/i, '') : '';
  return ((words[0] || '').charAt(0) + last.charAt(0)).toUpperCase();
}

/** A steady colour for a person, from their name. */
export function hueOf(name: string): number {
  let sum = 0;
  for (const c of name || '') sum = (sum * 31 + c.charCodeAt(0)) % 997;
  return sum % 6;
}

/** A person's badge: their initials on their own colour. */
@Component({
  selector: 'app-avatar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    'aria-hidden': 'true',
    '[attr.data-hue]': 'hue()',
    '[class.is-square]': 'square()',
    '[style.width.px]': 'size()',
    '[style.height.px]': 'size()',
    '[style.font-size.px]': 'letters()',
  },
  template: `{{ initials() }}`,
  styles: `
    :host { display: inline-flex; align-items: center; justify-content: center; flex: none; border-radius: 999px; font-weight: 700; line-height: 1; }
    :host(.is-square) { border-radius: 22%; }
    :host([data-hue='0']) { background: #d9e6ff; color: #1c4bb0; }
    :host([data-hue='1']) { background: #ffe4cc; color: #8a4207; }
    :host([data-hue='2']) { background: #dfe8d3; color: #44601c; }
    :host([data-hue='3']) { background: #e6defc; color: #5732a8; }
    :host([data-hue='4']) { background: #ffdbe2; color: #a01f43; }
    :host([data-hue='5']) { background: #cdf0e9; color: #0b5f57; }
  `,
})
export class AvatarComponent {
  readonly name = input.required<string>();
  readonly size = input(36);
  readonly square = input(false);
  protected readonly initials = computed(() => initialsOf(this.name()));
  protected readonly hue = computed(() => hueOf(this.name()));
  protected readonly letters = computed(() => Math.max(10, Math.round(this.size() * 0.36)));
}
