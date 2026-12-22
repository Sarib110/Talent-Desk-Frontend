import { advertKeyOf } from './advert-key';

/**
 * Local Hiring's hiring team (backend hr/team.py): admins work on every advert, job and applicant and manage the
 * team; they hold no other role, so the pickers and the Team columns leave them out. Screeners and reviewers see and
 * work on what they are assigned; viewers see it and change nothing. A role on an advert covers its jobs and their applicants, a role on
 * a job its applicants, and a role on an applicant that applicant alone. The nearest level that names someone wins,
 * role by role: a job with a screener of its own is screened by them instead of the advert's screeners (its reviewers
 * still come from the advert unless it names some), and an applicant with people of their own likewise replaces the
 * job's. A role a job or applicant names no one in follows the level above, unless it was left vacant there on
 * purpose (its last person removed there): then no one holds it.
 */
export type TeamRole = 'screener' | 'reviewer' | 'viewer';
export type TeamScope = 'advert' | 'job' | 'applicant';

export interface TeamMember {
  email: string;
  name: string;
  isAdmin: boolean;
  /** An admin by setting: a platform super user ("super") or an email in TEAM_ADMINS ("settings"). */
  builtIn?: 'super' | 'settings' | null;
  /** False for an admin by setting nobody added on the page (listed, nothing stored to remove). */
  stored?: boolean;
  /** For an admin: whether the person has a password here, was sent a link to choose one, or neither. */
  signIn?: 'active' | 'invited' | 'none';
  lastSignInAt?: string | null;
  addedBy?: string;
  addedAt?: string | null;
}

export interface TeamAssignment {
  id: string;
  email: string;
  role: TeamRole;
  scope: TeamScope;
  /** The advert key (advertKeyOf), the job id or the applicant id. */
  scopeId: string;
  /** An applicant's job. */
  jobId?: string | null;
  /** An applicant's name (the server's; adverts and jobs are named from the jobs list). */
  label?: string;
  assignedAt?: string | null;
}

export interface HiringTeam {
  /** Access by team is on: each person sees only what they are assigned (an admin sees everything). */
  enforced: boolean;
  me: {
    email: string;
    name: string;
    isAdmin: boolean;
    member: boolean;
    /** They hold the viewer role and no other. */
    viewOnly?: boolean;
    /** They may make batches and sync from Oracle. */
    canContribute?: boolean;
  };
  members: TeamMember[];
  /** Every role held, for an admin; for anyone else, those on what they may see. Never an admin's. */
  assignments: TeamAssignment[];
  /** The roles a job or an applicant holds no one in on purpose: they do not follow the level above. */
  vacant?: TeamVacant[];
}

/** A role left with no one on a job or an applicant (its last person removed there). */
export interface TeamVacant {
  scope: TeamScope;
  scopeId: string;
  role: TeamRole;
  /** An applicant's job. */
  jobId?: string | null;
}

/** One person on the team of an advert, job or applicant with one role, and where the role is held. */
export interface TeamSeat {
  email: string;
  name: string;
  role: TeamRole;
  via: TeamScope;
  /** On an advert's row: how many of its jobs the person holds the role on alone. */
  jobs?: number;
  /** On an advert's row, for the advert's own people: how many of its jobs name people of their own in the role
   *  (the advert's person does not work there). */
  replacedOn?: number;
  me: boolean;
}

type JobLike = { id: string; hrAdvertId?: number | null; source?: string | null; campaignTitle?: string | null };

const VIA_ORDER: Record<TeamScope, number> = { advert: 0, job: 1, applicant: 2 };
export const TEAM_ROLES: readonly TeamRole[] = ['screener', 'reviewer', 'viewer'];

export function sameEmail(a: string | null | undefined, b: string | null | undefined): boolean {
  return !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();
}

/** The member's name, else the part of the email before the @. */
export function memberName(team: HiringTeam | null, email: string): string {
  const m = team?.members.find((x) => sameEmail(x.email, email));
  return (m?.name || '').trim() || email.split('@')[0];
}

/** Up to two letters for an avatar. */
export function initials(name: string): string {
  const words = name.replace(/\(.*?\)/g, ' ').trim().split(/[\s._-]+/).filter(Boolean);
  if (!words.length) return '?';
  const letters = words.length > 1 ? words[0][0] + words[words.length - 1][0] : words[0].slice(0, 2);
  return letters.toUpperCase();
}

/** A steady colour for a person's avatar (0-5). */
export function avatarHue(email: string): number {
  let h = 0;
  for (const ch of email.toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h % 6;
}

function seat(team: HiringTeam, a: TeamAssignment, via: TeamScope): TeamSeat {
  return { email: a.email, name: memberName(team, a.email), role: a.role, via, me: sameEmail(a.email, team.me.email) };
}

/** One seat per person and role, the widest place it is held in first; screeners, then reviewers, then
 *  viewers. */
function tidy(seats: TeamSeat[]): TeamSeat[] {
  const kept = new Map<string, TeamSeat>();
  for (const s of seats) {
    const key = `${s.role}|${s.email.toLowerCase()}`;
    const had = kept.get(key);
    if (!had || VIA_ORDER[s.via] < VIA_ORDER[had.via]) kept.set(key, s);
  }
  return [...kept.values()].sort(
    (a, b) =>
      TEAM_ROLES.indexOf(a.role) - TEAM_ROLES.indexOf(b.role) ||
      VIA_ORDER[a.via] - VIA_ORDER[b.via] ||
      a.name.localeCompare(b.name),
  );
}

const ADMINS = new WeakMap<HiringTeam, Set<string>>();

/** The admins' emails, lower case: they work everywhere and hold no role, so no seat is ever theirs. */
function adminEmails(team: HiringTeam): Set<string> {
  let admins = ADMINS.get(team);
  if (!admins) {
    admins = new Set(team.members.filter((m) => m.isAdmin || m.builtIn).map((m) => m.email.toLowerCase()));
    ADMINS.set(team, admins);
  }
  return admins;
}

/** The roles held by someone other than an admin. */
function heldRoles(team: HiringTeam): TeamAssignment[] {
  const admins = adminEmails(team);
  return team.assignments.filter((a) => !admins.has(a.email.toLowerCase()));
}

/** The people named on one advert, job or applicant itself. */
function named(team: HiringTeam, scope: TeamScope, scopeId: string): TeamSeat[] {
  return heldRoles(team).filter((a) => a.scope === scope && a.scopeId === scopeId).map((a) => seat(team, a, scope));
}

/** The roles a job or an applicant holds no one in on purpose. */
export function vacantRoles(team: HiringTeam | null, scope: TeamScope, scopeId: string): Set<TeamRole> {
  return new Set((team?.vacant || []).filter((v) => v.scope === scope && v.scopeId === scopeId).map((v) => v.role));
}

/** One level's people, and the roles it holds no one in on purpose. */
interface Level {
  seats: TeamSeat[];
  vacant: Set<TeamRole>;
}

function level(team: HiringTeam, scope: TeamScope, scopeId: string): Level {
  return { seats: named(team, scope, scopeId), vacant: vacantRoles(team, scope, scopeId) };
}

/** Role by role, the people of the nearest level that names anyone in that role or left it vacant (`levels`, nearest
 *  first). */
function nearest(levels: Level[]): TeamSeat[] {
  const out: TeamSeat[] = [];
  for (const role of TEAM_ROLES) {
    const found = levels.find((l) => l.vacant.has(role) || l.seats.some((s) => s.role === role));
    if (found) out.push(...found.seats.filter((s) => s.role === role));
  }
  return out;
}

/** How many of the jobs `jobIds` (of an advert), or of the applicants of the job `jobId`, set their own people in each
 *  role (or no one): there the level above's people in that role do not work. */
export function ownBelow(team: HiringTeam | null, scope: TeamScope, scopeId: string, jobIds: readonly string[] = []): Record<TeamRole, number> {
  const count: Record<TeamRole, number> = { screener: 0, reviewer: 0, viewer: 0 };
  if (!team || scope === 'applicant') return count;
  const ids = new Set(jobIds);
  const below = new Set<string>();
  for (const a of [...heldRoles(team), ...(team.vacant || [])]) {
    const under = scope === 'advert' ? a.scope === 'job' && ids.has(a.scopeId) : a.scope === 'applicant' && a.jobId === scopeId;
    if (under) below.add(`${a.role}|${a.scopeId}`);
  }
  for (const key of below) count[key.split('|')[0] as TeamRole] += 1;
  return count;
}

/** The roles held on the advert itself, and those held on single jobs of it (`jobIds`), counted per person; the
 *  advert's own people say on how many of those jobs a job's own people replace them. */
export function advertSeats(team: HiringTeam | null, advertKey: string, jobIds: readonly string[] = []): TeamSeat[] {
  if (!team) return [];
  const ids = new Set(jobIds);
  const replaced = ownBelow(team, 'advert', advertKey, jobIds);
  const own = named(team, 'advert', advertKey).map((s) => (replaced[s.role] ? { ...s, replacedOn: replaced[s.role] } : s));
  const onJobs = new Map<string, TeamSeat>();
  for (const a of heldRoles(team)) {
    if (a.scope !== 'job' || !ids.has(a.scopeId)) continue;
    const key = `${a.role}|${a.email.toLowerCase()}`;
    const had = onJobs.get(key);
    if (had) had.jobs = (had.jobs || 1) + 1;
    else onJobs.set(key, { ...seat(team, a, 'job'), jobs: 1 });
  }
  return tidy([...own, ...onJobs.values()]);
}

/** The job's team, role by role: the people named on the job where it names anyone in that role (or no one, left
 *  vacant), else its advert's. */
export function jobSeats(team: HiringTeam | null, job: JobLike | null | undefined): TeamSeat[] {
  return job ? jobSeatsIn(team, advertKeyOf(job), job.id) : [];
}

/** The team of the job `jobId` of the advert `advertKey`. */
export function jobSeatsIn(team: HiringTeam | null, advertKey: string, jobId: string): TeamSeat[] {
  if (!team) return [];
  return tidy(nearest([level(team, 'job', jobId), level(team, 'advert', advertKey)]));
}

/** The applicant's team, role by role: the people named on the applicant where they name anyone in that role, else
 *  the job's team. */
export function applicantSeats(team: HiringTeam | null, job: JobLike | null | undefined, applicantId: string): TeamSeat[] {
  if (!team || !job) return [];
  return tidy(nearest([level(team, 'applicant', applicantId), { seats: jobSeats(team, job), vacant: new Set() }]));
}

/** What a job or an applicant follows in a role it names no one in: a job its advert's people, an applicant its job's
 *  team (the team popover shows them as followed, or as replaced). */
export function aboveSeats(team: HiringTeam | null, job: JobLike | null | undefined, scope: 'job' | 'applicant'): TeamSeat[] {
  if (!team || !job) return [];
  return scope === 'job' ? tidy(named(team, 'advert', advertKeyOf(job))) : jobSeats(team, job);
}

/** The roles held on one advert, job or applicant itself (what its team editor changes). */
export function ownSeats(team: HiringTeam | null, scope: TeamScope, scopeId: string): TeamSeat[] {
  if (!team) return [];
  return tidy(named(team, scope, scopeId));
}

/** The roles the person logged in holds on the job (or on one applicant of it). */
export function myRoles(team: HiringTeam | null, job: JobLike | null | undefined, applicantId?: string): Set<TeamRole> {
  const seats = applicantId ? applicantSeats(team, job, applicantId) : jobSeats(team, job);
  return new Set(seats.filter((s) => s.me).map((s) => s.role));
}

/**
 * The roles that limit what the person may do on the applicant, or null when nothing limits it (access by team is
 * off, there is no team to read, or the person is an admin: admins screen and review anywhere).
 */
export function actingRoles(team: HiringTeam | null, job: JobLike | null | undefined, applicantId?: string): Set<TeamRole> | null {
  if (!team?.enforced || team.me.isAdmin) return null;
  return myRoles(team, job, applicantId);
}

/** Whether those roles let the person change anything there: a viewer only reads. */
export function mayEditIn(roles: Set<TeamRole> | null): boolean {
  return !roles || roles.has('screener') || roles.has('reviewer');
}

/** The person logged in is on the team but holds no role anywhere they could see (and is not an admin). */
export function seesNothing(team: HiringTeam | null): boolean {
  return !!team?.enforced && !team.me.isAdmin && !team.assignments.some((a) => sameEmail(a.email, team.me.email));
}
