import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import {
  TalkState,
  changeText,
  isEdited,
} from './talk.state';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TalkIconComponent } from './talk-icon.component';
import { EditDiffComponent } from './edit-diff.component';
import { partOf, reasoningPart, underHeading, wholeWith } from './talk.excerpt';

/**
 * One change of a suggested edit, where the chat card and the page show it. While the proposal
 * is pending the user can leave the change out (when there are several) and reword it: Edit
 * opens a text box whose diff against the current text updates as they type, Reset goes back to
 * the suggestion. Once applied, a change left out shows as not applied, and a reworded one shows
 * the user's wording. An edit of part of the AI Reasoning shows, and rewords, that part only,
 * under its section's heading (talk.excerpt.ts); the whole text is still what is saved.
 */
@Component({
  selector: 'app-change-editor',
  standalone: true,
  imports: [TranslatePipe, TalkIconComponent, EditDiffComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.is-skipped]': 'skipped()',
  },
  template: `
    @if (proposal(); as p) {
      @if (change(); as change) {
        @if (pending()) {
          <div class="tools">
            @if (p.changes.length > 1) {
              <label class="include">
                <input
                  type="checkbox"
                  [checked]="!skipped()"
                  [disabled]="p.busy !== null"
                  (change)="state.toggleChange(p.id, index())"
                />
                {{ 'talk.includeChange' | translate }}
              </label>
            }
            @if (edited()) {
              <span class="edited">{{ 'talk.edited' | translate }}</span>
            }
            <span class="end">
              @if (editing()) {
                <button type="button" (click)="state.finishEdit(p.id, index())">
                  {{ 'talk.doneEditing' | translate }}
                </button>
              } @else {
                <button
                  type="button"
                  [disabled]="skipped() || p.busy !== null"
                  (click)="state.editChange(p.id, index())"
                >
                  <app-talk-icon name="edit" [size]="12" />
                  {{ 'talk.editChange' | translate }}
                </button>
              }
              @if (edited() || editing()) {
                <button
                  type="button"
                  [disabled]="p.busy !== null"
                  (click)="state.resetChange(p.id, index())"
                >
                  {{ 'talk.resetChange' | translate }}
                </button>
              }
            </span>
          </div>
        }

        @if (editing()) {
          <textarea
            #box
            class="box"
            dir="auto"
            [value]="boxText()"
            [disabled]="p.busy !== null"
            [attr.aria-label]="'talk.newWordingFor' | translate: { label: change.label }"
            (input)="reword(box.value)"
          ></textarea>
          <app-edit-diff
            class="preview"
            [before]="shown().before"
            [after]="shown().after"
            [markdown]="markdown()"
            mode="changes"
          />
        } @else {
          <app-edit-diff
            [before]="shown().before"
            [after]="shown().after"
            [markdown]="markdown()"
            [mode]="p.mode"
          />
        }
        @if (skipped()) {
          <p class="note">
            {{
              (pending() ? 'talk.changeSkipped' : 'talk.changeNotApplied')
                | translate
            }}
          </p>
        } @else if (!pending() && edited()) {
          <p class="note">{{ 'talk.appliedInOwnWording' | translate }}</p>
        }
      }
    }
  `,
  styles: [
    `
      :host {
        display: block;
      }
      :host(.is-skipped) app-edit-diff {
        opacity: 0.45;
      }
      .tools {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
        margin-bottom: 8px;
        font-size: 12px;
      }
      .include {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        color: var(--report-text);
        cursor: pointer;
      }
      .include input {
        width: 14px;
        height: 14px;
        accent-color: var(--report-approved);
        cursor: pointer;
      }
      .edited {
        padding: 1px 8px;
        border-radius: 999px;
        background: var(--talk-chip);
        font-size: 11px;
        font-weight: 500;
        color: var(--talk-chip-text);
      }
      .end {
        display: inline-flex;
        gap: 6px;
        margin-inline-start: auto;
      }
      button {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        height: 24px;
        padding: 0 10px;
        border: 1px solid var(--talk-input-border);
        border-radius: 999px;
        font-size: 11px;
        font-weight: 500;
        color: var(--report-text);
        cursor: pointer;
      }
      button:hover:not(:disabled) {
        background: var(--report-hover);
      }
      button:disabled {
        opacity: 0.5;
        cursor: not-allowed;
      }
      .box {
        display: block;
        box-sizing: border-box;
        width: 100%;
        min-height: 5.5em;
        max-height: 40vh;
        padding: 8px 10px;
        border: 1px solid var(--report-focus);
        border-radius: 8px;
        background: var(--talk-input);
        font: inherit;
        font-size: 13px;
        line-height: 1.6;
        color: var(--report-text);
        field-sizing: content;
        resize: vertical;
      }
      .preview {
        margin-top: 8px;
        font-size: 12px;
      }
      .note {
        margin: 6px 0 0;
        font-size: 11px;
        color: var(--report-text-meta);
      }
      button:focus-visible,
      .include input:focus-visible,
      .box:focus-visible {
        outline: 2px solid var(--report-focus);
        outline-offset: 2px;
      }
    `,
  ],
})
export class ChangeEditorComponent {
  readonly proposalId = input.required<string>();
  /** The change's position in the proposal. */
  readonly index = input.required<number>();

  protected readonly state = inject(TalkState);
  protected readonly proposal = computed(() => this.state.proposals()[this.proposalId()]);
  protected readonly change = computed(() => this.proposal()?.changes[this.index()] ?? null);
  protected readonly pending = computed(() => this.proposal()?.status === 'pending');
  /** Every text of the applicant page shows as typed: none is Markdown. */
  protected readonly markdown = computed(() => false);
  protected readonly text = computed(() => {
    const proposal = this.proposal();
    return proposal ? changeText(proposal, this.index()) : '';
  });
  /** The part of the AI Reasoning the suggestion changes; null when the whole text shows. */
  private readonly part = computed(() => {
    const change = this.change();
    return change && this.markdown() ? reasoningPart(change.before, change.after) : null;
  });
  /** The changed lines in the wording shown (the user's, the saved or the suggestion's). */
  private readonly lines = computed(() => {
    const part = this.part();
    return part ? partOf(part, this.text()) : null;
  });
  /** What the diff compares: the changed part under its heading, or the whole texts. */
  protected readonly shown = computed(() => {
    const part = this.part();
    const lines = this.lines();
    if (part && lines !== null) {
      return { before: underHeading(part, part.before), after: underHeading(part, lines) };
    }
    return { before: this.change()?.before ?? '', after: this.text() };
  });
  /** The text box holds the changed part only, when the card shows a part. */
  protected readonly boxText = computed(() => this.lines() ?? this.text());
  protected readonly editing = computed(
    () => this.pending() && !!this.proposal()?.editing.includes(this.index()),
  );
  protected readonly skipped = computed(() => {
    const proposal = this.proposal();
    if (!proposal) return false;
    return this.pending()
      ? proposal.skipped.includes(this.index())
      : this.change()?.status === 'skipped';
  });
  protected readonly edited = computed(() => {
    const proposal = this.proposal();
    if (!proposal) return false;
    return this.pending() ? isEdited(proposal, this.index()) : !!this.change()?.applied_text;
  });

  /** The user's wording; for a part, put back in the whole text, which is what Apply saves. */
  protected reword(value: string): void {
    const part = this.part();
    const whole = part && this.lines() !== null ? wholeWith(part, value) : value;
    this.state.setChangeText(this.proposalId(), this.index(), whole);
  }
}
