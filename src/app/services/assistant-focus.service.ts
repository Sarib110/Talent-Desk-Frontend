import { Injectable } from '@angular/core';
import { Subject } from 'rxjs';

export interface FocusRequestPayload {
  title: string;
  text: string;
  sectionKey?: string;
}

const FOCUS_SECTION_SELECTOR = 'tr, .overview-card, .surface-card, .review-banner, .check-banner, section';
const FOCUS_KEEP_SELECTOR = 'app-floating-assistant, app-toast, app-workspace-header, app-top-band, app-scroll-to-top, script, style';

@Injectable({ providedIn: 'root' })
export class AssistantFocusService {
  readonly focusRequested$ = new Subject<FocusRequestPayload>();
  readonly clearRequested$ = new Subject<void>();

  private focusedSection: HTMLElement | null = null;
  private dimmed: HTMLElement[] = [];

  get isFocused(): boolean {
    return !!this.focusedSection;
  }

  focusFromTrigger(triggerEl: HTMLElement | null, fallbackTitle = 'Section', sectionKey?: string) {
    const section = triggerEl?.closest<HTMLElement>(FOCUS_SECTION_SELECTOR) ?? null;
    if (!section) {
      this.focusRequested$.next({ title: fallbackTitle, text: '', sectionKey });
      return;
    }

    this.applyFocusBlur(section);
    const title = this.extractTitle(section, fallbackTitle);
    const text = (section.innerText || section.textContent || '').trim().slice(0, 8000);
    this.focusRequested$.next({ title, text, sectionKey });
  }

  private extractTitle(section: HTMLElement, fallbackTitle: string): string {
    if (section.tagName === 'TR') {
      const firstCell = section.querySelector('td')?.textContent?.trim();
      return firstCell || fallbackTitle;
    }
    const heading = section.querySelector('h1, h2, h3, h4')?.textContent?.trim();
    return heading || fallbackTitle;
  }

  private applyFocusBlur(section: HTMLElement) {
    this.clearFocusBlur();
    const root = section.closest<HTMLElement>('talentdesk-root') ?? document.body;
    for (let node: HTMLElement = section; node !== root && node.parentElement; node = node.parentElement) {
      for (const sib of Array.from(node.parentElement.children) as HTMLElement[]) {
        if (sib === node || sib.matches(FOCUS_KEEP_SELECTOR)) continue;
        sib.classList.add('focus-dim');
        this.dimmed.push(sib);
      }
    }
    section.classList.add('focus-target');
    this.focusedSection = section;
    section.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  clearFocusBlur() {
    this.dimmed.forEach(el => el.classList.remove('focus-dim'));
    this.dimmed = [];
    this.focusedSection?.classList.remove('focus-target');
    this.focusedSection = null;
  }
}
