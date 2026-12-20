import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslatePipe } from '../../pipes/translate.pipe';

@Component({
  selector: 'app-lockdown',
  standalone: true,
  imports: [CommonModule, TranslatePipe],
  template: `
    <div class="min-h-screen flex flex-col items-center justify-center bg-[var(--bg-app)] text-[var(--text-primary)] p-6">
      <div class="max-w-md w-full bg-[var(--bg-card)] border border-[var(--border-card)] rounded-xl p-8 text-center space-y-4">
        <div class="w-16 h-16 bg-rose-500/10 border border-rose-500/20 text-rose-400 rounded-full flex items-center justify-center mx-auto text-2xl">
          🔒
        </div>
        <h1 class="text-xl font-medium tracking-tight">{{ 'lockdown.title' | translate }}</h1>
        <p class="text-xs text-[var(--text-muted)] leading-relaxed">
          {{ 'lockdown.message' | translate }}
        </p>
      </div>
    </div>
  `
})
export class LockdownScreenComponent {}
