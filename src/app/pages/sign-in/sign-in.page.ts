import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { PasswordFieldComponent } from '../../components/password-field.component';
import { UI } from '../../components/ui';
import { AuthService, authErrorKey, safeNext } from '../../services/auth.service';
import { SignInFrameComponent } from './sign-in-frame.component';

@Component({
  selector: 'app-sign-in-page',
  imports: [FormsModule, TranslatePipe, PasswordFieldComponent, SignInFrameComponent, ...UI],
  styleUrl: './sign-in.css',
  template: `
    <app-sign-in-frame>
      <h1>{{ 'auth.signIn.title' | translate }}</h1>
      <p class="intro">{{ 'auth.signIn.text' | translate }}</p>

      <form (ngSubmit)="submit()" data-sign-in>
        @if (error()) {
          <p class="problem" role="alert"><app-icon name="warn" [size]="18" />{{ 'auth.error.' + error() | translate }}</p>
        }
        <div>
          <label class="td-label" for="email">{{ 'auth.email' | translate }}</label>
          <input class="td-field" id="email" name="email" type="email" dir="ltr" autocomplete="username" inputmode="email" required maxlength="254" autofocus [(ngModel)]="email" />
        </div>
        <app-password-field name="password" label="auth.password" [(value)]="password" />
        <div class="between">
          <label class="check"><input type="checkbox" name="remember" [(ngModel)]="remember" />{{ 'auth.signIn.remember' | translate }}</label>
          <button type="button" class="td-link" [attr.aria-expanded]="help()" (click)="help.set(!help())">{{ 'auth.signIn.forgot' | translate }}</button>
        </div>
        @if (help()) {
          <p class="tip">{{ 'auth.signIn.forgotHelp' | translate }}</p>
        }
        <button type="submit" class="td-btn td-btn--brand td-btn--block" [disabled]="busy() || !email.trim() || !password">{{ (busy() ? 'auth.signIn.busy' : 'auth.signIn.button') | translate }}</button>
      </form>
    </app-sign-in-frame>
  `,
})
export class SignInPage {
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);

  protected email = '';
  protected password = '';
  protected remember = false;
  protected readonly help = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal('');

  protected async submit() {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await this.auth.signIn(this.email.trim(), this.password, this.remember);
      window.location.assign(safeNext(this.route.snapshot.queryParamMap.get('next')));
    } catch (err) {
      this.error.set(authErrorKey(err));
      this.busy.set(false);
    }
  }
}
