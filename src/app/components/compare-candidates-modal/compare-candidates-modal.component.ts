import { Component, EventEmitter, Input, Output, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { aiIcon, aiName } from '../../ai-brand';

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
  imports: [CommonModule, TranslatePipe],
  templateUrl: './compare-candidates-modal.component.html',
  styles: [`
    .modal-shell {
      background: var(--bg-card);
      border: 1px solid var(--border-card);
      box-shadow: 0 25px 60px rgba(0, 0, 0, 0.55);
    }

    .ai-pick-banner {
      background: rgba(13, 126, 204, 0.14);
      border: 1px solid rgba(13, 126, 204, 0.28);
    }

    :host-context(.light) .ai-pick-banner {
      background: rgba(13, 126, 204, 0.08);
    }

    .compare-row {
      border-bottom: 1px solid var(--border-divider);
    }

    .compare-row:last-child {
      border-bottom: none;
    }
  `],
})
export class CompareCandidatesModalComponent {
  readonly aiIcon = aiIcon();
  readonly aiName = aiName();
  translationService = inject(TranslationService);

  @Input() isOpen = false;
  @Input() candidates: CompareCandidateItem[] = [];
  @Output() close = new EventEmitter<void>();

  get aiPick(): CompareCandidateItem | null {
    if (!this.candidates.length) return null;
    return [...this.candidates].sort((a, b) => {
      if (b.experienceYears !== a.experienceYears) {
        return b.experienceYears - a.experienceYears;
      }
      return (b.confidence ?? 0) - (a.confidence ?? 0);
    })[0];
  }

  onClose() {
    this.close.emit();
  }
}
