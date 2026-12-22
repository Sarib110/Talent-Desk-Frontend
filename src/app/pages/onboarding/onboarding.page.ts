import { Component, HostListener, inject, signal, computed } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { IconName, UI } from '../../components/ui';
import { BandActionsDirective } from '../../layout/workspace-header/band-actions.directive';
import { kuwaitToday } from '../../utils/day';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { PagerComponent } from '../../components/pager/pager.component';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { DocumentMark, RecruitmentDataService, docsReceivedOf, withDocumentsFirst } from '../../services/recruitment-data.service';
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
  docs: DocumentMark[];
  startDate: string;
  pushedAt?: string;
  status: 'Overdue' | 'In Progress' | 'Completed';
}

@Component({
  selector: 'app-onboarding-page',
  standalone: true,
  imports: [...UI, FormsModule, RouterLink, TranslatePipe, PagerComponent, BandActionsDirective, ...PAGE_TALK_IMPORTS],
  providers: [TalkState],
  templateUrl: './onboarding.page.html',
  styles: [PAGE_TALK_STYLES, `
    .td-rows { --cols: minmax(0, 1.5fr) minmax(0, 1.35fr) minmax(0, 1fr) minmax(0, 0.8fr) 124px 156px; }
    .person { display: flex; align-items: center; gap: 12px; width: 100%; padding: 0; border: 0; background: none; color: inherit; font-size: 13px; text-align: start; }
    button.person { cursor: pointer; }
    .person b { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 16px; font-weight: 600; color: var(--td-ink); }
    .person span > span { display: block; }
    button.person:hover b { text-decoration: underline; text-underline-offset: 3px; }
    .faces { display: flex; flex: none; }
    .faces app-avatar + app-avatar { margin-inline-start: -10px; }
    .boxes { display: flex; flex-wrap: wrap; gap: 5px; }
    .cell { display: block; min-width: 0; }
    .cell b { display: block; font-weight: 600; font-variant-numeric: tabular-nums; }
    .legend { padding: 12px 16px; border-top: 1px solid var(--td-hair); }
    .legend .td-box { width: 14px; height: 14px; }
    @container rows (max-width: 819px) { .boxes { justify-content: flex-end; } .cell { text-align: end; } }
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
      { labelKey: 'onboarding.overview.total', value: list.length },
      { labelKey: 'onboarding.overview.inProgress', value: list.filter((c) => c.status === 'In Progress').length },
      { labelKey: 'onboarding.overview.completed', value: list.filter((c) => c.status === 'Completed').length },
      { labelKey: 'onboarding.overview.overdue', value: list.filter((c) => c.status === 'Overdue').length },
    ];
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
      docs: c.docMarks || [],
      startDate: c.startDate,
      pushedAt: c.pushedAt ?? undefined,
      status: c.status,
    }))
  );

  /** The cards at the top: the counts by status, who is late (the longest first), who starts next, the documents. */
  readonly summary = computed(() => {
    const list = this.candidates();
    const today = kuwaitToday();
    const count = (status: OnboardingCandidateItem['status']) => list.filter((c) => c.status === status).length;
    const ahead = list.filter((c) => /^\d{4}-\d{2}-\d{2}$/.test(c.startDate) && c.startDate >= today).map((c) => c.startDate).sort();
    return {
      total: list.length,
      parts: [
        { key: 'onboarding.status.completed', count: count('Completed'), c: '1' },
        { key: 'onboarding.status.inProgress', count: count('In Progress'), c: 'soft' },
        { key: 'onboarding.status.overdue', count: count('Overdue'), c: '4' },
      ],
      late: list.filter((c) => c.status === 'Overdue').sort((a, b) => a.startDate.localeCompare(b.startDate)),
      next: list.filter((c) => c.startDate && c.startDate === ahead[0]),
      received: list.reduce((sum, c) => sum + c.docsUploaded, 0),
      asked: list.reduce((sum, c) => sum + c.docsTotal, 0),
      toCheck: list.reduce((sum, c) => sum + c.docs.filter((d) => d.state === 'check').length, 0),
    };
  });

  /** The tab chosen over the list: one status, or '' for everyone. */
  readonly status = signal<OnboardingCandidateItem['status'] | ''>('');
  readonly tabs = computed(() => {
    const list = this.candidates();
    const tab = (value: OnboardingCandidateItem['status'] | '', label: string) => ({ value, label, count: value ? list.filter((c) => c.status === value).length : list.length });
    return [tab('', 'onboarding.everyone'), tab('In Progress', 'onboarding.status.inProgress'), tab('Overdue', 'onboarding.status.overdue'), tab('Completed', 'onboarding.status.completed')];
  });

  setStatus(status: OnboardingCandidateItem['status'] | '') {
    this.status.set(status);
    this.currentPage.set(1);
  }

  statusChip(status: OnboardingCandidateItem['status']): { tone: string | null; icon: IconName; key: string } {
    if (status === 'Overdue') return { tone: 'bad', icon: 'close', key: 'onboarding.status.overdue' };
    if (status === 'Completed') return { tone: 'good', icon: 'check', key: 'onboarding.status.completed' };
    return { tone: null, icon: 'clock', key: 'onboarding.status.inProgress' };
  }

  boxIcon(state: DocumentMark['state']): IconName | null {
    return ({ completed: 'check', check: 'warn', extracting: 'dots', missing: null } as const)[state];
  }

  /** What a document's square says on hover: its name and its state. */
  docWords(doc: DocumentMark): string {
    const title = (this.translationService.language() === 'ar' && doc.titleAr) || doc.title;
    return `${title}: ${this.translationService.translate('onboarding.doc.' + doc.state)}`;
  }

  /** How far the start day is: "in 12 days", "today", "2 days late" while something is open, else "started". */
  startNote(cand: OnboardingCandidateItem): string {
    const days = Math.round((Date.parse(cand.startDate) - Date.parse(kuwaitToday())) / 86_400_000);
    if (Number.isNaN(days)) return '';
    const word = days > 1 ? 'inDays' : days === 1 ? 'tomorrow' : days === 0 ? 'today' : cand.status !== 'Overdue' ? 'started' : days === -1 ? 'dayLate' : 'daysLate';
    return this.translationService.translate('onboarding.start.' + word, { n: this.num(Math.abs(days)) });
  }

  protected num(value: number): string {
    return this.translationService.translateNumbers(value);
  }

  protected comma(): string {
    return this.translationService.isRtl() ? '، ' : ', ';
  }

  /** The candidates the search finds: by name (English or Arabic), position, Oracle ID, approval or status. */
  searchQuery = signal('');
  readonly filteredCandidates = computed<OnboardingCandidateItem[]>(() => {
    const words = this.searchQuery().trim().toLowerCase().split(/\s+/).filter(Boolean);
    const status = this.status();
    const list = status ? this.candidates().filter((c) => c.status === status) : this.candidates();
    if (!words.length) return list;
    return list.filter((c) => {
      const text = [c.nameEn, c.nameAr, c.position, c.oracleId, c.approvedAs, c.status, c.id].join(' ').toLowerCase();
      return words.every((w) => text.includes(w));
    });
  });

  readonly pageSize = 10;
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
