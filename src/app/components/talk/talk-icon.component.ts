import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type TalkIconName =
  | 'sort'
  | 'close'
  | 'dock'
  | 'mic'
  | 'stop'
  | 'send'
  | 'undo'
  | 'check'
  | 'cross'
  | 'edit'
  | 'plus'
  | 'chevron'
  | 'trash'
  | 'chats'
  | 'question'
  | 'clock'
  | 'lines'
  | 'clear'
  | 'reply'
  | 'arrow';

/**
 * Line icons of the chat (the claims report's), drawn in currentColor so they follow the theme. 'lines',
 * 'clear' and 'reply' are the icons of Shazam's assistant (legal-analyst): selected words, clear
 * focus, and a question to ask.
 */
@Component({
  selector: 'app-talk-icon',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    'aria-hidden': 'true',
    '[style.width.px]': 'size()',
    '[style.height.px]': 'size()',
  },
  template: `
    @switch (name()) {
      @case ('sort') {
        <svg
          viewBox="0 0 12 12"
          fill="none"
          stroke="currentColor"
          stroke-width="1.1"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M3.5 4.5 6 2l2.5 2.5" [attr.opacity]="direction() === 'down' ? 0.35 : 1" />
          <path d="M3.5 7.5 6 10l2.5-2.5" [attr.opacity]="direction() === 'up' ? 0.35 : 1" />
        </svg>
      }
      @case ('close') {
        <svg
          viewBox="0 0 14 14"
          fill="none"
          stroke="currentColor"
          stroke-width="1.2"
          stroke-linecap="round"
        >
          <path d="m3 3 8 8M11 3l-8 8" />
        </svg>
      }
      @case ('dock') {
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.2">
          <rect x="2.1" y="2.6" width="11.8" height="10.8" rx="1.2" />
          <path
            d="M8.6 2.6h4.1a1.2 1.2 0 0 1 1.2 1.2v8.4a1.2 1.2 0 0 1-1.2 1.2H8.6z"
            fill="currentColor"
          />
        </svg>
      }
      @case ('mic') {
        <svg
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          stroke-width="1.2"
          stroke-linecap="round"
        >
          <rect x="5.9" y="1.6" width="4.2" height="8.2" rx="2.1" />
          <path d="M3.6 7.6a4.4 4.4 0 0 0 8.8 0M8 12v2.4M5.9 14.4h4.2" />
        </svg>
      }
      @case ('stop') {
        <svg viewBox="0 0 16 16" fill="currentColor">
          <rect x="4" y="4" width="8" height="8" rx="1.6" />
        </svg>
      }
      @case ('send') {
        <svg
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          stroke-width="1.2"
          stroke-linejoin="round"
        >
          <path d="M2.4 2.6 14 8 2.4 13.4 4.5 8zM4.5 8H8.8" />
        </svg>
      }
      @case ('undo') {
        <svg
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          stroke-width="1.2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M5.2 3.6 2.4 6.4l2.8 2.8M2.4 6.4h7.2a3.6 3.6 0 0 1 0 7.2H7.6" />
        </svg>
      }
      @case ('check') {
        <svg viewBox="0 0 16 16" fill="currentColor">
          <path d="M6.5 12 2 7.5l.707-.707L6.5 10.586l6.793-6.793L14 4.5z" />
        </svg>
      }
      @case ('cross') {
        <svg
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          stroke-width="1.2"
          stroke-linecap="round"
        >
          <path d="m4 4 8 8m0-8-8 8" />
        </svg>
      }
      @case ('edit') {
        <svg
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          stroke-width="1.2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M8 13.4h5.6M10.9 2.6a1.4 1.4 0 0 1 2 2L5 12.5l-2.6.6.6-2.6z" />
        </svg>
      }
      @case ('plus') {
        <svg
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          stroke-width="1.3"
          stroke-linecap="round"
        >
          <path d="M8 3v10M3 8h10" />
        </svg>
      }
      @case ('chevron') {
        <svg
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          stroke-width="1.3"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="m6 3.5 4.5 4.5L6 12.5" />
        </svg>
      }
      @case ('trash') {
        <svg
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          stroke-width="1.2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M2.6 4.2h10.8M6.4 4.2V2.8h3.2v1.4M4 4.2l.7 9h6.6l.7-9M6.6 6.8v4M9.4 6.8v4" />
        </svg>
      }
      @case ('chats') {
        <svg
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          stroke-width="1.2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path
            d="M10.6 5.4V3.6a1.2 1.2 0 0 0-1.2-1.2H2.8a1.2 1.2 0 0 0-1.2 1.2v4.2A1.2 1.2 0 0 0 2.8 9h.8v1.9L5.6 9"
          />
          <path
            d="M7.6 7h5.6a1.2 1.2 0 0 1 1.2 1.2v3.2a1.2 1.2 0 0 1-1.2 1.2h-.8v1.8l-2.2-1.8H7.6a1.2 1.2 0 0 1-1.2-1.2V8.2A1.2 1.2 0 0 1 7.6 7z"
          />
        </svg>
      }
      @case ('question') {
        <svg
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          stroke-width="1.2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <circle cx="8" cy="8" r="6.2" />
          <path d="M6.2 6.3a1.9 1.9 0 0 1 3.7.6c0 1.3-1.9 1.6-1.9 2.8" />
          <path d="M8 11.6h.01" stroke-width="1.6" />
        </svg>
      }
      @case ('clock') {
        <svg
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          stroke-width="1.2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <circle cx="8" cy="8" r="6.2" />
          <path d="M8 4.6V8l2.3 1.4" />
        </svg>
      }
      @case ('lines') {
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M17 6.1H3" />
          <path d="M21 12.1H3" />
          <path d="M15.1 18H3" />
        </svg>
      }
      @case ('clear') {
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2.5"
          stroke-linecap="round"
        >
          <line x1="18" y1="6" x2="6" y2="18" />
          <line x1="6" y1="6" x2="18" y2="18" />
        </svg>
      }
      @case ('reply') {
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <polyline points="9 10 4 15 9 20" />
          <path d="M20 4v7a4 4 0 0 1-4 4H4" />
        </svg>
      }
      @case ('arrow') {
        <svg
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          stroke-width="1.3"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M2.8 8h10.4M9.4 4.2 13.2 8l-3.8 3.8" />
        </svg>
      }
    }
  `,
  styles: [
    `
      :host {
        display: inline-flex;
        flex: none;
      }
      svg {
        width: 100%;
        height: 100%;
      }
    `,
  ],
})
export class TalkIconComponent {
  readonly name = input.required<TalkIconName>();
  readonly size = input(16);
  /** For `sort`: which chevron is lit; both are when null. */
  readonly direction = input<'up' | 'down' | null>(null);
}
