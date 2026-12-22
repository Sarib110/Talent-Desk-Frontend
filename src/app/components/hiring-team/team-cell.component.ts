import { Component, ElementRef, OnDestroy, computed, inject, input, output, signal } from '@angular/core';
import { TranslationService } from '../../services/translation.service';
import { TEAM_ROLES, TeamRole, TeamScope, TeamSeat, avatarHue, initials } from '../../utils/team';
import { TEAM_STYLES } from './team-styles';

const CARD_WIDTH = 248;

/**
 * The Team cell of the Local Hiring tables (adverts, jobs, applicants) and of the advert and job headers: the
 * people's avatars, a card on hover or focus with the screeners, reviewers and viewers and where each role is held, and for
 * an admin a click that opens the team popover by the cell ("Assign" when no one is on it yet).
 */
@Component({
  selector: 'app-team-cell',
  standalone: true,
  template: `
    <div class="tc" (click)="$event.stopPropagation()">
      @if (people().length) {
        <button type="button" class="tc-stack" [class.is-manage]="canManage()"
          [attr.aria-label]="ariaLabel()" [attr.aria-haspopup]="canManage() ? 'dialog' : null"
          (mouseenter)="show($event)" (mouseleave)="hide()" (focus)="show($event)" (blur)="hide(0)"
          (click)="onClick($event)" data-team-cell>
          @for (p of shown(); track p.email) {
            <span class="tm-av" [attr.data-hue]="p.hue" [class.is-me]="p.me">{{ p.initials }}</span>
          }
          @if (more()) {
            <span class="tm-av tc-more">+{{ i18n.translateNumbers(more()) }}</span>
          }
          @if (canManage()) {
            <svg class="tc-edit" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M15.2 5.2l3.6 3.6M4 20l4.2-.9L19.6 7.7a1.6 1.6 0 000-2.3l-1-1a1.6 1.6 0 00-2.3 0L4.9 15.8 4 20z" />
            </svg>
          }
        </button>
      } @else if (canManage()) {
        <button type="button" class="tc-assign" aria-haspopup="dialog" (click)="onClick($event)" data-team-assign>
          <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M16 19v-1a4 4 0 00-4-4H7a4 4 0 00-4 4v1m6.5-8a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM19 8v6m3-3h-6" />
          </svg>
          {{ i18n.translate('team.cell.assign') }}
        </button>
      } @else {
        <span class="tc-none" data-team-none>{{ i18n.translate('team.cell.none') }}</span>
      }
    </div>

    @if (card(); as c) {
      <div class="tm-card" role="tooltip" [class.is-above]="c.above" [style.top.px]="c.top" [style.left.px]="c.left"
        (mouseenter)="keep()" (mouseleave)="hide()" data-team-card>
        <span class="tm-card-title">{{ title() }}</span>
        @for (g of groups(); track g.role) {
          <div class="tm-card-group">
            <span class="tm-card-label">{{ g.label }}</span>
            @for (s of g.seats; track s.email) {
              <div class="tm-card-row">
                <span class="tm-av" [attr.data-hue]="hue(s.email)" [class.is-me]="s.me">{{ letters(s.name) }}</span>
                <span class="tm-card-name">{{ s.name }}</span>
                @if (s.me) {
                  <span class="tm-you">{{ i18n.translate('team.you') }}</span>
                }
                <span class="tm-card-via">{{ via(s) }}</span>
              </div>
            } @empty {
              <span class="tc-empty">{{ i18n.translate('team.editor.none') }}</span>
            }
          </div>
        }
        <p class="tm-card-hint">{{ hint() }}</p>
      </div>
    }
  `,
  styles: [
    TEAM_STYLES,
    `
      :host {
        display: inline-block;
      }
      /* Its team popover is open (team-editor.component.ts marks the cell). */
      :host([data-team-open]) .tc-stack,
      :host([data-team-open]) .tc-assign {
        background: var(--bg-hover);
        box-shadow: 0 0 0 1.5px color-mix(in srgb, var(--td-accent) 60%, transparent);
      }
      :host([data-team-open]) .tc-edit {
        opacity: 1;
      }
      .tm-card {
        max-height: 300px;
      }
      .tc {
        display: inline-flex;
        align-items: center;
      }
      .tc-stack {
        display: inline-flex;
        align-items: center;
        padding: 2px 4px 2px 2px;
        border-radius: 999px;
        cursor: help;
        background: transparent;
        transition: background-color 0.15s ease;
      }
      .tc-stack.is-manage {
        cursor: pointer;
      }
      .tc-stack:hover,
      .tc-stack:focus-visible {
        background: var(--bg-hover);
        outline: none;
      }
      .tc-stack .tm-av + .tm-av {
        margin-inline-start: -5px;
      }
      .tc-more {
        background: var(--bg-hover);
        color: var(--text-secondary);
      }
      .tc-edit {
        width: 13px;
        height: 13px;
        margin-inline-start: 6px;
        color: var(--text-muted);
        opacity: 0.55;
        transition: opacity 0.15s ease;
      }
      .tc-stack:hover .tc-edit,
      .tc-stack:focus-visible .tc-edit {
        opacity: 1;
      }
      .tc-assign {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 3px 9px;
        border-radius: 999px;
        border: 1px dashed var(--border-card);
        font-size: 11px;
        font-weight: 500;
        color: var(--td-accent-ink);
        cursor: pointer;
        transition: border-color 0.15s ease, background-color 0.15s ease;
      }
      .tc-assign:hover,
      .tc-assign:focus-visible {
        border-color: var(--td-accent-ink);
        background: color-mix(in srgb, var(--td-accent) 8%, transparent);
        outline: none;
      }
      :host-context(.light) .tc-assign {
        color: var(--td-accent-ink);
      }
      .tc-none {
        font-size: 11px;
        color: var(--text-muted);
        white-space: nowrap;
      }
      .tc-empty {
        font-size: 11px;
        color: var(--text-muted);
      }
    `,
  ],
})
export class TeamCellComponent implements OnDestroy {
  protected readonly i18n = inject(TranslationService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly seats = input<TeamSeat[]>([]);
  /** What the cell is the team of: it names the card and says where each role comes from. */
  readonly kind = input<TeamScope>('job');
  readonly canManage = input(false);
  /** An admin's click: the cell's own element, for the team popover to open by (it stays while the people change). */
  readonly manage = output<HTMLElement>();

  /** The people once each (a person can hold both roles), in the seats' order. */
  protected readonly people = computed(() => {
    const seen = new Map<string, { email: string; initials: string; hue: number; me: boolean }>();
    for (const s of this.seats()) {
      const key = s.email.toLowerCase();
      if (!seen.has(key)) seen.set(key, { email: s.email, initials: initials(s.name), hue: avatarHue(s.email), me: s.me });
    }
    return [...seen.values()];
  });
  protected readonly shown = computed(() => this.people().slice(0, 3));
  protected readonly more = computed(() => Math.max(0, this.people().length - 3));

  protected readonly groups = computed(() =>
    TEAM_ROLES.map((role) => ({
      role,
      label: this.i18n.translate(`team.editor.${role}s`),
      seats: this.seats().filter((s) => s.role === role),
    })).filter((g) => g.role !== 'viewer' || g.seats.length),
  );

  protected readonly title = computed(() => {
    const key = { advert: 'team.cell.cardAdvert', job: 'team.cell.cardJob', applicant: 'team.cell.cardApplicant' }[this.kind()];
    return this.i18n.translate(key);
  });

  protected readonly hint = computed(() => {
    const parts = [];
    if (this.kind() === 'advert') parts.push(this.i18n.translate('team.cell.hintAdvertJobs'));
    parts.push(this.i18n.translate(this.canManage() ? 'team.cell.hintManage' : 'team.cell.hintView'));
    return parts.join(' ');
  });

  protected readonly ariaLabel = computed(() => {
    const names = [...new Set(this.seats().map((s) => s.name))].join(', ');
    return `${this.title()}: ${names}`;
  });

  protected readonly card = signal<{ top: number; left: number; above: boolean } | null>(null);
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** Kept open by a click (someone who cannot change the team; a tap on a touch screen): until a click elsewhere,
   *  Escape, or a second click. */
  private pinned = false;
  private trigger: HTMLElement | null = null;
  private frame = 0;
  /** The page scrolls: a kept card follows its cell, a hover card closes. */
  private readonly onScroll = (event: Event) => {
    const target = event.target as Element | null;
    if (target instanceof Element && target.closest('[data-team-card]')) return;
    if (!this.pinned) {
      this.hide(0);
      return;
    }
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => {
      const at = this.trigger ? this.place(this.trigger) : null;
      if (at) this.card.set(at);
      else this.hide(0, true);
    });
  };
  private readonly onPointerDown = (event: PointerEvent) => {
    const node = event.target as Node | null;
    if (!node || this.host.nativeElement.contains(node) || (node instanceof Element && node.closest('[data-team-card]'))) return;
    this.hide(0, true);
  };
  private readonly onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') this.hide(0, true);
  };

  protected hue(email: string): number {
    return avatarHue(email);
  }

  protected letters(name: string): string {
    return initials(name);
  }

  /** Where the role is held, as the cell's own kind sees it. */
  protected via(s: TeamSeat): string {
    const t = (key: string, params?: Record<string, string>) => this.i18n.translate(key, params);
    if (this.kind() === 'advert') {
      if (s.via === 'job') {
        return s.jobs && s.jobs > 1 ? t('team.editor.onJobs', { count: this.i18n.translateNumbers(s.jobs) }) : t('team.editor.onJob');
      }
      // The advert's own person, replaced on the jobs that name people of their own in the role.
      if (s.replacedOn) {
        return s.replacedOn > 1 ? t('team.editor.notOnJobs', { count: this.i18n.translateNumbers(s.replacedOn) }) : t('team.editor.notOnJob');
      }
      return '';
    }
    if (s.via === 'advert') return t('team.editor.fromAdvert');
    if (s.via === 'job') return this.kind() === 'job' ? t('team.editor.thisJob') : t('team.editor.fromJob');
    return t('team.editor.thisApplicant');
  }

  protected onClick(event: MouseEvent) {
    event.stopPropagation();
    if (this.canManage()) {
      this.hide(0, true);
      this.manage.emit(this.host.nativeElement);
      return;
    }
    if (this.card() && this.pinned) {
      this.hide(0, true);
      return;
    }
    if (!this.card()) this.show(event);
    if (!this.card()) return;
    this.pinned = true;
    document.addEventListener('pointerdown', this.onPointerDown, true);
    document.addEventListener('keydown', this.onKeyDown, true);
  }

  protected show(event: Event) {
    const el = event.currentTarget as HTMLElement | null;
    if (!el || this.host.nativeElement.hasAttribute('data-team-open')) return;
    if (this.timer) clearTimeout(this.timer);
    if (this.card()) return;
    const at = this.place(el);
    if (!at) return;
    this.trigger = el;
    this.card.set(at);
    window.addEventListener('scroll', this.onScroll, true);
  }

  /** Below the cell, or above it when the space below is short; null once the cell is off the screen. */
  private place(el: HTMLElement): { top: number; left: number; above: boolean } | null {
    const box = el.getBoundingClientRect();
    if (!el.isConnected || box.bottom < 0 || box.top > window.innerHeight) return null;
    const rtl = getComputedStyle(el).direction === 'rtl';
    let left = rtl ? box.right - CARD_WIDTH : box.left;
    left = Math.max(8, Math.min(left, window.innerWidth - CARD_WIDTH - 8));
    const below = window.innerHeight - box.bottom;
    const above = below < 240 && box.top > below;
    return { top: above ? box.top - 8 : box.bottom + 8, left, above };
  }

  protected keep() {
    if (this.timer) clearTimeout(this.timer);
  }

  /** Closes the card after `delay`; a kept card closes only when `force` says so (a click elsewhere, Escape). */
  protected hide(delay = 140, force = false) {
    if (this.pinned && !force) return;
    if (this.timer) clearTimeout(this.timer);
    const close = () => {
      this.pinned = false;
      this.card.set(null);
      this.unlisten();
    };
    if (delay <= 0) close();
    else this.timer = setTimeout(close, delay);
  }

  private unlisten() {
    cancelAnimationFrame(this.frame);
    window.removeEventListener('scroll', this.onScroll, true);
    document.removeEventListener('pointerdown', this.onPointerDown, true);
    document.removeEventListener('keydown', this.onKeyDown, true);
  }

  ngOnDestroy() {
    if (this.timer) clearTimeout(this.timer);
    this.unlisten();
  }
}
