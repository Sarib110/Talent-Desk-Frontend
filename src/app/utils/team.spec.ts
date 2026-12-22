import { HiringTeam, TeamAssignment, TeamRole, TeamScope, aboveSeats, actingRoles, advertSeats, applicantSeats, jobSeats, mayEditIn, myRoles, ownBelow } from './team';

/** The nearest level that names someone wins, role by role (backend hr/team.py does the same). */
const ADVERT = '3761200';
const job1 = { id: 'job-1', hrAdvertId: 3761200, source: 'hr' };
const job2 = { id: 'job-2', hrAdvertId: 3761200, source: 'hr' };

let n = 0;
const role = (email: string, r: TeamRole, scope: TeamScope, scopeId: string, jobId?: string): TeamAssignment => ({
  id: `t${++n}`, email, role: r, scope, scopeId, jobId: jobId ?? null,
});

function teamOf(assignments: TeamAssignment[], me = 'huda@x.com'): HiringTeam {
  const emails = [...new Set(assignments.map((a) => a.email))];
  return {
    enforced: true,
    me: { email: me, name: me, isAdmin: false, member: true },
    members: emails.map((email) => ({ email, name: email.split('@')[0], isAdmin: false })),
    assignments,
  };
}

const advertTeam = [role('sara@x.com', 'screener', 'advert', ADVERT), role('omar@x.com', 'reviewer', 'advert', ADVERT)];
const who = (seats: { email: string; role: TeamRole; via: TeamScope }[]) => seats.map((s) => `${s.role}:${s.email.split('@')[0]}:${s.via}`);

describe('hiring team: the nearest level wins, role by role', () => {
  it('gives every job the advert team while no job names anyone', () => {
    const team = teamOf(advertTeam);
    expect(who(jobSeats(team, job1))).toEqual(['screener:sara:advert', 'reviewer:omar:advert']);
    expect(who(jobSeats(team, job2))).toEqual(['screener:sara:advert', 'reviewer:omar:advert']);
  });

  it('lets a job screener replace the advert screeners there and keeps the advert reviewer', () => {
    const team = teamOf([...advertTeam, role('bader@x.com', 'screener', 'job', 'job-1')]);
    expect(who(jobSeats(team, job1))).toEqual(['screener:bader:job', 'reviewer:omar:advert']);
    expect(who(jobSeats(team, job2))).toEqual(['screener:sara:advert', 'reviewer:omar:advert']);
    expect(who(applicantSeats(team, job1, 'a1'))).toEqual(['screener:bader:job', 'reviewer:omar:advert']);
  });

  it('lets an applicant screener replace the job screener for that applicant alone', () => {
    const team = teamOf([
      ...advertTeam,
      role('bader@x.com', 'screener', 'job', 'job-1'),
      role('faisal@x.com', 'screener', 'applicant', 'a1', 'job-1'),
    ]);
    expect(who(applicantSeats(team, job1, 'a1'))).toEqual(['screener:faisal:applicant', 'reviewer:omar:advert']);
    expect(who(applicantSeats(team, job1, 'a2'))).toEqual(['screener:bader:job', 'reviewer:omar:advert']);
  });

  it('counts the jobs that use their own people and says it on the advert people', () => {
    const team = teamOf([...advertTeam, role('bader@x.com', 'screener', 'job', 'job-1')]);
    expect(ownBelow(team, 'advert', ADVERT, ['job-1', 'job-2'])).toEqual({ screener: 1, reviewer: 0, viewer: 0 });
    const seats = advertSeats(team, ADVERT, ['job-1', 'job-2']);
    expect(seats.find((s) => s.email === 'sara@x.com')?.replacedOn).toBe(1);
    expect(seats.find((s) => s.email === 'omar@x.com')?.replacedOn).toBeUndefined();
    expect(seats.find((s) => s.email === 'bader@x.com')).toEqual(including({ via: 'job', jobs: 1 }));
  });

  it('counts the applicants of a job that use their own people', () => {
    const team = teamOf([role('faisal@x.com', 'screener', 'applicant', 'a1', 'job-1'), role('nora@x.com', 'screener', 'applicant', 'a2', 'job-1')]);
    expect(ownBelow(team, 'job', 'job-1')).toEqual({ screener: 2, reviewer: 0, viewer: 0 });
  });

  it('shows the popover what a job and an applicant follow', () => {
    const team = teamOf([...advertTeam, role('bader@x.com', 'screener', 'job', 'job-1')]);
    expect(who(aboveSeats(team, job1, 'job'))).toEqual(['screener:sara:advert', 'reviewer:omar:advert']);
    expect(who(aboveSeats(team, job1, 'applicant'))).toEqual(['screener:bader:job', 'reviewer:omar:advert']);
  });

  it('gives the person logged in only the roles the rule leaves them', () => {
    const rows = [...advertTeam, role('bader@x.com', 'screener', 'job', 'job-1')];
    expect([...myRoles(teamOf(rows, 'sara@x.com'), job1)]).toEqual([]);
    expect([...myRoles(teamOf(rows, 'sara@x.com'), job2)]).toEqual(['screener']);
    expect([...myRoles(teamOf(rows, 'bader@x.com'), job1)]).toEqual(['screener']);
  });
});

/** The fields given, whatever else the object holds. */
function including(fields: Record<string, unknown>) {
  return expect.objectContaining(fields);
}

describe('hiring team: viewers', () => {
  it('follows the advert viewer on its jobs and lists them after the reviewers', () => {
    const team = teamOf([role('vera@x.com', 'viewer', 'advert', ADVERT), ...advertTeam], 'vera@x.com');
    expect(who(jobSeats(team, job1))).toEqual(['screener:sara:advert', 'reviewer:omar:advert', 'viewer:vera:advert']);
    expect(mayEditIn(actingRoles(team, job1, 'a1'))).toBe(false);
  });

  it('lets a viewer who also screens a job make changes there', () => {
    const team = teamOf([role('vera@x.com', 'viewer', 'advert', ADVERT), role('vera@x.com', 'screener', 'job', 'job-1')], 'vera@x.com');
    expect(mayEditIn(actingRoles(team, job1))).toBe(true);
    expect(mayEditIn(actingRoles(team, job2))).toBe(false);
  });
});
