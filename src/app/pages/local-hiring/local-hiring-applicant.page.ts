import { TopBandComponent } from '../../layout/top-band/top-band.component';
import {
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  afterRenderEffect,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { DocKind, IconName, UI, docKind } from '../../components/ui';
import { Crumb } from '../../components/page-crumbs/page-crumbs.component';
import { PageCrumbsComponent } from '../../components/page-crumbs/page-crumbs.component';
import { TalkActionsComponent } from '../../components/talk/talk-actions.component';
import { SelectionAskComponent } from '../../components/talk/selection-ask.component';
import { actingRoles, applicantSeats } from '../../utils/team';
import { ActivatedRoute, ParamMap, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { TalentDeskApiService } from '../../services/talentdesk-api.service';
import { errorDetail, errorDetailAsync } from '../../services/http-error';
import { extensionFor, saveBlob } from '../../services/file-save';
import { FileViewerComponent } from '../../components/file-viewer/file-viewer.component';
import { OracleDecisionComponent } from '../../components/oracle-decision/oracle-decision.component';
import {
  StatusInfo,
  aiEvaluated,
  aiVerdictInfo,
  applicantKindInfo,
  oracleApplicationStatusHint,
  oracleStatusOf,
  oracleStatusInfo,
  screeningInfo,
  toneBadgeClass,
} from '../../utils/status-info';
import {
  PdfHighlightViewerComponent,
  PdfHighlight,
  PdfMarker,
  PDF_FIT_ZOOM,
} from '../../components/pdf-highlight-viewer/pdf-highlight-viewer.component';
import { TalkPanelComponent } from '../../components/talk/talk-panel.component';
import { ChatsTabComponent } from '../../components/talk/chats-tab.component';
import { AskIconComponent } from '../../components/talk/ask-icon.component';
import { TalkAsk, TalkSelectionDirective } from '../../components/talk/talk-selection.directive';
import { TalkDialogsComponent } from '../../components/talk/talk-dialogs.component';
import { AskedFrom, TalkState } from '../../components/talk/talk.state';
import { applyFocusBlur, clearFocusBlur } from '../../components/talk/talk.focus';
import {
  PromptSet,
  SUMMARY_TARGET,
  TalkContext,
  TalkSection,
  TalkTargetRef,
  documentTarget,
  requirementTarget,
  targetId,
} from '../../components/talk/talk.models';
import {
  RecruitmentDataService,
  RequirementMatchRow,
  AttachmentCheckRow,
  HardcodedCheckRow,
  FormFieldPair,
  FindingComment,
  FindingMark,
  JobRequiredDocument,
  JobRequirementRule,
  LocalHiringApplicantRecord,
} from '../../services/recruitment-data.service';
import { aiIcon, aiName } from '../../ai-brand';
import { dayLabel } from '../../utils/day';
import { advertKeyOf } from '../../utils/advert-key';
import {
  AdvertSections,
  DocumentTile,
  RequirementTile,
  Tone,
  advertSections,
  evidenceKinds,
  evidenceLabel,
  isInternalRow,
} from '../../utils/advert-sections';
import { AccessService } from '../../services/access.service';
import { ViewOnlyTagComponent } from '../../components/view-only-tag.component';

export type { RequirementMatchRow, AttachmentCheckRow, FormFieldPair };

export interface ApplicantProfile {
  id: string;
  name: string;
  status: 'matching' | 'review' | 'not_matching' | 'not_evaluated';
  matchPercent: number;
  specialization: string;
  institution: string;
  gpa: string;
  appliedAt: string;
  oracleSyncAt: string;
  oracleSyncStatus: 'Synced' | 'Pending' | 'Failed';
  intactCount: number;
  reviewCount: number;
  missingCount: number;
  /** The applicant came from Oracle: its files come from there. */
  fromHr: boolean;
  aiSummaryKey: string;
  aiSummaryText?: string;
  /** The Arabic of the Oracle sync's own sentences and values (backend mapping.as_read). */
  aiSummaryTextAr?: string | null;
  specializationAr?: string | null;
  institutionAr?: string | null;
  gpaAr?: string | null;
  /** The day of the application (YYYY-MM-DD) and Oracle's applicant number, for an applicant from Oracle. */
  appliedOn?: string | null;
  applicantNumber?: string;
  /** Oracle's details the form rows leave out (applicant number, qualification, where they studied, a GPA change). */
  oracleFormFields: FormFieldPair[];
  requirements: RequirementMatchRow[];
  attachments: AttachmentCheckRow[];
  extraAttachments?: AttachmentCheckRow[];
  hardcodedChecks?: HardcodedCheckRow[];
  leftFormFields: FormFieldPair[];
  rightFormFields: FormFieldPair[];
}

/** What the page shows of the job: the breadcrumb and the advert's sections (GET .../applicants/{id} sends it). */
interface JobHeader {
  id: string;
  referenceCode?: string;
  campaignTitle?: string;
  campaignTitleAr?: string | null;
  subtitle?: string;
  titleAr?: string;
  source?: string | null;
  hrAdvertId?: number | null;
  department?: string | null;
  /** Undefined until the job's own read came in (the lists hold jobs without them). */
  requirements?: JobRequirementRule[];
  requiredDocuments?: JobRequiredDocument[];
  hasAnnouncement?: boolean;
  announcementImageUri?: string | null;
  announcementGenerated?: boolean;
}

/** A document of the applicant that has a file: one tab of the side panel. */
interface DocTab {
  ref: string;
  att: AttachmentCheckRow;
  index: number;
  extra: boolean;
  title: string;
  tone: Tone;
  number: number | null;
}

/** A finding's status, as the header counts it: intact (met, received and checked, or verified by a person), to
 *  review, missing or not met; 'none' for an optional document that was not sent. */
type FindingStatus = 'intact' | 'review' | 'missing' | 'none';

/** One finding: an item of the advert (a requirement or a document) with the applicant's result and its review. */
interface Finding {
  key: string;
  tile: RequirementTile | DocumentTile;
  status: FindingStatus;
  verified: FindingMark | null;
  comments: FindingComment[];
}

type IssueSeverity = 'critical' | 'warning' | 'ok';

/** How a note that only asks for documents begins: the page may rewrite it, never one the person wrote. */
const ASK_PREFIX = 'Please send ';

const SEVERITY_COLOR: Record<IssueSeverity, string> = { critical: '#f43f5e', warning: '#f59e0b', ok: '#22c55e' };

@Component({
  selector: 'app-local-hiring-applicant-page',
  standalone: true,
  imports: [
    ...UI,
    TopBandComponent,
    PageCrumbsComponent,
    TalkActionsComponent,
    SelectionAskComponent,
    ViewOnlyTagComponent,
    CommonModule,
    TranslatePipe,
    PdfHighlightViewerComponent,
    FileViewerComponent,
    OracleDecisionComponent,
    TalkPanelComponent,
    ChatsTabComponent,
    AskIconComponent,
    TalkSelectionDirective,
    TalkDialogsComponent,
  ],
  providers: [TalkState],
  host: { '(document:keydown)': 'onKey($event)' },
  templateUrl: './local-hiring-applicant.page.html',
  styleUrl: './local-hiring-applicant.page.css',
})
export class LocalHiringApplicantPage {
  readonly aiIcon = aiIcon();
  readonly aiName = aiName();
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private toastService = inject(ToastService);
  private dataService = inject(RecruitmentDataService);
  private api = inject(TalentDeskApiService);
  private host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);
  translationService = inject(TranslationService);

  protected readonly talk = inject(TalkState);
  /** The chat docks beside the applicant while it is open and the page shows the applicant. */
  protected readonly showsPanel = computed(() => this.talk.panelOpen() && this.talk.tab() === 'results');
  /** Counts the times the page showed an applicant, so focus mode is applied again after a reload. */
  private readonly view = signal(0);
  private dimmed: HTMLElement[] = [];
  private focusTarget: HTMLElement | null = null;

  jobId = '';
  applicantId = '';
  /** The route's job and applicant, for what is worked out from them (the pager). */
  private readonly routeIds = signal({ jobId: '', applicantId: '' });
  /** False when the applicant could not be loaded (deleted, or not this user's). */
  found = signal(true);
  isApproved = signal(false);
  /** The applicant as the server sent them (the Oracle panel reads Oracle's state and the decisions from it). */
  readonly record = signal<LocalHiringApplicantRecord | null>(null);
  /** The job: the breadcrumb and the advert's sections. */
  readonly job = signal<JobHeader | null>(null);
  uploadingDocId = signal<string | null>(null);
  /** The AI is checking the files received from Oracle (POST .../check-documents). */
  readonly checkingFiles = signal(false);
  /** Files received from Oracle that the AI has not checked yet: a checked file has its reading in extractedDocsData. */
  readonly uncheckedOracleFiles = computed(() => {
    const record = this.record();
    if (!record || record.source !== 'hr') return 0;
    const checked = new Set(Object.keys(record.extractedDocsData || {}));
    return [...(record.attachments || []), ...(record.extraAttachments || [])].filter(
      (a) => a.oracleFile && a.fileUri && a.id && !checked.has(a.id),
    ).length;
  });

  // ── The advert's sections ──

  /** The job's requirements and documents, in the advert's order, each with the applicant's result. */
  readonly sections = computed<AdvertSections | null>(() => {
    const job = this.job();
    const record = this.record();
    if (!job || !record || !job.requirements || !job.requiredDocuments) return null;
    const checked = new Set(Object.keys(record.extractedDocsData || {}));
    return advertSections(job.requirements, job.requiredDocuments, record.requirements || [], record.attachments || [], checked);
  });

  /** Every finding of the page: the advert's requirements, then its documents, each with its status (a verified
   *  finding is intact) and the hiring team's review. */
  readonly findings = computed<Finding[]>(() => {
    const s = this.sections();
    if (!s) return [];
    const reviews = this.record()?.findingReviews || {};
    const tiles: Array<RequirementTile | DocumentTile> = [...s.requirements, ...s.documents];
    return tiles.map((tile) => {
      const key = this.findingKey(tile);
      const review = reviews[key];
      const verified = review?.verified || null;
      return { key, tile, verified, comments: review?.comments || [], status: verified ? 'intact' : this.baseStatus(tile) };
    });
  });

  /** The header's counts over all findings: intact, to review, missing or not met. */
  readonly counts = computed(() => {
    const all = this.findings();
    return {
      intact: all.filter((f) => f.status === 'intact').length,
      review: all.filter((f) => f.status === 'review').length,
      missing: all.filter((f) => f.status === 'missing').length,
      total: all.length,
    };
  });

  // ── The list beside the document: what needs a look, then what is in order ──

  /** Not met requirements first, then the documents to look at, then requirements to confirm. A finding a person
   *  accepted stays where it was. */
  protected readonly toCheck = computed(() => {
    const rank = (f: Finding) => (!this.isRequirementTile(f.tile) ? 1 : this.baseStatus(f.tile) === 'missing' ? 0 : 2);
    return this.findings()
      .filter((f) => ['missing', 'review'].includes(this.baseStatus(f.tile)))
      .sort((a, b) => rank(a) - rank(b));
  });
  protected readonly inOrder = computed(() => this.findings().filter((f) => !this.isRequirementTile(f.tile) && !this.toCheck().includes(f)));
  protected readonly requirementFindings = computed(() => this.findings().filter((f) => this.isRequirementTile(f.tile)));
  protected readonly requirementsMet = computed(() => {
    const all = this.requirementFindings();
    return { met: all.filter((f) => f.status === 'intact').length, total: all.length };
  });
  /** The order the arrow keys step through. */
  readonly visibleFindings = computed(() => [...this.toCheck(), ...this.inOrder()]);

  /** The finding the document panel shows (its card, comments and document); 'file:<ref>' for a file that is no
   *  item of the advert. */
  readonly selectedKey = signal<string | null>(null);
  readonly selected = computed(() => this.findings().find((f) => f.key === this.selectedKey()) ?? null);

  /** The navigator: where the selected finding is among the findings shown. */
  readonly navigator = computed(() => {
    const list = this.visibleFindings();
    const index = list.findIndex((f) => f.key === this.selectedKey());
    return { position: index + 1, total: list.length, index };
  });

  readonly pageTab = signal<'matching' | 'form'>('matching');
  /** The requirements as a table: the whole list, or one requirement that no document shows. */
  protected readonly showsTable = computed(
    () => this.selectedKey() === 'requirements' || (!!this.selected() && this.isRequirementTile(this.selected()!.tile) && !this.panelTab()),
  );
  readonly commentText = signal('');
  readonly posting = signal(false);
  readonly verifying = signal(false);
  /** The hiring team's ready-made comments: a click puts one in the box. */
  readonly quickComments = ['applicantPage.comments.quick1', 'applicantPage.comments.quick2', 'applicantPage.comments.quick3'];

  /** The documents disagree with each other (the AI's cross-document check): the header says so. */
  readonly identityConflict = computed(() => {
    const row = (this.record()?.requirements || []).find((r) => isInternalRow(r));
    return row && !row.passed && row.severity === 'critical' ? row : null;
  });

  /** The documents that have a file, as the side panel's tabs: the advert's first, in its order, then the others. */
  readonly docTabs = computed<DocTab[]>(() => {
    const record = this.record();
    if (!record) return [];
    const ar = this.translationService.language() === 'ar';
    const title = (a: AttachmentCheckRow) => (ar && a.titleAr ? a.titleAr : a.title) || a.fileName || '';
    const tabs: DocTab[] = [];
    const placed = new Set<number>();
    for (const tile of this.sections()?.documents || []) {
      if (tile.att && tile.attIndex >= 0) placed.add(tile.attIndex);
      if (!tile.att?.fileUri) continue;
      tabs.push({
        ref: this.documentRef(tile.att, tile.attIndex), att: tile.att, index: tile.attIndex, extra: false,
        title: (ar && tile.doc.titleAr) || tile.doc.title || title(tile.att), tone: tile.tone, number: tile.number,
      });
    }
    (record.attachments || []).forEach((att, i) => {
      if (placed.has(i) || !att.fileUri) return;
      tabs.push({ ref: this.documentRef(att, i), att, index: i, extra: false, title: title(att), tone: this.attTone(att), number: null });
    });
    // A second file of a kind already shown is told apart by its number: "Civil ID (2)".
    const sameKind = (base: string) => tabs.filter((t) => t.title === base || t.title.startsWith(`${base} (`)).length;
    (record.extraAttachments || []).forEach((att, j) => {
      if (!att.fileUri) return;
      const base = title(att);
      const n = sameKind(base);
      const shown = n ? `${base} (${this.num(n + 1)})` : base;
      tabs.push({ ref: this.documentRef(att, j, true), att, index: j, extra: true, title: shown, tone: this.attTone(att), number: null });
    });
    return tabs;
  });

  // ── The document panel: the selected finding's document ──

  /** The document the panel shows (the selected finding's, or another file of the applicant). */
  readonly panelTab = signal<DocTab | null>(null);
  /** The files of the applicant that are no item of the advert (more files Oracle sent, extra copies). */
  readonly otherFiles = computed(() => this.docTabs().filter((t) => t.number === null));

  // The document viewer: pdf.js with the AI's boxes for what the server turns into a PDF (the side panel, and the
  // larger file viewer when opened); the file viewer's own preview for spreadsheets and what it cannot turn.
  activeViewerDoc = signal<AttachmentCheckRow | null>(null);
  private viewerDocId = signal('');
  /** What the loaded document is (its row and file), so going back to its tab does not read it again. */
  private viewerKey = '';
  /** The document is open in the larger file viewer. */
  readonly viewerExpanded = signal(false);
  /** The viewer shows the file its own way (a spreadsheet's sheets; a Word file as HTML), without boxes. */
  viewerPlain = signal(false);
  viewerPdf = signal<ArrayBuffer | null>(null);
  viewerLoading = signal(false);
  /** The open document's file: as received, to download, as the server's PDF, and as HTML (Excel and Word). */
  readonly viewerUrls = computed(() => {
    const id = this.viewerDocId();
    if (!id) return { file: '', download: '', pdf: '', html: '' };
    const file = this.api.getApplicantDocumentFileUrl(this.jobId, this.applicantId, id);
    return {
      file,
      download: `${file}?download=true`,
      pdf: `${file}?as_pdf=true`,
      html: this.api.getApplicantDocumentPreviewHtmlUrl(this.jobId, this.applicantId, id),
    };
  });
  viewerZoom = signal(PDF_FIT_ZOOM);
  viewerMaxZoom = signal(PDF_FIT_ZOOM);
  /** The page the viewer opens at: 1, or the page a citation names. */
  viewerPage = signal(1);
  viewerIssues = signal<Array<{ severity: IssueSeverity; label: string; target?: string }>>([]);
  private viewerBoxes = signal<Array<PdfHighlight & { issueIndex: number }>>([]);
  activeIssue = signal<number | null>(null);
  /** The value a requirement tile asked for: selected once the document's boxes come in. */
  private pendingIssue: RegExp | null = null;
  readonly downloading = signal(false);

  /** Issue numbers that have a box in the document (the rest could not be located on the page). */
  readonly locatedIssues = computed(() => new Set(this.viewerBoxes().map((b) => b.issueIndex)));

  /** One numbered marker per located issue, in the gutter beside its first box (the larger viewer). */
  readonly viewerMarkers = computed<PdfMarker[]>(() => {
    const ar = this.translationService.language() === 'ar';
    const label = (s: IssueSeverity) =>
      s === 'critical' ? (ar ? 'تعارض' : 'Conflict') : s === 'warning' ? (ar ? 'تنبيه' : 'Warning') : (ar ? 'مطابق' : 'Verified');
    return this.viewerIssues().flatMap((iss, i) => {
      const boxes = this.viewerBoxes().filter((b) => b.issueIndex === i);
      if (!boxes.length) return [];
      const page = boxes[0].page;
      return [{
        id: String(i),
        page,
        y: Math.min(...boxes.filter((b) => b.page === page).map((b) => b.y)),
        num: String(i + 1),
        label: label(iss.severity),
        color: SEVERITY_COLOR[iss.severity],
        active: i === this.activeIssue(),
      }];
    });
  });

  readonly activeHighlights = computed(() => this.viewerBoxes().filter((b) => b.issueIndex === this.activeIssue()));
  readonly otherHighlights = computed(() => this.viewerBoxes().filter((b) => b.issueIndex !== this.activeIssue()));

  // The advert, in the file viewer (the link by the breadcrumb).
  readonly advertExpanded = signal(false);
  readonly advertUrl = computed(() => (this.routeIds().jobId ? `${this.api.getJobAnnouncementImageUrl(this.routeIds().jobId)}?as_pdf=true` : ''));

  // ── Screening and review (applicants from Oracle): the header's action opens the panel in a drawer ──

  readonly decisionOpen = signal(false);
  /** The panel, to read where the applicant stands and who is logged in. */
  protected readonly decision = viewChild(OracleDecisionComponent);

  // ── Access by team: who may screen and review this applicant (utils/team.ts) ──

  private readonly teamJob = computed(() => {
    const job = this.job();
    const { jobId } = this.routeIds();
    return job ? { ...job, id: job.id || jobId } : null;
  });
  /** The roles the person holds on the applicant, or null when nothing limits them. */
  readonly teamRoles = computed(() => actingRoles(this.dataService.hiringTeam(), this.teamJob(), this.routeIds().applicantId));
  private readonly access = inject(AccessService);
  /** Verifies, comments, uploads and applies edits: not for someone who only views the applicant. */
  readonly mayEdit = computed(() => this.access.mayEditJob(this.teamJob(), this.routeIds().applicantId));
  private readonly readOnlyTalk = effect(() => this.talk.readOnly.set(!this.mayEdit()));
  private readonly teamSeats = computed(() => applicantSeats(this.dataService.hiringTeam(), this.teamJob(), this.routeIds().applicantId));
  readonly screenerNames = computed(() => this.teamSeats().filter((s) => s.role === 'screener').map((s) => s.name));
  readonly reviewerNames = computed(() => this.teamSeats().filter((s) => s.role === 'reviewer').map((s) => s.name));
  /** The team is known once the lists are read (an older server sends none: nothing limits the person then). */
  readonly teamReady = computed(() => this.dataService.hiringTeam() !== null || !this.dataService.loading());
  /** The panel, made anew for each applicant (a verdict half written never carries over to the next one). */
  readonly decisionRecords = computed(() => {
    const record = this.record();
    return record && record.source === 'hr' ? [record] : [];
  });

  /** Where screening and review stand, with the logged-in user's own verdicts named. */
  readonly stage = computed<StatusInfo | null>(() => {
    const record = this.record();
    if (!record) return null;
    return screeningInfo(record, this.translationService.language(), this.decision()?.me() ?? null);
  });

  /** The header's main action: the step the applicant is at (screen, review), or approve for one added in the app. */
  readonly primary = computed(() => {
    const record = this.record();
    if (!record) return null;
    if (record.source !== 'hr') {
      return { key: this.isApproved() ? 'applicantDetail.approvedBtn' : 'applicantDetail.approveBtn', strong: !this.isApproved(), approve: true };
    }
    const card = this.decision()?.shownCard() ?? 'loading';
    const key = {
      screen: 'applicantPage.action.screen',
      review: 'applicantPage.action.review',
      mine: 'applicantPage.action.mine',
      result: 'applicantPage.action.result',
      loading: 'applicantPage.action.panel',
      screenGate: 'applicantPage.action.panel',
      reviewGate: 'applicantPage.action.panel',
    }[card];
    return { key, strong: card === 'screen' || card === 'review', approve: false };
  });

  // ── Previous and next applicant, in the job's list as its page holds it ──

  readonly pager = computed(() => {
    const { jobId, applicantId } = this.routeIds();
    const job = this.dataService.localHiringJobs().find((j) => j.id === jobId);
    const list = job?.applicants || [];
    const i = list.findIndex((a) => a.id === applicantId);
    if (i < 0 || list.length < 2) return null;
    const offset = job?.applicantsOffset || 0;
    return {
      position: offset + i + 1,
      total: Math.max(job?.applicantsTotal ?? list.length, offset + list.length),
      prev: list[i - 1]?.id ?? null,
      next: list[i + 1]?.id ?? null,
    };
  });

  applicant: ApplicantProfile | null = null;

  protected readonly summaryTarget = targetId(SUMMARY_TARGET);

  constructor() {
    // A chat reopened from the Conversations tab opens where it was asked from, on the tab that
    // shows it; the page reads the applicant again once the chat saved an edit.
    this.talk.focusResolver = (asked) => {
      const context = this.contextFrom(asked);
      if (context) this.showSection(context.section);
      return context;
    };
    this.talk.onSaved = () => this.reload();
    // Another applicant of the job (the pager) on the same page: everything shown is the new applicant's.
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe((params) => void this.load(params));
    // Live: on each background reload the applicant is read again, unless a document is uploading.
    effect(() => {
      if (this.dataService.tick() === 0) return;
      untracked(() => {
        if (this.uploadingDocId() === null && !this.checkingFiles() && this.applicantId) void this.refreshQuietly();
      });
    });
    afterRenderEffect(() => {
      const context = this.talk.reveal();
      if (!context) return;
      untracked(() => {
        this.spot(context)?.scrollIntoView({ block: context.row ? 'center' : 'start' });
        this.talk.reveal.set(null);
      });
    });

    // Focus mode: the rest of the page blurs as on Shazam's case page, while the row or section
    // the chat is on keeps its highlight (focusedRow, focuses). Applied again whenever the page
    // shows the applicant anew. A click on the blurred page leaves focus mode instead of acting
    // on what is under it; so does Esc (the host's keydown).
    afterRenderEffect(() => {
      const context = this.talk.context();
      const shown = this.talk.tab() === 'results' && this.view() > 0;
      this.pageTab();
      this.sections();
      untracked(() => this.focusOn(context && shown ? this.spot(context) : null));
    });
    const leaveFocus = (event: MouseEvent) => {
      if (this.focusTarget && (event.target as Element | null)?.closest('.focus-dim')) {
        event.preventDefault();
        event.stopPropagation();
        this.talk.clearFocus();
      }
    };
    afterNextRender(() => this.host.addEventListener('click', leaveFocus, true));
    this.destroyRef.onDestroy(() => {
      this.host.removeEventListener('click', leaveFocus, true);
      this.focusOn(null);
    });

    effect(() => {
      const section = this.talk.context()?.section;
      if (section) untracked(() => this.showSection(section));
    });

    // The confirm window closed, sent or cancelled: the drawer goes back to being closed.
    effect(() => {
      if (this.asking() && !this.decision()?.confirming()) this.asking.set(false);
    });

    // A file the chat cites opens in the side panel, at the page cited.
    effect(() => {
      const cited = this.talk.citedFile();
      if (!cited) return;
      untracked(() => {
        this.talk.citedFile.set(null);
        void this.openCited(cited.name, cited.page);
      });
    });

    // The panel opens on the first finding that needs a person (missing, then to review), else the first one, and
    // on another one when the selected finding is gone. When the applicant changes under the selected finding (an
    // upload, the AI's check, a reload), its document follows.
    effect(() => {
      const findings = this.findings();
      const key = this.selectedKey();
      if (!findings.length || key?.startsWith('file:') || key === 'requirements') return;
      untracked(() => {
        const current = key ? findings.find((f) => f.key === key) : undefined;
        if (!current) {
          const first = this.toCheck().find((f) => !f.verified) ?? this.visibleFindings()[0];
          if (first) this.select(first);
          else this.showRequirements();
          return;
        }
        const tab = this.tabOf(current);
        const shown = this.panelTab();
        if ((tab?.ref ?? null) !== (shown?.ref ?? null) || (tab?.att.fileUri ?? '') !== (shown?.att.fileUri ?? '')) this.select(current);
        else if (tab && tab !== shown) this.panelTab.set(tab);
      });
    });
  }

  /** Reads the route's applicant: at once from the job's loaded page when it is there, then from the server. */
  private async load(params: ParamMap) {
    const jobId = params.get('id') || '';
    const applicantId = params.get('applicantId') || '';
    if (jobId === this.jobId && applicantId === this.applicantId) return;
    const sameJob = jobId === this.jobId;
    this.jobId = jobId;
    this.applicantId = applicantId;
    this.routeIds.set({ jobId, applicantId });
    this.resetApplicant(sameJob);
    this.talk.open(applicantId);

    // 1. Instant render from cached state if already loaded
    const cachedJob = this.dataService.getJobById(jobId);
    if (cachedJob && !(sameJob && this.job()?.requirements)) {
      this.job.set({ ...cachedJob, hasAnnouncement: !!cachedJob.announcementImageUri || !!cachedJob.announcementGenerated });
    }
    const cachedApp = this.dataService.getApplicant(jobId, applicantId);
    if (cachedApp) this.show(cachedApp);

    // 2. Fetch ONLY this single applicant + job header (avoids loading all other applicants)
    try {
      const res = await firstValueFrom(this.api.getLocalHiringApplicant(jobId, applicantId, true));
      if (this.applicantId !== applicantId) return; // another applicant was opened meanwhile
      if (res?.job) this.job.set({ ...(this.job() || {}), ...res.job, ...this.announcementOf(res.job) });
      if (res?.applicant) this.show(res.applicant);
      this.cdr.markForCheck();
    } catch {
      if (this.applicantId !== applicantId) return;
      // Keep the cached record if the refresh fails; with none, the applicant is not there.
      if (!cachedApp) {
        this.found.set(false);
        this.cdr.markForCheck();
      }
    }
  }

  /** Whether the job has an advert to show: the server says so, else the stored announcement or a Oracle vacancy. */
  private announcementOf(job: Partial<JobHeader>): Partial<JobHeader> {
    if (job.hasAnnouncement !== undefined) return {};
    return { hasAnnouncement: !!job.announcementImageUri || !!job.announcementGenerated || job.source === 'hr' };
  }

  /** What belonged to the applicant shown before goes: their documents, the drawer, the panel's tab. */
  private resetApplicant(sameJob: boolean) {
    this.closeDocument();
    this.viewerExpanded.set(false);
    this.decisionOpen.set(false);
    this.found.set(true);
    this.selectedKey.set(null);
    this.panelTab.set(null);
    this.asked.set(new Map());
    this.asking.set(false);
    this.commentText.set('');
    this.pageTab.set('matching');
    this.applicant = null;
    this.record.set(null);
    this.lastShown = '';
    this.pendingIssue = null;
    if (!sameJob) {
      this.job.set(null);
      this.advertExpanded.set(false);
    }
  }

  /** Whether a document's file is here: 'file' (stored, it can be viewed), 'listed' (Oracle lists it, the file has
   *  not come yet) or 'none'. */
  fileState(att: AttachmentCheckRow): 'file' | 'listed' | 'none' {
    if (att.fileUri) return 'file';
    return att.fileName ? 'listed' : 'none';
  }

  /** The Arabic of a value when the page is in Arabic and there is one, else the value. */
  pick(value: string | null | undefined, valueAr?: string | null): string {
    return (this.translationService.language() === 'ar' && valueAr ? valueAr : value) || '';
  }

  /** The line under the name: specialization, institution and GPA, each empty when Oracle's data does not hold it. */
  facts(): { spec: string; inst: string; gpa: string } {
    const a = this.applicant;
    if (!a) return { spec: '', inst: '', gpa: '' };
    const known = (value: string | null | undefined) =>
      !!(value || '').trim() && !/^(not specified|not in oracle|n\/a|—|-)$/i.test((value || '').trim());
    return {
      spec: known(a.specialization) ? this.pick(a.specialization, a.specializationAr) : '',
      inst: known(a.institution) ? this.pick(a.institution, a.institutionAr) : '',
      gpa: known(a.gpa) ? this.pick(a.gpa, a.gpaAr) : '',
    };
  }

  /** A form value in the page's language; a day (YYYY-MM-DD) as the language writes it. */
  formValue(row: FormFieldPair): string {
    const value = this.pick(row.value, row.valueAr);
    return /^\d{4}-\d{2}-\d{2}$/.test(value) ? dayLabel(value, this.translationService.language()) : value;
  }

  /** The day of the application as the page's language writes it (Oracle's date; the stored text otherwise). */
  appliedLabel(): string {
    const a = this.applicant;
    if (!a) return '';
    return dayLabel(a.appliedOn, this.translationService.language()) || a.appliedAt || '';
  }

  /** When the sync last read the applicant from Oracle, in the page's language. */
  hrReadAt(): string {
    const at = this.record()?.hrState?.syncedAt;
    if (!at) return '';
    const when = new Date(at);
    if (Number.isNaN(when.getTime())) return '';
    return when.toLocaleString(this.translationService.language() === 'ar' ? 'ar-KW' : 'en-GB', {
      day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kuwait',
    });
  }

  // ── The breadcrumb ──

  advertName(): string {
    const job = this.job();
    if (!job) return '';
    return this.pick(job.campaignTitle, job.campaignTitleAr) || job.referenceCode || '';
  }

  jobTitle(): string {
    const job = this.job();
    if (!job) return '';
    const ar = this.translationService.language() === 'ar';
    return (ar ? job.titleAr || job.subtitle : job.subtitle) || job.referenceCode || job.campaignTitle || '';
  }

  advertKey(): string {
    const job = this.job();
    return job ? advertKeyOf(job) : '';
  }

  private toProfile(r: LocalHiringApplicantRecord): ApplicantProfile {
    return {
      id: r.id,
      name: r.name,
      status: r.status,
      matchPercent: r.aiMatchPercent,
      specialization: r.specialization,
      institution: r.institution,
      gpa: r.gpa,
      appliedAt: r.appliedAt,
      oracleSyncAt: r.oracleSyncTime,
      oracleSyncStatus: r.oracleSyncStatus,
      intactCount: r.intactCount,
      reviewCount: r.reviewCount,
      missingCount: r.missingCount,
      fromHr: r.source === 'hr',
      aiSummaryKey: r.aiSummaryKey,
      aiSummaryText: r.aiSummaryText,
      aiSummaryTextAr: r.aiSummaryTextAr,
      specializationAr: r.specializationAr,
      institutionAr: r.institutionAr,
      gpaAr: r.gpaAr,
      appliedOn: r.appliedOn,
      applicantNumber: r.hrState?.applicantNumber ? String(r.hrState.applicantNumber) : '',
      oracleFormFields: r.oracleFormFields || [],
      requirements: r.requirements,
      attachments: r.attachments,
      extraAttachments: r.extraAttachments || [],
      hardcodedChecks: r.hardcodedChecks || [],
      leftFormFields: r.leftFormFields,
      rightFormFields: r.rightFormFields,
    };
  }

  /**
   * Shows an applicant record; the chat can talk about it from now on. The app has no zone.js:
   * a record that arrives after a request is only shown once the page is marked for check.
   */
  private lastShown = '';

  /** A background reload: the page changes only when the applicant did. */
  private async refreshQuietly() {
    const applicantId = this.applicantId;
    try {
      const res = await firstValueFrom(this.api.getLocalHiringApplicant(this.jobId, applicantId, true));
      if (applicantId !== this.applicantId) return;
      if (res?.applicant && JSON.stringify(res.applicant) !== this.lastShown) this.show(res.applicant);
    } catch {
      // The next reload tries again.
    }
  }

  private show(record: LocalHiringApplicantRecord): void {
    this.lastShown = JSON.stringify(record);
    this.applicant = this.toProfile(record);
    this.record.set(record);
    // Only an applicant added in the app is approved here (Synced once approved); a Oracle applicant is screened and
    // reviewed from the panel, and its status says where it stands.
    this.isApproved.set(record.source !== 'hr' && record.oracleSyncStatus === 'Synced');
    this.talk.ready.set(true);
    this.view.update((n) => n + 1);
    this.cdr.markForCheck();
  }

  /**
   * The chat saved an edit (Apply, Undo): the page reads the applicant again, as a status changes
   * the AI match, the counts and the applicant's status, and the job's list gets the new record.
   * False when that failed.
   */
  private async reload(): Promise<boolean> {
    try {
      const res = await firstValueFrom(this.api.getLocalHiringApplicant(this.jobId, this.applicantId));
      if (!res?.applicant) return false;
      this.show(res.applicant);
      this.dataService.putApplicant(this.jobId, res.applicant);
      return true;
    } catch {
      return false;
    }
  }

  /** Oracle answered a screening verdict or a review on the panel: the page shows the applicant as it now stands. */
  onOracleChanged(record: LocalHiringApplicantRecord) {
    this.show(record);
    this.dataService.putApplicant(this.jobId, record);
  }

  /** The applicant changed meanwhile (for example another person reviewed first): read it again. */
  onOracleStale() {
    void this.reload();
  }

  goBackToJob() {
    this.router.navigate(['/local-hiring', this.jobId]);
  }

  /** Another applicant of the job's list. */
  goTo(applicantId: string | null) {
    if (applicantId) this.router.navigate(['/local-hiring', this.jobId, 'applicant', applicantId]);
  }

  /**
   * The keys: Esc closes the drawer, else leaves the chat's focus; the arrow keys step to the previous or next
   * finding (the next one is to the left in Arabic), unless the person is typing or something is open over the page.
   */
  onKey(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      if (this.decisionOpen() && !document.querySelector('app-oracle-decision [data-confirm]')) {
        this.decisionOpen.set(false);
        return;
      }
      this.talk.clearFocus();
      return;
    }
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.defaultPrevented) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest?.('input, textarea, select, [contenteditable="true"], [role="tablist"], app-talk-panel, app-chats-tab')) return;
    if (this.decisionOpen() || this.viewerExpanded() || this.advertExpanded() || this.talk.tab() !== 'results') return;
    if (this.pageTab() !== 'matching') return;
    const forward = (event.key === 'ArrowRight') !== this.translationService.isRtl();
    event.preventDefault();
    this.step(forward ? 1 : -1);
  }

  /** The AI's verdict, what the applicant is (from Oracle or added in the app) and where screening and review stand,
   *  each with the sentence its hover shows (utils/status-info.ts). */
  verdictOf(): StatusInfo {
    return aiVerdictInfo(this.record()?.aiMatchStatus, this.translationService.language());
  }

  kindOf(): StatusInfo {
    return applicantKindInfo(this.record() || {}, this.translationService.language());
  }

  evaluated(): boolean {
    return aiEvaluated(this.record()?.aiMatchStatus);
  }

  /** The hover of the Oracle status: what the status means, then where it comes from. */
  oracleStatusHint(): string {
    const lang = this.translationService.language();
    return [this.oracleStatusShown().hint, oracleApplicationStatusHint(lang)].filter(Boolean).join('\n\n');
  }

  /** The Oracle status in the page's words (utils/status-info.ts names all 23 of Oracle's). */
  oracleStatusShown() {
    return oracleStatusInfo(this.oracleStatus(), this.translationService.language());
  }

  oracleStatus(): string {
    const record = this.record();
    return record ? oracleStatusOf(record) : '';
  }

  readonly toneBadgeClass = toneBadgeClass;

  /** The header's action: the drawer for an applicant from Oracle, approve for one added in the app. */
  onPrimary() {
    const primary = this.primary();
    if (!primary) return;
    if (primary.approve) void this.approveAndSend();
    else this.decisionOpen.set(true);
  }

  /** Approves an applicant added in the app (not in Oracle): nothing is sent to Oracle. */
  async approveAndSend() {
    if (!this.applicant || this.applicant.fromHr || this.isApproved()) return;
    this.isApproved.set(true);
    try {
      await this.dataService.approveApplicant(this.jobId, this.applicantId);
    } catch (err) {
      // Oracle refused it or gave no clear answer: the page says why and shows the applicant as it stands.
      this.isApproved.set(false);
      this.toastService.show(
        errorDetail(err) || (this.translationService.language() === 'ar' ? 'تعذر الاعتماد' : 'The applicant could not be approved'),
        'error'
      );
      void this.reload();
      return;
    }
    this.toastService.show(
      `${this.applicant.name} — ${this.translationService.translate('applicantDetail.approvedToast')}`,
      'success'
    );
    this.goBackToJob();
  }

  /** The AI checks every file received from Oracle that it has not checked yet, as it checks an upload. */
  async checkOracleFiles() {
    if (this.checkingFiles() || this.uploadingDocId() !== null || !this.uncheckedOracleFiles()) return;
    const ar = this.translationService.language() === 'ar';
    this.checkingFiles.set(true);
    try {
      const res = await firstValueFrom(this.api.checkOracleDocuments(this.jobId, this.applicantId));
      if (res?.applicant) {
        this.show(res.applicant);
        this.dataService.putApplicant(this.jobId, res.applicant);
      }
      const done = res?.checked?.length ?? 0;
      if (done > 0) {
        this.toastService.show(
          ar ? `فحص الذكاء الاصطناعي ${this.translationService.translateNumbers(done)} من ملفات Oracle وحدّث المطابقة`
            : `The AI checked ${done} file${done === 1 ? '' : 's'} from Oracle and updated the requirement checks`,
          'success',
        );
      } else {
        this.toastService.show(
          ar ? 'تعذر فتح ملفات Oracle للفحص. حاول مرة أخرى لاحقًا.' : 'The files from Oracle could not be opened for the check. Try again later.',
          'error',
        );
      }
    } catch (err) {
      this.toastService.show(
        errorDetail(err) || (ar ? 'تعذر فحص ملفات Oracle' : 'The files from Oracle could not be checked'),
        'error',
      );
    } finally {
      this.checkingFiles.set(false);
      this.cdr.markForCheck();
    }
  }

  async onAttachmentFileSelected(att: AttachmentCheckRow, idx: number, event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || this.uploadingDocId()) return;

    const docId = att.id || `doc-${idx + 1}`;
    this.uploadingDocId.set(docId);
    try {
      const updated = await this.dataService.uploadApplicantDocument(this.jobId, this.applicantId, docId, file);
      if (updated) {
        this.show(updated);
        this.toastService.show(
          this.translationService.language() === 'ar'
            ? `تم فحص ${att.title} وتحديث المطابقة`
            : `Scanned ${att.title} and updated requirement checks`,
          'success'
        );
      }
    } catch {
      this.toastService.show(
        this.translationService.language() === 'ar' ? 'فشل فحص المستند' : 'Failed to scan document',
        'error'
      );
    } finally {
      this.uploadingDocId.set(null);
    }
  }

  // ── Tiles ──

  /** The advert document a requirement is read from, when the applicant sent it: its tab opens from the tile. */
  evidenceTab(tile: RequirementTile): DocTab | null {
    const kinds = evidenceKinds(tile.rule);
    if (!kinds.length) return null;
    const tabs = this.docTabs();
    for (const kind of kinds) {
      const tab = tabs.find((t) => t.att.docType === kind);
      if (tab) return tab;
    }
    return null;
  }

  documentTab(tile: DocumentTile): DocTab | null {
    if (!tile.att?.fileUri) return null;
    return this.docTabs().find((t) => t.ref === this.documentRef(tile.att!, tile.attIndex)) ?? null;
  }

  /** A finding's key, as the backend stores its review: the advert item's id (the job's requirement or document). */
  findingKey(tile: RequirementTile | DocumentTile): string {
    if ('rule' in tile) return tile.rule.id || (tile.row ? this.requirementRef(tile.row, tile.rowIndex) : `rule-${tile.number}`);
    return tile.doc.id || (tile.att ? this.documentRef(tile.att, tile.attIndex) : `doc-${tile.number}`);
  }

  /** The status the AI's result gives a finding, before any person verified it. */
  private baseStatus(tile: RequirementTile | DocumentTile): FindingStatus {
    if (tile.tone === 'good') return 'intact';
    if (tile.tone === 'bad') return 'missing';
    if (tile.tone === 'check') return 'review';
    // A requirement not checked yet waits for a person; an optional document not sent is no problem.
    return 'rule' in tile ? 'review' : 'none';
  }

  /**
   * Shows a finding in the panel: its card, its comments and its document (a requirement shows the document its
   * value is read from, with that value selected).
   */
  select(f: Finding, scroll = false) {
    if (this.selectedKey() !== f.key) this.commentText.set('');
    this.selectedKey.set(f.key);
    const tab = this.tabOf(f);
    this.panelTab.set(tab);
    if (tab) {
      this.pendingIssue = this.isRequirementTile(f.tile) ? evidenceLabel(f.tile.rule) : null;
      void this.loadDocument(tab.att, tab.index, tab.extra);
    } else {
      this.closeDocument();
    }
    if (scroll) {
      setTimeout(() => this.host.querySelector<HTMLElement>(`[data-finding="${CSS.escape(f.key)}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
    }
  }

  /** The document a finding shows: a requirement's evidence, a document's own file; null when there is none. */
  private tabOf(f: Finding): DocTab | null {
    return this.isRequirementTile(f.tile) ? this.evidenceTab(f.tile) : this.documentTab(f.tile);
  }

  /** The navigator's arrows: the previous or next finding among those shown. */
  step(direction: -1 | 1) {
    const list = this.visibleFindings();
    if (!list.length) return;
    const index = this.navigator().index;
    const next = index < 0 ? (direction > 0 ? 0 : list.length - 1) : Math.min(list.length - 1, Math.max(0, index + direction));
    if (next !== index) this.select(list[next], true);
  }

  /** A file of the applicant that is no item of the advert, in the panel without a finding card. */
  showFile(tab: DocTab) {
    this.selectedKey.set(`file:${tab.ref}`);
    this.commentText.set('');
    this.panelTab.set(tab);
    this.pendingIssue = null;
    void this.loadDocument(tab.att, tab.index, tab.extra);
    this.revealPanel();
  }

  /** The eye of a document row: the finding in the panel, and its file in the large viewer. */
  viewDocument(f: Finding) {
    this.select(f);
    if (this.panelTab()) this.viewerExpanded.set(true);
  }

  /** Verify: the selected finding is marked checked by the logged-in user (again: the mark comes off). */
  async toggleVerify() {
    const f = this.selected();
    if (!f || this.verifying()) return;
    this.verifying.set(true);
    try {
      const res = await firstValueFrom(this.api.verifyFinding(this.jobId, this.applicantId, f.key, !f.verified));
      if (res?.applicant) this.keep(res.applicant);
    } catch (err) {
      this.toastService.show(errorDetail(err) || this.translate('applicantPage.verify.failed'), 'error');
    } finally {
      this.verifying.set(false);
      this.cdr.markForCheck();
    }
  }

  /** Post: the comment goes on the selected finding, under the logged-in user's name. */
  async postComment() {
    const f = this.selected();
    const text = this.commentText().trim();
    if (!f || !text || this.posting()) return;
    this.posting.set(true);
    try {
      const res = await firstValueFrom(this.api.commentOnFinding(this.jobId, this.applicantId, f.key, text));
      if (res?.applicant) this.keep(res.applicant);
      if (this.selectedKey() === f.key) this.commentText.set('');
    } catch (err) {
      this.toastService.show(errorDetail(err) || this.translate('applicantPage.comments.failed'), 'error');
    } finally {
      this.posting.set(false);
      this.cdr.markForCheck();
    }
  }

  useQuickComment(key: string) {
    this.commentText.set(this.translate(key));
  }

  onCommentInput(event: Event) {
    this.commentText.set((event.target as HTMLTextAreaElement).value);
  }

  /** The applicant as the server answered it, on the page and in the job's list. */
  private keep(record: LocalHiringApplicantRecord) {
    this.show(record);
    this.dataService.putApplicant(this.jobId, record);
  }

  /** A time of a comment or a Verify mark, in the page's language (Kuwait time). */
  when(at: string | null | undefined): string {
    if (!at) return '';
    const date = new Date(at);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleString(this.translationService.language() === 'ar' ? 'ar-KW' : 'en-GB', {
      day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kuwait',
    });
  }

  /** The AI's line under a finding: the value it read for a requirement, its note (or the state) for a document. */
  aiLine(f: Finding): string {
    const tile = f.tile;
    if (this.isRequirementTile(tile)) return tile.row ? this.pick(tile.row.value, tile.row.valueAr) : this.requirementWord(tile);
    if (tile.att) return this.pick(tile.att.aiNote, tile.att.aiNoteAr) || this.documentWord(tile);
    return this.documentWord(tile);
  }

  /** A document finding's pill: Matching, Review, Missing, or Not sent. */
  statusWord(f: Finding): string {
    return this.translate(`applicantPage.status.${f.status}`);
  }

  /** Why there is no AI summary, or null when the AI wrote one. The sync's own sentence ("Imported from Oracle. ...")
   *  and a missing summary are not the AI's: the bar then says so in one short line, not in that sentence. */
  missingSummaryReason(): string | null {
    const own = (this.applicant?.aiSummaryText || '').trim();
    if (own && !/^Imported from Oracle\./.test(own)) return null;
    return this.translate(this.evaluated() ? 'applicantPage.ai.noneNotChecked' : 'applicantPage.ai.noneNoRequirements');
  }

  /** The AI summary bar: the applicant's summary, else what the findings say. */
  summaryText(): string {
    const own = this.applicant ? this.pick(this.applicant.aiSummaryText, this.applicant.aiSummaryTextAr).trim() : '';
    if (own) return own;
    const c = this.counts();
    if (!c.total) return this.translate('applicantPage.ai.nothingListed');
    if (!c.missing && !c.review) return this.translate('applicantPage.ai.allIntact');
    return this.translate('applicantPage.ai.computed', { missing: this.num(c.missing), review: this.num(c.review) });
  }

  // ── The page's title: where the applicant sits in the job, and who they are ──

  readonly crumbs = computed<Crumb[]>(() => {
    if (!this.job()) return [];
    const pager = this.pager();
    const place = pager ? [{ label: this.translate('applicantPage.pager.position', { n: this.num(pager.position), total: this.num(pager.total) }) }] : [];
    return [
      { label: this.referenceLine(), link: ['/local-hiring', 'advert', this.advertKey()] },
      { label: this.jobTitle(), link: ['/local-hiring', this.jobId] },
      ...place,
    ];
  });

  // ── The documents as small sheets ──

  kindOfDocument(att: AttachmentCheckRow | null, title: string, received: boolean): DocKind {
    return received ? docKind(att?.docType, title) : 'none';
  }

  /** A finding's status as the page's tones and icons. */
  toneOf(status: FindingStatus): 'good' | 'wait' | 'bad' | 'plain' {
    return ({ intact: 'good', review: 'wait', missing: 'bad', none: 'plain' } as const)[status];
  }

  iconOf(status: FindingStatus): IconName {
    return ({ intact: 'check', review: 'warn', missing: 'close', none: 'minus' } as const)[status];
  }

  /** A finding or a file the person opened: the documents come back in place of the form. */
  open(f: Finding) {
    this.pageTab.set('matching');
    this.select(f);
    this.revealPanel();
  }

  openFile(tab: DocTab) {
    this.pageTab.set('matching');
    this.showFile(tab);
  }

  /** The document a finding is about, for its file name and its upload; null for a requirement. */
  readonly selectedDocument = computed(() => {
    const f = this.selected();
    if (!f || this.isRequirementTile(f.tile)) return null;
    const { att, attIndex } = f.tile;
    return att ? { att, index: attIndex, uploadId: att.id || `doc-${attIndex + 1}` } : null;
  });

  askSelected(f: Finding) {
    if (this.isRequirementTile(f.tile)) {
      if (f.tile.row) this.askRequirement(f.tile.row, f.tile.rowIndex);
    } else if (f.tile.att) {
      this.askDocument(f.tile.att, f.tile.attIndex);
    }
  }

  // ── The decision ──

  // ── The verdict bar: it fills in the screening and review panel (oracle-decision) and asks it to confirm ──

  /** Documents to ask the applicant for, by finding: they go into the note for the reviewer. */
  protected readonly asked = signal<ReadonlyMap<string, string>>(new Map());
  /** Only the panel's confirm window is showing. */
  protected readonly asking = signal(false);

  protected readonly barCard = computed(() => {
    const card = this.decision()?.shownCard() ?? 'loading';
    return !this.mayEdit() && (card === 'screen' || card === 'review') ? 'watch' : card;
  });

  protected askFor(f: Finding): void {
    const decision = this.decision();
    if (!decision) return;
    decision.choose('Correct Personal Data');
    this.setAsked(new Map(this.asked()).set(f.key, this.docTile(f).doc.title));
  }

  protected dontAskFor(f: Finding): void {
    const next = new Map(this.asked());
    next.delete(f.key);
    this.setAsked(next);
  }

  private setAsked(next: ReadonlyMap<string, string>): void {
    const decision = this.decision();
    if (!decision) return;
    const note = decision.comment().trim();
    const own = !!note && !note.startsWith(ASK_PREFIX);
    this.asked.set(next);
    if (own) return;
    decision.comment.set(next.size ? `${ASK_PREFIX}${[...next.values()].join(', ')}.` : '');
    if (!next.size && decision.choice() === 'Correct Personal Data') decision.clear();
  }

  protected send(): void {
    const decision = this.decision();
    if (!decision?.canSend()) return;
    decision.confirming.set('screen');
    this.asking.set(true);
  }

  protected review(action: 'A' | 'SB'): void {
    const decision = this.decision();
    if (!decision?.canReview()) return;
    void decision.openReview(action);
    this.asking.set(true);
  }

  /** The line under "Your verdict": what stops the send, else what is left to look at. */
  protected readonly verdictHint = computed((): { text: string; bad: boolean } => {
    const decision = this.decision();
    if (!decision) return { text: '', bad: false };
    const line = (key: string, params?: Record<string, string>, bad = false) => ({ text: this.translate(`applicantPage.bar.${key}`, params), bad });
    if (decision.choice()) {
      if (decision.previewError()) return { text: decision.previewError(), bad: true };
      if (decision.commentNotEnglish()) return { text: decision.englishOnly(), bad: true };
      const preview = decision.preview();
      if (preview && !preview.sendingEnabled) return line('off', undefined, true);
      if (!decision.comment().trim()) return line('writeNote');
    }
    const state = decision.state();
    if (state?.stage === 'sentBack') return line('sentBack', { comment: state.review?.comment || '' }, true);
    if (this.asked().size) return line('asks', { n: this.num(this.asked().size) });
    const left = this.toCheck().filter((f) => !f.verified).length;
    return left ? line('left', { n: this.num(left) }) : line('checked');
  });

  /** The word under a name in the list. */
  protected railWord(f: Finding): string {
    if (this.asked().has(f.key)) return this.translate('applicantPage.rail.asked');
    if (f.verified) return this.translate('applicantPage.rail.accepted');
    return this.isRequirementTile(f.tile) ? this.requirementWord(f.tile) : this.documentWord(f.tile);
  }

  protected railMark(f: Finding): { icon: IconName; tone: string } {
    if (this.asked().has(f.key)) return { icon: 'clock', tone: 'good' };
    return { icon: this.iconOf(f.status), tone: this.toneOf(f.status) };
  }

  /** The AI verdict's colour in the page's colour language. */
  verdictTone(): Tone {
    const tone = this.verdictOf().tone;
    return tone === 'good' ? 'good' : tone === 'wait' ? 'check' : tone === 'bad' ? 'bad' : 'neutral';
  }

  /** The Oracle sync chip: when the applicant was last read from (or sent to) Oracle, and the badge. */
  syncChip(): { time: string; label: string; tone: Tone } | null {
    const record = this.record();
    if (!record) return null;
    const status = record.oracleSyncStatus || '';
    // An applicant added in the app is in no Oracle: the chip only says when it was approved here.
    if (record.source !== 'hr' && status !== 'Synced') return null;
    const time = this.hrReadAt() || (record.oracleSyncTime || '').trim();
    const tone: Tone = status === 'Synced' ? 'good' : status === 'Failed' ? 'bad' : status === 'Pending' ? 'check' : 'neutral';
    const label = status ? this.translate(`applicantPage.sync.${status}`) : '';
    return time || label ? { time, label, tone } : null;
  }

  /** A finding's tile as the kind it is, for the template. */
  reqTile(f: Finding): RequirementTile {
    return f.tile as RequirementTile;
  }

  docTile(f: Finding): DocumentTile {
    return f.tile as DocumentTile;
  }

  /** The line above the header: the job's reference and its advert, as the advert names it. */
  referenceLine(): string {
    const job = this.job();
    if (!job) return '';
    return [job.referenceCode, this.pick(job.campaignTitle, job.campaignTitleAr)].filter((part) => !!(part || '').trim()).join(' · ');
  }

  /** A section has no finding under the filter: it says so. */
  isRequirementTile(tile: RequirementTile | DocumentTile): tile is RequirementTile {
    return 'rule' in tile;
  }

  /** A tile's label: the advert's own wording, in the page's language. */
  tileLabel(tile: RequirementTile | DocumentTile): string {
    if ('rule' in tile) return this.pick(tile.rule.label, tile.rule.labelAr);
    return this.pick(tile.doc.title, tile.doc.titleAr);
  }

  /** The word under a requirement's value: met, to check, not met, or not checked yet. */
  requirementWord(tile: RequirementTile): string {
    const key = { good: 'met', check: 'check', bad: 'notMet', neutral: 'notChecked' }[tile.tone];
    return this.translate(`applicantPage.tile.${key}`);
  }

  documentWord(tile: DocumentTile): string {
    return this.translate(`applicantPage.doc.${tile.state}`);
  }

  /** The line under a document's state: the AI's note on it, else what the advert says of it. */
  documentNote(tile: DocumentTile): string {
    if (tile.att) {
      const note = this.pick(tile.att.aiNote, tile.att.aiNoteAr);
      if (note) return note;
    }
    return this.pick(tile.doc.description, tile.doc.descriptionAr);
  }

  /** The tone of a document that is no advert item (an extra file). */
  private attTone(att: AttachmentCheckRow): Tone {
    if (att.hasConflict || att.severity === 'critical') return 'bad';
    if (att.status === 'Intact') return 'good';
    return 'check';
  }

  // ── The document panel ──

  /** On a single column the panel is under the sections: it scrolls into view when a document opens. */
  private revealPanel() {
    const side = this.host.querySelector<HTMLElement>('[data-side]');
    if (!side) return;
    const rect = side.getBoundingClientRect();
    if (rect.top > window.innerHeight * 0.6) side.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  /** A document of the applicant in the panel: its finding when it is an advert item, else as a file. */
  async openDoc(tab: DocTab, page?: number) {
    const finding = this.findings().find((f) => {
      const t = this.isRequirementTile(f.tile) ? null : this.documentTab(f.tile);
      return t?.ref === tab.ref;
    });
    if (finding) {
      this.selectedKey.set(finding.key);
      this.panelTab.set(tab);
    } else {
      this.selectedKey.set(`file:${tab.ref}`);
      this.panelTab.set(tab);
    }
    this.revealPanel();
    await this.loadDocument(tab.att, tab.index, tab.extra, page);
  }

  private async loadDocument(att: AttachmentCheckRow, idx: number, extra: boolean, page?: number) {
    if (!att.fileUri) {
      this.toastService.show(
        this.translationService.language() === 'ar' ? 'لم يصل ملف لهذا المستند بعد' : 'No file has been received for this document yet',
        'info'
      );
      return;
    }
    const docId = att.id || `${extra ? 'extra' : 'doc'}-${idx + 1}`;
    const key = `${docId}|${att.fileUri}`;
    if (key === this.viewerKey && !page && (this.viewerPdf() || this.viewerPlain() || this.viewerLoading())) {
      this.activeViewerDoc.set(att);
      this.applyPendingIssue();
      return;
    }
    this.viewerKey = key;
    this.activeViewerDoc.set(att);
    this.viewerDocId.set(docId);
    this.viewerZoom.set(PDF_FIT_ZOOM);
    this.viewerPage.set(page && page > 0 ? page : 1);
    this.viewerIssues.set([]);
    this.viewerBoxes.set([]);
    this.activeIssue.set(null);
    this.viewerPdf.set(null);
    const sheet = /\.(xlsx|xlsm|xls|ods|csv)$/i.test(att.fileName || '') || /spreadsheet|excel|text\/csv/i.test(att.mimeType || '');
    this.viewerPlain.set(sheet);
    if (sheet) {
      this.viewerLoading.set(false);
      return;
    }
    this.viewerLoading.set(true);

    try {
      // as_pdf: the same converted PDF the backend measured the boxes on (images are wrapped into a PDF page).
      const [pdf, hlRes] = await Promise.all([
        firstValueFrom(this.api.fetchArrayBuffer(`${this.api.getApplicantDocumentFileUrl(this.jobId, this.applicantId, docId)}?as_pdf=true`)),
        firstValueFrom(this.api.getApplicantDocumentHighlights(this.jobId, this.applicantId, docId)).catch(() => ({ issues: [], highlights: [] })),
      ]);
      if (this.viewerKey !== key) return; // another document was opened meanwhile
      const issues = hlRes?.issues || [];
      const boxes = (hlRes?.highlights || [])
        .filter((h) => typeof h.issueIndex === 'number' && h.page)
        .map((h) => ({ page: h.page, x: h.x, y: h.y, width: h.width, height: h.height, issueIndex: h.issueIndex, id: String(h.issueIndex), color: SEVERITY_COLOR[h.severity] }));
      this.viewerIssues.set(issues);
      this.viewerBoxes.set(boxes);
      // Open on the value a tile asked for, else on the first located problem (red, then amber), like the
      // Contract Reviewer opens on a finding; a citation opens at its page, with no problem selected.
      if (!page && !this.applyPendingIssue()) {
        const located = new Set(boxes.map((b) => b.issueIndex));
        const first = ['critical', 'warning'].map((s) => issues.findIndex((iss, i) => iss.severity === s && located.has(i))).find((i) => i >= 0);
        this.activeIssue.set(first ?? null);
      }
      this.viewerPdf.set(pdf && pdf.byteLength > 0 ? pdf : null);
      if (!pdf || !pdf.byteLength) this.viewerPlain.set(true);
    } catch {
      if (this.viewerKey !== key) return;
      // No PDF of it (415 with the reason): the viewer shows it its own way, else says why and offers the download.
      this.viewerPlain.set(true);
    } finally {
      if (this.viewerKey === key) this.viewerLoading.set(false);
    }
  }

  /** Selects the value a requirement tile asked for, when the document has it located. */
  private applyPendingIssue(): boolean {
    const wanted = this.pendingIssue;
    this.pendingIssue = null;
    if (!wanted) return false;
    const located = this.locatedIssues();
    const index = this.viewerIssues().findIndex((iss, i) => located.has(i) && wanted.test(iss.label));
    if (index < 0) return false;
    this.activeIssue.set(index);
    return true;
  }

  /** Forgets the open document (another applicant, or its file went). */
  private closeDocument() {
    this.viewerKey = '';
    this.activeViewerDoc.set(null);
    this.viewerDocId.set('');
    this.viewerPlain.set(false);
    this.viewerPdf.set(null);
    this.viewerLoading.set(false);
    this.viewerIssues.set([]);
    this.viewerBoxes.set([]);
    this.activeIssue.set(null);
  }

  /** The larger viewer closed: the document stays in the side panel. */
  closeSideViewer() {
    this.viewerExpanded.set(false);
  }

  /** Saves the open document, as it was received, to the browser's downloads (as the file viewer does). */
  async downloadDocument(url: string, name: string) {
    if (this.downloading() || !url) return;
    this.downloading.set(true);
    try {
      const blob = await firstValueFrom(this.api.fetchBlob(url));
      const base = (name || 'document').replace(/[\\/:*?"<>|]+/g, '-').trim();
      const ext = extensionFor(blob.type);
      saveBlob(blob, /\.[a-z0-9]{1,5}$/i.test(base) || ext === 'bin' ? base : `${base}.${ext}`);
    } catch (err) {
      this.toastService.show(
        (await errorDetailAsync(err)) || (this.translationService.isRtl() ? 'تعذر تنزيل الملف' : 'Could not download the file'),
        'error'
      );
    } finally {
      this.downloading.set(false);
    }
  }

  /** Select an issue: its box is drawn strong and scrolled into view; the others stay lighter. */
  selectIssue(index: number) {
    if (!this.locatedIssues().has(index)) return;
    this.activeIssue.set(index);
  }

  setViewerZoom(z: number) {
    this.viewerZoom.set(Math.max(PDF_FIT_ZOOM / 4, Math.min(this.viewerMaxZoom(), Math.round(z))));
  }

  zoomInViewer() {
    this.setViewerZoom(this.viewerZoom() + 20);
  }

  zoomOutViewer() {
    this.setViewerZoom(this.viewerZoom() - 20);
  }

  // ── Ask Gemini ──

  /**
   * A row's ref, as the backend names it: its id, or, for a seeded row with none, its place
   * ("req-2", "doc-3", "extra-1"), as the page names an attachment it uploads to.
   */
  protected requirementRef(req: RequirementMatchRow, index: number): string {
    return (req as { id?: string }).id || `req-${index + 1}`;
  }

  /** A requirement tile's row ref: the applicant's row, else the advert item's own id. */
  protected tileRowRef(tile: RequirementTile): string {
    return tile.row ? this.requirementRef(tile.row, tile.rowIndex) : tile.rule.id || `rule-${tile.number}`;
  }

  protected documentRef(att: AttachmentCheckRow, index: number, extra = false): string {
    return att.id || `${extra ? 'extra' : 'doc'}-${index + 1}`;
  }

  protected docTileRef(tile: DocumentTile): string {
    return tile.att ? this.documentRef(tile.att, tile.attIndex) : tile.doc.id || `doc-${tile.number}`;
  }

  /** The chat's name for a text on the page (a targetId), for data-edit-target, spotlight and flash. */
  protected requirementTargetId(req: RequirementMatchRow, index: number, key: 'requirement_status' | 'requirement_result'): string {
    return targetId({ key, ref: this.requirementRef(req, index) });
  }

  protected documentTargetId(att: AttachmentCheckRow, index: number, key: 'document_status' | 'document_note', extra = false): string {
    return targetId({ key, ref: this.documentRef(att, index, extra) });
  }

  protected formTargetId(field: FormFieldPair): string {
    return targetId({ key: 'form_value', ref: field.labelKey });
  }

  /** The ref of the row the chat is on, in `section`; null when the whole section or nothing is in focus. */
  protected focusedRow(section: TalkSection): string | null {
    const context = this.talk.context();
    return context?.section === section ? (context.row ?? null) : null;
  }

  /** True while the chat is on a whole section: it glows. */
  protected focuses(section: TalkSection): boolean {
    const context = this.talk.context();
    return context?.section === section && context.row === undefined;
  }

  protected isSpotlit(id: string): boolean {
    return this.talk.spotlight() === id;
  }

  /** A text an edit just changed flashes green. */
  protected isApplied(id: string): boolean {
    return this.talk.appliedTargets().has(id);
  }

  protected askSummary(): void {
    this.talk.ask(this.summaryContext());
  }

  protected askRequirements(): void {
    this.talk.ask(this.requirementsContext());
  }

  protected askRequirement(req: RequirementMatchRow, index: number): void {
    this.talk.ask(this.requirementContext(req, index));
  }

  protected askAttachments(): void {
    this.talk.ask(this.attachmentsContext());
  }

  protected askDocument(att: AttachmentCheckRow, index: number, extra = false): void {
    this.talk.ask(this.documentContext(att, this.documentRef(att, index, extra)));
  }

  protected askForm(): void {
    this.talk.ask(this.formContext());
  }

  protected askApplicant(): void {
    this.talk.ask(null);
  }

  /**
   * Ask Gemini by words selected on the page: a new conversation about the row or section they
   * are in, with the words as its quote. Words across sections ask about the whole applicant.
   */
  protected askAt(ask: TalkAsk): void {
    this.talk.ask(ask.section ? this.contextAt(ask.section, ask.row) : null, ask.quote);
  }

  /** The focus of a section's row, or of the whole section when the spot is on no row. */
  private contextAt(section: TalkSection, row: string | null): TalkContext {
    switch (section) {
      case 'requirements': {
        const index = this.requirements().findIndex((req, i) => this.requirementRef(req, i) === row);
        return index >= 0 ? this.requirementContext(this.requirements()[index], index) : this.requirementsContext();
      }
      case 'attachments': {
        const found = this.documentByRef(row);
        return found ? this.documentContext(found.att, found.ref) : this.attachmentsContext();
      }
      case 'form':
        return this.formContext();
      default:
        return this.summaryContext();
    }
  }

  /**
   * The focus a stored question was asked from. A requirement's or a document's target names its
   * row, the AI summary's its section, a form value the form; a whole section is found by its
   * title, in the language it was asked in.
   */
  private contextFrom({ target, focusTitle }: AskedFrom): TalkContext | null {
    if (target) return this.contextOfTarget(target);
    const title = focusTitle?.trim();
    if (!title) return null;
    const titles = [this.requirementsContext(), this.attachmentsContext(), this.formContext()];
    // Conversations started before the page took the advert's headings name the sections by their old titles.
    const older: Array<[string, TalkContext]> = [
      [this.translate('applicantDetail.requirementsTitle'), titles[0]],
      [this.translate('applicantDetail.attachmentsTitle'), titles[1]],
      [this.translate('applicantDetail.form.title'), titles[2]],
    ];
    return (
      titles.find((context) => (context.focus?.title ?? context.label) === title) ??
      older.find(([name]) => name === title)?.[1] ??
      null
    );
  }

  private contextOfTarget(target: TalkTargetRef): TalkContext {
    switch (target.key) {
      case 'requirement_status':
      case 'requirement_result': {
        const index = this.requirements().findIndex((req, i) => this.requirementRef(req, i) === target.ref);
        return index >= 0 ? this.requirementContext(this.requirements()[index], index) : this.requirementsContext();
      }
      case 'document_status':
      case 'document_note': {
        const found = this.documentByRef(target.ref);
        return found ? this.documentContext(found.att, found.ref) : this.attachmentsContext();
      }
      case 'form_value':
        return this.formContext();
      default:
        return this.summaryContext();
    }
  }

  /** Shows the part of the page a section is on: the form is a tab of the page, the rest is on the matching tab. */
  private showSection(section: TalkSection): void {
    if (section === 'requirements') {
      if (!this.showsTable()) this.showRequirements();
      this.pageTab.set('matching');
    } else {
      this.pageTab.set(section === 'form' ? 'form' : 'matching');
    }
  }

  /** Every requirement as a table, in place of a document. */
  protected showRequirements(): void {
    this.pageTab.set('matching');
    this.selectedKey.set('requirements');
    this.commentText.set('');
    this.panelTab.set(null);
    this.pendingIssue = null;
    this.closeDocument();
  }

  /** The element a focus points at: its row, else its section. */
  private spot(context: TalkContext): HTMLElement | null {
    const section = this.host.querySelector<HTMLElement>(`[data-section="${context.section}"]`);
    if (!section || !context.row) return section;
    return section.querySelector<HTMLElement>(`[data-row="${CSS.escape(context.row)}"]`) ?? section;
  }

  /** Blurs the page around `target` (talk.focus.ts), or clears it; a new target scrolls into view. */
  private focusOn(target: HTMLElement | null): void {
    const entering = target !== null && target !== this.focusTarget;
    clearFocusBlur(this.dimmed);
    this.dimmed = [];
    this.focusTarget = null;
    const root = this.host.querySelector<HTMLElement>('.layout > .main');
    if (!target || !root?.contains(target)) return;
    this.dimmed = applyFocusBlur(target, root);
    this.focusTarget = target;
    if (entering) target.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  /** A citation names an attachment by its ref and a page: it opens in the side panel there. */
  private async openCited(ref: string, page: number): Promise<void> {
    const found = this.documentByRef(ref);
    const tab = found ? this.docTabs().find((t) => t.ref === found.ref) : null;
    if (!found?.att.fileName || !tab) {
      this.toastService.show(this.translate('talk.documentUnavailable'), 'warning');
      return;
    }
    await this.openDoc(tab, page || 1);
  }

  private requirements(): RequirementMatchRow[] {
    return this.applicant?.requirements ?? [];
  }

  /** A document of the page by its ref: an attachment, or one of the additional documents. */
  private documentByRef(ref: string | null): { att: AttachmentCheckRow; index: number; ref: string } | null {
    if (!ref || !this.applicant) return null;
    const attachments = this.applicant.attachments ?? [];
    const index = attachments.findIndex((att, i) => this.documentRef(att, i) === ref);
    if (index >= 0) return { att: attachments[index], index, ref };
    const extras = this.applicant.extraAttachments ?? [];
    const extra = extras.findIndex((att, i) => this.documentRef(att, i, true) === ref);
    return extra >= 0 ? { att: extras[extra], index: extra, ref } : null;
  }

  /** The AI summary: its text is the target. */
  private summaryContext(): TalkContext {
    return {
      section: 'summary',
      label: this.translate('applicantDetail.aiSummaryLabel').replace(/[:：]\s*$/, ''),
      target: SUMMARY_TARGET,
      focus: null,
      prompts: 'summary',
    };
  }

  /** Every requirement's result, as the section lists them. */
  private requirementsContext(): TalkContext {
    const text = this.requirements()
      .filter((req) => !isInternalRow(req))
      .map((req) => `${this.requirementLabel(req)}: ${req.value ?? ''} (${this.requirementStatus(req)})`)
      .join('\n');
    return focusContext('requirements', this.translate('applicantPage.sections.requirements'), text, 'requirements');
  }

  /** A requirement's row, opened on its status: its result is the row's other text. */
  private requirementContext(req: RequirementMatchRow, index: number): TalkContext {
    const ref = this.requirementRef(req, index);
    return {
      section: 'requirements',
      row: ref,
      label: this.translate('talk.focusRequirement', { name: this.requirementLabel(req) }),
      target: requirementTarget(ref),
      focus: null,
      prompts: 'requirementRow',
    };
  }

  /** Every document with its status and note, as the section and the side panel list them. */
  private attachmentsContext(): TalkContext {
    const rows = [...(this.applicant?.attachments ?? []), ...(this.applicant?.extraAttachments ?? [])];
    const text = rows
      .map((att) => `${att.title}: ${att.status}${att.aiNote ? ` (${att.aiNote})` : ''}`)
      .join('\n');
    return focusContext('attachments', this.translate('applicantPage.sections.documents'), text, 'attachments');
  }

  /** A document's row, opened on its note: its status is the row's other text when it has a file. */
  private documentContext(att: AttachmentCheckRow, ref: string): TalkContext {
    return {
      section: 'attachments',
      row: ref,
      label: this.translate('talk.focusDocument', { name: att.title }),
      target: documentTarget(ref),
      focus: null,
      prompts: 'documentRow',
    };
  }

  /** The form data, as the form tab shows it. */
  private formContext(): TalkContext {
    const fields = [...(this.applicant?.leftFormFields ?? []), ...(this.applicant?.rightFormFields ?? [])];
    const text = fields.map((field) => `${this.translate(field.labelKey)}: ${field.value}`).join('\n');
    return focusContext('form', this.translate('applicantDetail.form.title'), text, 'form');
  }

  private requirementLabel(req: RequirementMatchRow): string {
    return this.translationService.language() === 'ar' && req.labelAr ? req.labelAr : req.label;
  }

  private requirementStatus(req: RequirementMatchRow): string {
    if (req.passed) return 'Met';
    return req.severity === 'warning' ? 'Needs review' : 'Not met';
  }

  protected translate(key: string, params?: Record<string, string>): string {
    return this.translationService.translate(key, params);
  }

  /** A number in the page's digits, for the translations' parameters. */
  protected num(value: number): string {
    return String(this.translationService.translateNumbers(value));
  }
}

/** A section that is not one text the chat changes: its title and what the page shows of it. */
function focusContext(section: TalkSection, title: string, text: string, prompts: PromptSet): TalkContext {
  return { section, label: title, target: null, focus: { title, text }, prompts };
}
