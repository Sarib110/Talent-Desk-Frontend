import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { TalkState, included } from './talk.state';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TalkIconComponent } from './talk-icon.component';
import { TypingDotsComponent } from './typing-dots.component';

/**
 * What the user can do with a suggested edit, by its status: Apply (all of it, or "Apply 2 of 3"
 * when changes are left out), Discard and Changes / Final text while it is pending; Apply anyway
 * or Keep editing when the user's wording fails the fact check; Ask again when a text moved on;
 * Undo once applied. While it is applied, Shazam's dots and "Applying..." stand in their place.
 */
@Component({
  selector: 'app-edit-actions',
  standalone: true,
  imports: [TranslatePipe, TalkIconComponent, TypingDotsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (proposal(); as p) {
      @switch (p.status) {
        @case ('pending') {
          @if (p.busy === 'apply') {
            <div class="applying" role="status">
              <app-typing-dots aria-hidden="true" />
              {{ 'talk.applying' | translate }}
            </div>
          } @else if (p.warnings; as warnings) {
            <div class="warnings" role="alert">
              <p>{{ 'talk.editWarnings' | translate }}</p>
              <ul>
                @for (warning of warnings; track $index) {
                  <li dir="auto">{{ warning }}</li>
                }
              </ul>
            </div>
            <button
              type="button"
              class="primary"
              [disabled]="p.busy !== null"
              (click)="state.apply(p.id, true)"
            >
              {{ 'talk.applyAnyway' | translate }}
            </button>
            <button type="button" class="secondary" (click)="state.keepEditing(p.id)">
              {{ 'talk.keepEditing' | translate }}
            </button>
          } @else if (p.problem?.kind === 'changed') {
            <p class="problem" role="alert">{{ p.problem!.message }}</p>
            <button
              type="button"
              class="primary"
              [disabled]="state.working()"
              (click)="state.askAgain(p.id)"
            >
              {{ 'talk.askAgain' | translate }}
            </button>
            <button
              type="button"
              class="secondary"
              [disabled]="p.busy !== null"
              (click)="state.discard(p.id)"
            >
              {{ 'talk.discard' | translate }}
            </button>
          } @else {
            <button
              type="button"
              class="primary"
              [disabled]="!state.canApply(p.id)"
              (click)="state.apply(p.id)"
            >
              <app-talk-icon name="check" [size]="13" />
              @if (chosen() < p.changes.length) {
                {{
                  'talk.applySome'
                    | translate: { n: '' + chosen(), total: '' + p.changes.length }
                }}
              } @else {
                {{ 'talk.apply' | translate }}
              }
            </button>
            <button
              type="button"
              class="secondary"
              [disabled]="p.busy !== null"
              [attr.aria-busy]="p.busy === 'discard'"
              (click)="state.discard(p.id)"
            >
              {{
                (p.busy === 'discard' ? 'talk.discarding' : 'talk.discard')
                  | translate
              }}
            </button>
            <span class="modes" role="group" [attr.aria-label]="'talk.showAs' | translate">
              <button
                type="button"
                [attr.aria-pressed]="p.mode === 'changes'"
                (click)="state.setMode(p.id, 'changes')"
              >
                {{ 'talk.showChanges' | translate }}
              </button>
              <button
                type="button"
                [attr.aria-pressed]="p.mode === 'final'"
                (click)="state.setMode(p.id, 'final')"
              >
                {{ 'talk.showFinal' | translate }}
              </button>
            </span>
            @if (p.problem?.kind === 'error') {
              <p class="problem" role="alert">{{ p.problem!.message }}</p>
            }
          }
        }
        @case ('discarded') {
          <span class="note">{{ 'talk.editDiscardedShort' | translate }}</span>
        }
        @default {
          @if (p.status === 'failed') {
            <p class="problem">{{ 'talk.editFailed' | translate }}</p>
          } @else {
            <span class="note" [class.is-applied]="!p.undone">
              @if (!p.undone) {
                <app-talk-icon name="check" [size]="13" />
              }
              @if (p.undone) {
                {{ 'talk.editUndoneShort' | translate }}
              } @else if (p.status === 'partially_applied') {
                {{
                  'talk.appliedPart'
                    | translate: { n: '' + appliedCount(), total: '' + p.changes.length }
                }}
              } @else {
                {{ 'talk.applied' | translate }}
              }
            </span>
          }
          @if (state.canUndo(p.id)) {
            <button
              type="button"
              class="secondary"
              [disabled]="p.busy !== null || state.working()"
              [attr.aria-busy]="p.busy === 'undo'"
              (click)="state.undo(p.id)"
            >
              <app-talk-icon class="flip-rtl" name="undo" [size]="13" />
              {{ (p.busy === 'undo' ? 'talk.undoing' : 'talk.undo') | translate }}
            </button>
          }
        }
      }
    }
  `,
  styles: [
    `
      :host {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
      }
      button {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        height: 28px;
        padding: 0 12px;
        border-radius: 999px;
        font-size: 12px;
        font-weight: 500;
        white-space: nowrap;
        cursor: pointer;
        transition:
          filter 0.2s ease,
          background-color 0.2s ease;
      }
      button:disabled {
        opacity: 0.55;
        cursor: not-allowed;
      }
      button[aria-busy='true'] {
        cursor: progress;
      }
      /* Shazam's (legal-analyst: flex items-center gap-2 mt-3 text-xs text-[var(--ast-muted)]);
         the card's .actions gives the 12px above. */
      .applying {
        display: flex;
        align-items: center;
        gap: 8px;
        font-size: 12px;
        line-height: 16px;
        color: var(--ast-muted);
      }
      .primary {
        background: var(--talk-send);
        color: #ffffff;
      }
      .primary:hover:not(:disabled) {
        filter: brightness(1.2);
      }
      .secondary {
        border: 1px solid var(--talk-input-border);
        color: var(--report-text);
      }
      .secondary:hover:not(:disabled) {
        background: var(--report-hover);
      }
      .modes {
        display: inline-flex;
        margin-inline-start: auto;
        padding: 2px;
        border: 1px solid var(--talk-input-border);
        border-radius: 999px;
      }
      .modes button {
        height: 22px;
        padding: 0 9px;
        font-size: 11px;
        color: var(--report-text-soft);
      }
      .modes button[aria-pressed='true'] {
        background: var(--report-hover);
        color: var(--report-text);
      }
      .note {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        font-size: 12px;
        color: var(--report-text-meta);
      }
      .note.is-applied {
        color: var(--report-approved);
      }
      .warnings {
        flex-basis: 100%;
        padding: 8px 10px;
        border: 1px solid color-mix(in srgb, var(--report-clarify) 50%, transparent);
        border-radius: 10px;
        background: var(--report-clarify-fill);
        font-size: 12px;
        line-height: 1.5;
        color: var(--report-text);
      }
      .warnings p {
        margin: 0;
        font-weight: 600;
        color: var(--report-clarify);
      }
      .warnings ul {
        margin: 4px 0 0;
        padding-inline-start: 18px;
      }
      .problem {
        flex-basis: 100%;
        margin: 0;
        font-size: 12px;
        line-height: 1.5;
        color: var(--report-rejected);
      }
      button:focus-visible {
        outline: 2px solid var(--report-focus);
        outline-offset: 2px;
      }
    `,
  ],
})
export class EditActionsComponent {
  readonly proposalId = input.required<string>();
  protected readonly state = inject(TalkState);
  protected readonly proposal = computed(() => this.state.proposals()[this.proposalId()]);
  /** How many changes Apply would save. */
  protected readonly chosen = computed(() => {
    const proposal = this.proposal();
    return proposal ? included(proposal).length : 0;
  });
  protected readonly appliedCount = computed(
    () => this.proposal()?.changes.filter((change) => change.status !== 'skipped').length ?? 0,
  );
}
