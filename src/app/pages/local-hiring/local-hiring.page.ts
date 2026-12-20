import { Component, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { PagerComponent } from '../../components/pager/pager.component';
import { HrSyncComponent } from '../../components/hr-sync/hr-sync.component';
import { TeamCellComponent } from '../../components/hiring-team/team-cell.component';
import { TeamEditorComponent, TeamTarget, toggleTarget } from '../../components/hiring-team/team-editor.component';
import { advertSeats, seesNothing } from '../../utils/team';
import { TranslationService } from '../../services/translation.service';
import { RecruitmentDataService } from '../../services/recruitment-data.service';
import { LOCAL_HIRING_SCOPE } from '../../services/talk.service';
import { TalkState } from '../../components/talk/talk.state';
import { TalkContext, pageWords } from '../../components/talk/talk.models';
import {
  PAGE_TALK_IMPORTS,
  PAGE_TALK_STYLES,
  PageTalkHost,
  pageContext,
  rowText,
} from '../../components/talk/page-talk';
import {
  AdvertGroup,
  advertMatch,
  advertName,
  advertPeriod,
  advertStatusClass,
  advertStatusKey,
  groupAdverts,
  searchWords,
  sortAdverts,
} from './adverts';

/** An advert as the list shows it, with how many of its jobs a search found (none when the advert itself matched). */
export interface AdvertRow {
  advert: AdvertGroup;
  matchedJobs: number;
}

/** The styles of the Local Hiring list and an advert's page: the filters, the overview card and the tables. */
export const LOCAL_HIRING_LIST_STYLES = `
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

  .jobs-table-wrap {
    background: var(--bg-card);
    border: 1px solid var(--border-card);
  }

  .jobs-thead {
    background: var(--bg-table-header);
    border-bottom: 1px solid var(--border-divider);
  }

  .jobs-row {
    background: var(--bg-table-row);
    border-bottom: 1px solid var(--border-divider);
    transition: background-color 0.15s ease;
  }

  .jobs-row:last-child {
    border-bottom: none;
  }

  .jobs-row:nth-child(even) {
    background: var(--bg-table-row-alt);
  }

  .jobs-row:hover {
    background: var(--table-row-hover);
  }
`;

/**
 * Local Hiring: the overview, then the adverts (each Oracle advert with its jobs' counts summed; the Oracle vacancies that
 * name no advert in one group; jobs made in the app by their campaign). An advert opens its page with its jobs
 * (local-hiring-advert.page.ts), and a job opens its applicants.
 */
@Component({
  selector: 'app-local-hiring-page',
  standalone: true,
  imports: [
    CommonModule, FormsModule, RouterLink, TranslatePipe, PagerComponent, HrSyncComponent, TeamCellComponent,
    TeamEditorComponent, ...PAGE_TALK_IMPORTS,
  ],
  providers: [TalkState],
  templateUrl: './local-hiring.page.html',
  styles: [PAGE_TALK_STYLES, LOCAL_HIRING_LIST_STYLES],
})
export class LocalHiringPage extends PageTalkHost {
  translationService = inject(TranslationService);
  dataService = inject(RecruitmentDataService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);

  constructor() {
    super();
    // The home page's "View all" opens the list on the adverts with work waiting (?work=1).
    if (this.route.snapshot.queryParamMap.get('work') === '1') this.onlyWork.set(true);
    // Ask Gemini about the adverts and their jobs: the backend reads them itself (page_talk.py).
    this.talk.openPage(LOCAL_HIRING_SCOPE, 'adverts', pageWords('localHiring'));
  }

  readonly overviewMetrics = computed(() => {
    // The jobs come with their applicant counts, not their applicants (a Oracle vacancy can hold thousands).
    const jobs = this.dataService.localHiringJobs();
    const totalCandidates = jobs.reduce((sum, j) => sum + (j.applicantStats?.total ?? 0), 0);
    const matched = jobs.reduce((sum, j) => sum + (j.applicantStats?.matching ?? 0), 0);
    // A job's average leaves out its applicants the AI did not evaluate (no requirements): weigh it by the others.
    const evaluated = (j: (typeof jobs)[number]) =>
      Math.max(0, (j.applicantStats?.total ?? 0) - (j.applicantStats?.notEvaluated ?? 0));
    const evaluatedTotal = jobs.reduce((sum, j) => sum + evaluated(j), 0);
    const avgScore =
      evaluatedTotal > 0
        ? Math.round(
            jobs.reduce((sum, j) => sum + (j.applicantStats?.averageMatch ?? 0) * evaluated(j), 0) / evaluatedTotal
          )
        : 0;

    return [
      { labelKey: 'localHiring.overview.totalCandidates', value: totalCandidates, barClass: 'bg-[#0ea5e9]' },
      { labelKey: 'localHiring.overview.activeJobs', value: jobs.length, barClass: 'bg-[#7c6ef6]' },
      { labelKey: 'localHiring.overview.matched', value: matched, barClass: 'bg-[#22c55e]' },
      { labelKey: 'localHiring.overview.averageScore', value: avgScore, barClass: 'bg-[#f5b041]' },
    ];
  });

  /** Every advert, grouped from the jobs list, in the list's order. */
  readonly adverts = computed(() => groupAdverts(this.dataService.localHiringJobs()));

  /** Only the adverts with work waiting, most first. */
  readonly onlyWork = signal(false);

  /** The adverts the search finds: by name or number, or by a job in them (title, department, reference). */
  searchQuery = signal('');
  readonly filteredAdverts = computed<AdvertRow[]>(() => {
    const words = searchWords(this.searchQuery());
    const sorted = sortAdverts(this.adverts(), this.onlyWork());
    if (!words.length) return sorted.map((advert) => ({ advert, matchedJobs: 0 }));
    const rows: AdvertRow[] = [];
    for (const advert of sorted) {
      const match = advertMatch(advert, words);
      if (match.advert || match.jobs.length) rows.push({ advert, matchedJobs: match.jobs.length });
    }
    return rows;
  });

  toggleOnlyWork() {
    this.onlyWork.update((on) => !on);
    this.currentPage.set(1);
  }

  readonly pageSize = 10;
  currentPage = signal(1);

  onSearchChange(value: string) {
    this.searchQuery.set(value ?? '');
    this.currentPage.set(1);
  }

  totalPages = computed(() => Math.max(1, Math.ceil(this.filteredAdverts().length / this.pageSize)));

  pagedAdverts = computed(() => {
    const start = (Math.min(this.currentPage(), this.totalPages()) - 1) * this.pageSize;
    return this.filteredAdverts().slice(start, start + this.pageSize);
  });

  goToPage(page: number) {
    if (page < 1 || page > this.totalPages()) return;
    this.currentPage.set(page);
  }

  /**
   * Opens the advert's page. A search that found jobs in it carries on there, so its table shows those jobs, and so
   * does the filter of the work waiting.
   */
  onViewAdvert(row: AdvertRow) {
    const queryParams: Record<string, string> = {};
    const q = row.matchedJobs ? this.searchQuery().trim() : '';
    if (q) queryParams['q'] = q;
    if (this.onlyWork()) queryParams['work'] = '1';
    this.router.navigate(['/local-hiring', 'advert', row.advert.key], { queryParams });
  }

  // ── The hiring team ──

  protected readonly isAdmin = computed(() => !!this.dataService.hiringTeam()?.me.isAdmin);
  /** Access by team is on and the person holds no role anywhere: the empty list says why. */
  protected readonly notOnTeam = computed(() => seesNothing(this.dataService.hiringTeam()));
  protected readonly teamTarget = signal<TeamTarget | null>(null);

  /** The advert's team: the roles held on it, and on single jobs of it. */
  protected seatsOf(advert: AdvertGroup) {
    return advertSeats(this.dataService.hiringTeam(), advert.key, advert.jobs.map((j) => j.id));
  }

  protected openTeam(advert: AdvertGroup, anchor: HTMLElement) {
    this.teamTarget.update((t) =>
      toggleTarget(t, {
        scope: 'advert', scopeId: advert.key, title: this.name(advert), subtitle: this.origin(advert), jobs: advert.jobs.length,
        jobIds: advert.jobs.map((j) => j.id), inherited: [], anchor,
      }),
    );
  }

  // ── What a row shows ──

  protected name(advert: AdvertGroup): string {
    return advertName(advert, this.translationService.language());
  }

  /** The line under the name: Oracle's advert number, or where the group's jobs come from. */
  protected origin(advert: AdvertGroup): string {
    const t = this.translationService;
    if (advert.kind === 'hr') return t.translate('localHiring.adverts.number', { number: String(advert.advertId) });
    return t.translate(advert.kind === 'none' ? 'localHiring.adverts.noAdvertHint' : 'localHiring.adverts.madeInApp');
  }

  protected period(advert: AdvertGroup): string {
    return advertPeriod(advert, this.translationService.language());
  }

  protected statusKey(advert: AdvertGroup): string | null {
    return advertStatusKey(advert);
  }

  protected statusClass(advert: AdvertGroup): string {
    return advertStatusClass(advert);
  }

  /** What the status means, and how many of the advert's vacancies are open. */
  protected statusHint(advert: AdvertGroup): string {
    const t = this.translationService;
    if (advert.kind === 'local' || !advert.jobsKnown) return '';
    const open = t.translate('localHiring.adverts.jobsOpen', {
      open: t.translateNumbers(advert.jobsOpen),
      total: t.translateNumbers(advert.jobsKnown),
    });
    return `${t.translate(advert.jobsOpen ? 'localHiring.adverts.openHint' : 'localHiring.adverts.closedHint')} ${open}`;
  }


  // ── Ask Gemini ──

  protected overviewContext(): TalkContext {
    const t = (key: string) => this.translationService.translate(key);
    return pageContext(
      'overview',
      t('localHiring.overview.title'),
      rowText(this.overviewMetrics().map((metric) => [t(metric.labelKey), metric.value] as const)),
      'adverts',
    );
  }

  /** The whole list: what Ask Gemini at its top asks about. */
  protected readonly advertsContext = computed(() =>
    pageContext(
      'adverts',
      this.translationService.translate('localHiring.adverts.title'),
      this.adverts().map((advert) => this.advertText(advert, false)).join('\n\n'),
      'adverts',
    ),
  );

  protected advertContext(advert: AdvertGroup): TalkContext {
    const label = `${this.translationService.translate('localHiring.adverts.advert')}: ${this.name(advert)}`;
    return pageContext('adverts', label, this.advertText(advert, true), 'advertRow', advert.key);
  }

  protected talkContexts(): TalkContext[] {
    return [this.overviewContext(), this.advertsContext(), ...this.adverts().map((advert) => this.advertContext(advert))];
  }

  /** An advert's row as the list shows it; for the advert alone, with the names of its jobs. */
  private advertText(advert: AdvertGroup, withJobs: boolean): string {
    const t = (key: string) => this.translationService.translate(key);
    const status = this.statusKey(advert);
    return rowText([
      [t('localHiring.adverts.advert'), [advert.name, advert.nameAr !== advert.name ? advert.nameAr : ''].filter(Boolean).join(' / ')],
      ['From', this.origin(advert)],
      [t('localHiring.adverts.jobs'), advert.jobs.length],
      [t('localHiring.table.candidates'), advert.applicants],
      [t('localHiring.table.toScreen'), advert.toScreen],
      [t('localHiring.table.toReview'), advert.toReview],
      [t('localHiring.table.sentBack'), advert.sentBack],
      [t('localHiring.table.status'), status ? t(status) : ''],
      [t('localHiring.table.period'), this.period(advert)],
      ['Jobs in it', withJobs ? advert.jobs.map((job) => [job.subtitle, job.referenceCode].filter(Boolean).join(', ')).join('; ') : ''],
    ]);
  }
}
