import { Component, EventEmitter, HostListener, Input, Output, inject } from '@angular/core';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { UI } from '../ui';

export interface CompareCandidateItem {
  id: string;
  candidate: string;
  title: string;
  experienceYears: number;
  confidence: number | null;
  skills: string;
  foundCount: number;
  interviewsCount: number;
  cvUsed: boolean;
  needsReviewFields: number;
}

@Component({
  selector: 'app-compare-candidates-modal',
  standalone: true,
  imports: [TranslatePipe, ...UI],
  templateUrl: './compare-candidates-modal.component.html',
  styles: `
    .back { position: fixed; inset: 0; z-index: 70; display: flex; padding: 16px; background: rgba(4, 20, 19, 0.6); backdrop-filter: blur(4px); overflow-y: auto; }
    .shell { width: 100%; max-width: 1180px; margin: auto; border-radius: 18px; background: var(--td-ground); box-shadow: 0 24px 60px rgba(0, 0, 0, 0.4); overflow: hidden; }
    .head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; padding: 20px 24px 72px; background: linear-gradient(105deg, #0a3230, #0f5f58); color: #fff; }
    .head h2 { font-size: 24px; font-weight: 600; letter-spacing: -0.02em; }
    .head p { margin-top: 2px; font-size: 14px; color: #d5e9e5; }
    .people { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(270px, 1fr); gap: 16px; margin-top: -52px; padding: 0 24px 24px; overflow-x: auto; }
    .person { display: flex; flex-direction: column; overflow: hidden; }
    .person.is-best { box-shadow: inset 0 0 0 2px var(--td-accent-ink), var(--td-shadow); }
    header { display: grid; grid-template-columns: 1fr 1fr; align-items: center; gap: 12px 16px; padding: 20px; background: var(--td-sub); }
    header app-avatar { justify-self: end; }
    header h3, header p { grid-column: 1 / -1; text-align: center; overflow-wrap: anywhere; }
    header h3 { font-size: 17px; font-weight: 600; }
    header p { margin-top: -10px; font-size: 14px; color: var(--td-t2); }
    dl { display: flex; flex: 1; flex-direction: column; margin: 0; padding: 4px 20px; font-size: 14px; }
    dl > div { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; gap: 6px 16px; min-height: 46px; padding-block: 10px; }
    dl > div + div { border-top: 1px solid var(--td-hair); }
    dt { color: var(--td-t2); }
    dd { margin: 0; font-weight: 600; text-align: end; font-variant-numeric: tabular-nums; }
    .wide > :is(.td-bar, .skills) { grid-column: 1 / -1; }
    .skills { font-weight: 400; text-align: start; line-height: 1.5; }
    .best { margin-inline-end: 8px; padding: 2px 8px; border-radius: 999px; background: var(--td-ok-tint); color: var(--td-ok); font-size: 12px; font-weight: 600; }
    footer { padding: 16px; border-top: 1px solid var(--td-line); }
    @media (max-width: 639px) {
      .people { grid-auto-flow: row; grid-auto-columns: auto; padding-inline: 12px; }
      .back { padding: 8px; }
    }
  `,
})
export class CompareCandidatesModalComponent {
  translationService = inject(TranslationService);

  @Input() isOpen = false;
  @Input() candidates: CompareCandidateItem[] = [];
  /** A person's CV and values, by its id. */
  @Output() open = new EventEmitter<string>();
  @Output() close = new EventEmitter<void>();

  protected num(value: number): string {
    return this.translationService.translateNumbers(value);
  }

  protected get maxYears(): number {
    return Math.max(1, ...this.candidates.map((c) => c.experienceYears || 0));
  }

  /** The highest of a value, when one person alone has it. */
  protected best(key: 'experienceYears' | 'confidence', item: CompareCandidateItem): boolean {
    const mine = item[key] ?? 0;
    return mine > 0 && this.candidates.every((c) => c === item || (c[key] ?? 0) < mine);
  }

  @HostListener('document:keydown.escape')
  protected onEscape() {
    if (this.isOpen) this.onClose();
  }

  onClose() {
    this.close.emit();
  }
}
