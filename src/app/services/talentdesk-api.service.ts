import { Injectable, inject } from '@angular/core';
import type { HiringTeam, TeamRole, TeamScope } from '../utils/team';
import { HttpClient, HttpContext, HttpEvent, HttpEventType, HttpResponse } from '@angular/common/http';
import { QUIET } from '../loading.interceptor';
import { Observable, Subscription, firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';

export interface BoundingBoxDto {
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
  page_width: number;
  page_height: number;
  text: string;
}

export interface HighlightRequestDto {
  section_id?: string;
  field_key?: string;
  query?: string;
  page_hint?: number;
}

export interface HighlightResponseDto {
  section_id?: string;
  field_key?: string;
  page: number;
  bounding_boxes: BoundingBoxDto[];
}

export interface FocusContextDto {
  title?: string;
  text?: string;
  kind?: string;
}

export interface ChatContextDto {
  active_tab: 'home' | 'cv-extraction' | 'local-hiring' | 'onboarding';
  batch_id?: string;
  cv_id?: string;
  job_id?: string;
  applicant_id?: string;
  candidate_id?: string;
  focus?: FocusContextDto;
  quote?: string;
  language: 'en' | 'ar';
}

export interface ChatRequestDto {
  message: string;
  session_id?: string;
  context: ChatContextDto;
}

export interface ChatResponseDto {
  reply: string;
  intent: 'qa' | 'action';
  action_type?: string | null;
  action_payload?: Record<string, any> | null;
  suggestions: string[];
}

/** General Hiring: a position as the batch page edits it (snake case, as the API takes it). */
export interface GeneralPositionInput {
  designation?: string;
  code?: string;
  section?: string;
  min_degree?: string;
  min_experience?: string;
}

/** Request options that keep the global error toast away (the caller shows the failure, or none is wanted). */
/** A Word file ({html}) or one sheet of a workbook ({sheets, html, sheetIndex}) for the file viewer. */
export interface FilePreviewHtml {
  html: string;
  sheets?: string[];
  sheetIndex?: number;
}

function quietly(quiet: boolean): { context?: HttpContext } {
  return quiet ? { context: new HttpContext().set(QUIET, true) } : {};
}

@Injectable({ providedIn: 'root' })
export class TalentDeskApiService {
  private http = inject(HttpClient);

  /** The portal's API_BASE_URL, else its apiBaseUrl, else the environment's; then the agent's prefix. */
  private get apiRoot(): string {
    const win = typeof window !== 'undefined' ? (window as any) : undefined;
    const base = (
      win?.__AGENT_CONFIG__?.API_BASE_URL?.trim() ||
      win?.__NIBRAS_CONTEXT__?.apiBaseUrl ||
      environment.baseUrl ||
      ''
    ).replace(/\/$/, '');
    const prefix = environment.apiPrefix || '/api';
    return `${base}${prefix}`;
  }

  getDashboard(quiet = false): Observable<{
    cvExtractionBatches: any[];
    localHiringJobs: any[];
    localHiringActions?: any;
    hiringTeam?: HiringTeam;
    onboardingCandidates: any[];
    stamp?: string;
  }> {
    return this.http.get<any>(`${this.apiRoot}/dashboard`, quietly(quiet));
  }

  /** A cheap mark of what the dashboard shows: the background reload reads the dashboard only when it moved. */
  getDashboardStamp(): Observable<{ stamp: string }> {
    return this.http.get<{ stamp: string }>(`${this.apiRoot}/dashboard/stamp`, quietly(true));
  }

  // ── CV Extraction ──────────────────────────────────────────────────────────
  listBatches(): Observable<{ batches: any[] }> {
    return this.http.get<{ batches: any[] }>(`${this.apiRoot}/batches`);
  }

  createBatch(payload: {
    batch_name: string;
    position: string;
    department?: string;
    specialization?: string;
    employment_type?: string;
    location?: string;
    batch_code?: string;
  }): Observable<any> {
    return this.http.post<any>(`${this.apiRoot}/batches`, payload);
  }

  /** Reads the batch's Failed CVs again from their stored files. */
  rerunFailedCvs(batchId: string): Observable<{ tried: number; read: number; queued?: number; batch: any }> {
    return this.http.post<{ tried: number; read: number; queued?: number; batch: any }>(
      `${this.apiRoot}/batches/${encodeURIComponent(batchId)}/rerun-failed`, {}, quietly(true)
    );
  }

  getBatchDetail(batchId: string, quiet = false): Observable<any> {
    return this.http.get<any>(`${this.apiRoot}/batches/${encodeURIComponent(batchId)}`, quietly(quiet));
  }

  /**
   * General Hiring: a workbook of candidates, CV files, or both make a batch with its positions. The batch comes
   * back at once (its candidates Processing); with events, the upload's progress is reported too. The files go
   * straight to storage through signed links (Cloud Run takes at most 32 MB in one request), or in the request
   * when storage cannot sign.
   */
  uploadGeneralFiles(files: File[]): Observable<HttpEvent<any>> {
    return this.sendViaStorage<any>(files, `${this.apiRoot}/batches/from-uploads`, () => {
      const formData = new FormData();
      for (const file of files) formData.append('files', file, file.name);
      return this.http.post<any>(`${this.apiRoot}/batches/upload`, formData, {
        reportProgress: true, observe: 'events', ...quietly(true),
      });
    });
  }

  /** General Hiring: more files for a batch (a workbook adds its rows, CVs go to the rows still without one). */
  addBatchFiles(batchId: string, files: File[]): Observable<HttpEvent<{ queued: number; files: number; batch: any }>> {
    const batchRoot = `${this.apiRoot}/batches/${encodeURIComponent(batchId)}/files`;
    return this.sendViaStorage<{ queued: number; files: number; batch: any }>(files, `${batchRoot}/from-uploads`, () => {
      const formData = new FormData();
      for (const file of files) formData.append('files', file, file.name);
      return this.http.post<{ queued: number; files: number; batch: any }>(batchRoot, formData, {
        reportProgress: true, observe: 'events', ...quietly(true),
      });
    });
  }

  /**
   * Sends files to storage through signed links (with the upload's progress), then names them at `finishUrl`. Falls
   * back to `inRequest` when the server cannot sign, or when storage refuses the files and they fit in one request.
   */
  private sendViaStorage<T>(files: File[], finishUrl: string, inRequest: () => Observable<HttpEvent<T>>): Observable<HttpEvent<T>> {
    return new Observable<HttpEvent<T>>((subscriber) => {
      let stopped = false;
      let inner: Subscription | undefined;
      const requests: XMLHttpRequest[] = [];
      const total = files.reduce((sum, f) => sum + f.size, 0) || 1;
      const loaded = files.map(() => 0);
      const fallback = () => {
        if (!stopped) inner = inRequest().subscribe(subscriber);
      };
      (async () => {
        let slots: { direct: boolean; files: { name: string; url: string; uri: string; contentType: string }[] } | null = null;
        try {
          slots = await firstValueFrom(this.http.post<any>(`${this.apiRoot}/batches/upload-slots`, {
            files: files.map((f) => ({ name: f.name, size: f.size, contentType: f.type || 'application/octet-stream' })),
          }, quietly(true)));
        } catch (err: any) {
          if (err?.status === 413 || err?.status === 400) {
            subscriber.error(err);
            return;
          }
          slots = null;
        }
        if (stopped) return;
        if (!slots?.direct || slots.files?.length !== files.length) {
          fallback();
          return;
        }
        try {
          await Promise.all(files.map((file, i) => putSigned(slots!.files[i], file, requests, (n) => {
            loaded[i] = n;
            subscriber.next({ type: HttpEventType.UploadProgress, loaded: loaded.reduce((a, b) => a + b, 0), total } as HttpEvent<T>);
          })));
        } catch {
          if (stopped) return;
          if (total < 30 * 1024 * 1024) {
            fallback();
          } else {
            subscriber.error({ error: { detail: 'The files could not be sent to storage. Check the connection and try again.' } });
          }
          return;
        }
        if (stopped) return;
        inner = this.http.post<T>(finishUrl, { files: slots.files.map((f) => ({ name: f.name, uri: f.uri })) }, {
          observe: 'response', ...quietly(true),
        }).subscribe({
          next: (response: HttpResponse<T>) => {
            subscriber.next(response);
            subscriber.complete();
          },
          error: (err) => subscriber.error(err),
        });
      })();
      return () => {
        stopped = true;
        inner?.unsubscribe();
        requests.forEach((r) => r.abort());
      };
    });
  }

  renameBatch(batchId: string, name: string): Observable<any> {
    return this.http.patch<any>(`${this.apiRoot}/batches/${encodeURIComponent(batchId)}`, { name }, quietly(true));
  }

  addBatchPosition(batchId: string, position: GeneralPositionInput): Observable<any> {
    return this.http.post<any>(`${this.apiRoot}/batches/${encodeURIComponent(batchId)}/positions`, position, quietly(true));
  }

  /** A position edited; when its minimums change, its candidates are checked again in the background. */
  updateBatchPosition(batchId: string, positionId: string, position: GeneralPositionInput): Observable<any> {
    return this.http.patch<any>(
      `${this.apiRoot}/batches/${encodeURIComponent(batchId)}/positions/${encodeURIComponent(positionId)}`, position,
      quietly(true),
    );
  }

  deleteBatchPosition(batchId: string, positionId: string): Observable<any> {
    return this.http.delete<any>(
      `${this.apiRoot}/batches/${encodeURIComponent(batchId)}/positions/${encodeURIComponent(positionId)}`, quietly(true),
    );
  }

  /** A candidate placed under another position (checked again against its minimums in the background). */
  moveBatchCandidate(batchId: string, cvId: string, positionId: string): Observable<any> {
    return this.http.patch<any>(
      `${this.apiRoot}/batches/${encodeURIComponent(batchId)}/cvs/${encodeURIComponent(cvId)}/position`,
      { position_id: positionId }, quietly(true),
    );
  }

  /** The batch as a workbook: the uploaded one with its empty columns filled, or a new one for loose CVs. */
  downloadBatchWorkbook(batchId: string): Observable<HttpResponse<Blob>> {
    return this.http.get(`${this.apiRoot}/batches/${encodeURIComponent(batchId)}/workbook`, {
      responseType: 'blob', observe: 'response', ...quietly(true),
    });
  }

  uploadBatchCvs(batchId: string, files: File[]): Observable<{ uploaded: any[] }> {
    const formData = new FormData();
    for (const file of files) {
      formData.append('files', file, file.name);
    }
    return this.http.post<{ uploaded: any[] }>(
      `${this.apiRoot}/batches/${encodeURIComponent(batchId)}/cvs`,
      formData
    );
  }

  getCvReview(batchId: string, cvId: string): Observable<any> {
    return this.http.get<any>(
      `${this.apiRoot}/batches/${encodeURIComponent(batchId)}/cvs/${encodeURIComponent(cvId)}/review`
    );
  }

  getCvDocumentUrl(batchId: string, cvId: string): string {
    return `${this.apiRoot}/batches/${encodeURIComponent(batchId)}/cvs/${encodeURIComponent(cvId)}/document`;
  }

  updateCvField(batchId: string, cvId: string, sectionId: string, fieldKey: string, value: string): Observable<any> {
    return this.http.patch<any>(
      `${this.apiRoot}/batches/${encodeURIComponent(batchId)}/cvs/${encodeURIComponent(cvId)}/fields`,
      { section_id: sectionId, field_key: fieldKey, value }
    );
  }

  confirmCvProfile(batchId: string, cvId: string): Observable<any> {
    return this.http.post<any>(
      `${this.apiRoot}/batches/${encodeURIComponent(batchId)}/cvs/${encodeURIComponent(cvId)}/confirm`,
      {}
    );
  }

  highlightCvSection(batchId: string, cvId: string, req: HighlightRequestDto): Observable<HighlightResponseDto> {
    return this.http.post<HighlightResponseDto>(
      `${this.apiRoot}/batches/${encodeURIComponent(batchId)}/cvs/${encodeURIComponent(cvId)}/highlight`,
      req
    );
  }

  compareBatchCvs(batchId: string, cvIds: string[]): Observable<{ batchId: string; candidates: any[] }> {
    return this.http.post<{ batchId: string; candidates: any[] }>(
      `${this.apiRoot}/batches/${encodeURIComponent(batchId)}/compare`,
      { cv_ids: cvIds }
    );
  }

  // ── Local Hiring ───────────────────────────────────────────────────────────
  listLocalHiringJobs(): Observable<{ jobs: any[] }> {
    return this.http.get<{ jobs: any[] }>(`${this.apiRoot}/jobs`);
  }

  extractJobAnnouncement(file: File): Observable<any> {
    const formData = new FormData();
    formData.append('file', file, file.name);
    return this.http.post<any>(`${this.apiRoot}/announcements/extract`, formData);
  }

  getAnnouncementPreviewUrl(uri: string, mime = 'image/png'): string {
    return `${this.apiRoot}/announcements/preview?uri=${encodeURIComponent(uri)}&mime=${encodeURIComponent(mime)}`;
  }

  createLocalHiringJob(payload: any): Observable<any> {
    return this.http.post<any>(`${this.apiRoot}/jobs`, payload);
  }

  getJobAnnouncementImageUrl(jobId: string): string {
    return `${this.apiRoot}/jobs/${encodeURIComponent(jobId)}/announcement`;
  }

  /** A Word announcement as HTML for the file viewer. */
  getJobAnnouncementPreviewHtmlUrl(jobId: string): string {
    return `${this.apiRoot}/jobs/${encodeURIComponent(jobId)}/announcement/preview`;
  }

  /** The job with one page of its applicants (`match`: only those with that AI match; `stage`: only those at that
   *  screening stage, "review" leaving out the verdicts the person logged in sent) and its applicant counts. */
  getLocalHiringJob(
    jobId: string, quiet = false, paging: { page?: number; size?: number; match?: string; q?: string; stage?: string } = {}
  ): Observable<any> {
    const params: Record<string, string> = {};
    if (paging.page) params['page'] = String(paging.page);
    if (paging.size) params['size'] = String(paging.size);
    if (paging.match) params['match'] = paging.match;
    if (paging.stage) params['stage'] = paging.stage;
    if (paging.q?.trim()) params['q'] = paging.q.trim();
    return this.http.get<any>(`${this.apiRoot}/jobs/${encodeURIComponent(jobId)}`, { params, ...quietly(quiet) });
  }

  /** Every applicant of every job as a CSV file, written by the server as it reads them. */
  exportLocalHiringApplicants(): Observable<Blob> {
    return this.http.get(`${this.apiRoot}/jobs/export`, { responseType: 'blob' });
  }

  createJobApplicant(jobId: string, payload: {
    name: string;
    civilId?: string;
    specialization?: string;
    institution?: string;
    gpa?: string;
    nationality?: string;
    dateOfBirth?: string;
    gender?: string;
  }): Observable<{ applicant: any }> {
    return this.http.post<{ applicant: any }>(
      `${this.apiRoot}/jobs/${encodeURIComponent(jobId)}/applicants`,
      payload
    );
  }

  createJobApplicantFromFiles(jobId: string, files: File[]): Observable<{ applicant: any }> {
    const formData = new FormData();
    for (const file of files) {
      formData.append('files', file, file.name);
    }
    return this.http.post<{ applicant: any }>(
      `${this.apiRoot}/jobs/${encodeURIComponent(jobId)}/applicants/from-files`,
      formData
    );
  }

  getLocalHiringApplicant(jobId: string, applicantId: string, quiet = false): Observable<{ job: any; applicant: any }> {
    return this.http.get<{ job: any; applicant: any }>(
      `${this.apiRoot}/jobs/${encodeURIComponent(jobId)}/applicants/${encodeURIComponent(applicantId)}`,
      quietly(quiet)
    );
  }

  uploadApplicantDocument(jobId: string, applicantId: string, docId: string, file: File): Observable<{ job: any; applicant: any }> {
    const formData = new FormData();
    formData.append('file', file, file.name);
    return this.http.post<{ job: any; applicant: any }>(
      `${this.apiRoot}/jobs/${encodeURIComponent(jobId)}/applicants/${encodeURIComponent(applicantId)}/documents/${encodeURIComponent(docId)}`,
      formData
    );
  }

  getApplicantDocumentFileUrl(jobId: string, applicantId: string, docId: string): string {
    return `${this.apiRoot}/jobs/${encodeURIComponent(jobId)}/applicants/${encodeURIComponent(applicantId)}/documents/${encodeURIComponent(docId)}/file`;
  }

  getApplicantDocumentHighlights(jobId: string, applicantId: string, docId: string): Observable<{
    issues: Array<{ severity: 'critical' | 'warning' | 'ok'; label: string; target?: string }>;
    highlights: Array<BoundingBoxDto & { issueIndex: number; severity: 'critical' | 'warning' | 'ok'; label: string }>;
  }> {
    return this.http.get<any>(
      `${this.apiRoot}/jobs/${encodeURIComponent(jobId)}/applicants/${encodeURIComponent(applicantId)}/documents/${encodeURIComponent(docId)}/highlights`
    );
  }

  fetchArrayBuffer(url: string): Observable<ArrayBuffer> {
    return this.http.get(url, { responseType: 'arraybuffer' });
  }

  fetchBlob(url: string): Observable<Blob> {
    return this.http.get(url, { responseType: 'blob' });
  }

  /** An Excel sheet ({sheets, html, sheetIndex}) or a Word file ({html}) as HTML, from a document's preview URL. */
  getFilePreviewHtml(url: string, sheet = 0): Observable<FilePreviewHtml> {
    return this.http.get<FilePreviewHtml>(`${url}?sheet=${sheet}`, quietly(true));
  }

  getApplicantDocumentPreviewHtmlUrl(jobId: string, applicantId: string, docId: string): string {
    return `${this.apiRoot}/jobs/${encodeURIComponent(jobId)}/applicants/${encodeURIComponent(applicantId)}/documents/${encodeURIComponent(docId)}/preview`;
  }

  getOnboardingDocumentPreviewHtmlUrl(candidateId: string, docId: string): string {
    return `${this.apiRoot}/onboarding/candidates/${encodeURIComponent(candidateId)}/documents/${encodeURIComponent(docId)}/preview`;
  }

  approveLocalHiringApplicant(jobId: string, applicantId: string): Observable<{ applicant: any }> {
    return this.http.post<{ applicant: any }>(
      `${this.apiRoot}/jobs/${encodeURIComponent(jobId)}/applicants/${encodeURIComponent(applicantId)}/approve`,
      {}
    );
  }

  deleteLocalHiringJob(jobId: string): Observable<{ deleted: boolean; id: string }> {
    return this.http.delete<{ deleted: boolean; id: string }>(
      `${this.apiRoot}/jobs/${encodeURIComponent(jobId)}`
    );
  }

  deleteJobApplicant(jobId: string, applicantId: string): Observable<{ deleted: boolean; id: string }> {
    return this.http.delete<{ deleted: boolean; id: string }>(
      `${this.apiRoot}/jobs/${encodeURIComponent(jobId)}/applicants/${encodeURIComponent(applicantId)}`
    );
  }

  deleteBatch(batchId: string): Observable<{ deleted: boolean; id: string }> {
    return this.http.delete<{ deleted: boolean; id: string }>(`${this.apiRoot}/batches/${encodeURIComponent(batchId)}`);
  }

  deleteBatchCv(batchId: string, cvId: string): Observable<{ deleted: boolean; id: string }> {
    return this.http.delete<{ deleted: boolean; id: string }>(
      `${this.apiRoot}/batches/${encodeURIComponent(batchId)}/cvs/${encodeURIComponent(cvId)}`
    );
  }

  deleteOnboardingCandidate(candidateId: string): Observable<{ deleted: boolean; id: string }> {
    return this.http.delete<{ deleted: boolean; id: string }>(
      `${this.apiRoot}/onboarding/candidates/${encodeURIComponent(candidateId)}`
    );
  }

  // ── Onboarding ─────────────────────────────────────────────────────────────
  listOnboardingCandidates(): Observable<{ candidates: any[] }> {
    return this.http.get<{ candidates: any[] }>(`${this.apiRoot}/onboarding/candidates`);
  }

  getOnboardingCandidate(candidateId: string, quiet = false): Observable<any> {
    return this.http.get<any>(`${this.apiRoot}/onboarding/candidates/${encodeURIComponent(candidateId)}`, quietly(quiet));
  }

  /** Stores the document and has the AI read its fields; returns the candidate as it now stands. */
  readOnboardingDocumentAgain(candidateId: string, docId: string): Observable<any> {
    return this.http.post<any>(
      `${this.apiRoot}/onboarding/candidates/${encodeURIComponent(candidateId)}/documents/${encodeURIComponent(docId)}/read`,
      {},
      quietly(true)
    );
  }

  /** Sets the day the candidate starts (YYYY-MM-DD; empty clears it); returns the candidate as it now stands. */
  setOnboardingStartDate(candidateId: string, startDate: string): Observable<any> {
    return this.http.put<any>(
      `${this.apiRoot}/onboarding/candidates/${encodeURIComponent(candidateId)}/start-date`,
      { startDate },
      quietly(true)
    );
  }

  getOnboardingDocumentFileUrl(candidateId: string, docId: string): string {
    return `${this.apiRoot}/onboarding/candidates/${encodeURIComponent(candidateId)}/documents/${encodeURIComponent(docId)}/file`;
  }

  resolveOnboardingDiscrepancy(
    candidateId: string,
    docId: string,
    fieldKey: string,
    choice: 'oracle' | 'document'
  ): Observable<any> {
    return this.http.post<any>(
      `${this.apiRoot}/onboarding/candidates/${encodeURIComponent(candidateId)}/discrepancies/resolve`,
      { doc_id: docId, field_key: fieldKey, choice },
      quietly(true)
    );
  }

  // ── Copilot Chat ───────────────────────────────────────────────────────────
  sendChat(req: ChatRequestDto): Observable<ChatResponseDto> {
    return this.http.post<ChatResponseDto>(`${this.apiRoot}/chat`, req);
  }

  getChatHistory(sessionId: string): Observable<{ session_id: string; messages: any[] }> {
    return this.http.get<{ session_id: string; messages: any[] }>(`${this.apiRoot}/chat/history`, {
      params: { session_id: sessionId },
    });
  }

  // ── Oracle: the sync, the screening verdict and its review ─────────
  // Every call is quiet: the page says what went wrong, in words.

  private hrApplicant(jobId: string, applicantId: string): string {
    return `${this.apiRoot}/jobs/${encodeURIComponent(jobId)}/applicants/${encodeURIComponent(applicantId)}`;
  }

  // ── The hiring team (backend hr/team.py) ──

  getHiringTeam(): Observable<HiringTeam> {
    return this.http.get<HiringTeam>(`${this.apiRoot}/team`, quietly(true));
  }

  addTeamMember(body: {
    email: string; name: string; isAdmin: boolean;
    assignments: Array<{ role: TeamRole; scope: TeamScope; scopeId: string }>;
  }): Observable<HiringTeam> {
    return this.http.post<HiringTeam>(`${this.apiRoot}/team/members`, body, quietly(true));
  }

  updateTeamMember(email: string, body: {
    name?: string; isAdmin?: boolean;
    assignments?: Array<{ role: TeamRole; scope: TeamScope; scopeId: string }>;
  }): Observable<HiringTeam> {
    return this.http.patch<HiringTeam>(`${this.apiRoot}/team/members/${encodeURIComponent(email)}`, body, quietly(true));
  }

  removeTeamMember(email: string): Observable<HiringTeam> {
    return this.http.delete<HiringTeam>(`${this.apiRoot}/team/members/${encodeURIComponent(email)}`, quietly(true));
  }

  setScopeTeam(body: { scope: TeamScope; scopeId: string; screeners: string[]; reviewers: string[]; viewers: string[]; vacant?: TeamRole[] }): Observable<HiringTeam> {
    return this.http.put<HiringTeam>(`${this.apiRoot}/team/scope`, body, quietly(true));
  }

  // ── Who a General Hiring batch is shared with (its owner or an admin changes it) ──

  getBatchShares(batchId: string): Observable<BatchShares> {
    return this.http.get<BatchShares>(`${this.apiRoot}/batches/${encodeURIComponent(batchId)}/shares`, quietly(true));
  }

  shareBatch(batchId: string, email: string, role: BatchShareRole): Observable<BatchShares> {
    return this.http.put<BatchShares>(
      `${this.apiRoot}/batches/${encodeURIComponent(batchId)}/shares/${encodeURIComponent(email)}`, { role }, quietly(true)
    );
  }

  unshareBatch(batchId: string, email: string): Observable<BatchShares> {
    return this.http.delete<BatchShares>(
      `${this.apiRoot}/batches/${encodeURIComponent(batchId)}/shares/${encodeURIComponent(email)}`, quietly(true)
    );
  }

  getHrStatus(): Observable<HrStatus> {
    return this.http.get<HrStatus>(`${this.apiRoot}/oracle/status`, quietly(true));
  }

  getHrLookups(): Observable<HrLookups> {
    return this.http.get<HrLookups>(`${this.apiRoot}/oracle/lookups`, quietly(true));
  }

  startHrSync(body: { advertId?: number; vacancyId?: number }): Observable<{ sync: HrSyncRun; started: boolean }> {
    return this.http.post<{ sync: HrSyncRun; started: boolean }>(
      `${this.apiRoot}/oracle/sync`, { ...body, includeFiles: true, background: true }, quietly(true)
    );
  }

  getLatestHrSync(): Observable<{ sync: HrSyncRun | null }> {
    return this.http.get<{ sync: HrSyncRun | null }>(`${this.apiRoot}/oracle/sync/latest`, quietly(true));
  }

  /** The AI checks each file received from Oracle that it has not checked yet; returns the applicant after. */
  checkOracleDocuments(jobId: string, applicantId: string): Observable<{ checked: string[]; applicant: any; message?: string }> {
    return this.http.post<{ checked: string[]; applicant: any; message?: string }>(
      `${this.apiRoot}/jobs/${encodeURIComponent(jobId)}/applicants/${encodeURIComponent(applicantId)}/check-documents`,
      {},
      quietly(true),
    );
  }

  /** A hiring team comment on one finding (a requirement or a document) of the applicant page: kept in the app. */
  commentOnFinding(jobId: string, applicantId: string, key: string, text: string): Observable<{ applicant: any }> {
    return this.http.post<{ applicant: any }>(
      `${this.apiRoot}/jobs/${encodeURIComponent(jobId)}/applicants/${encodeURIComponent(applicantId)}/findings/${encodeURIComponent(key)}/comments`,
      { text },
      quietly(true),
    );
  }

  /** Marks one finding of the applicant page verified by the logged-in user, or takes the mark off. */
  verifyFinding(jobId: string, applicantId: string, key: string, verified: boolean): Observable<{ applicant: any }> {
    return this.http.post<{ applicant: any }>(
      `${this.apiRoot}/jobs/${encodeURIComponent(jobId)}/applicants/${encodeURIComponent(applicantId)}/findings/${encodeURIComponent(key)}/verify`,
      { verified },
      quietly(true),
    );
  }

  /** What a screening verdict (or, with `reviewerAction`, a review) would send, unsent. */
  getOraclePreview(
    jobId: string, applicantId: string, proposedStatus: string, unsuitableReason?: string, comment?: string,
    reviewerAction?: 'A' | 'SB'
  ): Observable<OraclePreview> {
    const params: Record<string, string> = { proposedStatus };
    if (unsuitableReason) params['unsuitableReason'] = unsuitableReason;
    if (comment) params['comment'] = comment;
    if (reviewerAction) params['reviewerAction'] = reviewerAction;
    return this.http.get<OraclePreview>(`${this.hrApplicant(jobId, applicantId)}/oracle-preview`, {
      params, ...quietly(true),
    });
  }

  /** The screening verdict (flag S), with the comment for the reviewer (required). Another person reviews it. */
  sendScreenerDecision(
    jobId: string, applicantId: string, body: { proposedStatus: string; unsuitableReason?: string; comment: string }
  ): Observable<OracleSendResult> {
    return this.http.post<OracleSendResult>(`${this.hrApplicant(jobId, applicantId)}/decision`, body, quietly(true));
  }

  /** The review of the screening verdict that waits (flag R): A approves it, SB sends it back to screening. The
   *  comment is required; the person who sent the verdict cannot review it (403). */
  sendReview(
    jobId: string, applicantId: string, body: { action: 'A' | 'SB'; comment: string }
  ): Observable<OracleSendResult> {
    return this.http.post<OracleSendResult>(`${this.hrApplicant(jobId, applicantId)}/review`, body, quietly(true));
  }

  getOracleRequests(jobId: string, applicantId: string): Observable<{ requests: OracleRequestRow[] }> {
    return this.http.get<{ requests: OracleRequestRow[] }>(
      `${this.hrApplicant(jobId, applicantId)}/oracle-requests`, quietly(true)
    );
  }
}

/** A sync started from the pages (GET /oracle/sync/latest). */
export interface HrSyncRun {
  id: string;
  state: 'running' | 'done' | 'failed';
  startedAt: string | null;
  finishedAt: string | null;
  error?: string | null;
  /** What the sync has done so far (written as it goes while it runs), and in all once it ends. */
  report?: {
    applicantsCreated: number;
    applicantsUpdated: number;
    applicantsKeptChecks: number;
    applicantsUnchanged?: number;
    /** No new data from Oracle; written again once because the agent's mapping changed. */
    applicantsRemapped?: number;
    filesReceived: number;
    advertsTotal?: number;
    advertsDone?: number;
    jobsSynced?: number;
    /** The day of Oracle's copy the sync read (Oracle's CURR_SYS_DATE, YYYY-MM-DD): Oracle's data is as of that day. */
    hrDataAsOf?: string | null;
    warnings: string[];
  } | null;
}

export type BatchShareRole = 'editor' | 'viewer';

/** A batch's owner and the teammates it is shared with (GET /batches/{id}/shares). */
export interface BatchShares {
  /** Empty for a batch made before owners were recorded. */
  owner: { email: string; name: string };
  shares: Array<{ email: string; name: string; role: BatchShareRole; sharedAt: string | null }>;
}

/** What is switched on for Oracle, and what the user may do (GET /oracle/status). */
export interface HrStatus {
  sourceEnabled: boolean;
  sourceReady: boolean;
  writebackEnabled: boolean;
  writebackReady: boolean;
  canSync: boolean;
  canReview: boolean;
  /** The email the person logged in sends verdicts and reviews under (Oracle's screenerId). */
  oracleUser?: string | null;
  problems: string[];
  lastSync: HrSyncRun | null;
}

/** Oracle's lists a decision uses (GET /oracle/lookups). */
export interface HrLookups {
  statuses: string[];
  unsuitable_reasons: Array<{ english: string; arabic?: string | null; recruitment_type?: string | null }>;
}

/** What a decision would send to Oracle, unsent (GET .../oracle-preview). */
export interface OraclePreview {
  role: string;
  proposedStatus: string | null;
  requests: Array<{ part: 'status' | 'gpa'; [key: string]: unknown }>;
  skipped: Array<{ part: 'status' | 'gpa'; reason: string }>;
  sendingEnabled: boolean;
  gpaDraft?: {
    values: Record<string, string | number | null>;
    sources: Record<string, 'documents' | 'oracle'>;
    missing: string[];
    readFromDocuments: boolean;
  };
}

/** Oracle's answer to a decision or a review (POST .../decision, .../review). */
export interface OracleSendResult {
  applicant: any;
  outcome: string;
  badge: 'Synced' | 'Pending' | 'Failed' | null;
  note: string;
  parts: Array<{ part: 'status' | 'gpa'; outcome: string; message?: string | null }>;
}

/** One request sent to Oracle for the applicant (GET .../oracle-requests). */
export interface OracleRequestRow {
  id: string;
  part: 'status' | 'gpa';
  operation: string;
  role: 'screener' | 'reviewer' | string;
  reviewerAction?: 'A' | 'SB' | null;
  proposedStatus?: string | null;
  outcome: 'accepted' | 'refused' | 'unknown' | 'not_sent' | 'sending' | 'skipped' | string;
  message?: string | null;
  /** Who sent it (the email logged in) and the Oracle user it went under. */
  requestedBy?: string | null;
  oracleUser?: string | null;
  /** The applicant record sent (status, reason, comment, or the GPA details). */
  record?: Record<string, unknown> | null;
  createdAt: string | null;
}

/** One file PUT to its signed storage link (plain XHR: no app interceptor may add headers the signature does not
 *  cover); rejects on any status but 2xx. */
function putSigned(slot: { url: string; contentType: string }, file: File, requests: XMLHttpRequest[],
                   progress: (loaded: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    requests.push(xhr);
    xhr.open('PUT', slot.url);
    xhr.setRequestHeader('Content-Type', slot.contentType);
    xhr.upload.onprogress = (event) => progress(event.loaded);
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? (progress(file.size), resolve()) : reject(new Error(String(xhr.status))));
    xhr.onerror = () => reject(new Error('network'));
    xhr.onabort = () => reject(new Error('aborted'));
    xhr.send(file);
  });
}
