import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { PasswordFieldComponent } from '../../components/password-field.component';
import { UI } from '../../components/ui';
import { AccountLink, AuthService, authErrorKey } from '../../services/auth.service';
import { errorDetail } from '../../services/http-error';
import { TranslationService } from '../../services/translation.service';
import { SignInFrameComponent } from './sign-in-frame.component';

/** Where a one-time link opens: a new member's first password, or a new one for someone who forgot theirs. */
@Component({
  selector: 'app-set-password-page',
  imports: [FormsModule, RouterLink, TranslatePipe, PasswordFieldComponent, SignInFrameComponent, ...UI],
  styleUrl: './sign-in.css',
  template: `
    <app-sign-in-frame>
      @if (link(); as l) {
        <h1>{{ (l.reset ? 'auth.set.resetTitle' : 'auth.set.title') | translate }}</h1>
        <p class="intro">{{ (l.reset ? 'auth.set.resetText' : 'auth.set.text') | translate }}</p>
        <form (ngSubmit)="submit()" data-set-password>
          @if (error()) {
            <p class="problem" role="alert"><app-icon name="warn" [size]="18" />{{ error() }}</p>
          }
          <div>
            <label class="td-label" for="email">{{ 'auth.email' | translate }}</label>
            <input class="td-field is-fixed" id="email" name="email" type="email" dir="ltr" autocomplete="username" readonly [value]="l.email" />
          </div>
          <div>
            <label class="td-label" for="name">{{ 'auth.set.name' | translate }}</label>
            <input class="td-field" id="name" name="name" autocomplete="name" required maxlength="120" [(ngModel)]="name" />
          </div>
          <div>
            <app-password-field name="new-password" label="auth.newPassword" autocomplete="new-password" [(value)]="password" />
            <p class="td-note mt-2">{{ 'auth.rules' | translate }}</p>
          </div>
          <app-password-field name="again" label="auth.again" autocomplete="new-password" [(value)]="again" />
          <button type="submit" class="td-btn td-btn--brand td-btn--block" [disabled]="busy() || !name.trim() || !password || !again">{{ (busy() ? 'auth.set.busy' : 'auth.set.button') | translate }}</button>
        </form>
      } @else if (gone()) {
        <h1>{{ 'auth.set.goneTitle' | translate }}</h1>
        <p class="intro">{{ 'auth.error.' + gone() | translate }}</p>
        <a class="td-btn td-btn--block" routerLink="/login">{{ 'auth.set.toSignIn' | translate }}</a>
      }
    </app-sign-in-frame>
  `,
})
export class SetPasswordPage implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly i18n = inject(TranslationService);
  private readonly token = inject(ActivatedRoute).snapshot.fragment || '';

  protected readonly link = signal<AccountLink | null>(null);
  protected readonly gone = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected name = '';
  protected password = '';
  protected again = '';

  async ngOnInit() {
    try {
      const link = await this.auth.readLink(this.token || '-');
      this.name = link.name;
      this.link.set(link);
    } catch (err) {
      this.gone.set(authErrorKey(err));
    }
  }

  protected async submit() {
    if (this.busy()) return;
    if (this.password !== this.again) {
      this.error.set(this.i18n.translate('auth.error.differ'));
      return;
    }
    this.busy.set(true);
    this.error.set('');
    try {
      await this.auth.setPassword(this.token, this.name.trim(), this.password);
      window.location.replace('/home');
    } catch (err) {
      this.error.set(passwordProblem(err, this.i18n));
      this.busy.set(false);
    }
  }
}

/** Why a new password was refused: the server's own words in English, the rules in Arabic. */
export function passwordProblem(err: unknown, i18n: TranslationService): string {
  const key = authErrorKey(err);
  if (key !== 'failed') return i18n.translate(`auth.error.${key}`);
  return (i18n.language() === 'en' && errorDetail(err)) || i18n.translate('auth.error.password');
}
