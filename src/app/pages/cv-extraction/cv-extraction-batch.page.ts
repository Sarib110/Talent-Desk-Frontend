import { Component, ElementRef, HostListener, inject, OnInit, OnDestroy, signal, computed, effect, untracked, ViewChild } from '@angular/core';
import { HttpEventType } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { PagerComponent } from '../../components/pager/pager.component';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { WorkspaceHeaderService } from '../../services/workspace-header.service';
import { ExtractionBatchesService } from '../../services/extraction-batches.service';
import { BatchCvRecord, GeneralColumn, GeneralPosition, RecruitmentDataService } from '../../services/recruitment-data.service';
import { BatchShares, TalentDeskApiService } from '../../services/talentdesk-api.service';
import { saveBlob, saveCsv } from '../../services/file-save';
import {
  GENERAL_HIRING_ACCEPT,
  acceptedFiles,
  attachmentName,
  candidatesOf,
  cellValue,
  tableColumns,
  outcomes,
  verdictKey,
} from './general-hiring';
import { CompareCandidatesModalComponent, CompareCandidateItem } from '../../components/compare-candidates-modal/compare-candidates-modal.component';
import { batchScope } from '../../services/talk.service';
import { TalkState } from '../../components/talk/talk.state';
import { TalkContext, pageWords } from '../../components/talk/talk.models';
import {
  PAGE_TALK_IMPORTS,
  PAGE_TALK_STYLES,
  PageTalkHost,
  pageContext,
  rowText,
} from '../../components/talk/page-talk';
import { cvStatusHint } from '../../utils/status-info';
import { TONE_ICON, UI, cellsOf } from '../../components/ui';
import { BandActionsDirective } from '../../layout/workspace-header/band-actions.directive';
import { dayLabel } from '../../utils/day';
import { AccessService } from '../../services/access.service';
import { ViewOnlyTagComponent } from '../../components/view-only-tag.component';
import { BatchShareComponent } from '../../components/batch-share/batch-share.component';

/** A CV of the batch (General Hiring candidates carry their workbook row, filled columns and check too). */
export type BatchCvItem = BatchCvRecord;

/** The confidence filter's bands: the filter and its labels both read these. */
const HIGH_CONFIDENCE = 95;
const MEDIUM_CONFIDENCE = 85;

@Component({
  selector: 'app-cv-extraction-batch-page',
  standalone: true,
  imports: [ViewOnlyTagComponent, BatchShareComponent, BandActionsDirective, ...UI, FormsModule, RouterLink, TranslatePipe, PagerComponent, CompareCandidatesModalComponent, ...PAGE_TALK_IMPORTS],
  providers: [TalkState],
  templateUrl: './cv-extraction-batch.page.html',
  styles: [PAGE_TALK_STYLES, `
    .tops { display: grid; gap: 16px; }
    @media (min-width: 1000px) {
      .tops { grid-template-columns: minmax(0, 5fr) minmax(0, 3fr); }
      .tops--one { grid-template-columns: minmax(0, 1fr); }
    }
    .big > span { height: 20px; }
    .big--few > span { height: 40px; }
    .share { display: flex; align-items: center; gap: 10px; min-height: 45px; }
    .share + .share { border-top: 1px solid var(--td-hair); }

    .cvs { --cols: 16px minmax(0, 2.6fr) minmax(0, 1.5fr) minmax(0, 1.8fr) 126px 124px 176px; }
    .positions { --cols: minmax(0, 2fr) minmax(0, 1.6fr) minmax(0, 1.2fr) minmax(0, 3fr) 16px; }
    .positions .td-row { padding: 12px 20px; }
    .positions .td-rows-head { padding-inline: 20px; }
    .wraps { white-space: normal; }
    .loose { grid-column: span 2; }
    .exp { display: grid; grid-template-columns: minmax(40px, 110px) auto; align-items: center; justify-content: start; gap: 10px; }
    .exp b { font-weight: 600; white-space: nowrap; }
    .add-position { display: grid; gap: 12px; padding: 16px 20px; border-top: 1px solid var(--td-line); }
    @media (max-width: 1199.98px) {
      .skills { display: none; }
      .cvs { --cols: 16px minmax(0, 2.6fr) minmax(0, 1.4fr) 126px 124px 176px; }
    }
    @media (min-width: 900px) {
      .add-position { grid-template-columns: 2fr 1fr 1.5fr 1.5fr; }
      .add-position > :last-child { grid-column: 1 / -1; }
    }
    @container rows (max-width: 819px) {
      .cvs .pick { position: absolute; inset-inline-end: 16px; top: 16px; width: 18px; height: 18px; }
      .cvs .td-who { padding-inline-end: 32px; }
      .td-hide-card { display: none; }
      .exp { grid-template-columns: 90px auto; }
    }
  `],
})
export class CvExtractionBatchPage extends PageTalkHost implements OnInit, OnDestroy {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private headerService = inject(WorkspaceHeaderService);
  private batchesService = inject(ExtractionBatchesService);
  private dataService = inject(RecruitmentDataService);
  private toastService = inject(ToastService);
  private api = inject(TalentDeskApiService);
  translationService = inject(TranslationService);

  /** The status's one-sentence explanation, shown on hover (utils/status-info.ts). */
  statusHint(status: string | null | undefined): string {
    return cvStatusHint(status, this.translationService.language());
  }

  batchId = '';
  batchTitle = '';
  batchPosition = '';
  batchDepartment = '';
  batchDetailsLine = '';
  batchCode = '';
  batchCreatedLine = '';
  batchStatus = '';
  /** False when the batch could not be loaded (deleted, or not this user's). */
  found = signal(true);

  batchIdSignal = signal('');

  /** Live: on each background reload this batch is read again. */
  private readonly live = effect(() => {
    if (this.dataService.tick() === 0) return;
    untracked(() => {
      if (this.batchId && this.found()) void this.dataService.loadBatchDetail(this.batchId, true);
    });
  });

  // ── General Hiring: positions, the workbook's columns, more files, the download ──

  protected readonly accept = GENERAL_HIRING_ACCEPT;
  protected readonly verdictKey = verdictKey;
  @ViewChild('filePicker') private filePicker?: ElementRef<HTMLInputElement>;

  readonly batchRecord = computed(() => this.dataService.cvBatches().find((b) => b.id === this.batchIdSignal()));
  protected readonly access = inject(AccessService);
  /** Not for someone the batch is shared with as a viewer. */
  readonly mayEdit = computed(() => this.access.mayEditBatch(this.batchRecord()));
  protected readonly sharing = signal(false);
  /** A batch made from dropped files (General Hiring); batches made the old way keep their old page. */
  readonly isGeneral = computed(() => !!this.batchRecord()?.source);
  readonly columns = computed<GeneralColumn[]>(() => tableColumns(this.batchRecord()?.columns));
  readonly positionsCount = computed(() => this.batchRecord()?.positions?.length || 0);
  readonly processingCount = computed(() => this.allCvs().filter((c) => c.status === 'Processing').length);
  readonly noCvCount = computed(() => this.allCvs().filter((c) => c.status === 'No CV').length);
  readonly failedCount = computed(() => this.allCvs().filter((c) => c.status === 'Failed').length);
  readonly withCvCount = computed(() => this.allCvs().filter((c) => c.status !== 'No CV').length);
  readonly readCount = computed(() => this.withCvCount() - this.processingCount());
  readonly readPercent = computed(() => (this.withCvCount() ? Math.round((100 * this.readCount()) / this.withCvCount()) : 0));
  /** The position cards (and one for candidates under none), found by name, code or minimums when there are many. */
  readonly positionQuery = signal('');
  readonly positionCards = computed(() => {
    this.translationService.language();
    const positions = this.batchRecord()?.positions || [];
    const cvs = this.allCvs();
    const card = (id: string, position: GeneralPosition | null) => {
      const list = candidatesOf(id, positions, cvs);
      return {
        id,
        position,
        title: position ? position.designation : this.t('generalHiring.positions.unplacedTitle'),
        code: position?.code || '',
        total: list.length,
        parts: this.outcomeParts(list),
      };
    };
    const cards = positions.map((p) => card(p.id, p));
    if (candidatesOf('none', positions, cvs).length) cards.push(card('none', null));
    const q = this.positionQuery().trim().toLowerCase();
    if (!q) return cards;
    return cards.filter((c) => [c.title, c.code, c.position?.minDegree, c.position?.minExperience].join(' ').toLowerCase().includes(q));
  });

  renaming = signal(false);
  nameDraft = signal('');
  addingFiles = signal(false);
  downloading = signal(false);
  addingPosition = signal(false);
  editingPositionId = signal<string | null>(null);
  positionDraft = { designation: '', code: '', minDegree: '', minExperience: '' };
  private poll?: ReturnType<typeof setInterval>;

  /** The header's "Add CVs": the file picker of this page. */
  private readonly addFilesRequests = effect(() => {
    if (this.headerService.addFilesRequest() === 0) return;
    untracked(() => this.filePicker?.nativeElement.click());
  });

  /** The band over the page: the batch's name, how many CVs, who made it and when. */
  private readonly header = effect(() => {
    const lang = this.translationService.language();
    const batch = this.batchRecord();
    const found = this.found();
    const day = dayLabel(batch?.createdAt.split(' at ')[0], lang);
    const cvs = this.plural(this.isGeneral() ? 'generalHiring.head.candidates' : 'batchDetail.cvs', this.allCvs().length);
    untracked(() =>
      this.headerService.setOverride({
        title: batch?.batchName || this.batchTitle || '…',
        subtitle: batch
          ? this.translationService.translate(batch.createdBy ? 'batchDetail.subtitle' : 'batchDetail.subtitleNoName', { cvs, date: day, name: batch.createdBy })
          : found ? '' : this.t('batchDetail.notFound'),
        mode: 'batch-detail',
        crumbs: [{ label: this.t('workspace.tabs.cvExtraction'), link: ['/cv-extraction'] }],
      }),
    );
  });

  readonly allCvs = computed<BatchCvItem[]>(() => {
    const id = this.batchIdSignal();
    const record = this.dataService.cvBatches().find((b) => b.id === id);
    return record ? record.cvsList : [];
  });

  readonly overviewMetrics = computed(() => {
    const list = this.allCvs();
    if (this.isGeneral()) {
      return [
        { key: 'all', labelKey: 'generalHiring.overview.candidates', value: list.length, tone: 'blue' },
        { key: 'met', labelKey: 'generalHiring.overview.met', value: list.filter(c => c.requirement === 'met').length, tone: 'ok' },
        { key: 'check', labelKey: 'generalHiring.overview.check', value: list.filter(c => c.requirement === 'check').length, tone: 'warn' },
        { key: 'notMet', labelKey: 'generalHiring.overview.notMet', value: list.filter(c => c.requirement === 'notMet').length, tone: 'bad' },
      ];
    }
    return [
      { key: 'all', labelKey: 'batchDetail.overview.totalCvs', value: list.length, tone: 'blue' },
      { key: 'Completed', labelKey: 'batchDetail.overview.completed', value: list.filter(c => c.status === 'Completed').length, tone: 'ok' },
      { key: 'Needs Review', labelKey: 'batchDetail.overview.needsReview', value: list.filter(c => c.status === 'Needs Review').length, tone: 'warn' },
      { key: 'Failed', labelKey: 'batchDetail.overview.failed', value: list.filter(c => c.status === 'Failed').length, tone: 'bad' },
    ];
  });

  /** An older batch's line under its squares: department, details and code. */
  oldSubline(): string {
    return [this.batchDepartment, this.batchDetailsLine, this.batchCode].filter(Boolean).join(', ');
  }

  protected readonly icons = TONE_ICON;

  protected num(value: number): string {
    return this.translationService.translateNumbers(value);
  }

  /** The batch's CVs in groups for its squares: how General Hiring candidates did, or where an older batch's CVs stand. */
  readonly parts = computed(() => {
    this.translationService.language();
    const list = this.allCvs();
    if (this.isGeneral()) return this.outcomeParts(list);
    const of = (status: string) => list.filter((cv) => cv.status === status).length;
    return [
      { key: 'confirmed', count: of('Completed'), c: '1' },
      { key: 'toCheck', count: of('Needs Review'), c: '2' },
      { key: 'reading', count: of('Processing'), c: 'soft' },
      { key: 'failed', count: of('Failed'), c: '4' },
    ]
      .filter((part) => part.count > 0)
      .map((part) => ({ ...part, label: this.translationService.translate(`cvExtraction.summary.${part.key}`, { n: this.num(part.count) }) }));
  });
  readonly cells = computed(() => cellsOf(this.parts(), 84));
  readonly partsLine = computed(() => this.parts().map((part) => part.label).join(', '));

  private outcomeParts(list: BatchCvItem[]) {
    return outcomes(list).map((part) => ({
      ...part,
      label: this.translationService.translate(`generalHiring.outcome.${part.key}`, { n: this.num(part.count) }),
    }));
  }

  readonly statusTabs = computed(() => {
    this.translationService.language();
    const count = (key: string) => this.allCvs().filter((cv) => cv.status === key).length;
    return [
      { key: 'all', label: this.t('cvExtraction.filters.all'), count: this.allCvs().length },
      { key: 'Needs Review', label: this.t('batchDetail.status.needsReview'), count: count('Needs Review') },
      { key: 'Completed', label: this.t('batchDetail.status.completed'), count: count('Completed') },
      { key: 'Failed', label: this.t('batchDetail.status.failed'), count: count('Failed') },
    ];
  });

  /** The longest experience in the batch: the other bars are drawn against it. */
  readonly maxYears = computed(() => Math.max(1, ...this.allCvs().map((cv) => cv.experienceYears || 0)));

  protected toneOf(cv: BatchCvItem): string {
    return cv.status === 'Needs Review' ? 'wait' : cv.status === 'Failed' ? 'bad' : cv.status === 'Processing' ? 'plain' : 'good';
  }

  /** The CV's fields as ticks: the ones read, then the ones that were not found. */
  protected segsOf(cv: BatchCvItem): string[] {
    return cellsOf([{ count: cv.extractedFields, c: '1' }, { count: Math.max(0, cv.totalFields - cv.extractedFields), c: '2' }], 18);
  }

  protected firstToCheck(): string | undefined {
    return this.allCvs().find((cv) => cv.status === 'Needs Review')?.id;
  }

  /** Who the batch is shared with, for its owner and the admins. */
  protected readonly shares = signal<BatchShares['shares']>([]);
  private readonly sharesOf = effect(() => {
    if (this.access.ownsBatch(this.batchRecord())) untracked(() => void this.loadShares());
  });

  protected async loadShares() {
    try {
      this.shares.set((await firstValueFrom(this.api.getBatchShares(this.batchIdSignal()))).shares);
    } catch {
      /* the card then says only the owner and the admins open it */
    }
  }

  /** A position's row opens its candidates ('none' = the candidates under no position). */
  openPosition(id: string) {
    this.router.navigate(['/cv-extraction', this.batchId, 'positions', id]);
  }

  /** "1 candidate" / "6 candidates": the key's One and Many forms ({n} in the latter). */
  protected plural(base: string, n: number): string {
    return n === 1 ? this.t(`${base}One`) : this.translationService.translate(`${base}Many`, { n: this.translationService.translateNumbers(n) });
  }

  countLabel(n: number): string {
    return this.plural('generalHiring.head.candidates', n);
  }

  searchQuery = signal('');
  selectedStatus = signal('all');
  selectedConfidence = signal('all');
  protected readonly confidenceBands = {
    high: String(HIGH_CONFIDENCE),
    medium: String(MEDIUM_CONFIDENCE),
    mediumTop: String(HIGH_CONFIDENCE - 1),
  };
  selectedIds = signal<Set<string>>(new Set());
  currentPage = signal(1);
  readonly pageSize = 10;
  isCompareModalOpen = signal(false);

  readonly selectedCandidatesForCompare = computed<CompareCandidateItem[]>(() => {
    const selected = this.selectedIds();
    return this.allCvs()
      .filter(cv => selected.has(cv.id))
      .map(cv => ({
        id: cv.id,
        candidate: cv.candidate,
        title: cv.title,
        experienceYears: cv.experienceYears,
        confidence: cv.confidence,
        skills: cv.skills,
        foundCount: cv.foundCount,
        interviewsCount: cv.interviewsCount,
        cvUsed: cv.cvUsed,
        needsReviewFields: Math.max(0, cv.totalFields - cv.extractedFields),
      }));
  });

  readonly filteredCvs = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    const status = this.selectedStatus();
    const conf = this.selectedConfidence();

    return this.allCvs().filter(cv => {
      const matchesSearch =
        !q ||
        cv.cvName.toLowerCase().includes(q) ||
        cv.candidate.toLowerCase().includes(q);
      const matchesStatus = status === 'all' || cv.status === status;
      const matchesConf =
        conf === 'all' ||
        (conf === 'high' && cv.confidence !== null && cv.confidence >= HIGH_CONFIDENCE) ||
        (conf === 'medium' && cv.confidence !== null && cv.confidence >= MEDIUM_CONFIDENCE && cv.confidence < HIGH_CONFIDENCE) ||
        (conf === 'low' && (cv.confidence === null || cv.confidence < MEDIUM_CONFIDENCE));
      return matchesSearch && matchesStatus && matchesConf;
    });
  });

  readonly totalPages = computed(() => Math.max(1, Math.ceil(this.filteredCvs().length / this.pageSize)));

  readonly pagedCvs = computed(() => {
    const page = Math.min(this.currentPage(), this.totalPages());
    const start = (page - 1) * this.pageSize;
    return this.filteredCvs().slice(start, start + this.pageSize);
  });

  readonly selectedCount = computed(() => this.selectedIds().size);

  readonly allVisibleSelected = computed(() => {
    const visible = this.pagedCvs();
    const selected = this.selectedIds();
    return visible.length > 0 && visible.every(cv => selected.has(cv.id));
  });

  readonly needsReviewCount = computed(() =>
    this.allCvs().filter(cv => cv.status === 'Needs Review').length
  );

  async ngOnInit() {
    this.batchId = this.route.snapshot.paramMap.get('id') || '';
    this.batchIdSignal.set(this.batchId);
    // Ask Gemini about this batch: the backend reads it and its CVs itself (page_talk.py).
    this.talk.openPage(batchScope(this.batchId), 'batch', pageWords('batch'));
    await this.dataService.loadBatchDetail(this.batchId, true);
    const batch = this.batchesService.getById(this.batchId);
    if (batch) {
      this.batchTitle = batch.batchName;
      this.batchPosition = batch.position;
      this.batchDepartment = batch.department;
      this.batchDetailsLine = [batch.specialization, batch.employmentType, batch.location].filter(Boolean).join(', ');
      this.batchCode = batch.batchCode;
      this.batchCreatedLine = `Created ${batch.createdAt} · ${batch.createdBy}`;
      this.batchStatus = batch.status;
    } else {
      this.found.set(false);
    }

    this.startPolling();
  }

  ngOnDestroy() {
    this.headerService.clearOverride();
    if (this.poll) clearInterval(this.poll);
  }

  /** While candidates are being read, the batch is read again every few seconds. */
  private startPolling() {
    this.poll = setInterval(() => {
      if (this.isGeneral() && this.processingCount() > 0 && this.found()) {
        void this.dataService.loadBatchDetail(this.batchId, true);
      }
    }, 4000);
  }

  generalStatusKey(status: string): string {
    if (status === 'Processing') return 'generalHiring.status.processing';
    if (status === 'No CV') return 'generalHiring.status.noCv';
    return this.statusKey(status as BatchCvItem['status']);
  }

  startRename() {
    this.nameDraft.set(this.batchRecord()?.batchName || '');
    this.renaming.set(true);
  }

  async saveName(event: Event) {
    event.preventDefault();
    const name = this.nameDraft().trim();
    if (!name) return;
    try {
      const batch = this.dataService.storeBatchDetail(await firstValueFrom(this.api.renameBatch(this.batchId, name)));
      this.batchTitle = batch.batchName;
      this.renaming.set(false);
    } catch (err: any) {
      this.toastService.show(err?.error?.detail || this.t('generalHiring.errors.save'), 'error');
    }
  }

  onPickFiles(event: Event) {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files || []);
    input.value = '';
    void this.addFiles(files);
  }

  /** More files: a General Hiring batch takes them like the first upload; an older batch reads its CVs as before. */
  async addFiles(files: File[]) {
    if (!files.length || this.addingFiles()) return;
    const { accepted, rejected } = acceptedFiles(files);
    if (rejected.length) this.toastService.show(`${this.t('generalHiring.upload.skipped')}: ${rejected.join(', ')}`, 'info');
    if (!accepted.length) return;
    this.addingFiles.set(true);
    try {
      if (!this.isGeneral()) {
        this.toastService.show(this.t('generalHiring.upload.readingOld'), 'info');
        const done = await this.batchesService.uploadCvs(this.batchId, accepted);
        this.toastService.show(`${done} ${this.t('generalHiring.upload.readDone')}`, 'success');
        return;
      }
      await new Promise<void>((resolve, reject) => {
        this.api.addBatchFiles(this.batchId, accepted).subscribe({
          next: (event) => {
            if (event.type === HttpEventType.Response && event.body) {
              this.dataService.storeBatchDetail(event.body.batch);
              this.toastService.show(`${event.body.queued} ${this.t('generalHiring.upload.queued')}`, 'success');
            }
          },
          error: reject,
          complete: () => resolve(),
        });
      });
    } catch (err: any) {
      this.toastService.show(err?.error?.detail || this.t('generalHiring.upload.failed'), 'error');
    } finally {
      this.addingFiles.set(false);
    }
  }

  /** The workbook with its empty columns filled (or a new one for CVs that came without a workbook). */
  async downloadWorkbook() {
    if (this.downloading()) return;
    this.downloading.set(true);
    try {
      const res = await firstValueFrom(this.api.downloadBatchWorkbook(this.batchId));
      const fallback = `${this.batchRecord()?.batchName || 'candidates'} - filled.xlsx`;
      if (res.body) saveBlob(res.body, attachmentName(res.headers.get('Content-Disposition'), fallback));
    } catch {
      this.toastService.show(this.t('generalHiring.errors.download'), 'error');
    } finally {
      this.downloading.set(false);
    }
  }

  editPosition(position: GeneralPosition) {
    this.addingPosition.set(false);
    this.positionDraft = {
      designation: position.designation, code: position.code, minDegree: position.minDegree,
      minExperience: position.minExperience,
    };
    this.editingPositionId.set(position.id);
  }

  cancelPositionEdit() {
    this.editingPositionId.set(null);
    this.addingPosition.set(false);
    this.positionDraft = { designation: '', code: '', minDegree: '', minExperience: '' };
  }

  /** A position added, or its designation, code or minimums changed (its candidates are checked again). */
  async savePosition(event: Event, position: GeneralPosition | null) {
    event.preventDefault();
    const draft = this.positionDraft;
    if (!draft.designation.trim()) return;
    const body = {
      designation: draft.designation.trim(), code: draft.code.trim(),
      min_degree: draft.minDegree.trim(), min_experience: draft.minExperience.trim(),
    };
    try {
      const detail = await firstValueFrom(
        position ? this.api.updateBatchPosition(this.batchId, position.id, body) : this.api.addBatchPosition(this.batchId, body),
      );
      this.dataService.storeBatchDetail(detail);
      const recheck = position && (position.minDegree !== body.min_degree || position.minExperience !== body.min_experience);
      if (recheck) this.toastService.show(this.t('generalHiring.positions.recheckStarted'), 'info');
      this.cancelPositionEdit();
      if (recheck) setTimeout(() => void this.dataService.loadBatchDetail(this.batchId, true), 5000);
    } catch (err: any) {
      this.toastService.show(err?.error?.detail || this.t('generalHiring.errors.save'), 'error');
    }
  }

  async deletePosition(position: GeneralPosition) {
    try {
      this.dataService.storeBatchDetail(await firstValueFrom(this.api.deleteBatchPosition(this.batchId, position.id)));
      this.cancelPositionEdit();
    } catch (err: any) {
      this.toastService.show(err?.error?.detail || this.t('generalHiring.errors.save'), 'error');
    }
  }

  /** A candidate placed under another position; its check against the new minimums follows in the background. */
  async moveCandidate(cv: BatchCvItem, positionId: string) {
    if (!positionId || positionId === cv.positionId) return;
    try {
      this.dataService.storeBatchDetail(await firstValueFrom(this.api.moveBatchCandidate(this.batchId, cv.id, positionId)));
      this.toastService.show(this.t('generalHiring.positions.moved'), 'success');
      setTimeout(() => void this.dataService.loadBatchDetail(this.batchId, true), 5000);
    } catch (err: any) {
      this.toastService.show(err?.error?.detail || this.t('generalHiring.errors.save'), 'error');
    }
  }

  private t(key: string): string {
    return this.translationService.translate(key);
  }

  isSelected(id: string): boolean {
    return this.selectedIds().has(id);
  }

  toggleSelection(id: string) {
    this.selectedIds.update(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  clearSelection() {
    this.selectedIds.set(new Set());
  }

  onFilterChange() {
    this.currentPage.set(1);
  }

  goToPage(page: number) {
    if (page < 1 || page > this.totalPages()) return;
    this.currentPage.set(page);
  }

  toggleAllVisible() {
    const visible = this.pagedCvs();
    const allChecked = this.allVisibleSelected();
    this.selectedIds.update(prev => {
      const next = new Set(prev);
      for (const cv of visible) {
        if (allChecked) next.delete(cv.id);
        else next.add(cv.id);
      }
      return next;
    });
  }

  statusKey(status: BatchCvItem['status']): string {
    if (status === 'Needs Review') return 'batchDetail.status.needsReview';
    if (status === 'Failed') return 'batchDetail.status.failed';
    return 'batchDetail.status.completed';
  }

  openCompareModal() {
    if (this.selectedCount() < 2) return;
    this.isCompareModalOpen.set(true);
  }

  closeCompareModal() {
    this.isCompareModalOpen.set(false);
  }

  openReviewPage(cvId?: string) {
    this.router.navigate(
      ['/cv-extraction', this.batchId, 'review'],
      cvId ? { queryParams: { cvId } } : undefined
    );
  }

  /** Saves the selected CVs, or every CV of the batch when none is selected, as a CSV file. */
  exportCvs() {
    const selected = this.selectedIds();
    const batch = this.dataService.cvBatches().find((b) => b.id === this.batchId);
    const all = batch?.cvsList || [];
    const cvs = selected.size ? all.filter((c) => selected.has(c.id)) : all;
    if (!cvs.length) {
      this.toastService.show(this.translationService.language() === 'ar' ? 'لا توجد سير ذاتية للتصدير' : 'There are no CVs to export', 'info');
      return;
    }
    saveCsv(`${batch?.batchCode || this.batchId}-${selected.size ? 'selected-cvs' : 'cvs'}`, [
      ['CV', 'Candidate', 'Title', 'Status', 'Confidence', 'Fields extracted', 'Fields', 'Skills'],
      ...cvs.map((c) => [c.cvName, c.candidate, c.title, c.status, c.confidence, c.extractedFields, c.totalFields, c.skills]),
    ]);
  }

  openMenuCvId = signal<string | null>(null);

  @HostListener('document:click')
  closeMenus() {
    this.openMenuCvId.set(null);
  }

  onCvMenu(cv: BatchCvItem) {
    this.openMenuCvId.update((cur) => (cur === cv.id ? null : cv.id));
  }

  async onDeleteCv(event: Event, cv: BatchCvItem) {
    event.stopPropagation();
    this.openMenuCvId.set(null);
    const ar = this.translationService.language() === 'ar';
    try {
      await this.dataService.deleteBatchCv(this.batchId, cv.id);
      this.selectedIds.update((ids) => {
        const next = new Set(ids);
        next.delete(cv.id);
        return next;
      });
      this.toastService.show(ar ? `تم حذف ${cv.candidate}` : `Deleted CV "${cv.cvName}"`, 'success');
    } catch {
      this.toastService.show(ar ? 'تعذر حذف السيرة الذاتية' : 'Failed to delete CV', 'error');
    }
  }

  // ── Ask Gemini ──

  protected overviewContext(): TalkContext {
    const t = (key: string) => this.translationService.translate(key);
    const metrics = rowText(this.overviewMetrics().map((metric) => [t(metric.labelKey), metric.value] as const));
    const details = rowText([
      ['Batch', this.batchTitle],
      ['Batch code', this.batchCode],
      ['Department', this.batchDepartment],
      ['Details', this.batchDetailsLine],
      ['Created', this.batchCreatedLine],
    ]);
    return pageContext('overview', t('batchDetail.overview.title'), `${metrics}\n${details}`, 'batch');
  }

  /** The review banner: the CVs that need review. */
  protected reviewContext(): TalkContext {
    const t = (key: string) => this.translationService.translate(key);
    const review = this.allCvs().filter((cv) => cv.status === 'Needs Review');
    return pageContext(
      'review',
      `${review.length} ${t('batchDetail.banner.titleSuffix')}`,
      review.map((cv) => this.cvText(cv)).join('\n\n'),
      'batch',
    );
  }

  /** The table as filtered: what Ask Gemini at its top asks about. */
  protected readonly cvsContext = computed(() =>
    pageContext(
      'cvs',
      this.translationService.translate('batchDetail.cvs.title'),
      this.filteredCvs().map((cv) => this.cvText(cv)).join('\n\n'),
      'batch',
    ),
  );

  protected cvContext(cv: BatchCvItem): TalkContext {
    const label = `${this.translationService.translate('batchDetail.table.candidate')}: ${cv.candidate || cv.cvName}`;
    return pageContext('cvs', label, this.cvText(cv), 'cvRow', cv.id);
  }

  protected talkContexts(): TalkContext[] {
    return [
      this.overviewContext(),
      this.reviewContext(),
      this.cvsContext(),
      ...this.allCvs().map((cv) => this.cvContext(cv)),
    ];
  }

  /** A CV's row as the table shows it, with what the compare view adds. */
  private cvText(cv: BatchCvItem): string {
    const t = (key: string) => this.translationService.translate(key);
    if (this.isGeneral()) {
      const position = this.batchRecord()?.positions?.find((p) => p.id === cv.positionId);
      return rowText([
        [t('generalHiring.positions.designation'), position ? `${position.designation}${position.code ? ' (' + position.code + ')' : ''}` : '-'],
        ...this.columns().map((column) => [column.header, cellValue(cv, column)] as const),
        [t('generalHiring.table.requirement'), cv.status === 'Completed' || cv.status === 'Needs Review' ? t(verdictKey(cv.requirement)) : '-'],
        [t('generalHiring.table.remarks'), cv.status === 'Failed' ? cv.error || '' : cv.remarks || ''],
        [t('batchDetail.table.status'), t(this.generalStatusKey(cv.status))],
      ]);
    }
    return rowText([
      [t('batchDetail.table.cvName'), cv.cvName],
      [t('batchDetail.table.candidate'), cv.candidate],
      [t('batchDetail.table.status'), t(this.statusKey(cv.status))],
      [t('batchDetail.table.confidence'), cv.confidence === null ? '—' : `${cv.confidence}%`],
      [t('batchDetail.table.extractedFields'), `${cv.extractedFields} / ${cv.totalFields}`],
      [
        t('batchDetail.table.history'),
        `${t('batchDetail.table.found')} ${cv.foundCount}× · ${cv.interviewsCount} ${t('batchDetail.table.interviews')}`,
      ],
      ['Title', cv.title],
      ['Experience (years)', cv.experienceYears],
      ['Skills', cv.skills],
    ]);
  }
}
