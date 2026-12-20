import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({
  selector: 'app-typing-dots',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span></span><span></span><span></span>`,
  styles: [
    `
      :host {
        display: inline-flex;
        align-items: flex-end;
        gap: 5px;
        height: 20px;
        padding: 2px 0;
      }
      span {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: linear-gradient(135deg, #6366f1, #06b6d4);
        animation: typing-wave 1.2s ease-in-out infinite;
      }
      span:nth-child(2) {
        animation-delay: 0.15s;
        background: linear-gradient(135deg, #06b6d4, #10b981);
      }
      span:nth-child(3) {
        animation-delay: 0.3s;
        background: linear-gradient(135deg, #10b981, #f59e0b);
      }
      @keyframes typing-wave {
        0%,
        60%,
        100% {
          transform: translateY(0);
          opacity: 0.45;
        }
        30% {
          transform: translateY(-8px);
          opacity: 1;
        }
      }
    `,
  ],
})
export class TypingDotsComponent {}
