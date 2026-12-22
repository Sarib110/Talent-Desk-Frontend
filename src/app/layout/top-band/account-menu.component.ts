import { Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { PasswordFieldComponent } from '../../components/password-field.component';
import { UI } from '../../components/ui';
import { passwordProblem } from '../../pages/sign-in/set-password.page';
import { AuthService } from '../../services/auth.service';
import { RecruitmentDataService } from '../../services/recruitment-data.service';
import { ToastService } from '../../services/toast.service';
import { TranslationService } from '../../services/translation.service';

/** The person signed in, at the end of the band: who they are, their password, and signing out. */
@Component({
  selector: 'app-account-menu',
  imports: [FormsModule, TranslatePipe, PasswordFieldComponent, ...UI],
  host: {
    '(document:pointerdown)': 'closeOutside($event)',
    '(document:keydown.escape)': 'open.set(null)',
    '(window:scroll)': 'open.set(null)',
    '(window:resize)': 'open.set(null)',
  },
  styles: `
    .me { display: flex; border-radius: 999px; cursor: pointer; }
    .me:hover { box-shadow: 0 0 0 3px rgba(255, 255, 255, 0.24); }
    .td-menu { position: fixed; inset: auto; z-index: 80; width: 280px; color: var(--td-ink); }
    .who { display: flex; align-items: center; gap: 12px; padding: 12px 10px; margin-bottom: 4px; border-bottom: 1px solid var(--td-hair); font-size: 14px; }
    dialog { width: min(440px, calc(100vw - 32px)); margin: auto; padding: 24px; border: 0; color: var(--td-ink); }
    dialog::backdrop { background: rgba(4, 24, 26, 0.6); }
    form { display: grid; gap: 16px; margin-top: 18px; }
    .problem { padding: 10px 12px; border-radius: 8px; background: var(--td-bad-tint); color: var(--td-bad); font-size: 14px; }
    .foot { display: flex; justify-content: flex-end; gap: 8px; margin-top: 4px; }
  `,
  template: `
    @if (name()) {
      <button #trigger type="button" class="me" (click)="toggle()" [attr.aria-expanded]="!!open()" aria-haspopup="menu" [attr.aria-label]="'auth.menu.label' | translate: { name: name() }" [title]="name()" data-account>
        <app-avatar [name]="name()" [size]="40" />
      </button>
    }
    @if (open(); as at) {
      <div class="td-menu" [style.top.px]="at.top" [style.left.px]="at.left" data-account-menu>
        <div class="who">
          <app-avatar [name]="name()" [size]="40" />
          <span class="min-w-0"><b class="td-name" dir="auto">{{ name() }}</b><span class="td-sub">{{ email() }}</span></span>
        </div>
        @if (auth.hasAccount()) {
          <button type="button" (click)="startChange()" data-change-password><app-icon name="key" />{{ 'auth.menu.changePassword' | translate }}</button>
          <button type="button" (click)="signOut()" data-sign-out><app-icon name="signOut" />{{ 'auth.menu.signOut' | translate }}</button>
        }
      </div>
    }
    <dialog #box class="td-panel" aria-labelledby="change-title">
      @if (changing()) {
        <h2 id="change-title" class="td-title">{{ 'auth.menu.changePassword' | translate }}</h2>
        <form (ngSubmit)="change()">
          @if (problem()) { <p class="problem" role="alert">{{ problem() }}</p> }
          <input type="text" name="username" autocomplete="username" [value]="email()" hidden />
          <app-password-field name="current" label="auth.current" [(value)]="current" />
          <div>
            <app-password-field name="next" label="auth.newPassword" autocomplete="new-password" [(value)]="next" />
            <p class="td-note mt-2">{{ 'auth.rules' | translate }}</p>
          </div>
          <p class="td-note">{{ 'auth.menu.others' | translate }}</p>
          <div class="foot">
            <button type="button" class="td-btn" (click)="box.close(); changing.set(false)">{{ 'team.drawer.cancel' | translate }}</button>
            <button type="submit" class="td-btn td-btn--brand" [disabled]="busy() || !current || !next">{{ 'auth.menu.save' | translate }}</button>
          </div>
        </form>
      }
    </dialog>
  `,
})
export class AccountMenuComponent {
  protected readonly auth = inject(AuthService);
  private readonly data = inject(RecruitmentDataService);
  private readonly i18n = inject(TranslationService);
  private readonly toast = inject(ToastService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly trigger = viewChild<ElementRef<HTMLElement>>('trigger');
  private readonly box = viewChild.required<ElementRef<HTMLDialogElement>>('box');

  protected readonly open = signal<{ top: number; left: number } | null>(null);
  protected readonly changing = signal(false);
  protected readonly busy = signal(false);
  protected readonly problem = signal('');
  protected current = '';
  protected next = '';

  private readonly me = computed(() => this.data.hiringTeam()?.me);
  protected readonly email = computed(() => this.auth.user()?.email || this.me()?.email || '');
  protected readonly name = computed(() => (this.me()?.name || this.auth.user()?.name || this.email()).trim());

  protected toggle() {
    const button = this.trigger()?.nativeElement.getBoundingClientRect();
    if (this.open() || !button) {
      this.open.set(null);
      return;
    }
    const left = this.i18n.isRtl() ? button.left : button.right - 280;
    this.open.set({ top: button.bottom + 8, left: Math.max(8, Math.min(left, window.innerWidth - 288)) });
  }

  protected closeOutside(event: Event) {
    if (this.open() && !this.host.nativeElement.contains(event.target as Node)) this.open.set(null);
  }

  protected startChange() {
    this.open.set(null);
    this.current = this.next = '';
    this.problem.set('');
    this.changing.set(true);
    this.box().nativeElement.showModal();
  }

  protected async change() {
    if (this.busy()) return;
    this.busy.set(true);
    this.problem.set('');
    try {
      await this.auth.changePassword(this.current, this.next);
      this.box().nativeElement.close();
      this.changing.set(false);
      this.toast.show(this.i18n.translate('auth.menu.changed'), 'success');
    } catch (err) {
      this.problem.set(passwordProblem(err, this.i18n));
    } finally {
      this.busy.set(false);
    }
  }

  protected async signOut() {
    this.open.set(null);
    try {
      await this.auth.signOut();
    } catch {
      this.toast.show(this.i18n.translate('auth.menu.signOutFailed'), 'error');
    }
  }
}
