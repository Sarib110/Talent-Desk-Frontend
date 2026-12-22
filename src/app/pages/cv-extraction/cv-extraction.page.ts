import { Component, ElementRef, HostListener, ViewChild, inject, computed, signal } from '@angular/core';
import { HttpEventType } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { PagerComponent } from '../../components/pager/pager.component';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { ExtractionBatchesService, ExtractionBatch } from '../../services/extraction-batches.service';
import { BatchCvRecord, RecruitmentDataService } from '../../services/recruitment-data.service';
import { TalentDeskApiService } from '../../services/talentdesk-api.service';
import { GENERAL_HIRING_ACCEPT, acceptedFiles, filesSummary } from './general-hiring';
import { CV_EXTRACTION_SCOPE } from '../../services/talk.service';
import { TalkState } from '../../components/talk/talk.state';
import { TalkContext, pageWords } from '../../components/talk/talk.models';
import {
  PAGE_TALK_IMPORTS,
  PAGE_TALK_STYLES,
  PageTalkHost,
  pageContext,
  rowText,
} from '../../components/talk/page-talk';
import { batchStatusHint } from '../../utils/status-info';
import { shortDay } from '../../utils/day';
import { TONE_ICON, UI, cellsOf } from '../../components/ui';
import { BandActionsDirective } from '../../layout/workspace-header/band-actions.directive';
import { AccessService } from '../../services/access.service';

@Component({
  selector: 'app-cv-extraction-page',
  standalone: true,
  imports: [FormsModule, RouterLink, TranslatePipe, PagerComponent, BandActionsDirective, ...UI, ...PAGE_TALK_IMPORTS],
  providers: [TalkState],
  templateUrl: './cv-extraction.page.html',
  styles: [PAGE_TALK_STYLES, `
    .top { display: grid; gap: 16px; }
    @media (min-width: 900px) {
      .top { grid-template-columns: minmax(0, 3fr) minmax(0, 4fr); }
      .top--alone { grid-template-columns: minmax(0, 1fr); }
    }
    .drop-card-top {
      display: flex; align-items: center; justify-content: center; gap: 16px; min-height: 120px; padding: 20px;
      border: 2px dashed var(--td-accent-ink); cursor: pointer; transition: background-color 0.15s ease;
    }
    .drop-card-top:hover, .drop-card-top.is-over { background: var(--td-selected); }
    .drop-card-top:focus-within { outline: 2px solid var(--td-focus); outline-offset: 2px; }
    .drop-card-top.is-busy { cursor: progress; }
    .drop-round { display: inline-flex; align-items: center; justify-content: center; flex: none; width: 52px; height: 52px; border-radius: 999px; background: var(--td-selected); color: var(--td-accent-ink); }
    .summary-bar { height: 22px; }

    .batches { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(300px, 100%), 1fr)); gap: 16px; }
    .whole { grid-column: 1 / -1; }
    .batch { position: relative; display: flex; flex-direction: column; gap: 12px; padding: 16px; transition: box-shadow 0.15s ease; }
    .batch:hover { box-shadow: 0 0 0 2px var(--td-accent-ink), var(--td-shadow); }
    .batch.needs-you { box-shadow: 0 0 0 2px var(--td-c2), var(--td-shadow); }
    /* The whole card opens the batch; its own buttons sit above that. */
    .open::after { content: ''; position: absolute; inset: 0; border-radius: 14px; }
    .above { position: relative; z-index: 1; }
    .squares { align-content: start; min-height: 36px; }
    .batch-foot { display: flex; align-items: center; gap: 4px 6px; margin-top: auto; padding-top: 12px; border-top: 1px solid var(--td-hair); }
    .more { width: 30px; min-height: 30px; padding: 0; }

    .drop-zone {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 0.5rem;
      min-height: 190px;
      padding: 1.5rem;
      border: 2px dashed var(--border-card);
      border-radius: 0.75rem;
      background: rgba(255, 255, 255, 0.02);
      text-align: center;
      cursor: pointer;
      transition: border-color 0.15s ease, background-color 0.15s ease;
    }

    .drop-zone:hover,
    .drop-zone.is-over {
      border-color: var(--td-accent-ink);
      background: color-mix(in srgb, var(--td-accent) 8%, transparent);
    }

    .drop-zone.is-busy {
      cursor: progress;
    }

    .drop-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 44px;
      height: 44px;
      margin-bottom: 4px;
      border-radius: 999px;
      background: color-mix(in srgb, var(--td-accent) 15%, transparent);
      color: var(--td-accent-ink);
    }

    .drop-icon svg {
      width: 22px;
      height: 22px;
    }

    .pick-btn {
      padding: 0.45rem 1rem;
      border-radius: 0.5rem;
      background: var(--td-brand);
      color: #fff;
      font-size: 0.75rem;
      font-weight: 500;
    }

    .drop-zone:hover .pick-btn {
      background: var(--td-brand-hover);
    }

    .kind-card {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      padding: 12px;
      border-radius: 10px;
      border: 1px solid var(--border-card);
    }

    .kind-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      width: 30px;
      height: 30px;
      border-radius: 8px;
      background: rgba(34, 197, 94, 0.12);
      color: var(--td-ok);
    }

    .kind-icon[data-kind='cv'] {
      background: color-mix(in srgb, var(--td-accent) 12%, transparent);
      color: var(--td-accent-ink);
    }

    .kind-icon svg {
      width: 16px;
      height: 16px;
    }

    .picker-btn {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      height: 40px;
      padding: 0 12px;
      border-radius: 8px;
      border: 1px solid var(--td-line);
      background: var(--td-field);
      color: var(--text-primary);
      font-size: 14px;
      cursor: pointer;
      transition: border-color 0.15s ease;
    }

    .picker-btn:hover,
    .picker-btn[aria-expanded='true'] {
      border-color: var(--td-accent-ink);
    }

    .picker-btn.is-set {
      border-color: color-mix(in srgb, var(--td-accent) 60%, transparent);
      background: color-mix(in srgb, var(--td-accent) 10%, transparent);
    }

    .picker-menu {
      position: absolute;
      inset-inline-start: 0;
      top: calc(100% + 6px);
      z-index: 40;
      width: 320px;
      max-width: calc(100vw - 32px);
      border-radius: 10px;
      border: 1px solid var(--border-card);
      background: var(--bg-card);
      box-shadow: 0 16px 40px rgba(0, 0, 0, 0.4);
      overflow: hidden;
    }

    .picker-search {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px 12px;
      border-bottom: 1px solid var(--border-divider);
    }

    .picker-search input {
      flex: 1;
      min-width: 0;
      background: transparent;
      border: none;
      outline: none;
      font-size: 12px;
      color: var(--text-primary);
    }

    .picker-list {
      max-height: 280px;
      overflow-y: auto;
      padding: 4px;
    }

    .picker-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      width: 100%;
      padding: 7px 10px;
      border-radius: 6px;
      font-size: 12px;
      color: var(--text-primary);
      text-align: start;
      cursor: pointer;
    }

    .picker-item:hover {
      background: var(--bg-hover, rgba(255, 255, 255, 0.05));
    }

    .picker-item.is-on {
      background: color-mix(in srgb, var(--td-accent) 15%, transparent);
      color: var(--td-accent-ink);
    }

    :host-context(.light) .picker-item.is-on {
      color: var(--td-accent-ink);
    }

    .picker-count {
      flex-shrink: 0;
      min-width: 20px;
      padding: 0 6px;
      border-radius: 999px;
      font-size: 10.5px;
      text-align: center;
      color: var(--text-muted);
      background: var(--border-divider);
    }

    .upload-strip {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 10px 14px;
      border-radius: 10px;
      border: 1px solid color-mix(in srgb, var(--td-accent) 35%, transparent);
      background: color-mix(in srgb, var(--td-accent) 6%, transparent);
    }

    .drop-overlay {
      position: fixed;
      inset: 0;
      z-index: 80;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
      background: rgba(10, 14, 22, 0.55);
      backdrop-filter: blur(2px);
      pointer-events: none;
    }

    :host-context(.light) .drop-overlay {
      background: rgba(241, 245, 249, 0.7);
    }

    .drop-card {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
      width: min(560px, 100%);
      padding: 36px 28px;
      border-radius: 16px;
      border: 2px dashed var(--td-accent-ink);
      background: var(--bg-card);
      box-shadow: 0 20px 48px rgba(0, 0, 0, 0.35);
    }

    .progress-track--wide {
      width: min(360px, 100%) !important;
    }

    .progress-track {
      display: block;
      width: min(220px, 30%);
      flex-shrink: 0;
      height: 6px;
      border-radius: 999px;
      background: var(--border-divider);
      overflow: hidden;
    }

    .progress-bar {
      display: block;
      height: 100%;
      background: var(--td-accent);
      transition: width 0.2s ease;
    }
  `],
})
export class CvExtractionPage extends PageTalkHost {
  translationService = inject(TranslationService);

  /** The status's one-sentence explanation, shown on hover (utils/status-info.ts). */
  statusHint(status: string | null | undefined): string {
    return batchStatusHint(status, this.translationService.language());
  }
  private toastService = inject(ToastService);
  private router = inject(Router);
  private batchesService = inject(ExtractionBatchesService);
  dataService = inject(RecruitmentDataService);
  protected readonly access = inject(AccessService);
  private api = inject(TalentDeskApiService);

  // ── General Hiring: New batch, or files dropped anywhere on the page, make a batch (no form) ──

  readonly accept = GENERAL_HIRING_ACCEPT;
  readonly dragOver = signal(false);
  readonly uploading = signal(false);
  readonly uploadPercent = signal(0);
  readonly uploadNames = signal('');
  /** Add new's dialog with the upload box. */
  readonly uploadOpen = signal(false);

  openUpload() {
    this.uploadOpen.set(true);
  }

  closeUpload() {
    this.uploadOpen.set(false);
  }

  @HostListener('document:keydown.escape')
  onEscape() {
    if (this.positionMenuOpen()) this.positionMenuOpen.set(false);
    else if (this.uploadOpen()) this.closeUpload();
  }

  /** Files dragged anywhere over the page (not text or links): the layer shows while they are over it. */
  private dragDepth = 0;

  private static carriesFiles(event: DragEvent): boolean {
    return Array.from(event.dataTransfer?.types || []).includes('Files');
  }

  @HostListener('window:dragenter', ['$event'])
  onWindowDragEnter(event: DragEvent) {
    if (!CvExtractionPage.carriesFiles(event)) return;
    event.preventDefault();
    this.dragDepth++;
    if (!this.uploading() && this.access.canContribute()) this.dragOver.set(true);
  }

  @HostListener('window:dragover', ['$event'])
  onWindowDragOver(event: DragEvent) {
    if (!CvExtractionPage.carriesFiles(event)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = this.uploading() || !this.access.canContribute() ? 'none' : 'copy';
  }

  @HostListener('window:dragleave', ['$event'])
  onWindowDragLeave(event: DragEvent) {
    if (!CvExtractionPage.carriesFiles(event)) return;
    this.dragDepth = Math.max(0, this.dragDepth - 1);
    if (this.dragDepth === 0) this.dragOver.set(false);
  }

  @HostListener('window:drop', ['$event'])
  onWindowDrop(event: DragEvent) {
    if (!CvExtractionPage.carriesFiles(event)) return;
    event.preventDefault();
    this.dragDepth = 0;
    this.dragOver.set(false);
    this.upload(Array.from(event.dataTransfer?.files || []));
  }

  onPick(event: Event) {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files || []);
    input.value = '';
    this.upload(files);
  }

  /** Sends the files; the server makes the batch and its positions at once and reads the candidates after. */
  upload(files: File[]) {
    if (this.uploading() || !files.length || !this.access.canContribute()) return;
    const t = (key: string) => this.translationService.translate(key);
    const { accepted, rejected } = acceptedFiles(files);
    if (rejected.length) this.toastService.show(`${t('generalHiring.upload.skipped')}: ${rejected.join(', ')}`, 'info');
    if (!accepted.length) return;
    const workbooks = accepted.filter((f) => /\.(xlsx|xlsm|xls)$/i.test(f.name));
    if (workbooks.length > 1) {
      this.toastService.show(t('generalHiring.upload.oneWorkbook'), 'error');
      return;
    }
    this.uploading.set(true);
    this.uploadPercent.set(0);
    this.uploadNames.set(filesSummary(accepted));
    this.api.uploadGeneralFiles(accepted).subscribe({
      next: (event) => {
        if (event.type === HttpEventType.UploadProgress && event.total) {
          this.uploadPercent.set(Math.round((100 * event.loaded) / event.total));
        } else if (event.type === HttpEventType.Response && event.body) {
          const batch = this.dataService.storeBatchDetail(event.body);
          this.uploading.set(false);
          this.uploadOpen.set(false);
          this.toastService.show(t('generalHiring.upload.created'), 'success');
          this.router.navigate(['/cv-extraction', batch.id]);
        }
      },
      error: (err) => {
        this.uploading.set(false);
        this.toastService.show(err?.error?.detail || t('generalHiring.upload.failed'), 'error');
      },
    });
  }

  constructor() {
    super();
    // Ask Gemini about the batches: the backend reads them itself (page_talk.py).
    this.talk.openPage(CV_EXTRACTION_SCOPE, 'batches', pageWords('cvExtraction'));
  }

  readonly allBatches = this.batchesService.batches;

  readonly overviewMetrics = computed(() => {
    const records = this.dataService.cvBatches();
    const allCvs = records.flatMap((b) => b.cvsList);
    return [
      { labelKey: 'cvExtraction.overview.totalBatches', value: records.length },
      { labelKey: 'cvExtraction.overview.totalCvs', value: allCvs.length },
      { labelKey: 'cvExtraction.overview.completed', value: allCvs.filter((c) => c.status === 'Completed').length },
      { labelKey: 'cvExtraction.overview.needsReview', value: allCvs.filter((c) => c.status === 'Needs Review').length },
    ];
  });

  protected readonly icons = TONE_ICON;

  protected num(value: number): string {
    return this.translationService.translateNumbers(value);
  }

  /** CVs by where they stand, each with its chart colour and its words. */
  private cvParts(cvs: BatchCvRecord[]) {
    const of = (status: string) => cvs.filter((cv) => cv.status === status).length;
    return [
      { key: 'confirmed', count: of('Completed'), c: '1' },
      { key: 'toCheck', count: of('Needs Review'), c: '2' },
      { key: 'reading', count: of('Processing'), c: 'soft' },
      { key: 'failed', count: of('Failed'), c: '4' },
      { key: 'noCv', count: of('No CV'), c: 'none' },
    ]
      .filter((part) => part.count > 0)
      .map((part) => ({ ...part, label: this.translationService.translate(`cvExtraction.summary.${part.key}`, { n: this.num(part.count) }) }));
  }

  /** Every CV of every batch, and the first one that waits for a person. */
  protected readonly summary = computed(() => {
    this.translationService.language();
    const batches = this.dataService.cvBatches();
    const cvs = batches.flatMap((b) => b.cvsList);
    const parts = this.cvParts(cvs);
    const batch = batches.find((b) => b.cvsList.some((cv) => cv.status === 'Needs Review'));
    const cv = batch?.cvsList.find((c) => c.status === 'Needs Review');
    return {
      total: cvs.length,
      parts,
      toCheck: parts.find((p) => p.key === 'toCheck')?.count ?? 0,
      first: batch && cv ? { route: ['/cv-extraction', batch.id, 'review'], queryParams: { cvId: cv.id } } : null,
    };
  });

  private readonly cards = computed(() => {
    const lang = this.translationService.language();
    const t = (key: string, n?: number) => this.translationService.translate(key, n === undefined ? undefined : { n: this.num(n) });
    return new Map(
      this.dataService.cvBatches().map((batch) => {
        const parts = this.cvParts(batch.cvsList);
        const count = (key: string) => parts.find((p) => p.key === key)?.count ?? 0;
        const toCheck = count('toCheck');
        const reading = count('reading');
        return [
          batch.id,
          {
            toCheck,
            cells: cellsOf(parts, 63),
            summary: parts.map((p) => p.label).join(', '),
            tone: toCheck ? 'wait' : reading ? 'plain' : 'good',
            state: toCheck ? t('cvExtraction.card.toCheck', toCheck) : reading ? t('cvExtraction.card.reading', reading) : t('cvExtraction.card.finished'),
            confidence: batch.avgConfidence === null ? t('cvExtraction.card.noConfidence') : t('cvExtraction.card.confidence', batch.avgConfidence),
            day: shortDay(batch.createdAt.split(' at ')[0], lang),
          },
        ] as const;
      }),
    );
  });

  protected cardOf(batch: ExtractionBatch) {
    return this.cards().get(batch.id)!;
  }

  searchQuery = signal('');
  selectedStatus = signal('all');
  selectedPosition = signal('all');
  currentPage = signal(1);
  readonly pageSize = 12;

  /** Search and position (the status tabs count under these). */
  private matchesSearchAndPosition(b: ExtractionBatch): boolean {
    const q = this.searchQuery().trim().toLowerCase();
    const pos = this.selectedPosition();
    const matchesSearch = !q || [b.batchName, b.position, ...b.positions].join(' ').toLowerCase().includes(q);
    return matchesSearch && (pos === 'all' || b.positions.includes(pos));
  }

  readonly filteredBatches = computed(() => {
    const status = this.selectedStatus();
    return this.allBatches().filter((b) => (status === 'all' || b.status === status) && this.matchesSearchAndPosition(b));
  });

  /** The status tabs: all, to check, processing, completed, each with its count. */
  readonly statusTabs = computed(() => {
    this.translationService.language();
    const list = this.allBatches().filter((b) => this.matchesSearchAndPosition(b));
    const count = (status: string) => list.filter((b) => b.status === status).length;
    return [
      { key: 'all', label: this.translationService.translate('cvExtraction.filters.all'), count: list.length, hint: '' },
      ...(['Needs Review', 'Processing', 'Completed'] as const).map((status) => ({
        key: status as string,
        label: this.translationService.translate(this.statusKey(status)),
        count: count(status),
        hint: this.statusHint(status),
      })),
    ];
  });

  setStatus(key: string) {
    this.selectedStatus.set(key);
    this.onFilterChange();
  }

  /** The position picker: each position on its own, with how many batches have it, found by its search. */
  readonly positionMenuOpen = signal(false);
  readonly positionQuery = signal('');
  @ViewChild('positionSearch') private positionSearch?: ElementRef<HTMLInputElement>;

  readonly positionOptions = computed(() => {
    const counts = new Map<string, number>();
    for (const batch of this.allBatches()) {
      for (const name of new Set(batch.positions.map((p) => p.trim()).filter(Boolean))) counts.set(name, (counts.get(name) || 0) + 1);
    }
    const q = this.positionQuery().trim().toLowerCase();
    return Array.from(counts, ([name, count]) => ({ name, count }))
      .filter((option) => !q || option.name.toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name));
  });

  togglePositionMenu() {
    const open = !this.positionMenuOpen();
    this.positionMenuOpen.set(open);
    if (open) {
      this.positionQuery.set('');
      setTimeout(() => this.positionSearch?.nativeElement.focus());
    }
  }

  pickPosition(name: string) {
    this.selectedPosition.set(name);
    this.positionMenuOpen.set(false);
    this.onFilterChange();
  }

  readonly filtersOn = computed(() => !!this.searchQuery().trim() || this.selectedStatus() !== 'all' || this.selectedPosition() !== 'all');

  clearFilters() {
    this.searchQuery.set('');
    this.selectedStatus.set('all');
    this.selectedPosition.set('all');
    this.onFilterChange();
  }

  readonly totalPages = computed(() => Math.max(1, Math.ceil(this.filteredBatches().length / this.pageSize)));

  readonly pagedBatches = computed(() => {
    const page = Math.min(this.currentPage(), this.totalPages());
    const start = (page - 1) * this.pageSize;
    return this.filteredBatches().slice(start, start + this.pageSize);
  });

  onFilterChange() {
    this.currentPage.set(1);
  }

  goToPage(page: number) {
    if (page < 1 || page > this.totalPages()) return;
    this.currentPage.set(page);
  }

  openMenuBatchId = signal<string | null>(null);

  @HostListener('document:click')
  closeMenus() {
    this.openMenuBatchId.set(null);
    this.positionMenuOpen.set(false);
  }

  onBatchMenu(batch: ExtractionBatch) {
    this.openMenuBatchId.update((cur) => (cur === batch.id ? null : batch.id));
  }

  async onDeleteBatch(event: Event, batch: ExtractionBatch) {
    event.stopPropagation();
    this.openMenuBatchId.set(null);
    const ar = this.translationService.language() === 'ar';
    try {
      await this.dataService.deleteBatch(batch.id);
      this.toastService.show(ar ? `تم حذف الدفعة ${batch.batchCode}` : `Deleted batch "${batch.batchName}" and its CVs`, 'success');
    } catch {
      this.toastService.show(ar ? 'تعذر حذف الدفعة' : 'Failed to delete batch', 'error');
    }
  }

  statusKey(status: ExtractionBatch['status']): string {
    if (status === 'Processing') return 'cvExtraction.status.processing';
    if (status === 'Needs Review') return 'cvExtraction.status.needsReview';
    return 'cvExtraction.status.completed';
  }

  // ── Ask Gemini ──

  protected overviewContext(): TalkContext {
    const t = (key: string) => this.translationService.translate(key);
    return pageContext(
      'overview',
      t('cvExtraction.overview.title'),
      rowText(this.overviewMetrics().map((metric) => [t(metric.labelKey), metric.value] as const)),
      'batches',
    );
  }

  /** The table as filtered: what Ask Gemini at its top asks about. */
  protected readonly batchesContext = computed(() =>
    pageContext(
      'batches',
      this.translationService.translate('cvExtraction.batches.title'),
      this.filteredBatches().map((batch) => this.batchText(batch)).join('\n\n'),
      'batches',
    ),
  );

  protected batchContext(batch: ExtractionBatch): TalkContext {
    const label = `${this.translationService.translate('cvExtraction.table.batchName')}: ${batch.batchName}`;
    return pageContext('batches', label, this.batchText(batch), 'batchRow', batch.id);
  }

  protected talkContexts(): TalkContext[] {
    return [
      this.overviewContext(),
      this.batchesContext(),
      ...this.allBatches().map((batch) => this.batchContext(batch)),
    ];
  }

  /** A batch's row as the table shows it. */
  private batchText(batch: ExtractionBatch): string {
    const t = (key: string) => this.translationService.translate(key);
    const percent = (value: number | null) => (value === null ? '—' : `${value}%`);
    return rowText([
      [t('cvExtraction.table.batchName'), batch.batchName],
      ['Batch code', batch.batchCode],
      [t('cvExtraction.table.position'), batch.position],
      [t('cvExtraction.table.cvs'), batch.cvs],
      [t('cvExtraction.table.status'), t(this.statusKey(batch.status))],
      [t('cvExtraction.table.successRate'), percent(batch.successRate)],
      [t('cvExtraction.table.avgConfidence'), percent(batch.avgConfidence)],
    ]);
  }
}
