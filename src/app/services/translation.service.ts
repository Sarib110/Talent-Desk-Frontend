import { ApplicationRef, Injectable, signal, computed, inject, PLATFORM_ID, EventEmitter } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

import enTranslations from '../../../public/locales/en.json';
import arTranslations from '../../../public/locales/ar.json';

export type Language = 'en' | 'ar';

function flattenDictionary(obj: Record<string, any>, prefix = ''): Record<string, string> {
  return Object.keys(obj).reduce((acc: Record<string, string>, key) => {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (typeof obj[key] === 'object' && obj[key] !== null && !Array.isArray(obj[key])) {
      Object.assign(acc, flattenDictionary(obj[key], fullKey));
    } else {
      acc[fullKey] = String(obj[key]);
    }
    return acc;
  }, {});
}

const PRECOMPUTED_DICTIONARIES: Record<Language, Record<string, string>> = {
  en: flattenDictionary(enTranslations),
  ar: flattenDictionary(arTranslations),
};

@Injectable({ providedIn: 'root' })
export class TranslationService {
  private platformId = inject(PLATFORM_ID);
  private appRef = inject(ApplicationRef);

  private _language = signal<Language>(this.getStoredLanguage());
  private _version = signal(0);
  readonly language = this._language.asReadonly();
  readonly version = this._version.asReadonly();
  readonly isRtl = computed(() => this._language() === 'ar');
  readonly onLanguageChange = new EventEmitter<Language>();

  private _translations = signal<Record<string, string>>(PRECOMPUTED_DICTIONARIES[this._language()]);
  private isTicking = false;

  constructor() {
    this.updateDocumentAttributes(this._language());
  }

  private getStoredLanguage(): Language {
    if (isPlatformBrowser(this.platformId)) {
      const ctxLang = (window as any).__NIBRAS_CONTEXT__?.language;
      if (ctxLang === 'en' || ctxLang === 'ar') return ctxLang;
      const stored = localStorage.getItem('lang') || localStorage.getItem('app-language');
      if (stored === 'en' || stored === 'ar') return stored;
    }
    return 'en';
  }

  setLanguage(lang: Language): void {
    const changed = lang !== this._language();
    if (changed) {
      this._language.set(lang);
      this._translations.set(PRECOMPUTED_DICTIONARIES[lang]);
      this._version.update(v => v + 1);
      if (isPlatformBrowser(this.platformId)) {
        localStorage.setItem('lang', lang);
        localStorage.setItem('app-language', lang);
      }
    }
    this.updateDocumentAttributes(lang);
    if (!changed) return;
    this.onLanguageChange.emit(lang);
    this.flushViewChanges();
  }

  toggleLanguage(): void {
    const newLang: Language = this._language() === 'en' ? 'ar' : 'en';
    this.setLanguage(newLang);
  }

  /** A key's text in the current language; `params` fill its {name} placeholders. */
  translate(key: string, params?: Record<string, string>): string {
    this._version();
    let value = this._translations()[key] ?? key;
    if (params) {
      for (const name of Object.keys(params)) value = value.replace(`{${name}}`, params[name]);
    }
    return value;
  }

  t(key: string): string {
    return this.translate(key);
  }

  instant(key: string): string {
    return this.translate(key);
  }

  translateNumbers(val: string | number | null | undefined): string {
    this._version();
    if (val === null || val === undefined) return '';
    const str = String(val);
    if (this._language() !== 'ar') return str;

    const numerals: Record<string, string> = {
      '0': '٠', '1': '١', '2': '٢', '3': '٣', '4': '٤',
      '5': '٥', '6': '٦', '7': '٧', '8': '٨', '9': '٩'
    };

    return str.replace(/[0-9]/g, match => numerals[match] ?? match);
  }

  updateDocumentAttributes(lang: Language): void {
    if (!isPlatformBrowser(this.platformId)) return;
    const dir = lang === 'ar' ? 'rtl' : 'ltr';
    const host = document.querySelector('cv-recruitment-root');
    if (host) {
      host.setAttribute('lang', lang);
      host.setAttribute('dir', dir);
    }
    const embedded = !!(window as any).__NIBRAS_CONTEXT__;
    if (!embedded) {
      document.documentElement.setAttribute('lang', lang);
      document.documentElement.setAttribute('dir', dir);
    }
  }

  private flushViewChanges(): void {
    if (!isPlatformBrowser(this.platformId) || this.isTicking || this.appRef.components.length === 0) {
      return;
    }
    try {
      this.isTicking = true;
      this.appRef.tick();
    } catch {
      // Ignore recursive/bootstrap tick errors
    } finally {
      this.isTicking = false;
    }
  }

  get dateLocale(): string {
    this._version();
    return this._language() === 'ar' ? 'ar-SA' : 'en-GB';
  }
}
