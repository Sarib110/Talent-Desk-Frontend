import { Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { TopBandComponent } from '../../layout/top-band/top-band.component';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { UI } from '../../components/ui';
import { AccessService } from '../../services/access.service';
import { TranslationService } from '../../services/translation.service';
import { RecruitmentDataService, ScreeningActionRow, docsReceivedOf, withDocumentsFirst } from '../../services/recruitment-data.service';
import { WorkCountsService } from '../../services/work-counts.service';
import { WorkspaceHeaderService } from '../../services/workspace-header.service';
import { StatusTone, problemInfo, verdictInfo } from '../../utils/status-info';
import { agoLabel, isoDay, kuwaitToday, shortDay } from '../../utils/day';
import { advertName, groupAdverts, timeLeft } from '../local-hiring/adverts';

/** The board's columns, by their `data-section`. */
export type BoardColumnId = 'cvs' | 'screen' | 'review' | 'onboarding';

/** What needs someone today: a press on one lights up the people it means. */
export type UrgentKind = 'late' | 'back' | 'close';

/** A person on the board: the mark beside them, one line on what stands out, and where the row opens. */
export interface BoardRow {
  id: string;
  name: string;
  mark: string;
  tone: StatusTone;
  note: string;
  /** The line is a warning. */
  alarm?: boolean;
  /** Shown on hover. */
  title: string;
  flags: UrgentKind[];
  route: string[];
  queryParams?: Record<string, string>;
}

/** A stretch of a column's bar, and its words under it. */
export interface BoardPart {
  label: string;
  count: number;
  c: '1' | '2' | '4' | 'soft';
}

export interface BoardColumn {
  id: BoardColumnId;
  titleKey: string;
  emptyKey: string;
  /** The page that lists them all, and its filter (Local Hiring opens on the adverts with work). */
  viewAll: string;
  viewAllQuery?: Record<string, string>;
  parts: BoardPart[];
  rows: BoardRow[];
  total: number;
}

const COLUMNS: Record<BoardColumnId, Pick<BoardColumn, 'titleKey' | 'emptyKey' | 'viewAll' | 'viewAllQuery'>> = {
  cvs: { titleKey: 'home.board.cvs', emptyKey: 'home.tasks.cvs.empty', viewAll: '/cv-extraction' },
  screen: { titleKey: 'home.board.screen', emptyKey: 'home.tasks.screen.empty', viewAll: '/local-hiring', viewAllQuery: { work: '1' } },
  review: { titleKey: 'home.board.review', emptyKey: 'home.tasks.review.empty', viewAll: '/local-hiring', viewAllQuery: { work: '1' } },
  onboarding: { titleKey: 'home.board.hires', emptyKey: 'home.tasks.onboarding.empty', viewAll: '/onboarding' },
};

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
  readonly translationService = inject(TranslationService);
  readonly dataService = inject(RecruitmentDataService);

  /** Rows each column shows; its own page has them all. */
  private readonly shownRows = 5;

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

  // ─── People in progress ────────────────────────────────────

  /** The job an applicant applied for, in the page's language (its reference code when it has no title). */
  private jobOf(row: { referenceCode?: string; jobTitle?: string | null; jobTitleAr?: string | null }): string {
    const ar = this.translationService.language() === 'ar';
    return ((ar ? row.jobTitleAr || row.jobTitle : row.jobTitle) || row.referenceCode || '').trim();
  }

  /** The AI's match as the square beside a name, and in words. */
  private matchOf(row: ScreeningActionRow): { tone: StatusTone; text: string; mark: string } {
    const known: Record<string, { tone: StatusTone; key: string }> = {
      Matching: { tone: 'good', key: 'home.card.matches' },
      'Matching pending documents': { tone: 'wait', key: 'home.card.pending' },
      'Not matching': { tone: 'bad', key: 'home.card.notMatching' },
    };
    const found = known[row.matchStatus || ''];
    if (!found) return { tone: 'plain', text: this.t('home.card.notEvaluated'), mark: '–' };
    return { tone: found.tone, text: this.t(found.key), mark: this.num(row.matchPercent ?? 0) };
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

  /** The advert that closes soonest within the two weeks shown, with the jobs it holds. */
  private readonly closing = computed(() => {
    const today = kuwaitToday();
    let soonest: { days: number; name: string; jobs: Set<string> } | null = null;
    for (const advert of groupAdverts(this.dataService.localHiringJobs())) {
      const left = timeLeft(advert.opensOn, advert.closesOn, today);
      if (!left || left.days >= DAYS_SHOWN || (soonest && soonest.days <= left.days)) continue;
      soonest = { days: left.days, name: advertName(advert, this.translationService.language()), jobs: new Set(advert.jobs.map((j) => j.id)) };
    }
    return soonest;
  });

  /** The four columns, each person in one of them only: CVs to check, screening (sent-back verdicts first), review
   *  and new hires. */
  private readonly board = computed<BoardColumn[]>(() => {
    const lang = this.translationService.language();
    const ar = lang === 'ar';
    const actions = this.dataService.localHiringActions();
    const closingJobs = this.closing()?.jobs;
    const part = (key: string, count: number, c: BoardPart['c']): BoardPart => ({ count, c, label: this.t(`home.parts.${key}`, { n: this.num(count) }) });
    const person = (row: ScreeningActionRow, note: string, hint: string, flags: UrgentKind[] = []): BoardRow => {
      const match = this.matchOf(row);
      return {
        id: row.id,
        name: row.name,
        mark: match.mark,
        tone: match.tone,
        note,
        title: [this.jobOf(row), hint].filter(Boolean).join(' · '),
        flags: closingJobs?.has(row.jobId) ? [...flags, 'close'] : flags,
        route: ['/local-hiring', row.jobId, 'applicant', row.id],
      };
    };

    const screen = [
      ...(actions.sentBack?.rows || []).map((row) => {
        const hint = row.verdict ? this.t('home.tasks.wasVerdict', { verdict: verdictInfo(row.verdict, lang).label }) : '';
        return { ...person(row, this.t('home.card.sentBackYou'), hint, ['back']), alarm: true };
      }),
      ...(actions.toScreen?.rows || []).map((row) => person(row, this.matchOf(row).text, shortDay(row.appliedOn, lang))),
    ];

    const reviewRows = actions.toReview?.rows || [];
    const review = reviewRows.map((row) => {
      const by = (row.screenedBy || '').trim().split('@')[0];
      const note = row.verdict ? this.t('home.card.screenedAs', { verdict: verdictInfo(row.verdict, lang).label }) : this.matchOf(row).text;
      const hint = [by ? this.t('home.tasks.screenedBy', { name: by }) : '', agoLabel(row.screenedAt, lang)].filter(Boolean).join(' · ');
      return person(row, note, hint);
    });
    const screenedAs = (tone: StatusTone) => reviewRows.filter((row) => verdictInfo(row.verdict, lang).tone === tone).length;

    const batches = this.dataService.cvBatches();
    const everyCv = batches.flatMap((b) => b.cvsList);
    const cvCount = (...statuses: string[]) => everyCv.filter((cv) => statuses.includes(cv.status)).length;
    const cvs = batches.flatMap((batch) =>
      batch.cvsList
        .filter((cv) => cv.status === 'Needs Review')
        .map((cv): BoardRow => {
          const missing = Math.max(0, (cv.totalFields || 0) - (cv.extractedFields || 0));
          // Its position; a CV not placed yet in a batch of several positions, the batch's name.
          const position =
            batch.positions?.find((p) => p.id === cv.positionId)?.designation ||
            ((batch.positionNames?.length ?? 0) > 1 ? batch.batchName : batch.position || batch.batchName);
          return {
            id: `${batch.id}:${cv.id}`,
            name: cv.candidate || cv.cvName,
            mark: cv.totalFields ? this.num(Math.round((cv.extractedFields / cv.totalFields) * 100)) : '–',
            tone: !cv.totalFields ? 'plain' : missing ? 'wait' : 'good',
            note: !missing
              ? this.t('home.card.fieldsAll')
              : missing === 1
                ? this.t('home.card.fieldMissingOne')
                : this.t('home.card.fieldsMissing', { n: this.num(missing) }),
            title: [position, batch.batchCode].filter(Boolean).join(' · '),
            flags: [],
            route: ['/cv-extraction', batch.id, 'review'],
            queryParams: { cvId: cv.id },
          };
        }),
    );

    // The late ones first, then those with documents received, as on the onboarding page.
    const open = withDocumentsFirst(this.dataService.onboardingCandidates()).filter((c) => c.status !== 'Completed' && !c.pushedAt);
    const late = open.filter((c) => c.status === 'Overdue');
    const hires = [...late, ...open.filter((c) => c.status !== 'Overdue')].map((c): BoardRow => {
      const total = c.docsTotal ?? c.documents?.length ?? 0;
      const received = docsReceivedOf(c);
      const overdue = c.status === 'Overdue';
      const start = isoDay(c.startDate);
      const day = shortDay(start, lang);
      const note = overdue
        ? day && start! < kuwaitToday()
          ? this.t('home.card.overdueSince', { day })
          : this.t('home.tasks.overdue')
        : day
          ? this.t('home.card.starts', { day })
          : total - received === 1
            ? this.t('home.card.documentMissingOne')
            : received < total
              ? this.t('home.card.documentsMissing', { n: this.num(total - received) })
              : this.t('home.card.documentsAll');
      return {
        id: c.id,
        name: (ar ? c.nameAr || c.nameEn : c.nameEn || c.nameAr) || '',
        mark: total ? `${this.num(received)}/${this.num(total)}` : '–',
        tone: overdue ? 'bad' : total && received === total ? 'good' : total ? 'wait' : 'plain',
        note,
        alarm: overdue,
        title: [c.position, total ? this.t('home.card.documentsOf', { n: this.num(received), total: this.num(total) }) : ''].filter(Boolean).join(' · '),
        flags: overdue ? ['late'] : [],
        route: ['/onboarding', c.id],
      };
    });

    const column = (id: BoardColumnId, rows: BoardRow[], total: number, parts: BoardPart[]): BoardColumn => ({
      ...COLUMNS[id],
      id,
      rows,
      total: Math.max(total, rows.length),
      parts: parts.filter((p) => p.count > 0),
    });
    const failed = cvCount('Failed');
    const toCheck = cvCount('Needs Review');
    const confirmed = cvCount('Completed');
    return [
      column('cvs', cvs, this.work.cvs(), [
        part('confirmed', confirmed, '1'),
        part('toCheck', toCheck, '2'),
        part('processing', everyCv.length - confirmed - toCheck - failed, 'soft'),
        part('failed', failed, '4'),
      ]),
      column('screen', screen, this.work.screen(), [
        part('sentBack', actions.sentBack?.total ?? 0, '4'),
        part('new', actions.toScreen?.total ?? 0, '2'),
      ]),
      column('review', review, this.work.review(), [
        part('suitable', screenedAs('good'), '1'),
        part('notSuitable', screenedAs('bad'), '4'),
        part('moreNeeded', screenedAs('wait'), '2'),
      ]),
      column('onboarding', hires, hires.length, [part('overdue', late.length, '4'), part('inProgress', open.length - late.length, '2')]),
    ];
  });

  /** Which of the urgent notes is pressed. */
  readonly focus = signal<UrgentKind | null>(null);

  toggleFocus(kind: UrgentKind) {
    this.focus.update((now) => (now === kind ? null : kind));
  }

  /** The board as shown: the people a pressed note means come first. */
  readonly columns = computed<BoardColumn[]>(() => {
    const focus = this.focus();
    return this.board().map((column) => {
      const rows = focus ? [...column.rows].sort((a, b) => Number(b.flags.includes(focus)) - Number(a.flags.includes(focus))) : column.rows;
      return { ...column, rows: rows.slice(0, this.shownRows) };
    });
  });

  /** What needs someone today: late new hires, verdicts sent back, and the advert about to close. */
  readonly urgent = computed(() => {
    const note = (kind: UrgentKind, n: number, key: string, params?: Record<string, string>) => ({ kind, n: this.num(n), text: this.t(`home.urgent.${key}`, params) });
    const late = this.dataService.onboardingCandidates().filter((c) => c.status === 'Overdue' && !c.pushedAt).length;
    const back = this.dataService.localHiringActions().sentBack?.total ?? 0;
    const closing = this.closing();
    return [
      late ? note('late', late, late === 1 ? 'lateOne' : 'late') : null,
      back ? note('back', back, back === 1 ? 'backOne' : 'back') : null,
      closing ? note('close', closing.days, closing.days === 1 ? 'closeOne' : 'close', { name: closing.name }) : null,
    ].filter((n) => n !== null);
  });

  // ─── The next two weeks ────────────────────────────────────

  /** Adverts that close and new hires who start, day by day from today. */
  readonly weeks = computed(() => {
    const lang = this.translationService.language();
    const locale = lang === 'ar' ? 'ar-KW' : 'en-GB';
    type Event = { kind: 'closes' | 'starts'; text: string; title: string; route: string[] };
    const events = new Map<string, Event[]>();
    const add = (day: string | null, event: Event) => {
      if (day) events.set(day, [...(events.get(day) || []), event]);
    };
    for (const advert of groupAdverts(this.dataService.localHiringJobs())) {
      add(isoDay(advert.closesOn), {
        kind: 'closes',
        text: advertName(advert, lang),
        title: this.t('home.weeks.closes', { name: advertName(advert, lang) }),
        route: ['/local-hiring', 'advert', advert.key],
      });
    }
    for (const c of this.dataService.onboardingCandidates()) {
      const name = ((lang === 'ar' ? c.nameAr || c.nameEn : c.nameEn || c.nameAr) || '').trim();
      add(isoDay(c.startDate), {
        kind: 'starts',
        text: name.split(/\s+/)[0],
        title: this.t('home.weeks.starts', { name }),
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
  readonly firstToScreen = computed(() => this.board().find((c) => c.id === 'screen')?.rows[0] ?? null);

  open(route: string[], queryParams?: Record<string, string>) {
    void this.router.navigate(route, queryParams ? { queryParams } : undefined);
  }

  /** The new-job window belongs to Local Hiring, so it opens over that page. */
  async newJob() {
    await this.router.navigate(['/local-hiring']);
    this.header.openCreateJobModal();
  }
}
