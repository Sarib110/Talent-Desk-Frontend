import { Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { TopBandComponent } from '../../layout/top-band/top-band.component';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { IconName, TONE_ICON, UI, cellsOf } from '../../components/ui';
import { AccessService } from '../../services/access.service';
import { TranslationService } from '../../services/translation.service';
import { RecruitmentDataService, ScreeningActionRow, docsReceivedOf, withDocumentsFirst } from '../../services/recruitment-data.service';
import { WorkCountsService } from '../../services/work-counts.service';
import { WorkspaceHeaderService } from '../../services/workspace-header.service';
import { StatusTone, problemInfo, verdictInfo } from '../../utils/status-info';
import { agoLabel, isoDay, shortDay } from '../../utils/day';
import { advertName, groupAdverts } from '../local-hiring/adverts';

/** The board's columns, by their `data-section`. */
export type BoardColumnId = 'cvs' | 'screen' | 'review' | 'onboarding';

/** A person on the board: who, the ring beside them, one line on what stands out, and where the card opens. */
export interface BoardCard {
  id: string;
  name: string;
  detail: string;
  ring?: { kind: 'percent' | 'parts'; value: number; total: number; tone: StatusTone; label: string };
  note: { text: string; tone: StatusTone };
  when: string;
  /** One sentence shown on hover. */
  hint?: string;
  route: string[];
  queryParams?: Record<string, string>;
}

export interface BoardColumn {
  id: BoardColumnId;
  titleKey: string;
  emptyKey: string;
  /** The page that lists them all, and its filter (Local Hiring opens on the adverts with work). */
  viewAll: string;
  viewAllQuery?: Record<string, string>;
  cards: BoardCard[];
  total: number;
}

const COLUMNS: Record<BoardColumnId, Pick<BoardColumn, 'titleKey' | 'emptyKey' | 'viewAll' | 'viewAllQuery'>> = {
  cvs: { titleKey: 'home.board.cvs', emptyKey: 'home.tasks.cvs.empty', viewAll: '/cv-extraction' },
  screen: { titleKey: 'home.board.screen', emptyKey: 'home.tasks.screen.empty', viewAll: '/local-hiring', viewAllQuery: { work: '1' } },
  review: { titleKey: 'home.board.review', emptyKey: 'home.tasks.review.empty', viewAll: '/local-hiring', viewAllQuery: { work: '1' } },
  onboarding: { titleKey: 'home.board.onboarding', emptyKey: 'home.tasks.onboarding.empty', viewAll: '/onboarding' },
};

/** Squares of the CV chart: two rows of 29. */
const CV_CELLS = 58;
const DAYS_SHOWN = 14;

@Component({
  selector: 'app-home-page',
  standalone: true,
  imports: [TranslatePipe, TopBandComponent, ...UI],
  templateUrl: './home.page.html',
  styleUrl: './home.page.css',
})
export class HomePage {
  private readonly router = inject(Router);
  private readonly header = inject(WorkspaceHeaderService);
  private readonly work = inject(WorkCountsService);
  readonly access = inject(AccessService);
  protected readonly icons: Record<string, IconName> = { ...TONE_ICON, plain: 'minus' };
  readonly translationService = inject(TranslationService);
  readonly dataService = inject(RecruitmentDataService);

  /** Cards each column shows; its own page has them all. */
  private readonly shownCards = 3;

  /** Nothing has been read yet: the numbers are not zero, they are unknown. */
  readonly firstLoad = computed(() => !this.dataService.lastLoadedAt());

  num(value: number): string {
    return this.translationService.translateNumbers(value);
  }

  private t(key: string, params?: Record<string, string>): string {
    return this.translationService.translate(key, params);
  }

  readonly greeting = computed(() => {
    const hour = new Date().getHours();
    const greeting = this.t(`home.greeting.${hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'}`);
    // An address is not a name to greet someone by.
    const name = (this.dataService.hiringTeam()?.me.name || '').trim();
    const first = name.includes('@') ? '' : name.split(/\s+/)[0];
    return first ? this.t('home.greeting.named', { greeting, name: first }) : greeting;
  });

  readonly waiting = computed(() => {
    if (this.dataService.error()) return this.t('home.loadFailed');
    if (this.firstLoad()) return this.t('common.loading');
    const total = this.work.total();
    if (!total) return this.t('home.waitingNone');
    return total === 1 ? this.t('home.waitingOne') : this.t('home.waitingMany', { n: this.num(total) });
  });

  // ─── The four numbers on top ───────────────────────────────

  /** Applicants, and how they spread over the jobs (the twelve jobs with the most). */
  readonly applicants = computed(() => {
    const ar = this.translationService.language() === 'ar';
    const jobs = this.dataService.localHiringJobs().map((job) => ({
      id: job.id,
      name: (ar ? job.titleAr || job.subtitle : job.subtitle || job.titleAr) || job.referenceCode,
      count: job.applicantStats?.total ?? 0,
    }));
    const bars = jobs.filter((j) => j.count > 0).sort((a, b) => b.count - a.count).slice(0, 12);
    const top = bars[0]?.count || 1;
    return {
      total: jobs.reduce((sum, j) => sum + j.count, 0),
      jobs: jobs.filter((j) => j.count > 0).length,
      bars: bars.map((b) => ({ ...b, height: Math.max(8, (b.count / top) * 100) })),
    };
  });

  /** What the AI found, over every applicant it has read. */
  readonly verdicts = computed(() => {
    const sum = (key: 'matching' | 'review' | 'notMatching' | 'notEvaluated') =>
      this.dataService.localHiringJobs().reduce((acc, j) => acc + (j.applicantStats?.[key] ?? 0), 0);
    const part = (key: string, count: number, c: string) => ({ count, c, label: this.t(`home.kpi.${key}`, { n: this.num(count) }) });
    return {
      notEvaluated: sum('notEvaluated'),
      parts: [part('matching', sum('matching'), '1'), part('pending', sum('review'), '2'), part('notMatching', sum('notMatching'), '4')],
    };
  });

  readonly hires = computed(() => {
    const list = this.dataService.onboardingCandidates();
    const count = (status: string) => list.filter((c) => c.status === status).length;
    const parts = [
      { key: 'done', count: count('Completed'), c: '1' },
      { key: 'inProgress', count: count('In Progress'), c: '2' },
      { key: 'overdue', count: count('Overdue'), c: '4' },
    ].filter((p) => p.count > 0);
    return { total: list.length, open: this.work.onboarding(), parts };
  });

  /** Every CV as squares: one square is one CV, or several when there are more than fit. */
  readonly cvs = computed(() => {
    const all = this.dataService.cvBatches().flatMap((b) => b.cvsList);
    const of = (...statuses: string[]) => all.filter((cv) => statuses.includes(cv.status)).length;
    const failed = of('Failed');
    const toCheck = of('Needs Review');
    const confirmed = of('Completed');
    const parts = [
      { key: 'cvConfirmed', count: confirmed, c: '1' },
      { key: 'cvToCheck', count: toCheck, c: '2' },
      { key: 'cvProcessing', count: all.length - confirmed - toCheck - failed, c: 'soft' },
      { key: 'cvFailed', count: failed, c: '4' },
    ].filter((p) => p.count > 0);
    return {
      total: all.length,
      toCheck,
      confirmed,
      parts,
      cells: cellsOf(parts, CV_CELLS),
      label: parts.map((p) => `${this.num(p.count)} ${this.t('home.kpi.' + p.key)}`).join(', '),
    };
  });

  // ─── People in progress ────────────────────────────────────

  /** The job an applicant applied for, in the page's language (its reference code when it has no title). */
  private jobOf(row: { referenceCode?: string; jobTitle?: string | null; jobTitleAr?: string | null }): string {
    const ar = this.translationService.language() === 'ar';
    return ((ar ? row.jobTitleAr || row.jobTitle : row.jobTitle) || row.referenceCode || '').trim();
  }

  /** The AI's match, as a ring and in words. An applicant it has not read has no ring. */
  private matchOf(row: ScreeningActionRow): { tone: StatusTone; text: string; ring?: BoardCard['ring'] } {
    const known: Record<string, { tone: StatusTone; key: string }> = {
      Matching: { tone: 'good', key: 'home.card.matches' },
      'Matching pending documents': { tone: 'wait', key: 'home.card.pending' },
      'Not matching': { tone: 'bad', key: 'home.card.notMatching' },
    };
    const found = known[row.matchStatus || ''];
    if (!found) return { tone: 'plain', text: this.t('home.card.notEvaluated') };
    const value = row.matchPercent ?? 0;
    return {
      tone: found.tone,
      text: this.t(found.key),
      ring: { kind: 'percent', value, total: 100, tone: found.tone, label: this.t('home.card.matchOf', { n: this.num(value) }) },
    };
  }

  /** Applicants whose latest request Oracle did not take: shown once, above the board (the server keeps them out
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

  /** The four columns, each person in one of them only: CVs to check, screening (sent-back verdicts first), review
   *  and onboarding. */
  readonly columns = computed<BoardColumn[]>(() => {
    const lang = this.translationService.language();
    const ar = lang === 'ar';
    const actions = this.dataService.localHiringActions();
    const applicantRoute = (row: ScreeningActionRow) => ['/local-hiring', row.jobId, 'applicant', row.id];

    const screenCard = (row: ScreeningActionRow, sentBack: boolean): BoardCard => {
      const match = this.matchOf(row);
      return {
        id: row.id,
        name: row.name,
        detail: this.jobOf(row),
        ring: match.ring,
        note: sentBack ? { text: this.t('home.tasks.sentBack'), tone: 'info' } : { text: match.text, tone: match.tone },
        when: shortDay(row.appliedOn, lang),
        hint: sentBack && row.verdict ? this.t('home.tasks.wasVerdict', { verdict: verdictInfo(row.verdict, lang).label }) : undefined,
        route: applicantRoute(row),
      };
    };
    const screen = [
      ...(actions.sentBack?.rows || []).map((row) => screenCard(row, true)),
      ...(actions.toScreen?.rows || []).map((row) => screenCard(row, false)),
    ];

    const review = (actions.toReview?.rows || []).map((row): BoardCard => {
      const verdict = verdictInfo(row.verdict, lang);
      const by = (row.screenedBy || '').trim().split('@')[0];
      return {
        id: row.id,
        name: row.name,
        detail: this.jobOf(row),
        ring: this.matchOf(row).ring,
        note: row.verdict
          ? { text: this.t('home.card.screenedAs', { verdict: verdict.label }), tone: verdict.tone }
          : { text: this.matchOf(row).text, tone: this.matchOf(row).tone },
        when: shortDay(row.screenedAt, lang),
        hint: [by ? this.t('home.tasks.screenedBy', { name: by }) : '', agoLabel(row.screenedAt, lang)].filter(Boolean).join(' · ') || undefined,
        route: applicantRoute(row),
      };
    });

    const cvs = this.dataService.cvBatches().flatMap((batch) =>
      batch.cvsList
        .filter((cv) => cv.status === 'Needs Review')
        .map((cv): BoardCard => {
          const missing = Math.max(0, (cv.totalFields || 0) - (cv.extractedFields || 0));
          return {
            id: `${batch.id}:${cv.id}`,
            name: cv.candidate || cv.cvName,
            // Its position; a CV not placed yet in a batch of several positions, the batch's name.
            detail:
              batch.positions?.find((p) => p.id === cv.positionId)?.designation ||
              ((batch.positionNames?.length ?? 0) > 1 ? batch.batchName : batch.position || batch.batchName),
            ring: cv.totalFields
              ? {
                  kind: 'percent',
                  value: Math.round((cv.extractedFields / cv.totalFields) * 100),
                  total: 100,
                  tone: missing ? 'wait' : 'good',
                  label: this.t('home.card.fieldsOf', { n: this.num(cv.extractedFields), total: this.num(cv.totalFields) }),
                }
              : undefined,
            note: missing
              ? { text: missing === 1 ? this.t('home.card.fieldMissingOne') : this.t('home.card.fieldsMissing', { n: this.num(missing) }), tone: 'wait' }
              : { text: this.t('home.card.fieldsAll'), tone: 'good' },
            when: batch.batchCode,
            route: ['/cv-extraction', batch.id, 'review'],
            queryParams: { cvId: cv.id },
          };
        }),
    );

    // The late ones first, then those with documents received, as on the onboarding page.
    const open = withDocumentsFirst(this.dataService.onboardingCandidates()).filter((c) => c.status !== 'Completed' && !c.pushedAt);
    const onboarding = [...open.filter((c) => c.status === 'Overdue'), ...open.filter((c) => c.status !== 'Overdue')].map((c): BoardCard => {
      const total = c.docsTotal ?? c.documents?.length ?? 0;
      const received = docsReceivedOf(c);
      const missing = total - received;
      const late = c.status === 'Overdue';
      return {
        id: c.id,
        name: (ar ? c.nameAr || c.nameEn : c.nameEn || c.nameAr) || '',
        detail: c.position,
        ring: total
          ? {
              kind: 'parts',
              value: received,
              total,
              tone: 'good',
              label: this.t('home.card.documentsOf', { n: this.num(received), total: this.num(total) }),
            }
          : undefined,
        note: late
          ? { text: this.t('home.tasks.overdue'), tone: 'bad' }
          : missing
            ? { text: missing === 1 ? this.t('home.card.documentMissingOne') : this.t('home.card.documentsMissing', { n: this.num(missing) }), tone: 'wait' }
            : { text: this.t('home.card.documentsAll'), tone: 'good' },
        when: shortDay(c.startDate, lang),
        route: ['/onboarding', c.id],
      };
    });

    const column = (id: BoardColumnId, cards: BoardCard[], total: number): BoardColumn => ({
      ...COLUMNS[id],
      id,
      cards: cards.slice(0, this.shownCards),
      total: Math.max(total, cards.length),
    });
    return [
      column('cvs', cvs, this.work.cvs()),
      column('screen', screen, this.work.screen()),
      column('review', review, this.work.review()),
      column('onboarding', onboarding, onboarding.length),
    ];
  });

  // ─── The next two weeks ────────────────────────────────────

  /** Adverts that close and new hires who start, day by day from today. */
  readonly weeks = computed(() => {
    const lang = this.translationService.language();
    const locale = lang === 'ar' ? 'ar-KW' : 'en-GB';
    const events = new Map<string, { kind: 'closes' | 'starts'; text: string; route: string[] }[]>();
    const add = (day: string | null, event: { kind: 'closes' | 'starts'; text: string; route: string[] }) => {
      if (day) events.set(day, [...(events.get(day) || []), event]);
    };
    for (const advert of groupAdverts(this.dataService.localHiringJobs())) {
      add(isoDay(advert.closesOn), {
        kind: 'closes',
        text: this.t('home.weeks.closes', { name: advertName(advert, lang) }),
        route: ['/local-hiring', 'advert', advert.key],
      });
    }
    for (const c of this.dataService.onboardingCandidates()) {
      const name = ((lang === 'ar' ? c.nameAr || c.nameEn : c.nameEn || c.nameAr) || '').trim();
      add(isoDay(c.startDate), {
        kind: 'starts',
        text: this.t('home.weeks.starts', { name: name.split(/\s+/)[0] }),
        route: ['/onboarding', c.id],
      });
    }
    const today = new Date();
    const days = Array.from({ length: DAYS_SHOWN }, (_, i) => {
      const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i);
      const iso = isoDay(date.toDateString())!;
      return {
        iso,
        isToday: i === 0,
        // Friday and Saturday are the weekend in Kuwait.
        weekend: date.getDay() === 5 || date.getDay() === 6,
        name: i === 0 ? this.t('home.weeks.today') : date.toLocaleDateString(locale, { weekday: 'short' }),
        number: this.num(date.getDate()),
        events: events.get(iso) || [],
      };
    });
    return { days, any: days.some((d) => d.events.length > 0) };
  });

  // ─── Where things open ─────────────────────────────────────

  /** The first applicant to screen, or null when none waits. */
  readonly firstToScreen = computed(() => this.columns().find((c) => c.id === 'screen')?.cards[0] ?? null);

  open(route: string[], queryParams?: Record<string, string>) {
    void this.router.navigate(route, queryParams ? { queryParams } : undefined);
  }

  /** The new-job window belongs to Local Hiring, so it opens over that page. */
  async newJob() {
    await this.router.navigate(['/local-hiring']);
    this.header.openCreateJobModal();
  }
}
