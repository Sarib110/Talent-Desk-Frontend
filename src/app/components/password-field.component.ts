import { Component, input, model, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../pipes/translate.pipe';
import { IconComponent } from './ui/icon.component';

/** A password with its label and a button that shows what was typed. */
@Component({
  selector: 'app-password-field',
  imports: [FormsModule, TranslatePipe, IconComponent],
  styles: `
    :host { display: block; }
    .box { position: relative; }
    .td-field { height: var(--field-h, 40px); padding-inline-end: 46px; }
    button { position: absolute; inset-inline-end: 4px; top: 50%; translate: 0 -50%; display: inline-flex; align-items: center; justify-content: center; width: 36px; height: 32px; border-radius: 6px; color: var(--td-t2); cursor: pointer; }
    button:hover { background: var(--bg-hover); color: var(--td-ink); }
  `,
  template: `
    <label class="td-label" [for]="name()">{{ label() | translate }}</label>
    <span class="box block">
      <input class="td-field" dir="ltr" required maxlength="200" [id]="name()" [name]="name()" [type]="shown() ? 'text' : 'password'"
        [attr.autocomplete]="autocomplete()" [(ngModel)]="value" [ngModelOptions]="{ standalone: true }" />
      <button type="button" (click)="shown.set(!shown())" [attr.aria-label]="(shown() ? 'auth.hidePassword' : 'auth.showPassword') | translate"
        [title]="(shown() ? 'auth.hidePassword' : 'auth.showPassword') | translate" [attr.aria-pressed]="shown()"><app-icon [name]="shown() ? 'eyeOff' : 'eye'" [size]="18" /></button>
    </span>
  `,
})
export class PasswordFieldComponent {
  readonly name = input.required<string>();
  readonly label = input.required<string>();
  readonly autocomplete = input<'current-password' | 'new-password'>('current-password');
  readonly value = model('');
  protected readonly shown = signal(false);
}
