import { Component, ElementRef, HostListener, OnDestroy, OnInit, ViewChild, computed, effect, inject, signal, untracked } from '@angular/core';
import { HttpEventType } from '@angular/common/http';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { PagerComponent } from '../../components/pager/pager.component';
import { Crumb, PageCrumbsComponent } from '../../components/page-crumbs/page-crumbs.component';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { WorkspaceHeaderService } from '../../services/workspace-header.service';
import { BatchCvRecord, GeneralPosition, RecruitmentDataService, RequirementVerdict } from '../../services/recruitment-data.service';
import { TalentDeskApiService } from '../../services/talentdesk-api.service';
import { batchScope } from '../../services/talk.service';
import { TalkState } from '../../components/talk/talk.state';
import { TalkContext, pageWords } from '../../components/talk/talk.models';
import { PAGE_TALK_IMPORTS, PAGE_TALK_STYLES, PageTalkHost, pageContext, rowText } from '../../components/talk/page-talk';
import {
  GENERAL_HIRING_ACCEPT,
  RoleValue,
  acceptedFiles,
  candidateMatches,
  candidatesOf,
  cellValue,
  columnsByRole,
  initials,
  isNotStated,
  isStated,
  markTone,
  personLine,
  placeLine,
  roleValue,
  tableColumns,
  verdictCounts,
  verdictKey,
  verdictTone,
} from './general-hiring';
import { GENERAL_HIRING_STYLES } from './general-hiring.styles';
import { AccessService } from '../../services/access.service';
import { ViewOnlyTagComponent } from '../../components/view-only-tag.component';

/**
 * General Hiring: one position of a batch (its minimums and how its candidates did) and its candidates' table; a
 * candidate opens the review page with its CV and values. /cv-extraction/<batch>/positions/<position>, "none" for the
 * candidates under no position.
 */
@Component({
  selector: 'app-cv-extraction-position-page',
  standalone: true,
  imports: [ViewOnlyTagComponent, CommonModule, FormsModule, TranslatePipe, PagerComponent, PageCrumbsComponent, ...PAGE_TALK_IMPORTS],
  providers: [TalkState],
  templateUrl: './cv-extraction-position.page.html',
  styles: [PAGE_TALK_STYLES, GENERAL_HIRING_STYLES, `
    .row-menu {
      position: absolute;
      inset-inline-end: 0;
      top: calc(100% + 4px);
      z-index: 30;
      width: 240px;
      padding: 4px;
      border-radius: 10px;
      border: 1px solid var(--border-card);
      background: var(--bg-card);
      box-shadow: 0 16px 40px rgba(0, 0, 0, 0.4);
      text-align: start;
    }

    .row-menu--up {
      top: auto;
      bottom: calc(100% + 4px);
    }

    .row-item {
      display: flex;
      align-items: center;
      width: 100%;
      min-width: 0;
      padding: 7px 10px;
      border-radius: 6px;
      font-size: 12px;
      color: var(--text-primary);
      text-align: start;
      cursor: pointer;
    }

    .row-item:hover {
      background: var(--table-row-hover);
    }

    .row-item--danger {
      color: #fb7185;
    }

    .row-label {
      padding: 8px 10px 4px;
      font-size: 10.5px;
      font-weight: 600;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: var(--text-muted);
    }

    .row-sep {
      height: 1px;
      margin: 4px 6px;
      background: var(--border-divider);
    }
  `],
})
export class CvExtractionPositionPage extends PageTalkHost implements OnInit, OnDestroy {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private headerService = inject(WorkspaceHeaderService);
  private dataService = inject(RecruitmentDataService);
  private toastService = inject(ToastService);
  private api = inject(TalentDeskApiService);
  translationService = inject(TranslationService);

  protected readonly accept = GENERAL_HIRING_ACCEPT;
  protected readonly verdictKey = verdictKey;
  protected readonly verdictTone = verdictTone;
  protected readonly initials = initials;
  protected readonly markTone = markTone;
  protected readonly notStated = isNotStated;
  protected readonly stated = isStated;
  @ViewChild('filePicker') private filePicker?: ElementRef<HTMLInputElement>;

  batchId = '';
  readonly positionId = signal('');
  private readonly batchIdSignal = signal('');
  readonly found = signal(true);

  readonly batchRecord = computed(() => this.dataService.cvBatches().find((b) => b.id === this.batchIdSignal()));
  private readonly access = inject(AccessService);
  /** Not for someone the batch is shared with as a viewer. */
  readonly mayEdit = computed(() => this.access.mayEditBatch(this.batchRecord()));
  readonly position = computed<GeneralPosition | null>(
    () => this.batchRecord()?.positions?.find((p) => p.id === this.positionId()) || null,
  );
  readonly title = computed(() => {
    this.translationService.language();
    return this.position()?.designation || this.t('generalHiring.positions.unplacedTitle');
  });
  readonly candidates = computed(() =>
    candidatesOf(this.positionId(), this.batchRecord()?.positions, this.batchRecord()?.cvsList || []),
  );
  readonly readingCount = computed(() => this.candidates().filter((c) => c.status === 'Processing').length);

  /** Live: on each background reload the batch is read again; while candidates are read, every few seconds. */
  private readonly live = effect(() => {
    if (this.dataService.tick() === 0) return;
    untracked(() => {
      if (this.batchId) void this.dataService.loadBatchDetail(this.batchId, true);
    });
  });
  private poll?: ReturnType<typeof setInterval>;

  /** The header's "Add CVs": the file picker of this page (the files go to the batch). */
  private readonly addFilesRequests = effect(() => {
    if (this.headerService.addFilesRequest() === 0) return;
    untracked(() => this.filePicker?.nativeElement.click());
  });

  readonly crumbs = computed<Crumb[]>(() => [
    { label: this.t('workspace.tabs.cvExtraction'), link: ['/cv-extraction'] },
    { label: this.batchRecord()?.batchName || '…', link: ['/cv-extraction', this.batchIdSignal()] },
    { label: this.title() },
  ]);

  // ── The tiles and the table's filters ──

  readonly verdictFilter = signal('all');
  readonly searchQuery = signal('');
  readonly currentPage = signal(1);
  readonly pageSize = 10;

  readonly tiles = computed(() => {
    const counts = verdictCounts(this.candidates());
    return [
      { key: 'all', labelKey: 'generalHiring.overview.candidates', value: counts.total, tone: 'blue' },
      { key: 'met', labelKey: 'generalHiring.overview.met', value: counts.met, tone: 'ok' },
      { key: 'check', labelKey: 'generalHiring.overview.check', value: counts.check, tone: 'warn' },
      { key: 'notMet', labelKey: 'generalHiring.overview.notMet', value: counts.notMet, tone: 'bad' },
    ];
  });

  pickTile(key: string) {
    this.verdictFilter.set(key === 'all' || this.verdictFilter() === key ? 'all' : key);
    this.currentPage.set(1);
  }

  readonly filterLabel = computed(() => {
    this.translationService.language();
    const keys: Record<string, string> = {
      met: 'generalHiring.verdict.met', check: 'generalHiring.verdict.check', notMet: 'generalHiring.verdict.notMet',
      notEvaluated: 'generalHiring.verdict.notEvaluated', processing: 'generalHiring.row.reading',
      noCv: 'generalHiring.status.noCv', failed: 'generalHiring.row.failed',
    };
    return this.t(keys[this.verdictFilter()] || 'generalHiring.filter.all');
  });

  readonly visibleCandidates = computed(() =>
    this.candidates().filter((cv) => candidateMatches(cv, this.searchQuery(), this.verdictFilter())),
  );
  readonly totalPages = computed(() => Math.max(1, Math.ceil(this.visibleCandidates().length / this.pageSize)));
  readonly pagedCandidates = computed(() => {
    const start = (Math.min(this.currentPage(), this.totalPages()) - 1) * this.pageSize;
    return this.visibleCandidates().slice(start, start + this.pageSize);
  });

  // ── A row's values ──

  private readonly byRole = computed(() => columnsByRole(tableColumns(this.batchRecord()?.columns)));

  cellOf(cv: BatchCvRecord, role: string): RoleValue | null {
    return roleValue(cv, this.byRole(), role);
  }

  personOf(cv: BatchCvRecord): string {
    return personLine(cv, this.byRole(), (years) =>
      this.translationService.translate('generalHiring.row.age', { n: this.translationService.translateNumbers(years) }),
    );
  }

  placeOf(cv: BatchCvRecord): string {
    return placeLine(cv, this.byRole());
  }

  isRead(cv: BatchCvRecord): boolean {
    return cv.status === 'Completed' || cv.status === 'Needs Review';
  }

  markTitle(verdict: RequirementVerdict | 'none' | null | undefined, what: string): string {
    return `${this.t(`generalHiring.check.${what}`)}: ${this.t(verdictKey(verdict || 'none'))}`;
  }

  countLabel(n: number): string {
    return n === 1
      ? this.t('generalHiring.head.candidatesOne')
      : this.translationService.translate('generalHiring.head.candidatesMany', { n: this.translationService.translateNumbers(n) });
  }

  // ── Opening, moving and removing candidates ──

  openCandidate(cv: BatchCvRecord) {
    this.menuFor.set(null);
    this.router.navigate(['/cv-extraction', this.batchId, 'review'], { queryParams: { cvId: cv.id } });
  }

  readonly menuFor = signal<string | null>(null);

  toggleMenu(id: string) {
    this.menuFor.update((cur) => (cur === id ? null : id));
  }

  @HostListener('document:click')
  closeMenus() {
    this.menuFor.set(null);
  }

  /** The positions a candidate of this page can move to. */
  readonly moveTargets = computed(() => (this.batchRecord()?.positions || []).filter((p) => p.id !== this.positionId()));

  /** A candidate placed under another position; its check against the new minimums follows in the background. */
  async moveCandidate(cv: BatchCvRecord, positionId: string) {
    this.menuFor.set(null);
    try {
      this.dataService.storeBatchDetail(await firstValueFrom(this.api.moveBatchCandidate(this.batchId, cv.id, positionId)));
      this.toastService.show(this.t('generalHiring.positions.moved'), 'success');
      setTimeout(() => void this.dataService.loadBatchDetail(this.batchId, true), 5000);
    } catch (err: any) {
      this.toastService.show(err?.error?.detail || this.t('generalHiring.errors.save'), 'error');
    }
  }

  async removeCandidate(cv: BatchCvRecord) {
    this.menuFor.set(null);
    const ar = this.translationService.language() === 'ar';
    try {
      await this.dataService.deleteBatchCv(this.batchId, cv.id);
      this.toastService.show(ar ? `تم حذف ${cv.candidate}` : `Removed ${cv.candidate || cv.cvName}`, 'success');
    } catch {
      this.toastService.show(ar ? 'تعذر حذف المرشح' : 'The candidate could not be removed', 'error');
    }
  }

  onPickFiles(event: Event) {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files || []);
    input.value = '';
    void this.addFiles(files);
  }

  /** More files for the batch (CVs for rows without one, or more candidates), read in the background. */
  private async addFiles(files: File[]) {
    const { accepted, rejected } = acceptedFiles(files);
    if (rejected.length) this.toastService.show(`${this.t('generalHiring.upload.skipped')}: ${rejected.join(', ')}`, 'info');
    if (!accepted.length) return;
    try {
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
    }
  }

  // ── Editing the position ──

  readonly editing = signal(false);
  draft = { designation: '', code: '', minDegree: '', minExperience: '' };

  startEdit() {
    const p = this.position();
    if (!p) return;
    this.draft = { designation: p.designation, code: p.code, minDegree: p.minDegree, minExperience: p.minExperience };
    this.editing.set(true);
  }

  /** The designation, code or minimums changed (the candidates are checked again when the minimums did). */
  async savePosition(event: Event) {
    event.preventDefault();
    const p = this.position();
    if (!p || !this.draft.designation.trim()) return;
    const body = {
      designation: this.draft.designation.trim(), code: this.draft.code.trim(),
      min_degree: this.draft.minDegree.trim(), min_experience: this.draft.minExperience.trim(),
    };
    try {
      this.dataService.storeBatchDetail(await firstValueFrom(this.api.updateBatchPosition(this.batchId, p.id, body)));
      this.editing.set(false);
      this.setHeader();
      if (p.minDegree !== body.min_degree || p.minExperience !== body.min_experience) {
        this.toastService.show(this.t('generalHiring.positions.recheckStarted'), 'info');
        setTimeout(() => void this.dataService.loadBatchDetail(this.batchId, true), 5000);
      }
    } catch (err: any) {
      this.toastService.show(err?.error?.detail || this.t('generalHiring.errors.save'), 'error');
    }
  }

  async deletePosition() {
    const p = this.position();
    if (!p) return;
    try {
      this.dataService.storeBatchDetail(await firstValueFrom(this.api.deleteBatchPosition(this.batchId, p.id)));
      this.router.navigate(['/cv-extraction', this.batchId]);
    } catch (err: any) {
      this.toastService.show(err?.error?.detail || this.t('generalHiring.errors.save'), 'error');
    }
  }

  // ── Page life ──

  async ngOnInit() {
    this.batchId = this.route.snapshot.paramMap.get('id') || '';
    this.batchIdSignal.set(this.batchId);
    this.positionId.set(this.route.snapshot.paramMap.get('positionId') || 'none');
    const show = this.route.snapshot.queryParamMap.get('show');
    if (show) this.verdictFilter.set(show);
    // Ask Gemini about this batch: the backend reads it and its candidates itself (page_talk.py).
    this.talk.openPage(batchScope(this.batchId), 'batch', pageWords('batch'));
    this.setHeader();
    await this.dataService.loadBatchDetail(this.batchId, true);
    const record = this.batchRecord();
    this.found.set(!!record && (this.positionId() === 'none' || !!this.position()));
    this.setHeader();
    this.poll = setInterval(() => {
      if (this.readingCount() > 0) void this.dataService.loadBatchDetail(this.batchId, true);
    }, 4000);
  }

  ngOnDestroy() {
    this.headerService.clearOverride();
    if (this.poll) clearInterval(this.poll);
  }

  private setHeader() {
    this.headerService.setOverride({
      title: this.title(),
      subtitle: this.translationService.translate('generalHiring.position.headerSubtitle', { batch: this.batchRecord()?.batchName || '' }),
      mode: 'batch-detail',
      backRoute: `/cv-extraction/${this.batchId}`,
    });
  }

  private t(key: string): string {
    return this.translationService.translate(key);
  }

  // ── Ask Gemini ──

  protected overviewContext(): TalkContext {
    const p = this.position();
    const text = rowText([
      [this.t('generalHiring.positions.designation'), this.title()],
      [this.t('generalHiring.positions.code'), p?.code || '-'],
      [this.t('generalHiring.positions.minDegree'), p?.minDegree || '-'],
      [this.t('generalHiring.positions.minExperience'), p?.minExperience || '-'],
      ...this.tiles().map((tile) => [this.t(tile.labelKey), tile.value] as const),
      ['Batch', this.batchRecord()?.batchName || ''],
    ]);
    return pageContext('overview', this.title(), text, 'batch');
  }

  protected readonly candidatesContext = computed(() =>
    pageContext('cvs', `${this.title()}: ${this.t('generalHiring.position.candidatesTitle')}`,
      this.visibleCandidates().map((cv) => this.cvText(cv)).join('\n\n'), 'batch'),
  );

  protected cvContext(cv: BatchCvRecord): TalkContext {
    return pageContext('cvs', `${this.t('generalHiring.table.candidate')}: ${cv.candidate || cv.cvName}`, this.cvText(cv), 'cvRow', cv.id);
  }

  protected talkContexts(): TalkContext[] {
    return [this.overviewContext(), this.candidatesContext(), ...this.candidates().map((cv) => this.cvContext(cv))];
  }

  private cvText(cv: BatchCvRecord): string {
    return rowText([
      [this.t('generalHiring.positions.designation'), this.title()],
      ...tableColumns(this.batchRecord()?.columns).map((column) => [column.header, cellValue(cv, column)] as const),
      [this.t('generalHiring.table.requirement'), this.isRead(cv) ? this.t(verdictKey(cv.requirement)) : '-'],
      [this.t('generalHiring.table.remarks'), cv.status === 'Failed' ? cv.error || '' : cv.remarks || ''],
    ]);
  }
}
