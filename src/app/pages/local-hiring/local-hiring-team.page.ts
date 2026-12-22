import { Component, OnDestroy, OnInit, computed, effect, inject, signal, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { Crumb, PageCrumbsComponent } from '../../components/page-crumbs/page-crumbs.component';
import { ConfirmDialogComponent } from '../../components/talk/confirm-dialog.component';
import { TEAM_STYLES } from '../../components/hiring-team/team-styles';
import { TalentDeskApiService } from '../../services/talentdesk-api.service';
import { RecruitmentDataService, LocalHiringJobRecord } from '../../services/recruitment-data.service';
import { ToastService } from '../../services/toast.service';
import { TranslationService } from '../../services/translation.service';
import { WorkspaceHeaderService } from '../../services/workspace-header.service';
import { errorDetail } from '../../services/http-error';
import { advertKeyOf } from '../../utils/advert-key';
import { TEAM_ROLES, HiringTeam, TeamMember, TeamRole, TeamScope, avatarHue, initials, sameEmail } from '../../utils/team';
import { AdvertGroup, advertName, groupAdverts, searchWords } from './adverts';
import { LOCAL_HIRING_LIST_STYLES } from './local-hiring.page';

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

/** A role's column: its pill and the people holding it. */
interface RoleColumn {
  key: 'admin' | TeamRole;
  label: string;
  hint: string;
  people: Array<{ email: string; letters: string; hue: number }>;
  more: number;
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
  imports: [CommonModule, FormsModule, RouterLink, TranslatePipe, PageCrumbsComponent, ConfirmDialogComponent],
  templateUrl: './local-hiring-team.page.html',
  styles: [
    LOCAL_HIRING_LIST_STYLES,
    TEAM_STYLES,
    `
      .stat-tile {
        border: 1px solid var(--border-card);
        background: var(--bg-hover);
      }
      .tabs {
        display: inline-flex;
        gap: 4px;
        padding: 3px;
        border-radius: 10px;
        border: 1px solid var(--border-card);
        background: var(--bg-card);
      }
      .tab {
        padding: 6px 12px;
        border-radius: 7px;
        font-size: 12px;
        font-weight: 500;
        color: var(--text-secondary);
        cursor: pointer;
      }
      .tab:hover {
        color: var(--text-primary);
      }
      .tab.is-on {
        background: rgba(13, 126, 204, 0.16);
        color: var(--text-primary);
      }
      .chip {
        padding: 5px 11px;
        border-radius: 999px;
        border: 1px solid var(--border-card);
        background: var(--bg-card);
        font-size: 11.5px;
        font-weight: 500;
        color: var(--text-secondary);
        cursor: pointer;
      }
      .chip.is-on {
        border-color: #0d7ecc;
        color: var(--text-primary);
      }
      .primary-btn {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 8px 14px;
        border-radius: 8px;
        background: #0d7ecc;
        color: #fff;
        font-size: 12px;
        font-weight: 500;
        cursor: pointer;
      }
      .primary-btn:hover {
        background: #0b6cb3;
      }
      .icon-btn {
        padding: 6px;
        border-radius: 6px;
        color: var(--text-muted);
        cursor: pointer;
      }
      .icon-btn:hover {
        color: var(--text-primary);
        background: var(--bg-hover);
      }
      .icon-btn.is-danger:hover {
        color: #fb7185;
        background: rgba(244, 63, 94, 0.1);
      }
      /* Works on: a pill each for the adverts, jobs and applicants; the card of where the member works */
      .works {
        display: inline-flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 5px;
        margin: -2px;
        padding: 2px;
        border-radius: 9px;
        text-align: start;
        cursor: pointer;
      }
      .works:focus-visible {
        outline: 2px solid rgba(13, 126, 204, 0.6);
        outline-offset: 1px;
      }
      .works-pill {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 2px 8px 2px 6px;
        border-radius: 999px;
        border: 1px solid var(--border-card);
        background: var(--bg-hover);
        font-size: 11px;
        font-weight: 500;
        line-height: 16px;
        color: var(--text-secondary);
        white-space: nowrap;
        transition: border-color 0.15s ease, color 0.15s ease;
      }
      .works:hover .works-pill,
      .works[aria-expanded='true'] .works-pill {
        border-color: rgba(13, 126, 204, 0.45);
        color: var(--text-primary);
      }
      .works-pill svg {
        width: 12px;
        height: 12px;
        flex-shrink: 0;
      }
      .works-pill[data-scope='advert'] svg,
      .wk-icon[data-scope='advert'] {
        color: #38a3eb;
      }
      .works-pill[data-scope='job'] svg,
      .wk-icon[data-scope='job'] {
        color: #34d399;
      }
      .works-pill[data-scope='applicant'] svg,
      .wk-icon[data-scope='applicant'] {
        color: var(--text-secondary);
      }
      :host-context(.light) .works-pill[data-scope='advert'] svg,
      :host-context(.light) .wk-icon[data-scope='advert'] {
        color: #0b6cb3;
      }
      :host-context(.light) .works-pill[data-scope='job'] svg,
      :host-context(.light) .wk-icon[data-scope='job'] {
        color: #047857;
      }
      .wk-card {
        width: 340px;
        max-height: 380px;
        gap: 8px;
        padding: 12px;
      }
      .wk-head {
        display: flex;
        align-items: center;
        gap: 9px;
        padding: 0 2px 10px;
        border-bottom: 1px solid var(--border-divider);
      }
      .wk-summary {
        font-size: 11px;
        color: var(--text-muted);
      }
      .wk-tree,
      .wk-children {
        display: flex;
        flex-direction: column;
        gap: 2px;
      }
      .wk-children {
        margin-inline-start: 18px;
        padding-inline-start: 8px;
        border-inline-start: 1px solid var(--border-divider);
      }
      .wk-node {
        display: flex;
        align-items: center;
        gap: 9px;
        padding: 6px;
        border-radius: 9px;
        color: inherit;
        text-decoration: none;
        transition: background-color 0.12s ease;
      }
      .wk-node:hover,
      .wk-node:focus-visible {
        background: var(--bg-hover);
        outline: none;
      }
      .wk-icon {
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        width: 26px;
        height: 26px;
        border-radius: 8px;
      }
      .wk-icon svg {
        width: 14px;
        height: 14px;
      }
      .wk-icon[data-scope='advert'] {
        background: rgba(13, 126, 204, 0.16);
      }
      .wk-icon[data-scope='job'] {
        background: rgba(16, 185, 129, 0.14);
      }
      .wk-icon[data-scope='applicant'] {
        background: rgba(148, 163, 184, 0.16);
      }
      .wk-text {
        display: flex;
        flex: 1 1 auto;
        flex-direction: column;
        min-width: 0;
        line-height: 1.3;
      }
      .wk-label {
        display: -webkit-box;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 2;
        overflow: hidden;
        font-size: 12px;
        font-weight: 500;
        color: var(--text-primary);
        overflow-wrap: anywhere;
      }
      .wk-meta {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 3px 6px;
        margin-top: 2px;
        min-width: 0;
      }
      .wk-sub {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-size: 10.5px;
        color: var(--text-muted);
      }
      .wk-node.is-context .wk-label {
        font-weight: 400;
        color: var(--text-secondary);
      }
      .wk-node.is-context .wk-icon {
        opacity: 0.65;
      }
      .wk-role {
        flex-shrink: 0;
        padding: 0 7px;
        font-size: 10px;
        line-height: 16px;
      }
      .wk-go {
        width: 12px;
        height: 12px;
        flex-shrink: 0;
        color: var(--text-muted);
        opacity: 0.45;
        transition: opacity 0.12s ease, transform 0.12s ease;
      }
      .wk-node:hover .wk-go,
      .wk-node:focus-visible .wk-go {
        opacity: 1;
        transform: translateX(2px);
      }
      :host-context([dir='rtl']) .wk-go {
        transform: scaleX(-1);
      }
      :host-context([dir='rtl']) .wk-node:hover .wk-go,
      :host-context([dir='rtl']) .wk-node:focus-visible .wk-go {
        transform: scaleX(-1) translateX(2px);
      }
      .note-line {
        font-size: 11.5px;
        color: var(--text-muted);
      }

      /* What each role can do: capabilities down the side, a column per role in the role's colour */
      .rm-wrap {
        overflow-x: auto;
        border-radius: 14px;
        border: 1px solid var(--border-card);
        background: var(--bg-card);
      }
      .rm {
        width: 100%;
        min-width: 640px;
        border-collapse: separate;
        border-spacing: 0;
        table-layout: fixed;
      }
      .rm-col-label {
        width: 40%;
      }
      .rm th,
      .rm td {
        border-bottom: 1px solid var(--border-divider);
      }
      .rm tbody tr:last-child > * {
        border-bottom: none;
      }
      .rm [data-role-col='admin'] {
        --rc: 124, 110, 246;
        --rc-ink: #a89cf8;
      }
      .rm [data-role-col='screener'] {
        --rc: 245, 158, 11;
        --rc-ink: #fbbf24;
      }
      .rm [data-role-col='reviewer'] {
        --rc: 56, 189, 248;
        --rc-ink: #38bdf8;
      }
      .rm [data-role-col='viewer'] {
        --rc: 148, 163, 184;
        --rc-ink: #cbd5e1;
      }
      :host-context(.light) .rm [data-role-col='viewer'] {
        --rc-ink: #475569;
      }
      :host-context(.light) .rm [data-role-col='admin'] {
        --rc-ink: #6d28d9;
      }
      :host-context(.light) .rm [data-role-col='screener'] {
        --rc-ink: #b45309;
      }
      :host-context(.light) .rm [data-role-col='reviewer'] {
        --rc-ink: #0369a1;
      }
      .rm-corner,
      .rm-label {
        padding-inline: 20px;
        text-align: start;
        background: rgba(13, 126, 204, 0.06);
        border-inline-end: 1px solid var(--border-divider);
      }
      .rm-corner {
        padding-block: 14px;
        vertical-align: bottom;
        font-size: 11px;
        font-weight: 500;
        color: var(--text-secondary);
      }
      .rm-role {
        padding: 14px 10px 12px;
        vertical-align: top;
        border-top: 2px solid rgb(var(--rc));
        background: rgba(var(--rc), 0.09);
      }
      .rm-role-in {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 9px;
      }
      .rm-people {
        display: inline-flex;
        align-items: center;
        gap: 7px;
        max-width: 100%;
        padding: 3px 9px 3px 4px;
        border-radius: 999px;
        border: 1px solid rgba(var(--rc), 0.28);
        background: rgba(var(--rc), 0.1);
        font-size: 11px;
        font-weight: 500;
        color: var(--text-secondary);
        white-space: nowrap;
        cursor: pointer;
        transition: background-color 0.15s ease, color 0.15s ease;
      }
      .rm-people:hover,
      .rm-people:focus-visible {
        background: rgba(var(--rc), 0.18);
        color: var(--text-primary);
        outline: none;
      }
      .rm-people.is-empty {
        padding-inline-start: 9px;
      }
      .rm-stack {
        display: inline-flex;
        align-items: center;
      }
      .rm-stack .tm-av {
        width: 20px;
        height: 20px;
        font-size: 8.5px;
      }
      .rm-stack .tm-av + .tm-av {
        margin-inline-start: -3px;
      }
      .rm-more {
        background: var(--bg-hover);
        color: var(--text-secondary);
      }
      .rm-go {
        width: 11px;
        height: 11px;
        color: var(--text-muted);
      }
      :host-context([dir='rtl']) .rm-go {
        transform: scaleX(-1);
      }
      .rm-label {
        padding-block: 12px;
        font-size: 12px;
        font-weight: 500;
        color: var(--text-primary);
      }
      .rm-cell {
        padding: 12px 10px;
        text-align: center;
        vertical-align: middle;
        background: rgba(var(--rc), 0.035);
      }
      .rm tbody tr:hover > .rm-cell {
        background: rgba(var(--rc), 0.08);
      }
      .rm tbody tr:hover > .rm-label {
        background: rgba(13, 126, 204, 0.11);
      }
      .rm-check {
        display: inline-block;
        width: 17px;
        height: 17px;
        vertical-align: middle;
        color: var(--rc-ink);
      }
      .rm-none {
        display: inline-block;
        width: 12px;
        height: 2px;
        border-radius: 2px;
        vertical-align: middle;
        background: var(--text-muted);
        opacity: 0.45;
      }
      .rm-text {
        font-size: 11.5px;
        font-weight: 500;
        color: var(--text-secondary);
      }

      /* The member drawer */
      .md-backdrop {
        position: fixed;
        inset: 0;
        z-index: 69;
        background: rgba(2, 6, 23, 0.35);
      }
      :host-context(.light) .md-backdrop {
        background: rgba(15, 23, 42, 0.18);
      }
      .md-drawer {
        position: fixed;
        inset-block: 0;
        inset-inline-end: 0;
        z-index: 70;
        display: flex;
        flex-direction: column;
        width: min(520px, 100vw);
        border-inline-start: 1px solid var(--border-card);
        background: var(--bg-app);
        box-shadow: var(--report-drawer-shadow);
        animation: md-in 0.22s ease;
      }
      :host-context([dir='rtl']) .md-drawer {
        animation-name: md-in-rtl;
      }
      @keyframes md-in {
        from { transform: translateX(100%); }
        to { transform: none; }
      }
      @keyframes md-in-rtl {
        from { transform: translateX(-100%); }
        to { transform: none; }
      }
      .md-head {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 16px 20px;
        border-bottom: 1px solid var(--border-divider);
      }
      .md-body {
        flex: 1 1 auto;
        min-height: 0;
        overflow: auto;
        padding: 18px 20px 24px;
        display: flex;
        flex-direction: column;
        gap: 18px;
      }
      .md-foot {
        display: flex;
        align-items: center;
        justify-content: flex-end;
        gap: 8px;
        padding: 14px 20px;
        border-top: 1px solid var(--border-divider);
      }
      .md-label {
        display: block;
        margin-bottom: 6px;
        font-size: 11.5px;
        font-weight: 500;
        color: var(--text-secondary);
      }
      .md-input {
        width: 100%;
        padding: 8px 11px;
        border-radius: 8px;
        border: 1px solid var(--border-card);
        background: var(--bg-card);
        color: var(--text-primary);
        font-size: 12.5px;
      }
      .md-input:focus {
        outline: none;
        border-color: #0d7ecc;
      }
      .md-input:disabled {
        color: var(--text-muted);
      }
      .md-toggle:disabled {
        cursor: default;
        opacity: 0.75;
      }
      .tm-builtin {
        display: inline-flex;
        align-items: center;
        padding: 0 6px;
        border-radius: 999px;
        font-size: 10px;
        font-weight: 500;
        line-height: 16px;
        border: 1px solid rgba(124, 110, 246, 0.35);
        color: #a89cf8;
        white-space: nowrap;
      }
      :host-context(.light) .tm-builtin {
        color: #6d28d9;
      }
      .md-toggle {
        display: flex;
        align-items: flex-start;
        gap: 12px;
        padding: 12px 14px;
        border-radius: 10px;
        border: 1px solid var(--border-card);
        background: var(--bg-card);
        cursor: pointer;
      }
      .switch {
        position: relative;
        flex-shrink: 0;
        width: 32px;
        height: 18px;
        margin-top: 1px;
        border-radius: 999px;
        background: var(--bg-hover);
        border: 1px solid var(--border-card);
        transition: background-color 0.15s ease;
      }
      .switch::after {
        content: '';
        position: absolute;
        top: 2px;
        inset-inline-start: 2px;
        width: 12px;
        height: 12px;
        border-radius: 999px;
        background: var(--text-muted);
        transition: inset-inline-start 0.15s ease, background-color 0.15s ease;
      }
      .switch.is-on {
        background: #0d7ecc;
        border-color: #0d7ecc;
      }
      .switch.is-on::after {
        inset-inline-start: 16px;
        background: #fff;
      }
      .place-list {
        display: flex;
        flex-direction: column;
        border: 1px solid var(--border-card);
        border-radius: 10px;
        background: var(--bg-card);
        overflow: hidden;
      }
      .place {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 9px 12px;
        border-bottom: 1px solid var(--border-divider);
      }
      .place:last-child {
        border-bottom: none;
      }
      .place-who {
        display: flex;
        flex-direction: column;
        min-width: 0;
        flex: 1 1 auto;
        line-height: 1.3;
      }
      .place-name {
        font-size: 12.5px;
        font-weight: 500;
        color: var(--text-primary);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .place-sub {
        font-size: 11px;
        color: var(--text-muted);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .kind {
        flex-shrink: 0;
        padding: 1px 7px;
        border-radius: 6px;
        font-size: 10px;
        font-weight: 500;
        color: var(--text-secondary);
        background: var(--bg-hover);
      }
      .seg {
        display: inline-flex;
        padding: 2px;
        border-radius: 8px;
        border: 1px solid var(--border-card);
        background: var(--bg-app);
      }
      .seg button {
        padding: 3px 9px;
        border-radius: 6px;
        font-size: 11px;
        font-weight: 500;
        color: var(--text-secondary);
        cursor: pointer;
      }
      .seg button.is-on {
        background: rgba(13, 126, 204, 0.18);
        color: var(--text-primary);
      }
      /* The member drawer in the role colours (the role pills' amber and sky): the toggles, the picker, the rows. */
      .seg button[data-role],
      .picker[data-role],
      .place[data-role] {
        --rc: 245, 158, 11;
        --rc-ink: #fbbf24;
      }
      .seg button[data-role='reviewer'],
      .picker[data-role='reviewer'],
      .place[data-role='reviewer'] {
        --rc: 56, 189, 248;
        --rc-ink: #38bdf8;
      }
      .seg button[data-role='viewer'],
      .picker[data-role='viewer'],
      .place[data-role='viewer'] {
        --rc: 148, 163, 184;
        --rc-ink: #cbd5e1;
      }
      :host-context(.light) .seg button[data-role='viewer'],
      :host-context(.light) .picker[data-role='viewer'],
      :host-context(.light) .place[data-role='viewer'] {
        --rc-ink: #475569;
      }
      :host-context(.light) .seg button[data-role='screener'],
      :host-context(.light) .picker[data-role='screener'],
      :host-context(.light) .place[data-role='screener'] {
        --rc-ink: #b45309;
      }
      :host-context(.light) .seg button[data-role='reviewer'],
      :host-context(.light) .picker[data-role='reviewer'],
      :host-context(.light) .place[data-role='reviewer'] {
        --rc-ink: #0369a1;
      }
      .seg button[data-role] {
        display: inline-flex;
        align-items: center;
        gap: 5px;
      }
      .seg button[data-role]::before {
        content: '';
        width: 6px;
        height: 6px;
        border-radius: 999px;
        background: rgb(var(--rc));
        opacity: 0.5;
      }
      .seg button[data-role].is-on {
        background: rgba(var(--rc), 0.18);
        color: var(--rc-ink);
        box-shadow: inset 0 0 0 1px rgba(var(--rc), 0.42);
      }
      .seg button[data-role].is-on::before {
        opacity: 1;
      }
      .picker[data-role] {
        border-color: rgba(var(--rc), 0.42);
        background: linear-gradient(rgba(var(--rc), 0.05), rgba(var(--rc), 0.05)), var(--bg-card);
        transition: border-color 0.15s ease;
      }
      .picker[data-role] .md-input:focus {
        border-color: rgb(var(--rc));
      }
      .picker[data-role] .option:hover:not(:disabled),
      .picker[data-role] .option:focus-visible {
        background: rgba(var(--rc), 0.1);
      }
      .place[data-role] {
        background: rgba(var(--rc), 0.05);
        box-shadow: inset 3px 0 0 rgb(var(--rc));
      }
      :host-context([dir='rtl']) .place[data-role] {
        box-shadow: inset -3px 0 0 rgb(var(--rc));
      }
      .picker {
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding: 10px;
        border: 1px solid var(--border-card);
        border-radius: 10px;
        background: var(--bg-card);
      }
      .options {
        display: flex;
        flex-direction: column;
        max-height: 280px;
        overflow: auto;
      }
      .option {
        display: flex;
        align-items: center;
        gap: 8px;
        width: 100%;
        padding: 7px 8px;
        border-radius: 8px;
        text-align: start;
        cursor: pointer;
      }
      .option:hover:not(:disabled),
      .option:focus-visible {
        background: var(--bg-hover);
        outline: none;
      }
      .option:disabled {
        cursor: default;
        opacity: 0.6;
      }
      .option.is-job {
        padding-inline-start: 26px;
      }
      .add-line {
        align-self: flex-start;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 6px 11px;
        border-radius: 8px;
        border: 1px dashed var(--border-card);
        font-size: 12px;
        font-weight: 500;
        color: #38a3eb;
        cursor: pointer;
      }
      .add-line:hover {
        border-color: #0d7ecc;
        background: rgba(13, 126, 204, 0.08);
      }
      :host-context(.light) .add-line {
        color: #0b6cb3;
      }
      .ghost-btn {
        padding: 8px 14px;
        border-radius: 8px;
        border: 1px solid var(--border-card);
        background: var(--bg-card);
        font-size: 12px;
        font-weight: 500;
        color: var(--text-primary);
        cursor: pointer;
      }
      .ghost-btn:hover {
        background: var(--bg-hover);
      }
      .primary-btn:disabled {
        opacity: 0.5;
        cursor: not-allowed;
      }
    `,
  ],
})
export class LocalHiringTeamPage implements OnInit, OnDestroy {
  protected readonly i18n = inject(TranslationService);
  protected readonly data = inject(RecruitmentDataService);
  private readonly api = inject(TalentDeskApiService);
  private readonly toast = inject(ToastService);
  private readonly headerService = inject(WorkspaceHeaderService);
  private readonly route = inject(ActivatedRoute);

  protected readonly filters = ['all', 'admin', 'screener', 'reviewer', 'viewer'] as const;
  protected readonly roleKeys = ['admin', 'screener', 'reviewer', 'viewer'] as const;
  protected readonly teamRoles = TEAM_ROLES;

  protected readonly tab = signal<'members' | 'roles'>('members');
  protected readonly query = signal('');
  protected readonly roleFilter = signal<'all' | 'admin' | TeamRole>('all');
  protected readonly draft = signal<MemberDraft | null>(null);
  protected readonly picking = signal(false);
  protected readonly pickRole = signal<TeamRole>('screener');
  protected readonly pickQuery = signal('');
  protected readonly saving = signal(false);
  protected readonly removing = signal<MemberRow | null>(null);
  protected readonly card = signal<{ row: MemberRow; tree: WorkNode[]; top: number; left: number; above: boolean } | null>(null);
  private cardTimer: ReturnType<typeof setTimeout> | null = null;
  /** Kept open by a click (until a click elsewhere, Escape or a scroll), not only while the pointer is over it. */
  private cardPinned = false;
  private cardTrigger: HTMLElement | null = null;

  protected readonly team = computed(() => this.data.hiringTeam());
  protected readonly isAdmin = computed(() => !!this.team()?.me.isAdmin);

  readonly crumbs = computed<Crumb[]>(() => [
    { label: this.i18n.translate('workspace.tabs.localHiring'), link: ['/local-hiring'] },
    { label: this.i18n.translate('team.title') },
  ]);

  private readonly header = effect(() => {
    this.i18n.language();
    untracked(() =>
      this.headerService.setOverride({
        title: this.i18n.translate('team.title'),
        subtitle: this.i18n.translate('team.subtitle'),
        backRoute: '/local-hiring',
      }),
    );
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
    return [number, jobs].filter(Boolean).join(' · ');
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
        sub: [job?.referenceCode, advert ? this.advertLabel(advert, '') : ''].filter(Boolean).join(' · '),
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

  protected readonly tiles = computed(() => {
    const rows = this.rows();
    const team = this.team();
    const adverts = this.adverts();
    const covered = adverts.filter((a) =>
      (team?.assignments || []).some(
        (x) => (x.scope === 'advert' && x.scopeId === a.key) || (x.scope === 'job' && a.jobs.some((j) => j.id === x.scopeId)),
      ),
    ).length;
    return [
      { key: 'members', label: this.tr('team.tiles.members'), value: this.num(rows.length) },
      { key: 'admins', label: this.tr('team.tiles.admins'), value: this.num(rows.filter((r) => r.roles.includes('admin')).length) },
      { key: 'screeners', label: this.tr('team.tiles.screeners'), value: this.num(rows.filter((r) => r.roles.includes('screener')).length) },
      { key: 'reviewers', label: this.tr('team.tiles.reviewers'), value: this.num(rows.filter((r) => r.roles.includes('reviewer')).length) },
      { key: 'viewers', label: this.tr('team.tiles.viewers'), value: this.num(rows.filter((r) => r.roles.includes('viewer')).length) },
      { key: 'covered', label: this.tr('team.tiles.covered'), value: this.tr('team.tiles.coveredOf', { n: this.num(covered), total: this.num(adverts.length) }) },
    ];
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
    return counts.map((c) => c.text).join(' · ');
  }

  protected hue(email: string): number {
    return avatarHue(email);
  }

  protected letters(name: string): string {
    return initials(name);
  }

  protected roleLabel(role: 'admin' | TeamRole): string {
    return this.tr(`team.role.${role}`);
  }

  protected kindLabel(scope: TeamScope): string {
    return this.tr({ advert: 'team.drawer.kindAdvert', job: 'team.drawer.kindJob', applicant: 'team.drawer.kindApplicant' }[scope]);
  }

  protected added(member: TeamMember): string {
    if (!member.addedAt) return '';
    const d = new Date(member.addedAt);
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
        people: holders.slice(0, 4).map((r) => ({ email: r.member.email, letters: initials(r.member.name || r.member.email), hue: avatarHue(r.member.email) })),
        more: Math.max(0, n - 4),
        count: n === 0 ? this.tr('team.matrix.peopleNone') : n === 1 ? this.tr('team.matrix.peopleOne') : this.tr('team.matrix.peopleMany', { count: this.num(n) }),
      };
    });
  });

  /** The people holding a role, in the Members tab. */
  protected showRole(key: 'admin' | TeamRole) {
    this.query.set('');
    this.roleFilter.set(key);
    this.tab.set('members');
  }

  // ── Adding and changing members (admins) ──

  protected openAdd() {
    this.draft.set({ mode: 'add', email: '', name: '', isAdmin: false, places: [] });
    this.picking.set(false);
  }

  protected openEdit(row: MemberRow) {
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
      this.closeDraft();
    } catch (err) {
      this.toast.show(errorDetail(err), 'error');
    } finally {
      this.saving.set(false);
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
