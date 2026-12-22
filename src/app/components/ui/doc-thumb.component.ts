import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type DocKind = 'card' | 'certificate' | 'table' | 'letter' | 'form' | 'none';

/** How a document looks at a glance, from its kind and its (English) name: a card, a certificate, rows, a letter. */
export function docKind(docType: string | null | undefined, title: string | null | undefined): DocKind {
  const words = `${docType || ''} ${title || ''}`.toLowerCase();
  if (/experience|letter|employ/.test(words)) return 'letter';
  if (/civil|passport|\bid\b|licen[cs]e|photo/.test(words)) return 'card';
  if (/transcript|bank|iban|salary|statement/.test(words)) return 'table';
  if (/certificate|degree|diploma/.test(words)) return 'certificate';
  return 'letter';
}

/** A small sheet of paper drawn as the document it stands for; dashed when the document has not come in. */
@Component({
  selector: 'app-doc-thumb',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true' },
  template: `
    <svg viewBox="0 0 52 64" width="52" height="64">
      @if (kind() === 'none') {
        <rect class="gap" x="1" y="1" width="50" height="62" rx="4" />
        <path class="plus" d="M26 26v12M20 32h12" />
      } @else {
        <rect class="paper" width="52" height="64" rx="3" />
        @switch (kind()) {
          @case ('card') {
            <rect class="tint" x="4.500" y="16.500" width="43" height="27" rx="3" />
            <rect class="photo" x="8" y="21" width="11" height="14" rx="1.500" />
            <path class="line" d="M23 23h20M23 28h16M23 33h20M8 39h25" />
          }
          @case ('certificate') {
            <rect class="frame" x="4.500" y="4.500" width="43" height="55" />
            <circle class="seal-dark" cx="26" cy="15" r="4" />
            <path class="line" d="M13 25h26M10 31h32M14 37h24M10 49h13" />
            <circle class="seal" cx="38" cy="49" r="4.500" />
          }
          @case ('table') {
            <path class="line" d="M8 9h22M8 17h18M33 17h4M41 17h4M8 24h18M33 24h4M41 24h4M8 31h18M33 31h4M41 31h4M8 38h18M33 38h4M41 38h4M8 45h18M33 45h4M41 45h4M8 52h18M33 52h4M41 52h4" />
          }
          @case ('form') {
            <path class="line" d="M8 9h18" />
            <path class="field" d="M8 17h36v7H8zM8 29h16v7H8zM28 29h16v7H28zM8 41h36v7H8z" />
            <path class="line" d="M8 55h12" />
          }
          @default {
            <circle class="seal-dark" cx="11" cy="11" r="3.500" />
            <path class="line" d="M19 11h16" />
            <path class="rule" d="M8 19h36" />
            <path class="line" d="M8 27h28M8 33h36M8 39h30M8 45h18" />
            <circle class="stamp" cx="38" cy="52" r="5" />
          }
        }
      }
    </svg>
  `,
  styles: `
    :host { display: inline-flex; flex: none; }
    svg { overflow: visible; }
    .paper { fill: #fff; filter: drop-shadow(0 1px 2px rgba(13, 35, 34, 0.28)); }
    .tint { fill: #dfe8fb; stroke: #b9c8ea; }
    .photo { fill: #8ea6d3; }
    .line, .rule, .plus { fill: none; stroke: #9aa9c4; stroke-width: 2; stroke-linecap: round; }
    .rule { stroke: #1f4174; stroke-width: 1.2; }
    .frame { fill: none; stroke: #cfae66; stroke-width: 1.4; }
    .field { fill: #eef3fb; stroke: #b9c8ea; }
    .seal { fill: #cfa24c; }
    .seal-dark { fill: #1f4174; }
    .stamp { fill: none; stroke: #1f4174; stroke-width: 1.2; }
    .gap { fill: none; stroke: var(--td-t3); stroke-width: 1.4; stroke-dasharray: 4 3; }
    .plus { stroke: var(--td-t2); }
  `,
})
export class DocThumbComponent {
  readonly kind = input<DocKind>('letter');
}
