import { Component, HostListener, inject, OnInit, OnDestroy, signal, computed, effect, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { dayLabel } from '../../utils/day';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { PagerComponent } from '../../components/pager/pager.component';
import { HrSyncComponent } from '../../components/hr-sync/hr-sync.component';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { WorkspaceHeaderService } from '../../services/workspace-header.service';
import { TalentDeskApiService } from '../../services/talentdesk-api.service';
import { errorDetailAsync } from '../../services/http-error';
import { extensionFor, saveBlob } from '../../services/file-save';
import { FileViewerComponent } from '../../components/file-viewer/file-viewer.component';
import type { Crumb } from '../../components/page-crumbs/page-crumbs.component';
import { UI } from '../../components/ui';
import { BandActionsDirective } from '../../layout/workspace-header/band-actions.directive';
import { BandTabsDirective } from '../../layout/workspace-header/band-tabs.directive';
import { countOf } from './advert-words';
import { timeLeft } from './adverts';
import { kuwaitToday } from '../../utils/day';
import { MatchSpreadComponent, peoplePerDot } from './match-spread.component';
import { StageBarsComponent } from './stage-bars.component';
import { TeamCellComponent } from '../../components/hiring-team/team-cell.component';
import { TeamEditorComponent, TeamTarget, toggleTarget } from '../../components/hiring-team/team-editor.component';
import { aboveSeats, applicantSeats, jobSeats } from '../../utils/team';
import { advertKeyOf } from '../../utils/advert-key';
import {
  RecruitmentDataService,
  AttachmentSlotStatus,
  LocalHiringApplicantRecord,
  LocalHiringJobRecord,
} from '../../services/recruitment-data.service';
import { advertSections } from '../../utils/advert-sections';
import { isInternalRow } from '../../utils/advert-sections';
import { jobScope } from '../../services/talk.service';
import {
  StatusInfo,
  verdictInfo,
  aiEvaluated,
  aiVerdictInfo,
  samePerson,
  screeningInfo,
} from '../../utils/status-info';
import { TalkState } from '../../components/talk/talk.state';
import { TalkContext, pageWords } from '../../components/talk/talk.models';
import {
  PAGE_TALK_IMPORTS,
  PageTalkHost,
  pageContext,
  rowText,
} from '../../components/talk/page-talk';
import { AccessService } from '../../services/access.service';
import { ViewOnlyTagComponent } from '../../components/view-only-tag.component';

export type { AttachmentSlotStatus };
export type JobApplicantItem = LocalHiringApplicantRecord;

/** A tab of the list: a screening step ("waiting" is to screen and sent back together) or everyone (null). */
type ListStage = 'waiting' | 'review' | 'done' | null;

/** How an applicant stands: what the list groups them by. */
type Standing = 'ok' | 'docs' | 'no' | 'unread';

const STANDINGS: Standing[] = ['ok', 'docs', 'no', 'unread'];

@Component({
  selector: 'app-local-hiring-job-page',
  standalone: true,
  imports: [
    ViewOnlyTagComponent, CommonModule, FormsModule, TranslatePipe, PagerComponent, HrSyncComponent, FileViewerComponent,
    BandActionsDirective, BandTabsDirective, MatchSpreadComponent, StageBarsComponent, ...UI, TeamCellComponent, TeamEditorComponent, ...PAGE_TALK_IMPORTS,
  ],
  providers: [TalkState],
  templateUrl: './local-hiring-job.page.html',
  styleUrl: './local-hiring-job.page.css',
})
export class LocalHiringJobPage extends PageTalkHost implements OnInit, OnDestroy {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private headerService = inject(WorkspaceHeaderService);
  private toastService = inject(ToastService);
  private dataService = inject(RecruitmentDataService);
  private api = inject(TalentDeskApiService);
  translationService = inject(TranslationService);

  jobId = '';
  campaignTitle = '';
  companyName = '';
  applicationPeriod = '';
  referenceCode = '';
  requirementTags: string[] = [];
  /** False when the job could not be loaded (deleted, or not this user's). */
  found = signal(true);
  hasUploadedAnnouncement = signal(false);
  /** The advert is the one the server builds from Oracle's vacancy details, not a file someone uploaded. */
  announcementGenerated = signal(false);
  /** The announcement in the file viewer: as uploaded, as the server's PDF, and (Word) as HTML. */
  announcementFileName = '';
  announcementMime = '';
  announcementFileUrl = '';
  announcementPdfUrl = '';
  announcementHtmlUrl = '';
  /** "There is no job details document", for a job without one (Oracle sends none for its vacancies). */
  isNoAnnouncementOpen = signal(false);
  readonly job = computed(() => this.dataService.getJobById(this.jobId));

  // ── The hiring team: the job's own team in its header, each applicant's in the table ──

  protected readonly access = inject(AccessService);
  /** Adds applicants to the job: not for someone who only views it. */
  protected readonly mayEdit = computed(() => this.access.mayEditJob(this.job()));
  protected readonly isAdmin = computed(() => !!this.dataService.hiringTeam()?.me.isAdmin);
  protected readonly teamTarget = signal<TeamTarget | null>(null);
  protected readonly jobTeamSeats = computed(() => jobSeats(this.dataService.hiringTeam(), this.job()));

  protected seatsOfApplicant(app: LocalHiringApplicantRecord) {
    return applicantSeats(this.dataService.hiringTeam(), this.job(), app.id);
  }

  protected openJobTeam(anchor: HTMLElement) {
    const job = this.job();
    if (!job) return;
    this.teamTarget.update((t) =>
      toggleTarget(t, {
        scope: 'job', scopeId: job.id, title: this.jobTitle(), subtitle: job.referenceCode,
        inherited: aboveSeats(this.dataService.hiringTeam(), job, 'job'),
        anchor,
      }),
    );
  }

  /** One applicant's own screeners and reviewers, with the job's team they follow or replace, role by role. */
  protected openApplicantTeam(app: LocalHiringApplicantRecord, anchor: HTMLElement) {
    this.teamTarget.update((t) =>
      toggleTarget(t, { scope: 'applicant', scopeId: app.id, title: app.name, subtitle: this.jobTitle(), inherited: this.jobTeamSeats(), anchor }),
    );
  }
  readonly jobFromHr = computed(() => this.job()?.source === 'hr');
  openMenuApplicantId = signal<string | null>(null);

  isAddApplicantModalOpen = signal(false);
  isAddingApplicant = signal(false);
  isApplicantDragging = signal(false);
  selectedApplicantFiles = signal<File[]>([]);

  /** The page of applicants the server sent (already filtered by the AI match chosen). */
  readonly applicants = computed<JobApplicantItem[]>(() => {
    return this.job()?.applicants ?? [];
  });

  /** The applicants header's menu (a Oracle vacancy's "Add an applicant by hand"). */
  readonly moreOpen = signal(false);

  /** Live: on each background reload the shown page of this job is read again. */
  private readonly live = effect(() => {
    if (this.dataService.tick() === 0) return;
    untracked(() => {
      if (this.jobId && this.found() && !this.isAddingApplicant()) void this.readPage();
    });
  });

  /** Counts over all the job's applicants, not the page shown. */
  private readonly stats = computed(() => this.job()?.applicantStats);
  readonly totalCount = computed(() => this.stats()?.total ?? this.applicants().length);
  readonly matchingCount = computed(() => this.stats()?.matching ?? 0);
  readonly needsReviewCount = computed(() => this.stats()?.review ?? 0);
  readonly notMatchingCount = computed(() => this.stats()?.notMatching ?? 0);
  readonly notEvaluatedCount = computed(() => this.stats()?.notEvaluated ?? 0);
  readonly toScreenCount = computed(() => this.stats()?.toScreen ?? 0);
  readonly toReviewCount = computed(() => this.stats()?.toReview ?? 0);
  /** Screening and review (applicants from Oracle): waiting for a verdict, and verdicts waiting for the viewer's review
   *  (their own verdicts left out by the server). */

  /** The email the person logged in sends under: their own verdicts wait for another person's review. */
  readonly me = signal<string | null>(null);

  /** What the page shows: the people, the job's details, or the insights. */
  protected readonly view = signal<'people' | 'job' | 'stats'>('people');

  protected show(view: 'people' | 'job' | 'stats') {
    this.view.set(view);
  }

  /** A chat brought back to a section shows the view it is on. */
  private readonly followFocus = effect(() => {
    const section = this.talk.context()?.section;
    if (section === 'jobPost') untracked(() => this.view.set('job'));
    else if (section === 'applicants') untracked(() => this.view.set('people'));
  });

  /** What the job asks for, by name. */
  protected readonly wanted = computed(() => {
    const ar = this.translationService.language() === 'ar';
    return (this.job()?.requirements ?? []).map((rule) => ({ label: (ar && rule.labelAr) || rule.label, value: (ar && rule.ruleAr) || rule.rule }));
  });

  /** The step the list shows (null: everyone). */
  readonly activeStage = signal<ListStage>(null);
  /** False until the list on screen is the step the page opens on: the first read is of everyone. */
  protected readonly settled = signal(false);
  readonly stageTabs = computed(() => {
    const t = this.translationService;
    t.language();
    const stats = this.stats();
    const tab = (key: ListStage, word: string, count: number) => ({ key, label: t.translate(`localHiringDetail.tabs.${word}`), count });
    const everyone = tab(null, 'everyone', stats?.total ?? this.applicants().length);
    if (!this.jobFromHr()) return [everyone];
    return [
      tab('waiting', 'screen', (stats?.toScreen ?? 0) + (stats?.sentBack ?? 0)),
      tab('review', 'review', stats?.toReview ?? 0),
      tab('done', 'done', stats?.reviewed ?? 0),
      everyone,
    ];
  });

  protected num(value: number): string {
    return this.translationService.translateNumbers(value);
  }

  /** How many people have each AI match percentage, over all the job's applicants (the server counts them). */
  protected readonly spread = computed(() => this.job()?.matchSpread ?? []);
  protected readonly perDot = computed(() => peoplePerDot(this.spread()));

  /** The requirements most often missed, each bar against the first. */
  protected readonly missed = computed(() => {
    const ar = this.translationService.language() === 'ar';
    const rows = this.job()?.missedRequirements ?? [];
    return rows.map((row) => ({ label: (ar && row.labelAr) || row.label, people: row.people, share: (row.people / (rows[0]?.people || 1)) * 100 }));
  });

  protected readonly stages = computed(() => ({
    toScreen: this.toScreenCount(),
    toReview: this.toReviewCount(),
    sentBack: this.stats()?.sentBack ?? 0,
    reviewed: this.stats()?.reviewed ?? 0,
  }));

  /** The AI's verdicts with their counts: one filters the list, clicked again it shows everyone. */
  protected readonly verdicts = computed(() => {
    const row = (status: JobApplicantItem['aiMatchStatus'], key: string, count: number, c: string) => ({
      status, c, count, hint: this.verdict(status).hint, label: this.translationService.translate(`home.kpi.${key}`, { n: this.num(count) }),
    });
    return [
      row('Matching', 'matching', this.matchingCount(), '1'),
      row('Matching pending documents', 'pending', this.needsReviewCount(), '2'),
      row('Not matching', 'notMatching', this.notMatchingCount(), '4'),
      row('Not evaluated', 'notEvaluated', this.notEvaluatedCount(), 'soft'),
    ].filter((v) => v.count || (v.status !== 'Not evaluated' && !this.noneEvaluated()));
  });

  /** The step with people waiting for you: on a narrow screen, the band's button opens the first of them. */
  protected readonly next = computed(() => {
    const step = (stage: ListStage, key: string, count: number) => ({
      stage, label: this.translationService.translate(`localHiringDetail.next.${key}${count === 1 ? 'One' : ''}`, { n: this.num(count) }),
    });
    const waiting = this.toScreenCount() + (this.stats()?.sentBack ?? 0);
    if (waiting) return step('waiting', 'screen', waiting);
    if (this.toReviewCount()) return step('review', 'review', this.toReviewCount());
    return null;
  });
  protected readonly starting = signal(false);

  protected async startNext() {
    const step = this.next();
    if (!step || this.starting()) return;
    this.starting.set(true);
    this.activeStage.set(step.stage);
    this.activeMatchFilter.set(null);
    this.searchQuery.set('');
    this.currentPage.set(1);
    try {
      const first = (await this.readPage())?.applicants[0];
      if (first) this.openApplicant(first.id);
    } finally {
      this.starting.set(false);
    }
  }

  private standingOf(app: JobApplicantItem): Standing {
    switch (app.aiMatchStatus) {
      case 'Matching': return this.documentsToCheck(app).length ? 'docs' : 'ok';
      case 'Matching pending documents': return 'docs';
      case 'Not matching': return 'no';
      default: return 'unread';
    }
  }

  /** The documents a person has to look at, by the same rule as the applicant's page: missing, in conflict, or not
   *  yet found in order. */
  private documentsToCheck(app: JobApplicantItem): { name: string; missing: boolean }[] {
    const job = this.job();
    if (!job) return [];
    const ar = this.translationService.language() === 'ar';
    const checked = new Set(Object.keys(app.extractedDocsData || {}));
    return advertSections(job.requirements || [], job.requiredDocuments || [], app.requirements || [], app.attachments || [], checked)
      .documents.filter((d) => d.tone === 'bad' || d.tone === 'check')
      .map((d) => ({ name: (ar && d.doc.titleAr) || d.doc.title, missing: d.state === 'missing' }));
  }

  private requirementsMissed(app: JobApplicantItem): string[] {
    const ar = this.translationService.language() === 'ar';
    return (app.requirements || [])
      .filter((r) => !r.passed && r.severity !== 'warning' && !isInternalRow(r))
      .map((r) => (ar && r.labelAr) || r.label);
  }

  /** The line beside a name: only what stands out. */
  private whyOf(app: JobApplicantItem): string {
    const standing = this.standingOf(app);
    const t = this.translationService;
    if (standing === 'no') return this.requirementsMissed(app).join(' · ');
    if (standing !== 'docs') return '';
    const names = this.documentsToCheck(app).map((d) => d.name);
    return names.length > 2 ? t.translate('localHiringDetail.why.documents', { n: this.num(names.length) }) : names.join(' · ');
  }

  private tagOf(app: JobApplicantItem): { text: string; tone: string } | null {
    const stage = app.reviewState?.stage;
    if (stage === 'sentBack') return { text: this.translationService.translate('home.tasks.sentBack'), tone: 'wait' };
    if (this.status(app).label && stage === 'review' && app.reviewState?.verdict) {
      const verdict = verdictInfo(app.reviewState.verdict, this.translationService.language());
      return { text: verdict.label, tone: verdict.tone };
    }
    if (stage === 'done') return { text: this.status(app).label, tone: this.status(app).tone };
    return null;
  }

  /** The page's applicants under how they stand, the best match first in each. */
  protected readonly groups = computed(() => {
    this.translationService.language();
    const rows = this.pagedApplicants();
    return STANDINGS.map((key) => ({
      key,
      title: this.translationService.translate(`localHiringDetail.standing.${key}`),
      people: rows
        .filter((app) => this.standingOf(app) === key)
        .sort((a, b) => b.aiMatchPercent - a.aiMatchPercent)
        .map((app) => ({ app, why: this.whyOf(app), tag: this.tagOf(app), standing: key })),
    })).filter((group) => group.people.length);
  });

  /** The applicant the side panel shows: the one picked, else the first listed. */
  private readonly pickedId = signal<string | null>(null);
  protected readonly picked = computed(() => {
    const listed = this.groups().flatMap((g) => g.people);
    return (listed.find((p) => p.app.id === this.pickedId()) ?? listed.at(0))?.app ?? null;
  });

  /** On a wide screen a row shows the applicant beside the list; on a narrow one it opens them. */
  protected pickRow(app: JobApplicantItem) {
    if (window.matchMedia('(max-width: 1099.98px)').matches) this.openApplicant(app.id);
    else this.pickedId.set(app.id);
  }

  /** The panel's summary of the applicant picked: the match, where it places them, and what to check. */
  protected readonly peek = computed(() => {
    const app = this.picked();
    if (!app) return null;
    const t = this.translationService;
    const standing = this.standingOf(app);
    const evaluated = aiEvaluated(app.aiMatchStatus);
    const spread = this.spread();
    const people = spread.reduce((sum, p) => sum + p.people, 0);
    const place = spread.filter((p) => p.percent > app.aiMatchPercent).reduce((sum, p) => sum + p.people, 0) + 1;
    const documents = this.documentsToCheck(app)
      .map((d) => `${d.name}: ${t.translate(d.missing ? 'localHiringDetail.peek.missing' : 'localHiringDetail.peek.review')}`);
    const missed = this.requirementsMissed(app);
    const notes = [...missed.map((label) => t.translate('localHiringDetail.peek.missed', { label })), ...documents];
    if (!notes.length && standing === 'ok') notes.push(t.translate('localHiringDetail.peek.allMet'), t.translate('localHiringDetail.peek.allDocuments'));
    return {
      app,
      standing,
      evaluated,
      match: evaluated ? this.num(app.aiMatchPercent) : '–',
      place: evaluated && people > 1
        ? place === 1
          ? t.translate('localHiringDetail.peek.best', { total: this.num(people) })
          : t.translate('localHiringDetail.peek.place', { n: this.num(place), total: this.num(people) })
        : '',
      dots: evaluated ? spread.map((p) => p.percent) : [],
      title: t.translate(`localHiringDetail.standing.${standing}`),
      notes,
      action: t.translate(this.stepKey(app)),
    };
  });

  /** What opening an applicant is for, for this person. */
  protected stepKey(app: JobApplicantItem): string {
    const stage = app.source === 'hr' ? app.reviewState?.stage ?? 'screening' : null;
    if (this.access.mayEditJob(this.job(), app.id)) {
      if (stage === 'screening' || stage === 'sentBack') return 'localHiringDetail.do.screen';
      if (stage === 'review' && !this.status(app).mine) return 'localHiringDetail.do.review';
    }
    return 'localHiringDetail.do.open';
  }

  protected readonly emptyKey = computed(() => {
    const some = this.totalCount() > 0;
    if (some && this.searchQuery().trim()) return 'localHiring.search.noResults';
    if (some && this.activeStage()) return 'localHiringDetail.empty.stage';
    if (some && this.activeMatchFilter()) return 'localHiringDetail.empty.match';
    return this.jobFromHr() ? 'localHiringDetail.empty.hr' : 'localHiringDetail.empty.local';
  });

  /** Every applicant is "Not evaluated" (the job lists no requirements): one notice stands in for the AI match cards. */
  readonly noneEvaluated = computed(() => this.totalCount() > 0 && this.notEvaluatedCount() >= this.totalCount());

  activeMatchFilter = signal<JobApplicantItem['aiMatchStatus'] | null>(null);
  /** The search the server applies to every page (name, applicant number, assignment/person ID, civil ID). */
  searchQuery = signal('');
  private searchTimer: ReturnType<typeof setTimeout> | null = null;
  currentPage = signal(1);
  readonly pageSize = 50;
  isAnnouncementModalOpen = signal(false);

  /** The applicants the table pages through: all of them, or those of the AI match chosen (counted by the server). */
  readonly filteredTotal = computed(() => this.job()?.applicantsTotal ?? this.applicants().length);
  readonly filteredApplicants = computed(() => this.applicants());

  readonly totalPages = computed(() => Math.max(1, Math.ceil(this.filteredTotal() / this.pageSize)));

  /** The server sends one page at a time. */
  readonly pagedApplicants = computed(() => this.applicants());

  /** Reads the page shown, with the filter chosen, from the server. */
  private readPage() {
    return this.dataService.loadJobDetail(this.jobId, true, {
      page: this.currentPage(),
      size: this.pageSize,
      match: this.activeMatchFilter() ?? undefined,
      stage: this.activeStage() ?? undefined,
      q: this.searchQuery().trim() || undefined,
    });
  }

  /** Shows one screening step (or all), from the first page. */
  setStage(stage: ListStage) {
    this.view.set('people');
    this.activeStage.set(stage);
    this.currentPage.set(1);
    void this.readPage();
  }

  /** Searches from the first page once typing pauses, so each key press does not ask the server. */
  onSearchChange(value: string) {
    this.searchQuery.set(value ?? '');
    this.currentPage.set(1);
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => {
      this.searchTimer = null;
      void this.readPage();
    }, 300);
  }

  async ngOnInit() {
    // The lists' "Screen 12" and "Review 3" open the job on that step (?stage=).
    const asked = this.route.snapshot.queryParamMap.get('stage');
    if (asked === 'screening' || asked === 'sentBack') this.activeStage.set('waiting');
    else if (asked === 'review' || asked === 'done') this.activeStage.set(asked);
    this.jobId = this.route.snapshot.paramMap.get('id') || '';
    // Ask Gemini about this job post: the backend reads it and its applicants itself (page_talk.py).
    this.talk.openPage(jobScope(this.jobId), 'job', pageWords('job'));
    void firstValueFrom(this.api.getHrStatus())
      .then((status) => {
        this.me.set((status.oracleUser || '').trim() || null);
      })
      .catch(() => undefined);
    let job = await this.readPage();
    // With no step asked for, a vacancy from Oracle opens on the people waiting for a verdict.
    if (job && !asked && job.source === 'hr') {
      const stats = job.applicantStats;
      const first: ListStage = (stats?.toScreen ?? 0) + (stats?.sentBack ?? 0) ? 'waiting' : stats?.toReview ? 'review' : null;
      if (first) {
        this.activeStage.set(first);
        job = await this.readPage();
      }
    }
    this.settled.set(true);
    if (!job) {
      this.found.set(false);
      this.headerService.setOverride({
        title: this.translationService.language() === 'ar' ? 'الوظيفة غير موجودة' : 'Job not found',
        subtitle: this.translationService.language() === 'ar' ? 'ربما حُذفت هذه الوظيفة.' : 'This job post could not be found; it may have been deleted.',
        crumbs: this.crumbs(),
      });
      return;
    }
    {
      const isAr = this.translationService.language() === 'ar';
      this.campaignTitle = isAr ? (job.campaignTitleAr || job.titleAr || job.campaignTitle) : job.campaignTitle;
      this.companyName = isAr ? (job.companyNameAr || job.companyName) : job.companyName;
      this.applicationPeriod = isAr ? (job.applicationPeriodAr || job.applicationPeriod) : job.applicationPeriod;
      this.referenceCode = job.referenceCode;
      this.requirementTags = isAr ? (job.requirementTagsAr || job.requirementTags) : job.requirementTags;
      // A Oracle vacancy has no advert file of its own: the server builds one (a PDF) from the vacancy's details.
      const generated = !job.announcementImageUri && Boolean(job.announcementGenerated);
      this.hasUploadedAnnouncement.set(Boolean(job.announcementImageUri) || generated);
      this.announcementGenerated.set(generated);

      if (job.announcementImageUri || generated) {
        const imageUrl = this.api.getJobAnnouncementImageUrl(this.jobId);
        const ext = generated
          ? 'pdf'
          : ((job.announcementImageUri || '').match(/\.([a-z0-9]{1,5})$/i)?.[1] || extensionFor(job.announcementMimeType || '')).toLowerCase();
        const base = (job.referenceCode || job.campaignTitle || 'announcement').replace(/[\\/:*?"<>|]+/g, '-').trim();
        this.announcementFileName = `${base}.${ext}`;
        this.announcementMime = generated ? 'application/pdf' : job.announcementMimeType || '';
        this.announcementFileUrl = `${imageUrl}?as_image=false`;
        this.announcementPdfUrl = `${imageUrl}?as_pdf=true`;
        this.announcementHtmlUrl = this.api.getJobAnnouncementPreviewHtmlUrl(this.jobId);
      }
    }
  }

  /** The header: the job's title under its advert, its applicants and when it closes. */
  private readonly header = effect(() => {
    const job = this.job();
    if (!job || !this.found()) return;
    const t = this.translationService;
    const lang = t.language();
    const people = countOf(t, this.totalCount(), 'applicant');
    const left = timeLeft(job.opensOn, job.closesOn, kuwaitToday());
    const day = dayLabel(job.closesOn, lang);
    const closing = !day
      ? this.jobSubline()
      : left
        ? t.translate(left.days === 0 ? 'localHiringDetail.closesToday' : left.days === 1 ? 'localHiringDetail.closesTomorrow' : 'localHiringDetail.closesIn', { day, n: this.num(left.days) })
        : t.translate('localHiringDetail.closedOn', { day });
    const override = { crumbs: this.crumbs(), title: this.jobTitle(), subtitle: [people, closing].filter(Boolean).join('. ') };
    untracked(() => this.headerService.setOverride(override));
  });

  /** Local Hiring › the job's advert › the job, above the page. */
  readonly crumbs = computed<Crumb[]>(() => {
    const job = this.job();
    const ar = this.translationService.language() === 'ar';
    const local = { label: this.translationService.translate('workspace.tabs.localHiring'), link: ['/local-hiring'] };
    if (!job) return [local];
    const advert = ((ar ? job.campaignTitleAr || job.campaignTitle : job.campaignTitle || job.campaignTitleAr) || '').trim();
    return [
      local,
      { label: advert || job.referenceCode, link: ['/local-hiring', 'advert', advertKeyOf(job)] },
    ];
  });

  /** The header's title: the job's own (the advert is in the crumbs above). */
  readonly jobTitle = computed(() => {
    const job = this.job();
    if (!job) return '';
    const ar = this.translationService.language() === 'ar';
    return ((ar ? job.titleAr || job.subtitle : job.subtitle || job.titleAr) || job.campaignTitle || job.referenceCode || '').trim();
  });

  /** Under it: the department and the company. */
  readonly jobSubline = computed(() => {
    const job = this.job();
    if (!job) return '';
    const ar = this.translationService.language() === 'ar';
    return [job.department, ar ? job.companyNameAr || job.companyName : job.companyName].filter(Boolean).join(' · ');
  });

  /** The job's details by name, those it has only: the period, the Oracle job, grade, candidate type, discipline,
   *  nationality and the reference (a job saved before syncs kept them by name shows its tags instead). */
  readonly jobFacts = computed(() => {
    const job = this.job();
    if (!job) return [] as { label: string; value: string }[];
    const lang = this.translationService.language();
    const ar = lang === 'ar';
    const facts = job.facts || null;
    const period = job.opensOn && job.closesOn
      ? `${dayLabel(job.opensOn, lang)} – ${dayLabel(job.closesOn, lang)}`
      : (ar ? job.applicationPeriodAr || job.applicationPeriod : job.applicationPeriod) || '';
    const rows: [string, string, string | null | undefined][] = [
      ['Application period', 'فترة التقديم', period],
      ['Job in Oracle', 'الوظيفة في Oracle', job.oracleJobTitle],
      ['Grade', 'الدرجة', facts?.grade],
      ['Candidate type', 'نوع المرشح', ar ? facts?.candidateTypeAr || facts?.candidateType : facts?.candidateType],
      ['Discipline', 'التخصص', facts?.discipline],
      ['Nationality', 'الجنسية', facts?.nationality],
    ];
    if (!facts) {
      const tags = (ar ? job.requirementTagsAr || job.requirementTags : job.requirementTags) || [];
      rows.push(['Requirements', 'المتطلبات', tags.join(' · ')]);
    }
    rows.push(['Reference', 'الرقم المرجعي', job.referenceCode]);
    return rows
      .filter(([, , value]) => String(value || '').trim())
      .map(([en, arLabel, value]) => ({ label: ar ? arLabel : en, value: String(value).trim() }));
  });

  /** A value in the page's language: its Arabic when the page is in Arabic and there is one. */
  pick(value: string | null | undefined, valueAr?: string | null): string {
    return (this.translationService.language() === 'ar' && valueAr ? valueAr : value) || '';
  }

  /** The day of the application as the page's language writes it (Oracle's date; the stored text otherwise). */
  appliedLabel(app: JobApplicantItem): string {
    return dayLabel(app.appliedOn, this.translationService.language()) || app.appliedAt || '';
  }

  ngOnDestroy() {
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.headerService.clearOverride();
  }

  @HostListener('document:click')
  closeApplicantMenu() {
    this.openMenuApplicantId.set(null);
    this.moreOpen.set(false);
  }

  onApplicantMenu(event: Event, applicantId: string) {
    event.stopPropagation();
    this.openMenuApplicantId.update((cur) => (cur === applicantId ? null : applicantId));
  }

  async onDeleteApplicant(event: Event, app: JobApplicantItem) {
    event.stopPropagation();
    this.openMenuApplicantId.set(null);
    try {
      await this.dataService.deleteJobApplicant(this.jobId, app.id);
      void this.readPage(); // the counts and the page change
      this.toastService.show(
        this.translationService.language() === 'ar'
          ? `تم حذف المتقدم ${app.name}`
          : `Deleted applicant "${app.name}"`,
        'success'
      );
    } catch {
      this.toastService.show(
        this.translationService.language() === 'ar' ? 'تعذر حذف المتقدم' : 'Failed to delete applicant',
        'error'
      );
    }
  }

  /** Where screening and review stand (or, for an applicant added in the app, that it is not in Oracle). */
  status(app: JobApplicantItem) {
    return screeningInfo(app, this.translationService.language(), this.me());
  }

  /** The line under the status: this app's last request that Oracle did not take, else who did the latest step. */
  statusLine(app: JobApplicantItem): { text: string; bad: boolean } | null {
    const ar = this.translationService.language() === 'ar';
    const info = this.status(app);
    if (info.problem) return { text: info.problem.label, bad: true };
    const s = app.reviewState;
    if (!s) return null;
    const who = (by: string | null | undefined) => {
      const name = (by || '').trim();
      if (!name) return '';
      return samePerson(this.me(), name) ? (ar ? 'أنت' : 'you') : name.split('@')[0];
    };
    if (s.stage === 'review') {
      if (info.mine) return { text: ar ? 'قرارك، يراجعه شخص آخر' : 'Your verdict, another person reviews it', bad: false };
      const by = who(s.screening?.by || s.screenedBy);
      return by ? { text: ar ? `أرسله ${by}` : `Sent by ${by}`, bad: false } : null;
    }
    // Oracle's reason for an Unsuitable decided in Oracle itself, as Oracle's list writes it.
    const reason = (s.reason || '').trim() ? ` · ${(s.reason || '').trim()}` : '';
    if (s.stage === 'sentBack' || (s.stage === 'done' && s.review)) {
      const by = who(s.review?.by);
      if (by) return { text: s.stage === 'sentBack' ? (ar ? `أعاده ${by}` : `Sent back by ${by}`) : (ar ? `اعتمده ${by}` : `Approved by ${by}`) + reason, bad: false };
      if (s.stage === 'done' && s.review?.inOracle) return { text: (ar ? 'اعتُمد في Oracle' : 'Approved in Oracle') + reason, bad: false };
    }
    return reason ? { text: reason.slice(3), bad: false } : null;
  }

  /** The AI's verdict, with what it means. */
  verdict(status: JobApplicantItem['aiMatchStatus'] | string): StatusInfo {
    return aiVerdictInfo(status, this.translationService.language());
  }

  readonly aiEvaluated = aiEvaluated;

  toggleMatchFilter(status: JobApplicantItem['aiMatchStatus']) {
    this.view.set('people');
    this.activeStage.set(null);
    this.activeMatchFilter.update(current => (current === status ? null : status));
    this.currentPage.set(1);
    void this.readPage();
  }

  goToPage(page: number) {
    if (page < 1 || page > this.totalPages()) return;
    this.currentPage.set(page);
    void this.readPage();
  }

  /** The announcement in the file viewer; a job without one says so. */
  openAnnouncementModal() {
    if (this.hasUploadedAnnouncement()) this.isAnnouncementModalOpen.set(true);
    else this.isNoAnnouncementOpen.set(true);
  }

  closeAnnouncementModal() {
    this.isAnnouncementModalOpen.set(false);
  }

  @HostListener('document:keydown.escape')
  closeNoAnnouncement() {
    this.isNoAnnouncementOpen.set(false);
  }

  /** Download on the card: the announcement file; a job without one says so. */
  onDownloadAnnouncement() {
    if (this.hasUploadedAnnouncement()) void this.downloadAnnouncement();
    else this.isNoAnnouncementOpen.set(true);
  }

  openApplicant(applicantId: string) {
    this.router.navigate(['/local-hiring', this.jobId, 'applicant', applicantId]);
  }

  openAddApplicantModal() {
    this.selectedApplicantFiles.set([]);
    this.isAddApplicantModalOpen.set(true);
  }

  closeAddApplicantModal() {
    if (this.isAddingApplicant()) return;
    this.selectedApplicantFiles.set([]);
    this.isAddApplicantModalOpen.set(false);
  }

  onApplicantDragOver(evt: DragEvent) {
    evt.preventDefault();
    this.isApplicantDragging.set(true);
  }

  onApplicantDragLeave(evt: DragEvent) {
    evt.preventDefault();
    this.isApplicantDragging.set(false);
  }

  onApplicantDrop(evt: DragEvent) {
    evt.preventDefault();
    this.isApplicantDragging.set(false);
    const files = Array.from(evt.dataTransfer?.files || []);
    if (files.length) {
      this.selectedApplicantFiles.update((prev) => [...prev, ...files]);
    }
  }

  onApplicantFilesSelected(evt: Event) {
    const input = evt.target as HTMLInputElement;
    const files = Array.from(input.files || []);
    input.value = '';
    if (files.length) {
      this.selectedApplicantFiles.update((prev) => [...prev, ...files]);
    }
  }

  removeApplicantFile(idx: number) {
    this.selectedApplicantFiles.update((prev) => prev.filter((_, i) => i !== idx));
  }

  async submitNewApplicant() {
    const files = this.selectedApplicantFiles();
    if (files.length === 0 || this.isAddingApplicant()) return;
    this.isAddingApplicant.set(true);
    try {
      const created = await this.dataService.createJobApplicantFromFiles(this.jobId, files);
      this.selectedApplicantFiles.set([]);
      this.isAddApplicantModalOpen.set(false);
      if (created) {
        this.toastService.show(
          this.translationService.language() === 'ar'
            ? `تم استخراج بيانات المتقدم ${created.name}`
            : `Extracted & added applicant "${created.name}"`,
          'success'
        );
        this.openApplicant(created.id);
      }
    } catch {
      this.toastService.show(
        this.translationService.language() === 'ar' ? 'تعذر استخراج بيانات المتقدم' : 'Failed to extract applicant files',
        'error'
      );
    } finally {
      this.isAddingApplicant.set(false);
    }
  }

  /** Saves the job's announcement file, as it was uploaded, straight to the browser's downloads. */
  async downloadAnnouncement() {
    try {
      const blob = await firstValueFrom(this.api.fetchBlob(this.announcementFileUrl));
      const name = this.announcementFileName.endsWith('.bin')
        ? this.announcementFileName.replace(/\.bin$/, `.${extensionFor(blob.type)}`)
        : this.announcementFileName;
      saveBlob(blob, name);
    } catch (err) {
      this.toastService.show(
        (await errorDetailAsync(err)) || (this.translationService.language() === 'ar' ? 'تعذر تنزيل الإعلان' : 'Could not download the announcement'),
        'error',
      );
    }
  }

  // ── Ask Gemini ──

  /** The job post card: the campaign, its period and its requirements. */
  protected jobPostContext(): TalkContext {
    const job = this.dataService.getJobById(this.jobId);
    const ar = this.translationService.language() === 'ar';
    const rules = (job?.requirements ?? []).map(
      (rule) => `- ${(ar && rule.labelAr) || rule.label}: ${(ar && rule.ruleAr) || rule.rule}${rule.required ? '' : ' (optional)'}`,
    );
    const documents = (job?.requiredDocuments ?? []).map(
      (doc) => `- ${(ar && doc.titleAr) || doc.title}${doc.required ? '' : ' (optional)'}`,
    );
    const text = [
      rowText([
        ['Campaign', this.campaignTitle],
        ['Company', this.companyName],
        ['Application period', this.applicationPeriod],
        ['Reference', this.referenceCode],
        ['Requirements', this.requirementTags.join(', ')],
      ]),
      rules.length ? `Requirements:\n${rules.join('\n')}` : '',
      documents.length ? `Required documents:\n${documents.join('\n')}` : '',
    ]
      .filter(Boolean)
      .join('\n\n');
    return pageContext('jobPost', this.campaignTitle, text, 'jobPost');
  }

  /** The applicants' page as the table shows it, with its filter: what Ask Gemini at its top asks about (the
   *  backend reads the job's other applicants itself). */
  protected readonly applicantsContext = computed(() =>
    pageContext(
      'applicants',
      this.translationService.translate('localHiringDetail.applicants.title'),
      this.filteredApplicants().map((app) => this.applicantText(app)).join('\n\n'),
      'job',
    ),
  );

  protected applicantContext(app: JobApplicantItem): TalkContext {
    const label = `${this.translationService.translate('localHiringDetail.table.applicant')}: ${app.name}`;
    return pageContext('applicants', label, this.applicantText(app), 'applicantRow', app.id);
  }

  protected talkContexts(): TalkContext[] {
    return [
      this.jobPostContext(),
      this.applicantsContext(),
      ...this.applicants().map((app) => this.applicantContext(app)),
    ];
  }

  /** An applicant's row as the table shows it. */
  private applicantText(app: JobApplicantItem): string {
    const t = (key: string) => this.translationService.translate(key);
    return rowText([
      [t('localHiringDetail.table.applicant'), app.name],
      [t('localHiringDetail.table.civilId'), app.civilId],
      [t('localHiringDetail.table.specialization'), app.specialization],
      ['Institution', app.institution],
      ['GPA', app.gpa],
      [t('localHiringDetail.table.applied'), app.appliedAt],
      [t('localHiringDetail.table.oracleSync'), [this.status(app).label, this.statusLine(app)?.text].filter(Boolean).join(' · ')],
      [
        t('localHiringDetail.table.attachments'),
        `${app.attachedCount} / ${app.totalAttachments}: ${app.intactCount} intact, ${app.reviewCount} need a check, ${app.missingCount} missing`,
      ],
      [
        t('localHiringDetail.table.aiMatch'),
        aiEvaluated(app.aiMatchStatus) ? `${app.aiMatchPercent}% · ${this.verdict(app.aiMatchStatus).label}` : this.verdict(app.aiMatchStatus).label,
      ],
    ]);
  }
}
