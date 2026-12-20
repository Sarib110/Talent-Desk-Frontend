import {
  Component,
  HostListener,
  signal,
  inject,
  ElementRef,
  NgZone,
  ChangeDetectorRef,
  PLATFORM_ID,
  OnInit,
  OnDestroy,
} from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { Router, NavigationEnd } from '@angular/router';
import { filter } from 'rxjs/operators';
import { Subscription } from 'rxjs';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-scroll-to-top',
  standalone: true,
  imports: [CommonModule, TranslatePipe],
  styles: [
    `
      :host {
        display: block;
        position: sticky;
        bottom: 0;
        height: 0;
        z-index: 50;
      }
      .scroll-top-btn {
        background-color: var(--bg-card, #262626);
        border: 1px solid var(--border-card, rgba(255, 255, 255, 0.15));
        color: var(--text-primary, #ffffff);
        box-shadow: 0 4px 14px rgba(0, 0, 0, 0.25);
      }
      .scroll-top-btn:hover {
        border-color: #0d7ecc;
        color: #38bdf8;
        box-shadow: 0 6px 20px rgba(13, 126, 204, 0.25);
      }
      cv-recruitment-root.light .scroll-top-btn,
      :host-context(.light) .scroll-top-btn,
      .light .scroll-top-btn {
        background-color: #ffffff;
        border: 1px solid var(--border-card, #cbd5e1);
        color: #0f172a;
        box-shadow: 0 4px 14px rgba(0, 0, 0, 0.12);
      }
      cv-recruitment-root.light .scroll-top-btn:hover,
      :host-context(.light) .scroll-top-btn:hover,
      .light .scroll-top-btn:hover {
        border-color: #0d7ecc;
        color: #0d7ecc;
        box-shadow: 0 6px 20px rgba(13, 126, 204, 0.2);
      }
    `,
  ],
  template: `
    <button
      type="button"
      (click)="scrollToTop()"
      [attr.aria-label]="'common.scrollToTop' | translate"
      [title]="'common.scrollToTop' | translate"
      class="scroll-top-btn absolute z-[9999] flex items-center justify-center w-10 h-10 rounded-full cursor-pointer transition-all duration-300 ease-out backdrop-blur-md group focus:outline-none focus:ring-2 focus:ring-[#0d7ecc]/40"
      [ngClass]="[
        hasAuthPanel ? 'bottom-20' : 'bottom-6 sm:bottom-8',
        'right-6 rtl:right-auto rtl:left-6',
        isVisible()
          ? 'opacity-100 translate-y-0 pointer-events-auto scale-100'
          : 'opacity-0 translate-y-3 pointer-events-none scale-90',
        'hover:-translate-y-0.5 active:translate-y-0 active:scale-95'
      ]"
    >
      <svg
        class="w-4 h-4 transition-transform duration-200 group-hover:-translate-y-0.5"
        fill="none"
        stroke="currentColor"
        viewBox="0 0 24 24"
      >
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M5 15l7-7 7 7" />
      </svg>
    </button>
  `,
})
export class ScrollToTopComponent implements OnInit, OnDestroy {
  private elementRef = inject(ElementRef);
  private ngZone = inject(NgZone);
  private cdr = inject(ChangeDetectorRef);
  private router = inject(Router);
  private platformId = inject(PLATFORM_ID);

  isVisible = signal<boolean>(false);
  hasAuthPanel = Boolean((environment as any).showTestAuthPanel === true);

  private readonly scrollThreshold = 220;
  private activeScrollElement: HTMLElement | null = null;
  private routerSub: Subscription | null = null;
  private isBrowser = false;

  private onScrollCapture = (event: Event) => {
    this.checkScrollPosition(event);
  };

  @HostListener('window:scroll')
  onWindowScroll() {
    this.checkScrollPosition();
  }

  ngOnInit() {
    this.isBrowser = isPlatformBrowser(this.platformId);
    if (!this.isBrowser) {
      return;
    }

    window.addEventListener('scroll', this.onScrollCapture, { capture: true, passive: true });
    document.addEventListener('scroll', this.onScrollCapture, { capture: true, passive: true });

    try {
      if (window.parent && window.parent !== window) {
        window.parent.addEventListener('scroll', this.onScrollCapture, { capture: true, passive: true });
      }
    } catch {
      // Cross-origin iframe parent, ignore
    }

    this.routerSub = this.router.events
      .pipe(filter((event) => event instanceof NavigationEnd))
      .subscribe(() => {
        setTimeout(() => this.checkScrollPosition(), 50);
        setTimeout(() => this.checkScrollPosition(), 250);
      });

    setTimeout(() => this.checkScrollPosition(), 100);
  }

  ngOnDestroy() {
    if (this.isBrowser) {
      window.removeEventListener('scroll', this.onScrollCapture, true);
      document.removeEventListener('scroll', this.onScrollCapture, true);
      try {
        if (window.parent && window.parent !== window) {
          window.parent.removeEventListener('scroll', this.onScrollCapture, true);
        }
      } catch {
        // Cross-origin
      }
    }
    this.routerSub?.unsubscribe();
  }

  private checkScrollPosition(event?: Event) {
    if (!this.isBrowser) {
      return;
    }

    let maxScroll = Math.max(
      window.pageYOffset || 0,
      document.documentElement.scrollTop || 0,
      document.body.scrollTop || 0
    );

    const target = event?.target;
    if (target instanceof HTMLElement) {
      if (target.clientHeight > 100 && target.scrollTop > 0) {
        this.activeScrollElement = target;
        maxScroll = Math.max(maxScroll, target.scrollTop);
      }
    }

    if (this.activeScrollElement && this.activeScrollElement.scrollTop > 0) {
      maxScroll = Math.max(maxScroll, this.activeScrollElement.scrollTop);
    }

    let current: HTMLElement | null = this.elementRef.nativeElement.parentElement;
    while (current && current !== document.body && current !== document.documentElement) {
      if (current.scrollTop > 0) {
        this.activeScrollElement = current;
        maxScroll = Math.max(maxScroll, current.scrollTop);
      }
      current = current.parentElement;
    }

    const rootEl = document.querySelector('cv-recruitment-root') as HTMLElement | null;
    if (rootEl) {
      if (rootEl.scrollTop > 0) {
        this.activeScrollElement = rootEl;
        maxScroll = Math.max(maxScroll, rootEl.scrollTop);
      }
      if (rootEl.parentElement && rootEl.parentElement.scrollTop > 0) {
        this.activeScrollElement = rootEl.parentElement;
        maxScroll = Math.max(maxScroll, rootEl.parentElement.scrollTop);
      }
    }

    const shouldShow = maxScroll > this.scrollThreshold;
    if (this.isVisible() !== shouldShow) {
      this.ngZone.run(() => {
        this.isVisible.set(shouldShow);
        this.cdr.markForCheck();
      });
    }
  }

  scrollToTop() {
    if (!this.isBrowser) {
      return;
    }

    try {
      window.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
    } catch {
      window.scrollTo(0, 0);
    }

    try {
      document.documentElement.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
    } catch {
      document.documentElement.scrollTop = 0;
    }

    try {
      document.body.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
    } catch {
      document.body.scrollTop = 0;
    }

    try {
      if (window.parent && window.parent !== window) {
        window.parent.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
      }
    } catch {
      // Cross-origin
    }

    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: 'scrollToTop', source: 'cv-recruitment' }, '*');
        window.parent.postMessage({ type: 'scroll', top: 0, source: 'cv-recruitment' }, '*');
      }
    } catch {
      // Ignore
    }

    if (this.activeScrollElement && typeof this.activeScrollElement.scrollTo === 'function') {
      try {
        this.activeScrollElement.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
      } catch {
        this.activeScrollElement.scrollTop = 0;
      }
    }

    let current: HTMLElement | null = this.elementRef.nativeElement.parentElement;
    while (current && current !== document.body && current !== document.documentElement) {
      if (current.scrollTop > 0) {
        try {
          current.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
        } catch {
          current.scrollTop = 0;
        }
      }
      current = current.parentElement;
    }

    const rootEl = document.querySelector('cv-recruitment-root') as HTMLElement | null;
    if (rootEl) {
      if (rootEl.scrollTop > 0) {
        try {
          rootEl.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
        } catch {
          rootEl.scrollTop = 0;
        }
      }
      if (rootEl.parentElement && rootEl.parentElement.scrollTop > 0) {
        try {
          rootEl.parentElement.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
        } catch {
          rootEl.parentElement.scrollTop = 0;
        }
      }
    }

    setTimeout(() => this.checkScrollPosition(), 400);
  }
}
