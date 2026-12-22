import { TopBandComponent } from '../../layout/top-band/top-band.component';
import { ChangeDetectorRef, Component, DestroyRef, computed, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { ScrollToTopComponent } from '../../components/scroll-to-top/scroll-to-top.component';
import { RecruitmentDataService, RequirementVerdict } from '../../services/recruitment-data.service';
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
import { TONE_ICON, UI } from '../../components/ui';
import { PersonHeadComponent } from '../../components/person-head/person-head.component';
import { Crumb } from '../../components/page-crumbs/page-crumbs.component';
import { verdictChip } from './general-hiring';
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
  imports: [TopBandComponent, PersonHeadComponent, ViewOnlyTagComponent, ...UI, FormsModule, TranslatePipe, ScrollToTopComponent, PdfHighlightViewerComponent, ...PAGE_TALK_IMPORTS],
  providers: [TalkState],
  templateUrl: './cv-review.page.html',
  styles: [PAGE_TALK_STYLES, `
    .two { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; align-items: start; }
    .two[hidden] { display: none; }
    .doc { overflow: hidden; }
    .doc-head { display: flex; align-items: center; gap: 4px; min-height: 52px; padding: 6px 12px 6px 20px; border-bottom: 1px solid var(--td-line); }
    .doc-body { position: relative; height: 70vh; min-height: 420px; padding: 12px 8px; overflow: auto; background: var(--td-tray); }
    @media (max-width: 1023px) { .doc { order: 2; } }
    @media (min-width: 1024px) {
      .two { grid-template-columns: minmax(0, 13fr) minmax(0, 10fr); gap: 20px; }
      .doc { position: sticky; top: 16px; }
      .doc-body { height: calc(100vh - 100px); }
    }

    .needs { display: grid; gap: 12px; }
    @media (min-width: 640px) { .needs--many { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    .need { display: block; padding: 12px; border-radius: 10px; background: var(--td-warn-tint); }
    .need .td-field { border-color: var(--td-c2); }
    .need-note { display: block; margin-top: 6px; font-size: 13px; line-height: 1.4; color: var(--td-t2); }

    .min { display: flex; gap: 12px; padding-top: 12px; border-top: 1px solid var(--td-hair); font-size: 14px; }
    .flag { padding: 9px 12px; border-radius: 8px; font-size: 13px; }
    .flag[data-tone='bad'] { background: var(--td-bad-tint); color: var(--td-bad); }
    .flag[data-tone='wait'] { background: var(--td-warn-tint); color: var(--td-warn); }
    .xp { display: flex; flex-direction: column; gap: 10px; padding-top: 12px; border-top: 1px solid var(--td-hair); font-size: 14px; }
    .xp ol { display: flex; flex-direction: column; gap: 12px; margin: 0; padding: 0; list-style: none; }
    .xp li { position: relative; padding-inline-start: 22px; }
    .xp li::before { content: ''; position: absolute; inset-inline-start: 0; top: 5px; width: 10px; height: 10px; border-radius: 999px; background: var(--td-c1); }
    .xp li::after { content: ''; position: absolute; inset-inline-start: 4px; top: 19px; bottom: -14px; width: 2px; background: var(--td-track); }
    .xp li:last-child::after { display: none; }
    .xp li.is-out { opacity: 0.65; }
    .xp li.is-out::before { background: var(--td-t3); }

    .part + .part { margin-top: 14px; }
    .part-head { display: flex; align-items: center; justify-content: space-between; min-height: 34px; border-bottom: 1px solid var(--td-line); }
    .part-head > :first-child { font-size: 13px; font-weight: 600; color: var(--td-t2); cursor: pointer; }
    .part-head > :first-child:is(:hover, .is-on) { color: var(--td-accent-ink); }
    .field { display: grid; grid-template-columns: minmax(96px, 130px) minmax(0, 1fr) 22px 30px; align-items: center; gap: 4px 12px; min-height: 40px; padding-block: 2px; font-size: 14px; }
    @media (max-width: 639px) { .field { grid-template-columns: 84px minmax(0, 1fr) 22px 30px; column-gap: 8px; } }
    .field + .field { border-top: 1px solid var(--td-hair); }
    .field-name { color: var(--td-t2); }
    .field-value { padding: 6px 8px; margin-inline-start: -8px; border-radius: 6px; font-weight: 600; text-align: start; overflow-wrap: anywhere; line-height: 1.4; }
    .field-value:enabled { cursor: text; }
    .field-value:enabled:hover { background: var(--bg-hover); }
    .field-value.is-empty { font-weight: 400; color: var(--td-t3); }

    .counts { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; margin: 0 0 4px; }
    dd { margin: 0; font-size: 24px; font-weight: 700; letter-spacing: -0.02em; }
    dt { font-size: 13px; color: var(--td-t2); }
    .act { display: flex; gap: 10px; padding-block: 10px; border-top: 1px solid var(--td-hair); font-size: 14px; }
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
  protected readonly icons = TONE_ICON;
  protected readonly chipOf = (verdict: string | undefined) => verdictChip(verdict as RequirementVerdict);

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

  private readonly statusColor = (s: string) => (s === 'ok' ? '#008a7e' : s === 'warning' ? '#d99a16' : '#b83352');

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

  ngOnInit() {
    // The arrows on the band open another CV of the batch on this same page (?cvId=...).
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => void this.load());
  }

  private async load() {
    this.reset();
    const current = ++this.loading;
    this.batchId = this.route.snapshot.paramMap.get('id') || '';
    const queryCvId = this.route.snapshot.queryParamMap.get('cvId') || undefined;
    const cvIdParam = queryCvId || this.dataService.getBatchCv(this.batchId)?.id || '';
    // Ask Gemini about this CV: the backend reads its fields itself (page_talk.py).
    this.openTalk(cvIdParam);

    try {
      const remote = await firstValueFrom(this.api.getCvReview(this.batchId, cvIdParam));
      if (current !== this.loading) return;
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
        this.read.set(true);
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

  private readonly destroyRef = inject(DestroyRef);
  /** Which load is the current one: a slower answer for a CV already left is dropped. */
  private loading = 0;

  /** Nothing of the CV shown before stays while the next one loads. */
  private reset() {
    this.general.set(null);
    const hiring = this.sections.findIndex((section) => section.id === 'hiring');
    if (hiring >= 0) this.sections.splice(hiring, 1);
    this.sections.forEach((section) => section.fields.forEach((field) => Object.assign(field, { value: '', status: 'missing', boxes: undefined })));
    this.fieldPlaces.set([]);
    this.activeBoundingBoxes.set([]);
    this.activeFieldId.set(null);
    this.activeHighlightSection.set(null);
    this.editingFieldKey.set(null);
    this.activityHistory = [];
    this.cvPdf.set(null);
    this.cvPdfState.set('loading');
    this.found.set(true);
    this.read.set(false);
  }

  openApplication(act: ActivityHistoryItem) {
    if (act.jobId && act.applicantId) this.router.navigate(['/local-hiring', act.jobId, 'applicant', act.applicantId]);
  }

  /** Fetch the stored CV PDF (with auth) for the viewer; a CV without a file shows that instead. */
  private async loadCvPdf() {
    const id = this.cvId;
    this.cvPdfState.set('loading');
    try {
      const pdf = await firstValueFrom(this.api.fetchArrayBuffer(this.api.getCvDocumentUrl(this.batchId, this.cvId)));
      if (id !== this.cvId) return;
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
    this.editingFieldKey.set(null);
    const section = this.sections.find((s) => s.fields.includes(field));
    if (section) this.saveField(section, field, this.draftValue);
  }

  /** A value typed by a person: saved, and no longer waiting. */
  saveField(section: ReviewSection, field: ReviewFieldItem, value: string) {
    field.value = value.trim();
    if (field.value && field.status !== 'ok') field.status = 'ok';
    this.api.updateCvField(this.batchId, this.cvId, section.id, field.remoteKey ?? field.key, field.value).subscribe();
  }

  /** Whether the CV's own fields have arrived: until then none of them is "missing". */
  private readonly read = signal(false);

  /** The fields the AI was unsure of or did not find, while the profile is not confirmed. */
  protected pendingFields(): { section: ReviewSection; field: ReviewFieldItem }[] {
    if (!this.read() || this.isConfirmed()) return [];
    return this.sections.flatMap((section) => section.fields.filter((field) => field.status !== 'ok').map((field) => ({ section, field })));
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

  protected num(value: number): string {
    return this.translationService.translateNumbers(value);
  }

  protected subtitle(): string {
    if (!this.fileName) return '';
    return this.translationService.translate('cvReview.subtitle', {
      file: this.fileName, read: this.num(this.extractedFields), total: this.num(this.totalFields),
    });
  }

  /** General Hiring › the batch › the position (for a candidate placed under one). */
  protected crumbs(): Crumb[] {
    const batch = this.dataService.cvBatches().find((b) => b.id === this.batchId);
    const crumbs: Crumb[] = [
      { label: this.translationService.translate('workspace.tabs.cvExtraction'), link: ['/cv-extraction'] },
      { label: batch?.batchName || '…', link: ['/cv-extraction', this.batchId] },
    ];
    const position = this.general()?.position;
    if (position) crumbs.push({ label: position.designation, link: this.backRoute() });
    return crumbs;
  }

  /** The CVs before and after this one, among those of the batch (or of the candidate's position) that were read. */
  protected neighbours(): { index: number; total: number; previous?: string; next?: string } | null {
    const batch = this.dataService.cvBatches().find((b) => b.id === this.batchId);
    const here = batch?.cvsList.find((cv) => cv.id === this.cvId);
    if (!batch || !here) return null;
    const list = batch.cvsList.filter(
      (cv) => cv.id === here.id || ((cv.status === 'Completed' || cv.status === 'Needs Review') && (!batch.source || cv.positionId === here.positionId)),
    );
    const index = list.findIndex((cv) => cv.id === here.id);
    return list.length > 1 ? { index, total: list.length, previous: list[index - 1]?.id, next: list[index + 1]?.id } : null;
  }

  protected openCv(cvId: string | undefined) {
    if (cvId) this.router.navigate(['/cv-extraction', this.batchId, 'review'], { queryParams: { cvId } });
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
