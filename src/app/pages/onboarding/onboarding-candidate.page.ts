import { Component, DestroyRef, inject, OnInit, signal, computed, effect, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { ScrollToTopComponent } from '../../components/scroll-to-top/scroll-to-top.component';
import { FileViewerComponent } from '../../components/file-viewer/file-viewer.component';
import { aiIcon, aiName } from '../../ai-brand';
import { RecruitmentDataService, OnboardingCandidateRecord } from '../../services/recruitment-data.service';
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
  imports: [ViewOnlyTagComponent, CommonModule, TranslatePipe, ScrollToTopComponent, FileViewerComponent, ...PAGE_TALK_IMPORTS],
  providers: [TalkState],
  templateUrl: './onboarding-candidate.page.html',
  styles: [PAGE_TALK_STYLES, `
    .surface-card {
      background: var(--bg-card);
      border: 1px solid var(--border-card);
    }

    .hero-card {
      background: linear-gradient(135deg, rgba(13, 126, 204, 0.12) 0%, var(--bg-card) 55%);
      border: 1px solid rgba(13, 126, 204, 0.25);
    }

    .kv-row {
      border-bottom: 1px solid var(--border-divider);
    }

    .kv-row:last-child {
      border-bottom: none;
    }

    .extracting-banner {
      background: rgba(13, 126, 204, 0.1);
      border: 1px solid rgba(13, 126, 204, 0.25);
    }

    .discrepancy-row {
      background: rgba(245, 158, 11, 0.08);
      border: 1px solid rgba(245, 158, 11, 0.28);
    }

    .date-input {
      background: transparent;
      border: none;
      color: var(--text-primary);
      font-weight: 500;
      font-size: 11px;
      outline: none;
      color-scheme: dark;
    }

    :host-context(.light) .date-input {
      color-scheme: light;
    }

    .date-input:disabled {
      opacity: 0.7;
    }
  `],
})
export class OnboardingCandidatePage extends PageTalkHost implements OnInit {
  readonly aiIcon = aiIcon();
  readonly aiName = aiName();
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private toastService = inject(ToastService);
  private dataService = inject(RecruitmentDataService);
  translationService = inject(TranslationService);

  private api = inject(TalentDeskApiService);

  candidateId = '';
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
      return ar ? `بانتظار ${missing} من المستندات${from}` : `Waiting for ${missing} document${missing === 1 ? '' : 's'}${from}`;
    }
    if (this.readingCount() > 0) return ar ? 'يقرأ الذكاء الاصطناعي المستندات' : 'The AI is reading the documents';
    return ar ? 'راجع الاختلافات أدناه' : 'Settle the differences below';
  });

  constructor() {
    super();
    inject(DestroyRef).onDestroy(() => clearTimeout(this.readingTimer));
  }

  async ngOnInit() {
    this.candidateId = this.route.snapshot.paramMap.get('id') || '';
    // Ask Gemini about this candidate: the backend reads the Oracle data and documents itself (page_talk.py).
    this.talk.openPage(candidateScope(this.candidateId), 'candidate', pageWords('candidate'));
    const record = await this.dataService.loadOnboardingCandidate(this.candidateId, true);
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
    void this.dataService.loadOnboardingCandidate(this.candidateId, true).then((record) => {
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

  goBack() {
    this.router.navigate(['/onboarding']);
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
