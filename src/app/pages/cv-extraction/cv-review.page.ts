import { ChangeDetectorRef, Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { ScrollToTopComponent } from '../../components/scroll-to-top/scroll-to-top.component';
import { RecruitmentDataService } from '../../services/recruitment-data.service';
import { TalentDeskApiService, BoundingBoxDto } from '../../services/talentdesk-api.service';
import { PdfHighlightViewerComponent, PDF_FIT_ZOOM } from '../../components/pdf-highlight-viewer/pdf-highlight-viewer.component';
import { cvScope } from '../../services/talk.service';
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

export interface ReviewFieldItem {
  key: string;
  labelKey: string;
  value: string;
  placeholderKey?: string;
  status: 'ok' | 'warning' | 'missing';
  /** Where the value sits in the CV PDF (from the backend). */
  boxes?: BoundingBoxDto[];
  /** General Hiring: the field's key on the server (the page's key has a prefix, so it never meets the classic ones). */
  remoteKey?: string;
  /** General Hiring: where the value came from (the passport, the date of birth, the count) or why it is to check. */
  note?: string;
}

/** General Hiring: the candidate's position, its check against the minimums, and how the experience was counted. */
export interface GeneralReviewInfo {
  position: { designation: string; code: string; minDegree: string; minExperience: string } | null;
  check: {
    overall?: string;
    degree?: { verdict?: string; asked?: string; reason?: string };
    experience?: { verdict?: string; asked?: string; counted?: string; reason?: string };
    flags?: string[];
  };
  experience: {
    text?: string;
    floor?: string | null;
    notes?: string[];
    periods?: { employer: string; title: string; start: string; end: string; excluded: string; note: string; countedFrom?: string | null }[];
  } | null;
  error: string;
  sourceFiles: { name: string; embedded: boolean }[];
}

/** Workbook columns the review page names in the page's language; any other column keeps its own header. */
const GENERAL_ROLE_LABELS = new Set([
  'name', 'designation', 'gender', 'nationality', 'age', 'dateOfBirth', 'degree', 'awardedYear', 'totalExperience',
  'currentEmployer', 'currentCountry', 'currentCity', 'agent', 'email', 'phone', 'remarks',
]);

export interface ReviewSection {
  id: string;
  titleKey: string;
  fields: ReviewFieldItem[];
}

/** The badge colours of a requirement verdict on the review page. */
export function reviewVerdictClass(verdict: string | undefined): string {
  if (verdict === 'met') return 'bg-emerald-500/15 border-emerald-500/25 text-emerald-500';
  if (verdict === 'notMet') return 'bg-rose-500/15 border-rose-500/25 text-rose-500';
  if (verdict === 'check') return 'bg-amber-500/15 border-amber-500/25 text-amber-500';
  return 'border-[var(--border-card)] text-[var(--text-muted)]';
}

export interface ActivityHistoryItem {
  id: string;
  text: string;
  date: string;
  type: 'batch' | 'application';
  batchId?: string;
  cvId?: string;
  jobId?: string;
  applicantId?: string;
}

@Component({
  selector: 'app-cv-review-page',
  standalone: true,
  imports: [ViewOnlyTagComponent, CommonModule, FormsModule, TranslatePipe, ScrollToTopComponent, PdfHighlightViewerComponent, ...PAGE_TALK_IMPORTS],
  providers: [TalkState],
  templateUrl: './cv-review.page.html',
  styles: [PAGE_TALK_STYLES, `
    .surface-card {
      background: var(--bg-card);
      border: 1px solid var(--border-card);
    }

    /* The three tiles: a tinted card each, its icon in the tile's colour. */
    .kpi-row {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 12px;
    }

    .kpi-tile {
      --tone: 56, 189, 248;
      --tone-text: #7dd3fc;
      position: relative;
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 14px 16px;
      border-radius: 12px;
      overflow: hidden;
      border: 1px solid rgba(var(--tone), 0.28);
      background: linear-gradient(135deg, rgba(var(--tone), 0.16), rgba(var(--tone), 0.03) 70%), var(--bg-card);
    }

    .kpi-tile::after {
      content: '';
      position: absolute;
      inset-inline-end: -18px;
      top: -18px;
      width: 72px;
      height: 72px;
      border-radius: 999px;
      background: radial-gradient(circle, rgba(var(--tone), 0.22), transparent 70%);
      pointer-events: none;
    }

    .kpi-tile[data-tone='violet'] { --tone: 167, 139, 250; --tone-text: #c4b5fd; }
    .kpi-tile[data-tone='ok'] { --tone: 34, 197, 94; --tone-text: #4ade80; }
    .kpi-tile[data-tone='amber'] { --tone: 245, 158, 11; --tone-text: #fbbf24; }
    :host-context(.light) .kpi-tile { --tone-text: #0369a1; }
    :host-context(.light) .kpi-tile[data-tone='violet'] { --tone-text: #6d28d9; }
    :host-context(.light) .kpi-tile[data-tone='ok'] { --tone-text: #15803d; }
    :host-context(.light) .kpi-tile[data-tone='amber'] { --tone-text: #b45309; }

    .kpi-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      width: 38px;
      height: 38px;
      border-radius: 11px;
      color: var(--tone-text);
      background: rgba(var(--tone), 0.18);
      box-shadow: inset 0 0 0 1px rgba(var(--tone), 0.3);
    }

    .kpi-icon svg {
      width: 19px;
      height: 19px;
    }

    .kpi-label {
      font-size: 11px;
      color: var(--text-secondary);
    }

    .kpi-value {
      font-size: 20px;
      font-weight: 600;
      line-height: 1.25;
      color: var(--tone-text);
    }

    /* The minimum requirements: a card tinted by the overall verdict, one coloured block per minimum,
       and the counted jobs as a timeline. */
    .req-card {
      --tone: 148, 163, 184;
      --tone-text: var(--text-secondary);
      display: flex;
      flex-direction: column;
      gap: 14px;
      padding: 18px;
      border: 1px solid var(--border-card);
      border-top: 3px solid rgba(var(--tone), 0.85);
      background: linear-gradient(180deg, rgba(var(--tone), 0.09), transparent 140px), var(--bg-card);
    }

    [data-tone='ok'] { --tone: 34, 197, 94; --tone-text: #4ade80; }
    [data-tone='bad'] { --tone: 244, 63, 94; --tone-text: #fb7185; }
    [data-tone='warn'] { --tone: 245, 158, 11; --tone-text: #fbbf24; }
    :host-context(.light) [data-tone='ok'] { --tone-text: #15803d; }
    :host-context(.light) [data-tone='bad'] { --tone-text: #be123c; }
    :host-context(.light) [data-tone='warn'] { --tone-text: #b45309; }

    .req-head {
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .req-head-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      width: 38px;
      height: 38px;
      border-radius: 11px;
      color: var(--tone-text);
      background: rgba(var(--tone), 0.16);
      box-shadow: inset 0 0 0 1px rgba(var(--tone), 0.3);
    }

    .req-head-icon svg {
      width: 20px;
      height: 20px;
    }

    .req-code {
      padding: 0 6px;
      border-radius: 5px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 10px;
      color: #7dd3fc;
      border: 1px solid rgba(56, 189, 248, 0.35);
      background: rgba(56, 189, 248, 0.08);
      white-space: nowrap;
    }

    :host-context(.light) .req-code { color: #0369a1; }

    .req-verdict,
    .req-pill {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      flex-shrink: 0;
      border-radius: 999px;
      font-weight: 600;
      color: var(--tone-text);
      background: rgba(var(--tone), 0.15);
      border: 1px solid rgba(var(--tone), 0.35);
      white-space: nowrap;
    }

    .req-verdict {
      padding: 5px 12px;
      font-size: 12px;
    }

    .req-pill {
      padding: 2px 8px;
      font-size: 10.5px;
    }

    .req-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 10px;
    }

    .req-item {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 12px 14px;
      border-radius: 10px;
      border: 1px solid rgba(var(--tone), 0.28);
      border-inline-start: 3px solid rgba(var(--tone), 0.85);
      background: rgba(var(--tone), 0.06);
    }

    .req-item-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      width: 24px;
      height: 24px;
      border-radius: 7px;
      color: var(--tone-text);
      background: rgba(var(--tone), 0.16);
    }

    .req-item-icon svg {
      width: 14px;
      height: 14px;
    }

    .req-note {
      padding: 8px 12px;
      border-radius: 8px;
      font-size: 11px;
      color: var(--tone-text);
      background: rgba(var(--tone), 0.1);
      border: 1px solid rgba(var(--tone), 0.25);
    }

    .xp {
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding: 14px;
      border-radius: 10px;
      background: rgba(56, 189, 248, 0.05);
      border: 1px solid rgba(56, 189, 248, 0.18);
    }

    .xp-head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }

    .xp-total {
      font-size: 16px;
      font-weight: 600;
      color: #7dd3fc;
    }

    :host-context(.light) .xp-total { color: #0369a1; }

    .xp-line {
      display: flex;
      flex-direction: column;
      gap: 10px;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    .xp-line li {
      position: relative;
      padding-inline-start: 20px;
    }

    .xp-line li::before {
      content: '';
      position: absolute;
      inset-inline-start: 4px;
      top: 14px;
      bottom: -12px;
      width: 1px;
      background: rgba(56, 189, 248, 0.3);
    }

    .xp-line li:last-child::before {
      display: none;
    }

    .xp-dot {
      position: absolute;
      inset-inline-start: 0;
      top: 4px;
      width: 9px;
      height: 9px;
      border-radius: 999px;
      background: #38bdf8;
      box-shadow: 0 0 0 3px rgba(56, 189, 248, 0.2);
    }

    .xp-line li.is-out {
      opacity: 0.6;
    }

    .xp-line li.is-out .xp-dot {
      background: var(--text-muted);
      box-shadow: none;
    }

    .xp-dates {
      flex-shrink: 0;
      padding: 1px 8px;
      border-radius: 999px;
      font-size: 10.5px;
      color: var(--text-secondary);
      background: var(--bg-table-header);
      white-space: nowrap;
    }

    .xp-rule {
      display: flex;
      align-items: flex-start;
      gap: 6px;
      font-size: 11px;
      line-height: 1.5;
      color: var(--text-muted);
    }

    .xp-rule svg {
      width: 13px;
      height: 13px;
      flex-shrink: 0;
      margin-top: 2px;
    }


    .field-row {
      border-bottom: 1px solid var(--border-divider);
    }

    .field-row:last-child {
      border-bottom: none;
    }

    .editable-input {
      background: rgba(0, 0, 0, 0.22);
      border: 1px solid var(--border-card);
      color: var(--text-primary);
    }

    .editable-input:focus {
      outline: none;
      border-color: #0d7ecc;
    }

    :host-context(.light) .editable-input {
      background: #ffffff;
    }

    .pdf-toolbar {
      background: var(--bg-table-header);
      border-bottom: 1px solid var(--border-divider);
    }

    .ai-hl {
      background: #fde68a;
      color: #111827;
      padding: 0 3px;
      border-radius: 2px;
    }
  `],
})
export class CvReviewPage extends PageTalkHost implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private toastService = inject(ToastService);
  private dataService = inject(RecruitmentDataService);
  private readonly access = inject(AccessService);

  /** Not for someone the batch is shared with as a viewer. */
  protected mayEdit(): boolean {
    return this.access.mayEditBatch(this.dataService.cvBatches().find((b) => b.id === this.batchId));
  }
  private api = inject(TalentDeskApiService);
  private cdr = inject(ChangeDetectorRef);
  translationService = inject(TranslationService);

  batchId = '';
  cvId = '';
  activeHighlightSection = signal<string | null>(null);
  activeBoundingBoxes = signal<BoundingBoxDto[]>([]);
  candidateName = '';
  fileName = '';
  confidence: number | null = null;
  extractedFields = 0;
  totalFields = 0;
  foundCount = 0;
  applicationsCount = 0;
  cvUsed = false;
  /** False when the CV could not be loaded (deleted, or not this user's). */
  found = signal(true);
  isConfirmed = signal(false);
  /** General Hiring only: null for a CV of a batch made the old way. */
  general = signal<GeneralReviewInfo | null>(null);
  protected readonly reviewVerdictClass = reviewVerdictClass;

  /** The colour of a verdict: green met, red not met, amber to check, grey otherwise. */
  toneOf(verdict: string | undefined): string {
    if (verdict === 'met') return 'ok';
    if (verdict === 'notMet') return 'bad';
    if (verdict === 'check') return 'warn';
    return 'none';
  }

  verdictKey(verdict: string | undefined): string {
    switch (verdict) {
      case 'met': return 'generalHiring.verdict.met';
      case 'notMet': return 'generalHiring.verdict.notMet';
      case 'check': return 'generalHiring.verdict.check';
      case 'notEvaluated': return 'generalHiring.verdict.notEvaluated';
      default: return 'generalHiring.verdict.pending';
    }
  }
  zoomPercent = signal(PDF_FIT_ZOOM);
  maxZoom = signal(PDF_FIT_ZOOM);
  cvPdf = signal<ArrayBuffer | null>(null);
  cvPdfState = signal<'loading' | 'ready' | 'missing'>('loading');
  /** Boxes of the clicked section/field, in the viewer's format (amber like the legend). */
  /** Every extracted field that has a place in the CV (boxes computed by the backend at upload). */
  private fieldPlaces = signal<Array<{ id: string; sectionId: string; key: string; labelKey: string; status: string; boxes: BoundingBoxDto[] }>>([]);
  /** `${sectionId}.${fieldKey}` of the clicked field, or null (section click / nothing selected). */
  activeFieldId = signal<string | null>(null);

  private readonly statusColor = (s: string) => (s === 'ok' ? '#22c55e' : s === 'warning' ? '#f59e0b' : '#f43f5e');

  /** Clicked field (or section) drawn strong; amber for a whole section. */
  readonly cvHighlights = computed(() => {
    const f = this.fieldPlaces().find((p) => p.id === this.activeFieldId());
    const color = f ? this.statusColor(f.status) : '#f59e0b';
    return this.activeBoundingBoxes().map((b) => ({ ...b, color, id: this.activeFieldId() ?? 'section' }));
  });

  /** All other extracted fields, drawn lighter so every extracted value is visible in the CV at once. */
  readonly otherCvHighlights = computed(() =>
    this.fieldPlaces()
      .filter((p) => p.id !== this.activeFieldId())
      .flatMap((p) => p.boxes.map((b) => ({ ...b, id: p.id, color: this.statusColor(p.status) })))
  );

  /** Numbered marker beside each extracted field (number = order in the form), like Local Hiring's issue markers. */
  readonly cvMarkers = computed(() => {
    this.translationService.language(); // relabel on language switch
    return this.fieldPlaces().map((p, i) => ({
      id: p.id,
      page: p.boxes[0].page,
      y: Math.min(...p.boxes.filter((b) => b.page === p.boxes[0].page).map((b) => b.y)),
      num: String(i + 1),
      label: this.translationService.translate(p.labelKey),
      color: this.statusColor(p.status),
      active: p.id === this.activeFieldId(),
    }));
  });

  editingFieldKey = signal<string | null>(null);
  draftValue = '';

  readonly sections: ReviewSection[] = [
    {
      id: 'personal',
      titleKey: 'cvReview.sections.personal',
      fields: [
        { key: 'fullName', labelKey: 'cvReview.fields.fullName', value: '', status: 'missing' },
        { key: 'email', labelKey: 'cvReview.fields.email', value: '', status: 'missing' },
        { key: 'phone', labelKey: 'cvReview.fields.phone', value: '', status: 'missing' },
        { key: 'location', labelKey: 'cvReview.fields.location', value: '', status: 'missing' },
        { key: 'nationality', labelKey: 'cvReview.fields.nationality', value: '', placeholderKey: 'cvReview.enterAfterChecking', status: 'missing' },
      ],
    },
    {
      id: 'experience',
      titleKey: 'cvReview.sections.experience',
      fields: [
        { key: 'currentRole', labelKey: 'cvReview.fields.currentRole', value: '', status: 'missing' },
        { key: 'dates', labelKey: 'cvReview.fields.dates', value: '', status: 'missing' },
        { key: 'previousRole', labelKey: 'cvReview.fields.previousRole', value: '', status: 'missing' },
        { key: 'freelanceDates', labelKey: 'cvReview.fields.freelanceDates', value: '', placeholderKey: 'cvReview.enterAfterChecking', status: 'missing' },
        { key: 'totalExperience', labelKey: 'cvReview.fields.totalExperience', value: '', status: 'missing' },
      ],
    },
    {
      id: 'education',
      titleKey: 'cvReview.sections.education',
      fields: [
        { key: 'degree', labelKey: 'cvReview.fields.degree', value: '', status: 'missing' },
        { key: 'university', labelKey: 'cvReview.fields.university', value: '', status: 'missing' },
        { key: 'graduationYear', labelKey: 'cvReview.fields.graduationYear', value: '', placeholderKey: 'cvReview.enterAfterChecking', status: 'missing' },
      ],
    },
    {
      id: 'skills', // must match the backend's section id (used for highlight lookups)
      titleKey: 'cvReview.sections.skillsLanguages',
      fields: [
        { key: 'skills', labelKey: 'cvReview.fields.skills', value: '', status: 'missing' },
        { key: 'languages', labelKey: 'cvReview.fields.languages', value: '', status: 'missing' },
        { key: 'certifications', labelKey: 'cvReview.fields.certifications', value: '', placeholderKey: 'cvReview.enterAfterChecking', status: 'missing' },
      ],
    },
  ];

  /** Where else the agent has seen this CV's person (other batches, job applications), from the backend. */
  activityHistory: ActivityHistoryItem[] = [];

  async ngOnInit() {
    this.batchId = this.route.snapshot.paramMap.get('id') || '';
    const queryCvId = this.route.snapshot.queryParamMap.get('cvId') || undefined;
    const cvIdParam = queryCvId || this.dataService.getBatchCv(this.batchId)?.id || '';
    // Ask Gemini about this CV: the backend reads its fields itself (page_talk.py).
    this.openTalk(cvIdParam);

    try {
      const remote = await firstValueFrom(this.api.getCvReview(this.batchId, cvIdParam));
      if (remote) {
        this.cvId = remote.id;
        this.openTalk(remote.id);
        this.candidateName = remote.candidate;
        this.fileName = remote.cvName;
        this.confidence = remote.confidence ?? null;
        this.extractedFields = remote.extractedFields;
        this.totalFields = remote.totalFields;
        this.foundCount = remote.foundCount ?? 1;
        this.applicationsCount = remote.applicationsCount ?? 0;
        this.cvUsed = Boolean(remote.cvUsed);
        this.activityHistory = Array.isArray(remote.activityHistory) ? remote.activityHistory : [];
        this.isConfirmed.set(remote.status === 'Completed');
        if (remote.general) {
          this.general.set({
            position: remote.position || null, check: remote.check || {}, experience: remote.experience || null,
            error: remote.error || '', sourceFiles: remote.sourceFiles || [],
          });
          const hiring = (remote.sections || []).find((sec: any) => sec?.id === 'hiring');
          const at = this.sections.findIndex((sec) => sec.id === 'hiring');
          if (at >= 0) this.sections.splice(at, 1);
          if (hiring) {
            this.sections.unshift({
              id: 'hiring',
              titleKey: 'generalHiring.review.hiringSection',
              fields: (hiring.fields || []).map((rf: any) => ({
                key: `gh_${rf.key}`,
                remoteKey: rf.key,
                labelKey: GENERAL_ROLE_LABELS.has(rf.role) ? `generalHiring.columns.${rf.role}` : rf.label || rf.key,
                value: rf.value ?? '',
                status: rf.status ?? 'ok',
                note: rf.note || '',
                boxes: Array.isArray(rf.bounding_boxes) ? rf.bounding_boxes : [],
              })),
            });
          }
        }
        if (Array.isArray(remote.sections) && remote.sections.length) {
          // Start from blank: a field the extraction didn't return stays empty.
          for (const sec of this.sections) {
            if (sec.id === 'hiring') continue;
            for (const f of sec.fields) {
              f.value = '';
              f.status = 'missing';
            }
          }
          for (const remoteSec of remote.sections) {
            if (remoteSec.id === 'hiring') continue;
            const localSec = this.sections.find((s) => s.id === remoteSec.id);
            if (localSec) {
              for (const rf of remoteSec.fields || []) {
                const lf = localSec.fields.find((f) => f.key === rf.key);
                if (lf) {
                  lf.value = rf.value ?? '';
                  lf.status = rf.status ?? 'ok';
                  lf.boxes = Array.isArray(rf.bounding_boxes) ? rf.bounding_boxes : [];
                }
              }
            }
          }
          this.fieldPlaces.set(
            this.sections.flatMap((sec) =>
              sec.fields
                .filter((f) => f.value && f.boxes?.length)
                .map((f) => ({ id: `${sec.id}.${f.key}`, sectionId: sec.id, key: f.key, labelKey: f.labelKey, status: f.status, boxes: f.boxes! }))
            )
          );
        }
        // Zoneless: the plain fields above change after an await, so the page must be told to show them.
        this.cdr.markForCheck();
        // A CV without a stored file (pdfUri empty): say so instead of requesting it and getting a 404.
        if (remote.pdfUri) void this.loadCvPdf();
        else this.cvPdfState.set('missing');
        return;
      }
    } catch {
      // Fallback to cached batch CV if direct call fails
    }

    const cv = this.dataService.getBatchCv(this.batchId, cvIdParam);
    if (cv) {
      this.cvId = cv.id;
      this.openTalk(cv.id);
      this.candidateName = cv.candidate;
      this.fileName = cv.cvName;
      this.confidence = cv.confidence ?? null;
      this.extractedFields = cv.extractedFields;
      this.totalFields = cv.totalFields;
      this.foundCount = cv.foundCount ?? 1;
      this.cvUsed = Boolean(cv.cvUsed);
      this.isConfirmed.set(cv.status === 'Completed');
      this.cdr.markForCheck();
      void this.loadCvPdf();
      return;
    }
    // Nothing to show: the CV was deleted or is not this user's.
    this.found.set(false);
    this.cvPdfState.set('missing');
    this.cdr.markForCheck();
  }

  openApplication(act: ActivityHistoryItem) {
    if (act.jobId && act.applicantId) this.router.navigate(['/local-hiring', act.jobId, 'applicant', act.applicantId]);
  }

  /** Fetch the stored CV PDF (with auth) for the viewer; a CV without a file shows that instead. */
  private async loadCvPdf() {
    this.cvPdfState.set('loading');
    try {
      const pdf = await firstValueFrom(this.api.fetchArrayBuffer(this.api.getCvDocumentUrl(this.batchId, this.cvId)));
      this.cvPdf.set(pdf.byteLength ? pdf : null);
      this.cvPdfState.set(pdf.byteLength ? 'ready' : 'missing');
    } catch {
      this.cvPdf.set(null);
      this.cvPdfState.set('missing');
    }
  }

  downloadCv() {
    const pdf = this.cvPdf();
    if (!pdf) return;
    const url = URL.createObjectURL(new Blob([pdf], { type: 'application/pdf' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: this.fileName.replace(/\.[^.]+$/, '') + '.pdf' });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url));
  }

  setZoom(z: number) {
    this.zoomPercent.set(Math.max(PDF_FIT_ZOOM / 4, Math.min(this.maxZoom(), Math.round(z))));
  }

  startEditing(field: ReviewFieldItem) {
    this.editingFieldKey.set(field.key);
    this.draftValue = field.value;
    setTimeout(() => {
      const el = document.getElementById(`edit-field-${field.key}`) as HTMLInputElement | null;
      el?.focus();
    }, 0);
  }

  commitEdit(field: ReviewFieldItem) {
    if (this.editingFieldKey() !== field.key) return;
    field.value = this.draftValue.trim();
    if (field.value && field.status !== 'ok') {
      field.status = 'ok';
    }
    this.editingFieldKey.set(null);
    const parentSec = this.sections.find((s) => s.fields.includes(field));
    if (parentSec) {
      this.api.updateCvField(this.batchId, this.cvId, parentSec.id, field.remoteKey ?? field.key, field.value).subscribe();
    }
  }

  async highlightSection(sectionId: string, fieldKey?: string) {
    this.activeHighlightSection.set(sectionId);
    this.activeFieldId.set(fieldKey ? `${sectionId}.${fieldKey}` : null);
    // Field boxes are already here from the review payload; only sections (or unplaced fields) need the API.
    const known = fieldKey && this.fieldPlaces().find((p) => p.id === `${sectionId}.${fieldKey}`);
    if (known) {
      this.activeBoundingBoxes.set(known.boxes);
      return;
    }
    try {
      const remoteKey = sectionId === 'hiring' && fieldKey ? fieldKey.replace(/^gh_/, '') : fieldKey;
      const res = await firstValueFrom(
        this.api.highlightCvSection(this.batchId, this.cvId, { section_id: sectionId, field_key: remoteKey })
      );
      this.activeBoundingBoxes.set(res.bounding_boxes || []);
    } catch {
      this.activeBoundingBoxes.set([]);
    }
  }

  /** Marker beside the CV clicked: select that field (its box goes strong), without opening the editor. */
  onCvMarkerClick(id: string) {
    const p = this.fieldPlaces().find((x) => x.id === id);
    if (p) void this.highlightSection(p.sectionId, p.key);
  }

  cancelEdit() {
    this.editingFieldKey.set(null);
  }

  /** A General Hiring candidate goes back to its position's candidates; an older batch's CV to the batch. */
  backRoute(): string[] {
    const batch = this.dataService.cvBatches().find((b) => b.id === this.batchId);
    if (!batch?.source) return ['/cv-extraction', this.batchId];
    const cv = batch.cvsList.find((c) => c.id === this.cvId);
    // The list's summary has no positions: its candidate's own position is trusted then.
    const placed = !!cv?.positionId && (!batch.positions || batch.positions.some((p) => p.id === cv.positionId));
    return ['/cv-extraction', this.batchId, 'positions', placed ? cv!.positionId! : 'none'];
  }

  backLabelKey(): string {
    return this.backRoute().includes('positions') ? 'cvReview.backToPosition' : 'cvReview.backToBatch';
  }

  goBackToBatch() {
    this.router.navigate(this.backRoute());
  }

  async confirmProfile() {
    this.isConfirmed.set(true);
    await this.dataService.confirmBatchCv(this.batchId, this.cvId);
    this.toastService.show(
      `${this.candidateName} — ${this.translationService.translate('cvReview.profileConfirmed')}`,
      'success'
    );
    this.router.navigate(this.backRoute());
  }

  zoomOut() {
    this.setZoom(this.zoomPercent() - 10);
  }

  zoomIn() {
    this.setZoom(this.zoomPercent() + 10);
  }

  // ── Ask Gemini ──

  /** The chat about the CV; another CV (the one the backend sent) starts over. */
  private openTalk(cvId: string): void {
    this.talk.openPage(cvScope(cvId), 'cv', pageWords('cv'));
  }

  protected sectionContext(section: ReviewSection): TalkContext {
    const t = (key: string) => this.translationService.translate(key);
    return pageContext(
      section.id,
      t(section.titleKey),
      section.fields.map((field) => this.fieldText(field)).join('\n'),
      'cvSection',
    );
  }

  protected fieldContext(section: ReviewSection, field: ReviewFieldItem): TalkContext {
    const t = (key: string) => this.translationService.translate(key);
    return pageContext(
      section.id,
      `${t(section.titleKey)} · ${t(field.labelKey)}`,
      this.fieldText(field),
      'cvField',
      field.key,
    );
  }

  protected talkContexts(): TalkContext[] {
    return this.sections.flatMap((section) => [
      this.sectionContext(section),
      ...section.fields.map((field) => this.fieldContext(section, field)),
    ]);
  }

  /** A field as the page shows it, with what its mark means. */
  private fieldText(field: ReviewFieldItem): string {
    const check =
      field.status === 'ok' ? 'Extracted' : field.status === 'warning' ? 'Needs review' : 'Not found in the CV';
    return rowText([[this.translationService.translate(field.labelKey), `${field.value || '—'} (${check})`]]);
  }
}
