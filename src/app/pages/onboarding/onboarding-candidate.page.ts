import { TopBandComponent } from '../../layout/top-band/top-band.component';
import { Component, DestroyRef, inject, signal, computed, effect, untracked } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';
import { DocKind, IconName, UI, docKind } from '../../components/ui';
import { Crumb } from '../../components/page-crumbs/page-crumbs.component';
import { PersonHeadComponent } from '../../components/person-head/person-head.component';
import { PDF_FIT_ZOOM, PdfHighlightViewerComponent } from '../../components/pdf-highlight-viewer/pdf-highlight-viewer.component';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { ScrollToTopComponent } from '../../components/scroll-to-top/scroll-to-top.component';
import { FileViewerComponent } from '../../components/file-viewer/file-viewer.component';
import { aiIcon, aiName } from '../../ai-brand';
import { RecruitmentDataService, OnboardingCandidateRecord, withDocumentsFirst } from '../../services/recruitment-data.service';
import { TalentDeskApiService } from '../../services/talentdesk-api.service';
import { errorDetail } from '../../services/http-error';
import { candidateScope } from '../../services/talk.service';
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

export interface OracleFieldRow {
  labelKey: string;
  value: string;
  discrepancy?: {
    oracleValue: string;
    documentValue: string;
    resolved: boolean;
  };
}

export type DocumentCardState = 'missing' | 'extracting' | 'completed';

export interface OnboardingDocumentCard {
  id: string;
  title: string;
  titleAr: string;
  fileName: string;
  mimeType: string;
  state: DocumentCardState;
  extractedFields: OracleFieldRow[];
  hasFile: boolean;
  /** The stored file, so a new one in its place is read again. */
  fileUri: string;
  aiNote: string;
  /** The AI could not read the file, or it is not the document asked for. */
  needsLook: boolean;
  /** The AI's reading failed: it can be read again. */
  aiCheckFailed: boolean;
}

export interface OnboardingCandidateProfile {
  id: string;
  nameEn: string;
  nameAr: string;
  position: string;
  department: string;
  oracleId: string;
  oracleStatus: string;
  startDate: string;
  oracleFields: OracleFieldRow[];
  documents: OnboardingDocumentCard[];
}

@Component({
  selector: 'app-onboarding-candidate-page',
  standalone: true,
  imports: [...UI, TopBandComponent, PersonHeadComponent, ViewOnlyTagComponent, NgTemplateOutlet, TranslatePipe, ScrollToTopComponent, FileViewerComponent, PdfHighlightViewerComponent, ...PAGE_TALK_IMPORTS],
  providers: [TalkState],
  templateUrl: './onboarding-candidate.page.html',
  styles: [PAGE_TALK_STYLES, `
    .detail-wrap { container: detail / inline-size; }
    .detail { display: grid; grid-template-columns: minmax(0, 1.42fr) minmax(0, 1fr); align-items: start; gap: 20px; }
    @container detail (max-width: 819px) { .detail { grid-template-columns: minmax(0, 1fr); gap: 16px; } }
    /* A job that asks for no documents: the facts take the page. */
    .detail.is-bare { grid-template-columns: minmax(0, 1fr); }
    .is-bare > .docs { display: none; }
    .is-bare > .td-stack { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 380px), 1fr)); align-items: start; gap: 20px; }
    .docs { overflow: hidden; container: docs / inline-size; }
    .doc-bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px; padding: 10px 12px 10px 20px; }
    :host-context([dir='rtl']) .doc-bar { padding: 10px 20px 10px 12px; }
    .doc-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; font-weight: 600; color: var(--td-ink); }
    .doc-body { height: min(560px, 62vh); overflow: auto; padding: 4px 20px 20px; }
    .doc-state { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; height: 100%; padding: 16px; text-align: center; font-size: 14px; color: var(--td-t2); }
    .spinner { width: 22px; height: 22px; border: 2px solid currentColor; border-top-color: transparent; border-radius: 999px; animation: spin 0.8s linear infinite; }
    @keyframes spin { to { transform: rotate(360deg); } }
    .fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 28px; margin-top: 10px; }
    @container docs (max-width: 559px) { .fields { grid-template-columns: minmax(0, 1fr); } }
    .fields dd { display: inline-flex; align-items: center; gap: 10px; }
    .card-line { display: flex; align-items: flex-start; gap: 9px; min-width: 0; }
    .card-line > app-icon { margin-top: 2px; }
    .option { display: flex; align-items: center; gap: 12px; width: 100%; padding: 11px 16px; border: 2px solid var(--td-line); border-radius: 10px; background: none; color: var(--td-ink); font-size: 13px; text-align: start; cursor: pointer; }
    .option:hover:not(:disabled) { border-color: var(--td-t3); }
    .option:disabled { cursor: default; }
    .option.is-on { border-color: var(--td-accent-ink); background: var(--td-selected); }
    .option b { display: block; font-size: 16px; font-weight: 600; overflow-wrap: anywhere; }
    .option span > span { color: var(--td-t2); }
    .radio { flex: none; width: 18px; height: 18px; border: 1.5px solid var(--td-t3); border-radius: 999px; }
    .option:disabled .radio { display: none; }
    .option.is-on .radio { border: 5px solid var(--td-accent-ink); background: #fff; }
    .date { width: 160px; height: 36px; font-weight: 600; }
    :host-context(.light) .date { color-scheme: light; }
    .date { color-scheme: dark; }
    .is-busy { cursor: wait; opacity: 0.7; }
    @media (prefers-reduced-motion: reduce) { .spinner { animation: none; } }
  `],
})
export class OnboardingCandidatePage extends PageTalkHost {
  readonly aiIcon = aiIcon();
  readonly aiName = aiName();
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private toastService = inject(ToastService);
  private dataService = inject(RecruitmentDataService);
  translationService = inject(TranslationService);

  private api = inject(TalentDeskApiService);

  candidateId = '';
  /** The route's new hire, for what is worked out from it (the pager). */
  private readonly routeId = signal('');
  /** False when the candidate could not be loaded (removed, or not this user's). */
  found = signal(true);
  profile = signal<OnboardingCandidateProfile>({
    id: '',
    nameEn: '',
    nameAr: '',
    position: '',
    department: '',
    oracleId: '',
    oracleStatus: '',
    startDate: '',
    oracleFields: [],
    documents: [],
  });
  hiredAt = signal('');
  /** What the approval rests on in Oracle (Suitable, Interview Passed, Accepted...), or Approved. */
  approvedAs = signal('');
  /** In Progress, Overdue (the start date passed with a document open) or Completed. */
  status = signal<OnboardingCandidateRecord['status']>('In Progress');
  /** The candidate as the server sent them (the upload goes to their application's document). */
  private record: OnboardingCandidateRecord | null = null;
  /** The document whose file is uploading, if any. */
  uploadingDocId = signal<string | null>(null);
  savingStartDate = signal(false);
  /** The candidate came from Oracle: missing documents are waited for from there. */
  fromHr = signal(false);
  private lastShown = '';
  /** While the AI reads the received documents, the page looks again every few seconds. */
  private readingTimer: ReturnType<typeof setTimeout> | undefined;

  /** Live: on each background reload the candidate is read again. */
  private readonly live = effect(() => {
    if (this.dataService.tick() === 0) return;
    untracked(() => this.refreshQuietly());
  });
  documents = signal<OnboardingDocumentCard[]>([]);
  oracleFields = signal<OracleFieldRow[]>([]);
  private readonly access = inject(AccessService);
  isPushed = signal(false);

  /** Documents whose file came in (from Oracle, or with the application). */
  uploadedCount = computed(() => this.documents().filter((d) => d.hasFile).length);
  totalDocs = computed(() => this.documents().length);
  readingCount = computed(() => this.documents().filter((d) => d.state === 'extracting').length);
  discrepanciesCount = computed(() => {
    let count = 0;
    for (const doc of this.documents()) {
      if (doc.state !== 'completed') continue;
      for (const f of doc.extractedFields) {
        if (f.discrepancy && !f.discrepancy.resolved) count++;
      }
    }
    return count;
  });

  /** Every required document is in, read, and nothing differs from the application. */
  profileReady = computed(
    () => this.uploadedCount() === this.totalDocs() && this.totalDocs() > 0 && this.readingCount() === 0 && this.discrepanciesCount() === 0
  );

  /** What the profile still waits for, in one line. */
  readinessLine = computed(() => {
    const ar = this.translationService.language() === 'ar';
    if (this.totalDocs() === 0) return ar ? 'لا تطلب هذه الوظيفة أي مستندات' : 'This vacancy requires no documents';
    if (this.profileReady()) return ar ? 'تم استلام جميع المستندات والتحقق منها' : 'All documents received and checked';
    const missing = this.totalDocs() - this.uploadedCount();
    if (missing > 0) {
      const from = this.fromHr() ? (ar ? ' من Oracle' : ' from Oracle') : '';
      return ar ? `بانتظار ${this.num(missing)} من المستندات${from}` : `Waiting for ${missing} document${missing === 1 ? '' : 's'}${from}`;
    }
    if (this.readingCount() > 0) return ar ? 'يقرأ الذكاء الاصطناعي المستندات' : 'The AI is reading the documents';
    return ar ? 'راجع الاختلافات أدناه' : 'Settle the differences below';
  });

  constructor() {
    super();
    inject(DestroyRef).onDestroy(() => clearTimeout(this.readingTimer));
    // Another new hire (the pager) opens on the same page: everything shown is then theirs.
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe((params) => void this.load(params.get('id') || ''));
    // The open document follows the choice, and a new file in its place.
    effect(() => {
      const doc = this.current();
      const key = doc?.hasFile ? `${this.routeId()}|${doc.id}|${doc.fileUri}` : '';
      untracked(() => void this.loadPreview(doc, key));
    });
    // Another difference to settle starts on the document's value again.
    effect(() => {
      this.differenceKey();
      untracked(() => this.choice.set('document'));
    });
  }

  private async load(id: string) {
    if (id === this.candidateId) return;
    this.candidateId = id;
    this.routeId.set(id);
    clearTimeout(this.readingTimer);
    this.found.set(true);
    this.selectedId.set(null);
    this.viewing.set(null);
    // Ask Gemini about this candidate: the backend reads the Oracle data and documents itself (page_talk.py).
    this.talk.openPage(candidateScope(this.candidateId), 'candidate', pageWords('candidate'));
    const record = await this.dataService.loadOnboardingCandidate(id, true);
    if (this.candidateId !== id) return; // another one was opened meanwhile
    if (record) {
      this.applyRecord(record);
    } else {
      this.found.set(false);
    }
  }

  private applyRecord(p: OnboardingCandidateRecord) {
    this.lastShown = JSON.stringify(p);
    this.record = p;
    this.approvedAs.set(p.approvedAs || '');
    this.status.set(p.status);
    const docs: OnboardingDocumentCard[] = (p.documents || []).map((d) => {
      const fields = (d.extractedFields || []).map((f) => ({
        ...f,
        discrepancy: f.discrepancy ? { ...f.discrepancy } : undefined,
      }));
      return {
        id: d.id,
        title: d.title || d.id,
        titleAr: d.titleAr || '',
        fileName: d.fileName,
        mimeType: d.mimeType || '',
        state: d.state,
        extractedFields: fields,
        hasFile: Boolean(d.fileUri),
        fileUri: d.fileUri || '',
        aiNote: d.aiNote || '',
        needsLook: Boolean(d.aiCheckFailed || d.wrongDocument),
        aiCheckFailed: Boolean(d.aiCheckFailed),
      };
    });

    const fields = (p.oracleFields || []).map((f) => ({ ...f }));
    this.profile.set({
      id: p.id,
      nameEn: p.nameEn,
      nameAr: p.nameAr,
      position: p.position,
      department: p.department,
      oracleId: p.oracleId,
      oracleStatus: p.status,
      startDate: p.startDate,
      oracleFields: fields,
      documents: docs,
    });
    this.oracleFields.set(fields);
    this.documents.set(docs);
    this.isPushed.set(Boolean(p.pushedAt));
    this.hiredAt.set(p.hiredAt || '');
    this.fromHr.set(p.source === 'hr');
    clearTimeout(this.readingTimer);
    if (docs.some((d) => d.state === 'extracting')) {
      this.readingTimer = setTimeout(() => this.refreshQuietly(), 4000);
    }
  }

  /** Reads the candidate again without a loader; the page changes only when the data did. */
  private refreshQuietly() {
    if (!this.candidateId || !this.found()) return;
    const id = this.candidateId;
    void this.dataService.loadOnboardingCandidate(id, true).then((record) => {
      if (this.candidateId !== id) return;
      if (record && JSON.stringify(record) !== this.lastShown) this.applyRecord(record);
      else if (record && record.documents?.some((d) => d.state === 'extracting')) {
        clearTimeout(this.readingTimer);
        this.readingTimer = setTimeout(() => this.refreshQuietly(), 4000);
      }
    });
  }

  /** The document's name in the page's language. */
  docTitle(doc: OnboardingDocumentCard): string {
    return this.translationService.language() === 'ar' ? doc.titleAr || doc.title : doc.title;
  }

  // ── The page's title: who starts, and where they are in the list ──

  readonly name = computed(() => {
    const { nameEn, nameAr } = this.profile();
    return this.translationService.language() === 'ar' ? nameAr || nameEn : nameEn;
  });

  readonly subtitle = computed(() => {
    const { position, department, oracleId } = this.profile();
    const oracle = oracleId ? `${this.translationService.translate('onboardingDetail.oracleNo')} ${oracleId}` : '';
    return [position, department, oracle].filter(Boolean).join(this.translationService.isRtl() ? '، ' : ', ');
  });

  /** The new hires before and after, in the order of the onboarding page. */
  readonly place = computed(() => {
    const list = withDocumentsFirst(this.dataService.onboardingCandidates());
    const i = list.findIndex((c) => c.id === this.routeId());
    return i < 0 || list.length < 2 ? null : { n: i + 1, total: list.length, prev: list[i - 1]?.id ?? null, next: list[i + 1]?.id ?? null };
  });

  readonly crumbs = computed<Crumb[]>(() => {
    const at = this.place();
    const t = (key: string, params?: Record<string, string>) => this.translationService.translate(key, params);
    return [
      { label: t('workspace.tabs.onboarding'), link: ['/onboarding'] },
      ...(at ? [{ label: t('applicantPage.pager.position', { n: this.num(at.n), total: this.num(at.total) }) }] : []),
    ];
  });

  goTo(id: string | null) {
    if (id) this.router.navigate(['/onboarding', id]);
  }

  protected num(value: number): string {
    return this.translationService.translateNumbers(value);
  }

  // ── The documents as small sheets, and the open one ──

  readonly selectedId = signal<string | null>(null);
  /** The open document: the chosen one, else the first that needs a person, else the first with a file. */
  readonly current = computed(() => {
    const docs = this.documents();
    return docs.find((d) => d.id === this.selectedId()) ?? docs.find((d) => this.toLookAt(d)) ?? docs.find((d) => d.hasFile) ?? docs[0] ?? null;
  });

  private toLookAt(doc: OnboardingDocumentCard): boolean {
    return doc.state === 'completed' && (doc.needsLook || doc.extractedFields.some((f) => f.discrepancy && !f.discrepancy.resolved));
  }

  markOf(doc: OnboardingDocumentCard): { tone: string | null; icon: IconName } {
    if (doc.state === 'missing') return { tone: null, icon: 'clock' };
    if (doc.state === 'extracting') return { tone: null, icon: 'dots' };
    return this.toLookAt(doc) ? { tone: 'wait', icon: 'warn' } : { tone: 'good', icon: 'check' };
  }

  kindOf(doc: OnboardingDocumentCard): DocKind {
    return doc.state === 'missing' ? 'none' : docKind(doc.id, doc.title);
  }

  readonly preview = signal<ArrayBuffer | null>(null);
  readonly previewLoading = signal(false);
  readonly zoom = signal(PDF_FIT_ZOOM);
  private previewKey = '';

  /** The open document as the server's PDF; what has none (a spreadsheet) opens in the large viewer only. */
  private async loadPreview(doc: OnboardingDocumentCard | null, key: string) {
    if (key === this.previewKey) return;
    this.previewKey = key;
    this.preview.set(null);
    this.zoom.set(PDF_FIT_ZOOM);
    this.previewLoading.set(!!key);
    if (!doc || !key) return;
    try {
      const pdf = await firstValueFrom(this.api.fetchArrayBuffer(`${this.api.getOnboardingDocumentFileUrl(this.candidateId, doc.id)}?as_pdf=true`));
      if (this.previewKey === key) this.preview.set(pdf?.byteLength ? pdf : null);
    } catch {
      // No PDF of it: the page says it shows in the large viewer.
    } finally {
      if (this.previewKey === key) this.previewLoading.set(false);
    }
  }

  // ── A value the document and Oracle do not agree on ──

  readonly choice = signal<'oracle' | 'document'>('document');
  readonly settling = signal(false);
  /** The difference to settle now: the open document's first one, else the first of any document. */
  readonly difference = computed(() => {
    const open = this.current();
    const docs = this.documents();
    for (const doc of open ? [open, ...docs] : docs) {
      if (doc.state !== 'completed') continue;
      const field = doc.extractedFields.find((f) => f.discrepancy && !f.discrepancy.resolved);
      if (!field?.discrepancy) continue;
      return {
        doc,
        field,
        options: [
          { choice: 'document' as const, value: field.discrepancy.documentValue, from: this.docTitle(doc) },
          { choice: 'oracle' as const, value: field.discrepancy.oracleValue, from: 'Oracle' },
        ],
      };
    }
    return null;
  });
  private readonly differenceKey = computed(() => {
    const diff = this.difference();
    return diff ? `${diff.doc.id}|${diff.field.labelKey}` : '';
  });

  async settle() {
    const diff = this.difference();
    if (!diff || this.settling()) return;
    this.settling.set(true);
    await this.resolveDiscrepancy(diff.doc.id, diff.field.labelKey, this.choice());
    this.settling.set(false);
  }

  /** Has the AI read the document again (after a failed reading). */
  async readAgain(docId: string) {
    try {
      const record = await this.dataService.readOnboardingDocumentAgain(this.candidateId, docId);
      if (record) this.applyRecord(record);
    } catch (err) {
      this.toastService.show(
        errorDetail(err) || (this.translationService.language() === 'ar' ? 'تعذرت إعادة القراءة' : 'Could not read the document again'),
        'error'
      );
    }
  }

  /** The document open in the file viewer, with its file's addresses. */
  readonly viewing = signal<{ title: string; fileName: string; mimeType: string; file: string; download: string; pdf: string; html: string } | null>(null);

  viewDocument(docId: string) {
    const doc = this.documents().find((d) => d.id === docId);
    if (!doc?.hasFile) return;
    const file = this.api.getOnboardingDocumentFileUrl(this.candidateId, docId);
    this.viewing.set({
      title: this.docTitle(doc),
      fileName: doc.fileName,
      mimeType: doc.mimeType,
      file,
      download: `${file}?download=true`,
      pdf: `${file}?as_pdf=true`,
      html: this.api.getOnboardingDocumentPreviewHtmlUrl(this.candidateId, docId),
    });
  }

  async resolveDiscrepancy(docId: string, labelKey: string, choice: 'oracle' | 'document') {
    try {
      const record = await this.dataService.resolveOnboardingDiscrepancy(this.candidateId, docId, labelKey, choice);
      if (record) this.applyRecord(record);
      this.toastService.show(this.translationService.translate('onboardingDetail.discrepancyResolvedToast'), 'success');
    } catch (err) {
      this.toastService.show(errorDetail(err) || (this.translationService.language() === 'ar' ? 'تعذر الحفظ' : 'Could not save the choice'), 'error');
    }
  }

  /** Documents can be uploaded while the profile is open and the candidate's application is known. */
  mayEdit(): boolean {
    return this.access.mayEditCandidate(this.record);
  }

  canUpload(): boolean {
    return this.mayEdit() && !this.isPushed() && !!this.record?.jobId && !!this.record?.applicantId;
  }

  /**
   * Uploads a missing document, or a file in place of a wrong one, onto the candidate's application (it holds the
   * file from then on); the AI reads the new file.
   */
  async uploadDocument(doc: OnboardingDocumentCard, event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || !this.record || this.uploadingDocId()) return;
    const ar = this.translationService.language() === 'ar';
    this.uploadingDocId.set(doc.id);
    try {
      const record = await this.dataService.uploadOnboardingDocument(this.record, doc.id, file);
      if (record) this.applyRecord(record);
      this.toastService.show(
        ar ? `تم رفع ${this.docTitle(doc)}؛ يقرؤه الذكاء الاصطناعي الآن` : `${this.docTitle(doc)} uploaded; the AI is reading it`,
        'success'
      );
    } catch (err) {
      this.toastService.show(errorDetail(err) || (ar ? 'تعذر رفع المستند' : 'The document could not be uploaded'), 'error');
    } finally {
      this.uploadingDocId.set(null);
    }
  }

  /** Sets the day the candidate starts (empty clears it); past it with a document open, the candidate is Overdue. */
  async setStartDate(value: string) {
    if (this.savingStartDate() || value === (this.profile().startDate || '')) return;
    this.savingStartDate.set(true);
    try {
      const record = await this.dataService.setOnboardingStartDate(this.candidateId, value);
      if (record) this.applyRecord(record);
    } catch (err) {
      this.toastService.show(
        errorDetail(err) || (this.translationService.language() === 'ar' ? 'تعذر حفظ تاريخ البدء' : 'The start date could not be saved'),
        'error'
      );
      this.profile.update((p) => ({ ...p })); // the input shows the saved date again
    } finally {
      this.savingStartDate.set(false);
    }
  }

  /** The start date for the date input: a YYYY-MM-DD value, or empty for any other text. */
  startDateValue(): string {
    const value = this.profile().startDate || '';
    return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : '';
  }

  // ── Ask Gemini ──

  protected oracleContext(): TalkContext {
    const t = (key: string) => this.translationService.translate(key);
    return pageContext(
      'oracle',
      t('onboardingDetail.dataFromOracle'),
      rowText(this.oracleFields().map((row) => [t(row.labelKey), row.value] as const)),
      'candidateOracle',
    );
  }

  protected documentsContext(): TalkContext {
    return pageContext(
      'documents',
      this.translationService.translate('onboardingDetail.docsAndExtracted'),
      this.documents().map((doc) => this.documentText(doc)).join('\n\n'),
      'candidateDocs',
    );
  }

  protected documentContext(doc: OnboardingDocumentCard): TalkContext {
    const t = (key: string) => this.translationService.translate(key);
    const label = `${t('onboardingDetail.documents')}: ${this.docTitle(doc)}`;
    return pageContext('documents', label, this.documentText(doc), 'candidateDocRow', doc.id);
  }

  protected talkContexts(): TalkContext[] {
    return [
      this.oracleContext(),
      this.documentsContext(),
      ...this.documents().map((doc) => this.documentContext(doc)),
    ];
  }

  /** A document card as the page shows it: its state, and what the AI read once it is uploaded. */
  private documentText(doc: OnboardingDocumentCard): string {
    const t = (key: string) => this.translationService.translate(key);
    const state = doc.state === 'missing' ? (this.fromHr() ? 'not received from Oracle yet' : 'not uploaded with the application') : doc.state === 'extracting' ? `received (${doc.fileName}), the AI is reading it` : `received (${doc.fileName})`;
    const lines = [`${this.docTitle(doc)}: ${state}`];
    if (doc.state === 'completed') {
      for (const field of doc.extractedFields) {
        const discrepancy = field.discrepancy;
        lines.push(
          discrepancy && !discrepancy.resolved
            ? `- ${t(field.labelKey)}: ${discrepancy.documentValue} in the document, ${discrepancy.oracleValue} in Oracle (not resolved)`
            : `- ${t(field.labelKey)}: ${field.value}`,
        );
      }
    }
    return lines.join('\n');
  }
}
