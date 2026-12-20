import {
  ChangeDetectionStrategy,
  Component,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { TalkTargetRef, targetId } from './talk.models';
import { TalkState } from './talk.state';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TalkIconComponent } from './talk-icon.component';
import { ChangeEditorComponent } from './change-editor.component';
import { EditActionsComponent } from './edit-actions.component';

/** Texts longer than this are collapsed in the card until "Show all". */
const LONG_TEXT = 600;

/**
 * A suggested edit in the chat, the one place it is shown and acted on: its status, the
 * explanation, each change (with Previous / Next through several, which scroll the page to the
 * text) with its include and reword controls, and Apply / Discard / Undo.
 */
@Component({
  selector: 'app-proposal-card',
  standalone: true,
  imports: [TranslatePipe, TalkIconComponent, ChangeEditorComponent, EditActionsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[attr.data-status]': 'tone()',
  },
  template: `
    @if (proposal(); as p) {
      <div class="head">
        <span class="title">
          <app-talk-icon name="edit" [size]="14" />
          {{ 'talk.suggestedEdit' | translate }}
        </span>
        <span class="pill">{{ statusLabel().key | translate: statusLabel().params }}</span>
      </div>
      @if (p.explanation) {
        <p class="explanation" dir="auto">{{ p.explanation }}</p>
      }

      @if (change(); as change) {
        @if (p.changes.length > 1) {
          <div class="walk">
            <button
              type="button"
              class="step"
              [disabled]="p.index === 0"
              [attr.aria-label]="'talk.previousChange' | translate"
              (click)="go(-1)"
            >
              <app-talk-icon class="back" name="chevron" [size]="14" />
            </button>
            <span class="position">
              {{
                'talk.changeOf'
                  | translate: { n: '' + (p.index + 1), total: '' + p.changes.length }
              }}
            </span>
            <button
              type="button"
              class="step"
              [disabled]="p.index === p.changes.length - 1"
              [attr.aria-label]="'talk.nextChange' | translate"
              (click)="go(1)"
            >
              <app-talk-icon class="flip-rtl" name="chevron" [size]="14" />
            </button>
          </div>
        }
        <button
          type="button"
          class="label"
          [title]="'talk.showOnPage' | translate"
          (click)="reveal(change.target)"
        >
          <bdi>{{ change.label }}</bdi>
        </button>
        <div class="diff" [class.is-clamped]="long() && !expanded() && !editing()">
          <app-change-editor [proposalId]="p.id" [index]="p.index" />
        </div>
        @if (long() && !editing()) {
          <button
            type="button"
            class="show-all"
            [attr.aria-expanded]="expanded()"
            (click)="expanded.set(!expanded())"
          >
            {{ (expanded() ? 'talk.showLess' : 'talk.showAll') | translate }}
          </button>
        }
      }
      <app-edit-actions class="actions" [proposalId]="p.id" />
    }
  `,
  styles: [
    `
      :host {
        --tone: var(--report-clarify);
        display: block;
        margin-top: 4px;
        padding: 12px 14px 14px;
        border: 1px solid color-mix(in srgb, var(--tone) 45%, transparent);
        border-radius: 16px;
        background: color-mix(in srgb, var(--tone) 6%, var(--talk-bg));
        font-size: 13px;
        color: var(--talk-reply-text);
        scroll-margin: 16px;
      }
      :host([data-status='applied']),
      :host([data-status='partially_applied']) {
        --tone: var(--report-approved);
      }
      :host([data-status='discarded']),
      :host([data-status='undone']) {
        --tone: var(--report-text-meta);
      }
      :host([data-status='failed']) {
        --tone: var(--report-rejected);
      }
      .head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }
      .title {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-weight: 600;
        color: var(--report-text);
      }
      .pill {
        padding: 2px 9px;
        border-radius: 999px;
        background: color-mix(in srgb, var(--tone) 16%, transparent);
        font-size: 11px;
        font-weight: 500;
        color: var(--tone);
      }
      .explanation {
        margin: 8px 0 0;
        font-size: 12px;
        line-height: 1.5;
        color: var(--report-text-soft);
      }
      .walk {
        display: flex;
        align-items: center;
        gap: 6px;
        margin-top: 10px;
        font-size: 12px;
        color: var(--report-text-soft);
      }
      .step {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 24px;
        height: 24px;
        border: 1px solid var(--talk-input-border);
        border-radius: 50%;
        color: var(--report-text);
        cursor: pointer;
      }
      .step:disabled {
        opacity: 0.4;
        cursor: not-allowed;
      }
      .back {
        transform: scaleX(-1);
      }
      :host-context([dir='rtl']) .back {
        transform: none;
      }
      .label {
        display: block;
        max-width: 100%;
        margin-top: 8px;
        overflow: hidden;
        font-size: 12px;
        font-weight: 600;
        text-align: start;
        text-overflow: ellipsis;
        white-space: nowrap;
        color: var(--report-text);
        cursor: pointer;
      }
      .label:hover {
        text-decoration: underline;
      }
      .diff {
        margin-top: 8px;
        padding: 10px 12px;
        border-radius: 10px;
        background: var(--talk-bubble);
        line-height: 1.6;
      }
      .diff.is-clamped {
        max-height: 9.6em;
        overflow: hidden;
        mask-image: linear-gradient(#000 70%, transparent);
      }
      .show-all {
        margin-top: 6px;
        font-size: 12px;
        color: var(--talk-chip-text);
        cursor: pointer;
      }
      .actions {
        margin-top: 12px;
      }
      button:focus-visible {
        outline: 2px solid var(--report-focus);
        outline-offset: 2px;
      }
    `,
  ],
})
export class ProposalCardComponent {
  readonly proposalId = input.required<string>();
  protected readonly state = inject(TalkState);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);

  protected readonly expanded = signal(false);
  protected readonly proposal = computed(() => this.state.proposals()[this.proposalId()]);
  protected readonly change = computed(() => {
    const proposal = this.proposal();
    return proposal?.changes[proposal.index] ?? null;
  });
  /** The shown text is long, so the card collapses it until "Show all". */
  protected readonly long = computed(() => {
    const change = this.change();
    if (!change) return false;
    return Math.max(change.before.length, change.after.length) > LONG_TEXT;
  });
  /** The shown change's text box is open, so the card does not clamp it. */
  protected readonly editing = computed(() => {
    const proposal = this.proposal();
    return !!proposal && proposal.status === 'pending' && proposal.editing.includes(proposal.index);
  });
  /** Pending amber; applied green, discarded or undone grey, failed red. */
  protected readonly tone = computed(() => {
    const proposal = this.proposal();
    return proposal?.undone ? 'undone' : (proposal?.status ?? null);
  });
  protected readonly statusLabel = computed(
    (): { key: string; params?: Record<string, string> } => {
      switch (this.tone()) {
        case 'applied':
          return { key: 'talk.applied' };
        case 'partially_applied': {
          const changes = this.proposal()?.changes ?? [];
          const applied = changes.filter((change) => change.status !== 'skipped').length;
          return {
            key: 'talk.appliedPart',
            params: { n: '' + applied, total: '' + changes.length },
          };
        }
        case 'discarded':
          return { key: 'talk.editDiscardedShort' };
        case 'failed':
          return { key: 'talk.editFailedShort' };
        case 'undone':
          return { key: 'talk.editUndoneShort' };
        default:
          return { key: 'talk.pending' };
      }
    },
  );

  /** Previous / Next: the next change's text scrolls into view on the page and lights up. */
  protected go(delta: number): void {
    this.expanded.set(false);
    const change = this.state.step(this.proposalId(), delta);
    if (change) this.scrollTo(change.target);
  }

  /** The change's name: what it changes lights up on the page and scrolls into view. */
  protected reveal(target: TalkTargetRef): void {
    this.state.highlight(target);
    this.scrollTo(target);
  }

  /**
   * Once the page has lit it up, scrolls to the first place showing the target: the text itself,
   * else a row, card or chip showing the value (UAT 2026-10-27: a recommended amount's name did
   * nothing, as only the page's wrapped texts carried data-edit-target).
   */
  private scrollTo(target: TalkTargetRef): void {
    afterNextRender(
      () => {
        const element = this.document.querySelector(
          `[data-edit-target="${CSS.escape(targetId(target))}"], .is-spotlit, .report-spotlit`,
        );
        const still = this.document.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches;
        element?.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'center' });
      },
      { injector: this.injector },
    );
  }
}
