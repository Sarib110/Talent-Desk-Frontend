import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HiringTeam, TeamAssignment, TeamRole } from '../utils/team';
import { AccessService } from './access.service';
import { CvBatchRecord, RecruitmentDataService } from './recruitment-data.service';

const job = { id: 'job-1', hrAdvertId: 3761200, source: 'hr' };
const held = (role: TeamRole, scopeId = 'job-1'): TeamAssignment => ({ id: `${role}-${scopeId}`, email: 'me@x.com', role, scope: 'job', scopeId });

function accessWith(over: { me?: Partial<HiringTeam['me']>; enforced?: boolean; roles?: TeamAssignment[]; noTeam?: boolean; loading?: boolean }) {
  const team: HiringTeam = {
    enforced: over.enforced ?? true,
    me: { email: 'me@x.com', name: 'Me', isAdmin: false, member: true, canContribute: true, ...over.me },
    members: [{ email: 'me@x.com', name: 'Me', isAdmin: !!over.me?.isAdmin }],
    assignments: over.roles ?? [],
  };
  const data = {
    hiringTeam: signal(over.noTeam ? null : team),
    loading: signal(!!over.loading),
    localHiringJobs: signal([job]),
  };
  TestBed.configureTestingModule({ providers: [{ provide: RecruitmentDataService, useValue: data }] });
  return TestBed.inject(AccessService);
}
const batch = (myRole?: CvBatchRecord['myRole']) => ({ id: 'b', myRole }) as CvBatchRecord;

describe('what the person logged in may do', () => {
  it('lets a viewer read only', () => {
    const access = accessWith({ me: { viewOnly: true, canContribute: false }, roles: [held('viewer')] });
    expect(access.isAdmin()).toBe(false);
    expect(access.canContribute()).toBe(false);
    expect(access.mayEditJob(job)).toBe(false);
    expect(access.mayEditCandidate({ jobId: 'job-1', applicantId: 'a1' })).toBe(false);
  });

  it('lets a screener or reviewer work where they are assigned, and nowhere else', () => {
    const access = accessWith({ roles: [held('reviewer')] });
    expect(access.isAdmin()).toBe(false);
    expect(access.canContribute()).toBe(true);
    expect(access.mayEditJob(job, 'a1')).toBe(true);
    expect(access.mayEditJob({ id: 'job-2', hrAdvertId: 1, source: 'hr' })).toBe(false);
    expect(access.mayEditCandidate({ jobId: 'job-1', applicantId: 'a1' })).toBe(true);
    expect(access.mayEditCandidate({ jobId: null, applicantId: null })).toBe(false);
  });

  it('lets an admin do everything', () => {
    const access = accessWith({ me: { isAdmin: true } });
    expect(access.isAdmin() && access.canContribute() && access.mayEditJob(job)).toBe(true);
  });

  it('limits no one while access by team is off', () => {
    const access = accessWith({ enforced: false, me: { canContribute: false } });
    expect(access.isAdmin() && access.canContribute() && access.mayEditJob(job)).toBe(true);
  });

  it('shows no action until the team is known', () => {
    const access = accessWith({ noTeam: true, loading: true });
    expect(access.isAdmin() || access.canContribute() || access.mayEditJob(job)).toBe(false);
  });

  it('follows the role held on a batch', () => {
    const access = accessWith({});
    expect([batch('owner'), batch('editor'), batch('viewer'), batch()].map((b) => access.mayEditBatch(b))).toEqual([true, true, false, false]);
    expect([batch('owner'), batch('editor'), batch('viewer'), batch()].map((b) => access.ownsBatch(b))).toEqual([true, false, false, false]);
  });
});
