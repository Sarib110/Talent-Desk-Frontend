import { Component, OnDestroy, OnInit, computed, effect, inject, signal, untracked } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { UI } from '../../components/ui';
import { BandActionsDirective } from '../../layout/workspace-header/band-actions.directive';
import { ConfirmDialogComponent } from '../../components/talk/confirm-dialog.component';
import { TEAM_STYLES } from '../../components/hiring-team/team-styles';
import { AuthService } from '../../services/auth.service';
import { TalentDeskApiService } from '../../services/talentdesk-api.service';
import { RecruitmentDataService, LocalHiringJobRecord } from '../../services/recruitment-data.service';
import { ToastService } from '../../services/toast.service';
import { TranslationService } from '../../services/translation.service';
import { WorkspaceHeaderService } from '../../services/workspace-header.service';
import { errorDetail } from '../../services/http-error';
import { advertKeyOf } from '../../utils/advert-key';
import { TEAM_ROLES, HiringTeam, TeamMember, TeamRole, TeamScope, sameEmail } from '../../utils/team';
import { AdvertGroup, advertName, groupAdverts, searchWords } from './adverts';

/** One role a member holds somewhere, named for the page. */
interface Place {
  role: TeamRole;
  scope: TeamScope;
  scopeId: string;
  label: string;
  sub: string;
  /** The job of a job or of an applicant. */
  jobId: string | null;
}

interface MemberRow {
  member: TeamMember;
  me: boolean;
  roles: Array<'admin' | TeamRole>;
  places: Place[];
  /** How many adverts, jobs and applicants, for the Works on pills. */
  counts: Array<{ scope: TeamScope; text: string }>;
  summary: string;
}

/** An advert, job or applicant in the card of where a member works; one with no role holds the others it contains. */
interface WorkNode {
  scope: TeamScope;
  id: string;
  label: string;
  sub: string;
  roles: TeamRole[];
  link: string[];
  children: WorkNode[];
}

/** The member drawer: adding a person, or changing one's name, admin role and roles. */
interface MemberDraft {
  mode: 'add' | 'edit';
  email: string;
  name: string;
  isAdmin: boolean;
  /** An admin by setting: the Admin switch stays on. */
  builtIn?: 'super' | 'settings' | null;
  places: Place[];
}

/** A capability of the grid: what each role gets, a check, a dash or (seeing) a word. */
interface MatrixRow {
  key: string;
  label: string;
  cells: Array<{ kind: 'yes' | 'no' | 'text'; text: string }>;
}

/** A role: its pill, what it does and the people holding it. */
interface RoleColumn {
  key: 'admin' | TeamRole;
  label: string;
  hint: string;
  people: Array<{ email: string; name: string }>;
  count: string;
}

/**
 * Local Hiring › Hiring team: the admins, screeners and reviewers, where each works and what each role can do. An
 * admin adds people, makes them admins and gives them roles on adverts and jobs (single applicants from a job's
 * applicants table); everyone else sees the team as it is.
 */
@Component({
  selector: 'app-local-hiring-team-page',
  standalone: true,
  imports: [...UI, BandActionsDirective, NgTemplateOutlet, FormsModule, RouterLink, TranslatePipe, ConfirmDialogComponent],
  templateUrl: './local-hiring-team.page.html',
  styles: [
    TEAM_STYLES,
    `
      .team { display: grid; grid-template-columns: minmax(0, 1fr); align-items: start; gap: 20px; }
      .td-rows { --cols: minmax(210px, 1.6fr) minmax(130px, 0.9fr) minmax(130px, 1fr) 160px 84px; }
      .note { display: flex; align-items: center; gap: 9px; padding: 10px 16px; font-size: 14px; color: var(--td-t2); }
      .you { margin-inline-start: 8px; font-size: 13px; font-weight: 400; color: var(--td-t2); }
      .roles { display: flex; flex-wrap: wrap; gap: 6px; }
      .works { display: inline-flex; flex-wrap: wrap; gap: 2px 12px; padding: 4px 0; font-size: 14px; color: var(--td-accent-ink); text-align: start; cursor: pointer; }
      .works span { font-weight: 600; }
      .works:hover span { text-decoration: underline; text-underline-offset: 3px; }

      .cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 16px; margin-top: 14px; }
      .card { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; padding: 12px; border-radius: 10px; background: var(--td-sub); }
      .card p { flex: 1; font-size: 14px; line-height: 1.45; color: var(--td-t2); }
      .holders { display: inline-flex; align-items: center; gap: 8px; min-height: 28px; font-size: 13px; color: var(--td-t2); cursor: pointer; }
      .holders:hover:not(:disabled) { color: var(--td-ink); text-decoration: underline; text-underline-offset: 3px; }
      .holders:disabled { cursor: default; }
      .faces { display: inline-flex; }
      .faces app-avatar + app-avatar { margin-inline-start: -7px; }
      .faces app-avatar { box-shadow: 0 0 0 2px var(--td-sub); }
      .rights { margin-top: 18px; overflow-x: auto; }
      .rights table { width: 100%; min-width: 620px; border-collapse: collapse; font-size: 14px; }
      .rights th, .rights td { padding: 10px 12px; border-top: 1px solid var(--td-hair); text-align: start; color: var(--td-ink); }
      .rights thead th { border-top: 0; background: var(--td-sub); font-size: 13px; font-weight: 600; color: var(--td-t2); }
      .rights tbody th { width: 42%; font-weight: 400; }

      /* The panel beside the list; over the page where the list needs the room. */
      .side { display: flex; flex-direction: column; overflow: hidden; }
      .side-back { display: none; }
      .side-head { flex: none; padding: 20px; border-radius: 0; box-shadow: none; }
      .side-name { display: block; font-size: 16px; font-weight: 600; overflow-wrap: anywhere; }
      .side-mail { display: block; font-size: 14px; color: rgba(255, 255, 255, 0.86); overflow-wrap: anywhere; }
      .side-body { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: 18px 20px 4px; }
      .side-foot { flex: none; display: grid; grid-template-columns: 1fr 1fr; gap: 8px; padding: 16px 20px 20px; }
      .line { display: flex; align-items: center; gap: 10px; padding: 14px 0; border-top: 1px solid var(--td-hair); font-size: 14px; color: var(--td-ink); }
      .sign-in { display: grid; gap: 10px; padding: 14px; margin-bottom: 16px; border: 1px solid var(--td-line); border-radius: 10px; background: var(--td-sub); }
      .line b, .option b { display: block; font-weight: 600; overflow-wrap: anywhere; }
      button.line { cursor: pointer; }
      button.line:disabled { cursor: default; }
      .wrap { white-space: normal; overflow: visible; }
      .role { flex: none; width: 122px; height: 38px; }
      .switch { position: relative; flex: none; width: 42px; height: 24px; border-radius: 999px; background: var(--td-t3); transition: background-color 0.15s ease; }
      .switch::after { content: ''; position: absolute; top: 3px; inset-inline-start: 3px; width: 18px; height: 18px; border-radius: 999px; background: #fff; transition: inset-inline-start 0.15s ease; }
      .switch.is-on { background: var(--td-accent-ink); }
      .switch.is-on::after { inset-inline-start: 21px; }
      button.line:disabled .switch { opacity: 0.6; }
      .picker { display: grid; gap: 10px; padding: 14px; border: 1px solid var(--td-line); border-radius: 10px; background: var(--td-sub); }
      .options { max-height: 280px; overflow-y: auto; }
      .option { display: flex; align-items: center; gap: 10px; width: 100%; padding: 8px 10px; border-radius: 8px; font-size: 14px; color: var(--td-ink); text-align: start; cursor: pointer; }
      .option:hover:not(:disabled) { background: var(--bg-hover); }
      .option:disabled { cursor: default; color: var(--td-t2); }
      .option.is-job { padding-inline-start: 26px; }
      @media (min-width: 1200px) {
        .team.has-side { grid-template-columns: minmax(0, 1.82fr) minmax(0, 1fr); }
        .side { position: sticky; top: 20px; max-height: calc(100vh - 40px); }
        .has-side .td-rows { --cols: minmax(190px, 1.5fr) minmax(110px, 0.9fr) minmax(120px, 1fr) 84px; }
        .has-side .wide { display: none; }
      }
      @media (max-width: 1199.98px) {
        .side-back { display: block; position: fixed; inset: 0; z-index: 69; background: rgba(4, 24, 26, 0.5); }
        .side { position: fixed; inset-block: 0; inset-inline-end: 0; z-index: 70; width: min(480px, 100vw); border-radius: 0; }
      }

      /* The card of where a member works */
      .wk-card { width: 360px; max-width: calc(100vw - 24px); max-height: 380px; padding: 14px; font-size: 14px; color: var(--td-ink); }
      .wk-card b { display: block; font-weight: 600; overflow-wrap: anywhere; }
      .wk-head { display: flex; align-items: center; gap: 10px; padding-bottom: 12px; border-bottom: 1px solid var(--td-hair); }
      .wk-tree, .wk-children { display: flex; flex-direction: column; gap: 2px; }
      .wk-children { margin-inline-start: 12px; padding-inline-start: 8px; border-inline-start: 1px solid var(--td-line); }
      .wk-node { display: flex; align-items: center; gap: 8px; padding: 8px; border-radius: 8px; color: inherit; text-decoration: none; }
      .wk-node:hover, .wk-node:focus-visible { background: var(--bg-hover); }
      .wk-node.is-context b { font-weight: 400; color: var(--td-t2); }
    `,
  ],
})
export class LocalHiringTeamPage implements OnInit, OnDestroy {
  protected readonly i18n = inject(TranslationService);
  protected readonly data = inject(RecruitmentDataService);
  private readonly api = inject(TalentDeskApiService);
  private readonly toast = inject(ToastService);
  protected readonly auth = inject(AuthService);
  private readonly headerService = inject(WorkspaceHeaderService);
  private readonly route = inject(ActivatedRoute);

  protected readonly filters = ['all', 'admin', 'screener', 'reviewer', 'viewer'] as const;
  protected readonly roleKeys = ['admin', 'screener', 'reviewer', 'viewer'] as const;
  protected readonly teamRoles = TEAM_ROLES;

  protected readonly showRights = signal(false);
  protected readonly query = signal('');
  protected readonly roleFilter = signal<'all' | 'admin' | TeamRole>('all');
  protected readonly draft = signal<MemberDraft | null>(null);
  protected readonly picking = signal(false);
  protected readonly pickRole = signal<TeamRole>('screener');
  protected readonly pickQuery = signal('');
  protected readonly saving = signal(false);
  /** The link just made for the member in the panel; the server never shows it again. */
  protected readonly signInLink = signal('');
  protected readonly draftMember = computed(() => this.rows().find((r) => sameEmail(r.member.email, this.draft()?.email || ''))?.member);
  protected readonly removing = signal<MemberRow | null>(null);
  protected readonly card = signal<{ row: MemberRow; tree: WorkNode[]; top: number; left: number; above: boolean } | null>(null);
  private cardTimer: ReturnType<typeof setTimeout> | null = null;
  /** Kept open by a click (until a click elsewhere, Escape or a scroll), not only while the pointer is over it. */
  private cardPinned = false;
  private cardTrigger: HTMLElement | null = null;

  protected readonly team = computed(() => this.data.hiringTeam());
  protected readonly isAdmin = computed(() => !!this.team()?.me.isAdmin);

  private readonly header = effect(() => {
    this.i18n.language();
    const override = { title: this.tr('team.title'), subtitle: this.subtitle() };
    untracked(() => this.headerService.setOverride(override));
  });

  async ngOnInit() {
    try {
      this.data.hiringTeam.set(await firstValueFrom(this.api.getHiringTeam()));
    } catch {
      /* the dashboard's copy stays */
    }
    if (this.route.snapshot.queryParamMap.get('add') === '1' && this.isAdmin()) this.openAdd();
  }

  ngOnDestroy() {
    this.headerService.clearOverride();
    if (this.cardTimer) clearTimeout(this.cardTimer);
    this.unlistenCard();
  }

  protected tr(key: string, params?: Record<string, string>): string {
    return this.i18n.translate(key, params);
  }

  protected num(n: number): string {
    return this.i18n.translateNumbers(n);
  }

  // ── Names of adverts, jobs and applicants ──

  private readonly adverts = computed(() => groupAdverts(this.data.localHiringJobs()));
  private readonly advertByKey = computed(() => new Map(this.adverts().map((a) => [a.key, a] as const)));
  private readonly jobById = computed(() => new Map(this.data.localHiringJobs().map((j) => [j.id, j] as const)));

  private jobTitle(job: LocalHiringJobRecord | undefined): string {
    if (!job) return '';
    return (this.i18n.language() === 'ar' ? job.titleAr || job.subtitle : job.subtitle || job.titleAr) || job.referenceCode;
  }

  private advertLabel(advert: AdvertGroup | undefined, key: string): string {
    return advert ? advertName(advert, this.i18n.language()) : key;
  }

  private advertSub(advert: AdvertGroup | undefined): string {
    if (!advert) return '';
    const number = advert.kind === 'hr' ? this.tr('localHiring.adverts.number', { number: String(advert.advertId) }) : '';
    const n = advert.jobs.length;
    const jobs = n === 1 ? this.tr('team.worksOn.job') : this.tr('team.worksOn.jobs', { count: this.num(n) });
    return [number, jobs].filter(Boolean).join(this.comma());
  }

  private place(role: TeamRole, scope: TeamScope, scopeId: string, applicantName = '', jobId: string | null = null): Place {
    if (scope === 'advert') {
      const advert = this.advertByKey().get(scopeId);
      return { role, scope, scopeId, label: this.advertLabel(advert, scopeId), sub: this.advertSub(advert), jobId: null };
    }
    if (scope === 'job') {
      const job = this.jobById().get(scopeId);
      const advert = job ? this.advertByKey().get(advertKeyOf(job)) : undefined;
      return {
        role, scope, scopeId, label: this.jobTitle(job) || scopeId, jobId: scopeId,
        sub: [job?.referenceCode, advert ? this.advertLabel(advert, '') : ''].filter(Boolean).join(this.comma()),
      };
    }
    const job = jobId ? this.jobById().get(jobId) : undefined;
    return { role, scope, scopeId, label: applicantName || scopeId, sub: this.jobTitle(job), jobId };
  }

  // ── The members ──

  protected readonly rows = computed<MemberRow[]>(() => {
    const team = this.team();
    if (!team) return [];
    this.i18n.language();
    return team.members.map((member) => {
      const places = team.assignments
        .filter((a) => sameEmail(a.email, member.email))
        .map((a) => this.place(a.role, a.scope, a.scopeId, a.label || '', a.jobId || null));
      const roles: MemberRow['roles'] = [];
      if (member.isAdmin) roles.push('admin');
      roles.push(...TEAM_ROLES.filter((role) => places.some((p) => p.role === role)));
      const counts = this.counts(places);
      return {
        member, me: sameEmail(member.email, team.me.email), roles, places, counts,
        summary: this.summary(member, counts),
      };
    });
  });

  protected readonly filteredRows = computed(() => {
    const words = searchWords(this.query());
    const role = this.roleFilter();
    return this.rows().filter((r) => {
      if (role !== 'all' && !r.roles.includes(role)) return false;
      const text = `${r.member.name} ${r.member.email}`.toLowerCase();
      return words.every((w) => text.includes(w));
    });
  });

  /** How many people hold a role, for its tab. */
  protected holding(role: 'all' | 'admin' | TeamRole): number {
    const rows = this.rows();
    return role === 'all' ? rows.length : rows.filter((r) => r.roles.includes(role)).length;
  }

  /** The team in a sentence: how many people, and how many of the adverts have someone on them. */
  private readonly subtitle = computed(() => {
    const team = this.team();
    const adverts = this.adverts();
    const covered = adverts.filter((a) =>
      (team?.assignments || []).some(
        (x) => (x.scope === 'advert' && x.scopeId === a.key) || (x.scope === 'job' && a.jobs.some((j) => j.id === x.scopeId)),
      ),
    ).length;
    if (!team) return this.tr('team.subtitle');
    const n = team.members.length;
    const people = n === 1 ? this.tr('team.summary.one') : this.tr('team.summary.many', { n: this.num(n) });
    return adverts.length ? `${people} ${this.tr('team.summary.covered', { n: this.num(covered), total: this.num(adverts.length) })}` : people;
  });

  /** How many adverts, jobs and applicants the member holds a role on. */
  private counts(places: Place[]): MemberRow['counts'] {
    const out: MemberRow['counts'] = [];
    for (const scope of ['advert', 'job', 'applicant'] as TeamScope[]) {
      const n = new Set(places.filter((p) => p.scope === scope).map((p) => p.scopeId)).size;
      if (n) out.push({ scope, text: n === 1 ? this.tr(`team.worksOn.${scope}`) : this.tr(`team.worksOn.${scope}s`, { count: this.num(n) }) });
    }
    return out;
  }

  private summary(member: TeamMember, counts: MemberRow['counts']): string {
    if (member.isAdmin && !counts.length) return this.tr('team.worksOn.all');
    if (!counts.length) return this.tr('team.worksOn.none');
    return counts.map((c) => c.text).join(this.comma());
  }

  protected comma(): string {
    return this.i18n.isRtl() ? '، ' : ', ';
  }

  protected roleLabel(role: 'admin' | TeamRole): string {
    return this.tr(`team.role.${role}`);
  }

  protected kindLabel(scope: TeamScope): string {
    return this.tr({ advert: 'team.drawer.kindAdvert', job: 'team.drawer.kindJob', applicant: 'team.drawer.kindApplicant' }[scope]);
  }

  protected added(member: TeamMember): string {
    return this.day(member.addedAt);
  }

  /** For an admin: whether the member can sign in, and when they last did. */
  protected signInState(member: TeamMember): string {
    if (!member.signIn || this.auth.inPortal) return '';
    if (member.signIn !== 'active') return this.tr(`team.signIn.${member.signIn}`);
    const last = this.day(member.lastSignInAt);
    return last ? this.tr('team.signIn.last', { date: last }) : this.tr('team.signIn.active');
  }

  private day(value: string | null | undefined): string {
    if (!value) return '';
    const d = new Date(value);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleDateString(this.i18n.language() === 'ar' ? 'ar-KW' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  // ── Where a member works: a card on hover or focus, kept open by a click; each place opens its page ──

  protected memberLabel(row: MemberRow): string {
    return row.member.name || row.member.email;
  }

  /** The member's places as adverts holding their jobs, jobs holding their applicants; parents with no role of
   *  the member show only to place what they hold. */
  private workTree(row: MemberRow): WorkNode[] {
    const adverts = new Map<string, WorkNode>();
    const jobs = new Map<string, WorkNode>();
    const loose: WorkNode[] = [];
    const advertNode = (key: string): WorkNode => {
      let node = adverts.get(key);
      if (!node) {
        const advert = this.advertByKey().get(key);
        node = { scope: 'advert', id: key, label: this.advertLabel(advert, key), sub: this.advertSub(advert), roles: [], link: ['/local-hiring', 'advert', key], children: [] };
        adverts.set(key, node);
      }
      return node;
    };
    const jobNode = (jobId: string): WorkNode => {
      let node = jobs.get(jobId);
      if (!node) {
        const job = this.jobById().get(jobId);
        node = { scope: 'job', id: jobId, label: this.jobTitle(job) || jobId, sub: job?.referenceCode || '', roles: [], link: ['/local-hiring', jobId], children: [] };
        jobs.set(jobId, node);
        if (job) advertNode(advertKeyOf(job)).children.push(node);
        else loose.push(node);
      }
      return node;
    };
    const give = (node: WorkNode, role: TeamRole) => {
      if (!node.roles.includes(role)) node.roles = [...node.roles, role].sort((a, b) => TEAM_ROLES.indexOf(a) - TEAM_ROLES.indexOf(b));
    };
    for (const p of row.places) {
      if (p.scope === 'advert') give(advertNode(p.scopeId), p.role);
      else if (p.scope === 'job') give(jobNode(p.scopeId), p.role);
      else {
        const siblings = p.jobId ? jobNode(p.jobId).children : loose;
        let node = siblings.find((n) => n.scope === 'applicant' && n.id === p.scopeId);
        if (!node) {
          const link = p.jobId ? ['/local-hiring', p.jobId, 'applicant', p.scopeId] : [];
          node = { scope: 'applicant', id: p.scopeId, label: p.label, sub: '', roles: [], link, children: [] };
          siblings.push(node);
        }
        give(node, p.role);
      }
    }
    return [...adverts.values(), ...loose];
  }

  protected showCard(event: Event, row: MemberRow) {
    if (!row.places.length) return;
    if (this.cardTimer) clearTimeout(this.cardTimer);
    if (this.card()?.row.member.email === row.member.email) return;
    const el = event.currentTarget as HTMLElement;
    this.cardPinned = false;
    this.cardTrigger = el;
    const at = this.cardPlace(el);
    if (!at) return;
    this.card.set({ row, tree: this.workTree(row), ...at });
    window.addEventListener('scroll', this.followCardOnScroll, true);
    document.addEventListener('pointerdown', this.closeCardOutside, true);
    document.addEventListener('keydown', this.closeCardOnEscape, true);
  }

  /** Below the cell, or above it when the space below is short; null once the cell is off the screen. */
  private cardPlace(el: HTMLElement): { top: number; left: number; above: boolean } | null {
    const box = el.getBoundingClientRect();
    if (!el.isConnected || box.bottom < 0 || box.top > window.innerHeight) return null;
    const width = 340;
    const rtl = getComputedStyle(el).direction === 'rtl';
    let left = rtl ? box.right - width : box.left;
    left = Math.max(8, Math.min(left, window.innerWidth - width - 8));
    const below = window.innerHeight - box.bottom;
    const above = below < 320 && box.top > below;
    return { top: above ? box.top - 6 : box.bottom + 6, left, above };
  }

  /** A click keeps the card open (a second one closes it); from the keyboard it also moves into the card. */
  protected pinCard(event: MouseEvent, row: MemberRow) {
    const open = this.card()?.row.member.email === row.member.email;
    if (open && this.cardPinned) {
      this.closeCard();
      return;
    }
    if (!open) this.showCard(event, row);
    this.cardPinned = true;
    if (event.detail === 0) setTimeout(() => (document.querySelector('[data-works-card] a') as HTMLElement | null)?.focus());
  }

  protected keepCard() {
    if (this.cardTimer) clearTimeout(this.cardTimer);
  }

  protected hideCard(delay = 180) {
    if (this.cardPinned) return;
    if (this.cardTimer) clearTimeout(this.cardTimer);
    this.cardTimer = setTimeout(() => this.closeCard(), delay);
  }

  /** Focus leaving the card (and not back to its cell) closes it. */
  protected cardFocusOut(event: FocusEvent) {
    const next = event.relatedTarget as Node | null;
    if (!next) return;
    if ((event.currentTarget as HTMLElement).contains(next) || this.cardTrigger?.contains(next)) return;
    this.closeCard();
  }

  protected closeCard(returnFocus = false) {
    if (this.cardTimer) clearTimeout(this.cardTimer);
    this.cardPinned = false;
    this.card.set(null);
    this.unlistenCard();
    if (returnFocus) this.cardTrigger?.focus();
  }

  private unlistenCard() {
    cancelAnimationFrame(this.cardFrame);
    window.removeEventListener('scroll', this.followCardOnScroll, true);
    document.removeEventListener('pointerdown', this.closeCardOutside, true);
    document.removeEventListener('keydown', this.closeCardOnEscape, true);
  }

  private cardFrame = 0;

  /** The page scrolls: the card stays by its cell, and closes once the cell is off the screen. */
  private readonly followCardOnScroll = (event: Event) => {
    const target = event.target as Element | null;
    if (target instanceof Element && target.closest('[data-works-card]')) return;
    cancelAnimationFrame(this.cardFrame);
    this.cardFrame = requestAnimationFrame(() => {
      const at = this.cardTrigger ? this.cardPlace(this.cardTrigger) : null;
      if (!at) this.closeCard();
      else this.card.update((c) => (c ? { ...c, ...at } : c));
    });
  };

  private readonly closeCardOutside = (event: PointerEvent) => {
    const node = event.target as Element | null;
    if (!node || node.closest?.('[data-works-card]') || this.cardTrigger?.contains(node)) return;
    this.closeCard();
  };

  private readonly closeCardOnEscape = (event: KeyboardEvent) => {
    if (event.key === 'Escape') this.closeCard(true);
  };

  // ── What each role can do ──

  /** Each role on its own: what it sees, then what it may do on what it sees (several roles add up). */
  protected readonly matrix = computed<MatrixRow[]>(() => {
    const t = (key: string) => this.tr(key);
    const yes = { kind: 'yes' as const, text: t('team.matrix.yes') };
    const no = { kind: 'no' as const, text: t('team.matrix.no') };
    const all = { kind: 'text' as const, text: t('team.matrix.all') };
    const assigned = { kind: 'text' as const, text: t('team.matrix.assigned') };
    const rows: Array<[string, MatrixRow['cells']]> = [
      ['see', [all, assigned, assigned, assigned]],
      ['files', [yes, yes, yes, yes]],
      ['ask', [yes, yes, yes, yes]],
      ['export', [yes, yes, yes, yes]],
      ['comment', [yes, yes, yes, no]],
      ['screen', [yes, yes, no, no]],
      ['review', [yes, no, yes, no]],
      ['sync', [yes, yes, yes, no]],
      ['batches', [yes, yes, yes, no]],
      ['jobs', [yes, no, no, no]],
      ['manage', [yes, no, no, no]],
    ];
    return rows.map(([key, cells]) => ({ key, label: t(`team.matrix.${key}`), cells }));
  });

  protected readonly roleColumns = computed<RoleColumn[]>(() => {
    const rows = this.rows();
    return this.roleKeys.map((key) => {
      const holders = rows.filter((r) => r.roles.includes(key));
      const n = holders.length;
      return {
        key,
        label: this.roleLabel(key),
        hint: this.tr(`team.roleHint.${key}`),
        people: holders.slice(0, 4).map((r) => ({ email: r.member.email, name: this.memberLabel(r) })),
        count: n === 0 ? this.tr('team.matrix.peopleNone') : n === 1 ? this.tr('team.matrix.peopleOne') : this.tr('team.matrix.peopleMany', { count: this.num(n) }),
      };
    });
  });

  /** The people holding a role, in the list. */
  protected showRole(key: 'admin' | TeamRole) {
    this.query.set('');
    this.roleFilter.set(key);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ── Adding and changing members (admins) ──

  protected openAdd() {
    this.draft.set({ mode: 'add', email: '', name: '', isAdmin: false, places: [] });
    this.picking.set(false);
  }

  protected openEdit(row: MemberRow) {
    this.signInLink.set('');
    this.draft.set({
      mode: 'edit', email: row.member.email, name: row.member.name, isAdmin: row.member.isAdmin || !!row.member.builtIn,
      builtIn: row.member.builtIn || null, places: [...row.places],
    });
    this.picking.set(false);
  }

  protected closeDraft() {
    this.draft.set(null);
    this.picking.set(false);
  }

  protected patchDraft(change: Partial<MemberDraft>) {
    this.draft.update((d) => (d ? { ...d, ...change } : d));
  }

  protected setPlaceRole(index: number, role: TeamRole) {
    this.draft.update((d) => {
      if (!d) return d;
      const places = d.places.map((p, i) => (i === index ? { ...p, role } : p));
      return { ...d, places: this.unique(places) };
    });
  }

  protected removePlace(index: number) {
    this.draft.update((d) => (d ? { ...d, places: d.places.filter((_, i) => i !== index) } : d));
  }

  protected addPlace(scope: TeamScope, scopeId: string) {
    const role = this.pickRole();
    this.draft.update((d) => (d ? { ...d, places: this.unique([...d.places, this.place(role, scope, scopeId)]) } : d));
  }

  protected has(scope: TeamScope, scopeId: string): TeamRole | null {
    const p = this.draft()?.places.find((x) => x.scope === scope && x.scopeId === scopeId && x.role === this.pickRole());
    return p ? p.role : null;
  }

  private unique(places: Place[]): Place[] {
    const seen = new Set<string>();
    return places.filter((p) => {
      const key = `${p.role}|${p.scope}|${p.scopeId}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  /** The adverts, with their jobs, the picker finds. */
  protected readonly pickOptions = computed(() => {
    const words = searchWords(this.pickQuery());
    const lang = this.i18n.language();
    const out: Array<{ advert: AdvertGroup; label: string; sub: string; jobs: Array<{ id: string; label: string; sub: string }> }> = [];
    for (const advert of this.adverts()) {
      const label = advertName(advert, lang);
      const own = `${label} ${advert.advertId ?? ''}`.toLowerCase();
      const ownMatch = words.every((w) => own.includes(w));
      const jobs = advert.jobs
        .map((j) => ({ id: j.id, label: this.jobTitle(j), sub: j.referenceCode || '', text: `${own} ${this.jobTitle(j)} ${j.referenceCode} ${j.department || ''}`.toLowerCase() }))
        .filter((j) => ownMatch || words.every((w) => j.text.includes(w)));
      if (ownMatch || jobs.length) out.push({ advert, label, sub: this.advertSub(advert), jobs });
      if (out.length >= 40) break;
    }
    return out;
  });

  protected readonly draftValid = computed(() => {
    const d = this.draft();
    if (!d) return false;
    return d.mode === 'edit' || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.email.trim());
  });

  protected async saveDraft() {
    const d = this.draft();
    if (!d || this.saving() || !this.draftValid()) return;
    this.saving.set(true);
    // An admin works on every advert, job and applicant: they hold no other role.
    const assignments = d.isAdmin ? [] : d.places.map((p) => ({ role: p.role, scope: p.scope, scopeId: p.scopeId }));
    try {
      const team: HiringTeam =
        d.mode === 'add'
          ? await firstValueFrom(this.api.addTeamMember({ email: d.email.trim(), name: d.name.trim(), isAdmin: d.isAdmin, assignments }))
          : await firstValueFrom(this.api.updateTeamMember(d.email, { name: d.name.trim(), isAdmin: d.isAdmin, assignments }));
      this.data.hiringTeam.set(team);
      this.toast.show(this.tr('team.saved'), 'success');
      const added = d.mode === 'add' && !this.auth.inPortal && this.rows().find((r) => sameEmail(r.member.email, d.email.trim()));
      if (added) {
        this.openEdit(added);
        await this.makeLink();
      } else {
        this.closeDraft();
      }
    } catch (err) {
      this.toast.show(errorDetail(err), 'error');
    } finally {
      this.saving.set(false);
    }
  }

  protected async makeLink() {
    const email = this.draft()?.email;
    if (!email) return;
    try {
      const { token } = await firstValueFrom(this.api.createSignInLink(email));
      if (this.draft()?.email === email) this.signInLink.set(`${window.location.origin}/set-password#${token}`);
    } catch (err) {
      this.toast.show(errorDetail(err) || this.tr('auth.error.failed'), 'error');
    }
  }

  protected async copyLink(field: HTMLInputElement) {
    field.select();
    try {
      await navigator.clipboard.writeText(field.value);
      this.toast.show(this.tr('team.signIn.copied'), 'success');
    } catch {
      /* the link stays selected, to copy by hand */
    }
  }

  protected askRemove(row: MemberRow) {
    this.removing.set(row);
  }

  protected removeMessage(): string {
    const row = this.removing();
    return row ? this.tr('team.removeConfirm', { name: row.member.name || row.member.email }) : '';
  }

  protected async confirmRemove() {
    const row = this.removing();
    this.removing.set(null);
    if (!row) return;
    try {
      this.data.hiringTeam.set(await firstValueFrom(this.api.removeTeamMember(row.member.email)));
      this.toast.show(this.tr('team.removed', { name: row.member.name || row.member.email }), 'success');
    } catch (err) {
      this.toast.show(errorDetail(err), 'error');
    }
  }
}
