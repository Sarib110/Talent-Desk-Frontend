import { Component, OnDestroy, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { PagerComponent } from '../../components/pager/pager.component';
import { HrSyncComponent } from '../../components/hr-sync/hr-sync.component';
import { TeamCellComponent } from '../../components/hiring-team/team-cell.component';
import { TeamEditorComponent, TeamTarget, toggleTarget } from '../../components/hiring-team/team-editor.component';
import { advertSeats, seesNothing } from '../../utils/team';
import { GaugePart, UI } from '../../components/ui';
import { BandActionsDirective } from '../../layout/workspace-header/band-actions.directive';
import { AccessService } from '../../services/access.service';
import { WorkspaceHeaderService } from '../../services/workspace-header.service';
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
import { PART_LABEL, countOf, dialLabel } from './advert-words';
import {
  AdvertGroup,
  StagePart,
  advertActive,
  advertDial,
  advertMatch,
  advertName,
  advertPeriod,
  advertStatusKey,
  groupAdverts,
  jobItemOf,
  nextStep,
  searchWords,
  sortAdverts,
  stageParts,
  workOf,
} from './adverts';
import { kuwaitToday } from '../../utils/day';

/** A job as its advert's card shows it. */
interface JobLine {
  id: string;
  name: string;
  referenceCode: string;
  people: string;
  parts: StagePart[];
  next: ReturnType<typeof nextStep>;
}

/** An advert as the list shows it: how many of its jobs a search found (none when the advert itself matched), the
 *  jobs its card has room for, and whether it has more. */
export interface AdvertRow {
  advert: AdvertGroup;
  matchedJobs: number;
  jobs: JobLine[];
  more: boolean;
}

type View = 'all' | 'work' | 'open' | 'closed';

/** The jobs an advert's card lists; the rest are on the advert's page. */
const JOBS_SHOWN = 4;

/**
 * Local Hiring: the overview, then the adverts (each Oracle advert with its jobs' counts summed; the Oracle vacancies that
 * name no advert in one group; jobs made in the app by their campaign). An advert opens its page with its jobs
 * (local-hiring-advert.page.ts), and a job opens its applicants.
 */
@Component({
  selector: 'app-local-hiring-page',
  standalone: true,
  imports: [
    FormsModule, RouterLink, TranslatePipe, PagerComponent, HrSyncComponent, TeamCellComponent, TeamEditorComponent,
    BandActionsDirective, ...UI, ...PAGE_TALK_IMPORTS,
  ],
  providers: [TalkState],
  templateUrl: './local-hiring.page.html',
  styles: [PAGE_TALK_STYLES, `
    .kpi-ask { position: absolute; top: 10px; inset-inline-end: 10px; }
    .legend { margin-inline-end: 8px; }
    .advert { display: grid; overflow: clip; }
    .about { display: flex; flex-direction: column; justify-content: space-between; gap: 16px; min-width: 0; padding: 20px; background: var(--td-sub); }
    h3 { font-size: 17px; line-height: 1.3; font-weight: 600; letter-spacing: -0.015em; color: var(--td-ink); overflow-wrap: anywhere; }
    h3 a { font-weight: 600; }
    h3 a:hover, .job-name:hover { text-decoration: underline; text-underline-offset: 3px; }
    .about-foot { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 28px; font-size: 14px; color: var(--td-t2); }
    .jobs { min-width: 0; padding: 6px 20px; }
    .jobs li { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 8px 16px; min-height: 62px; padding-block: 12px; }
    .jobs li + li { border-top: 1px solid var(--td-hair); }
    .job-name { font-size: 15px; font-weight: 600; color: var(--td-ink); overflow-wrap: anywhere; }
    .bar { grid-row: 2; grid-column: 1 / -1; height: 11px; }
    .bar > span { min-width: 3px; }
    .count { font-size: 14px; color: var(--td-t2); white-space: nowrap; text-align: end; }
    .step { grid-row: 3; grid-column: 1 / -1; }
    .jobs li.more { display: flex; min-height: 48px; }
    @media (min-width: 900px) {
      .advert { grid-template-columns: minmax(0, 1fr) minmax(0, 2fr); }
      .jobs li { grid-template-columns: minmax(0, 176px) minmax(60px, 1fr) 108px 112px; }
      .bar, .step { grid-row: auto; grid-column: auto; }
    }
  `],
})
export class LocalHiringPage extends PageTalkHost implements OnDestroy {
  translationService = inject(TranslationService);
  dataService = inject(RecruitmentDataService);
  private readonly access = inject(AccessService);
  private readonly headerService = inject(WorkspaceHeaderService);
  private route = inject(ActivatedRoute);

  constructor() {
    super();
    // The home page's "View all" opens the list on the adverts with work waiting (?work=1).
    if (this.route.snapshot.queryParamMap.get('work') === '1') this.view.set('work');
    // Ask Gemini about the adverts and their jobs: the backend reads them itself (page_talk.py).
    this.talk.openPage(LOCAL_HIRING_SCOPE, 'adverts', pageWords('localHiring'));
  }

  /** The jobs come with their applicant counts, not their applicants (a Oracle vacancy can hold thousands). */
  protected readonly totals = computed(() => {
    const sum = { total: 0, toScreen: 0, toReview: 0, sentBack: 0, reviewed: 0, matching: 0, review: 0, notMatching: 0, notEvaluated: 0 };
    for (const job of this.dataService.localHiringJobs()) {
      for (const key of Object.keys(sum) as (keyof typeof sum)[]) sum[key] += job.applicantStats?.[key] ?? 0;
    }
    return sum;
  });

  /** The two steps with people waiting, each with the jobs they wait in, most first. */
  protected readonly waiting = computed(() => {
    const lang = this.translationService.language();
    const jobs = this.dataService.localHiringJobs().map((job) => jobItemOf(job, lang));
    return (['toScreen', 'toReview'] as const).map((key) => {
      const with_ = jobs.filter((job) => job[key]).sort((a, b) => b[key] - a[key])
        .map((job) => ({ id: job.id, name: this.jobName(job), count: job[key] }));
      return {
        key,
        c: key === 'toScreen' ? '1' : '2',
        label: `localHiring.table.${key}`,
        hint: `localHiring.table.${key}Hint`,
        count: this.totals()[key],
        note: with_.length ? this.translationService.translate('localHiring.kpi.mostIn', { job: with_[0].name }) : '',
        jobs: with_.slice(0, 12),
      };
    });
  });

  protected readonly found = computed<GaugePart[]>(() => {
    const t = this.totals();
    const part = (count: number, key: string, c: string) => ({ count, label: this.translationService.translate(`home.kpi.${key}`, { n: this.num(count) }), c });
    const parts = [part(t.matching, 'matching', '1'), part(t.review, 'pending', '2'), part(t.notMatching, 'notMatching', '4')];
    return t.notEvaluated ? [...parts, part(t.notEvaluated, 'notEvaluated', 'soft')] : parts;
  });

  protected readonly legend = computed(() => [
    { c: '1', label: 'localHiring.table.toScreen' },
    { c: '2', label: 'localHiring.table.toReview' },
    ...(this.totals().sentBack ? [{ c: '4', label: 'localHiring.kpi.sentBack' }] : []),
    { c: 'soft', label: 'localHiring.kpi.decided' },
  ]);

  /** The line under the title: what is here, and how many people wait for a verdict. */
  private readonly header = effect(() => {
    const t = this.translationService;
    const sum = this.totals();
    const jobs = this.dataService.localHiringJobs().length;
    const waiting = sum.toScreen + sum.toReview + sum.sentBack;
    const subtitle = jobs
      ? [
          t.translate('localHiring.summary.all', {
            adverts: countOf(t, this.adverts().length, 'advert'), jobs: countOf(t, jobs, 'job'), people: countOf(t, sum.total, 'applicant'),
          }),
          t.translate(waiting === 1 ? 'localHiring.summary.waitingOne' : waiting ? 'localHiring.summary.waiting' : 'localHiring.summary.none', { n: this.num(waiting) }),
        ].join(' ')
      : undefined;
    untracked(() => this.headerService.setOverride({ subtitle }));
  });

  ngOnDestroy() {
    this.headerService.clearOverride();
  }

  protected num(value: number): string {
    return this.translationService.translateNumbers(value);
  }

  /** Every advert, grouped from the jobs list, in the list's order. */
  readonly adverts = computed(() => groupAdverts(this.dataService.localHiringJobs()));

  /** All of them, those with work waiting (most first), or those still open or closed. */
  readonly view = signal<View>('all');
  private readonly today = kuwaitToday();

  protected readonly tabs = computed(() => {
    const adverts = this.adverts();
    const open = adverts.filter(advertActive).length;
    return [
      { key: 'all' as View, label: 'localHiring.tabs.all', hint: 'localHiring.adverts.subtitle', count: adverts.length },
      { key: 'work' as View, label: 'localHiring.filter.hasWork', hint: 'localHiring.adverts.hasWorkHint', count: adverts.filter((a) => workOf(a) > 0).length },
      { key: 'open' as View, label: 'localHiring.status.open', hint: 'localHiring.tabs.openHint', count: open },
      { key: 'closed' as View, label: 'localHiring.status.closed', hint: 'localHiring.tabs.closedHint', count: adverts.length - open },
    ];
  });

  /** The adverts the search finds: by name or number, or by a job in them (title, department, reference). */
  searchQuery = signal('');
  readonly filteredAdverts = computed<AdvertRow[]>(() => {
    const words = searchWords(this.searchQuery());
    const view = this.view();
    const sorted = sortAdverts(this.adverts(), view === 'work').filter(
      (advert) => view === 'all' || view === 'work' || advertActive(advert) === (view === 'open'),
    );
    if (!words.length) return sorted.map((advert) => this.rowOf(advert, []));
    const rows: AdvertRow[] = [];
    for (const advert of sorted) {
      const match = advertMatch(advert, words);
      if (match.advert || match.jobs.length) rows.push(this.rowOf(advert, match.jobs));
    }
    return rows;
  });

  /** The jobs a search found, or else those with the most work waiting, come first on the advert's card. */
  private rowOf(advert: AdvertGroup, matched: AdvertGroup['jobs']): AdvertRow {
    const lang = this.translationService.language();
    const jobs = (matched.length ? matched : advert.jobs)
      .map((job) => jobItemOf(job, lang))
      .sort((a, b) => workOf(b) - workOf(a) || b.candidates - a.candidates);
    const records = new Map(advert.jobs.map((job) => [job.id, job]));
    // One job over the limit is shown rather than a link that says so.
    const shown = jobs.length <= JOBS_SHOWN + 1 ? jobs : jobs.slice(0, JOBS_SHOWN);
    return {
      advert,
      matchedJobs: matched.length,
      more: shown.length < advert.jobs.length,
      jobs: shown.map((job) => ({
        id: job.id,
        name: this.jobName(job),
        referenceCode: job.referenceCode,
        people: countOf(this.translationService, job.candidates, 'applicant'),
        parts: stageParts(job, job.candidates),
        next: nextStep(job, this.access.mayEditJob(records.get(job.id))),
      })),
    };
  }

  private jobName(job: { titleAr: string; subtitle: string }): string {
    return (this.translationService.language() === 'ar' ? job.titleAr : job.subtitle) || job.subtitle || job.titleAr;
  }

  protected barLabel(parts: StagePart[]): string {
    return parts.map((part) => `${this.translationService.translate(PART_LABEL[part.key])}: ${this.num(part.count)}`).join(', ');
  }

  protected readonly emptyKey = computed(() => {
    if (this.dataService.loading()) return 'localHiring.adverts.loading';
    if (this.searchQuery().trim()) return 'localHiring.search.noResults';
    if (!this.adverts().length) return this.notOnTeam() ? 'team.notOnTeam' : 'localHiring.adverts.empty';
    return this.view() === 'work' ? 'localHiring.adverts.noWork' : 'localHiring.tabs.none';
  });

  setView(view: View) {
    this.view.set(view);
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

  /** What the advert's page opens on: a search that found jobs in it carries on there, and so does the work filter. */
  protected queryOf(row: AdvertRow): Record<string, string> | null {
    const queryParams: Record<string, string> = {};
    const q = row.matchedJobs ? this.searchQuery().trim() : '';
    if (q) queryParams['q'] = q;
    if (this.view() === 'work') queryParams['work'] = '1';
    return Object.keys(queryParams).length ? queryParams : null;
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

  protected dialOf(advert: AdvertGroup) {
    return dialLabel(advertDial(advert, this.today), this.translationService);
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
      rowText([
        [t('localHiring.overview.activeJobs'), this.dataService.localHiringJobs().length],
        [t('localHiring.overview.totalCandidates'), this.totals().total],
        [t('localHiring.table.toScreen'), this.totals().toScreen],
        [t('localHiring.table.toReview'), this.totals().toReview],
        [t('localHiring.table.sentBack'), this.totals().sentBack],
        [t('localHiring.kpi.decided'), this.totals().reviewed],
        ...this.found().map((part) => [t('home.kpi.ai'), part.label] as const),
      ]),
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
