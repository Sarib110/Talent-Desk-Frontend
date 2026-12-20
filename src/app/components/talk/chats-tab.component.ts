import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import {
  ChatPeriod,
  daysAgo,
  filterChats,
  groupChats,
  latestFirst,
  plainPreview,
} from './talk.chats';
import { TalkConversationSummary } from './talk.models';
import { TalkState } from './talk.state';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { LocalizedDatePipe } from '../../pipes/localized-date.pipe';
import { LocalizedNumberPipe } from '../../pipes/localized-number.pipe';
import { TranslationService } from '../../services/translation.service';
import { TalkIconComponent } from './talk-icon.component';
import { talkAsset } from './talk.assets';

const PERIODS: { value: ChatPeriod; label: string }[] = [
  { value: 'all', label: 'talk.periodAll' },
  { value: 'today', label: 'talk.chatsToday' },
  { value: 'week', label: 'talk.periodWeek' },
  { value: 'month', label: 'talk.periodMonth' },
];

/**
 * The Chats tab, in place of the results under the same header: every conversation about the
 * evaluation (on the history page, about all of them), with how many there are, the questions
 * asked and the last activity, then search and a last-active filter, and the list itself, latest
 * first and grouped by day. Opening a chat goes back to the results with it in the panel, focused
 * where it was asked; New chat starts one there.
 */
@Component({
  selector: 'app-chats-tab',
  standalone: true,
  imports: [TranslatePipe, LocalizedDatePipe, LocalizedNumberPipe, TalkIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'region', '[attr.aria-label]': 'label()' },
  template: `
    <button type="button" class="back" (click)="state.showResults()">
      <app-talk-icon class="back-icon" name="chevron" [size]="12" />
      {{ state.words().back | translate }}
    </button>

    <div class="intro">
      <div>
        <h2 class="heading">{{ 'talk.chats' | translate }}</h2>
        <p class="lead">
          {{ state.words().chatsLead | translate }}
        </p>
      </div>
      <button type="button" class="new" (click)="state.newConversation()">
        <app-talk-icon name="plus" [size]="15" />
        {{ 'talk.newConversation' | translate }}
      </button>
    </div>

    @if (hasChats()) {
      <div class="stats">
        <div class="stat">
          <span class="stat-icon is-blue"><app-talk-icon name="chats" [size]="18" /></span>
          <span class="stat-text">
            <span class="stat-label">{{ 'talk.chats' | translate }}</span>
            <span class="stat-value">{{ state.conversations().length | localizedNumber }}</span>
          </span>
        </div>
        <div class="stat">
          <span class="stat-icon is-amber"><app-talk-icon name="question" [size]="18" /></span>
          <span class="stat-text">
            <span class="stat-label">{{ 'talk.questionsAsked' | translate }}</span>
            <span class="stat-value">{{ questions() | localizedNumber }}</span>
          </span>
        </div>
        @if (latest(); as latest) {
          <div class="stat">
            <span class="stat-icon is-green"><app-talk-icon name="clock" [size]="18" /></span>
            <span class="stat-text">
              <span class="stat-label">{{ 'talk.lastActive' | translate }}</span>
              <span class="stat-value">
                @if (dayKey(latest.updated_at); as key) {
                  {{ key | translate }}
                } @else {
                  <bdo dir="ltr">{{ latest.updated_at | localizedDate: 'yyyy-MM-dd' }}</bdo>
                }
                <bdo class="stat-time" dir="ltr">{{
                  latest.updated_at | localizedDate: 'HH:mm'
                }}</bdo>
              </span>
            </span>
          </div>
        }
      </div>

      <div class="toolbar">
        <label class="search">
          <img [src]="searchIcon" alt="" width="15" height="15" />
          <input
            #box
            type="search"
            dir="auto"
            [placeholder]="'talk.searchChats' | translate"
            [attr.aria-label]="'talk.searchChats' | translate"
            [value]="query()"
            (input)="query.set(box.value)"
          />
        </label>
        <div class="periods" role="group" [attr.aria-label]="'talk.lastActive' | translate">
          @for (option of periods; track option.value) {
            <button
              type="button"
              [attr.aria-pressed]="period() === option.value"
              (click)="period.set(option.value)"
            >
              {{ option.label | translate }}
            </button>
          }
        </div>
      </div>
    }

    @if (state.conversationsStatus() === 'error') {
      <div class="notice" role="alert">
        <p class="notice-title">{{ 'talk.conversationsError' | translate }}</p>
        <button type="button" class="new" (click)="state.loadConversations()">
          {{ 'talk.retry' | translate }}
        </button>
      </div>
    } @else if (state.conversationsStatus() === 'loading' && !hasChats()) {
      <div
        class="table-wrap"
        role="status"
        [attr.aria-label]="'talk.loadingConversations' | translate"
      >
        @for (row of [1, 2, 3, 4]; track row) {
          <div class="skeleton" aria-hidden="true">
            <span class="bar is-title"></span>
            <span class="bar"></span>
          </div>
        }
      </div>
    } @else if (!hasChats()) {
      <div class="notice">
        <span class="notice-icon"><app-talk-icon name="chats" [size]="24" /></span>
        <p class="notice-title">{{ 'talk.noConversations' | translate }}</p>
        <p>
          {{ state.words().noChatsHint | translate }}
        </p>
        <button type="button" class="new" (click)="state.newConversation()">
          <app-talk-icon name="plus" [size]="15" />
          {{ 'talk.newConversation' | translate }}
        </button>
      </div>
    } @else if (!visible().length) {
      <div class="notice" role="status">
        <p class="notice-title">{{ 'talk.noChatsMatch' | translate }}</p>
        <button type="button" class="plain" (click)="clearFilters()">
          {{ 'talk.clearFilters' | translate }}
        </button>
      </div>
    } @else {
      @if (filtering()) {
        <p class="summary" role="status">
          {{
            'talk.chatsShowing'
              | translate
                : {
                    n: (visible().length | localizedNumber) ?? '',
                    total: (state.conversations().length | localizedNumber) ?? '',
                  }
          }}
          <button type="button" class="plain" (click)="clearFilters()">
            {{ 'talk.clearFilters' | translate }}
          </button>
        </p>
      }
      <div class="table-wrap">
        <table class="table">
          <colgroup>
            <col />
            <col class="col-questions" />
            <col class="col-started" />
            <col class="col-active" />
            <col class="col-actions" />
          </colgroup>
          <thead>
            <tr>
              <th scope="col">{{ 'talk.colChat' | translate }}</th>
              <th scope="col" class="center">{{ 'talk.colQuestions' | translate }}</th>
              <th scope="col">{{ 'talk.colStarted' | translate }}</th>
              <th scope="col">{{ 'talk.lastActive' | translate }}</th>
              <th scope="col">
                <span class="sr-only">{{ 'talk.colActions' | translate }}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            @for (group of groups(); track group.label) {
              <tr class="group">
                <th scope="rowgroup" colspan="5">{{ group.label | translate }}</th>
              </tr>
              @for (chat of group.chats; track chat.id) {
                <tr
                  class="row"
                  [class.is-current]="chat.id === state.conversationId()"
                  (click)="open(chat, $event)"
                >
                  <td>
                    <div class="chat-head">
                      <span class="name" dir="auto">{{ name(chat) }}</span>
                      @if (chat.id === state.conversationId()) {
                        <span class="badge">{{ 'talk.current' | translate }}</span>
                      }
                    </div>
                    @if (preview(chat); as text) {
                      <p class="preview" dir="auto">{{ text }}</p>
                    }
                  </td>
                  <td class="center">
                    <span
                      class="count"
                      [title]="
                        'talk.messageCount'
                          | translate: { count: (chat.question_count | localizedNumber) ?? '' }
                      "
                      >{{ chat.question_count | localizedNumber }}</span
                    >
                  </td>
                  <td class="date">
                    <bdo dir="ltr">{{ chat.created_at | localizedDate: 'yyyy-MM-dd' }}</bdo>
                  </td>
                  <td class="date">
                    @if (dayKey(chat.updated_at); as key) {
                      {{ key | translate }}
                    } @else {
                      <bdo dir="ltr">{{ chat.updated_at | localizedDate: 'yyyy-MM-dd' }}</bdo>
                    }
                    <bdo class="time" dir="ltr">{{ chat.updated_at | localizedDate: 'HH:mm' }}</bdo>
                  </td>
                  <td>
                    <!-- The same View and delete buttons as the history page's rows. -->
                    <div class="actions">
                      <button
                        type="button"
                        class="view"
                        [attr.aria-label]="
                          'talk.openChatNamed' | translate: { title: name(chat) }
                        "
                        [disabled]="state.opening() === chat.id"
                        (click)="state.openConversation(chat.id)"
                      >
                        <svg
                          class="view-icon"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          stroke-width="2"
                          aria-hidden="true"
                        >
                          <path
                            stroke-linecap="round"
                            stroke-linejoin="round"
                            d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                          />
                          <path
                            stroke-linecap="round"
                            stroke-linejoin="round"
                            d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
                          />
                        </svg>
                        {{ 'talk.openChat' | translate }}
                      </button>
                      <button
                        type="button"
                        class="remove"
                        [attr.aria-label]="
                          'talk.deleteChatNamed' | translate: { title: name(chat) }
                        "
                        [title]="'talk.deleteConversation' | translate"
                        (click)="state.askDelete(chat.id)"
                      >
                        <img [src]="trashIcon" alt="" />
                      </button>
                    </div>
                  </td>
                </tr>
              }
            }
          </tbody>
        </table>
      </div>
    }
  `,
  styles: [
    `
      :host {
        display: block;
        margin-top: 24px;
      }
      .back {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        height: 28px;
        padding-inline: 6px 12px;
        border-radius: 999px;
        font-size: 13px;
        color: var(--report-text-soft);
        cursor: pointer;
        transition:
          color 0.2s ease,
          background-color 0.2s ease;
      }
      .back:hover {
        color: var(--report-text);
        background: var(--report-hover);
      }
      /* The chevron points to the end of the line; back points to its start. */
      .back-icon {
        transform: scaleX(-1);
      }
      :host-context([dir='rtl']) .back-icon {
        transform: none;
      }
      .intro {
        display: flex;
        flex-wrap: wrap;
        align-items: flex-end;
        justify-content: space-between;
        gap: 16px;
        margin-top: 14px;
      }
      .heading {
        margin: 0;
        font-size: 18px;
        font-weight: 600;
        line-height: 1.4;
        letter-spacing: 0.02em;
        text-transform: uppercase;
        color: var(--report-text);
      }
      .lead {
        max-width: 640px;
        margin: 6px 0 0;
        font-size: 13px;
        line-height: 1.5;
        color: var(--report-text-meta);
      }
      .new {
        display: inline-flex;
        flex: none;
        align-items: center;
        gap: 8px;
        height: 38px;
        padding: 0 18px;
        border-radius: 10px;
        background: var(--report-button);
        font-size: 13px;
        font-weight: 500;
        color: var(--report-button-text);
        cursor: pointer;
        transition: filter 0.2s ease;
      }
      .new:hover {
        filter: brightness(1.2);
      }
      .stats {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
        gap: 16px;
        margin-top: 24px;
      }
      .stat {
        display: flex;
        align-items: center;
        gap: 14px;
        padding: 16px 20px;
        border: 1px solid var(--report-card-border);
        border-radius: 16px;
        background: var(--report-surface);
      }
      .stat-icon {
        display: inline-flex;
        flex: none;
        align-items: center;
        justify-content: center;
        width: 40px;
        height: 40px;
        border-radius: 12px;
      }
      .is-blue {
        background: color-mix(in srgb, var(--report-focus) 14%, transparent);
        color: var(--report-focus);
      }
      .is-amber {
        background: var(--report-clarify-fill);
        color: var(--report-clarify);
      }
      .is-green {
        background: var(--report-approved-fill);
        color: var(--report-approved);
      }
      .stat-text {
        display: flex;
        flex-direction: column;
        gap: 2px;
        min-width: 0;
      }
      .stat-label {
        font-size: 12px;
        color: var(--report-text-meta);
      }
      .stat-value {
        font-size: 18px;
        font-weight: 600;
        color: var(--report-text);
      }
      .stat-time {
        margin-inline-start: 6px;
        font-size: 14px;
        font-weight: 400;
        color: var(--report-text-soft);
      }
      /* A thin edge keeps the white fields visible on the light theme's toolbar. */
      .search,
      .periods {
        box-shadow: inset 0 0 0 1px var(--talk-input-border);
      }
      .toolbar {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 10px;
        margin-top: 24px;
        padding: 10px;
        border-radius: 16px;
        background: var(--report-bar);
      }
      .search {
        display: flex;
        flex: 1 1 260px;
        align-items: center;
        gap: 10px;
        height: 38px;
        padding: 0 14px;
        border-radius: 10px;
        background: var(--report-search);
        cursor: text;
      }
      .search img {
        flex: none;
        filter: var(--report-icon-filter);
      }
      .search input {
        flex: 1;
        min-width: 0;
        height: 100%;
        background: transparent;
        outline: none;
        font-size: 13px;
        color: var(--report-text);
      }
      .search input::placeholder {
        color: var(--report-text-soft);
      }
      .periods {
        display: inline-flex;
        flex-wrap: wrap;
        gap: 2px;
        padding: 3px;
        border-radius: 10px;
        background: var(--report-search);
      }
      .periods button {
        height: 32px;
        padding: 0 12px;
        border-radius: 8px;
        font-size: 12px;
        white-space: nowrap;
        color: var(--report-text-soft);
        cursor: pointer;
        transition:
          color 0.2s ease,
          background-color 0.2s ease;
      }
      .periods button:hover {
        color: var(--report-text);
      }
      .periods button[aria-pressed='true'] {
        background: var(--talk-bubble);
        font-weight: 500;
        color: var(--report-text);
      }
      .summary {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 12px;
        margin: 16px 0 0;
        font-size: 12px;
        color: var(--report-text-meta);
      }
      .plain {
        font-size: 12px;
        color: var(--talk-chip-text);
        cursor: pointer;
      }
      .plain:hover {
        text-decoration: underline;
      }
      .table-wrap {
        margin-top: 16px;
        overflow-x: auto;
        border: 1px solid var(--report-table-border);
        border-radius: 20px;
      }
      .table {
        width: 100%;
        min-width: 760px;
        table-layout: fixed;
        border-collapse: separate;
        border-spacing: 0;
        background: var(--report-head) top / 100% 52px no-repeat;
      }
      .col-questions {
        width: 120px;
      }
      .col-started {
        width: 140px;
      }
      .col-active {
        width: 160px;
      }
      .col-actions {
        width: 140px;
      }
      thead th {
        height: 52px;
        padding: 0 16px;
        border-bottom: 1px solid var(--report-head-border);
        font-size: 13px;
        font-weight: 500;
        letter-spacing: 0.02em;
        text-align: start;
        text-transform: uppercase;
        white-space: nowrap;
        color: var(--report-head-text);
      }
      th:first-child,
      td:first-child {
        padding-inline-start: 24px;
      }
      th:last-child,
      td:last-child {
        padding-inline-end: 20px;
      }
      .center {
        text-align: center;
      }
      thead .center {
        text-align: center;
      }
      td {
        padding: 16px;
        border-top: 1px solid var(--report-divider);
        vertical-align: top;
        font-size: 13px;
        line-height: 1.5;
        color: var(--report-text-body);
        transition: background-color 0.2s ease;
      }
      tbody tr:first-child td,
      .group + .row td {
        border-top: 0;
      }
      .group th {
        padding: 16px 16px 6px 24px;
        font-size: 11px;
        font-weight: 600;
        letter-spacing: 0.06em;
        text-align: start;
        text-transform: uppercase;
        color: var(--report-text-meta);
      }
      .row + .group th {
        border-top: 1px solid var(--report-divider);
      }
      .row {
        cursor: pointer;
      }
      .row:hover td {
        background: var(--report-hover);
      }
      .row.is-current td {
        background: color-mix(in srgb, var(--report-focus) 7%, transparent);
      }
      .row.is-current td:first-child {
        box-shadow: inset 3px 0 0 var(--report-focus);
      }
      :host-context([dir='rtl']) .row.is-current td:first-child {
        box-shadow: inset -3px 0 0 var(--report-focus);
      }
      .chat-head {
        display: flex;
        align-items: center;
        gap: 8px;
        min-width: 0;
      }
      /* A chat's name shows in full, as every table's values do (client, 2026-11-02). */
      .name {
        min-width: 0;
        font-size: 14px;
        font-weight: 600;
        overflow-wrap: anywhere;
        color: var(--report-text);
      }
      .badge {
        flex: none;
        padding: 1px 8px;
        border-radius: 999px;
        background: var(--talk-chip);
        font-size: 10px;
        font-weight: 600;
        color: var(--talk-chip-text);
      }
      .preview {
        display: -webkit-box;
        margin: 4px 0 0;
        overflow: hidden;
        font-size: 12px;
        line-height: 1.55;
        color: var(--report-text-soft);
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 2;
      }
      .count {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-width: 28px;
        height: 24px;
        padding: 0 8px;
        border-radius: 999px;
        background: color-mix(in srgb, var(--report-focus) 16%, transparent);
        font-size: 12px;
        font-weight: 600;
        color: var(--report-focus);
      }
      .date {
        white-space: nowrap;
      }
      .time {
        display: block;
        margin-top: 2px;
        font-size: 11px;
        color: var(--report-text-meta);
      }
      /* As on the history page: a gradient View button and a red bin. */
      .actions {
        display: flex;
        align-items: center;
        justify-content: flex-end;
        gap: 12px;
      }
      .view {
        display: inline-flex;
        flex: none;
        align-items: center;
        gap: 8px;
        height: 24px;
        padding: 0 10px;
        border: 1px solid rgba(255, 255, 255, 0.05);
        border-radius: 5px;
        background: var(--table-view-gradient);
        box-shadow: 0 1px 2px rgba(0, 0, 0, 0.05);
        font-size: 11px;
        font-weight: 500;
        white-space: nowrap;
        color: rgba(255, 255, 255, 0.9);
        cursor: pointer;
        transition: opacity 0.2s ease;
      }
      .view:hover:not(:disabled) {
        opacity: 0.8;
      }
      .view:disabled {
        opacity: 0.4;
        cursor: progress;
      }
      .view-icon {
        width: 14px;
        height: 14px;
      }
      .remove {
        display: inline-flex;
        flex: none;
        align-items: center;
        padding: 4px;
        border-radius: 5px;
        cursor: pointer;
        transition: background-color 0.2s ease;
      }
      .remove:hover {
        background: rgba(255, 82, 85, 0.1);
      }
      .notice {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 10px;
        margin-top: 24px;
        padding: 48px 16px;
        border: 1px dashed var(--report-table-border);
        border-radius: 20px;
        font-size: 13px;
        line-height: 1.5;
        text-align: center;
        color: var(--report-text-soft);
      }
      .notice p {
        max-width: 460px;
        margin: 0;
      }
      .notice .new {
        margin-top: 6px;
      }
      .notice-icon {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 52px;
        height: 52px;
        border-radius: 16px;
        background: var(--talk-chip);
        color: var(--talk-chip-text);
      }
      .notice-title {
        font-size: 15px;
        font-weight: 600;
        color: var(--report-text);
      }
      .skeleton {
        display: flex;
        flex-direction: column;
        gap: 10px;
        padding: 20px 24px;
      }
      .skeleton + .skeleton {
        border-top: 1px solid var(--report-divider);
      }
      .bar {
        width: 70%;
        height: 10px;
        border-radius: 999px;
        background: var(--report-hover);
        animation: skeleton 1.4s ease-in-out infinite;
      }
      .bar.is-title {
        width: 35%;
        height: 12px;
      }
      @keyframes skeleton {
        50% {
          opacity: 0.4;
        }
      }
      button:focus-visible,
      select:focus-visible,
      .search:focus-within {
        outline: 2px solid var(--report-focus);
        outline-offset: 2px;
      }
      @media (prefers-reduced-motion: reduce) {
        .bar {
          animation: none;
        }
      }
    `,
  ],
})
export class ChatsTabComponent {
  protected readonly state = inject(TalkState);
  private readonly translationService = inject(TranslationService);

  protected readonly periods = PERIODS;
  protected readonly searchIcon = talkAsset('search.svg');
  protected readonly trashIcon = talkAsset('trash.svg');
  protected readonly label = computed(() =>
    this.translationService.translate('talk.chats'),
  );

  protected readonly query = signal('');
  protected readonly period = signal<ChatPeriod>('all');

  protected readonly hasChats = computed(() => this.state.conversations().length > 0);
  protected readonly filtering = computed(() => !!this.query().trim() || this.period() !== 'all');
  protected readonly questions = computed(() =>
    this.state.conversations().reduce((sum, chat) => sum + (chat.question_count || 0), 0),
  );
  protected readonly latest = computed(() => latestFirst(this.state.conversations())[0] ?? null);
  protected readonly visible = computed(() =>
    filterChats(this.state.conversations(), this.query(), this.period()),
  );
  /** Latest first, by day. */
  protected readonly groups = computed(() => groupChats(this.visible()));

  protected name(chat: TalkConversationSummary): string {
    return chat.title || this.translationService.translate('talk.untitledConversation');
  }

  protected preview(chat: TalkConversationSummary): string {
    return plainPreview(chat.preview ?? '');
  }

  /** "Today" or "Yesterday" for the last two days; the date otherwise. */
  protected dayKey(iso: string): string | null {
    const days = daysAgo(iso);
    return days === 0
      ? 'talk.chatsToday'
      : days === 1
        ? 'talk.chatsYesterday'
        : null;
  }

  /** A click anywhere on a row opens the chat, but not a click on its buttons or a text drag. */
  protected open(chat: TalkConversationSummary, event: MouseEvent): void {
    const target = event.target as Element | null;
    if (target?.closest('button') || document.getSelection()?.toString()) return;
    this.state.openConversation(chat.id);
  }

  protected clearFilters(): void {
    this.query.set('');
    this.period.set('all');
  }
}
