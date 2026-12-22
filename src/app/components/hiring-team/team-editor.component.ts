import { Component, ElementRef, OnDestroy, computed, effect, inject, input, output, signal, untracked, viewChild, WritableSignal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { TalentDeskApiService } from '../../services/talentdesk-api.service';
import { RecruitmentDataService } from '../../services/recruitment-data.service';
import { ToastService } from '../../services/toast.service';
import { TranslationService } from '../../services/translation.service';
import { errorDetail } from '../../services/http-error';
import { TeamRole, TeamScope, TeamSeat, avatarHue, initials, memberName, ownBelow, ownSeats, sameEmail, vacantRoles, TEAM_ROLES } from '../../utils/team';
import { TEAM_STYLES } from './team-styles';

/** What the popover changes: one advert, job or applicant, what it follows from the level above, and its cell. */
export interface TeamTarget {
  scope: TeamScope;
  scopeId: string;
  title: string;
  subtitle?: string;
  /** An advert's jobs: how many its team covers (said at the top of the popover). */
  jobs?: number;
  /** An advert's job ids: the popover says how many of them name people of their own in each role. */
  jobIds?: string[];
  /** What it follows in a role it names no one in (utils/team aboveSeats): a job its advert's people, an applicant its
   *  job's team; `via` says from where. Empty for an advert. */
  inherited: TeamSeat[];
  /** The Team cell it opens from (the cell's own element, which stays while its people change). */
  anchor: HTMLElement;
}

/** The popover a Team cell's click asks for: that target, or none when it is the one already open (a second click). */
export function toggleTarget(current: TeamTarget | null, next: TeamTarget): TeamTarget | null {
  return current && current.scope === next.scope && current.scopeId === next.scopeId ? null : next;
}

interface ScopeBody {
  scope: TeamScope;
  scopeId: string;
  screeners: string[];
  reviewers: string[];
  viewers: string[];
  vacant: TeamRole[];
}

/** What the status line can put back: the role as it was before a removal or a "Use the advert's". */
interface Undoable {
  role: TeamRole;
  before: string[];
  wasVacant: boolean;
  kind: 'removed' | 'reset';
  /** The person removed. */
  email: string;
  via: TeamScope | null;
}

/** The widest a member's hover text gets. */
const TIP_WIDTH = 240;

/** How the text keys name each role (team.editor.addScreener). */
const KEY: Record<TeamRole, string> = { screener: 'Screener', reviewer: 'Reviewer', viewer: 'Viewer' };

const WIDTH = 352;
/** Room kept between the popover and the screen's edges (scroll bars not counted as screen), and from its cell. */
const EDGE = 16;
const GAP = 10;
/** Marks the cell whose popover is open (team-cell.component.ts lights it up and holds back its hover card). */
const OPEN_MARK = 'data-team-open';

/**
 * The team of one advert, job or applicant, opened from its Team cell (admins only): a popover by the cell. Its top
 * says where the people are assigned and what that covers; the screeners (step 1), the reviewers (step 2) and the
 * viewers (who only read, so no step) each have their own coloured block. A chip's cross removes the person (with an undo), a click on it replaces them, "Add a
 * screener" or "Add a reviewer" picks a member. The nearest level wins, role by role: on a job (or an applicant) a role
 * with no one set here shows the advert's (or the job's) people as followed, and a click on one of them, or "Change for
 * this job", sets people here in their place; once people are set here, the level above's show struck through with
 * "Use the advert's" to follow it again. Each change is saved at once (PUT /team/scope, one at a time, the latest
 * state each time).
 */
@Component({
  selector: 'app-team-editor',
  standalone: true,
  imports: [FormsModule, RouterLink],
  template: `
    @if (target(); as t) {
      @if (pos(); as p) {
        <div #panel class="tp" role="dialog" tabindex="-1" [attr.aria-label]="heading() + ': ' + t.title"
          [class.is-up]="p.up" [style.width.px]="p.width" [style.left.px]="p.left" [style.top.px]="p.up ? null : p.top"
          [style.bottom.px]="p.up ? p.bottom : null" [style.max-height.px]="p.maxHeight" (pointerdown)="onPanelDown($event)"
          data-team-editor>
          <div class="tp-head" [attr.data-scope]="t.scope" data-team-scope>
            <span class="tp-icon" aria-hidden="true">
              @switch (t.scope) {
                @case ('advert') {
                  <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M4 10.5v3a1 1 0 001 1h2.5L13 18V6L7.5 9.5H5a1 1 0 00-1 1zM16.5 9a4 4 0 010 6" /></svg>
                }
                @case ('job') {
                  <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M9 7V5.5A1.5 1.5 0 0110.5 4h3A1.5 1.5 0 0115 5.5V7M4 7h16v11a1 1 0 01-1 1H5a1 1 0 01-1-1V7zm0 5h16" /></svg>
                }
                @default {
                  <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M12 12a4 4 0 100-8 4 4 0 000 8zm-7 8a7 7 0 0114 0" /></svg>
                }
              }
            </span>
            <div class="tp-where">
              <span class="tp-kicker" data-team-scope-title>{{ scopeTitle() }}</span>
              <span class="tp-title" [title]="t.subtitle ? t.title + ' · ' + t.subtitle : t.title">{{ t.title }}</span>
              <span class="tp-covers" data-team-scope-sub>{{ scopeSub() }}</span>
            </div>
            <button type="button" class="tp-close" (click)="close(true)" [attr.aria-label]="tr('team.drawer.close')" [title]="tr('team.drawer.close')">
              <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          <div class="tp-body" (scroll)="hideTip()">
            @for (g of groups(); track g.role) {
              <section class="tp-group" [attr.data-team-group]="g.role" [attr.aria-label]="g.label">
                <div class="tp-group-head">
                  <span class="tp-step" aria-hidden="true">
                    @if (g.step) {
                      {{ g.step }}
                    } @else {
                      <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0zM2.5 12C3.7 7.9 7.5 5 12 5s8.3 2.9 9.5 7c-1.2 4.1-5 7-9.5 7s-8.3-2.9-9.5-7z" /></svg>
                    }
                  </span>
                  <span class="tp-group-title">
                    <span class="tp-role-name">{{ g.label }}</span>
                    <span class="tp-hint">{{ g.hint }}</span>
                  </span>
                </div>

                @if (g.following) {
                  <span class="tp-sublabel" [attr.data-team-from]="g.via">
                    <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 4v8a4 4 0 004 4h8m0 0l-4-4m4 4l-4 4" />
                    </svg>
                    {{ g.aboveLabel }}
                  </span>
                } @else if (g.replaced) {
                  <span class="tp-sublabel" data-team-own-label>{{ ownLabel() }}</span>
                }
                <div class="tp-chips">
                  @for (c of g.chips; track c.email) {
                    <span class="tp-chip" [class.is-from]="c.above" [class.is-open]="isOpen(g.role, c.email)"
                      [class.is-replacing]="isReplacing(g.role, c.email)" [class.is-new]="isNew(c.email)"
                      [attr.data-team-own]="c.above ? null : ''" [attr.data-team-follow]="c.above ? '' : null">
                      <button type="button" class="tp-chip-main" (click)="toggleChip(g.role, c.email, c.above)"
                        [attr.aria-expanded]="isOpen(g.role, c.email)" [attr.aria-label]="chipTip(c.name)"
                        (mouseenter)="showTip($event, chipTip(c.name))" (mouseleave)="hideTip()"
                        (focus)="showTip($event, chipTip(c.name))" (blur)="hideTip()" data-team-chip>
                        <span class="tm-av is-sm" [attr.data-hue]="hue(c.email)">{{ letters(c.name) }}</span>
                        <span class="tp-chip-name">{{ c.name }}</span>
                      </button>
                      @if (isOpen(g.role, c.email)) {
                        <span class="tp-chip-acts" data-team-actions>
                          <button type="button" class="tp-act" (click)="startPick(g.role, c.email, c.above)" data-team-replace>
                            <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.2" d="M16 4l4 4-4 4M20 8H9M8 20l-4-4 4-4M4 16h11" />
                            </svg>
                            {{ tr('team.editor.replaceAct') }}
                          </button>
                          <button type="button" class="tp-act is-danger" (click)="removeChip(g.role, c.email, c.above)" data-team-remove>
                            <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.4" d="M6 18L18 6M6 6l12 12" />
                            </svg>
                            {{ tr('team.editor.removeAct') }}
                          </button>
                        </span>
                      }
                    </span>
                  }
                  @if (g.vacant) {
                    <span class="tp-none" data-team-vacant>{{ g.vacantLabel }}</span>
                  } @else if (!g.chips.length) {
                    <span class="tp-none">{{ tr('team.editor.none') }}</span>
                  }
                  <button type="button" class="tp-add" [class.is-on]="isAdding(g.role)" (click)="startPick(g.role, null)"
                    [attr.data-team-add]="g.role" [attr.data-team-change]="g.following ? '' : null">
                    <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                      <path stroke-linecap="round" stroke-width="2.4" d="M12 5v14M5 12h14" />
                    </svg>
                    {{ g.addLabel }}
                  </button>
                </div>

                @if (picking()?.role === g.role) {
                  <div class="tp-picker" data-team-picker>
                    <div class="tp-picker-top">
                      <span class="tp-picker-head">{{ pickHeading() }}</span>
                      <button type="button" class="tp-cancel" (click)="cancelPick()" data-team-cancel>
                        <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.4" d="M6 18L18 6M6 6l12 12" />
                        </svg>
                        {{ tr('team.editor.cancel') }}
                      </button>
                    </div>
                    <input type="search" class="tp-search" [ngModel]="query()" (ngModelChange)="query.set($event ?? '')"
                      (keydown.enter)="pickFirst($event)" [placeholder]="tr('team.editor.search')"
                      [attr.aria-label]="tr('team.editor.search')" data-team-search />
                    <ul class="tp-options">
                      @for (m of candidates(); track m.email) {
                        <li>
                          <button type="button" class="tp-option" (click)="choose(m.email)" data-team-option>
                            <span class="tm-av" [attr.data-hue]="hue(m.email)">{{ letters(m.name || m.email) }}</span>
                            <span class="tp-who"><span class="tp-name">{{ m.name || m.email }}</span><span class="tp-mail">{{ m.email }}</span></span>
                            @if (m.otherRole) {
                              <span class="tm-role" [attr.data-role]="m.otherRole" data-team-other>{{ m.other }}</span>
                            }
                          </button>
                        </li>
                      } @empty {
                        <li class="tp-empty">{{ tr('team.editor.noOne') }}</li>
                      }
                    </ul>
                    <a routerLink="/local-hiring/team" class="tp-link" (click)="close(false)">{{ tr('team.editor.notMember') }}</a>
                  </div>
                }

                @if (g.replaced) {
                  <div class="tp-replaced">
                    <span class="tp-sublabel" [attr.data-team-replaced]="g.via">{{ g.aboveLabel }}</span>
                    <button type="button" class="tp-reset" (click)="useAbove(g.role)" data-team-reset>
                      <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 14L4 9l5-5M4 9h10.5a5.5 5.5 0 010 11H11" />
                      </svg>
                      {{ g.resetLabel }}
                    </button>
                  </div>
                  <div class="tp-chips">
                    @for (s of g.above; track s.email) {
                      <span class="tp-chip is-replaced" (mouseenter)="showTip($event, replacedTitle(g.via))" (mouseleave)="hideTip()"
                        data-team-replaced-chip>
                        <span class="tm-av is-sm" [attr.data-hue]="hue(s.email)">{{ letters(s.name) }}</span>
                        <span class="tp-chip-name">{{ s.name }}</span>
                      </span>
                    }
                  </div>
                }

                @if (g.below) {
                  <p class="tp-below" data-team-below>
                    <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 16v-4m0-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    {{ g.below }}
                  </p>
                }
              </section>
              @if (g.role === 'screener') {
                <div class="tp-flow" aria-hidden="true">
                  <svg fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.2" d="M12 4v15m0 0l-5.5-5.5M12 19l5.5-5.5" />
                  </svg>
                  <span>{{ tr('team.editor.then') }}</span>
                </div>
              }
            }

            @if (both()) {
              <p class="tp-note">{{ both() }}</p>
            }
          </div>

          <div class="tp-foot">
            <span class="tp-status" [attr.data-state]="status()" aria-live="polite" data-team-status>
              @switch (status()) {
                @case ('saving') {
                  <span class="tp-spin" aria-hidden="true"></span>{{ tr('team.drawer.saving') }}
                }
                @case ('removed') {
                  {{ undoText() }}
                  <button type="button" class="tp-undo" (click)="undo()" data-team-undo>{{ tr('team.editor.undo') }}</button>
                }
                @case ('saved') {
                  <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.4" d="M5 12.5l4.5 4.5L19 7.5" />
                  </svg>
                  {{ tr('team.editor.savedNow') }}
                }
                @default {
                  {{ tr('team.editor.autoSave') }}
                }
              }
            </span>
            <a routerLink="/local-hiring/team" class="tp-link" (click)="close(false)">{{ tr('team.editor.manage') }}</a>
          </div>
        </div>
      }
      @if (tip(); as tip) {
        <div class="tp-tip" role="tooltip" [class.is-below]="tip.below" [style.left.px]="tip.x" [style.top.px]="tip.y" data-team-tip>
          {{ tip.text }}
        </div>
      }
    }
  `,
  styles: [
    TEAM_STYLES,
    `
      .tp {
        position: fixed;
        z-index: 75;
        display: flex;
        flex-direction: column;
        border-radius: 14px;
        border: 1px solid var(--border-card);
        background: var(--bg-card);
        box-shadow: 0 18px 48px rgba(0, 0, 0, 0.45), 0 2px 6px rgba(0, 0, 0, 0.22);
        text-align: start;
        white-space: normal;
        outline: none;
        animation: tp-in 0.16s ease-out;
      }
      .tp.is-up {
        animation-name: tp-in-up;
      }
      :host-context(.light) .tp {
        box-shadow: 0 18px 48px rgba(15, 23, 42, 0.16), 0 2px 6px rgba(15, 23, 42, 0.08);
      }
      @keyframes tp-in {
        from { opacity: 0; transform: translateY(-4px) scale(0.98); }
        to { opacity: 1; transform: none; }
      }
      @keyframes tp-in-up {
        from { opacity: 0; transform: translateY(4px) scale(0.98); }
        to { opacity: 1; transform: none; }
      }

      /* Where the people are assigned: the advert, job or applicant (the works card's colours), and what it covers. */
      .tp-head {
        --sc: 12, 122, 116;
        --sc-ink: var(--td-accent-ink);
        display: flex;
        align-items: flex-start;
        gap: 10px;
        padding: 12px 12px 12px 14px;
        border-bottom: 1px solid var(--border-divider);
      }
      .tp-head[data-scope='job'] {
        --sc: 16, 185, 129;
        --sc-ink: var(--td-ok);
      }
      .tp-head[data-scope='applicant'] {
        --sc: 148, 163, 184;
        --sc-ink: var(--text-secondary);
      }
      :host-context(.light) .tp-head[data-scope='advert'] {
        --sc-ink: var(--td-accent-ink);
      }
      :host-context(.light) .tp-head[data-scope='job'] {
        --sc-ink: var(--td-ok);
      }
      .tp-icon {
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        width: 32px;
        height: 32px;
        border-radius: 9px;
        background: rgba(var(--sc), 0.16);
        color: var(--sc-ink);
      }
      .tp-icon svg {
        width: 16px;
        height: 16px;
      }
      .tp-where {
        display: flex;
        flex: 1 1 auto;
        flex-direction: column;
        min-width: 0;
      }
      .tp-kicker {
        font-size: 10.5px;
        font-weight: 700;
        letter-spacing: 0.05em;
        text-transform: uppercase;
        color: var(--sc-ink);
      }
      .tp-title {
        display: -webkit-box;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 2;
        margin-top: 1px;
        overflow: hidden;
        overflow-wrap: anywhere;
        line-height: 1.35;
        font-size: 13px;
        font-weight: 600;
        color: var(--text-primary);
      }
      .tp-covers {
        margin-top: 2px;
        font-size: 11px;
        line-height: 1.4;
        color: var(--text-muted);
      }
      .tp-close {
        margin-inline-start: auto;
        flex-shrink: 0;
        padding: 5px;
        border-radius: 7px;
        color: var(--text-muted);
        cursor: pointer;
      }
      .tp-close:hover {
        color: var(--text-primary);
        background: var(--bg-hover);
      }
      .tp-body {
        flex: 1 1 auto;
        min-height: 0;
        overflow-y: auto;
        overscroll-behavior: contain;
        scrollbar-width: none;
        padding: 12px;
        display: flex;
        flex-direction: column;
      }
      .tp-body > * {
        flex-shrink: 0;
      }
      .tp-body::-webkit-scrollbar,
      .tp-options::-webkit-scrollbar {
        display: none;
      }

      /* One block a role, in the role's colour (the role pills' amber and sky): step, name, what it does, people. */
      .tp-group {
        --rc: 245, 158, 11;
        --rc-ink: var(--td-warn);
        position: relative;
        overflow: hidden;
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding-block: 10px 12px;
        padding-inline: 15px 12px;
        border-radius: 11px;
        border: 1px solid rgba(var(--rc), 0.26);
        background: rgba(var(--rc), 0.06);
      }
      .tp-group[data-team-group='reviewer'] {
        --rc: 12, 122, 116;
        --rc-ink: var(--td-accent-ink);
      }
      .tp-group[data-team-group='viewer'] {
        --rc: 148, 163, 184;
        --rc-ink: var(--td-line);
        margin-top: 12px;
      }
      :host-context(.light) .tp-group[data-team-group='viewer'] {
        --rc-ink: var(--td-t2);
      }
      :host-context(.light) .tp-group[data-team-group='screener'] {
        --rc-ink: var(--td-warn);
      }
      :host-context(.light) .tp-group[data-team-group='reviewer'] {
        --rc-ink: var(--td-accent-ink);
      }
      :host-context(.light) .tp-group {
        border-color: rgba(var(--rc), 0.34);
        background: rgba(var(--rc), 0.07);
      }
      .tp-group::before {
        content: '';
        position: absolute;
        inset-block: 0;
        inset-inline-start: 0;
        width: 3px;
        background: rgb(var(--rc));
      }
      .tp-group-head {
        display: flex;
        align-items: flex-start;
        gap: 9px;
      }
      .tp-step {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        width: 20px;
        height: 20px;
        border-radius: 999px;
        font-size: 11px;
        font-weight: 700;
        background: rgba(var(--rc), 0.2);
        color: var(--rc-ink);
        box-shadow: inset 0 0 0 1px rgba(var(--rc), 0.45);
      }
      .tp-group-title {
        display: flex;
        flex-direction: column;
        min-width: 0;
      }
      .tp-role-name {
        font-size: 11.5px;
        font-weight: 700;
        line-height: 20px;
        letter-spacing: 0.05em;
        text-transform: uppercase;
        color: var(--rc-ink);
      }
      .tp-hint {
        font-size: 11px;
        line-height: 1.4;
        color: var(--text-secondary);
      }
      .tp-sublabel {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        margin-bottom: -3px;
        font-size: 10px;
        font-weight: 600;
        letter-spacing: 0.05em;
        text-transform: uppercase;
        color: var(--text-muted);
      }
      .tp-sublabel svg {
        width: 11px;
        height: 11px;
      }
      .tp-chips {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px;
      }
      .tp-chip {
        display: inline-flex;
        align-items: center;
        max-width: 100%;
        height: 28px;
        border-radius: 999px;
        border: 1px solid rgba(var(--rc), 0.42);
        background: var(--bg-card);
        transition: border-color 0.15s ease, box-shadow 0.15s ease;
      }
      .tp-chip.is-new {
        animation: tp-chip-in 0.9s ease;
      }
      @keyframes tp-chip-in {
        0% { box-shadow: 0 0 0 0 rgba(var(--rc), 0); transform: scale(0.92); }
        25% { box-shadow: 0 0 0 3px rgba(var(--rc), 0.4); transform: none; }
        100% { box-shadow: 0 0 0 0 rgba(var(--rc), 0); }
      }
      .tp-chip-main {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
        height: 100%;
        padding-inline: 2px 10px;
        border-radius: 999px;
        cursor: pointer;
      }
      .tp-chip-main:hover .tp-chip-name,
      .tp-chip-main:focus-visible .tp-chip-name {
        text-decoration: underline dotted;
        text-underline-offset: 3px;
      }
      .tp-chip-main:focus-visible {
        outline: none;
      }
      .tp-chip:focus-within,
      .tp-chip.is-replacing {
        border-color: rgb(var(--rc));
      }
      .tp-chip.is-replacing {
        box-shadow: 0 0 0 2px rgba(var(--rc), 0.3);
      }
      .tp-chip-name {
        max-width: 112px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-size: 11.5px;
        font-weight: 500;
        color: var(--text-primary);
      }
      /* The level above's people, followed here: a click opens Replace and Remove, for here only. */
      .tp-chip.is-from {
        border-style: dashed;
        border-color: rgba(var(--rc), 0.45);
        background: transparent;
      }
      .tp-chip.is-from:hover,
      .tp-chip.is-from:focus-within {
        border-style: solid;
        border-color: rgb(var(--rc));
        background: rgba(var(--rc), 0.08);
      }
      /* A chip clicked: its Replace and Remove show inside it. */
      .tp-chip.is-open {
        border-style: solid;
        border-color: rgb(var(--rc));
        background: rgba(var(--rc), 0.1);
      }
      .tp-chip.is-open .tp-chip-main {
        padding-inline-end: 6px;
      }
      .tp-chip-acts {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding-inline-end: 3px;
        animation: tp-acts-in 0.14s ease-out;
      }
      @keyframes tp-acts-in {
        from { opacity: 0; }
        to { opacity: 1; }
      }
      .tp-act {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        height: 22px;
        padding-inline: 7px 9px;
        border-radius: 999px;
        font-size: 11px;
        font-weight: 600;
        color: var(--rc-ink);
        background: rgba(var(--rc), 0.16);
        white-space: nowrap;
        cursor: pointer;
        transition: background-color 0.15s ease;
      }
      .tp-act svg {
        width: 12px;
        height: 12px;
      }
      .tp-act:hover,
      .tp-act:focus-visible {
        background: rgba(var(--rc), 0.28);
        outline: none;
      }
      .tp-act.is-danger {
        color: var(--td-bad);
        background: rgba(244, 63, 94, 0.12);
      }
      .tp-act.is-danger:hover,
      .tp-act.is-danger:focus-visible {
        background: rgba(244, 63, 94, 0.24);
      }
      :host-context(.light) .tp-act.is-danger {
        color: var(--td-bad);
      }
      /* The level above's people, replaced here by the people set here. */
      .tp-chip.is-replaced {
        gap: 6px;
        padding-inline: 2px 10px;
        border-style: dashed;
        border-color: var(--border-card);
        background: transparent;
        opacity: 0.62;
        cursor: default;
      }
      .tp-chip.is-replaced .tp-chip-name {
        color: var(--text-muted);
        text-decoration: line-through;
      }
      .tp-replaced {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin-top: 3px;
      }
      .tp-replaced .tp-sublabel {
        margin-bottom: 0;
      }
      .tp-reset {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        flex-shrink: 0;
        padding: 2px 8px;
        border-radius: 999px;
        font-size: 11px;
        font-weight: 600;
        color: var(--rc-ink);
        white-space: nowrap;
        cursor: pointer;
        transition: background-color 0.15s ease;
      }
      .tp-reset svg {
        width: 12px;
        height: 12px;
      }
      :host-context([dir='rtl']) .tp-sublabel svg,
      :host-context([dir='rtl']) .tp-reset svg {
        transform: scaleX(-1);
      }
      .tp-reset:hover,
      .tp-reset:focus-visible {
        background: rgba(var(--rc), 0.14);
        outline: none;
      }
      .tp-below {
        display: flex;
        align-items: flex-start;
        gap: 6px;
        margin: 2px 0 0;
        font-size: 11px;
        line-height: 1.4;
        color: var(--text-secondary);
      }
      .tp-below svg {
        flex-shrink: 0;
        width: 13px;
        height: 13px;
        margin-top: 1px;
        color: var(--rc-ink);
      }
      .tm-av.is-sm {
        width: 22px;
        height: 22px;
        font-size: 9px;
        border-width: 0;
      }
      .tp-none {
        margin-inline-end: 2px;
        font-size: 11.5px;
        color: var(--text-muted);
      }
      .tp-add {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        height: 28px;
        padding-inline: 9px 12px;
        border-radius: 999px;
        border: 1px dashed rgba(var(--rc), 0.6);
        font-size: 11.5px;
        font-weight: 600;
        color: var(--rc-ink);
        cursor: pointer;
        transition: border-color 0.15s ease, background-color 0.15s ease;
      }
      .tp-add:hover,
      .tp-add:focus-visible,
      .tp-add.is-on {
        border-style: solid;
        border-color: rgb(var(--rc));
        background: rgba(var(--rc), 0.14);
        outline: none;
      }
      .tp-picker {
        display: flex;
        flex-direction: column;
        gap: 6px;
        padding: 8px;
        border-radius: 10px;
        border: 1px solid rgba(var(--rc), 0.4);
        background: var(--bg-card);
        animation: tp-in 0.14s ease-out;
      }

      .tp-picker-top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }
      .tp-picker-head {
        min-width: 0;
        padding-inline: 2px;
        font-size: 11px;
        font-weight: 600;
        color: var(--rc-ink);
      }
      .tp-cancel {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        flex-shrink: 0;
        height: 24px;
        padding-inline: 8px 10px;
        border-radius: 999px;
        border: 1px solid var(--border-card);
        font-size: 11px;
        font-weight: 600;
        color: var(--text-secondary);
        white-space: nowrap;
        cursor: pointer;
        transition: background-color 0.15s ease, color 0.15s ease;
      }
      .tp-cancel svg {
        width: 11px;
        height: 11px;
      }
      .tp-cancel:hover,
      .tp-cancel:focus-visible {
        background: var(--bg-hover);
        color: var(--text-primary);
        outline: none;
      }
      /* A member's hover text, as the platform's hover cards look (card, border, shadow, fade). */
      .tp-tip {
        position: fixed;
        z-index: 90;
        max-width: 240px;
        padding: 8px 11px;
        border-radius: 12px;
        border: 1px solid var(--border-card);
        background: var(--bg-card);
        box-shadow: 0 10px 30px rgba(0, 0, 0, 0.35);
        font-size: 11.5px;
        line-height: 1.45;
        color: var(--text-secondary);
        text-align: start;
        white-space: normal;
        pointer-events: none;
        transform: translate(-50%, calc(-100% - 8px));
        animation: tp-tip-in 0.15s ease;
      }
      .tp-tip.is-below {
        transform: translate(-50%, 8px);
      }
      :host-context(.light) .tp-tip {
        box-shadow: 0 10px 30px rgba(15, 23, 42, 0.12);
      }
      @keyframes tp-tip-in {
        from { opacity: 0; }
        to { opacity: 1; }
      }
      .tp-search {
        width: 100%;
        padding: 6px 10px;
        border-radius: 8px;
        border: 1px solid var(--border-card);
        background: var(--bg-card);
        color: var(--text-primary);
        font-size: 12px;
      }
      .tp-search:focus {
        outline: none;
        border-color: rgb(var(--rc));
      }
      .tp-options {
        display: flex;
        flex-direction: column;
        max-height: 176px;
        overflow-y: auto;
        overscroll-behavior: contain;
        scrollbar-width: none;
      }
      .tp-option {
        display: flex;
        align-items: center;
        gap: 8px;
        width: 100%;
        padding: 6px;
        border-radius: 8px;
        text-align: start;
        cursor: pointer;
      }
      .tp-option:hover,
      .tp-option:focus-visible {
        background: var(--bg-hover);
        outline: none;
      }
      .tp-option .tm-role {
        margin-inline-start: auto;
        flex-shrink: 0;
      }
      .tp-who {
        display: flex;
        flex-direction: column;
        min-width: 0;
        line-height: 1.3;
      }
      .tp-name,
      .tp-mail {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .tp-name {
        font-size: 12px;
        font-weight: 500;
        color: var(--text-primary);
      }
      .tp-mail {
        font-size: 10.5px;
        color: var(--text-muted);
      }
      .tp-empty {
        padding: 8px 6px;
        font-size: 11.5px;
        color: var(--text-muted);
      }

      /* Step 1 to step 2: the arrow sits under the step circles. */
      .tp-flow {
        display: flex;
        align-items: center;
        gap: 6px;
        height: 24px;
        padding-inline-start: 20px;
        font-size: 10.5px;
        color: var(--text-muted);
      }
      .tp-flow svg {
        width: 12px;
        height: 12px;
      }
      .tp-note {
        margin-top: 10px;
        padding: 8px 10px;
        border-radius: 8px;
        background: var(--bg-hover);
        font-size: 11px;
        line-height: 1.45;
        color: var(--text-secondary);
      }
      .tp-foot {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 6px 12px;
        padding: 9px 14px;
        border-top: 1px solid var(--border-divider);
      }
      .tp-status {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        min-height: 18px;
        font-size: 11px;
        color: var(--text-muted);
      }
      .tp-status[data-state='saved'] {
        color: var(--td-ok);
      }
      :host-context(.light) .tp-status[data-state='saved'] {
        color: var(--td-ok);
      }
      .tp-spin {
        width: 10px;
        height: 10px;
        border-radius: 999px;
        border: 1.5px solid currentColor;
        border-top-color: transparent;
        animation: tp-spin 0.7s linear infinite;
      }
      @keyframes tp-spin {
        to { transform: rotate(360deg); }
      }
      .tp-undo {
        font-weight: 600;
        color: var(--td-accent-ink);
        cursor: pointer;
      }
      .tp-undo:hover {
        text-decoration: underline;
      }
      .tp-link {
        font-size: 11px;
        font-weight: 500;
        color: var(--td-accent-ink);
      }
      .tp-link:hover {
        text-decoration: underline;
      }
      :host-context(.light) .tp-undo,
      :host-context(.light) .tp-link {
        color: var(--td-accent-ink);
      }
    `,
  ],
})
export class TeamEditorComponent implements OnDestroy {
  private readonly api = inject(TalentDeskApiService);
  private readonly data = inject(RecruitmentDataService);
  private readonly toast = inject(ToastService);
  protected readonly i18n = inject(TranslationService);

  readonly target = input<TeamTarget | null>(null);
  readonly closed = output<void>();

  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');

  /** The people set right here, by role. */
  private readonly lists: Record<TeamRole, WritableSignal<string[]>> = {
    screener: signal<string[]>([]),
    reviewer: signal<string[]>([]),
    viewer: signal<string[]>([]),
  };
  /** The role being added to, and the person a click on their chip replaces. */
  /** The picker: for a role, adding (replace null) or replacing someone set here, or one of the people followed
   *  from the level above (`above`). */
  protected readonly picking = signal<{ role: TeamRole; replace: string | null; above?: boolean } | null>(null);
  protected readonly query = signal('');
  protected readonly pos = signal<{ left: number; top: number; bottom: number; width: number; maxHeight: number; up: boolean } | null>(null);

  // ── Saving: each change at once, one request at a time, the latest state of each target ──
  private readonly pending = new Map<string, ScopeBody>();
  private inFlight = false;
  private readonly saving = signal(false);
  private readonly savedFlash = signal(false);
  protected readonly undoable = signal<Undoable | null>(null);
  /** The roles left with no one here on purpose (a job or an applicant: they do not follow the level above). */
  protected readonly vacant = signal<Set<TeamRole>>(new Set());
  /** The chip clicked: its Replace and Remove show. */
  protected readonly opened = signal<{ role: TeamRole; email: string; above: boolean } | null>(null);
  /** A member's hover text, placed by the chip. */
  protected readonly tip = signal<{ text: string; x: number; y: number; below: boolean } | null>(null);
  private readonly justAdded = signal<string | null>(null);
  private flashTimer: ReturnType<typeof setTimeout> | null = null;
  private undoTimer: ReturnType<typeof setTimeout> | null = null;
  private addedTimer: ReturnType<typeof setTimeout> | null = null;

  private anchor: HTMLElement | null = null;
  private frame = 0;

  constructor() {
    // A new target: its own people as the team holds them, the popover by its cell.
    effect(() => {
      const t = this.target();
      untracked(() => this.open(t));
    });
  }

  protected tr(key: string, params?: Record<string, string>): string {
    return this.i18n.translate(key, params);
  }

  /** The dialog's name for screen readers ("Advert team"). */
  protected readonly heading = computed(() => {
    const scope = this.target()?.scope || 'job';
    return this.tr({ advert: 'team.editor.titleAdvert', job: 'team.editor.titleJob', applicant: 'team.editor.titleApplicant' }[scope]);
  });

  /** Where the people are assigned ("Assigning on this advert"). */
  protected readonly scopeTitle = computed(() => {
    const scope = this.target()?.scope || 'job';
    return this.tr({ advert: 'team.editor.scopeAdvert', job: 'team.editor.scopeJob', applicant: 'team.editor.scopeApplicant' }[scope]);
  });

  /** What that covers: an advert's jobs and their applicants, a job's applicants, one applicant alone. */
  protected readonly scopeSub = computed(() => {
    const t = this.target();
    if (!t) return '';
    if (t.scope === 'job') return this.tr('team.editor.scopeJobSub');
    if (t.scope === 'applicant') return this.tr('team.editor.scopeApplicantSub');
    if (!t.jobs) return this.tr('team.editor.scopeAdvertSubAll');
    if (t.jobs === 1) return this.tr('team.editor.scopeAdvertSubOne');
    return this.tr('team.editor.scopeAdvertSub', { count: this.i18n.translateNumbers(t.jobs) });
  });

  /** Above the people set right here, when people from the advert or job show below them. */
  protected readonly ownLabel = computed(() => {
    const scope = this.target()?.scope || 'job';
    return this.tr({ advert: 'team.editor.thisAdvert', job: 'team.editor.thisJob', applicant: 'team.editor.thisApplicant' }[scope]);
  });

  /** Each role's block: the people set here, and the level above's, followed (no one set here) or replaced. */
  protected readonly groups = computed(() => {
    const t = this.target();
    const scope = t?.scope || 'job';
    const above = t?.inherited || [];
    const below = t ? ownBelow(this.data.hiringTeam(), scope, t.scopeId, t.jobIds) : { screener: 0, reviewer: 0, viewer: 0 };
    return TEAM_ROLES.map((role, i) => {
      const own = this.lists[role]();
      const vacant = !own.length && scope !== 'advert' && this.vacant().has(role);
      const held = above.filter((s) => s.role === role);
      const via: TeamScope | null = held[0]?.via ?? null;
      const following = !own.length && !vacant && held.length > 0;
      const replaced = (own.length > 0 || vacant) && held.length > 0;
      const fromKey = via === 'advert' ? (replaced ? 'team.editor.replacedAdvert' : 'team.editor.fromAdvert') : replaced ? 'team.editor.replacedJob' : 'team.editor.fromJob';
      return {
        role,
        step: role === 'viewer' ? '' : this.i18n.translateNumbers(i + 1),
        label: this.tr(`team.editor.${role}s`),
        hint: this.tr(`team.editor.${role}sHint`),
        addLabel: following
          ? this.tr(scope === 'applicant' ? 'team.editor.changeOnApplicant' : 'team.editor.changeOnJob')
          : this.tr(`team.editor.add${KEY[role]}`),
        own,
        /** The chips to click: the people set here, or the ones followed from the level above. */
        chips: following
          ? held.map((s) => ({ email: s.email, name: s.name, above: true }))
          : own.map((email) => ({ email, name: this.name(email), above: false })),
        above: held,
        via,
        following,
        replaced,
        vacant,
        vacantLabel: this.tr(scope === 'applicant' ? 'team.editor.vacantApplicant' : 'team.editor.vacantJob'),
        aboveLabel: this.tr(fromKey),
        resetLabel: this.tr(via === 'advert' ? 'team.editor.useAdvert' : 'team.editor.useJob'),
        below: this.belowText(scope, role, below[role]),
      };
    });
  });

  /** Over the picker: who is replaced ("Replace Hamad with", "Replace Sara on this job only, with"), or, when a role
   *  that follows the level above gets people here, that they take its place; when adding, the lit button says it. */
  protected readonly pickHeading = computed(() => {
    const p = this.picking();
    const t = this.target();
    if (!p || !t) return '';
    if (p.replace && p.above) {
      return this.tr(t.scope === 'applicant' ? 'team.editor.replaceOnApplicantWith' : 'team.editor.replaceOnJobWith', { name: this.name(p.replace) });
    }
    if (p.replace) return this.tr('team.editor.replaceWith', { name: this.name(p.replace) });
    const g = this.groups().find((x) => x.role === p.role);
    if (!g?.following) return this.tr(`team.editor.pick${KEY[p.role]}`);
    if (t.scope === 'job') return this.tr('team.editor.changeHeadJob');
    return this.tr(g.via === 'advert' ? 'team.editor.changeHeadApplicantAdvert' : 'team.editor.changeHeadApplicantJob');
  });

  /** The members to pick: not holding the role here yet, found by the search; who holds another role is said. */
  protected readonly candidates = computed(() => {
    const p = this.picking();
    const team = this.data.hiringTeam();
    const t = this.target();
    if (!p || !team || !t) return [];
    const holding = (role: TeamRole) => new Set(this.effective(role).map((e) => e.toLowerCase()));
    const taken = holding(p.role);
    const others = TEAM_ROLES.filter((role) => role !== p.role).map((role) => ({ role, people: holding(role) }));
    const words = this.query().trim().toLowerCase().split(/\s+/).filter(Boolean);
    return team.members
      .filter((m) => !m.isAdmin && !m.builtIn) // admins work on every advert, job and applicant already
      .filter((m) => !taken.has(m.email.toLowerCase()))
      .filter((m) => words.every((w) => `${m.name} ${m.email}`.toLowerCase().includes(w)))
      .map((m) => {
        const other = others.find((o) => o.people.has(m.email.toLowerCase()))?.role ?? null;
        return { ...m, otherRole: other, other: other ? this.tr(`team.editor.${other}Here`) : '' };
      });
  });

  /** A person both screener and reviewer here: they never review a verdict they sent (said, not refused). */
  protected readonly both = computed(() => {
    const s = new Set(this.effective('screener').map((e) => e.toLowerCase()));
    const twice = this.effective('reviewer').find((e) => s.has(e.toLowerCase()));
    return twice ? this.tr('team.editor.both', { name: this.name(twice) }) : '';
  });

  /** The status line after a removal ("Hamad removed from this job.") or a "Use the advert's" ("Back to the advert's
   *  people."). */
  protected readonly undoText = computed(() => {
    const u = this.undoable();
    if (!u) return '';
    if (u.kind === 'reset') return this.tr(u.via === 'job' ? 'team.editor.followsJob' : 'team.editor.followsAdvert');
    const scope = this.target()?.scope || 'job';
    const key = { advert: 'team.editor.removedAdvert', job: 'team.editor.removedJob', applicant: 'team.editor.removedApplicant' }[scope];
    return this.tr(key, { name: this.name(u.email) });
  });

  protected readonly status = computed<'saving' | 'removed' | 'saved' | 'idle'>(() => {
    if (this.saving()) return 'saving';
    if (this.undoable()) return 'removed';
    return this.savedFlash() ? 'saved' : 'idle';
  });

  protected name(email: string): string {
    return memberName(this.data.hiringTeam(), email);
  }

  protected hue(email: string): number {
    return avatarHue(email);
  }

  protected letters(name: string): string {
    return initials(name);
  }

  /** Who works in the role here: the people set here, else no one when left vacant, else those followed from the level
   *  above. */
  private effective(role: TeamRole): string[] {
    const own = this.lists[role]();
    if (own.length) return own;
    return this.vacant().has(role) ? [] : this.aboveOf(role);
  }

  /** The emails of the people the level above has in the role (what a job or an applicant follows). */
  private aboveOf(role: TeamRole): string[] {
    return (this.target()?.inherited || []).filter((s) => s.role === role).map((s) => s.email);
  }

  private setVacant(role: TeamRole, on: boolean) {
    this.vacant.update((v) => {
      const next = new Set(v);
      if (on) next.add(role);
      else next.delete(role);
      return next;
    });
  }

  /** A member's hover text: what a click on the chip offers, and where it changes things. */
  protected chipTip(name: string): string {
    const scope = this.target()?.scope || 'job';
    const key = { advert: 'team.editor.chipTipAdvert', job: 'team.editor.chipTipJob', applicant: 'team.editor.chipTipApplicant' }[scope];
    return this.tr(key, { name });
  }

  /** Shows a hover text by the element, centred above it (below it near the top of the screen), inside the screen. */
  protected showTip(event: Event, text: string) {
    const el = event.currentTarget as HTMLElement | null;
    if (!el || !text || this.opened()) return;
    const box = el.getBoundingClientRect();
    const screenW = document.documentElement.clientWidth;
    const half = Math.min(TIP_WIDTH, screenW - 2 * EDGE) / 2;
    const x = Math.max(EDGE + half, Math.min(box.left + box.width / 2, screenW - EDGE - half));
    const below = box.top < 72;
    this.tip.set({ text, x, y: below ? box.bottom : box.top, below });
  }

  protected hideTip() {
    if (this.tip()) this.tip.set(null);
  }

  protected isOpen(role: TeamRole, email: string): boolean {
    const o = this.opened();
    return !!o && o.role === role && sameEmail(o.email, email);
  }

  /** A click on a chip: shows its Replace and Remove (a second click hides them). */
  protected toggleChip(role: TeamRole, email: string, above: boolean) {
    this.hideTip();
    if (this.isOpen(role, email)) {
      this.opened.set(null);
      return;
    }
    this.picking.set(null);
    this.opened.set({ role, email, above });
  }

  /** A press in the popover outside the open chip closes its Replace and Remove. */
  protected onPanelDown(event: PointerEvent) {
    if (!this.opened()) return;
    const el = event.target as Element | null;
    if (!el?.closest('.tp-chip.is-open')) this.opened.set(null);
  }

  protected removeChip(role: TeamRole, email: string, above: boolean) {
    this.opened.set(null);
    if (above) this.removeFollowed(role, email);
    else this.remove(role, email);
  }

  /** The picker's Cancel: nothing changes. */
  protected cancelPick() {
    this.picking.set(null);
    this.query.set('');
    this.panel()?.nativeElement.focus({ preventScroll: true });
  }

  /** Under an advert's (or a job's) role: how many of its jobs (or applicants) name people of their own in it. */
  private belowText(scope: TeamScope, role: TeamRole, count: number): string {
    if (!count || scope === 'applicant') return '';
    const many = count > 1 ? 's' : '';
    const key =
      scope === 'advert'
        ? `team.editor.job${many}Own${KEY[role]}`
        : `team.editor.applicant${many}Own${KEY[role]}`;
    return this.tr(key, { count: this.i18n.translateNumbers(count) });
  }

  protected replacedTitle(via: TeamScope | null): string {
    return this.tr(via === 'job' ? 'team.editor.replacedTitleJob' : 'team.editor.replacedTitleAdvert');
  }

  protected isReplacing(role: TeamRole, email: string): boolean {
    const p = this.picking();
    return !!p && p.role === role && sameEmail(p.replace, email);
  }

  protected isAdding(role: TeamRole): boolean {
    const p = this.picking();
    return !!p && p.role === role && !p.replace;
  }

  protected isNew(email: string): boolean {
    return sameEmail(this.justAdded(), email);
  }

  // ── Changes ──

  /** "Add a screener" or "Change for this job" (replace null), or a click on a chip (replace that person, `above` for
   *  one of the people followed from the level above); the same again closes the picker. */
  protected startPick(role: TeamRole, replace: string | null, above = false) {
    this.opened.set(null);
    this.hideTip();
    const p = this.picking();
    if (p && p.role === role && (p.replace === replace || (!!p.replace && sameEmail(p.replace, replace)))) {
      this.picking.set(null);
      return;
    }
    this.picking.set({ role, replace, above });
    this.query.set('');
    setTimeout(() => {
      const root = this.panel()?.nativeElement;
      root?.querySelector('[data-team-picker]')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      (root?.querySelector('[data-team-search]') as HTMLInputElement | null)?.focus({ preventScroll: true });
    });
  }

  protected pickFirst(event: Event) {
    event.preventDefault();
    const first = this.candidates()[0];
    if (first) this.choose(first.email);
  }

  protected choose(email: string) {
    const p = this.picking();
    if (!p) return;
    const list = this.lists[p.role];
    this.setVacant(p.role, false);
    if (p.replace && p.above) {
      // One of the people followed, replaced here: the others come along, set here too.
      const next = this.aboveOf(p.role).map((e) => (sameEmail(e, p.replace) ? email : e));
      list.set(next.filter((e, i) => next.findIndex((x) => sameEmail(x, e)) === i));
    } else {
      // Adding to a role that follows the level above sets the first person here: they take its place.
      list.update((l) => {
        if (p.replace) return l.map((e) => (sameEmail(e, p.replace) ? email : e));
        return l.some((e) => sameEmail(e, email)) ? l : [...l, email];
      });
    }
    this.picking.set(null);
    this.undoable.set(null);
    this.markAdded(email);
    this.queueSave();
  }

  /** Takes someone set here off the role. The last one on a job or an applicant leaves the role with no one here (it
   *  does not fall back to the level above's people; "Use the advert's" does that). */
  protected remove(role: TeamRole, email: string) {
    const list = this.lists[role];
    const before = list();
    if (!before.some((e) => sameEmail(e, email))) return;
    const wasVacant = this.vacant().has(role);
    const next = before.filter((e) => !sameEmail(e, email));
    list.set(next);
    if (!next.length && this.target()?.scope !== 'advert' && this.aboveOf(role).length) this.setVacant(role, true);
    if (this.isReplacing(role, email)) this.picking.set(null);
    this.offerUndo({ role, before, wasVacant, kind: 'removed', email, via: null });
    this.queueSave();
  }

  /** Takes one of the people followed from the level above off this job (or applicant) only: the others stay, set here;
   *  with no one left, the role is left with no one here. */
  private removeFollowed(role: TeamRole, email: string) {
    const list = this.lists[role];
    const before = list();
    const wasVacant = this.vacant().has(role);
    const next = this.aboveOf(role).filter((e) => !sameEmail(e, email));
    list.set(next);
    if (!next.length) this.setVacant(role, true);
    this.offerUndo({ role, before, wasVacant, kind: 'removed', email, via: null });
    this.queueSave();
  }

  /** "Use the advert's" (or the job's): the people set here in the role go, and it follows the level above again. */
  protected useAbove(role: TeamRole) {
    const list = this.lists[role];
    const before = list();
    const wasVacant = this.vacant().has(role);
    if (!before.length && !wasVacant) return;
    const via = (this.target()?.inherited || []).find((s) => s.role === role)?.via ?? null;
    list.set([]);
    this.setVacant(role, false);
    if (this.picking()?.role === role) this.picking.set(null);
    this.offerUndo({ role, before, wasVacant, kind: 'reset', email: before[0] || '', via });
    this.queueSave();
  }

  private offerUndo(u: Undoable) {
    this.undoable.set(u);
    if (this.undoTimer) clearTimeout(this.undoTimer);
    this.undoTimer = setTimeout(() => this.undoable.set(null), 6000);
  }

  protected undo() {
    const u = this.undoable();
    if (!u) return;
    const list = this.lists[u.role];
    list.set([...u.before]);
    this.setVacant(u.role, u.wasVacant);
    this.undoable.set(null);
    if (u.email) this.markAdded(u.email);
    this.queueSave();
  }

  private markAdded(email: string) {
    this.justAdded.set(email);
    if (this.addedTimer) clearTimeout(this.addedTimer);
    this.addedTimer = setTimeout(() => this.justAdded.set(null), 1000);
  }

  private queueSave() {
    const t = this.target();
    if (!t) return;
    const vacant = [...this.vacant()].filter((role) => !this.lists[role]().length);
    this.pending.set(`${t.scope}|${t.scopeId}`, {
      scope: t.scope,
      scopeId: t.scopeId,
      screeners: [...this.lists.screener()],
      reviewers: [...this.lists.reviewer()],
      viewers: [...this.lists.viewer()],
      vacant,
    });
    if (!this.inFlight) void this.flush();
  }

  private async flush() {
    this.inFlight = true;
    this.saving.set(true);
    this.savedFlash.set(false);
    try {
      while (this.pending.size) {
        const [key, body] = this.pending.entries().next().value as [string, ScopeBody];
        this.pending.delete(key);
        this.data.hiringTeam.set(await firstValueFrom(this.api.setScopeTeam(body)));
      }
      this.savedFlash.set(true);
      if (this.flashTimer) clearTimeout(this.flashTimer);
      this.flashTimer = setTimeout(() => this.savedFlash.set(false), 2200);
    } catch (err) {
      this.pending.clear();
      this.undoable.set(null);
      this.toast.show(errorDetail(err), 'error');
      this.readOwn(this.target()); // back to what the server holds
    } finally {
      this.inFlight = false;
      this.saving.set(false);
    }
  }

  private readOwn(t: TeamTarget | null) {
    if (!t) return;
    const team = this.data.hiringTeam();
    const own = ownSeats(team, t.scope, t.scopeId);
    for (const role of TEAM_ROLES) this.lists[role].set(own.filter((x) => x.role === role).map((x) => x.email));
    this.vacant.set(t.scope === 'advert' ? new Set() : vacantRoles(team, t.scope, t.scopeId));
  }

  // ── Opening, placing and closing ──

  private open(t: TeamTarget | null) {
    this.detach();
    this.picking.set(null);
    this.opened.set(null);
    this.tip.set(null);
    this.query.set('');
    this.undoable.set(null);
    this.savedFlash.set(false);
    if (!t) {
      this.pos.set(null);
      return;
    }
    this.readOwn(t);
    this.anchor = t.anchor;
    this.anchor.setAttribute(OPEN_MARK, '');
    this.place();
    document.addEventListener('pointerdown', this.onPointerDown, true);
    document.addEventListener('keydown', this.onKeyDown, true);
    window.addEventListener('scroll', this.onMove, true);
    window.addEventListener('resize', this.onMove);
    setTimeout(() => this.panel()?.nativeElement.focus({ preventScroll: true }));
  }

  /** Below the cell, or above it when the space below is short; inside the screen; follows the page as it scrolls. */
  private place() {
    const el = this.anchor;
    if (!el || !el.isConnected) {
      this.close(false);
      return;
    }
    const box = el.getBoundingClientRect();
    // The screen the page shows, without its scroll bars.
    const screenW = document.documentElement.clientWidth;
    const screenH = document.documentElement.clientHeight;
    if (box.bottom < 0 || box.top > screenH) {
      this.close(false);
      return;
    }
    const width = Math.min(WIDTH, screenW - 2 * EDGE);
    const rtl = getComputedStyle(el).direction === 'rtl';
    let left = rtl ? box.right - width : box.left;
    left = Math.max(EDGE, Math.min(left, screenW - width - EDGE));
    const below = screenH - box.bottom - GAP - EDGE;
    const above = box.top - GAP - EDGE;
    const up = below < 420 && above > below;
    this.pos.set({
      left,
      top: box.bottom + GAP,
      bottom: screenH - box.top + GAP,
      width,
      maxHeight: Math.max(240, up ? above : below),
      up,
    });
  }

  private readonly onMove = (event: Event) => {
    if (event.type === 'scroll' && event.target instanceof Node && this.panel()?.nativeElement.contains(event.target)) return;
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => this.place());
  };

  private readonly onPointerDown = (event: PointerEvent) => {
    const node = event.target as Node | null;
    if (!node) return;
    if (this.panel()?.nativeElement.contains(node) || this.anchor?.contains(node)) return;
    this.close(false);
  };

  private readonly onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    this.hideTip();
    if (this.opened()) {
      this.opened.set(null);
    } else if (this.picking()) {
      this.picking.set(null);
      this.panel()?.nativeElement.focus({ preventScroll: true });
    } else {
      this.close(true);
    }
    event.stopPropagation();
  };

  protected close(returnFocus: boolean) {
    const anchor = this.anchor;
    this.closed.emit();
    if (returnFocus) (anchor?.querySelector('button') as HTMLElement | null)?.focus({ preventScroll: true });
  }

  private detach() {
    this.anchor?.removeAttribute(OPEN_MARK);
    this.anchor = null;
    cancelAnimationFrame(this.frame);
    document.removeEventListener('pointerdown', this.onPointerDown, true);
    document.removeEventListener('keydown', this.onKeyDown, true);
    window.removeEventListener('scroll', this.onMove, true);
    window.removeEventListener('resize', this.onMove);
  }

  ngOnDestroy() {
    this.detach();
    for (const timer of [this.flashTimer, this.undoTimer, this.addedTimer]) if (timer) clearTimeout(timer);
  }
}
