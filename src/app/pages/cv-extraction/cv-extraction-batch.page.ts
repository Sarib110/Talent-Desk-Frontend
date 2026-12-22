import { Component, ElementRef, HostListener, inject, OnInit, OnDestroy, signal, computed, effect, untracked, ViewChild } from '@angular/core';
import { HttpEventType } from '@angular/common/http';
import { CommonModule } from '@angular/common';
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
import { GENERAL_HIRING_STYLES } from './general-hiring.styles';
import { TalentDeskApiService } from '../../services/talentdesk-api.service';
import { saveBlob, saveCsv } from '../../services/file-save';
import {
  GENERAL_HIRING_ACCEPT,
  acceptedFiles,
  attachmentName,
  candidatesOf,
  cellValue,
  tableColumns,
  verdictCounts,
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
  imports: [ViewOnlyTagComponent, BatchShareComponent, CommonModule, FormsModule, RouterLink, TranslatePipe, PagerComponent, CompareCandidatesModalComponent, ...PAGE_TALK_IMPORTS],
  providers: [TalkState],
  templateUrl: './cv-extraction-batch.page.html',
  styles: [PAGE_TALK_STYLES, GENERAL_HIRING_STYLES, `
    /* One quiet card for what waits for a person: neutral, only each line's icon in its colour. */
    /* The workbook's notes, quiet lines at the foot of the batch's card. */
    .head-notes {
      display: flex;
      flex-direction: column;
      gap: 6px;
      margin: 0;
      padding: 12px 0 0;
      list-style: none;
      border-top: 1px solid var(--border-divider);
    }

    .head-notes li {
      display: flex;
      align-items: flex-start;
      gap: 8px;
      font-size: 11.5px;
      line-height: 1.5;
      color: var(--text-secondary);
    }

    .head-notes svg {
      width: 14px;
      height: 14px;
      flex-shrink: 0;
      margin-top: 2px;
      color: #38bdf8;
    }

    /* The positions' table: a row opens the position's candidates. */
    .pcol-pos { width: 26%; }
    .pcol-deg { width: 22%; }
    .pcol-exp { width: 16%; }
    .pcol-count { width: 9%; }
    .pcol-res { width: 27%; }

    .res-list {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }

    .pcol-go { width: 44px; }

    @container cand (max-width: 760px) {
      .pcol-exp { display: none; }
      .pcol-pos { width: 34%; }
    }

    .pos-row.is-loose > td:first-child .pos-icon {
      background: rgba(148, 163, 184, 0.12);
      color: var(--text-muted);
    }

    .clamp-2 {
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
      line-height: 1.45;
    }

    .pos-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      width: 36px;
      height: 36px;
      border-radius: 10px;
      background: rgba(14, 165, 233, 0.12);
      color: #38bdf8;
    }

    .pos-icon svg {
      width: 18px;
      height: 18px;
    }

    .pos-title {
      min-width: 0;
      line-height: 1.35;
      transition: color 0.15s ease;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }

    .pos-go {
      width: 16px;
      height: 16px;
      color: var(--text-muted);
      transition: color 0.15s ease;
    }

    .pos-row:hover .pos-go {
      color: #38a3eb;
    }

    .confirm-chip {
      padding: 1px 8px;
      border-radius: 999px;
      font-size: 10.5px;
      font-weight: 500;
      color: #fbbf24;
      background: rgba(245, 158, 11, 0.12);
      white-space: nowrap;
    }

    :host-context(.light) .confirm-chip {
      color: #b45309;
    }

    /* An older batch's CVs table. */
    .cvs-thead {
      background: var(--bg-table-header);
      border-bottom: 1px solid var(--border-divider);
    }

    .cvs-row {
      background: var(--bg-table-row);
      border-bottom: 1px solid var(--border-divider);
      transition: background-color 0.15s ease;
    }

    .cvs-row:last-child {
      border-bottom: none;
    }

    .cvs-row:nth-child(even) {
      background: var(--bg-table-row-alt);
    }

    .cvs-row:hover {
      background: var(--table-row-hover);
    }

    .cvs-row--selected {
      background: rgba(13, 126, 204, 0.14) !important;
    }

    :host-context(.light) .cvs-row--selected {
      background: rgba(13, 126, 204, 0.07) !important;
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
        counts: verdictCounts(list),
        reading: list.filter((c) => c.status === 'Processing').length,
        results: this.resultPills(list),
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

  /** An older batch's tile is on while its CVs are filtered by it ("all" while they are not). */
  tileOn(key: string): boolean {
    return this.selectedStatus() === key;
  }

  /** An older batch's tile filters its CVs; clicking it again (or the first tile) shows them all. */
  pickTile(key: string) {
    this.selectedStatus.set(key === 'all' || this.selectedStatus() === key ? 'all' : key);
    this.onFilterChange();
  }

  /** The pill beside the batch's name: a General batch shows one only while its CVs are being read (the tiles below
   *  already say what waits for a person). */
  readonly headState = computed<{ tone: 'ok' | 'warn' | 'wait'; label: string } | null>(() => {
    this.translationService.language();
    if (this.isGeneral()) {
      if (this.processingCount() > 0) {
        return {
          tone: 'wait',
          label: this.translationService.translate('generalHiring.head.reading', {
            read: this.translationService.translateNumbers(this.readCount()),
            total: this.translationService.translateNumbers(this.withCvCount()),
          }),
        };
      }
      return null;
    }
    if (this.needsReviewCount() > 0) return { tone: 'warn', label: this.t('batchDetail.status.needsReview') };
    return { tone: 'ok', label: this.t('batchDetail.status.completed') };
  });

  /** "3 positions · 6 candidates". */
  readonly headCounts = computed(() => {
    this.translationService.language();
    return `${this.plural('generalHiring.head.positions', this.positionsCount())} · ${this.plural('generalHiring.head.candidates', this.allCvs().length)}`;
  });

  /** An older batch's line under its name: department, details and code. */
  oldSubline(): string {
    return [this.batchDepartment, this.batchDetailsLine, this.batchCode ? `${this.t('batchDetail.meta.batchPrefix')} ${this.batchCode}` : '']
      .filter(Boolean)
      .join(' · ');
  }

  /** A position's results in words, one badge each and only those that have candidates: "2 meet", "1 without a CV". */
  private resultPills(list: BatchCvItem[]): { key: string; tone: string; label: string }[] {
    const counts = verdictCounts(list);
    return [
      { key: 'met', tone: 'ok', n: counts.met },
      { key: 'check', tone: 'warn', n: counts.check },
      { key: 'notMet', tone: 'bad', n: counts.notMet },
      { key: 'reading', tone: 'wait', n: list.filter((c) => c.status === 'Processing').length },
      { key: 'failed', tone: 'bad', n: list.filter((c) => c.status === 'Failed').length },
      { key: 'noCv', tone: 'muted', n: list.filter((c) => c.status === 'No CV').length },
    ]
      .filter((pill) => pill.n > 0)
      .map((pill) => ({ key: pill.key, tone: pill.tone, label: this.plural(`generalHiring.positions.res${pill.key[0].toUpperCase()}${pill.key.slice(1)}`, pill.n) }));
  }

  /** A position's row opens its candidates ('none' = the candidates under no position). */
  openPosition(id: string) {
    this.router.navigate(['/cv-extraction', this.batchId, 'positions', id]);
  }

  /** "1 candidate" / "6 candidates": the key's One and Many forms ({n} in the latter). */
  private plural(base: string, n: number): string {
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
      this.batchDetailsLine = `Position · ${batch.specialization} · ${batch.employmentType} · ${batch.location}`;
      this.batchCode = batch.batchCode;
      this.batchCreatedLine = `Created ${batch.createdAt} · ${batch.createdBy}`;
      this.batchStatus = batch.status;
    } else {
      this.found.set(false);
    }

    this.startPolling();
    this.headerService.setOverride({
      title: this.batchTitle,
      subtitle: batch
        ? [this.isGeneral() ? this.t('generalHiring.batch.subtitle') : `Batch details · ${this.batchPosition}`, `Created ${batch.createdAt.split(' at ')[0]}${batch.createdBy ? ' by ' + batch.createdBy : ''}`].join(' · ')
        : 'This batch could not be found; it may have been deleted.',
      mode: 'batch-detail',
      backRoute: '/cv-extraction',
    });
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
      this.headerService.setOverride({ ...(this.headerService.override() || {}), title: batch.batchName });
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
