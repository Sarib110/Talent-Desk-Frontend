import { Injectable, PLATFORM_ID, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

export type Theme = 'dark' | 'light';

@Injectable({ providedIn: 'root' })
export class ThemeService {
  private platformId = inject(PLATFORM_ID);
  theme = signal<Theme>('dark');

  constructor() {
    if (!isPlatformBrowser(this.platformId)) return;
    const ctxTheme = (window as any).__NIBRAS_CONTEXT__?.theme;
    const saved = localStorage.getItem('theme') as Theme | null;
    const initial = ctxTheme === 'light' || ctxTheme === 'dark' ? ctxTheme : (saved ?? 'dark');
    this.applyTheme(initial);
  }

  setTheme(theme: Theme) {
    this.applyTheme(theme);
    if (isPlatformBrowser(this.platformId)) {
      localStorage.setItem('theme', theme);
    }
  }

  toggleTheme() {
    this.setTheme(this.theme() === 'dark' ? 'light' : 'dark');
  }

  private applyTheme(theme: Theme): void {
    this.theme.set(theme);
    if (!isPlatformBrowser(this.platformId)) return;
    const root = document.querySelector('cv-recruitment-root') ?? document.body;
    if (theme === 'light') {
      root.classList.add('light');
    } else {
      root.classList.remove('light');
    }
  }
}
