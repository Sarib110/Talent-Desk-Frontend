import { Component, EventEmitter, Input, Output } from '@angular/core';
import { TranslatePipe } from '../../pipes/translate.pipe';

/**
 * The claims frontend's confirmation dialog (claims-agent components/confirm-dialog), value for
 * value: here it asks before a conversation is deleted from the Conversations tab. Its alert icon
 * is drawn inline (claims' assets/icons/alertRed.svg), as the portal serves this app's assets
 * under its own path; the light theme is matched on `.light`, where this app sets it.
 */
@Component({
  selector: 'app-confirm-dialog',
  standalone: true,
  imports: [TranslatePipe],
  styles: [
    `
      .animate-fadeIn { animation: fadeIn 0.2s ease-out; }
      .scale-in { animation: scaleIn 0.2s cubic-bezier(0.16, 1, 0.3, 1); }
      @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
      @keyframes scaleIn { from { transform: scale(0.95); opacity: 0; } to { transform: scale(1); opacity: 1; } }

      .dialog-bg {
        background: #1a1a1a;
        border-color: rgba(255,255,255,0.1);
      }
      :host-context(.light) .dialog-bg {
        background: #ffffff;
        border-color: rgba(0,0,0,0.08);
      }

      .dialog-title { color: #ffffff; }
      :host-context(.light) .dialog-title { color: #1a202c; }

      .dialog-message { color: rgba(255,255,255,0.6); }
      :host-context(.light) .dialog-message { color: rgba(26,32,44,0.6); }

      .btn-stay {
        color: #ffffff;
        border-color: rgba(255,255,255,0.1);
      }
      .btn-stay:hover { background: rgba(255,255,255,0.05); }
      :host-context(.light) .btn-stay {
        color: #1a202c;
        border-color: rgba(0,0,0,0.1);
      }
      :host-context(.light) .btn-stay:hover { background: rgba(0,0,0,0.04); }
    `,
  ],
  template: `
    <div class="fixed inset-0 z-[100] flex items-center justify-center p-4 animate-fadeIn">
      <div class="absolute inset-0 bg-black/60 backdrop-blur-sm" (click)="onCancel.emit()"></div>

      <div class="relative w-full max-w-md dialog-bg border rounded-2xl p-8 shadow-2xl scale-in" role="alertdialog" aria-modal="true">
        <div class="flex flex-col items-center text-center">
          <div class="w-16 h-16 bg-red-500/10 rounded-full flex items-center justify-center mb-6">
            <svg class="w-8 h-8" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M12 6.5C12.5523 6.5 13 6.94772 13 7.5L13 13.5C13 14.0523 12.5523 14.5 12 14.5C11.4477 14.5 11 14.0523 11 13.5L11 7.5C11 6.94772 11.4477 6.5 12 6.5Z" fill="#ff0000" />
              <path d="M12 18.5C12.8284 18.5 13.5 17.8284 13.5 17C13.5 16.1716 12.8284 15.5 12 15.5C11.1716 15.5 10.5 16.1716 10.5 17C10.5 17.8284 11.1716 18.5 12 18.5Z" fill="#ff0000" />
              <path fill-rule="evenodd" clip-rule="evenodd" d="M9.82664 2.22902C10.7938 0.590326 13.2063 0.590325 14.1735 2.22902L23.6599 18.3024C24.6578 19.9933 23.3638 22 21.4865 22H2.51362C0.63634 22 -0.657696 19.9933 0.340215 18.3024L9.82664 2.22902ZM12.4511 3.24557C12.2578 2.91814 11.7423 2.91814 11.549 3.24557L2.06261 19.319C1.90904 19.5792 2.07002 20 2.51362 20H21.4865C21.9301 20 22.0911 19.5792 21.9375 19.319L12.4511 3.24557Z" fill="#ff0000" />
            </svg>
          </div>

          <h2 class="dialog-title text-xl font-medium mb-2" style="font-family: Poppins, Cairo, sans-serif;">
            {{ title | translate }}
          </h2>
          <p class="dialog-message text-sm font-light leading-relaxed mb-8">
            {{ message | translate }}
          </p>

          <div class="flex items-center gap-3 w-full">
            <button
              (click)="onCancel.emit()"
              class="btn-stay flex-1 px-6 py-3 rounded-sm text-xs font-medium border transition-all"
            >
              {{ cancelText | translate }}
            </button>
            <button
              (click)="onConfirm.emit()"
              class="flex-1 px-6 py-3 rounded-sm text-white text-xs font-medium transition-all hover:opacity-90"
              [style.background]="confirmColor === 'red'
                ? 'linear-gradient(to right, #ff3e3f, #c02d2e)'
                : 'linear-gradient(90deg, #40506B 0%, rgba(79,74,85,0.85) 100%)'"
            >
              {{ confirmText | translate }}
            </button>
          </div>
        </div>
      </div>
    </div>
  `,
})
export class ConfirmDialogComponent {
  @Input() title: string = 'talk.deleteConversationTitle';
  @Input() message: string = 'talk.deleteConversationMessage';
  @Input() confirmText: string = 'talk.delete';
  @Input() cancelText: string = 'talk.cancel';
  @Input() confirmColor: 'red' | 'default' = 'default';

  @Output() onConfirm = new EventEmitter<void>();
  @Output() onCancel = new EventEmitter<void>();
}
