import { LocalHiringJobRecord } from '../../services/recruitment-data.service';
import { advertKeyOf } from '../../utils/advert-key';
import { dayLabel } from '../../utils/day';
import { StageTab } from '../../utils/status-info';

/**
 * Local Hiring's adverts, grouped on the client from the jobs list (the dashboard's jobs, each with its applicant
 * counts): adverts, then their jobs, then the jobs' applicants. A Oracle vacancy goes under its advert (hrAdvertId); the
 * Oracle vacancies whose applications name no advert form one group ("No advert in Oracle"); a job made in the app goes
 * under its campaign title. The keys are advertKeyOf's (utils/advert-key.ts), as the routes and the backend's advert
 * chat (page_talk.advert_key) name them.
 */

/** A job as an advert's jobs table shows it. */
export interface MatchingJobItem {
  id: string;
  titleAr: string;
  subtitle: string;
  referenceCode: string;
  /** A Oracle vacancy's department (Oracle's JOB_NAME). */
  department: string;
  candidates: number;
  status: 'Completed' | 'In Progress';
  createdAt: string;
  source: string;
  /** A Oracle vacancy: open or closed for applications (null: not known); a job made in the app has its own status. */
  open: boolean | null;
  period: string;
  /** Applicants waiting for screening, verdicts waiting for the viewer's review, and verdicts sent back. */
  toScreen: number;
  toReview: number;
  sentBack: number;
  /** Reviewed, or already past screening in Oracle. */
  reviewed: number;
}

export function jobItemOf(job: LocalHiringJobRecord, lang: string): MatchingJobItem {
  const ar = lang === 'ar';
  return {
    id: job.id,
    titleAr: job.titleAr,
    subtitle: job.subtitle,
    referenceCode: job.referenceCode,
    department: job.department || '',
    candidates: job.applicantStats?.total ?? job.applicants?.length ?? 0,
    status: job.status,
    createdAt: job.createdAt,
    source: job.source || 'local',
    open: job.open ?? null,
    period: (ar ? job.applicationPeriodAr : job.applicationPeriod) || job.applicationPeriod || '',
    toScreen: job.applicantStats?.toScreen ?? 0,
    toReview: job.applicantStats?.toReview ?? 0,
    sentBack: job.applicantStats?.sentBack ?? 0,
    reviewed: job.applicantStats?.reviewed ?? 0,
  };
}

/** Work waiting: applicants to screen, verdicts to review and verdicts sent back. */
export function workOf(item: { toScreen: number; toReview: number; sentBack: number }): number {
  return item.toScreen + item.toReview + item.sentBack;
}

/** A job's status: Open or Closed for a Oracle vacancy (from its application period), else the app's own status. */
export function jobStatusKey(job: MatchingJobItem): string {
  if (job.source === 'hr' && job.open !== null) return job.open ? 'localHiring.status.open' : 'localHiring.status.closed';
  return job.status === 'Completed' ? 'localHiring.status.completed' : 'localHiring.status.inProgress';
}

/** The chip of a job's status: green while it takes applications or is done, grey once closed. */
export function jobStatusTone(job: MatchingJobItem): 'good' | 'info' | null {
  if (job.source === 'hr' && job.open !== null) return job.open ? 'good' : null;
  return job.status === 'Completed' ? 'good' : 'info';
}

/** How the people of a job or an advert split by step, for its bar (the colours are ui.css's data-c). */
export interface StagePart {
  key: 'toScreen' | 'toReview' | 'sentBack' | 'decided' | 'other';
  count: number;
  c: string;
}

export function stageParts(of: { toScreen: number; toReview: number; sentBack: number; reviewed: number }, total: number): StagePart[] {
  const known = of.toScreen + of.toReview + of.sentBack + of.reviewed;
  const parts: StagePart[] = [
    { key: 'toScreen', count: of.toScreen, c: '1' },
    { key: 'toReview', count: of.toReview, c: '2' },
    { key: 'sentBack', count: of.sentBack, c: '4' },
    { key: 'decided', count: of.reviewed, c: 'soft' },
    // Your own verdicts another person reviews, and people added in the app: no step waits for you there.
    { key: 'other', count: Math.max(0, total - known), c: 'none' },
  ];
  return parts.filter((part) => part.count > 0);
}

/** What the button beside a job does next: the step with people waiting for you, or only to look. */
export function nextStep(job: MatchingJobItem, mayEdit: boolean): { key: 'screen' | 'review' | 'again' | 'view'; count: number; stage: StageTab | null } {
  if (mayEdit && job.toScreen) return { key: 'screen', count: job.toScreen, stage: 'screening' };
  if (mayEdit && job.toReview) return { key: 'review', count: job.toReview, stage: 'review' };
  if (mayEdit && job.sentBack) return { key: 'again', count: job.sentBack, stage: 'sentBack' };
  return { key: 'view', count: 0, stage: null };
}

/** Days until a closing day (0 on the day itself), and the share of its period still ahead. */
export function timeLeft(opensOn: string | null | undefined, closesOn: string | null | undefined, today: string): { days: number; share: number } | null {
  const end = Date.parse(closesOn || '');
  const now = Date.parse(today);
  if (Number.isNaN(end) || end < now) return null;
  const days = Math.round((end - now) / 86_400_000);
  const start = Date.parse(opensOn || '');
  const span = Number.isNaN(start) ? 0 : Math.round((end - start) / 86_400_000);
  return { days, share: span > 0 ? Math.min(1, days / span) : 1 };
}

/** One advert: its jobs and their counts summed. */
export interface AdvertGroup {
  key: string;
  /** A Oracle advert, the Oracle vacancies with no advert, or jobs made in the app. */
  kind: 'hr' | 'none' | 'local';
  advertId: number | null;
  name: string;
  nameAr: string;
  jobs: LocalHiringJobRecord[];
  applicants: number;
  toScreen: number;
  toReview: number;
  sentBack: number;
  reviewed: number;
  /** Oracle vacancies whose application period is known: how many of them are open. */
  jobsKnown: number;
  jobsOpen: number;
  /** Jobs made in the app that are still in progress. */
  jobsInProgress: number;
  /** The first day its jobs open and the last day they close (YYYY-MM-DD), when Oracle gives them. */
  opensOn: string | null;
  closesOn: string | null;
  /** Applicants with documents from Oracle, and those of them with none missing (complete data). */
  withDocuments: number;
  complete: number;
  /** Where the advert first comes in the jobs list (the jobs with complete data first). */
  order: number;
}

/** The jobs grouped by advert, in the order each advert first comes in the list. */
export function groupAdverts(jobs: readonly LocalHiringJobRecord[]): AdvertGroup[] {
  const groups = new Map<string, AdvertGroup>();
  for (const job of jobs) {
    const key = advertKeyOf(job);
    let group = groups.get(key);
    if (!group) {
      const kind: AdvertGroup['kind'] = job.hrAdvertId != null ? 'hr' : key === 'hr-none' ? 'none' : 'local';
      group = {
        key,
        kind,
        advertId: job.hrAdvertId ?? null,
        name: (job.campaignTitle || '').trim(),
        nameAr: (job.campaignTitleAr || '').trim(),
        jobs: [],
        applicants: 0,
        toScreen: 0,
        toReview: 0,
        sentBack: 0,
        reviewed: 0,
        jobsKnown: 0,
        jobsOpen: 0,
        jobsInProgress: 0,
        opensOn: null,
        closesOn: null,
        withDocuments: 0,
        complete: 0,
        order: groups.size,
      };
      groups.set(key, group);
    }
    group.jobs.push(job);
    group.applicants += job.applicantStats?.total ?? job.applicants?.length ?? 0;
    group.toScreen += job.applicantStats?.toScreen ?? 0;
    group.toReview += job.applicantStats?.toReview ?? 0;
    group.sentBack += job.applicantStats?.sentBack ?? 0;
    group.reviewed += job.applicantStats?.reviewed ?? 0;
    group.withDocuments += job.applicantStats?.withDocuments ?? 0;
    group.complete += job.applicantStats?.complete ?? 0;
    if ((job.source || 'local') === 'hr') {
      if (job.open != null) {
        group.jobsKnown += 1;
        if (job.open) group.jobsOpen += 1;
      }
    } else if (job.status !== 'Completed') {
      group.jobsInProgress += 1;
    }
    if (job.opensOn && (!group.opensOn || job.opensOn < group.opensOn)) group.opensOn = job.opensOn;
    if (job.closesOn && (!group.closesOn || job.closesOn > group.closesOn)) group.closesOn = job.closesOn;
  }
  return [...groups.values()];
}

/** Still taking work: a Oracle advert with an open vacancy, or jobs made in the app still in progress. */
export function advertActive(advert: AdvertGroup): boolean {
  return advert.kind === 'local' ? advert.jobsInProgress > 0 : advert.jobsOpen > 0;
}

/** How much real data from Oracle an advert holds: 3 applicants with every document, 2 with some, 1 any, 0 none. */
export function dataLevel(advert: AdvertGroup): number {
  return advert.complete ? 3 : advert.withDocuments ? 2 : advert.applicants ? 1 : 0;
}

/** The most real data first: by dataLevel, then more complete applicants, then more with documents. */
function byData(a: AdvertGroup, b: AdvertGroup): number {
  return dataLevel(b) - dataLevel(a) || b.complete - a.complete || b.withDocuments - a.withDocuments;
}

/**
 * The list's order: the adverts with complete data from Oracle first (byData), then the ones still open, then the jobs
 * list's order; with `onlyWork`, only the adverts with work waiting, most first.
 */
export function sortAdverts(adverts: readonly AdvertGroup[], onlyWork: boolean): AdvertGroup[] {
  if (onlyWork) {
    return adverts.filter((a) => workOf(a) > 0).sort((a, b) => workOf(b) - workOf(a) || a.order - b.order);
  }
  return [...adverts].sort(
    (a, b) => byData(a, b) || Number(advertActive(b)) - Number(advertActive(a)) || a.order - b.order,
  );
}

/** The advert's name in the page's language. */
export function advertName(advert: AdvertGroup, lang: string): string {
  return (lang === 'ar' ? advert.nameAr || advert.name : advert.name || advert.nameAr) || advert.key;
}

/**
 * The period its jobs span ("4 Nov 2026 – 25 Dec 2026"). Jobs made in the app have only their own text: the one they
 * all share, if they do. Oracle vacancies without dates have none (their own text says "Open").
 */
export function advertPeriod(advert: AdvertGroup, lang: string): string {
  const from = dayLabel(advert.opensOn, lang);
  const to = dayLabel(advert.closesOn, lang);
  if (from && to) return `${from} – ${to}`;
  if (from) return lang === 'ar' ? `من ${from}` : `From ${from}`;
  if (to) return lang === 'ar' ? `حتى ${to}` : `Until ${to}`;
  if (advert.kind !== 'local') return '';
  const periods = new Set(
    advert.jobs
      .map((j) => ((lang === 'ar' ? j.applicationPeriodAr : j.applicationPeriod) || j.applicationPeriod || '').trim())
      .filter(Boolean),
  );
  return periods.size === 1 ? [...periods][0] : '';
}

/** Open or Closed for a Oracle advert (by its vacancies), In progress or Completed for jobs made in the app. */
export function advertStatusKey(advert: AdvertGroup): string | null {
  if (advert.kind === 'local') return advert.jobsInProgress ? 'localHiring.status.inProgress' : 'localHiring.status.completed';
  if (!advert.jobsKnown) return null;
  return advert.jobsOpen ? 'localHiring.status.open' : 'localHiring.status.closed';
}

/** The advert's ring: the days it stays open, or a word for its state. */
export function advertDial(advert: AdvertGroup, today: string): { state: 'days' | 'today' | 'open' | 'closed' | 'active' | 'done' | 'unknown'; days: number; share: number; c: string } {
  const plain = { days: 0, share: 1, c: '1' };
  if (advert.kind === 'local') return advert.jobsInProgress ? { ...plain, state: 'active' } : { ...plain, state: 'done' };
  if (!advert.jobsKnown) return { ...plain, state: 'unknown', share: 0 };
  if (!advert.jobsOpen) return { ...plain, state: 'closed', c: 'ink' };
  const left = timeLeft(advert.opensOn, advert.closesOn, today);
  if (!left) return { ...plain, state: 'open' };
  return { state: left.days ? 'days' : 'today', days: left.days, share: left.days ? left.share : 1, c: left.days <= 10 ? 'brand' : '1' };
}

/** The words a search looks for: lower case, split on spaces. */
export function searchWords(query: string): string[] {
  return query.trim().toLowerCase().split(/\s+/).filter(Boolean);
}

function advertText(advert: AdvertGroup): string {
  return [advert.name, advert.nameAr, advert.advertId ?? ''].join(' ').toLowerCase();
}

function jobText(job: LocalHiringJobRecord): string {
  return [job.subtitle, job.titleAr, job.department, job.referenceCode, job.id].join(' ').toLowerCase();
}

/** A job the search finds: by English or Arabic title, department, reference (Oracle advert/vacancy) or ID. */
export function jobMatches(job: LocalHiringJobRecord, words: readonly string[]): boolean {
  const text = jobText(job);
  return words.every((w) => text.includes(w));
}

/**
 * What a search finds in an advert: the advert itself (its name or number), or the jobs in it (title,
 * department, reference), where a word may also be the advert's.
 */
export function advertMatch(advert: AdvertGroup, words: readonly string[]): { advert: boolean; jobs: LocalHiringJobRecord[] } {
  const own = advertText(advert);
  if (words.every((w) => own.includes(w))) return { advert: true, jobs: [] };
  const jobs = advert.jobs.filter((job) => {
    const text = `${own} ${jobText(job)}`;
    return words.every((w) => text.includes(w));
  });
  return { advert: false, jobs };
}
