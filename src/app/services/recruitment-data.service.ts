import { Injectable, inject, signal } from '@angular/core';
import type { HiringTeam } from '../utils/team';
import { firstValueFrom } from 'rxjs';
import { TalentDeskApiService } from './talentdesk-api.service';
import { SessionService } from './session.service';

export type AttachmentSlotStatus = 'ok' | 'warn' | 'missing';

/** General Hiring: a candidate's check against its position's minimums. */
export type RequirementVerdict = 'met' | 'notMet' | 'check' | 'notEvaluated' | '';

/** General Hiring: a position of a batch (from the workbook's key sheet, its rows, the CVs, or the user). */
export interface GeneralPosition {
  id: string;
  designation: string;
  code: string;
  section: string;
  minDegree: string;
  minExperience: string;
  source: 'key' | 'rows' | 'cv' | 'default' | 'user' | string;
  counts: { total: number; met: number; notMet: number; check: number };
}

/** General Hiring: a column of the batch's table (the workbook's own header, or the default columns). */
export interface GeneralColumn {
  key: string;
  header: string;
  role: string;
  letter: string;
}

export interface BatchCvRecord {
  id: string;
  cvName: string;
  candidate: string;
  status: 'Needs Review' | 'Completed' | 'Failed' | 'Processing' | 'No CV';
  confidence: number | null;
  extractedFields: number;
  totalFields: number;
  foundCount: number;
  interviewsCount: number;
  title: string;
  experienceYears: number;
  skills: string;
  cvUsed: boolean;
  /** General Hiring only (empty for batches made the old way). */
  positionId?: string | null;
  rowNumber?: number | null;
  rowValues?: Record<string, string>;
  values?: Record<string, string>;
  fieldStatus?: Record<string, string>;
  requirement?: RequirementVerdict;
  degreeCheck?: RequirementVerdict | 'none';
  experienceCheck?: RequirementVerdict | 'none';
  remarks?: string;
  error?: string;
  hasCv?: boolean;
  sourceFiles?: { name: string; embedded: boolean }[];
}

export interface CvBatchRecord {
  id: string;
  batchCode: string;
  batchName: string;
  position: string;
  department: string;
  specialization: string;
  employmentType: string;
  location: string;
  createdAt: string;
  createdBy: string;
  status: 'Completed' | 'Processing' | 'Needs Review';
  successRate: number | null;
  avgConfidence: number | null;
  cvs?: number;
  cvsList: BatchCvRecord[];
  /** General Hiring: "workbook" or "files"; empty for a batch made the old way (with its form). */
  source?: string;
  workbookName?: string;
  hasWorkbook?: boolean;
  sheetName?: string;
  columns?: GeneralColumn[];
  warnings?: string[];
  positions?: GeneralPosition[];
  positionNames?: string[];
  unplacedCount?: number;
  processing?: number;
  noCv?: number;
  failed?: number;
  /** What the person logged in may do with it: an admin is an "owner" of every batch. */
  myRole?: 'owner' | 'editor' | 'viewer';
}

export interface RequirementMatchRow {
  id?: string;
  label: string;
  labelAr?: string;
  value: string;
  /** The value in Arabic, for the sentences the Oracle sync writes (backend hr/wording.py). */
  valueAr?: string | null;
  passed: boolean;
  severity?: 'ok' | 'warning' | 'critical';
}

export interface AttachmentCheckRow {
  id?: string;
  title: string;
  titleAr?: string;
  subtitle?: string;
  subtitleAr?: string;
  docType?: 'civil_id' | 'passport' | 'certificate' | 'transcript' | 'other';
  aiNote: string;
  /** The note in Arabic, for the sentences the Oracle sync writes (backend hr/wording.py). */
  aiNoteAr?: string | null;
  status: 'Intact' | 'Needs review' | 'Missing';
  fileName?: string;
  fileUri?: string;
  /** Set on a further file of a document Oracle keeps more than one of: the id of the row it belongs to. */
  extraFileOf?: string;
  /** A file received from Oracle (Oracle's copy), not uploaded in the app. */
  oracleFile?: boolean;
  mimeType?: string;
  hasConflict?: boolean;
  severity?: 'ok' | 'warning' | 'critical';
}

export interface JobRequirementRule {
  id: string;
  label: string;
  labelAr?: string;
  category: string;
  rule: string;
  ruleAr?: string;
  required: boolean;
}

export interface JobRequiredDocument {
  id: string;
  title: string;
  titleAr?: string;
  docType: 'civil_id' | 'passport' | 'certificate' | 'transcript' | 'other';
  description: string;
  descriptionAr?: string;
  required: boolean;
}

export interface JobAnnouncementDraft {
  titleEn: string;
  titleAr: string;
  campaignTitle: string;
  campaignTitleAr?: string;
  companyName: string;
  companyNameAr?: string;
  referenceCode: string;
  applicationPeriod: string;
  applicationPeriodAr?: string;
  requirementTags: string[];
  requirementTagsAr?: string[];
  requirements: JobRequirementRule[];
  requiredDocuments: JobRequiredDocument[];
  announcementImageUri?: string;
  announcementMimeType?: string;
  extractedSummary?: string;
  extractedSummaryAr?: string;
  sourceLanguage?: 'en' | 'ar';
}

export interface HardcodedCheckRow {
  id: string;
  label: string;
  labelAr?: string;
  status: 'ok' | 'warning' | 'critical';
  value: string;
  details?: string;
}

export interface FormFieldPair {
  labelKey: string;
  value: string;
  valueAr?: string | null;
  discrepancy?: {
    oracleValue: string;
    documentValue: string;
    resolved: boolean;
  };
}

/** Who verified a finding of the applicant page, or wrote a comment on it, and when (ISO time). */
export interface FindingMark {
  by: string;
  email: string;
  at: string;
}

export interface FindingComment extends FindingMark {
  id: string;
  text: string;
}

/** One finding's review (a requirement or a document of the advert), kept in the app and never sent to Oracle. */
export interface FindingReview {
  verified: FindingMark | null;
  comments: FindingComment[];
}

export interface LocalHiringApplicantRecord {
  /** A Oracle applicant: the specializations the vacancy's description lists, the applicant's major in Oracle and its
   *  entry in the list (an index, -1 when it is none of them, null when not compared yet); null when none are listed. */
  specializations?: { items: string[]; major: string | null; match: number | null } | null;
  id: string;
  /** Per finding (the job's requirement id or document id): verified by whom, and the hiring team's comments. */
  findingReviews?: Record<string, FindingReview>;
  /** 'hr' for an applicant read from Oracle, 'local' for one added in the agent. */
  source?: string;
  name: string;
  civilId: string;
  specialization: string;
  institution: string;
  gpa: string;
  appliedAt: string;
  oracleSyncStatus: 'Synced' | 'Pending' | 'Failed';
  oracleSyncTime: string;
  attachmentSlots: AttachmentSlotStatus[];
  attachedCount: number;
  totalAttachments: number;
  aiMatchPercent: number;
  /** "Not evaluated": the job lists no requirements, so the AI gave no verdict (the percentage means nothing). */
  aiMatchStatus: 'Matching' | 'Matching pending documents' | 'Not matching' | 'Not evaluated';
  status: 'matching' | 'review' | 'not_matching' | 'not_evaluated';
  intactCount: number;
  reviewCount: number;
  missingCount: number;
  aiSummaryKey: string;
  aiSummaryText?: string;
  /** For a Oracle applicant: the Arabic of the sync's own sentences and values (backend mapping.as_read), the day of
   *  the application (YYYY-MM-DD) and Oracle's details the form rows leave out. */
  aiSummaryTextAr?: string | null;
  specializationAr?: string | null;
  institutionAr?: string | null;
  gpaAr?: string | null;
  civilIdAr?: string | null;
  appliedOn?: string | null;
  oracleFormFields?: FormFieldPair[];
  requirements: RequirementMatchRow[];
  attachments: AttachmentCheckRow[];
  extraAttachments?: AttachmentCheckRow[];
  /** What the AI read from each checked document, by document id. */
  extractedDocsData?: Record<string, unknown>;
  hardcodedChecks?: HardcodedCheckRow[];
  leftFormFields: FormFieldPair[];
  rightFormFields: FormFieldPair[];
  /** For a Oracle applicant: Oracle's data as the sync read it (the status in Oracle and its workflow). */
  hrState?: HrApplicantState;
  /** For a Oracle applicant: the agent's latest request to Oracle, and the screening verdict and review it holds. */
  hrRequest?: HrRequestState;
  /** Why the Oracle badge is Pending or Failed, and whose sentence it is (the agent's request, or Oracle's own). */
  oracleNote?: string | null;
  oracleNoteFrom?: 'agent' | 'oracle';
  /** Internal (the backend's decision key); the pages read reviewState. */
  oracleDecision?: string | null;
  /** For a Oracle applicant: where screening and review stand, with who did each step (backend mapping.review_state). */
  reviewState?: ReviewState | null;
  hrAssignmentId?: number | null;
  hrVacancyId?: number | null;
  hrPersonId?: number | null;
}

export interface HrApplicantState {
  applicantStatus?: string | null;
  /** Oracle's applicant number and the day of the application, as Oracle's data holds them. */
  applicantNumber?: string | number | null;
  applicationDate?: string | null;
  syncedAt?: string | null;
  workflow?: {
    status?: string | null;
    note?: string | null;
    current?: boolean;
    processType?: string | null;
    proposedValue?: string | null;
    currentValue?: string | null;
    createdAt?: string | null;
  };
}

/** One step of screening and review: who did it, when, with what comment (`inOracle`: done in Oracle itself). */
export interface ReviewStep {
  by?: string | null;
  at?: string | null;
  comment?: string | null;
  inOracle?: boolean;
  /** A review: A approved the verdict, SB sent it back to screening. */
  action?: 'A' | 'SB';
}

/** Where an applicant from Oracle stands: waiting for screening, a verdict waiting for review, sent back to screening,
 *  or done (reviewed, or past screening in Oracle). */
export interface ReviewState {
  stage: 'screening' | 'review' | 'sentBack' | 'done';
  /** The screening verdict that waits, was sent back, or was approved (Oracle's status name). */
  verdict?: string | null;
  screening?: ReviewStep | null;
  review?: ReviewStep | null;
  /** The applicant's status in Oracle once done. */
  outcome?: string | null;
  oracleStatus?: string | null;
  /** This app's last request that did not go through. */
  problem?: { kind: 'refused' | 'noAnswer' | 'notSent'; part?: string; message?: string | null } | null;
  screenedBy?: string | null;
  /** A new screening verdict can be sent. */
  canScreen?: boolean;
  /** Oracle's reason for an Unsuitable status decided in Oracle itself (English, from Oracle's list of reasons). */
  reason?: string | null;
}

export interface HrRequestState {
  role?: 'screener' | 'reviewer';
  proposedStatus?: string | null;
  reviewerAction?: 'A' | 'SB' | null;
  /** The comment that went with the latest request, and who sent it (the email logged in). */
  comment?: string | null;
  by?: string | null;
  outcome?: string;
  badge?: 'Synced' | 'Pending' | 'Failed' | null;
  note?: string;
  at?: string;
  /** The screening verdict that stands (waiting for review, or approved), with who sent it. */
  decision?: { proposedStatus: string; at: string; by?: string | null; comment?: string | null } | null;
  /** The reviewer sent that decision back: it no longer stands, and the AI's verdict is the applicant's status again. */
  sentBack?: { proposedStatus?: string | null; at?: string; by?: string } | null;
  /** The AI's own verdict, kept when that decision changed the applicant's list status. */
  aiVerdict?: { status: 'matching' | 'review' | 'not_matching'; aiMatchStatus: string } | null;
}

/** A job's applicant counts, over all its applicants (a job's page holds only one page of them). */
export interface ApplicantStats {
  total: number;
  matching: number;
  review: number;
  notMatching: number;
  /** Applicants whose job lists no requirements (no AI verdict). */
  notEvaluated?: number;
  pending: number;
  failed: number;
  /** The AI match % on average. */
  averageMatch?: number;
  /** Applicants whose documents Oracle sent, and those of them with no document missing. */
  withDocuments?: number;
  complete?: number;
  /** When Oracle's data was last read for any of them (ISO time). */
  lastReadAt: string | null;
  /** Screening and review (applicants from Oracle): waiting for screening, waiting for the viewer's review (verdicts they
   *  sent left out), waiting for anyone's review, sent back, and reviewed or past screening. */
  toScreen?: number;
  toReview?: number;
  waitingReview?: number;
  sentBack?: number;
  reviewed?: number;
}

/** An applicant on one of the home page's screening lists. */
export interface ScreeningActionRow {
  id: string;
  jobId: string;
  name: string;
  referenceCode: string;
  stage?: ReviewState['stage'] | null;
  verdict?: string | null;
  screenedBy?: string | null;
  screenedAt?: string | null;
  problem?: ReviewState['problem'];
  oracleNote?: string | null;
  /** The job applied for (English and Arabic) and the day of the application (YYYY-MM-DD). */
  jobTitle?: string | null;
  jobTitleAr?: string | null;
  appliedOn?: string | null;
  /** The AI's match: its % and status (absent from an older server). */
  matchPercent?: number | null;
  matchStatus?: string | null;
}

export interface ScreeningActionList {
  total: number;
  rows: ScreeningActionRow[];
}

/** The home page's Local Hiring follow-ups: each list's true total and its first rows. `review` is the applicants
 *  whose documents are pending; the others are screening and review (toReview leaves out the viewer's own verdicts). */
export interface LocalHiringActions {
  review: {
    total: number;
    rows: Array<{
      id: string; jobId: string; name: string; referenceCode: string; missingCount: number; reviewCount: number;
      jobTitle?: string | null; jobTitleAr?: string | null; appliedOn?: string | null;
    }>;
  };
  toScreen?: ScreeningActionList;
  toReview?: ScreeningActionList;
  sentBack?: ScreeningActionList;
  problems?: ScreeningActionList;
}

export interface LocalHiringJobRecord {
  id: string;
  titleAr: string;
  subtitle: string;
  campaignTitle: string;
  campaignTitleAr?: string;
  companyName: string;
  companyNameAr?: string;
  referenceCode: string;
  applicationPeriod: string;
  applicationPeriodAr?: string;
  requirementTags: string[];
  requirementTagsAr?: string[];
  requirements?: JobRequirementRule[];
  requiredDocuments?: JobRequiredDocument[];
  announcementImageUri?: string;
  announcementMimeType?: string;
  /** A vacancy from Oracle without an uploaded advert: the server builds a PDF advert from its details (Oracle sends none). */
  announcementGenerated?: boolean;
  extractedSummary?: string;
  extractedSummaryAr?: string;
  status: 'Completed' | 'In Progress';
  createdAt: string;
  applicants: LocalHiringApplicantRecord[];
  /** 'hr' for a vacancy read from Oracle, 'local' for a job created in the agent. */
  source?: string;
  hrAdvertId?: number | null;
  hrVacancyId?: number | null;
  /** When a sync last refreshed the job from Oracle (ISO time). */
  hrSyncedAt?: string | null;
  /** A Oracle vacancy's department and Oracle job title (Oracle's JOB_NAME without its codes). */
  department?: string | null;
  oracleJobTitle?: string | null;
  /** A Oracle vacancy's application period (YYYY-MM-DD), and whether it is still open (null: not known). */
  opensOn?: string | null;
  closesOn?: string | null;
  open?: boolean | null;
  /** A Oracle vacancy's details by name (null until a sync since 12 Dec 2026 saves them). */
  facts?: { grade?: string | null; candidateType?: string | null; candidateTypeAr?: string | null; discipline?: string | null; nationality?: string | null } | null;
  /** Counts over all the job's applicants; `applicants` holds none in the lists and one page on the job's page. */
  applicantStats?: ApplicantStats;
  /** On the job's page: how many applicants the shown page is taken from (all, or those of the AI match filtered). */
  applicantsTotal?: number;
  applicantsOffset?: number;
  /** On the job's page: how many of its applicants have each AI match, and the requirements most often missed. */
  matchSpread?: { percent: number; status: string; people: number }[];
  missedRequirements?: { label: string; labelAr: string; people: number }[];
}

/** A document the candidate's vacancy requires, with the file the applicant sent (from Oracle), if it came in. */
export interface OnboardingDocumentApiRecord {
  id: string;
  docType?: string;
  title: string;
  titleAr?: string;
  fileName: string;
  /** missing: no file received; extracting: the AI is reading it; completed: received (and read). */
  state: 'missing' | 'extracting' | 'completed';
  extractedFields: FormFieldPair[];
  fileUri?: string;
  mimeType?: string;
  /** What the AI said of the file (expired, a different document, unreadable). */
  aiNote?: string;
  aiCheckFailed?: boolean;
  wrongDocument?: boolean;
}

export interface DocumentMark {
  id: string;
  title: string;
  titleAr?: string;
  state: 'completed' | 'check' | 'extracting' | 'missing';
}

export interface OnboardingCandidateRecord {
  id: string;
  /** 'hr': the documents come from Oracle; 'local': they were uploaded with the application in the agent. */
  source?: string;
  nameEn: string;
  nameAr: string;
  position: string;
  department: string;
  oracleId: string;
  hiredAt: string;
  /** What the approval rests on, in Oracle's words (Suitable, Interview Passed, Accepted...), or Approved. */
  approvedAs?: string;
  /** The day they start (YYYY-MM-DD), or empty; past it with a document still open, they are Overdue. */
  startDate: string;
  pushedAt?: string | null;
  status: 'Overdue' | 'In Progress' | 'Completed';
  /** Required documents received, of all required (the list has the counts without the documents). */
  docsReceived?: number;
  docsTotal?: number;
  /** Each required document in a word: received, to look at (a difference, or not readable), being read, or not in. */
  docMarks?: DocumentMark[];
  oracleFields?: FormFieldPair[];
  documents?: OnboardingDocumentApiRecord[];
  jobId?: string | null;
  applicantId?: string | null;
  /** Whether the profile can be sent to Oracle, and why not. */
  oraclePush?: { available: boolean; note: string };
}

/** A candidate's received documents, from the list's count or the documents themselves. */
export function docsReceivedOf(c: OnboardingCandidateRecord): number {
  return c.docsReceived ?? (c.documents || []).filter((d) => d.state !== 'missing').length;
}

/**
 * Candidates with documents first (Oracle holds files for few applicants, so those are the ones HR can work on now):
 * the most documents received first, otherwise in the server's order.
 */
export function withDocumentsFirst(list: OnboardingCandidateRecord[]): OnboardingCandidateRecord[] {
  return list
    .map((c, index) => ({ c, index, received: docsReceivedOf(c) }))
    .sort((a, b) => b.received - a.received || a.index - b.index)
    .map((x) => x.c);
}

@Injectable({ providedIn: 'root' })
export class RecruitmentDataService {
  private api = inject(TalentDeskApiService);

  readonly loading = signal<boolean>(true);
  readonly error = signal<string | null>(null);

  readonly cvBatches = signal<CvBatchRecord[]>([]);
  readonly localHiringJobs = signal<LocalHiringJobRecord[]>([]);
  readonly localHiringActions = signal<LocalHiringActions>({ review: { total: 0, rows: [] } });
  readonly onboardingCandidates = signal<OnboardingCandidateRecord[]>([]);
  /** Local Hiring's hiring team: who is logged in, the members and their roles (utils/team.ts). */
  readonly hiringTeam = signal<HiringTeam | null>(null);
  readonly pendingJobDraft = signal<JobAnnouncementDraft | null>(null);
  /** When the lists were last loaded from the server. */
  readonly lastLoadedAt = signal<Date | null>(null);

  /** Each job's latest page read, so an older answer that comes in last is not shown. */
  private readonly jobReads = new Map<string, number>();

  /** Counts the background reloads; open detail pages read their record again on each. */
  readonly tick = signal(0);
  private static readonly POLL_MS = 30_000;
  /** The lists are read again at least this often, for edits the server's mark does not count. */
  private static readonly FULL_READ_MS = 5 * 60_000;
  private readonly session = inject(SessionService);
  /** The server's mark of what the lists showed when they were last read. */
  private stamp: string | null = null;

  constructor() {
    void this.refreshAll();
    this.startPolling();
  }

  /**
   * Keeps the lists live: every 30 seconds while the tab is visible, the server's small mark is read, and the lists
   * only when it moved (a Oracle sync, a request to Oracle, an added job or applicant) or every five minutes; at once
   * when the tab becomes visible after longer than 30 seconds. Nothing more is read once the login has expired.
   */
  private startPolling() {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const poll = async () => {
      if (document.visibilityState !== 'visible' || this.session.expired()) return;
      if (!(await this.changedSinceRead())) return;
      await this.refreshAll(true);
      this.tick.update((n) => n + 1);
    };
    setInterval(() => void poll(), RecruitmentDataService.POLL_MS);
    document.addEventListener('visibilitychange', () => {
      const last = this.lastLoadedAt()?.getTime() ?? 0;
      if (document.visibilityState === 'visible' && Date.now() - last > RecruitmentDataService.POLL_MS) void poll();
    });
  }

  /** Whether the lists may have changed since they were read: the server's mark moved, or they are five minutes old. */
  private async changedSinceRead(): Promise<boolean> {
    const last = this.lastLoadedAt()?.getTime() ?? 0;
    if (this.stamp === null || Date.now() - last >= RecruitmentDataService.FULL_READ_MS) return true;
    try {
      const { stamp } = await firstValueFrom(this.api.getDashboardStamp());
      return stamp !== this.stamp;
    } catch {
      return false; // the next poll asks again; an expired login stops the polls (SessionService)
    }
  }

  /** Reads every list from the server; `quiet` (background reloads) shows no spinner and keeps the last error. */
  async refreshAll(quiet = false): Promise<void> {
    if (!quiet) {
      this.loading.set(true);
      this.error.set(null);
    }
    await this.readLists(quiet);
  }

  /** Reads every list again now (after a Oracle sync, for example); open detail pages read their record again too. */
  async reloadNow(): Promise<void> {
    await this.readLists(true);
    this.tick.update((n) => n + 1);
  }

  private async readLists(quiet: boolean): Promise<void> {
    try {
      const dash = await firstValueFrom(this.api.getDashboard(quiet));
      const batchSummaries = (dash.cvExtractionBatches || []).map((b: any) => ({
        ...b,
        cvs: Array.isArray(b.cvsList) ? b.cvsList.length : (b.cvs ?? 0),
        cvsList: b.cvsList || [],
      })) as CvBatchRecord[];

      this.cvBatches.set(this.keepLoadedBatches(batchSummaries));
      this.localHiringJobs.set(this.keepLoadedPages((dash.localHiringJobs || []) as LocalHiringJobRecord[]));
      if (dash.localHiringActions) this.localHiringActions.set(dash.localHiringActions as LocalHiringActions);
      if (dash.hiringTeam) this.hiringTeam.set(dash.hiringTeam as HiringTeam);
      this.onboardingCandidates.set(
        this.keepLoadedDocuments((dash.onboardingCandidates || []) as OnboardingCandidateRecord[])
      );
      this.stamp = dash.stamp ?? null;
      this.lastLoadedAt.set(new Date());
      this.error.set(null);
    } catch (err: any) {
      if (!quiet) this.error.set(err?.message || 'Failed to load recruitment data from API');
    } finally {
      if (!quiet) this.loading.set(false);
    }
  }

  /**
   * The lists' jobs come without their applicants (a Oracle vacancy can hold thousands): a job whose page was read
   * keeps that page, its requirements and documents until its page reads it again.
   */
  private keepLoadedPages(jobs: LocalHiringJobRecord[]): LocalHiringJobRecord[] {
    const loaded = new Map(
      this.localHiringJobs().filter((j) => j.applicantsTotal !== undefined).map((j) => [j.id, j] as const)
    );
    return jobs.map((job) => {
      const had = loaded.get(job.id);
      if (!had) return job;
      return {
        ...had,
        ...job,
        applicants: had.applicants,
        applicantsTotal: had.applicantsTotal,
        applicantsOffset: had.applicantsOffset,
        requirements: had.requirements,
        requiredDocuments: had.requiredDocuments,
        extractedSummary: had.extractedSummary,
        extractedSummaryAr: had.extractedSummaryAr,
      };
    });
  }

  /** The list's batches come without their positions, columns and candidates' cells: an opened batch keeps them
   *  (its page reads it again after each reload). */
  private keepLoadedBatches(batches: CvBatchRecord[]): CvBatchRecord[] {
    const loaded = new Map(this.cvBatches().filter((b) => b.columns !== undefined).map((b) => [b.id, b] as const));
    return batches.map((batch) => {
      const had = loaded.get(batch.id);
      return had ? { ...had, ...batch, cvsList: had.cvsList } : batch;
    });
  }

  /** The list's candidates come without their documents and Oracle fields: an opened candidate keeps them. */
  private keepLoadedDocuments(candidates: OnboardingCandidateRecord[]): OnboardingCandidateRecord[] {
    const loaded = new Map(this.onboardingCandidates().filter((c) => c.documents).map((c) => [c.id, c] as const));
    return candidates.map((c) => {
      const had = loaded.get(c.id);
      return had ? { ...had, ...c, documents: had.documents, oracleFields: had.oracleFields } : c;
    });
  }

  async loadBatchDetail(batchId: string, quiet = false): Promise<CvBatchRecord | undefined> {
    try {
      const detail = await firstValueFrom(this.api.getBatchDetail(batchId, quiet));
      const record: CvBatchRecord = {
        ...detail,
        cvs: Array.isArray(detail.cvsList) ? detail.cvsList.length : 0,
        cvsList: detail.cvsList || [],
      };
      this.cvBatches.update((list) => {
        const exists = list.some((b) => b.id === batchId);
        return exists ? list.map((b) => (b.id === batchId ? record : b)) : [record, ...list];
      });
      return record;
    } catch {
      return this.cvBatches().find((b) => b.id === batchId);
    }
  }

  getBatchCv(batchId: string, cvId?: string): BatchCvRecord | undefined {
    const batch = this.cvBatches().find((b) => b.id === batchId);
    if (!batch) return undefined;
    if (cvId) {
      return batch.cvsList.find((c) => c.id === cvId);
    }
    return batch.cvsList.find((c) => c.status === 'Needs Review') || batch.cvsList[0];
  }

  /** Reads the batch's Failed CVs again; returns how many were tried and how many now read. */
  async rerunFailedCvs(batchId: string): Promise<{ tried: number; read: number; queued?: number }> {
    const res = await firstValueFrom(this.api.rerunFailedCvs(batchId));
    await this.loadBatchDetail(batchId);
    return { tried: res.tried, read: res.read, queued: res.queued };
  }

  /** General Hiring: keeps a batch the server sent back (after an upload or an edit) in the lists. */
  storeBatchDetail(detail: any): CvBatchRecord {
    const record: CvBatchRecord = {
      ...detail,
      cvs: Array.isArray(detail?.cvsList) ? detail.cvsList.length : 0,
      cvsList: detail?.cvsList || [],
    };
    this.cvBatches.update((list) => {
      const exists = list.some((b) => b.id === record.id);
      return exists ? list.map((b) => (b.id === record.id ? record : b)) : [record, ...list];
    });
    return record;
  }

  async confirmBatchCv(batchId: string, cvId: string): Promise<void> {
    await firstValueFrom(this.api.confirmCvProfile(batchId, cvId));
    await this.loadBatchDetail(batchId);
  }

  getJobById(jobId: string): LocalHiringJobRecord | undefined {
    return this.localHiringJobs().find((j) => j.id === jobId);
  }

  /**
   * Reads the job with one page of its applicants (`page` from 1, `size` rows, only those whose AI match is
   * `match` when given): a vacancy from Oracle can hold thousands of applicants.
   */
  async loadJobDetail(
    jobId: string,
    quiet = false,
    paging: { page?: number; size?: number; match?: string; q?: string; stage?: string } = {}
  ): Promise<LocalHiringJobRecord | undefined> {
    const read = (this.jobReads.get(jobId) ?? 0) + 1;
    this.jobReads.set(jobId, read);
    try {
      const job = await firstValueFrom(this.api.getLocalHiringJob(jobId, quiet, paging));
      // A page asked for later has already come in or will: this older answer is not shown.
      if (this.jobReads.get(jobId) !== read) return this.getJobById(jobId);
      this.localHiringJobs.update((list) => {
        const exists = list.some((j) => j.id === jobId);
        return exists ? list.map((j) => (j.id === jobId ? job : j)) : [job, ...list];
      });
      return job;
    } catch {
      return this.getJobById(jobId);
    }
  }

  getApplicant(jobId: string, applicantId: string): LocalHiringApplicantRecord | undefined {
    return this.getJobById(jobId)?.applicants.find((a) => a.id === applicantId);
  }

  /** Reads one applicant with their job's requirements (the applicant need not be on the job's loaded page). */
  async loadApplicant(
    jobId: string,
    applicantId: string,
    quiet = false
  ): Promise<{ job: Partial<LocalHiringJobRecord>; applicant: LocalHiringApplicantRecord } | undefined> {
    const res = await firstValueFrom(this.api.getLocalHiringApplicant(jobId, applicantId, quiet));
    if (!res?.applicant) return undefined;
    this.putApplicant(jobId, res.applicant);
    return res;
  }

  /** Puts a changed applicant into their job's loaded page, where it is shown. */
  putApplicant(jobId: string, applicant: LocalHiringApplicantRecord) {
    this.localHiringJobs.update((jobs) =>
      jobs.map((job) =>
        job.id !== jobId || !job.applicants.some((a) => a.id === applicant.id)
          ? job
          : { ...job, applicants: job.applicants.map((a) => (a.id === applicant.id ? applicant : a)) }
      )
    );
  }

  async approveApplicant(jobId: string, applicantId: string): Promise<void> {
    const res = await firstValueFrom(this.api.approveLocalHiringApplicant(jobId, applicantId));
    if (res?.applicant) this.putApplicant(jobId, res.applicant);
  }

  async createJobAnnouncement(draft: JobAnnouncementDraft): Promise<LocalHiringJobRecord> {
    const created = await firstValueFrom(this.api.createLocalHiringJob(draft));
    this.localHiringJobs.update((list) => [created, ...list]);
    this.pendingJobDraft.set(null);
    return created;
  }

  async createJobApplicant(
    jobId: string,
    payload: {
      name: string;
      civilId?: string;
      specialization?: string;
      institution?: string;
      gpa?: string;
      nationality?: string;
      dateOfBirth?: string;
      gender?: string;
    }
  ): Promise<LocalHiringApplicantRecord | undefined> {
    const res = await firstValueFrom(this.api.createJobApplicant(jobId, payload));
    const created = res?.applicant;
    if (created) {
      this.localHiringJobs.update((jobs) =>
        jobs.map((job) =>
          job.id !== jobId ? job : { ...job, applicants: [...job.applicants, created] }
        )
      );
    }
    return created;
  }

  async createJobApplicantFromFiles(
    jobId: string,
    files: File[]
  ): Promise<LocalHiringApplicantRecord | undefined> {
    const res = await firstValueFrom(this.api.createJobApplicantFromFiles(jobId, files));
    const created = res?.applicant;
    if (created) {
      this.localHiringJobs.update((jobs) =>
        jobs.map((job) =>
          job.id !== jobId ? job : { ...job, applicants: [...job.applicants, created] }
        )
      );
    }
    return created;
  }

  async uploadApplicantDocument(
    jobId: string,
    applicantId: string,
    docId: string,
    file: File
  ): Promise<LocalHiringApplicantRecord | undefined> {
    const res = await firstValueFrom(this.api.uploadApplicantDocument(jobId, applicantId, docId, file));
    if (res?.applicant) this.putApplicant(jobId, res.applicant);
    return res?.applicant;
  }

  async deleteJobAnnouncement(jobId: string): Promise<void> {
    await firstValueFrom(this.api.deleteLocalHiringJob(jobId));
    this.localHiringJobs.update((jobs) => jobs.filter((j) => j.id !== jobId));
  }

  async deleteJobApplicant(jobId: string, applicantId: string): Promise<void> {
    await firstValueFrom(this.api.deleteJobApplicant(jobId, applicantId));
    this.localHiringJobs.update((jobs) =>
      jobs.map((j) =>
        j.id !== jobId
          ? j
          : { ...j, applicants: j.applicants.filter((a) => a.id !== applicantId) }
      )
    );
  }

  async deleteBatch(batchId: string): Promise<void> {
    await firstValueFrom(this.api.deleteBatch(batchId));
    this.cvBatches.update((list) => list.filter((b) => b.id !== batchId));
  }

  async deleteBatchCv(batchId: string, cvId: string): Promise<void> {
    await firstValueFrom(this.api.deleteBatchCv(batchId, cvId));
    this.cvBatches.update((list) =>
      list.map((b) => (b.id !== batchId ? b : { ...b, cvsList: b.cvsList.filter((c) => c.id !== cvId) }))
    );
  }

  async deleteOnboardingCandidate(id: string): Promise<void> {
    await firstValueFrom(this.api.deleteOnboardingCandidate(id));
    this.onboardingCandidates.update((list) => list.filter((c) => c.id !== id));
  }

  getOnboardingCandidate(id: string): OnboardingCandidateRecord | undefined {
    return this.onboardingCandidates().find((c) => c.id === id);
  }

  async loadOnboardingCandidate(id: string, quiet = false): Promise<OnboardingCandidateRecord | undefined> {
    try {
      const cand = await firstValueFrom(this.api.getOnboardingCandidate(id, quiet));
      this.onboardingCandidates.update((list) => {
        const exists = list.some((c) => c.id === id);
        return exists ? list.map((c) => (c.id === id ? cand : c)) : [cand, ...list];
      });
      return cand;
    } catch {
      return this.getOnboardingCandidate(id);
    }
  }

  /** Sets the day the candidate starts (YYYY-MM-DD; empty clears it). */
  async setOnboardingStartDate(id: string, startDate: string): Promise<OnboardingCandidateRecord | undefined> {
    const cand = await firstValueFrom(this.api.setOnboardingStartDate(id, startDate));
    this.onboardingCandidates.update((list) => list.map((c) => (c.id === id ? cand : c)));
    return cand;
  }

  /**
   * Uploads a missing or wrong document of a candidate onto the applicant's own document (the application then
   * holds it too); the AI reads the new file, and the candidate is read again.
   */
  async uploadOnboardingDocument(cand: OnboardingCandidateRecord, docId: string, file: File): Promise<OnboardingCandidateRecord | undefined> {
    if (!cand.jobId || !cand.applicantId) return undefined;
    await this.uploadApplicantDocument(cand.jobId, cand.applicantId, docId, file);
    return this.loadOnboardingCandidate(cand.id, true);
  }

  /** Has the AI read a received document again (after a failed reading). */
  async readOnboardingDocumentAgain(id: string, docId: string): Promise<OnboardingCandidateRecord | undefined> {
    const cand = await firstValueFrom(this.api.readOnboardingDocumentAgain(id, docId));
    this.onboardingCandidates.update((list) => list.map((c) => (c.id === id ? cand : c)));
    return cand;
  }

  async resolveOnboardingDiscrepancy(
    id: string,
    docId: string,
    fieldKey: string,
    choice: 'oracle' | 'document'
  ): Promise<OnboardingCandidateRecord | undefined> {
    const cand = await firstValueFrom(this.api.resolveOnboardingDiscrepancy(id, docId, fieldKey, choice));
    this.onboardingCandidates.update((list) => list.map((c) => (c.id === id ? cand : c)));
    return cand;
  }
}
