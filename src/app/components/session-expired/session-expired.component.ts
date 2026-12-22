import { Component, inject } from '@angular/core';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { AuthService } from '../../services/auth.service';
import { SessionService } from '../../services/session.service';

/** The bar shown once the login has expired: what is on the page stays, so unsent text can still be copied. */
@Component({
  selector: 'app-session-expired',
  standalone: true,
  imports: [TranslatePipe],
  template: `
    @if (session.expired()) {
      <div
        role="alert"
        class="sticky top-0 z-50 flex flex-wrap items-center justify-center gap-3 px-4 py-2.5 text-sm border-b border-amber-500/40 bg-amber-500/10 text-[var(--text-primary)]"
      >
        <span>{{ (auth.inPortal ? 'common.sessionExpired' : 'auth.expired') | translate }}</span>
        <button
          type="button"
          class="px-3 py-1 rounded-md border border-[var(--border-btn)] bg-[var(--bg-btn)] hover:bg-[var(--bg-btn-hover)] font-medium"
          (click)="reload()"
        >
          {{ (auth.inPortal ? 'common.reload' : 'auth.signIn.button') | translate }}
        </button>
      </div>
    }
  `,
})
export class SessionExpiredComponent {
  readonly session = inject(SessionService);

  readonly auth = inject(AuthService);

  /** Loading the page again asks the portal for a new login, or leads to the sign-in page and back here. */
  reload(): void {
    window.location.reload();
  }
}
