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
import { Crumb, PageCrumbsComponent } from '../../components/page-crumbs/page-crumbs.component';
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
import { jobScope } from '../../services/talk.service';
import {
  StageTab,
  ScreeningStatus,
  StatusInfo,
  StatusTone,
  aiEvaluated,
  aiVerdictInfo,
  aiVerdictShort,
  samePerson,
  screeningInfo,
  stageTabInfo,
  toneBadgeClass,
} from '../../utils/status-info';
import { TalkState } from '../../components/talk/talk.state';
import { TalkContext, pageWords } from '../../components/talk/talk.models';
import {
  PAGE_TALK_IMPORTS,
  PAGE_TALK_STYLES,
  PageTalkHost,
  pageContext,
  rowText,
} from '../../components/talk/page-talk';
import { AccessService } from '../../services/access.service';
import { ViewOnlyTagComponent } from '../../components/view-only-tag.component';

export type { AttachmentSlotStatus };
export type JobApplicantItem = LocalHiringApplicantRecord;

@Component({
  selector: 'app-local-hiring-job-page',
  standalone: true,
  imports: [
    ViewOnlyTagComponent, CommonModule, FormsModule, TranslatePipe, PagerComponent, HrSyncComponent, FileViewerComponent, PageCrumbsComponent,
    TeamCellComponent, TeamEditorComponent, ...PAGE_TALK_IMPORTS,
  ],
  providers: [TalkState],
  templateUrl: './local-hiring-job.page.html',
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

    .surface-card {
      background: var(--bg-card);
      border: 1px solid var(--border-card);
    }

    /* A status badge's card: the Sync from Oracle preview's frame (hr-sync.component.ts), narrower, scrolling inside
       with the scroll bar hidden. */
    .row-card {
      position: fixed;
      z-index: 80;
      display: flex;
      flex-direction: column;
      gap: 8px;
      width: 248px;
      max-height: 184px;
      overflow-y: auto;
      overscroll-behavior: contain;
      scrollbar-width: none;
      padding: 12px 14px;
      border-radius: 12px;
      border: 1px solid var(--border-card);
      background: var(--bg-card);
      box-shadow: 0 10px 30px rgba(0, 0, 0, 0.35);
      text-align: start;
      animation: row-card-in 0.15s ease;
    }
    .row-card::-webkit-scrollbar {
      display: none;
    }
    .row-card.is-above {
      transform: translateY(-100%);
    }
    :host-context(.light) .row-card {
      box-shadow: 0 10px 30px rgba(15, 23, 42, 0.12);
    }
    @keyframes row-card-in {
      from { opacity: 0; }
      to { opacity: 1; }
    }
    .sc-head {
      display: flex;
      align-items: center;
      gap: 7px;
    }
    .sc-dot {
      flex-shrink: 0;
      width: 7px;
      height: 7px;
      border-radius: 999px;
      background: var(--text-muted);
    }
    .sc-dot[data-tone='good'] { background: #34d399; }
    .sc-dot[data-tone='wait'] { background: #fbbf24; }
    .sc-dot[data-tone='bad'] { background: #fb7185; }
    .sc-dot[data-tone='info'] { background: #38bdf8; }
    .sc-title {
      font-size: 12px;
      font-weight: 600;
      color: var(--text-primary);
    }
    .sc-lines {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .sc-main {
      font-size: 12px;
      font-weight: 500;
      color: var(--text-secondary);
    }
    .sc-sub {
      font-size: 11px;
      line-height: 1.45;
      color: var(--text-secondary);
    }
    .sc-bad .sc-main {
      color: #fb7185;
    }
    :host-context(.light) .sc-bad .sc-main {
      color: #be123c;
    }
    .sc-hint {
      font-size: 11px;
      line-height: 1.45;
      color: var(--text-muted);
    }
    .sc-hint.sc-divided {
      padding-top: 8px;
      border-top: 1px solid var(--border-divider);
    }

    /* AI match in the applicants table: the percentage over a short verdict, in the verdict's colour. */
    .ai-cell {
      display: inline-flex;
      flex-direction: column;
      gap: 2px;
      line-height: 1.2;
      color: var(--text-muted);
    }
    .ai-cell[data-tone='good'] { color: #34d399; }
    .ai-cell[data-tone='wait'] { color: #fbbf24; }
    .ai-cell[data-tone='bad'] { color: #fb7185; }
    :host-context(.light) .ai-cell[data-tone='good'] { color: #047857; }
    :host-context(.light) .ai-cell[data-tone='wait'] { color: #b45309; }
    :host-context(.light) .ai-cell[data-tone='bad'] { color: #be123c; }
    .ai-pct {
      font-size: 13px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }
    .ai-word {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-size: 10.5px;
      font-weight: 500;
      white-space: nowrap;
    }
    .ai-dot {
      width: 6px;
      height: 6px;
      border-radius: 999px;
      background: currentColor;
      flex-shrink: 0;
    }

    .kv-row {
      border-bottom: 1px solid var(--border-divider);
    }

    /* The job's header: its title, open or closed, and its details as labelled tiles. */
    .job-head {
      background: linear-gradient(135deg, rgba(13, 126, 204, 0.08) 0%, var(--bg-card) 55%);
      border: 1px solid var(--border-card);
    }
    .job-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      width: 44px;
      height: 44px;
      border-radius: 12px;
      background: rgba(14, 165, 233, 0.12);
      color: #38bdf8;
    }
    .job-icon svg {
      width: 22px;
      height: 22px;
    }
    :host-context(.light) .job-icon {
      color: #0284c7;
    }
    .state-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 2px 10px;
      border-radius: 999px;
      border: 1px solid var(--border-card);
      font-size: 11px;
      font-weight: 500;
      color: var(--text-muted);
    }
    .state-pill[data-state='open'] {
      border-color: rgba(16, 185, 129, 0.3);
      background: rgba(16, 185, 129, 0.1);
      color: #34d399;
    }
    :host-context(.light) .state-pill[data-state='open'] {
      color: #047857;
    }
    .state-dot {
      width: 6px;
      height: 6px;
      border-radius: 999px;
      background: currentColor;
    }
    .job-facts {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
      gap: 10px;
    }
    .job-facts .fact {
      min-width: 0;
      padding: 10px 12px;
      border-radius: 10px;
      border: 1px solid var(--border-card);
      background: rgba(255, 255, 255, 0.025);
    }
    :host-context(.light) .job-facts .fact {
      background: #ffffff;
    }
    .job-facts dt {
      font-size: 10.5px;
      color: var(--text-muted);
    }
    .job-facts dd {
      margin-top: 2px;
      font-size: 12.5px;
      font-weight: 500;
      line-height: 1.35;
      overflow-wrap: anywhere;
      color: var(--text-primary);
    }

    .more-button {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 32px;
      height: 32px;
      border-radius: 8px;
      color: var(--text-secondary);
      background: var(--bg-card);
      border: 1px solid var(--border-card);
      cursor: pointer;
      transition: all 0.15s ease;
    }

    .more-button:hover,
    .more-button[aria-expanded='true'] {
      color: var(--text-primary);
      border-color: #0d7ecc;
    }

    .more-menu {
      background: var(--bg-card);
      border: 1px solid var(--border-card);
      box-shadow: 0 10px 28px rgba(0, 0, 0, 0.28);
    }

    .more-item {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 2px;
      width: 100%;
      padding: 8px 10px;
      border-radius: 6px;
      text-align: start;
      cursor: pointer;
      transition: background-color 0.15s ease;
    }

    .more-item:hover {
      background: var(--table-row-hover);
    }

    .kpi-card-green {
      background: linear-gradient(135deg, rgba(16, 185, 129, 0.1) 0%, var(--bg-card) 70%);
      border: 1px solid rgba(16, 185, 129, 0.25);
    }

    .kpi-card-amber {
      background: linear-gradient(135deg, rgba(245, 158, 11, 0.1) 0%, var(--bg-card) 70%);
      border: 1px solid rgba(245, 158, 11, 0.25);
    }

    .kpi-card-red {
      background: linear-gradient(135deg, rgba(239, 68, 68, 0.1) 0%, var(--bg-card) 70%);
      border: 1px solid rgba(239, 68, 68, 0.25);
    }

    .kpi-card-active-green {
      border-color: #22c55e !important;
      box-shadow: 0 0 0 1px rgba(34, 197, 94, 0.45), 0 0 20px rgba(34, 197, 94, 0.16);
    }

    .kpi-card-active-amber {
      border-color: #f5b041 !important;
      box-shadow: 0 0 0 1px rgba(245, 176, 65, 0.5), 0 0 20px rgba(245, 176, 65, 0.18);
    }

    .kpi-card-active-red {
      border-color: #ef4444 !important;
      box-shadow: 0 0 0 1px rgba(239, 68, 68, 0.45), 0 0 20px rgba(239, 68, 68, 0.16);
    }

    .kpi-card-info {
      background: linear-gradient(135deg, rgba(56, 189, 248, 0.12) 0%, var(--bg-card) 75%);
      border: 1px solid rgba(56, 189, 248, 0.35);
    }

    .kpi-info-icon {
      color: #38bdf8;
      background: rgba(56, 189, 248, 0.14);
    }

    .applicants-thead {
      background: var(--bg-table-header);
      border-bottom: 1px solid var(--border-divider);
    }

    .applicants-row {
      background: var(--bg-table-row);
      border-bottom: 1px solid var(--border-divider);
      transition: background-color 0.15s ease;
    }

    .applicants-row:last-child {
      border-bottom: none;
    }

    .applicants-row:nth-child(even) {
      background: var(--bg-table-row-alt);
    }

    .applicants-row:hover {
      background: var(--table-row-hover);
    }

    .stage-tab {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 5px 12px;
      border-radius: 8px;
      font-size: 12px;
      font-weight: 500;
      color: var(--text-secondary);
      background: var(--bg-card);
      border: 1px solid var(--border-card);
      cursor: pointer;
      transition: all 0.15s ease;
    }

    .stage-tab:hover {
      color: var(--text-primary);
    }

    .stage-tab.is-on {
      color: #fff;
      background: #0d7ecc;
      border-color: #0d7ecc;
    }

    .stage-tab-count {
      min-width: 18px;
      padding: 0 5px;
      border-radius: 999px;
      font-size: 10.5px;
      text-align: center;
      background: rgba(255, 255, 255, 0.08);
    }

    .stage-tab.is-on .stage-tab-count {
      background: rgba(255, 255, 255, 0.22);
    }
  `],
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

  /** The line under "Applicants": how many, and for a Oracle vacancy when it was last synced and the day of Oracle's copy
   *  (Oracle refreshes it on its own schedule). */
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

  /** The screening step the table shows (null: all), each tab with its count over all the job's applicants. */
  readonly activeStage = signal<StageTab | null>(null);
  readonly stageTabs = computed(() => {
    const lang = this.translationService.language();
    const stats = this.stats();
    const all = {
      key: null as StageTab | null,
      label: lang === 'ar' ? 'الكل' : 'All',
      hint: lang === 'ar' ? 'كل المتقدمين لهذه الوظيفة.' : "All of this job's applicants.",
      count: stats?.total ?? this.applicants().length,
    };
    const counts: Record<StageTab, number> = {
      screening: stats?.toScreen ?? 0,
      review: stats?.toReview ?? 0,
      sentBack: stats?.sentBack ?? 0,
      done: stats?.reviewed ?? 0,
    };
    const tabs = (['screening', 'review', 'sentBack', 'done'] as StageTab[]).map((key) => {
      const info = stageTabInfo(key, lang);
      return { key: key as StageTab | null, label: info.label, hint: info.hint, count: counts[key] };
    });
    return [all, ...tabs];
  });

  readonly matchingPct = computed(() => (this.totalCount() ? (this.matchingCount() / this.totalCount()) * 100 : 0));
  readonly needsReviewPct = computed(() => (this.totalCount() ? (this.needsReviewCount() / this.totalCount()) * 100 : 0));
  readonly notMatchingPct = computed(() => (this.totalCount() ? (this.notMatchingCount() / this.totalCount()) * 100 : 0));

  /** Every applicant is "Not evaluated" (the job lists no requirements): one notice stands in for the AI match cards. */
  readonly noneEvaluated = computed(() => this.totalCount() > 0 && this.notEvaluatedCount() >= this.totalCount());

  activeMatchFilter = signal<JobApplicantItem['aiMatchStatus'] | null>(null);
  /** The search the server applies to every page (name, applicant number, assignment/person ID, civil ID). */
  searchQuery = signal('');
  private searchTimer: ReturnType<typeof setTimeout> | null = null;
  currentPage = signal(1);
  readonly pageSize = 10;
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
  setStage(stage: StageTab | null) {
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
    document.addEventListener('scroll', this.closeRowCardOnScroll, true);
    this.jobId = this.route.snapshot.paramMap.get('id') || '';
    // Ask Gemini about this job post: the backend reads it and its applicants itself (page_talk.py).
    this.talk.openPage(jobScope(this.jobId), 'job', pageWords('job'));
    void firstValueFrom(this.api.getHrStatus())
      .then((status) => {
        this.me.set((status.oracleUser || '').trim() || null);
      })
      .catch(() => undefined);
    const job = await this.readPage();
    if (!job) {
      this.found.set(false);
      this.headerService.setOverride({
        title: this.translationService.language() === 'ar' ? 'الوظيفة غير موجودة' : 'Job not found',
        subtitle: this.translationService.language() === 'ar' ? 'ربما حُذفت هذه الوظيفة.' : 'This job post could not be found; it may have been deleted.',
        backRoute: '/local-hiring',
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

  /** The header: the job's reference and title, its department and company, in the page's language (again when the
   *  language changes). */
  private readonly header = effect(() => {
    const job = this.job();
    const ar = this.translationService.language() === 'ar';
    if (!job || !this.found()) return;
    const title = (ar ? job.titleAr || job.subtitle : job.subtitle) || job.campaignTitle;
    const company = ar ? job.companyNameAr || job.companyName : job.companyName;
    untracked(() =>
      this.headerService.setOverride({
        title: [job.referenceCode, title].filter(Boolean).join(' · '),
        subtitle: [ar ? 'تفاصيل إعلان الوظيفة' : 'Job posting details', job.department, company].filter(Boolean).join(' · '),
        // The header's back arrow opens the job's advert.
        backRoute: `/local-hiring/advert/${advertKeyOf(job)}`,
      }),
    );
  });

  /** Local Hiring › the job's advert › the job, above the page. */
  readonly crumbs = computed<Crumb[]>(() => {
    const job = this.job();
    const ar = this.translationService.language() === 'ar';
    const local = { label: this.translationService.translate('workspace.tabs.localHiring'), link: ['/local-hiring'] };
    if (!job) return [local];
    const advert = ((ar ? job.campaignTitleAr || job.campaignTitle : job.campaignTitle || job.campaignTitleAr) || '').trim();
    const title = ((ar ? job.titleAr || job.subtitle : job.subtitle || job.titleAr) || job.referenceCode || '').trim();
    return [
      local,
      { label: advert || job.referenceCode, link: ['/local-hiring', 'advert', advertKeyOf(job)] },
      { label: title },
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
    this.keepRowCard();
    document.removeEventListener('scroll', this.closeRowCardOnScroll, true);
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

  /** The AI's verdict in the table, made short under its percentage (the hover names it in full). */
  verdictShort(status: JobApplicantItem['aiMatchStatus'] | string): string {
    return aiVerdictShort(status, this.translationService.language());
  }

  // ── A row's card on hover, for the status badge and the AI match: what it is, the step's details (who did it,
  //    Oracle's reason, Oracle's refusal), then what it means ──

  readonly rowCard = signal<{
    label: string; tone: StatusTone; lines: string[]; bad: boolean; hint: string; top: number; left: number; above: boolean;
  } | null>(null);
  private rowCardTimer: ReturnType<typeof setTimeout> | null = null;
  private static readonly ROW_CARD_WIDTH = 248;

  showStatusCard(event: Event, app: JobApplicantItem) {
    const info: ScreeningStatus = this.status(app);
    const line = this.statusLine(app);
    // Each part once: a part the status's own sentence already says (Oracle's reason, "Approved in Oracle") is left out.
    const said = info.hint.toLowerCase();
    const lines = line ? line.text.split(' · ').map((part) => part.trim()).filter((part) => part && !said.includes(part.toLowerCase())) : [];
    if (line?.bad && info.problem?.hint && !lines.includes(info.problem.hint)) lines.push(info.problem.hint);
    this.openRowCard(event, { label: info.label, tone: info.tone, lines, bad: !!line?.bad, hint: info.hint });
  }

  /** The AI match's card: the verdict in full (the cell shows it short) and what it means. */
  showMatchCard(event: Event, app: JobApplicantItem) {
    const v = this.verdict(app.aiMatchStatus);
    this.openRowCard(event, { label: v.label, tone: v.tone, lines: [], bad: false, hint: v.hint });
  }

  /** Puts the card under the hovered cell, or over it when the screen has less room below than the card's height. */
  private openRowCard(event: Event, content: { label: string; tone: StatusTone; lines: string[]; bad: boolean; hint: string }) {
    this.keepRowCard();
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const width = LocalHiringJobPage.ROW_CARD_WIDTH;
    const ar = this.translationService.language() === 'ar';
    const left = Math.max(8, Math.min(ar ? box.right - width : box.left, window.innerWidth - width - 8));
    const above = window.innerHeight - box.bottom < 200 && box.top > window.innerHeight - box.bottom;
    this.rowCard.set({ ...content, top: above ? box.top - 8 : box.bottom + 8, left, above });
  }

  /** Closes the card a moment after the pointer leaves, so it can move from the badge onto the card. */
  hideRowCard(delay = 140) {
    this.keepRowCard();
    this.rowCardTimer = setTimeout(() => this.rowCard.set(null), delay);
  }

  keepRowCard() {
    if (this.rowCardTimer) clearTimeout(this.rowCardTimer);
    this.rowCardTimer = null;
  }

  /** The page scrolling moves the badge away from its card: the card closes (scrolling inside the card does not). */
  private readonly closeRowCardOnScroll = (event: Event) => {
    const target = event.target as Element | null;
    if (this.rowCard() && !(target instanceof Element && target.closest('[data-row-card]'))) this.rowCard.set(null);
  };

  readonly aiEvaluated = aiEvaluated;
  readonly toneBadgeClass = toneBadgeClass;

  toggleMatchFilter(status: JobApplicantItem['aiMatchStatus']) {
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
