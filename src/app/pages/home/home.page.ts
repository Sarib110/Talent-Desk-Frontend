import { Component, inject, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { RecruitmentDataService, docsReceivedOf, withDocumentsFirst } from '../../services/recruitment-data.service';
import { ScreeningActionRow } from '../../services/recruitment-data.service';
import { StatusTone, problemInfo, verdictInfo } from '../../utils/status-info';
import { dayLabel } from '../../utils/day';

/** The home page's task cards, by their `data-section`. */
export type RequiredActionGroup = 'screen' | 'review' | 'cvs' | 'onboarding';

export interface AgentProgressSegment {
  percent: number;
  colorClass: string;
}

export interface AgentLegendItem {
  count: number;
  total?: number;
  labelKey: string;
  dotColorClass: string;
}

export interface RecruitmentAgentCard {
  id: 'cv-extraction' | 'local-hiring' | 'onboarding';
  titleKey: string;
  descriptionKey: string;
  accent: 'blue' | 'green' | 'violet';
  primaryMetric: { value: number; labelKey: string; colorClass: string };
  secondaryMetric: { value: number; labelKey: string; colorClass: string };
  segments: AgentProgressSegment[];
  legends: AgentLegendItem[];
}

@Component({
  selector: 'app-home-page',
  standalone: true,
  imports: [CommonModule, TranslatePipe],
  templateUrl: './home.page.html',
  styles: [`
    .agent-card {
      background: var(--bg-card);
      border: 1px solid var(--border-card);
      transition: border-color 0.2s ease, transform 0.2s ease, background-color 0.2s ease;
    }

    .agent-card--blue {
      background: linear-gradient(135deg, rgba(13, 126, 204, 0.12) 0%, var(--bg-card) 55%);
    }

    .agent-card--green {
      background: linear-gradient(135deg, rgba(16, 185, 129, 0.12) 0%, var(--bg-card) 55%);
    }

    .agent-card--violet {
      background: linear-gradient(135deg, rgba(139, 92, 246, 0.12) 0%, var(--bg-card) 55%);
    }

    .agent-card:hover {
      border-color: rgba(255, 255, 255, 0.18);
    }

    :host-context(.light) .agent-card--blue {
      background: linear-gradient(135deg, rgba(13, 126, 204, 0.07) 0%, var(--bg-card) 60%);
    }

    :host-context(.light) .agent-card--green {
      background: linear-gradient(135deg, rgba(16, 185, 129, 0.07) 0%, var(--bg-card) 60%);
    }

    :host-context(.light) .agent-card--violet {
      background: linear-gradient(135deg, rgba(139, 92, 246, 0.07) 0%, var(--bg-card) 60%);
    }

    :host-context(.light) .agent-card:hover {
      border-color: #64748b;
    }

    .required-actions-shell {
      background: radial-gradient(circle at 0% 0%, rgba(245, 158, 11, 0.08) 0%, rgba(255, 255, 255, 0.02) 45%, rgba(255, 255, 255, 0.015) 100%), var(--bg-card);
      border: 1px solid var(--border-card);
    }

    :host-context(.light) .required-actions-shell {
      background: linear-gradient(180deg, rgba(245, 158, 11, 0.05) 0%, #f8fafc 100%);
    }

    /* Pale amber on white is hard to read: the light theme's pill is a darker amber. */
    :host-context(.light) .pending-pill {
      background: #fef3c7;
      border-color: #fcd34d;
    }

    :host-context(.light) .pending-pill span {
      color: #b45309;
    }

    /* The task cards: each in its agent's colour (General Hiring blue, Local Hiring green, Onboarding violet, as the
       agent cards above), the rest grey; tags carry the statuses' colours. */
    .task-card {
      --accent: #38a3eb;
      --accent-rgb: 13, 126, 204;
      background: linear-gradient(160deg, rgba(var(--accent-rgb), 0.07) 0%, rgba(255, 255, 255, 0.015) 45%);
      border: 1px solid var(--border-card);
    }
    .task-card[data-accent='green'] {
      --accent: #34d399;
      --accent-rgb: 16, 185, 129;
    }
    .task-card[data-accent='violet'] {
      --accent: #a78bfa;
      --accent-rgb: 139, 92, 246;
    }
    :host-context(.light) .task-card {
      --accent: #0b6cb3;
      background: linear-gradient(160deg, rgba(var(--accent-rgb), 0.06) 0%, #ffffff 45%);
    }
    :host-context(.light) .task-card[data-accent='green'] {
      --accent: #047857;
    }
    :host-context(.light) .task-card[data-accent='violet'] {
      --accent: #6d28d9;
    }

    .task-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      width: 34px;
      height: 34px;
      border-radius: 10px;
      background: rgba(var(--accent-rgb), 0.14);
      color: var(--accent);
    }
    .task-icon svg {
      width: 18px;
      height: 18px;
    }
    .task-agent {
      font-size: 10.5px;
      font-weight: 600;
      color: var(--accent);
    }
    .task-count {
      font-size: 22px;
      font-weight: 600;
      line-height: 1.1;
      color: var(--text-primary);
    }
    .task-count-zero {
      color: var(--text-muted);
    }

    .task-rows li + li {
      border-top: 1px solid var(--border-divider);
    }
    .task-row {
      display: flex;
      align-items: center;
      gap: 10px;
      width: calc(100% + 16px);
      margin-inline: -8px;
      padding: 8px;
      border-radius: 10px;
      text-align: start;
      cursor: pointer;
      transition: background-color 0.15s ease;
    }
    .task-row:hover {
      background: rgba(255, 255, 255, 0.045);
    }
    :host-context(.light) .task-row:hover {
      background: #f1f5f9;
    }
    .task-row:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: -2px;
    }
    .task-avatar {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      width: 28px;
      height: 28px;
      border-radius: 999px;
      background: rgba(var(--accent-rgb), 0.12);
      font-size: 10.5px;
      font-weight: 600;
      color: var(--accent);
    }
    .task-chevron {
      flex-shrink: 0;
      width: 14px;
      height: 14px;
      color: var(--text-muted);
    }

    .task-tag {
      flex-shrink: 0;
      padding: 1px 8px;
      border-radius: 999px;
      border: 1px solid var(--border-card);
      font-size: 10.5px;
      font-weight: 500;
      white-space: nowrap;
      color: var(--text-muted);
    }
    .task-tag[data-tone='good'] {
      border-color: rgba(16, 185, 129, 0.3);
      background: rgba(16, 185, 129, 0.12);
      color: #34d399;
    }
    .task-tag[data-tone='bad'] {
      border-color: rgba(244, 63, 94, 0.3);
      background: rgba(244, 63, 94, 0.12);
      color: #fb7185;
    }
    .task-tag[data-tone='wait'] {
      border-color: rgba(245, 158, 11, 0.3);
      background: rgba(245, 158, 11, 0.12);
      color: #fbbf24;
    }
    :host-context(.light) .task-tag[data-tone='good'] {
      color: #047857;
    }
    :host-context(.light) .task-tag[data-tone='bad'] {
      color: #be123c;
    }
    :host-context(.light) .task-tag[data-tone='wait'] {
      color: #b45309;
    }

    .task-all {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      align-self: flex-start;
      margin-top: auto;
      padding-top: 8px;
      font-size: 11.5px;
      font-weight: 500;
      color: var(--accent);
      cursor: pointer;
    }
    .task-all:hover {
      text-decoration: underline;
    }
    .task-empty {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-top: 12px;
      font-size: 12px;
      color: var(--text-muted);
    }
    .task-empty svg {
      flex-shrink: 0;
      width: 16px;
      height: 16px;
      color: var(--accent);
    }

    /* Oracle's refusals: one quiet line in the cards' neutral style; only its small icon is red. */
    .oracle-note {
      background: rgba(255, 255, 255, 0.02);
      border: 1px solid var(--border-card);
    }
    :host-context(.light) .oracle-note {
      background: #ffffff;
    }
    .oracle-note-icon {
      flex-shrink: 0;
      width: 15px;
      height: 15px;
      color: #fb7185;
    }
    :host-context(.light) .oracle-note-icon {
      color: #e11d48;
    }
    .oracle-name {
      font-weight: 500;
      color: var(--text-primary);
      cursor: pointer;
    }
    .oracle-name:hover {
      text-decoration: underline;
    }

    .arrow-circle-btn {
      background: rgba(255, 255, 255, 0.04);
      border: 1px solid rgba(255, 255, 255, 0.08);
      color: var(--text-secondary);
      transition: all 0.15s ease;
    }

    .arrow-circle-btn:hover {
      background: rgba(255, 255, 255, 0.1);
      color: var(--text-primary);
      border-color: rgba(255, 255, 255, 0.2);
    }

    :host-context(.light) .arrow-circle-btn {
      background: #f1f5f9;
      border-color: #cbd5e1;
      color: #475569;
    }

    :host-context(.light) .arrow-circle-btn:hover {
      background: #e2e8f0;
      color: #0f172a;
    }
  `],
})
export class HomePage {
  translationService = inject(TranslationService);
  dataService = inject(RecruitmentDataService);
  private router = inject(Router);

  readonly agentCards = computed<RecruitmentAgentCard[]>(() => {
    const share = (count: number, total: number) => (total ? (count / total) * 100 : 0);

    const batches = this.dataService.cvBatches();
    const batchesNeedReview = batches.filter((b) => b.status === 'Needs Review').length;
    const batchesCompleted = batches.filter((b) => b.status === 'Completed').length;
    const batchesProcessing = batches.filter((b) => b.status === 'Processing').length;

    // The jobs come with their applicant counts, not their applicants (a Oracle vacancy can hold thousands).
    const jobs = this.dataService.localHiringJobs();
    const sum = (key: 'total' | 'matching' | 'review' | 'notMatching') =>
      jobs.reduce((acc, j) => acc + (j.applicantStats?.[key] ?? 0), 0);
    const totalApps = sum('total');
    const approvedCount = sum('matching');
    const reviewAppsCount = sum('review');
    const notMatchingCount = sum('notMatching');

    const onboardingList = this.dataService.onboardingCandidates();
    const hiresCompleted = onboardingList.filter((c) => c.status === 'Completed').length;
    const hiresInProgress = onboardingList.filter((c) => c.status === 'In Progress').length;
    const hiresOverdue = onboardingList.filter((c) => c.status === 'Overdue').length;

    // Each bar is its whole total split by status, and its legend names every colour in it (a status with none
    // has no part of the bar and no legend item).
    const shown = (items: AgentLegendItem[]) => items.filter((item) => item.count > 0);
    return [
      {
        id: 'cv-extraction',
        titleKey: 'home.agents.cvExtraction.title',
        descriptionKey: 'home.agents.cvExtraction.description',
        accent: 'blue',
        primaryMetric: { value: batches.length, labelKey: 'home.agents.cvExtraction.metric1Label', colorClass: 'text-sky-400' },
        secondaryMetric: { value: batchesNeedReview, labelKey: 'home.agents.cvExtraction.metric2Label', colorClass: 'text-amber-400' },
        segments: [
          { percent: share(batchesCompleted, batches.length), colorClass: 'bg-emerald-400' },
          { percent: share(batchesNeedReview, batches.length), colorClass: 'bg-amber-400' },
          { percent: share(batchesProcessing, batches.length), colorClass: 'bg-sky-400' },
        ],
        legends: shown([
          { count: batchesCompleted, labelKey: 'home.agents.cvExtraction.completedWord', dotColorClass: 'bg-emerald-400' },
          { count: batchesNeedReview, labelKey: 'home.agents.cvExtraction.needReviewWord', dotColorClass: 'bg-amber-400' },
          { count: batchesProcessing, labelKey: 'home.agents.cvExtraction.processingWord', dotColorClass: 'bg-sky-400' },
        ]),
      },
      {
        id: 'local-hiring',
        titleKey: 'home.agents.localHiring.title',
        descriptionKey: 'home.agents.localHiring.description',
        accent: 'green',
        primaryMetric: { value: jobs.length, labelKey: 'home.agents.localHiring.metric1Label', colorClass: 'text-emerald-400' },
        secondaryMetric: { value: totalApps, labelKey: 'home.agents.localHiring.metric2Label', colorClass: 'text-[var(--text-primary)]' },
        segments: [
          { percent: share(approvedCount, totalApps), colorClass: 'bg-emerald-400' },
          { percent: share(reviewAppsCount, totalApps), colorClass: 'bg-amber-400' },
          { percent: share(notMatchingCount, totalApps), colorClass: 'bg-rose-500' },
        ],
        legends: shown([
          { count: approvedCount, labelKey: 'home.agents.localHiring.approvedWord', dotColorClass: 'bg-emerald-400' },
          { count: reviewAppsCount, labelKey: 'home.agents.localHiring.needReviewWord', dotColorClass: 'bg-amber-400' },
          { count: notMatchingCount, labelKey: 'home.agents.localHiring.notMatchingWord', dotColorClass: 'bg-rose-500' },
        ]),
      },
      {
        id: 'onboarding',
        titleKey: 'home.agents.onboarding.title',
        descriptionKey: 'home.agents.onboarding.description',
        accent: 'violet',
        primaryMetric: { value: onboardingList.length, labelKey: 'home.agents.onboarding.metric1Label', colorClass: 'text-violet-400' },
        secondaryMetric: { value: hiresInProgress, labelKey: 'home.agents.onboarding.metric2Label', colorClass: 'text-amber-400' },
        segments: [
          { percent: share(hiresCompleted, onboardingList.length), colorClass: 'bg-emerald-400' },
          { percent: share(hiresInProgress, onboardingList.length), colorClass: 'bg-amber-400' },
          { percent: share(hiresOverdue, onboardingList.length), colorClass: 'bg-rose-500' },
        ],
        legends: shown([
          { count: hiresCompleted, labelKey: 'home.agents.onboarding.completedWord', dotColorClass: 'bg-emerald-400' },
          { count: hiresInProgress, labelKey: 'home.agents.onboarding.inProgressWord', dotColorClass: 'bg-amber-400' },
          { count: hiresOverdue, labelKey: 'home.agents.onboarding.overdueWord', dotColorClass: 'bg-rose-500' },
        ]),
      },
    ];
  });

  /** Rows each task card shows; its agent page has them all. */
  readonly shownRows = 3;

  /** A number in the page's language. */
  num(value: number): string {
    return this.translationService.translateNumbers(value);
  }

  /** The first letters of a name's first two words, for its round badge. */
  initials(name: string): string {
    return (name || '').trim().split(/\s+/).slice(0, 2).map((word) => word.charAt(0)).join('').toUpperCase();
  }

  /** The job an applicant applied for, in the page's language (its reference code when it has no title). */
  private jobOf(row: { referenceCode?: string; jobTitle?: string | null; jobTitleAr?: string | null }): string {
    const ar = this.translationService.language() === 'ar';
    return ((ar ? row.jobTitleAr || row.jobTitle : row.jobTitle) || row.referenceCode || '').trim();
  }

  /** Applicants whose latest request Oracle did not take: shown once, above the tasks (the server keeps them out
   *  of the screening and review lists). */
  readonly oracleProblems = computed(() => {
    const lang = this.translationService.language();
    const list = this.dataService.localHiringActions().problems;
    const rows = (list?.rows || []).map((row) => {
      const info = problemInfo(row.problem, lang);
      const message = (row.problem?.message || row.oracleNote || '').trim();
      return {
        id: row.id,
        name: row.name,
        route: ['/local-hiring', row.jobId, 'applicant', row.id],
        hint: [this.jobOf(row), (message && lang !== 'ar' ? message : info?.label) || ''].filter(Boolean).join(' · '),
      };
    });
    return { rows, total: Math.max(list?.total ?? 0, rows.length) };
  });

  /**
   * The four tasks, each person in one of them only: Local Hiring's screening (sent-back verdicts first) and
   * review, General Hiring's CVs to check and Onboarding's profiles to complete. Every row reads the same way: the
   * name, then "job · date or progress", and a coloured tag only when something stands out.
   */
  readonly taskCards = computed<TaskCard[]>(() => {
    const lang = this.translationService.language();
    const ar = lang === 'ar';
    const t = (key: string, params?: Record<string, string>) => this.translationService.translate(key, params);
    const n = (value: number) => this.num(value);
    const day = (value: string | null | undefined) => dayLabel(value, lang);
    const line = (...parts: string[]) => parts.filter(Boolean).join(' · ');
    const actions = this.dataService.localHiringActions();
    const applicantRoute = (row: { jobId: string; id: string }) => ['/local-hiring', row.jobId, 'applicant', row.id];

    const screenRow = (row: ScreeningActionRow, sentBack: boolean): ActionRow => ({
      id: row.id,
      name: row.name,
      route: applicantRoute(row),
      detail: line(this.jobOf(row), day(row.appliedOn) ? t('home.tasks.applied', { day: day(row.appliedOn) }) : ''),
      tag: sentBack ? { label: t('home.tasks.sentBack'), tone: 'wait' } : undefined,
      hint: sentBack && row.verdict ? t('home.tasks.wasVerdict', { verdict: verdictInfo(row.verdict, lang).label }) : undefined,
    });
    const screen = [
      ...(actions.sentBack?.rows || []).map((row) => screenRow(row, true)),
      ...(actions.toScreen?.rows || []).map((row) => screenRow(row, false)),
    ];

    const review: ActionRow[] = (actions.toReview?.rows || []).map((row) => {
      const verdict = verdictInfo(row.verdict, lang);
      const by = (row.screenedBy || '').trim().split('@')[0];
      return {
        id: row.id,
        name: row.name,
        route: applicantRoute(row),
        detail: line(this.jobOf(row), by ? t('home.tasks.screenedBy', { name: by }) : ''),
        tag: row.verdict ? { label: verdict.label, tone: verdict.tone } : undefined,
        hint: row.verdict ? verdict.hint : undefined,
      };
    });

    const cvs: ActionRow[] = this.dataService.cvBatches().flatMap((batch) =>
      batch.cvsList
        .filter((cv) => cv.status === 'Needs Review')
        .map((cv) => ({
          id: `${batch.id}:${cv.id}`,
          name: cv.candidate || cv.cvName,
          route: ['/cv-extraction', batch.id, 'review'],
          queryParams: { cvId: cv.id },
          detail: line(
            // Its position; a CV not placed yet in a batch of several positions, the batch's name.
            batch.positions?.find((p) => p.id === cv.positionId)?.designation
              || ((batch.positionNames?.length ?? 0) > 1 ? batch.batchName : batch.position || batch.batchName),
            cv.totalFields ? t('home.tasks.fieldsFound', { n: n(cv.extractedFields), total: n(cv.totalFields) }) : '',
          ),
        })),
    );

    // Candidates with received documents first, as on the onboarding page.
    const onboarding: ActionRow[] = withDocumentsFirst(this.dataService.onboardingCandidates())
      .filter((c) => c.status !== 'Completed' && !c.pushedAt)
      .map((c) => {
        const total = c.docsTotal ?? c.documents?.length ?? 0;
        const starts = day(c.startDate);
        return {
          id: c.id,
          name: (ar ? c.nameAr || c.nameEn : c.nameEn || c.nameAr) || '',
          route: ['/onboarding', c.id],
          detail: line(
            c.position,
            total
              ? t('home.tasks.documents', { n: n(docsReceivedOf(c)), total: n(total) })
              : starts ? t('home.tasks.starts', { day: starts }) : '',
          ),
          tag: c.status === 'Overdue' ? { label: t('home.tasks.overdue'), tone: 'bad' } : undefined,
        };
      });

    const card = (id: RequiredActionGroup, rows: ActionRow[], total: number): TaskCard =>
      ({ ...TASKS[id], id, rows, total: Math.max(total, rows.length) });
    // The agents' order, as the agent cards above: General Hiring, Local Hiring, Onboarding.
    return [
      card('cvs', cvs, cvs.length),
      card('screen', screen, (actions.toScreen?.total ?? 0) + (actions.sentBack?.total ?? 0)),
      card('review', review, actions.toReview?.total ?? 0),
      card('onboarding', onboarding, onboarding.length),
    ];
  });

  readonly totalPendingActions = computed(
    () => this.taskCards().reduce((sum, card) => sum + card.total, 0) + this.oracleProblems().total,
  );

  onAgentCardClick(cardId: RecruitmentAgentCard['id']) {
    this.router.navigate([`/${cardId}`]);
  }

  openRoute(route: string[], queryParams?: Record<string, string>) {
    this.router.navigate(route, queryParams ? { queryParams } : undefined);
  }
}

/** One row of a task card: who, the line under the name, an optional coloured tag, and where it opens. */
export interface ActionRow {
  id: string;
  name: string;
  detail: string;
  tag?: { label: string; tone: StatusTone };
  /** One sentence shown on hover. */
  hint?: string;
  route: string[];
  queryParams?: Record<string, string>;
}

export interface TaskCard {
  id: RequiredActionGroup;
  /** What to do, verb first ("Screen applicants"). */
  titleKey: string;
  /** One sentence on what finishing a row means. */
  hintKey: string;
  /** Shown when nothing waits. */
  emptyKey: string;
  /** The agent the task belongs to, in its colour on the cards above. */
  agentKey: string;
  accent: RecruitmentAgentCard['accent'];
  /** The icon's SVG path. */
  icon: string;
  /** The agent page that lists them all, and its filter (Local Hiring opens on the adverts with work). */
  viewAll: string;
  viewAllQuery?: Record<string, string>;
  /** The first rows (all of them for the lists the page builds itself). */
  rows: ActionRow[];
  /** How many there are in all. */
  total: number;
}

const TASKS: Record<RequiredActionGroup, Omit<TaskCard, 'id' | 'rows' | 'total'>> = {
  screen: {
    titleKey: 'home.tasks.screen.title',
    hintKey: 'home.tasks.screen.hint',
    emptyKey: 'home.tasks.screen.empty',
    agentKey: 'home.agents.localHiring.title',
    accent: 'green',
    icon: 'M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z',
    viewAll: '/local-hiring',
    viewAllQuery: { work: '1' },
  },
  review: {
    titleKey: 'home.tasks.review.title',
    hintKey: 'home.tasks.review.hint',
    emptyKey: 'home.tasks.review.empty',
    agentKey: 'home.agents.localHiring.title',
    accent: 'green',
    icon: 'M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z',
    viewAll: '/local-hiring',
    viewAllQuery: { work: '1' },
  },
  cvs: {
    titleKey: 'home.tasks.cvs.title',
    hintKey: 'home.tasks.cvs.hint',
    emptyKey: 'home.tasks.cvs.empty',
    agentKey: 'home.agents.cvExtraction.title',
    accent: 'blue',
    icon: 'M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z',
    viewAll: '/cv-extraction',
  },
  onboarding: {
    titleKey: 'home.tasks.onboarding.title',
    hintKey: 'home.tasks.onboarding.hint',
    emptyKey: 'home.tasks.onboarding.empty',
    agentKey: 'home.agents.onboarding.title',
    accent: 'violet',
    icon: 'M10 6H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V8a2 2 0 00-2-2h-5m-4 0V5a2 2 0 114 0v1m-4 0a2 2 0 104 0m-5 8a2 2 0 100-4 2 2 0 000 4zm0 0c1.306 0 2.417.835 2.83 2M9 14a3.001 3.001 0 00-2.83 2M15 11h3m-3 4h2',
    viewAll: '/onboarding',
  },
};
