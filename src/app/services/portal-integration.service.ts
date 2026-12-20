import { ApplicationRef, Injectable, NgZone, inject, signal, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Router, NavigationEnd } from '@angular/router';
import { filter } from 'rxjs/operators';
import { TranslationService, Language } from './translation.service';
import { ThemeService, Theme } from './theme.service';
import { getAgentBaseUrl } from '../agent-base-url';

export interface AuthTokenPayload {
  token: string;
  sessionId: string;
  expiration: string;
}

export interface PortalMessagePayload {
  theme?: string;
  language?: string;
  authToken?: AuthTokenPayload;
}

@Injectable({
  providedIn: 'root',
})
export class PortalIntegrationService {
  private static readonly HEIGHT_SEND_DEBOUNCE_MS = 80;
  private static readonly HEIGHT_CHANGE_THRESHOLD = 2;
  private static readonly HEIGHT_SAFETY_BUFFER_PX = 8;
  private static readonly TOKEN_WAIT_TIMEOUT_MS = 5000;

  private translationService = inject(TranslationService);
  private themeService = inject(ThemeService);
  private router = inject(Router);
  private platformId = inject(PLATFORM_ID);
  private appRef = inject(ApplicationRef);
  private ngZone = inject(NgZone);

  /** True when loaded dynamically inside Nibras (no iframe). */
  private isEmbedded = typeof window !== 'undefined' && !!(window as any).__NIBRAS_CONTEXT__;

  public currentAuthToken = signal<string | null>(null);
  private tokenExpiration: number | null = null;

  private heightDebounceTimer: number | null = null;
  private lastSentHeight: number | null = null;
  private lastViewportWidth = 0;

  private _tokenReadyResolve!: () => void;
  public readonly tokenReady: Promise<void> = new Promise(resolve => {
    this._tokenReadyResolve = resolve;
  });

  constructor() {
    if (!isPlatformBrowser(this.platformId)) {
      this._tokenReadyResolve();
      return;
    }
    this.lastViewportWidth = window.innerWidth;

    if (this.isEmbedded) {
      this.initEmbeddedMode();
    } else {
      this.initIframeOrStandaloneMode();
    }
  }

  // ─── Embedded mode ───────────────────────────

  private initEmbeddedMode() {
    const ctx = (window as any).__NIBRAS_CONTEXT__ as PortalMessagePayload | undefined;
    if (ctx) {
      this.handlePortalMessage(ctx);
    }

    (window as any).__agentUpdateContext = (payload: PortalMessagePayload) => {
      this.ngZone.run(() => {
        this.handlePortalMessage(payload);
      });
    };

    this.setupMessageListener();
    this.replayBufferedMessages();
    this._tokenReadyResolve();
    this.ngZone.runOutsideAngular(() => this.initAssetRewriting());
  }

  private initAssetRewriting() {
    const baseUrl = getAgentBaseUrl();
    if (baseUrl === '/') return;

    const rewriteSrc = (img: HTMLImageElement) => {
      const src = img.getAttribute('src');
      if (!src) return;
      if (src.startsWith('http') || src.startsWith('data:') || src.startsWith('blob:') || src.startsWith(baseUrl)) return;
      const normalized = src.startsWith('/') ? src.substring(1) : src;
      img.setAttribute('src', `${baseUrl}${normalized}`);
    };

    const rewriteAll = (root: Element) => {
      root.querySelectorAll<HTMLImageElement>('img[src]').forEach(rewriteSrc);
    };

    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.type === 'childList') {
          for (const node of Array.from(mutation.addedNodes)) {
            if (node instanceof HTMLImageElement) {
              rewriteSrc(node);
            } else if (node instanceof HTMLElement) {
              rewriteAll(node);
            }
          }
        } else if (mutation.type === 'attributes' && mutation.attributeName === 'src') {
          if (mutation.target instanceof HTMLImageElement) {
            rewriteSrc(mutation.target);
          }
        }
      }
    });

    const waitForRoot = () => {
      const root = document.querySelector('cv-recruitment-root');
      if (root) {
        rewriteAll(root);
        observer.observe(root, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['src']
        });
      } else {
        setTimeout(waitForRoot, 50);
      }
    };
    waitForRoot();
  }

  // ─── Iframe / Standalone mode ────────────────

  private initIframeOrStandaloneMode() {
    const existingToken = localStorage.getItem('portalAuthToken');
    if (existingToken && !this.isTokenExpired()) {
      this.currentAuthToken.set(existingToken);
      this._tokenReadyResolve();
    }

    this.setupMessageListener();
    this.replayBufferedMessages();

    if (window.parent === window) {
      this._tokenReadyResolve();
    } else {
      setTimeout(() => {
        this._tokenReadyResolve();
      }, PortalIntegrationService.TOKEN_WAIT_TIMEOUT_MS);
    }

    this.initHeightTracking();
  }

  private setupMessageListener() {
    window.addEventListener('message', (event: MessageEvent) => {
      this.ngZone.run(() => this.processRawMessage(event.data));
    });
  }

  private processRawMessage(data: any) {
    try {
      let payload: PortalMessagePayload | null = null;
      if (data && typeof data === 'object' && (data.theme || data.language || data.authToken)) {
        payload = data as PortalMessagePayload;
      } else if (typeof data === 'string') {
        const parsed = JSON.parse(data) as PortalMessagePayload;
        if (parsed && (parsed.theme || parsed.language || parsed.authToken)) {
          payload = parsed;
        }
      }
      if (payload) {
        this.handlePortalMessage(payload);
      }
    } catch {
      // Not a JSON message or not for us
    }
  }

  private replayBufferedMessages() {
    const buffer = (window as any).__portalMessageBuffer;
    if (Array.isArray(buffer) && buffer.length > 0) {
      buffer.forEach((event: MessageEvent) => {
        this.ngZone.run(() => this.processRawMessage(event.data));
      });
    }
    (window as any).__portalMessageBuffer = null;
  }

  private handlePortalMessage(payload: PortalMessagePayload) {
    if (payload.language === 'en' || payload.language === 'ar') {
      this.translationService.setLanguage(payload.language as Language);
    }

    if (payload.theme === 'light' || payload.theme === 'dark') {
      this.themeService.setTheme(payload.theme as Theme);
      if (this.appRef.components.length > 0) {
        this.appRef.tick();
      }
    }

    if (payload.authToken && payload.authToken.token) {
      this.currentAuthToken.set(payload.authToken.token);
      this.tokenExpiration = payload.authToken.expiration
        ? new Date(payload.authToken.expiration).getTime()
        : null;
      if (!this.isEmbedded) {
        localStorage.setItem('portalAuthToken', payload.authToken.token);

        const decodedUser = this.decodeToken(payload.authToken.token);
        if (decodedUser) {
          localStorage.setItem('userData', JSON.stringify(decodedUser));
        }

        if (this.tokenExpiration) {
          localStorage.setItem('portalAuthTokenExpiration', String(this.tokenExpiration));
        } else {
          localStorage.removeItem('portalAuthTokenExpiration');
        }
      }
      this._tokenReadyResolve();
    }
  }

  private getFullHeight(): number {
    const appRoot = document.querySelector('cv-recruitment-root') as HTMLElement | null;
    const body = document.body;
    const html = document.documentElement;

    if (!appRoot && (!body || !html)) {
      return 0;
    }

    if (appRoot) {
      return Math.max(appRoot.scrollHeight, appRoot.offsetHeight, appRoot.clientHeight);
    }

    return Math.max(
      body?.scrollHeight ?? 0,
      body?.offsetHeight ?? 0,
      body?.clientHeight ?? 0,
      html?.scrollHeight ?? 0,
      html?.offsetHeight ?? 0,
      html?.clientHeight ?? 0
    );
  }

  private scheduleHeightSync(delayMs = PortalIntegrationService.HEIGHT_SEND_DEBOUNCE_MS) {
    if (this.heightDebounceTimer !== null) {
      clearTimeout(this.heightDebounceTimer);
    }

    this.heightDebounceTimer = window.setTimeout(() => {
      this.heightDebounceTimer = null;
      requestAnimationFrame(() => this.sendHeightIfChanged());
    }, delayMs);
  }

  private sendHeightIfChanged() {
    const contentHeight = Math.ceil(this.getFullHeight());
    const viewportHeight = Math.ceil(window.innerHeight || document.documentElement.clientHeight || 0);
    const height = contentHeight + PortalIntegrationService.HEIGHT_SAFETY_BUFFER_PX;
    if (height <= 0) {
      return;
    }

    if (
      this.lastSentHeight !== null &&
      Math.abs(height - this.lastSentHeight) < PortalIntegrationService.HEIGHT_CHANGE_THRESHOLD
    ) {
      return;
    }

    this.lastSentHeight = height;
    this.sendMessageToParent({
      type: 'setHeight',
      height,
      contentHeight,
      viewportHeight,
      source: 'child-content'
    });
  }

  private enableEmbeddedLayoutMode() {
    document.documentElement.classList.add('portal-embedded');
    if (document.body) {
      document.body.classList.add('portal-embedded');
    }
  }

  private initHeightTracking() {
    if (window.parent === window) {
      return;
    }

    this.enableEmbeddedLayoutMode();

    this.router.events.pipe(
      filter(event => event instanceof NavigationEnd)
    ).subscribe(() => {
      this.scheduleHeightSync(0);
      setTimeout(() => this.scheduleHeightSync(250), 250);
      setTimeout(() => this.scheduleHeightSync(700), 700);
    });

    const waitForBody = () => {
      if (document.body) {
        this.enableEmbeddedLayoutMode();
        const root = document.querySelector('cv-recruitment-root') ?? document.body;

        const mutationObserver = new MutationObserver(() => {
          this.scheduleHeightSync();
        });

        mutationObserver.observe(root, {
          childList: true,
          subtree: true,
          characterData: false
        });

        window.addEventListener('resize', () => {
          if (window.innerWidth !== this.lastViewportWidth) {
            this.lastViewportWidth = window.innerWidth;
            this.scheduleHeightSync(0);
          }
        });

        window.addEventListener('orientationchange', () => {
          this.lastViewportWidth = window.innerWidth;
          this.scheduleHeightSync(0);
        });

        window.addEventListener('load', () => {
          this.scheduleHeightSync(0);
        }, { once: true });

        document.fonts?.addEventListener?.('loadingdone', () => {
          this.scheduleHeightSync(0);
        });

        root.addEventListener('transitionend', () => {
          this.scheduleHeightSync();
        }, true);

        root.addEventListener('animationend', () => {
          this.scheduleHeightSync();
        }, true);

        this.scheduleHeightSync(0);
        setTimeout(() => this.scheduleHeightSync(350), 350);
        setTimeout(() => this.scheduleHeightSync(1000), 1000);
      } else {
        setTimeout(waitForBody, 50);
      }
    };

    waitForBody();
  }

  private isTokenExpired(): boolean {
    const expiration = this.tokenExpiration
      ?? Number(localStorage.getItem('portalAuthTokenExpiration'));
    if (!expiration) {
      return false;
    }
    return Date.now() >= expiration;
  }

  public setToken(token: string | null, expiration?: number | null) {
    this.currentAuthToken.set(token);
    this.tokenExpiration = expiration ?? null;
    if (isPlatformBrowser(this.platformId)) {
      if (token) {
        localStorage.setItem('portalAuthToken', token);
        if (expiration) {
          localStorage.setItem('portalAuthTokenExpiration', String(expiration));
        }
      } else {
        localStorage.removeItem('portalAuthToken');
        localStorage.removeItem('portalAuthTokenExpiration');
      }
    }
  }

  public getToken(): string | null {
    if (!isPlatformBrowser(this.platformId)) {
      return this.currentAuthToken();
    }
    if (this.isTokenExpired()) {
      return null;
    }
    return this.currentAuthToken() || (this.isEmbedded ? null : localStorage.getItem('portalAuthToken'));
  }

  public sendMessageToParent(message: any) {
    if (isPlatformBrowser(this.platformId) && window.parent !== window) {
      window.parent.postMessage(message, '*');
    }
  }

  private decodeToken(token: string): any {
    try {
      const base64Url = token.split('.')[1];
      if (!base64Url) return null;
      const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
      const jsonPayload = decodeURIComponent(atob(base64).split('').map((c) => {
        return '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2);
      }).join(''));
      return JSON.parse(jsonPayload);
    } catch {
      return null;
    }
  }
}
