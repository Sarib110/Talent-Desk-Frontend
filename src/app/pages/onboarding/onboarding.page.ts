import { Component, HostListener, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { PagerComponent } from '../../components/pager/pager.component';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { RecruitmentDataService, docsReceivedOf, withDocumentsFirst } from '../../services/recruitment-data.service';
import { ONBOARDING_SCOPE } from '../../services/talk.service';
import { TalkState } from '../../components/talk/talk.state';
import { TalkContext, pageWords } from '../../components/talk/talk.models';
import {
  PAGE_TALK_IMPORTS,
  PAGE_TALK_STYLES,
  PageTalkHost,
  pageContext,
  rowText,
} from '../../components/talk/page-talk';
import { onboardingStatusHint } from '../../utils/status-info';
import { AccessService } from '../../services/access.service';

export interface OnboardingCandidateItem {
  id: string;
  nameEn: string;
  nameAr: string;
  position: string;
  oracleId: string;
  hiredAt: string;
  /** What the approval rests on in Oracle (Suitable, Interview Passed, Accepted...), or Approved. */
  approvedAs: string;
  docsUploaded: number;
  docsTotal: number;
  startDate: string;
  pushedAt?: string;
  status: 'Overdue' | 'In Progress' | 'Completed';
}

@Component({
  selector: 'app-onboarding-page',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslatePipe, PagerComponent, ...PAGE_TALK_IMPORTS],
  providers: [TalkState],
  templateUrl: './onboarding.page.html',
  styles: [PAGE_TALK_STYLES, `
    .filter-control {
      background-color: var(--bg-card);
      border: 1px solid var(--border-card);
      color: var(--text-primary);
    }

    .filter-control:focus {
      outline: none;
      border-color: #0d7ecc;
    }

    .overview-card {
      background: var(--bg-card);
      border: 1px solid var(--border-card);
    }

    .candidates-table-wrap {
      background: var(--bg-card);
      border: 1px solid var(--border-card);
    }

    .candidates-thead {
      background: var(--bg-table-header);
      border-bottom: 1px solid var(--border-divider);
    }

    .candidates-row {
      background: var(--bg-table-row);
      border-bottom: 1px solid var(--border-divider);
      transition: background-color 0.15s ease;
    }

    .candidates-row:last-child {
      border-bottom: none;
    }

    .candidates-row:nth-child(even) {
      background: var(--bg-table-row-alt);
    }

    .candidates-row:hover {
      background: var(--table-row-hover);
    }
  `],
})
export class OnboardingPage extends PageTalkHost {
  translationService = inject(TranslationService);

  /** The status's one-sentence explanation, shown on hover (utils/status-info.ts). */
  statusHint(status: string | null | undefined): string {
    return onboardingStatusHint(status, this.translationService.language());
  }
  private toastService = inject(ToastService);
  dataService = inject(RecruitmentDataService);
  protected readonly access = inject(AccessService);
  private router = inject(Router);

  constructor() {
    super();
    // Ask Gemini about onboarding: the backend reads the candidates itself (page_talk.py).
    this.talk.openPage(ONBOARDING_SCOPE, 'onboarding', pageWords('onboarding'));
  }

  readonly overviewMetrics = computed(() => {
    const list = this.dataService.onboardingCandidates();
    return [
      { labelKey: 'onboarding.overview.total', value: list.length, barClass: 'bg-[#0ea5e9]' },
      { labelKey: 'onboarding.overview.inProgress', value: list.filter((c) => c.status === 'In Progress').length, barClass: 'bg-[#7c6ef6]' },
      { labelKey: 'onboarding.overview.completed', value: list.filter((c) => c.status === 'Completed').length, barClass: 'bg-[#22c55e]' },
      { labelKey: 'onboarding.overview.overdue', value: list.filter((c) => c.status === 'Overdue').length, barClass: 'bg-[#f5b041]' },
    ].map((m) => ({ ...m, share: list.length ? (m.value / list.length) * 100 : 0 }));
  });

  readonly candidates = computed<OnboardingCandidateItem[]>(() =>
    // Candidates with received documents first: they are the ones HR can work on now.
    withDocumentsFirst(this.dataService.onboardingCandidates()).map((c) => ({
      id: c.id,
      nameEn: c.nameEn,
      nameAr: c.nameAr,
      position: c.position,
      oracleId: c.oracleId,
      hiredAt: c.hiredAt,
      approvedAs: c.approvedAs || '',
      // The list comes with the document counts, not the documents.
      docsUploaded: docsReceivedOf(c),
      docsTotal: c.docsTotal ?? c.documents?.length ?? 0,
      startDate: c.startDate,
      pushedAt: c.pushedAt ?? undefined,
      status: c.status,
    }))
  );

  /** The candidates the search finds: by name (English or Arabic), position, Oracle ID, approval or status. */
  searchQuery = signal('');
  readonly filteredCandidates = computed<OnboardingCandidateItem[]>(() => {
    const words = this.searchQuery().trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return this.candidates();
    return this.candidates().filter((c) => {
      const text = [c.nameEn, c.nameAr, c.position, c.oracleId, c.approvedAs, c.status, c.id].join(' ').toLowerCase();
      return words.every((w) => text.includes(w));
    });
  });

  readonly pageSize = 7;
  currentPage = signal(1);

  onSearchChange(value: string) {
    this.searchQuery.set(value ?? '');
    this.currentPage.set(1);
  }

  totalPages = computed(() => Math.max(1, Math.ceil(this.filteredCandidates().length / this.pageSize)));

  pagedCandidates = computed(() => {
    const start = (Math.min(this.currentPage(), this.totalPages()) - 1) * this.pageSize;
    return this.filteredCandidates().slice(start, start + this.pageSize);
  });

  /** A start date (YYYY-MM-DD) as the table shows it; any other text as it is. */
  startLabel(value: string): string {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return value || '';
    const [y, m, d] = value.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(this.translationService.language() === 'ar' ? 'ar-KW' : 'en-GB', {
      day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC',
    });
  }

  goToPage(page: number) {
    if (page < 1 || page > this.totalPages()) return;
    this.currentPage.set(page);
  }

  onViewCandidate(cand: OnboardingCandidateItem) {
    this.router.navigate(['/onboarding', cand.id]);
  }

  openMenuCandidateId = signal<string | null>(null);

  @HostListener('document:click')
  closeMenus() {
    this.openMenuCandidateId.set(null);
  }

  onCandidateMenu(cand: OnboardingCandidateItem) {
    this.openMenuCandidateId.update((cur) => (cur === cand.id ? null : cand.id));
  }

  async onDeleteCandidate(event: Event, cand: OnboardingCandidateItem) {
    event.stopPropagation();
    this.openMenuCandidateId.set(null);
    const ar = this.translationService.language() === 'ar';
    try {
      await this.dataService.deleteOnboardingCandidate(cand.id);
      this.toastService.show(ar ? `تم حذف ${cand.nameAr || cand.nameEn}` : `Deleted ${cand.nameEn}`, 'success');
    } catch {
      this.toastService.show(ar ? 'تعذر حذف المرشح' : 'Failed to delete candidate', 'error');
    }
  }

  // ── Ask Gemini ──

  protected candidateName(cand: OnboardingCandidateItem): string {
    return (this.translationService.language() === 'ar' ? cand.nameAr : cand.nameEn) || cand.nameEn || cand.nameAr;
  }

  protected overviewContext(): TalkContext {
    const t = (key: string) => this.translationService.translate(key);
    return pageContext(
      'overview',
      t('onboarding.overview.title'),
      rowText(this.overviewMetrics().map((metric) => [t(metric.labelKey), metric.value] as const)),
      'onboarding',
    );
  }

  /** The whole table: what Ask Gemini at its top asks about. */
  protected readonly candidatesContext = computed(() =>
    pageContext(
      'candidates',
      this.translationService.translate('onboarding.candidates.title'),
      this.candidates().map((cand) => this.candidateText(cand)).join('\n\n'),
      'onboarding',
    ),
  );

  protected candidateContext(cand: OnboardingCandidateItem): TalkContext {
    const label = `${this.translationService.translate('onboarding.table.candidate')}: ${this.candidateName(cand)}`;
    return pageContext('candidates', label, this.candidateText(cand), 'candidateRow', cand.id);
  }

  protected talkContexts(): TalkContext[] {
    return [
      this.overviewContext(),
      this.candidatesContext(),
      ...this.candidates().map((cand) => this.candidateContext(cand)),
    ];
  }

  /** A candidate's row as the table shows it. */
  private candidateText(cand: OnboardingCandidateItem): string {
    const t = (key: string) => this.translationService.translate(key);
    const status =
      cand.status === 'Overdue'
        ? t('onboarding.status.overdue')
        : cand.status === 'In Progress'
          ? t('onboarding.status.inProgress')
          : t('onboarding.status.completed');
    return rowText([
      [t('onboarding.table.candidate'), [cand.nameEn, cand.nameAr].filter(Boolean).join(' / ')],
      [t('onboarding.table.position'), cand.position],
      [t('onboarding.table.oracle'), cand.oracleId],
      [t('onboarding.table.hired'), [cand.approvedAs, cand.hiredAt].filter(Boolean).join(' · ')],
      [t('onboarding.table.documents'), `${cand.docsUploaded} / ${cand.docsTotal}`],
      [t('onboarding.table.startDate'), cand.startDate ? this.startLabel(cand.startDate) : t('onboarding.table.notSet')],
      [t('onboarding.table.status'), status],
    ]);
  }
}
