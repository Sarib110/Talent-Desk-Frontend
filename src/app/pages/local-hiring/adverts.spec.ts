import { LocalHiringJobRecord } from '../../services/recruitment-data.service';
import { advertKeyOf } from '../../utils/advert-key';
import {
  advertMatch,
  advertPeriod,
  advertStatusKey,
  groupAdverts,
  jobItemOf,
  jobStatusKey,
  searchWords,
  sortAdverts,
  workOf,
} from './adverts';

/** A job of the jobs list, made up for the tests. */
function job(overrides: Partial<LocalHiringJobRecord>): LocalHiringJobRecord {
  return {
    id: 'job',
    titleAr: '',
    subtitle: 'Job',
    campaignTitle: 'Advert',
    companyName: 'Example Company',
    referenceCode: 'REF',
    applicationPeriod: '',
    requirementTags: [],
    status: 'In Progress',
    createdAt: '2026-11-01',
    applicants: [],
    source: 'hr',
    ...overrides,
  };
}

const stats = (total: number, toScreen = 0, toReview = 0, sentBack = 0) => ({
  total, matching: 0, review: 0, notMatching: 0, pending: 0, failed: 0, lastReadAt: null, toScreen, toReview, sentBack,
});

const JOBS: LocalHiringJobRecord[] = [
  job({
    id: 'j1', subtitle: 'Production Engineer', department: 'Production Operations', hrAdvertId: 9001,
    campaignTitle: 'Engineers 2026', referenceCode: 'Oracle 9001/101', opensOn: '2026-11-04', closesOn: '2026-12-18',
    open: true, applicantStats: stats(8, 3, 1, 1),
  }),
  job({ id: 'j2', subtitle: 'Driller', hrAdvertId: null, campaignTitle: 'No advert in Oracle', referenceCode: 'Oracle 300', applicantStats: stats(1) }),
  job({
    id: 'j3', subtitle: 'Accountant', department: 'Finance', hrAdvertId: 9001, campaignTitle: 'Engineers 2026',
    referenceCode: 'Oracle 9001/102', opensOn: '2026-10-01', closesOn: '2026-11-30', open: false, applicantStats: stats(2, 1),
  }),
  job({
    id: 'j4', subtitle: 'Nurse', source: 'local', hrAdvertId: null, campaignTitle: ' Medical Staff ', referenceCode: 'MED-1',
    applicationPeriod: '1 Dec to 9 Dec', status: 'Completed', applicantStats: stats(4),
  }),
  job({
    id: 'j5', subtitle: 'Geologist', hrAdvertId: 9002, campaignTitle: 'Geoscience 2025', referenceCode: 'Oracle 9002/201',
    opensOn: '2025-01-01', closesOn: '2025-02-01', open: false, applicantStats: stats(5, 0, 2),
  }),
];

describe('Local Hiring adverts', () => {
  it('names an advert by its Oracle number, the Oracle vacancies with none as one, and jobs made in the app by campaign', () => {
    expect(advertKeyOf({ hrAdvertId: 9001, source: 'hr' })).toBe('9001');
    expect(advertKeyOf({ hrAdvertId: null, source: 'hr', campaignTitle: 'No advert in Oracle' })).toBe('hr-none');
    expect(advertKeyOf({ source: 'local', campaignTitle: ' Medical Staff / 2026 ' })).toBe('local-medical%20staff%20%2F%202026');
    expect(advertKeyOf({ campaignTitle: '' })).toBe('local-untitled');
  });

  it('groups the jobs by advert in the order each advert first comes, with their counts summed', () => {
    const adverts = groupAdverts(JOBS);
    expect(adverts.map((a) => a.key)).toEqual(['9001', 'hr-none', 'local-medical%20staff', '9002']);
    const [engineers, none, local] = adverts;
    expect(engineers.kind).toBe('hr');
    expect(engineers.jobs.map((j) => j.id)).toEqual(['j1', 'j3']);
    expect(engineers.applicants).toBe(10);
    expect([engineers.toScreen, engineers.toReview, engineers.sentBack]).toEqual([4, 1, 1]);
    expect(workOf(engineers)).toBe(6);
    expect([engineers.jobsOpen, engineers.jobsKnown]).toEqual([1, 2]);
    expect([engineers.opensOn, engineers.closesOn]).toEqual(['2026-10-01', '2026-12-18']);
    expect(none.kind).toBe('none');
    expect(local.kind).toBe('local');
    expect(local.name).toBe('Medical Staff');
  });

  it('says whether an advert is open from its vacancies, and gives jobs made in the app their own status', () => {
    const [engineers, none, local, geoscience] = groupAdverts(JOBS);
    expect(advertStatusKey(engineers)).toBe('localHiring.status.open');
    expect(advertStatusKey(geoscience)).toBe('localHiring.status.closed');
    expect(advertStatusKey(none)).toBeNull();
    expect(advertStatusKey(local)).toBe('localHiring.status.completed');
  });

  it('spans the period of its jobs, else gives their shared period', () => {
    const [engineers, none, local] = groupAdverts(JOBS);
    expect(advertPeriod(engineers, 'en')).toBe('1 Oct 2026 – 18 Dec 2026');
    expect(advertPeriod(local, 'en')).toBe('1 Dec to 9 Dec');
    expect(advertPeriod(none, 'en')).toBe('');
  });

  it('lists the open adverts first, and with the work filter only those with work, most first', () => {
    const adverts = groupAdverts(JOBS);
    expect(sortAdverts(adverts, false).map((a) => a.key)).toEqual(['9001', 'hr-none', 'local-medical%20staff', '9002']);
    expect(sortAdverts(adverts, true).map((a) => a.key)).toEqual(['9001', '9002']);
  });

  it('lists the adverts with complete data from Oracle first, then those with some documents, then the open ones', () => {
    const withData = (j: LocalHiringJobRecord, withDocuments: number, complete: number) =>
      ({ ...j, applicantStats: { ...j.applicantStats!, withDocuments, complete } });
    const jobs = [JOBS[0], JOBS[1], JOBS[2], withData(JOBS[3], 2, 0), withData(JOBS[4], 3, 1)];
    expect(sortAdverts(groupAdverts(jobs), false).map((a) => a.key)).toEqual(
      ['9002', 'local-medical%20staff', '9001', 'hr-none'],
    );
    const empty = job({ id: 'j6', hrAdvertId: 9003, campaignTitle: 'Empty', open: true, applicantStats: stats(0) });
    expect(sortAdverts(groupAdverts([empty, JOBS[1]]), false).map((a) => a.key)).toEqual(['hr-none', '9003']);
  });

  it('finds an advert by its name or number, or by a job in it', () => {
    const [engineers, , , geoscience] = groupAdverts(JOBS);
    expect(advertMatch(engineers, searchWords('Engineers'))).toEqual({ advert: true, jobs: [] });
    expect(advertMatch(engineers, searchWords('9001')).advert).toBe(true);
    const byJob = advertMatch(engineers, searchWords('finance'));
    expect(byJob.advert).toBe(false);
    expect(byJob.jobs.map((j) => j.id)).toEqual(['j3']);
    // A word may be the advert's and another a job's.
    expect(advertMatch(engineers, searchWords('engineers accountant')).advert).toBe(false);
    expect(advertMatch(engineers, searchWords('engineers accountant')).jobs.map((j) => j.id)).toEqual(['j3']);
    expect(advertMatch(engineers, searchWords('Oracle 9001/101')).jobs.map((j) => j.id)).toEqual(['j1']);
    expect(advertMatch(geoscience, searchWords('finance'))).toEqual({ advert: false, jobs: [] });
  });

  it("shows a job's status as Open or Closed for a Oracle vacancy, else the app's own", () => {
    expect(jobStatusKey(jobItemOf(JOBS[0], 'en'))).toBe('localHiring.status.open');
    expect(jobStatusKey(jobItemOf(JOBS[2], 'en'))).toBe('localHiring.status.closed');
    expect(jobStatusKey(jobItemOf(JOBS[3], 'en'))).toBe('localHiring.status.completed');
    expect(jobItemOf(JOBS[0], 'en').candidates).toBe(8);
  });
});
