import { Component, ElementRef, HostListener, OnDestroy, OnInit, ViewChild, computed, effect, inject, signal, untracked } from '@angular/core';
import { HttpEventType } from '@angular/common/http';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { PagerComponent } from '../../components/pager/pager.component';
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
  isNotStated,
  isStated,
  outcomes,
  personLine,
  placeLine,
  roleValue,
  tableColumns,
  verdictChip,
  verdictKey,
} from './general-hiring';
import { TONE_ICON, UI, cellsOf } from '../../components/ui';
import { BandActionsDirective } from '../../layout/workspace-header/band-actions.directive';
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
  imports: [ViewOnlyTagComponent, BandActionsDirective, NgTemplateOutlet, FormsModule, TranslatePipe, PagerComponent, ...UI, ...PAGE_TALK_IMPORTS],
  providers: [TalkState],
  templateUrl: './cv-extraction-position.page.html',
  styles: [PAGE_TALK_STYLES, `
    .tops { display: grid; gap: 16px; }
    @media (min-width: 1000px) { .tops { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); } }
    .squares > span { height: 20px; }
    .minimums { margin: 4px 0 0; }
    .minimums > div { display: flex; justify-content: space-between; gap: 24px; padding-block: 11px; }
    .minimums > div + div { border-top: 1px solid var(--td-hair); }
    dt { flex: none; color: var(--td-t2); }
    dd { margin: 0; font-weight: 600; text-align: end; }
    .edit { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px; margin-top: 12px; }
    .whole { grid-column: 1 / -1; }

    .people { --cols: minmax(0, 2.2fr) minmax(0, 2fr) minmax(0, 1.4fr) minmax(0, 1.6fr) 150px 36px; }
    @media (max-width: 1199.98px) { .people { --cols: minmax(0, 2.2fr) minmax(0, 2fr) minmax(0, 1.4fr) 150px 36px; } }
    .value { display: flex; align-items: center; gap: 8px; min-width: 0; }
    .unsure { color: var(--td-warn); }
    .menu-label { display: block; padding: 8px 10px 4px; font-size: 12px; font-weight: 600; color: var(--td-t3); }
    .skeleton { display: inline-block; width: 64px; height: 10px; border-radius: 999px; background: var(--td-track); animation: read-pulse 1.2s ease-in-out infinite; }
    @keyframes read-pulse { 50% { opacity: 0.4; } }
    @container rows (max-width: 819px) { .people .td-actions { position: absolute; inset-inline-end: 10px; top: 14px; } .people .td-who { padding-inline-end: 36px; } }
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
  protected readonly chipOf = verdictChip;
  protected readonly icons = TONE_ICON;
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


  // ── The tiles and the table's filters ──

  readonly verdictFilter = signal('all');
  readonly searchQuery = signal('');
  readonly currentPage = signal(1);
  readonly pageSize = 10;

  /** The candidates in groups by how they did: the squares and their legend. */
  readonly parts = computed(() => {
    this.translationService.language();
    return outcomes(this.candidates()).map((part) => ({
      ...part,
      label: this.translationService.translate(`generalHiring.outcome.${part.key}`, { n: this.translationService.translateNumbers(part.count) }),
    }));
  });
  readonly cells = computed(() => cellsOf(this.parts(), 63));

  /** The table's tabs: everyone, the verdicts, and the states that hold someone (or are filtered by). */
  readonly tabs = computed(() => {
    this.translationService.language();
    const list = this.candidates();
    const tab = (key: string, labelKey: string, always = false) => ({
      key, always, label: this.t(labelKey), count: list.filter((cv) => candidateMatches(cv, '', key)).length,
    });
    return [
      tab('all', 'cvExtraction.filters.all', true),
      tab('met', 'generalHiring.verdict.met', true),
      tab('check', 'generalHiring.verdict.check', true),
      tab('notMet', 'generalHiring.verdict.notMet', true),
      tab('notEvaluated', 'generalHiring.verdict.notEvaluated'),
      tab('processing', 'generalHiring.row.reading'),
      tab('noCv', 'generalHiring.status.noCv'),
      tab('failed', 'generalHiring.row.failed'),
    ].filter((t) => t.always || t.count > 0 || this.verdictFilter() === t.key);
  });

  pickTab(key: string) {
    this.verdictFilter.set(key);
    this.currentPage.set(1);
  }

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
    await this.dataService.loadBatchDetail(this.batchId, true);
    const record = this.batchRecord();
    this.found.set(!!record && (this.positionId() === 'none' || !!this.position()));
    this.poll = setInterval(() => {
      if (this.readingCount() > 0) void this.dataService.loadBatchDetail(this.batchId, true);
    }, 4000);
  }

  ngOnDestroy() {
    this.headerService.clearOverride();
    if (this.poll) clearInterval(this.poll);
  }

  private readonly header = effect(() => {
    this.translationService.language();
    this.setHeader();
  });

  private setHeader() {
    this.headerService.setOverride({
      title: this.title(),
      subtitle: [this.position()?.code, this.countLabel(this.candidates().length)].filter(Boolean).join(', '),
      mode: 'batch-detail',
      crumbs: [
        { label: this.t('workspace.tabs.cvExtraction'), link: ['/cv-extraction'] },
        { label: this.batchRecord()?.batchName || '…', link: ['/cv-extraction', this.batchId] },
      ],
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
      ...this.tabs().map((tab) => [tab.label, tab.count] as const),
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
