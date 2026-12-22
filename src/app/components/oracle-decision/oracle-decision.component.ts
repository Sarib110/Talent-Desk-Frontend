import { ChangeDetectionStrategy, Component, OnInit, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import {
  TalentDeskApiService,
  HrLookups,
  OraclePreview,
  OracleRequestRow,
  OracleSendResult,
} from '../../services/talentdesk-api.service';
import { LocalHiringApplicantRecord, ReviewState, ReviewStep } from '../../services/recruitment-data.service';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { errorDetail } from '../../services/http-error';
import {
  StatusTone,
  aiEvaluated,
  aiVerdictInfo,
  isVerdictStatus,
  oracleApplicationStatusHint,
  oracleStatusOf,
  oracleStatusInfo,
  problemInfo,
  samePerson,
  screeningInfo,
  verdictInfo,
} from '../../utils/status-info';
import { dayLabel } from '../../utils/day';
import type { TeamRole } from '../../utils/team';

/** A screening verdict, as Oracle names it ("Correct Personal Data" shows as "More information needed"). */
type Verdict = 'Suitable' | 'Unsuitable' | 'Correct Personal Data';
/** A review: A approves the screening verdict, SB sends it back to screening. */
type ReviewAction = 'A' | 'SB';
type StepState = 'done' | 'current' | 'upcoming' | 'back' | 'problem';

/** Arabic letters, as the backend finds them in a comment Oracle would refuse (hr/writeback.py _ARABIC). */
const ARABIC_LETTERS = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/;

interface TrackStep {
  key: string;
  name: string;
  detail: string;
  hint: string;
  state: StepState;
}

interface HistoryLine {
  id: string;
  at: string | null;
  what: string;
  by: string;
  comment: string;
  outcome: string;
  tone: string;
  hint: string;
  message: string;
  inOracle: boolean;
}

/**
 * Screening and review of an applicant from Oracle, in two steps by two people. A screener sends a screening verdict
 * (Suitable, Unsuitable with Oracle's reason, or More information needed) with a comment for the reviewer; Oracle holds
 * it as a request waiting for review. Another person then approves it (Oracle's status changes) or sends it back to
 * screening (nothing changes in Oracle). Everything goes under the email of the person logged in. The panel shows the
 * steps, the one card for the step the applicant is at, and every request sent so far.
 */
@Component({
  selector: 'app-oracle-decision',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section [class]="bare() ? 'od-bare space-y-4' : 'od-card rounded-xl p-5 space-y-4'" data-section="oracle">
      <!-- Where the applicant stands -->
      <div class="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div class="space-y-1 min-w-0">
          @if (!bare()) {
            <h2 class="text-sm font-semibold text-[var(--text-primary)]">{{ tx('Screening and review', 'الفرز والمراجعة') }}</h2>
          }
          <p class="text-xs text-[var(--text-muted)]">
            <span class="cursor-help" [attr.title]="oracleStatusHint()">
              {{ tx('Status in Oracle', 'الحالة في Oracle') }}:
              <strong class="text-[var(--text-primary)] font-medium">{{ oracleStatus() ? oracleStatusName(oracleStatus()) : tx('none yet', 'لا توجد بعد') }}</strong>
            </span>
            @if (record().hrState?.syncedAt) {
              <span> · {{ tx('last sync from Oracle', 'آخر مزامنة من Oracle') }} {{ when(record().hrState?.syncedAt) }}</span>
            }
            @if (hrAsOf()) {
              <span class="cursor-help" [attr.title]="tx('Oracle refreshes its copy of Oracle on its own schedule; a sync reads that copy.', 'تحدّث Oracle نسختها من Oracle وفق جدولها؛ والمزامنة تقرأ تلك النسخة.')"> · {{ tx('Oracle data as of', 'بيانات Oracle حتى') }} {{ hrAsOf() }}</span>
            }
          </p>
        </div>
        <span [class]="'od-pill shrink-0 cursor-help od-pill--' + status().tone" [attr.title]="status().hint" data-stage-pill>
          <span class="od-dot"></span>{{ status().label }}
        </span>
      </div>

      <!-- AI match, screener, review, result -->
      <ol class="od-track" [attr.aria-label]="tx('Steps', 'الخطوات')" data-tracker>
        @for (step of track(); track step.key) {
          <li [class]="'od-step od-step--' + step.state" [attr.title]="step.hint || null"
            [attr.aria-current]="step.state === 'current' ? 'step' : null" [attr.data-step]="step.key + ':' + step.state">
            <span class="od-step-dot" aria-hidden="true">
              @switch (step.state) {
                @case ('done') {
                  ✓
                }
                @case ('back') {
                  ↺
                }
                @case ('problem') {
                  !
                }
                @default {
                  {{ i18n.translateNumbers($index + 1) }}
                }
              }
            </span>
            <span class="min-w-0">
              <span class="od-step-name">{{ step.name }}</span>
              @if (step.detail) {
                <span class="od-step-detail">{{ step.detail }}</span>
              }
            </span>
          </li>
        }
      </ol>

      @if (statusRead() && !me()) {
        <div class="od-note od-note--wait rounded-lg px-3 py-2 text-xs">{{ noEmailNote() }}</div>
      }

      <!-- This app's last request that did not go through: the step did not move -->
      @if (problem(); as p) {
        <div [class]="'od-note rounded-lg px-3 py-2.5 text-xs space-y-1 od-note--' + p.tone" data-problem-note>
          <div class="font-semibold">
            {{ p.label }}
            @if (p.part === 'gpa') {
              · {{ tx('GPA details', 'بيانات المعدل') }}
            }
          </div>
          @if (p.message) {
            <div class="break-words">{{ p.message }}</div>
          }
          <div class="text-[var(--text-muted)]">{{ p.hint }}</div>
          @if (canRetry()) {
            <button type="button" class="od-link" [disabled]="sending()" (click)="retry()" data-retry>{{ tx('Try again', 'أعد المحاولة') }}</button>
          }
        </div>
      }

      @switch (shownCard()) {
        <!-- Access by team: someone who is not a screener (or reviewer) of the applicant sees who is -->
        @case ('screenGate') {
          <div class="od-block od-block--wait rounded-lg p-3.5 space-y-2" data-screen-gate>
            <h3 class="text-xs font-semibold text-[var(--text-primary)]">{{ tx('Waiting for a screening verdict', 'بانتظار قرار الفرز') }}</h3>
            <p class="text-[12px] text-[var(--text-muted)]">{{ gateText('screener') }}</p>
          </div>
        }
        @case ('reviewGate') {
          <div class="od-block od-block--wait rounded-lg p-3.5 space-y-2" data-review-gate>
            <h3 class="text-xs font-semibold text-[var(--text-primary)]">{{ tx('Screening verdict waiting for review', 'قرار فرز بانتظار المراجعة') }}</h3>
            <div class="flex flex-wrap items-center gap-2 text-xs">
              <span [class]="'od-pill od-pill--' + verdictTone()">{{ verdictName(state()?.verdict) }}</span>
              <span class="text-[var(--text-secondary)]">{{ when(state()?.screening?.at) }}</span>
            </div>
            <p class="text-[12px] text-[var(--text-muted)]">{{ gateText('reviewer') }}</p>
          </div>
        }

        <!-- The screener: a screening verdict with a comment for the reviewer -->
        @case ('screen') {
          <div class="od-block rounded-lg p-3.5 space-y-3" data-screener-card>
            @if (state()?.stage === 'sentBack') {
              <div class="od-note od-note--bad rounded-lg px-3 py-2.5 text-xs space-y-1" data-sentback-note>
                <div class="font-semibold">{{ sentBackTitle() }}</div>
                <div>{{ tx('The verdict was', 'كان القرار') }} <strong>{{ verdictName(state()?.verdict) }}</strong>.</div>
                @if (state()?.review?.comment) {
                  <div>{{ tx('Reviewer’s comment', 'تعليق المراجع') }}: “{{ state()?.review?.comment }}”</div>
                }
                <div class="text-[var(--text-muted)]">{{ tx('Send a new screening verdict below. Nothing changed in Oracle.', 'أرسل قرار فرز جديدًا أدناه. لم يتغير شيء في Oracle.') }}</div>
              </div>
            }
            <div class="flex items-center justify-between gap-2">
              <h3 class="text-xs font-semibold text-[var(--text-primary)]">{{ tx('Screening verdict', 'قرار الفرز') }}</h3>
              <span class="text-[11px] text-[var(--text-muted)]">{{ tx('Step 1 of 2 · screener', 'الخطوة 1 من 2 · الفاحص') }}</span>
            </div>
            <p class="text-[12px] text-[var(--text-muted)]">{{ screenIntro() }}</p>

            <div class="flex flex-wrap gap-2" role="radiogroup" [attr.aria-label]="tx('Screening verdict', 'قرار الفرز')">
              @for (d of verdicts; track d.value) {
                <button type="button" role="radio" [class]="'od-choice od-choice--' + d.tone"
                  [class.is-on]="choice() === d.value" [attr.aria-checked]="choice() === d.value"
                  [attr.title]="tx(d.hintEn, d.hintAr)" [attr.data-verdict]="d.value"
                  [disabled]="sending()" (click)="choose(d.value)">
                  {{ tx(d.en, d.ar) }}
                </button>
              }
            </div>

            @if (choice() === 'Unsuitable') {
              <label class="block text-[12px] text-[var(--text-secondary)]">
                {{ tx('Reason', 'السبب') }} <span class="od-text--bad">*</span>
                <select class="od-input mt-1 w-full rounded-lg px-3 py-2 text-xs" [value]="reason()" (change)="setReason($any($event.target).value)" data-reason>
                  <option value="">{{ tx('Choose a reason', 'اختر سببًا') }}</option>
                  @for (r of reasons(); track r.english) {
                    <option [value]="r.english" [selected]="r.english === reason()">{{ i18n.language() === 'ar' && r.arabic ? r.arabic : r.english }}</option>
                  }
                </select>
              </label>
            }

            @if (choice()) {
              <label class="block text-[12px] text-[var(--text-secondary)]">
                {{ tx('Comment for the reviewer', 'تعليق للمراجع') }} <span class="od-text--bad">*</span>
                <textarea class="od-input mt-1 w-full rounded-lg px-3 py-2 text-xs" rows="2" maxlength="2000"
                  [placeholder]="tx('Why this verdict? In English (required)', 'لماذا هذا القرار؟ بالإنجليزية (مطلوب)')"
                  [value]="comment()" (input)="comment.set($any($event.target).value)" data-decision-comment></textarea>
              </label>
              @if (commentNotEnglish()) {
                <p class="text-[12px] od-text--bad" data-comment-language>{{ englishOnly() }}</p>
              }

              <!-- What will be sent, in plain words -->
              <div class="od-preview rounded-lg p-3 space-y-2" data-decision-summary>
                <div class="text-[11px] uppercase tracking-wide text-[var(--text-muted)]">{{ tx('What will be sent', 'ما سيُرسل') }}</div>
                @if (previewLoading()) {
                  <p class="text-[12px] text-[var(--text-muted)]">{{ tx('Checking the verdict…', 'جارٍ التحقق من القرار…') }}</p>
                } @else if (previewError()) {
                  <p class="text-[12px] od-text--bad">{{ previewError() }}</p>
                } @else if (preview()) {
                  @for (line of summary(); track $index) {
                    <p class="text-[12px] leading-relaxed text-[var(--text-primary)]">{{ line }}</p>
                  }
                  @if (!comment().trim()) {
                    <p class="text-[12px] od-text--warn">{{ tx('Write a comment for the reviewer to send this verdict.', 'اكتب تعليقًا للمراجع لإرسال هذا القرار.') }}</p>
                  }
                  @if (!preview()!.sendingEnabled) {
                    <p class="text-[12px] od-text--warn">{{ tx('Sending to Oracle is switched off here: nothing would be sent.', 'الإرسال إلى Oracle متوقف هنا: لن يُرسل شيء.') }}</p>
                  }
                }
              </div>

              <div class="flex items-center gap-3 flex-wrap">
                <button type="button" class="od-btn od-btn--send" [disabled]="!canSend()" (click)="confirming.set('screen')" data-decision-send>
                  {{ sending() ? tx('Sending…', 'جارٍ الإرسال…') : tx('Send screening verdict', 'إرسال قرار الفرز') }}
                </button>
                <button type="button" class="od-link" [disabled]="sending()" (click)="clear()">{{ tx('Cancel', 'إلغاء') }}</button>
              </div>
            }
          </div>
        }

        <!-- The screener who sent the verdict: another person reviews it -->
        @case ('mine') {
          <div class="od-block od-block--wait rounded-lg p-3.5 space-y-2" data-mine-card>
            <h3 class="text-xs font-semibold text-[var(--text-primary)]">{{ tx('Your verdict was sent, waiting for review', 'أُرسل قرارك، بانتظار المراجعة') }}</h3>
            <div class="flex flex-wrap items-center gap-2 text-xs">
              <span [class]="'od-pill od-pill--' + verdictTone()">{{ verdictName(state()?.verdict) }}</span>
              <span class="text-[var(--text-secondary)]">{{ when(state()?.screening?.at) }}</span>
            </div>
            @if (state()?.screening?.comment) {
              <p class="od-quote text-[12px] text-[var(--text-primary)]">“{{ state()?.screening?.comment }}”</p>
            }
            <p class="text-[12px] text-[var(--text-muted)]">{{ tx('Another person reviews it: they approve it or send it back to screening. The status in Oracle changes only after the review.', 'يراجعه شخص آخر: يعتمده أو يعيده إلى الفرز. لا تتغير الحالة في Oracle إلا بعد المراجعة.') }}</p>
          </div>
        }

        <!-- Everyone else: approve the screening verdict or send it back to screening -->
        @case ('review') {
          <div class="od-block rounded-lg p-3.5 space-y-3" data-review-card>
            <div class="flex items-center justify-between gap-2">
              <h3 class="text-xs font-semibold text-[var(--text-primary)]">{{ tx('Screening verdict to review', 'قرار فرز للمراجعة') }}</h3>
              <span class="text-[11px] text-[var(--text-muted)]">{{ tx('Step 2 of 2 · review', 'الخطوة 2 من 2 · المراجعة') }}</span>
            </div>
            <div class="od-quote space-y-1.5">
              <div class="flex flex-wrap items-center gap-2 text-xs">
                <span [class]="'od-pill od-pill--' + verdictTone()">{{ verdictName(state()?.verdict) }}</span>
                <span class="text-[var(--text-secondary)]">{{ sentByLine() }}</span>
                @if (state()?.screening?.inOracle) {
                  <span class="od-tag">{{ tx('in Oracle', 'في Oracle') }}</span>
                }
              </div>
              @if (state()?.screening?.comment) {
                <p class="text-[12px] text-[var(--text-primary)]">“{{ state()?.screening?.comment }}”</p>
              }
            </div>
            <p class="text-[12px] text-[var(--text-muted)]">{{ reviewExplain() }}</p>
            <label class="block text-[12px] text-[var(--text-secondary)]">
              {{ tx('Your comment', 'تعليقك') }} <span class="od-text--bad">*</span>
              <textarea class="od-input mt-1 w-full rounded-lg px-3 py-2 text-xs" rows="2" maxlength="2000"
                [placeholder]="tx('Why approve or send back? In English (required)', 'لماذا الاعتماد أو الإعادة؟ بالإنجليزية (مطلوب)')"
                [value]="reviewComment()" (input)="reviewComment.set($any($event.target).value)" data-review-comment></textarea>
            </label>
            @if (reviewCommentNotEnglish()) {
              <p class="text-[12px] od-text--bad" data-comment-language>{{ englishOnly() }}</p>
            }
            <div class="flex items-center gap-2 flex-wrap">
              <button type="button" class="od-btn od-btn--approve" [disabled]="!canReview()" (click)="openReview('A')" data-review-approve>
                {{ tx('Approve verdict', 'اعتماد القرار') }}
              </button>
              <button type="button" class="od-btn od-btn--back" [disabled]="!canReview()" (click)="openReview('SB')" data-review-sendback>
                {{ tx('Send back to screening', 'إعادة إلى الفرز') }}
              </button>
              @if (!reviewComment().trim()) {
                <span class="text-[12px] od-text--warn">{{ tx('Write a comment to review.', 'اكتب تعليقًا للمراجعة.') }}</span>
              }
            </div>
          </div>
        }

        <!-- Reviewed, or past screening in Oracle -->
        @case ('result') {
          <div class="od-block rounded-lg p-3.5 space-y-2" data-result-card>
            <h3 [class]="'text-xs font-semibold od-text--' + status().tone">{{ status().label }}</h3>
            @for (line of resultLines(); track $index) {
              <p class="text-[12px] text-[var(--text-secondary)]">{{ line }}</p>
            }
            @if (state()?.screening?.comment) {
              <div class="text-[12px] text-[var(--text-muted)]">{{ tx('Screener’s comment', 'تعليق الفارز') }}</div>
              <p class="od-quote text-[12px] text-[var(--text-primary)]">“{{ state()?.screening?.comment }}”</p>
            }
            @if (state()?.review?.comment) {
              <div class="text-[12px] text-[var(--text-muted)]">{{ tx('Reviewer’s comment', 'تعليق المراجع') }}</div>
              <p class="od-quote text-[12px] text-[var(--text-primary)]">“{{ state()?.review?.comment }}”</p>
            }
            @if (state()?.canScreen) {
              <button type="button" class="od-btn od-btn--send" (click)="rescreen.set(true)" data-screen-again>{{ tx('Screen again', 'فرز مرة أخرى') }}</button>
            }
          </div>
        }

        @default {
          <p class="text-[12px] text-[var(--text-muted)]">{{ tx('Loading…', 'جارٍ التحميل…') }}</p>
        }
      }

      <!-- Every step, with who did it -->
      @if (historyLines().length) {
        <div>
          <button type="button" class="od-link inline-flex items-center gap-1.5" (click)="historyOpen.set(!historyOpen())" [attr.aria-expanded]="historyOpen()" data-history-toggle>
            <svg class="w-3 h-3 transition-transform rtl:-scale-x-100" [class.rotate-90]="historyOpen()" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
            </svg>
            {{ tx('History', 'السجل') }} ({{ i18n.translateNumbers(historyLines().length) }})
          </button>
          @if (historyOpen()) {
            <ul class="mt-2 space-y-1.5" data-history>
              @for (row of historyLines(); track row.id) {
                <li class="od-history rounded-lg px-3 py-2 text-[12px] space-y-1">
                  <div class="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-3">
                    <span class="text-[var(--text-muted)] whitespace-nowrap">{{ when(row.at) }}</span>
                    <span class="text-[var(--text-primary)] flex-1 min-w-0">
                      {{ row.what }}
                      @if (row.by) {
                        <span class="text-[var(--text-muted)]"> · {{ row.by }}</span>
                      }
                    </span>
                    @if (row.inOracle) {
                      <span class="od-tag">{{ tx('in Oracle', 'في Oracle') }}</span>
                    } @else {
                      <span [class]="'od-outcome cursor-help od-text--' + row.tone" [attr.title]="row.hint">{{ row.outcome }}</span>
                    }
                  </div>
                  @if (row.comment) {
                    <div class="text-[var(--text-secondary)] break-words">“{{ row.comment }}”</div>
                  }
                  @if (row.message) {
                    <div class="od-text--bad break-words">{{ row.message }}</div>
                  }
                </li>
              }
            </ul>
          }
        </div>
      }
    </section>

    <!-- Confirm before anything goes to Oracle -->
    @if (confirming()) {
      <div class="od-backdrop fixed inset-0 z-50 flex items-center justify-center p-4" (click)="confirming.set(null)">
        <div class="od-dialog rounded-xl p-5 w-full max-w-lg space-y-3" role="dialog" aria-modal="true"
          [attr.aria-label]="dialogTitle()" (click)="$event.stopPropagation()" data-confirm>
          <h3 class="text-sm font-semibold text-[var(--text-primary)]">{{ dialogTitle() }}</h3>
          <div class="od-preview rounded-lg p-3 space-y-2">
            @if (dialogLoading()) {
              <p class="text-[12px] text-[var(--text-muted)]">{{ tx('Checking…', 'جارٍ التحقق…') }}</p>
            } @else if (dialogError()) {
              <p class="text-[12px] od-text--bad">{{ dialogError() }}</p>
            } @else {
              @for (line of dialogLines(); track $index) {
                <p class="text-[12px] leading-relaxed text-[var(--text-primary)]">{{ line }}</p>
              }
            }
          </div>
          <p class="text-[12px] text-[var(--text-muted)]">{{ dialogNote() }}</p>
          @if (dialogOff()) {
            <p class="text-[12px] od-text--warn">{{ tx('Sending to Oracle is switched off here: nothing would be sent.', 'الإرسال إلى Oracle متوقف هنا: لن يُرسل شيء.') }}</p>
          }
          <div class="flex justify-end gap-2 pt-1">
            <button type="button" class="od-btn od-btn--plain" (click)="confirming.set(null)">{{ tx('Cancel', 'إلغاء') }}</button>
            <button type="button" [class]="'od-btn ' + dialogButtonClass()" [disabled]="!dialogReady()" (click)="confirm()" data-confirm-send>
              {{ dialogButton() }}
            </button>
          </div>
        </div>
      </div>
    }
  `,
  styles: [
    `
      .od-card { background: var(--bg-card); border: 1px solid var(--border-card); }
      .od-bare .od-track { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .od-block, .od-history { background: rgba(255, 255, 255, 0.025); border: 1px solid var(--border-card); }
      .od-block--wait { border-color: rgba(245, 158, 11, 0.3); }
      :host-context(.light) .od-block, :host-context(.light) .od-history { background: var(--td-sub); }
      .od-preview { background: color-mix(in srgb, var(--td-accent) 8%, transparent); border: 1px solid color-mix(in srgb, var(--td-accent) 25%, transparent); }
      :host-context(.light) .od-preview { background: color-mix(in srgb, var(--td-accent) 5%, transparent); }
      .od-quote { border-inline-start: 3px solid var(--border-card); padding: 4px 10px; }

      .od-pill { display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px; border-radius: 6px; font-size: 11px; font-weight: 500; border: 1px solid; }
      .od-dot { width: 6px; height: 6px; border-radius: 999px; background: currentColor; }
      .od-pill--good { background: rgba(16, 185, 129, 0.15); border-color: rgba(16, 185, 129, 0.25); color: var(--td-ok); }
      .od-pill--wait { background: rgba(245, 158, 11, 0.15); border-color: rgba(245, 158, 11, 0.25); color: var(--td-warn); }
      .od-pill--bad { background: rgba(244, 63, 94, 0.15); border-color: rgba(244, 63, 94, 0.25); color: var(--td-bad); }
      .od-pill--info { background: color-mix(in srgb, var(--td-accent) 15%, transparent); border-color: color-mix(in srgb, var(--td-accent) 25%, transparent); color: var(--td-accent-ink); }
      .od-pill--plain { background: rgba(255, 255, 255, 0.05); border-color: var(--border-card); color: var(--text-secondary); }
      :host-context(.light) .od-pill--good { color: var(--td-ok); }
      :host-context(.light) .od-pill--wait { color: var(--td-warn); }
      :host-context(.light) .od-pill--bad { color: var(--td-bad); }
      :host-context(.light) .od-pill--info { color: var(--td-accent-ink); }

      .od-track { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; list-style: none; padding: 0; }
      @media (max-width: 640px) { .od-track { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
      .od-step { display: flex; align-items: flex-start; gap: 8px; padding: 8px 10px; border-radius: 8px; border: 1px solid var(--border-card); background: rgba(255, 255, 255, 0.02); min-width: 0; cursor: default; }
      :host-context(.light) .od-step { background: var(--td-sub); }
      .od-step-dot { flex: none; width: 20px; height: 20px; border-radius: 999px; display: inline-flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 600; border: 1px solid var(--border-card); color: var(--text-muted); }
      .od-step-name { display: block; font-size: 11px; font-weight: 600; color: var(--text-primary); }
      .od-step-detail { display: block; font-size: 10.5px; color: var(--text-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .od-step--done .od-step-dot { background: rgba(16, 185, 129, 0.15); border-color: rgba(16, 185, 129, 0.4); color: var(--td-ok); }
      :host-context(.light) .od-step--done .od-step-dot { color: var(--td-ok); }
      .od-step--current { border-color: color-mix(in srgb, var(--td-accent) 55%, transparent); background: color-mix(in srgb, var(--td-accent) 8%, transparent); }
      :host-context(.light) .od-step--current { background: color-mix(in srgb, var(--td-accent) 6%, transparent); }
      .od-step--current .od-step-dot { background: var(--td-accent); border-color: var(--td-accent-ink); color: #fff; }
      .od-step--back { border-color: rgba(244, 63, 94, 0.35); }
      .od-step--back .od-step-dot { background: rgba(244, 63, 94, 0.15); border-color: rgba(244, 63, 94, 0.4); color: var(--td-bad); }
      .od-step--problem { border-color: rgba(244, 63, 94, 0.55); background: rgba(244, 63, 94, 0.06); }
      .od-step--problem .od-step-dot { background: #a92547; border-color: #a92547; color: #fff; }
      .od-step--upcoming { opacity: 0.6; }

      .od-note--good { background: rgba(16, 185, 129, 0.08); border: 1px solid rgba(16, 185, 129, 0.25); color: var(--text-primary); }
      .od-note--wait { background: rgba(245, 158, 11, 0.08); border: 1px solid rgba(245, 158, 11, 0.28); color: var(--text-primary); }
      .od-note--bad { background: rgba(244, 63, 94, 0.08); border: 1px solid rgba(244, 63, 94, 0.28); color: var(--text-primary); }
      .od-note--plain, .od-note--info { background: rgba(255, 255, 255, 0.025); border: 1px solid var(--border-card); color: var(--text-secondary); }

      .od-text--good { color: var(--td-ok); }
      .od-text--wait, .od-text--warn { color: var(--td-warn); }
      .od-text--bad { color: var(--td-bad); }
      .od-text--info { color: var(--td-accent-ink); }
      .od-text--plain { color: var(--text-secondary); }
      :host-context(.light) .od-text--good { color: var(--td-ok); }
      :host-context(.light) .od-text--wait, :host-context(.light) .od-text--warn { color: var(--td-warn); }
      :host-context(.light) .od-text--bad { color: var(--td-bad); }
      :host-context(.light) .od-text--info { color: var(--td-accent-ink); }

      .od-choice { padding: 6px 14px; border-radius: 8px; font-size: 12px; font-weight: 500; border: 1px solid var(--border-card); color: var(--text-secondary); background: transparent; cursor: pointer; transition: all 0.15s ease; }
      .od-choice:hover:not(:disabled) { color: var(--text-primary); border-color: rgba(255, 255, 255, 0.25); }
      :host-context(.light) .od-choice:hover:not(:disabled) { border-color: #94a3b8; }
      .od-choice:disabled { opacity: 0.45; cursor: not-allowed; }
      .od-choice--good.is-on { background: rgba(16, 185, 129, 0.15); border-color: rgba(16, 185, 129, 0.45); color: var(--td-ok); }
      .od-choice--bad.is-on { background: rgba(244, 63, 94, 0.15); border-color: rgba(244, 63, 94, 0.45); color: var(--td-bad); }
      .od-choice--wait.is-on { background: rgba(245, 158, 11, 0.15); border-color: rgba(245, 158, 11, 0.45); color: var(--td-warn); }
      :host-context(.light) .od-choice--good.is-on { color: var(--td-ok); }
      :host-context(.light) .od-choice--bad.is-on { color: var(--td-bad); }
      :host-context(.light) .od-choice--wait.is-on { color: var(--td-warn); }

      .od-input { background: var(--bg-app); border: 1px solid var(--border-card); color: var(--text-primary); outline: none; }
      .od-input:focus { border-color: var(--td-accent-ink); }

      .od-btn { padding: 8px 16px; border-radius: 8px; font-size: 12px; font-weight: 500; cursor: pointer; transition: all 0.15s ease; border: 1px solid transparent; }
      .od-btn:disabled { opacity: 0.5; cursor: not-allowed; }
      .od-btn--send { background: var(--td-brand); color: #fff; }
      .od-btn--send:hover:not(:disabled) { background: var(--td-brand-hover); }
      .od-btn--approve { background: #0a6a4f; color: #fff; }
      .od-btn--approve:hover:not(:disabled) { background: #085640; }
      .od-btn--back { background: transparent; border-color: rgba(244, 63, 94, 0.45); color: var(--td-bad); }
      .od-btn--back:hover:not(:disabled) { background: rgba(244, 63, 94, 0.1); }
      :host-context(.light) .od-btn--back { color: var(--td-bad); }
      .od-btn--danger { background: #a92547; color: #fff; }
      .od-btn--danger:hover:not(:disabled) { background: #8c1d3a; }
      .od-btn--plain { background: transparent; border-color: var(--border-card); color: var(--text-secondary); }
      .od-btn--plain:hover { color: var(--text-primary); }

      .od-tag { font-size: 10px; padding: 1px 6px; border-radius: 4px; border: 1px solid var(--border-card); color: var(--text-muted); white-space: nowrap; }
      .od-backdrop { background: rgba(0, 0, 0, 0.55); }
      .od-dialog { background: var(--bg-card); border: 1px solid var(--border-card); box-shadow: 0 20px 50px rgba(0, 0, 0, 0.4); }

      .od-link { font-size: 11px; font-weight: 500; color: var(--td-accent-ink); cursor: pointer; background: none; border: none; padding: 0; }
      .od-link:hover:not(:disabled) { color: var(--td-accent-ink); }
      .od-outcome { font-weight: 500; white-space: nowrap; }
    `,
  ],
})
export class OracleDecisionComponent implements OnInit {
  private readonly api = inject(TalentDeskApiService);
  private readonly toast = inject(ToastService);
  protected readonly i18n = inject(TranslationService);

  readonly jobId = input.required<string>();
  readonly record = input.required<LocalHiringApplicantRecord>();
  /** The applicant as Oracle's answer left them (the page shows it). */
  readonly changed = output<LocalHiringApplicantRecord>();
  /** The applicant changed meanwhile (for example another person reviewed first): the page reads it again. */
  readonly stale = output<void>();
  /** Inside the applicant page's drawer, which has its own frame and title: no card around it, no title. */
  readonly bare = input(false);
  /**
   * Access by team (utils/team.ts actingRoles): the roles the person holds on the applicant; null when nothing limits
   * them. Without the screener role the screening card says who screens; without the reviewer role, who reviews.
   */
  readonly roles = input<ReadonlySet<TeamRole> | null>(null);
  readonly screenerNames = input<string[]>([]);
  readonly reviewerNames = input<string[]>([]);
  /** False while the hiring team is still being read: no screening or review form until the roles are known. */
  readonly teamReady = input(true);

  readonly verdicts: Array<{
    value: Verdict; en: string; ar: string; hintEn: string; hintAr: string; tone: 'good' | 'bad' | 'wait';
  }> = [
    {
      value: 'Suitable', en: 'Suitable', ar: 'مناسب', tone: 'good',
      hintEn: "The applicant meets the job's requirements. Oracle's status changes to Suitable once a reviewer approves it.",
      hintAr: 'المتقدم يستوفي متطلبات الوظيفة. تتغير الحالة في Oracle إلى "مناسب" بعد أن يعتمدها مراجع.',
    },
    {
      value: 'Unsuitable', en: 'Unsuitable', ar: 'غير مناسب', tone: 'bad',
      hintEn: "The applicant does not meet the job's requirements; choose Oracle's reason. Once a reviewer approves it, the applicant is rejected in Oracle.",
      hintAr: 'المتقدم لا يستوفي متطلبات الوظيفة؛ اختر سبب Oracle. بعد أن يعتمده مراجع يُرفض المتقدم في Oracle.',
    },
    {
      value: 'Correct Personal Data', en: 'More information needed', ar: 'مطلوب معلومات إضافية', tone: 'wait',
      hintEn: 'The applicant\'s details need correcting or completing first. Oracle records it as "Correct Personal Data" once a reviewer approves it.',
      hintAr: 'بيانات المتقدم تحتاج إلى تصحيح أو استكمال أولًا. يسجلها Oracle بحالة "تصحيح البيانات الشخصية" بعد أن يعتمدها مراجع.',
    },
  ];

  private readonly lookups = signal<HrLookups | null>(null);
  /** The email the person logged in sends under (GET /oracle/status), once read. */
  readonly me = signal<string | null>(null);
  readonly statusRead = signal(false);

  // The screener's card.
  readonly choice = signal<Verdict | null>(null);
  protected readonly reason = signal('');
  protected readonly comment = signal('');
  protected readonly preview = signal<OraclePreview | null>(null);
  protected readonly previewError = signal('');
  protected readonly previewLoading = signal(false);
  private previewRead = 0;
  /** "Screen again" after a verdict of More information needed was approved. */
  protected readonly rescreen = signal(false);

  // The reviewer's card.
  protected readonly reviewComment = signal('');
  protected readonly reviewPreview = signal<OraclePreview | null>(null);
  protected readonly reviewPreviewError = signal('');
  protected readonly reviewPreviewLoading = signal(false);
  private reviewRead = 0;

  protected readonly sending = signal(false);
  protected readonly confirming = signal<'screen' | ReviewAction | null>(null);
  protected readonly history = signal<OracleRequestRow[]>([]);
  protected readonly historyOpen = signal(false);

  protected readonly state = computed<ReviewState | null>(() => this.record().reviewState || null);
  protected readonly oracleStatus = computed(() => oracleStatusOf(this.record()));

  /** Where the applicant stands, with what it means (utils/status-info.ts). */
  readonly status = computed(() => screeningInfo(this.record(), this.i18n.language(), this.me()));

  /** The person logged in sent the screening verdict that waits: another person reviews it. */
  readonly mine = computed(() => {
    const s = this.state();
    return !!s && s.stage === 'review' && samePerson(this.me(), s.screening?.by || s.screenedBy);
  });

  /** The one card the applicant's step shows. */
  readonly card = computed<'screen' | 'mine' | 'review' | 'result' | 'loading'>(() => {
    const s = this.state();
    if (!s || s.stage === 'screening' || s.stage === 'sentBack') return 'screen';
    if (s.stage === 'review') {
      if (!this.statusRead()) return 'loading';
      return this.mine() ? 'mine' : 'review';
    }
    return this.rescreen() && s.canScreen ? 'screen' : 'result';
  });

  readonly mayScreen = computed(() => !this.roles() || this.roles()!.has('screener'));
  readonly mayReview = computed(() => !this.roles() || this.roles()!.has('reviewer'));

  /** The card shown: the step's own, or a note of who does it when the person may not. */
  readonly shownCard = computed<'screen' | 'mine' | 'review' | 'result' | 'loading' | 'screenGate' | 'reviewGate'>(() => {
    const card = this.card();
    if ((card === 'screen' || card === 'review') && !this.teamReady()) return 'loading';
    if (card === 'screen' && !this.mayScreen()) return 'screenGate';
    if (card === 'review' && !this.mayReview()) return 'reviewGate';
    return card;
  });

  protected gateText(role: TeamRole): string {
    const names = role === 'screener' ? this.screenerNames() : this.reviewerNames();
    const kind = role === 'screener' ? 'screen' : 'review';
    return names.length
      ? this.i18n.translate(`team.gate.${kind}`, { names: names.join(', ') })
      : this.i18n.translate(`team.gate.${kind}None`);
  }

  protected readonly problem = computed(() => {
    const p = this.state()?.problem;
    const info = problemInfo(p, this.i18n.language());
    if (!p || !info) return null;
    return { ...info, kind: p.kind, part: p.part || 'status', message: (p.message || '').trim() };
  });

  /** A request that did not go through can be sent again from the card it came from. */
  protected readonly canRetry = computed(() => {
    const p = this.problem();
    const role = this.record().hrRequest?.role;
    if (!p || p.part === 'gpa' || !role) return false;
    return role === 'screener' ? this.card() === 'screen' : this.card() === 'review';
  });

  private readonly aiMatchStatus = computed(() => this.record().hrRequest?.aiVerdict?.aiMatchStatus || this.record().aiMatchStatus);
  protected readonly evaluated = computed(() => aiEvaluated(this.aiMatchStatus()));

  protected readonly verdictTone = computed(() => verdictInfo(this.state()?.verdict, this.i18n.language()).tone);

  /** AI match, screener, review, result: each step's state and a short line. */
  protected readonly track = computed<TrackStep[]>(() => {
    const lang = this.i18n.language();
    const s = this.state();
    const ai = aiVerdictInfo(this.aiMatchStatus(), lang);
    const percent = this.evaluated() ? ` · ${this.i18n.translateNumbers(this.record().aiMatchPercent)}%` : '';
    const steps: Record<string, TrackStep> = {
      ai: { key: 'ai', name: this.tx('AI match', 'مطابقة الذكاء الاصطناعي'), detail: ai.label + percent, hint: ai.hint, state: 'done' },
      screener: { key: 'screener', name: this.tx('Screener', 'الفاحص'), detail: '', hint: '', state: 'upcoming' },
      review: { key: 'review', name: this.tx('Review', 'المراجعة'), detail: '', hint: '', state: 'upcoming' },
      result: { key: 'result', name: this.tx('Result', 'النتيجة'), detail: '', hint: '', state: 'upcoming' },
    };
    const p = this.problem();
    const role = this.record().hrRequest?.role;
    const failed = (who: string) => !!p && p.part !== 'gpa' && role === who;
    const verdict = this.verdictName(s?.verdict);
    const stage = s?.stage || 'screening';
    if (stage === 'screening' || stage === 'sentBack' || this.card() === 'screen') {
      steps['screener'].state = failed('screener') ? 'problem' : 'current';
      steps['screener'].detail = failed('screener') ? p!.label : this.tx('Waiting for a verdict', 'بانتظار القرار');
      if (stage === 'sentBack') {
        steps['review'].state = 'back';
        steps['review'].detail = this.tx('Sent back', 'أُعيد') + this.byShort(s?.review);
      }
      if (stage === 'done') {
        steps['result'].state = 'done';
        steps['result'].detail = this.outcomeName(s?.outcome);
      }
    } else if (stage === 'review') {
      steps['screener'].state = 'done';
      steps['screener'].detail = verdict + this.byShort(s?.screening);
      steps['review'].state = failed('reviewer') ? 'problem' : 'current';
      steps['review'].detail = failed('reviewer')
        ? p!.label
        : this.mine()
          ? this.tx('Another person reviews it', 'يراجعه شخص آخر')
          : this.tx('Waiting for review', 'بانتظار المراجعة');
    } else {
      const reviewedHere = !!s?.review;
      const verdictStep = isVerdictStatus(s?.outcome);
      steps['screener'].state = 'done';
      steps['review'].state = 'done';
      steps['result'].state = 'done';
      steps['screener'].detail = reviewedHere && s?.screening
        ? verdict + this.byShort(s.screening)
        : this.tx('In Oracle', 'في Oracle');
      steps['review'].detail = reviewedHere
        ? this.tx('Approved', 'معتمد') + this.byShort(s?.review)
        : this.tx('In Oracle', 'في Oracle');
      steps['result'].detail = this.outcomeName(s?.outcome);
      if (!verdictStep) steps['result'].hint = this.status().hint;
    }
    steps['screener'].hint = steps['screener'].hint || this.tx(
      'A screener sends a screening verdict with a comment for the reviewer.',
      'يرسل الفاحص قرار الفرز مع تعليق للمراجع.',
    );
    steps['review'].hint = steps['review'].hint || this.tx(
      'Another person approves the verdict or sends it back to screening. Oracle changes only after an approval.',
      'يعتمد شخص آخر القرار أو يعيده إلى الفرز. لا يتغير Oracle إلا بعد الاعتماد.',
    );
    steps['result'].hint = steps['result'].hint || this.tx('The status Oracle has once the review is done.', 'الحالة في Oracle بعد المراجعة.');
    return [steps['ai'], steps['screener'], steps['review'], steps['result']];
  });

  protected readonly reasons = computed(() => {
    const seen = new Set<string>();
    return (this.lookups()?.unsuitable_reasons || []).filter((r) => {
      if (!r.english || seen.has(r.english)) return false;
      seen.add(r.english);
      return true;
    });
  });

  /** A reason from Oracle's list in the page's language (Oracle's Arabic when its list has one). */
  protected reasonName(reason: string | null | undefined): string {
    const text = (reason || '').trim();
    if (this.i18n.language() !== 'ar') return text;
    const found = (this.lookups()?.unsuitable_reasons || []).find((r) => (r.english || '').trim().toLowerCase() === text.toLowerCase());
    return (found?.arabic || '').trim() || text;
  }

  /** What the screening verdict will send, in plain words: one sentence for the status, one for the GPA details, one
   *  per part not sent. */
  protected readonly summary = computed(() => {
    const p = this.preview();
    if (!p) return [];
    const lines: string[] = [];
    const comment = this.comment().trim();
    for (const req of p.requests) {
      const v = this.requestValue(req);
      if (req.part === 'status') {
        const from = this.oracleStatus() ? this.oracleStatusName(this.oracleStatus()) : '';
        const to = this.oracleName(v('proposedStatus'));
        const reason = v('unsuitableReason');
        const date = this.day(v('effectiveDate'));
        const score = v('aiScore');
        const stop = this.stop(comment);
        const scoreText = this.evaluated()
          ? this.tx(`The AI match sent with it is ${score || '0'}%.`, `نسبة مطابقة الذكاء الاصطناعي المرسلة معه ${score || '0'}%.`)
          : this.tx(
              `The AI match sent with it is ${score || '0'}% (the AI has not evaluated this applicant).`,
              `نسبة مطابقة الذكاء الاصطناعي المرسلة معه ${score || '0'}% (لم يقيّم الذكاء الاصطناعي هذا المتقدم).`,
            );
        lines.push(
          this.tx(
            `You're proposing to change application ${v('assignmentId')} (vacancy ${v('vacancyId')})` +
              `${from ? ` from ${from}` : ''} to ${to}${reason ? `, for the reason "${reason}"` : ''}, effective ${date}` +
              `${comment ? `, with your comment "${comment}"` : ''}${stop}${scoreText}`,
            `تقترح تغيير الطلب ${v('assignmentId')} (الشاغر ${v('vacancyId')})` +
              `${from ? ` من ${from}` : ''} إلى ${to}${reason ? `، للسبب "${reason}"` : ''}، اعتبارًا من ${date}` +
              `${comment ? `، مع تعليقك "${comment}"` : ''}${stop}${scoreText}`,
          ),
        );
      } else {
        const qualification = [v('qualificationType'), v('qualificationCategory')].filter(Boolean).join(' · ');
        lines.push(
          this.tx(
            `The GPA details go with it: GPA ${v('gpa')} from ${v('university')} (${v('gradCountry')}), graduated ` +
              `${this.day(v('graduationDate'))}, ${qualification}, major ${v('qualificationMajor')}.`,
            `وتُرسل معه بيانات المعدل: المعدل ${v('gpa')} من ${v('university')} (${v('gradCountry')})، التخرج ` +
              `${this.day(v('graduationDate'))}، ${qualification}، التخصص ${v('qualificationMajor')}.`,
          ),
        );
      }
    }
    for (const s of p.skipped) {
      lines.push(
        s.part === 'gpa'
          ? this.tx(`The GPA details are not sent: ${s.reason}`, `لن تُرسل بيانات المعدل: ${s.reason}`)
          : this.tx(`The status is not sent: ${s.reason}`, `لن تُرسل الحالة: ${s.reason}`),
      );
    }
    return lines;
  });

  /** What the review will send, in plain words. */
  protected readonly reviewSummary = computed(() => {
    const p = this.reviewPreview();
    const action = this.confirming();
    if (!p || (action !== 'A' && action !== 'SB')) return [];
    const lines: string[] = [];
    const comment = this.reviewComment().trim();
    const stop = this.stop(comment);
    const said = comment ? this.tx(`, with your comment "${comment}"`, `، مع تعليقك "${comment}"`) : '';
    for (const req of p.requests) {
      const v = this.requestValue(req);
      if (req.part === 'status') {
        const to = this.verdictName(v('proposedStatus'));
        const reason = v('unsuitableReason');
        const from = this.oracleStatus() ? this.oracleStatusName(this.oracleStatus()) : '';
        const app = this.tx(
          `application ${v('assignmentId')} (vacancy ${v('vacancyId')})`,
          `الطلب ${v('assignmentId')} (الشاغر ${v('vacancyId')})`,
        );
        if (action === 'A') {
          const rejected = (v('proposedStatus') || '').toLowerCase() === 'unsuitable'
            ? this.tx(' This rejects the applicant in Oracle.', ' وبهذا يُرفض المتقدم في Oracle.')
            : '';
          lines.push(
            this.tx(
              `You're approving the screening verdict ${to}${reason ? ` (reason "${reason}")` : ''} for ${app}${said}${stop}` +
                `Oracle changes the status${from ? ` from ${from}` : ''} to ${this.oracleName(v('proposedStatus'))}.${rejected}`,
              `تعتمد قرار الفرز ${to}${reason ? ` (السبب "${reason}")` : ''} لـ${app}${said}${stop}` +
                `يغيّر Oracle الحالة${from ? ` من ${from}` : ''} إلى ${this.oracleName(v('proposedStatus'))}.${rejected}`,
            ),
          );
        } else {
          lines.push(
            this.tx(
              `You're sending the screening verdict ${to} for ${app} back to screening${said}${stop}` +
                'Nothing changes in Oracle: it shows the request as Resent, and the applicant waits for a new screening verdict.',
              `تعيد قرار الفرز ${to} لـ${app} إلى الفرز${said}${stop}` +
                'لا يتغير شيء في Oracle: يظهر الطلب فيه كـ"أُعيد إرساله"، وينتظر المتقدم قرار فرز جديدًا.',
            ),
          );
        }
      } else {
        lines.push(
          action === 'A'
            ? this.tx(`The GPA details the screener sent are approved with it (GPA ${v('gpa')}).`, `وتُعتمد معه بيانات المعدل التي أرسلها الفاحص (المعدل ${v('gpa')}).`)
            : this.tx('The GPA details the screener sent go back with it.', 'وتُعاد معه بيانات المعدل التي أرسلها الفاحص.'),
        );
      }
    }
    for (const s of p.skipped) {
      lines.push(
        s.part === 'gpa'
          ? this.tx(`The GPA details are not part of this review: ${s.reason}`, `بيانات المعدل ليست ضمن هذه المراجعة: ${s.reason}`)
          : this.tx(`The status is not part of this review: ${s.reason}`, `الحالة ليست ضمن هذه المراجعة: ${s.reason}`),
      );
    }
    return lines;
  });

  protected readonly canSend = computed(
    () =>
      !!this.choice() &&
      !this.sending() &&
      !this.previewLoading() &&
      !this.previewError() &&
      !!this.preview()?.sendingEnabled &&
      !!this.preview()?.requests.length &&
      !!this.comment().trim() &&
      !this.commentNotEnglish() &&
      (this.choice() !== 'Unsuitable' || !!this.reason()),
  );

  protected readonly canReview = computed(
    () => !this.sending() && !!this.reviewComment().trim() && !this.reviewCommentNotEnglish(),
  );

  /** Oracle refuses a comment with Arabic letters (the backend's writeback check): the panel says so before Send. */
  protected readonly commentNotEnglish = computed(() => ARABIC_LETTERS.test(this.comment()));
  protected readonly reviewCommentNotEnglish = computed(() => ARABIC_LETTERS.test(this.reviewComment()));

  protected englishOnly(): string {
    return this.tx(
      'Oracle takes comments in English only: write this comment in English.',
      'يقبل Oracle التعليقات بالإنجليزية فقط: اكتب هذا التعليق بالإنجليزية.',
    );
  }

  // The confirm dialog.
  protected readonly dialogTitle = computed(() => {
    const mode = this.confirming();
    if (mode === 'A') return this.tx('Approve this screening verdict?', 'اعتماد قرار الفرز هذا؟');
    if (mode === 'SB') return this.tx('Send this verdict back to screening?', 'إعادة هذا القرار إلى الفرز؟');
    return this.tx('Send your screening verdict?', 'إرسال قرار الفرز؟');
  });

  protected readonly dialogNote = computed(() => {
    const mode = this.confirming();
    if (mode === 'A') return this.tx('Oracle changes the status as soon as it accepts the review.', 'يغيّر Oracle الحالة فور قبوله المراجعة.');
    if (mode === 'SB') return this.tx('The applicant returns to screening for a new verdict.', 'يعود المتقدم إلى الفرز لقرار جديد.');
    return this.tx(
      'A reviewer checks it next. The status in Oracle changes only after the review.',
      'يتحقق منه مراجع بعد ذلك. لا تتغير الحالة في Oracle إلا بعد المراجعة.',
    );
  });

  protected readonly dialogButton = computed(() => {
    const mode = this.confirming();
    if (this.sending()) return this.tx('Sending…', 'جارٍ الإرسال…');
    if (mode === 'A') return this.tx('Approve verdict', 'اعتماد القرار');
    if (mode === 'SB') return this.tx('Send back to screening', 'إعادة إلى الفرز');
    return this.tx('Send screening verdict', 'إرسال قرار الفرز');
  });

  protected readonly dialogButtonClass = computed(() => {
    const mode = this.confirming();
    return mode === 'A' ? 'od-btn--approve' : mode === 'SB' ? 'od-btn--danger' : 'od-btn--send';
  });

  protected readonly dialogLoading = computed(() => (this.confirming() === 'screen' ? this.previewLoading() : this.reviewPreviewLoading()));
  protected readonly dialogError = computed(() => (this.confirming() === 'screen' ? this.previewError() : this.reviewPreviewError()));
  protected readonly dialogLines = computed(() => (this.confirming() === 'screen' ? this.summary() : this.reviewSummary()));
  protected readonly dialogOff = computed(() => {
    const p = this.confirming() === 'screen' ? this.preview() : this.reviewPreview();
    return !!p && !p.sendingEnabled;
  });

  protected readonly dialogReady = computed(() => {
    const mode = this.confirming();
    if (mode === 'screen') return this.canSend();
    const p = this.reviewPreview();
    return (
      this.canReview() &&
      !this.reviewPreviewLoading() &&
      !this.reviewPreviewError() &&
      !!p?.sendingEnabled &&
      !!p?.requests.length
    );
  });

  // The cards' sentences.
  protected readonly screenIntro = computed(() =>
    this.tx(
      'Choose a verdict and say why. A reviewer checks it next; the status in Oracle changes only after the review.',
      'اختر قرارًا واذكر السبب. يتحقق منه مراجع بعد ذلك؛ ولا تتغير الحالة في Oracle إلا بعد المراجعة.',
    ),
  );

  protected readonly noEmailNote = computed(() =>
    this.tx(
      'Your account has no email, so nothing can be sent to Oracle from it.',
      'لا يوجد بريد إلكتروني لحسابك، فلا يمكن إرسال شيء إلى Oracle منه.',
    ),
  );

  protected readonly sentBackTitle = computed(() => {
    const review = this.state()?.review;
    const who = this.who(review?.by);
    const at = this.when(review?.at);
    const parts = [who ? this.tx(`by ${who}`, `بواسطة ${who}`) : '', at, review?.inOracle ? this.tx('in Oracle', 'في Oracle') : '']
      .filter(Boolean)
      .join(' · ');
    return this.tx('Sent back to screening', 'أُعيد إلى الفرز') + (parts ? ` ${parts}` : '');
  });

  protected readonly sentByLine = computed(() => {
    const screening = this.state()?.screening;
    const who = this.who(screening?.by);
    const at = this.when(screening?.at);
    return [who ? this.tx(`Sent by ${who}`, `أرسله ${who}`) : '', at].filter(Boolean).join(' · ');
  });

  protected readonly reviewExplain = computed(() => {
    const s = this.state();
    const to = this.oracleName(s?.verdict);
    const rejected = (s?.verdict || '').toLowerCase() === 'unsuitable';
    return this.tx(
      `Approve: Oracle changes the status to ${to}${rejected ? ', which rejects the applicant' : ''}. ` +
        'Send back: the applicant returns to screening, and nothing changes in Oracle.',
      `الاعتماد: يغيّر Oracle الحالة إلى ${to}${rejected ? '، وبهذا يُرفض المتقدم' : ''}. ` +
        'الإعادة: يعود المتقدم إلى الفرز، ولا يتغير شيء في Oracle.',
    );
  });

  protected readonly resultLines = computed(() => {
    const s = this.state();
    if (!s) return [];
    const lines: string[] = [];
    const outcome = (s.outcome || '').trim();
    const name = this.outcomeName(outcome);
    if (s.review) {
      if (s.screening) {
        const who = this.who(s.screening.by);
        const where = s.screening.inOracle ? this.tx(' in Oracle', ' في Oracle') : '';
        lines.push(
          this.tx(
            `Screening verdict ${this.verdictName(s.verdict)}${who ? ` sent by ${who}` : ''}${where}${s.screening.at ? ` · ${this.when(s.screening.at)}` : ''}.`,
            `قرار الفرز ${this.verdictName(s.verdict)}${who ? ` أرسله ${who}` : ''}${where}${s.screening.at ? ` · ${this.when(s.screening.at)}` : ''}.`,
          ),
        );
      }
      const reviewer = this.who(s.review.by);
      lines.push(
        s.review.inOracle && !reviewer
          ? this.tx('Approved in Oracle (Oracle does not name the reviewer).', 'اعتُمد في Oracle (لا يذكر Oracle اسم المراجع).')
          : this.tx(
              `Approved${reviewer ? ` by ${reviewer}` : ''}${s.review.at ? ` · ${this.when(s.review.at)}` : ''}.`,
              `اعتمده${reviewer ? ` ${reviewer}` : ''}${s.review.at ? ` · ${this.when(s.review.at)}` : ''}.`,
            ),
      );
    }
    if (s.reason) {
      lines.push(this.tx(`Reason: ${this.reasonName(s.reason)}.`, `السبب: ${this.reasonName(s.reason)}.`));
    }
    if (isVerdictStatus(outcome)) {
      if (!s.review) {
        lines.push(this.tx('The screening verdict was approved in Oracle itself.', 'اعتُمد قرار الفرز في Oracle نفسه.'));
      }
      const lower = outcome.toLowerCase();
      lines.push(
        lower === 'unsuitable'
          ? this.tx('Oracle has the status Unsuitable: the applicant is rejected.', 'الحالة في Oracle "غير مناسب": رُفض المتقدم.')
          : lower === 'correct personal data'
            ? this.tx(
                'Oracle has the status Correct Personal Data. Once the applicant\'s details are corrected, screen them again.',
                'الحالة في Oracle "تصحيح البيانات الشخصية". بعد تصحيح بيانات المتقدم، افرزه مرة أخرى.',
              )
            : this.tx(`Oracle has the status ${name}.`, `الحالة في Oracle "${name}".`),
      );
    } else {
      lines.push(
        this.tx(
          `This application has moved past screening in Oracle (status ${name || '—'}). Nothing more is sent from here.`,
          `تجاوز هذا الطلب مرحلة الفرز في Oracle (الحالة ${name || '—'}). لا يُرسل شيء آخر من هنا.`,
        ),
      );
    }
    return lines;
  });

  /** Every step with who did it: this app's requests, and the steps done in Oracle itself. */
  protected readonly historyLines = computed<HistoryLine[]>(() => {
    const s = this.state();
    const lines: HistoryLine[] = [];
    if (s?.screening?.inOracle) {
      const reason = s.reason ? ` (${this.reasonName(s.reason)})` : '';
      lines.push(this.oracleLine('oracle-screening', s.screening, `${this.tx('Screening verdict', 'قرار الفرز')}: ${this.verdictName(s.verdict)}${reason}`));
    }
    if (s?.review?.inOracle) {
      const what = s.review.action === 'SB' ? this.tx('Send back', 'إعادة') : this.tx('Approve', 'اعتماد');
      lines.push(this.oracleLine('oracle-review', s.review, `${this.tx('Review', 'المراجعة')}: ${what}`));
    }
    for (const row of this.history()) {
      const sent = (row.record || {}) as Record<string, unknown>;
      const part = row.part === 'gpa' ? ` · ${this.tx('GPA details', 'بيانات المعدل')}` : '';
      const what =
        row.role === 'reviewer'
          ? `${this.tx('Review', 'المراجعة')}: ${row.reviewerAction === 'SB' ? this.tx('Send back', 'إعادة') : this.tx('Approve', 'اعتماد')}`
          : `${this.tx('Screening verdict', 'قرار الفرز')}: ${this.verdictName(row.proposedStatus)}`;
      lines.push({
        id: row.id,
        at: row.createdAt,
        what: what + part,
        by: this.who(row.requestedBy || row.oracleUser),
        comment: row.part === 'gpa' ? '' : String(sent['recComment'] ?? sent['comment'] ?? '').trim(),
        outcome: this.outcomeLabel(row.outcome),
        tone: this.outcomeTone(row.outcome),
        hint: this.outcomeHint(row.outcome, row.role),
        message: row.outcome === 'accepted' ? '' : (row.message || '').trim(),
        inOracle: false,
      });
    }
    return lines.sort((a, b) => (b.at || '').localeCompare(a.at || ''));
  });

  constructor() {
    // A new record (after a sync, Oracle's answer, or a background reload) reads the history again; a step that
    // moved meanwhile closes what belonged to the step before.
    effect(() => {
      const stage = this.state()?.stage;
      untracked(() => {
        void this.readHistory();
        if (stage !== 'done') this.rescreen.set(false);
        const mode = this.confirming();
        if ((mode === 'A' || mode === 'SB') && stage !== 'review') this.confirming.set(null);
        if (mode === 'screen' && this.card() !== 'screen') this.confirming.set(null);
      });
    });
  }

  async ngOnInit() {
    // Oracle's lists come from BigQuery and can take long: the card does not wait for them. Without them the Unsuitable
    // reasons are empty; the summary says why a verdict cannot go.
    void firstValueFrom(this.api.getHrLookups())
      .then((lookups) => this.lookups.set(lookups))
      .catch(() => undefined);
    try {
      const status = await firstValueFrom(this.api.getHrStatus());
      this.me.set((status.oracleUser || '').trim() || null);
      this.hrDataDay.set(status.lastSync?.report?.hrDataAsOf || null);
    } catch {
      // Without the login's email every step reads as someone else's; the server still refuses one's own review.
    } finally {
      this.statusRead.set(true);
    }
  }

  /** The day of Oracle's copy the last sync read, in the page's language. */
  private readonly hrDataDay = signal<string | null>(null);
  protected readonly hrAsOf = computed(() => dayLabel(this.hrDataDay(), this.i18n.language()));

  protected tx(en: string, ar: string): string {
    return this.i18n.language() === 'ar' ? ar : en;
  }

  /** The hover of the Oracle status: what the status means, then where it comes from. */
  protected oracleStatusHint(): string {
    const lang = this.i18n.language();
    return [oracleStatusInfo(this.oracleStatus(), lang).hint, oracleApplicationStatusHint(lang)].filter(Boolean).join('\n\n');
  }

  /** An Oracle status in the page's words (utils/status-info.ts names all 23 of Oracle's). */
  protected oracleStatusName(status: string | null | undefined): string {
    return oracleStatusInfo(status, this.i18n.language()).label;
  }

  /** A screening verdict in the pages' words ("Correct Personal Data" is "More information needed"). */
  protected verdictName(status: string | null | undefined): string {
    return verdictInfo(status, this.i18n.language()).label;
  }

  /** A verdict with the status Oracle sets for it where the names differ (More information needed is Correct
   *  Personal Data in Oracle). */
  private oracleName(status: string | null | undefined): string {
    const name = this.verdictName(status);
    return (status || '').trim().toLowerCase() === 'correct personal data'
      ? this.tx(`${name} (Correct Personal Data in Oracle)`, `${name} (Correct Personal Data في Oracle)`)
      : name;
  }

  /** The status a finished applicant has in Oracle, in the pages' words. */
  private outcomeName(outcome: string | null | undefined): string {
    return (outcome || '').trim() ? this.verdictName(outcome) : '';
  }

  /** Who did a step: "you" for the person logged in. */
  protected who(by: string | null | undefined): string {
    const name = (by || '').trim();
    if (!name) return '';
    return samePerson(this.me(), name) ? this.tx('you', 'أنت') : name;
  }

  /** " · who", short enough for the steps (the part of an email before the @). */
  private byShort(step: ReviewStep | null | undefined): string {
    if (!step) return '';
    const name = (step.by || '').trim();
    if (!name) return step.inOracle ? ` · ${this.tx('in Oracle', 'في Oracle')}` : '';
    const who = samePerson(this.me(), name) ? this.tx('you', 'أنت') : name.split('@')[0];
    return ` · ${who}`;
  }

  protected when(iso: string | null | undefined): string {
    if (!iso) return '';
    const at = new Date(iso);
    if (Number.isNaN(at.getTime())) return iso;
    return at.toLocaleString(this.i18n.language() === 'ar' ? 'ar-KW' : 'en-GB', {
      day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kuwait',
    });
  }

  /** A date (YYYY-MM-DD) in words: 6 Dec 2026. */
  private day(iso: string): string {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
    if (!m) return iso;
    const at = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return at.toLocaleDateString(this.i18n.language() === 'ar' ? 'ar-KW' : 'en-GB', {
      day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
    });
  }

  /** No second full stop after a comment that ends with one. */
  private stop(comment: string): string {
    return comment && /[.!?؟]$/.test(comment) ? ' ' : '. ';
  }

  /** One value of the applicant record a previewed request carries. */
  private requestValue(req: OraclePreview['requests'][number]): (key: string) => string {
    const rec = (((req['request'] as Record<string, unknown>)?.['applicants'] as Array<Record<string, unknown>>) || [])[0] || {};
    return (key: string) => {
      const value = rec[key];
      return value === null || value === undefined || value === '' ? '' : String(value);
    };
  }

  choose(d: Verdict | string) {
    const found = this.verdicts.find((v) => v.value.toLowerCase() === String(d || '').toLowerCase());
    if (!found) return;
    this.choice.set(found.value);
    if (found.value !== 'Unsuitable') this.reason.set('');
    void this.readPreview();
  }

  protected setReason(value: string) {
    this.reason.set(value);
    void this.readPreview();
  }

  protected clear() {
    this.choice.set(null);
    this.reason.set('');
    this.comment.set('');
    this.preview.set(null);
    this.previewError.set('');
    this.confirming.set(null);
  }

  /** The request that did not go through, filled in again as it was sent. */
  protected retry() {
    const req = this.record().hrRequest || {};
    const last = this.history().find((r) => r.part === 'status' && r.role === req.role);
    const sent = (last?.record || {}) as Record<string, unknown>;
    const said = String(sent['recComment'] ?? sent['comment'] ?? req.comment ?? '').trim();
    if (req.role === 'screener') {
      this.comment.set(said);
      this.reason.set(String(sent['unsuitableReason'] ?? ''));
      this.choose(String(req.proposedStatus || sent['proposedStatus'] || ''));
    } else if (req.role === 'reviewer') {
      this.reviewComment.set(said);
      void this.openReview(req.reviewerAction === 'SB' ? 'SB' : 'A');
    }
  }

  private async readPreview() {
    const choice = this.choice();
    if (!choice) return;
    if (choice === 'Unsuitable' && !this.reason()) {
      this.preview.set(null);
      this.previewError.set(this.tx('Choose a reason first.', 'اختر سببًا أولًا.'));
      return;
    }
    const read = ++this.previewRead;
    this.previewLoading.set(true);
    this.previewError.set('');
    try {
      const preview = await firstValueFrom(
        this.api.getOraclePreview(this.jobId(), this.record().id, choice, this.reason() || undefined),
      );
      if (read !== this.previewRead) return;
      this.preview.set(preview);
    } catch (err) {
      if (read !== this.previewRead) return;
      this.preview.set(null);
      this.previewError.set(errorDetail(err) || this.tx('The verdict could not be checked.', 'تعذر التحقق من القرار.'));
    } finally {
      if (read === this.previewRead) this.previewLoading.set(false);
    }
  }

  protected async openReview(action: ReviewAction) {
    if (!this.reviewComment().trim()) return;
    this.confirming.set(action);
    const read = ++this.reviewRead;
    this.reviewPreview.set(null);
    this.reviewPreviewLoading.set(true);
    this.reviewPreviewError.set('');
    try {
      const preview = await firstValueFrom(
        this.api.getOraclePreview(this.jobId(), this.record().id, this.state()?.verdict || 'Suitable', undefined, undefined, action),
      );
      if (read !== this.reviewRead) return;
      this.reviewPreview.set(preview);
    } catch (err) {
      if (read !== this.reviewRead) return;
      this.reviewPreviewError.set(errorDetail(err) || this.tx('The review could not be checked.', 'تعذر التحقق من المراجعة.'));
    } finally {
      if (read === this.reviewRead) this.reviewPreviewLoading.set(false);
    }
  }

  protected confirm() {
    const mode = this.confirming();
    if (mode === 'screen') void this.send();
    else if (mode === 'A' || mode === 'SB') void this.sendReview(mode);
  }

  protected async send() {
    const choice = this.choice();
    if (!choice || !this.canSend()) return;
    this.confirming.set(null);
    this.sending.set(true);
    try {
      const res = await firstValueFrom(
        this.api.sendScreenerDecision(this.jobId(), this.record().id, {
          proposedStatus: choice,
          unsuitableReason: this.reason() || undefined,
          comment: this.comment().trim(),
        }),
      );
      if (res.applicant) this.changed.emit(res.applicant);
      if (this.statusAccepted(res)) {
        this.clear();
        this.rescreen.set(false);
        this.toast.show(this.tx('Screening verdict sent; it waits for review.', 'أُرسل قرار الفرز؛ وهو بانتظار المراجعة.'), 'success');
      } else {
        this.toast.show(res.note || this.tx('Oracle did not accept the screening verdict.', 'لم يقبل Oracle قرار الفرز.'), 'error');
      }
    } catch (err) {
      this.failed(err, this.tx('The screening verdict could not be sent.', 'تعذر إرسال قرار الفرز.'));
    } finally {
      this.sending.set(false);
      void this.readHistory();
    }
  }

  protected async sendReview(action: ReviewAction) {
    if (!this.dialogReady()) return;
    this.confirming.set(null);
    this.sending.set(true);
    try {
      const res = await firstValueFrom(
        this.api.sendReview(this.jobId(), this.record().id, { action, comment: this.reviewComment().trim() }),
      );
      if (res.applicant) this.changed.emit(res.applicant);
      if (this.statusAccepted(res)) {
        this.reviewComment.set('');
        this.toast.show(
          action === 'A'
            ? this.tx('Verdict approved; Oracle has the new status.', 'اعتُمد القرار؛ وأصبحت الحالة الجديدة في Oracle.')
            : this.tx('Sent back to screening.', 'أُعيد إلى الفرز.'),
          'success',
        );
      } else {
        this.toast.show(res.note || this.tx('Oracle did not accept the review.', 'لم يقبل Oracle المراجعة.'), 'error');
      }
    } catch (err) {
      this.failed(err, this.tx('The review could not be sent.', 'تعذر إرسال المراجعة.'));
    } finally {
      this.sending.set(false);
      void this.readHistory();
    }
  }

  private statusAccepted(res: OracleSendResult): boolean {
    const status = (res.parts || []).find((p) => p.part === 'status');
    return status ? status.outcome === 'accepted' : res.outcome === 'accepted';
  }

  /** A refusal from this app (for example someone else reviewed first): the page reads the applicant again. */
  private failed(err: unknown, fallback: string) {
    this.toast.show(errorDetail(err) || fallback, 'error');
    const code = (err as { status?: number } | null)?.status;
    if (code === 409 || code === 403) this.stale.emit();
  }

  private async readHistory() {
    try {
      const res = await firstValueFrom(this.api.getOracleRequests(this.jobId(), this.record().id));
      this.history.set(res.requests || []);
    } catch {
      // The list stays as it was; the next record reads it again.
    }
  }

  private oracleLine(id: string, step: ReviewStep, what: string): HistoryLine {
    return {
      id,
      at: step.at || null,
      what,
      by: this.who(step.by),
      comment: (step.comment || '').trim(),
      outcome: '',
      tone: 'plain',
      hint: '',
      message: '',
      inOracle: true,
    };
  }

  private outcomeTone(outcome: string): string {
    if (outcome === 'accepted') return 'good';
    if (outcome === 'refused' || outcome === 'not_sent') return 'bad';
    if (outcome === 'skipped') return 'plain';
    return 'wait';
  }

  private outcomeLabel(outcome: string): string {
    const labels: Record<string, [string, string]> = {
      accepted: ['Accepted by Oracle', 'قبله Oracle'],
      refused: ['Not accepted by Oracle', 'لم يقبله Oracle'],
      unknown: ['No answer from Oracle', 'لا رد من Oracle'],
      not_sent: ['Not sent', 'لم يُرسل'],
      sending: ['Sending', 'قيد الإرسال'],
      skipped: ['Not sent', 'لم يُرسل'],
    };
    const label = labels[outcome];
    return label ? this.tx(label[0], label[1]) : outcome;
  }

  private outcomeHint(outcome: string, role: string): string {
    const accepted: [string, string] =
      role === 'reviewer'
        ? ['Oracle took the review.', 'استلم Oracle المراجعة.']
        : ['Oracle took the screening verdict; it waits for review.', 'استلم Oracle قرار الفرز؛ وهو بانتظار المراجعة.'];
    const hints: Record<string, [string, string]> = {
      accepted,
      refused: ['Oracle checked the request and did not accept it; nothing changed in Oracle.', 'تحقق Oracle من الطلب ولم يقبله؛ لم يتغير شيء في Oracle.'],
      unknown: ['Oracle gave no clear answer; the next sync from Oracle shows whether it arrived.', 'لم يرد Oracle ردًا واضحًا؛ المزامنة التالية من Oracle تبيّن هل وصل.'],
      not_sent: ['The request never reached Oracle; nothing changed in Oracle.', 'لم يصل الطلب إلى Oracle؛ لم يتغير شيء في Oracle.'],
      sending: ['The request is being sent right now.', 'يُرسل الطلب الآن.'],
      skipped: ['This part was not sent; the reason is beside it.', 'لم يُرسل هذا الجزء؛ السبب بجانبه.'],
    };
    const hint = hints[outcome];
    return hint ? this.tx(hint[0], hint[1]) : '';
  }
}
