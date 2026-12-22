import { Component, HostListener, OnDestroy, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { PagerComponent } from '../../components/pager/pager.component';
import { UI } from '../../components/ui';
import { BandActionsDirective } from '../../layout/workspace-header/band-actions.directive';
import { TeamCellComponent } from '../../components/hiring-team/team-cell.component';
import { TeamEditorComponent, TeamTarget, toggleTarget } from '../../components/hiring-team/team-editor.component';
import { advertSeats, jobSeatsIn } from '../../utils/team';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { WorkspaceHeaderService } from '../../services/workspace-header.service';
import { RecruitmentDataService } from '../../services/recruitment-data.service';
import { advertScope } from '../../services/talk.service';
import { TalkState } from '../../components/talk/talk.state';
import { TalkContext, pageWords } from '../../components/talk/talk.models';
import {
  PAGE_TALK_IMPORTS,
  PAGE_TALK_STYLES,
  PageTalkHost,
  pageContext,
  rowText,
} from '../../components/talk/page-talk';
import { jobStatusHint } from '../../utils/status-info';
import { PART_LABEL, countOf, dialLabel } from './advert-words';
import { StageBarsComponent } from './stage-bars.component';
import {
  AdvertGroup,
  MatchingJobItem,
  StagePart,
  advertDial,
  advertName,
  advertPeriod,
  advertStatusKey,
  groupAdverts,
  jobItemOf,
  jobMatches,
  jobStatusKey,
  jobStatusTone,
  nextStep,
  searchWords,
  stageParts,
  workOf,
} from './adverts';
import { AccessService } from '../../services/access.service';
import { kuwaitToday } from '../../utils/day';

/**
 * One advert of Local Hiring (/local-hiring/advert/:advertKey): its counts and application period, then its jobs, the
 * table the Local Hiring page had (search, the jobs with work, paging); a job opens its applicants. The advert is
 * grouped on the client from the jobs list (adverts.ts). Ask Gemini answers about this advert's jobs (the backend's
 * advert chat, page_talk.py).
 */
@Component({
  selector: 'app-local-hiring-advert-page',
  standalone: true,
  imports: [
    FormsModule, RouterLink, TranslatePipe, PagerComponent, TeamCellComponent, TeamEditorComponent, StageBarsComponent,
    BandActionsDirective, ...UI, ...PAGE_TALK_IMPORTS,
  ],
  providers: [TalkState],
  templateUrl: './local-hiring-advert.page.html',
  styles: [PAGE_TALK_STYLES, `
    .tops { display: grid; gap: 16px; }
    @media (min-width: 1000px) { .tops { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); } }
    .about { display: flex; align-items: center; gap: 20px; }
    dl { flex: 1; min-width: 0; margin: 0; font-size: 14px; }
    dl > div { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 2px 16px; min-height: 40px; padding-block: 6px; }
    dl > div + div { border-top: 1px solid var(--td-hair); }
    dt { color: var(--td-t2); }
    dd { margin: 0; font-weight: 600; color: var(--td-ink); }
    .jobs { --cols: minmax(0, 1.7fr) minmax(90px, 1.3fr) 84px 104px minmax(0, 1.2fr) 118px 236px; }
    @media (max-width: 1199.98px) { .jobs { --cols: minmax(0, 1.6fr) minmax(70px, 1fr) 80px 100px 110px 236px; } }
    .bar { height: 11px; }
    .bar > span { min-width: 3px; }
    .step { min-width: 104px; }
  `],
})
export class LocalHiringAdvertPage extends PageTalkHost implements OnDestroy {
  translationService = inject(TranslationService);
  dataService = inject(RecruitmentDataService);
  private toastService = inject(ToastService);
  private headerService = inject(WorkspaceHeaderService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);

  /** The advert's key in the route (utils/advert-key.ts). */
  readonly advertKey = signal('');
  private readonly today = kuwaitToday();

  constructor() {
    super();
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      const key = params.get('advertKey') || '';
      if (key !== this.advertKey()) {
        this.advertKey.set(key);
        this.currentPage.set(1);
      }
      // Ask Gemini about this advert's jobs: the backend reads them itself (page_talk.py).
      this.talk.openPage(advertScope(key), 'advert', pageWords('advert'));
    });
    // A search from the Local Hiring list that found jobs in this advert carries on here (?q=), as does its
    // "jobs with work" filter (?work=1).
    const query = this.route.snapshot.queryParamMap;
    this.searchQuery.set(query.get('q') || '');
    if (query.get('work') === '1') this.onlyWork.set(true);
  }

  /** The advert, grouped from the jobs list (none until the list is read, or when no job is in it any more). */
  readonly advert = computed<AdvertGroup | undefined>(() =>
    groupAdverts(this.dataService.localHiringJobs()).find((advert) => advert.key === this.advertKey()),
  );

  /** The jobs list is read and holds no job of this advert. */
  readonly notFound = computed(() => !this.dataService.loading() && !this.advert());

  /** The header: the advert's name, and Oracle's advert number or where its jobs come from. */
  private readonly header = effect(() => {
    const advert = this.advert();
    const missing = this.notFound();
    this.translationService.language();
    untracked(() => {
      const t = (key: string) => this.translationService.translate(key);
      const crumbs = [{ label: t('workspace.tabs.localHiring'), link: ['/local-hiring'] }];
      if (advert) {
        const words = this.translationService;
        this.headerService.setOverride({
          crumbs,
          title: this.name(advert),
          subtitle: `${this.origin(advert)}. ${countOf(words, advert.jobs.length, 'job')}, ${countOf(words, advert.applicants, 'applicant')}.`,
        });
      } else if (missing) {
        this.headerService.setOverride({ crumbs, title: t('localHiring.advert.notFoundTitle'), subtitle: '' });
      }
    });
  });

  ngOnDestroy() {
    this.headerService.clearOverride();
  }

  // ── The advert ──

  protected name(advert: AdvertGroup): string {
    return advertName(advert, this.translationService.language());
  }

  /** Oracle's advert number, or where the group's jobs come from. */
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

  protected dialOf(advert: AdvertGroup) {
    return dialLabel(advertDial(advert, this.today), this.translationService);
  }

  protected num(value: number): string {
    return this.translationService.translateNumbers(value);
  }

  /** How many of the advert's vacancies are open ("Open vacancies: 2 of 3"), for a Oracle advert. */
  protected openLine(advert: AdvertGroup): string {
    const t = this.translationService;
    if (advert.kind === 'local' || !advert.jobsKnown) return '';
    return t.translate('localHiring.adverts.jobsOpen', {
      open: t.translateNumbers(advert.jobsOpen),
      total: t.translateNumbers(advert.jobsKnown),
    });
  }

  protected statusHint(advert: AdvertGroup): string {
    if (advert.kind === 'local' || !advert.jobsKnown) return '';
    return this.translationService.translate(advert.jobsOpen ? 'localHiring.adverts.openHint' : 'localHiring.adverts.closedHint');
  }

  // ── Its jobs ──

  readonly matchingJobs = computed<MatchingJobItem[]>(() => {
    const lang = this.translationService.language();
    return (this.advert()?.jobs ?? []).map((job) => jobItemOf(job, lang));
  });

  /** Only the jobs with work waiting, most first. */
  readonly onlyWork = signal(false);

  /** The jobs the search finds: by English or Arabic title, department, reference (Oracle advert/vacancy) or ID. */
  searchQuery = signal('');
  readonly filteredJobs = computed<MatchingJobItem[]>(() => {
    const words = searchWords(this.searchQuery());
    const records = new Map((this.advert()?.jobs ?? []).map((job) => [job.id, job] as const));
    let jobs = this.matchingJobs();
    if (this.onlyWork()) {
      jobs = jobs.filter((job) => workOf(job) > 0).sort((a, b) => workOf(b) - workOf(a));
    }
    if (!words.length) return jobs;
    return jobs.filter((job) => {
      const record = records.get(job.id);
      return record ? jobMatches(record, words) : false;
    });
  });

  protected readonly withWork = computed(() => this.matchingJobs().filter((job) => workOf(job) > 0).length);

  setOnlyWork(on: boolean) {
    this.onlyWork.set(on);
    this.currentPage.set(1);
  }

  readonly pageSize = 10;
  currentPage = signal(1);

  onSearchChange(value: string) {
    this.searchQuery.set(value ?? '');
    this.currentPage.set(1);
  }

  totalPages = computed(() => Math.max(1, Math.ceil(this.filteredJobs().length / this.pageSize)));

  pagedJobs = computed(() => {
    const start = (Math.min(this.currentPage(), this.totalPages()) - 1) * this.pageSize;
    return this.filteredJobs().slice(start, start + this.pageSize);
  });

  goToPage(page: number) {
    if (page < 1 || page > this.totalPages()) return;
    this.currentPage.set(page);
  }

  protected jobStatusKey(job: MatchingJobItem): string {
    return jobStatusKey(job);
  }

  protected readonly jobStatusTone = jobStatusTone;

  protected partsOf(job: MatchingJobItem): StagePart[] {
    return stageParts(job, job.candidates);
  }

  protected barLabel(parts: StagePart[]): string {
    return parts.map((part) => `${this.translationService.translate(PART_LABEL[part.key])}: ${this.num(part.count)}`).join(', ');
  }

  protected nextOf(job: MatchingJobItem) {
    return nextStep(job, this.access.mayEditJob(this.advert()?.jobs.find((j) => j.id === job.id)));
  }

  protected jobStatusHint(job: MatchingJobItem): string {
    const ar = this.translationService.language() === 'ar';
    if (job.source === 'hr' && job.open !== null) {
      return job.open
        ? ar ? 'فترة التقديم لهذه الوظيفة في Oracle لم تنتهِ بعد.' : "The vacancy's application period in Oracle has not ended yet."
        : ar ? 'انتهت فترة التقديم لهذه الوظيفة في Oracle؛ قد يبقى متقدمون للفرز.' : "The vacancy's application period in Oracle has ended; applicants can still wait for screening.";
    }
    return jobStatusHint(job.status, this.translationService.language());
  }

  onViewJob(job: MatchingJobItem) {
    this.openMenuJobId.set(null);
    this.router.navigate(['/local-hiring', job.id]);
  }

  openMenuJobId = signal<string | null>(null);

  @HostListener('document:click')
  closeMenus() {
    this.openMenuJobId.set(null);
  }

  onJobMenu(job: MatchingJobItem) {
    this.openMenuJobId.update((cur) => (cur === job.id ? null : job.id));
  }

  async onDeleteJob(event: Event, job: MatchingJobItem) {
    event.stopPropagation();
    this.openMenuJobId.set(null);
    const ar = this.translationService.language() === 'ar';
    try {
      await this.dataService.deleteJobAnnouncement(job.id);
      this.toastService.show(ar ? `تم حذف الإعلان ${job.referenceCode}` : `Deleted job announcement "${job.subtitle}"`, 'success');
      // The advert's last job gone: the advert is gone too.
      if (!this.advert()) this.router.navigate(['/local-hiring']);
    } catch {
      this.toastService.show(ar ? 'تعذر حذف الإعلان' : 'Failed to delete job announcement', 'error');
    }
  }

  // ── Ask Gemini ──

  // ── The hiring team ──

  protected readonly access = inject(AccessService);
  protected readonly isAdmin = computed(() => !!this.dataService.hiringTeam()?.me.isAdmin);
  protected readonly teamTarget = signal<TeamTarget | null>(null);

  /** The advert's own team, and the people on single jobs of it. */
  protected readonly advertTeamSeats = computed(() => {
    const advert = this.advert();
    return advert ? advertSeats(this.dataService.hiringTeam(), advert.key, advert.jobs.map((j) => j.id)) : [];
  });

  protected seatsOfJob(job: MatchingJobItem) {
    const advert = this.advert();
    return advert ? jobSeatsIn(this.dataService.hiringTeam(), advert.key, job.id) : [];
  }

  protected openAdvertTeam(anchor: HTMLElement) {
    const advert = this.advert();
    if (!advert) return;
    this.teamTarget.update((t) =>
      toggleTarget(t, {
        scope: 'advert', scopeId: advert.key, title: this.name(advert), subtitle: this.origin(advert), jobs: advert.jobs.length,
        jobIds: advert.jobs.map((j) => j.id), inherited: [], anchor,
      }),
    );
  }

  /** A job's own team, with the advert's people it follows or replaces, role by role. */
  protected openJobTeam(job: MatchingJobItem, anchor: HTMLElement) {
    const advert = this.advert();
    if (!advert) return;
    this.teamTarget.update((t) =>
      toggleTarget(t, {
        scope: 'job', scopeId: job.id, title: this.jobName(job), subtitle: job.referenceCode,
        inherited: advertSeats(this.dataService.hiringTeam(), advert.key).filter((s) => s.via === 'advert'),
        anchor,
      }),
    );
  }

  protected jobName(job: MatchingJobItem): string {
    return (this.translationService.language() === 'ar' ? job.titleAr : job.subtitle) || job.subtitle || job.titleAr;
  }

  /** The advert's card: what the pill at its top asks about. */
  protected advertContext(): TalkContext | null {
    const advert = this.advert();
    if (!advert) return null;
    return pageContext('advert', this.name(advert), this.advertText(advert), 'advert');
  }

  /** The whole table: what Ask Gemini at its top asks about. */
  protected readonly jobsContext = computed(() => {
    const advert = this.advert();
    const t = (key: string) => this.translationService.translate(key);
    return pageContext(
      'jobs',
      advert ? `${t('localHiring.advert.jobsTitle')}: ${this.name(advert)}` : t('localHiring.advert.jobsTitle'),
      this.matchingJobs().map((job) => this.jobText(job)).join('\n\n'),
      'advert',
    );
  });

  protected jobContext(job: MatchingJobItem): TalkContext {
    const label = `${this.translationService.translate('localHiring.table.job')}: ${this.jobName(job)}`;
    return pageContext('jobs', label, this.jobText(job), 'jobRow', job.id);
  }

  protected talkContexts(): TalkContext[] {
    const advert = this.advertContext();
    return [...(advert ? [advert] : []), this.jobsContext(), ...this.matchingJobs().map((job) => this.jobContext(job))];
  }

  /** The advert's card as the page shows it. */
  private advertText(advert: AdvertGroup): string {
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
      [t('localHiring.table.status'), [status ? t(status) : '', this.openLine(advert)].filter(Boolean).join(' · ')],
      [t('localHiring.table.period'), this.period(advert)],
    ]);
  }

  /** A job's row as the table shows it. */
  private jobText(job: MatchingJobItem): string {
    const t = (key: string) => this.translationService.translate(key);
    return rowText([
      [t('localHiring.table.job'), [job.subtitle, job.titleAr].filter(Boolean).join(' / ')],
      ['Reference', job.referenceCode],
      [t('localHiring.table.department'), job.department],
      [t('localHiring.table.candidates'), job.candidates],
      [t('localHiring.table.toScreen'), job.toScreen],
      [t('localHiring.table.toReview'), job.toReview],
      [t('localHiring.table.sentBack'), job.sentBack],
      [t('localHiring.table.status'), t(this.jobStatusKey(job))],
      [t('localHiring.table.period'), job.period || job.createdAt],
    ]);
  }
}
