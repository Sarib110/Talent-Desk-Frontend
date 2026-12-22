import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, input, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { TalentDeskApiService, HrStatus, HrSyncRun } from '../../services/talentdesk-api.service';
import { RecruitmentDataService } from '../../services/recruitment-data.service';
import { ToastService } from '../../services/toast.service';
import { TranslationService } from '../../services/translation.service';
import { errorDetail } from '../../services/http-error';
import { dayLabel } from '../../utils/day';

const POLL_MS = 4000;

/**
 * "Sync from Oracle": brings Oracle's jobs, applicants and files into the agent again (POST /oracle/sync in the background),
 * shows when the last sync ran and how fresh Oracle's data is in a preview card on hovering the button (nothing beside
 * it but a sync's progress while one runs), and reloads the lists when it ends. Anyone on
 * the team but a viewer can start one; one runs at a time, and the pages stay usable while it runs. Hidden
 * where reading Oracle data is off, and from viewers. Without a vacancy it syncs everything Oracle holds; with `vacancyId` (a job's page)
 * it syncs that vacancy only, with its `advertId`, or alone when its applications name no advert.
 */
@Component({
  selector: 'app-hr-sync',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (shown()) {
      <span class="sync-wrap">
        <button type="button" class="sync-button" (click)="start()" [disabled]="running()" aria-describedby="hr-sync-preview">
          <svg class="w-[15px] h-[15px]" [class.animate-spin]="running()" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
              d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
          </svg>
          {{ running() ? tx('Syncing from Oracle…', 'جارٍ المزامنة من Oracle…') : tx('Sync from Oracle', 'مزامنة من Oracle') }}
          @if (lastFailed() && !running()) {
            <span class="failed-dot" aria-hidden="true"></span>
          }
        </button>
        <!-- The preview on hover or focus: the last sync, the day of Oracle's copy, and what the button does. -->
        <span class="sync-preview" role="tooltip" id="hr-sync-preview" data-sync-preview>
          <span class="pv-row" [class.pv-failed]="lastFailed()">
            <svg class="pv-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" stroke-width="1.8" /><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M12 7v5l3 2" /></svg>
            <span class="pv-text">
              <span class="pv-main">{{ lastLine() }}</span>
              @if (lastDetail()) {
                <span class="pv-sub">{{ lastDetail() }}</span>
              }
            </span>
          </span>
          @if (asOfLine()) {
            <span class="pv-row">
              <svg class="pv-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="12" cy="6" rx="7" ry="3" stroke-width="1.8" /><path stroke-width="1.8" d="M5 6v6c0 1.66 3.13 3 7 3s7-1.34 7-3V6M5 12v6c0 1.66 3.13 3 7 3s7-1.34 7-3v-6" /></svg>
              <span class="pv-text">
                <span class="pv-main">{{ asOfLine() }}</span>
                <span class="pv-sub">{{ tx('Oracle refreshes its copy of Oracle on its own schedule; a sync reads that copy.', 'تحدّث Oracle نسختها من Oracle وفق جدولها؛ والمزامنة تقرأ تلك النسخة.') }}</span>
              </span>
            </span>
          }
          <span class="pv-foot">{{ buttonTitle() }}</span>
        </span>
      </span>
      @if (progressLine()) {
        <span class="progress-line" aria-live="polite">{{ progressLine() }}</span>
      }
    }
  `,
  styles: [
    `
      :host {
        display: inline-flex;
        align-items: center;
        gap: 10px;
      }
      .progress-line {
        font-size: 11px;
        color: var(--text-muted);
        white-space: nowrap;
      }
      .sync-wrap {
        position: relative;
        display: inline-flex;
      }
      .failed-dot {
        width: 7px;
        height: 7px;
        border-radius: 999px;
        background: #f43f5e;
      }
      /* The preview card under the button, shown on hover or keyboard focus. */
      .sync-preview {
        position: absolute;
        top: calc(100% + 8px);
        inset-inline-end: 0;
        z-index: 60;
        display: flex;
        flex-direction: column;
        gap: 10px;
        width: 290px;
        padding: 12px 14px;
        border-radius: 12px;
        border: 1px solid var(--border-card);
        background: var(--bg-card);
        box-shadow: 0 10px 30px rgba(0, 0, 0, 0.35);
        opacity: 0;
        visibility: hidden;
        transform: translateY(-4px);
        transition: opacity 0.15s ease, transform 0.15s ease, visibility 0.15s;
        pointer-events: none;
        white-space: normal;
        text-align: start;
      }
      :host-context(.light) .sync-preview {
        box-shadow: 0 10px 30px rgba(15, 23, 42, 0.12);
      }
      .sync-wrap:hover .sync-preview,
      .sync-wrap:focus-within .sync-preview {
        opacity: 1;
        visibility: visible;
        transform: none;
      }
      .pv-row {
        display: flex;
        align-items: flex-start;
        gap: 9px;
      }
      .pv-icon {
        flex-shrink: 0;
        width: 15px;
        height: 15px;
        margin-top: 1px;
        color: var(--text-muted);
      }
      .pv-text {
        display: flex;
        flex-direction: column;
        gap: 2px;
        min-width: 0;
      }
      .pv-main {
        font-size: 12px;
        font-weight: 500;
        color: var(--text-primary);
      }
      .pv-sub {
        font-size: 11px;
        line-height: 1.45;
        color: var(--text-muted);
      }
      .pv-failed .pv-icon,
      .pv-failed .pv-main {
        color: #fb7185;
      }
      :host-context(.light) .pv-failed .pv-icon,
      :host-context(.light) .pv-failed .pv-main {
        color: #be123c;
      }
      .pv-foot {
        padding-top: 9px;
        border-top: 1px solid var(--border-divider);
        font-size: 11px;
        line-height: 1.45;
        color: var(--text-secondary);
      }
      /* Shaped as Conversations beside it (talk-actions.component.ts). */
      .sync-button {
        display: inline-flex;
        align-items: center;
        gap: 7px;
        height: 30px;
        padding: 0 13px 0 11px;
        border-radius: 999px;
        background: var(--report-talk-button, rgba(255, 255, 255, 0.08));
        font-size: 12px;
        font-weight: 500;
        white-space: nowrap;
        color: var(--report-talk-button-text, var(--text-primary));
        cursor: pointer;
        transition: filter 0.2s ease, opacity 0.2s ease;
      }
      .sync-button:hover:not(:disabled) {
        filter: brightness(1.2);
      }
      .sync-button:disabled {
        cursor: not-allowed;
        opacity: 0.6;
      }
      .sync-button:focus-visible {
        outline: 2px solid var(--report-focus, #0d7ecc);
        outline-offset: 2px;
      }
    `,
  ],
})
export class HrSyncComponent implements OnInit {
  private readonly api = inject(TalentDeskApiService);
  private readonly data = inject(RecruitmentDataService);
  private readonly toast = inject(ToastService);
  protected readonly i18n = inject(TranslationService);

  /** A job's page: sync this advert's vacancy only. */
  readonly advertId = input<number | null | undefined>(null);
  readonly vacancyId = input<number | null | undefined>(null);
  /** A job's page: when this vacancy was last synced (its own time, not the last sync of everything). */
  readonly syncedAt = input<string | null | undefined>(null);

  private readonly status = signal<HrStatus | null>(null);
  private readonly last = signal<HrSyncRun | null>(null);
  protected readonly running = signal(false);
  private timer: ReturnType<typeof setTimeout> | undefined;
  private watching = '';

  protected readonly shown = computed(() => {
    const s = this.status();
    return !!s && s.sourceEnabled && s.sourceReady && s.canSync;
  });
  protected readonly lastFailed = computed(() => this.last()?.state === 'failed');
  /** While a sync of everything runs: how many of Oracle's adverts it has done. */
  protected readonly progressLine = computed(() => {
    const run = this.last();
    const r = run?.report;
    if (!this.running() || !r?.advertsTotal || this.vacancyId()) return '';
    const n = (v: number) => this.i18n.translateNumbers(v);
    return this.tx(
      `${n(r.advertsDone ?? 0)} of ${n(r.advertsTotal)} adverts · ${n(r.applicantsCreated ?? 0)} new applicants`,
      `${n(r.advertsDone ?? 0)} من ${n(r.advertsTotal)} إعلانات · ${n(r.applicantsCreated ?? 0)} متقدمين جدد`,
    );
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  async ngOnInit() {
    try {
      const status = await firstValueFrom(this.api.getHrStatus());
      this.status.set(status);
      this.last.set(status.lastSync);
      if (status.lastSync?.state === 'running') this.watch(status.lastSync.id);
    } catch {
      this.status.set(null); // Oracle is not reachable from here: no button.
    }
  }

  protected tx(en: string, ar: string): string {
    return this.i18n.language() === 'ar' ? ar : en;
  }

  /** The preview's first line: when the last sync ran (this vacancy's, on a job's page), or that it failed. */
  protected lastLine(): string {
    const run = this.last();
    if (this.running()) return this.tx('A sync is running now', 'هناك مزامنة قيد التشغيل الآن');
    if (run?.state === 'failed') return this.tx(`Last sync failed ${this.ago(run.finishedAt || run.startedAt)}`, `فشلت آخر مزامنة ${this.ago(run.finishedAt || run.startedAt)}`);
    const at = this.syncedAt() || run?.finishedAt || run?.startedAt || null;
    if (!at) return this.tx('Not synced from the page yet', 'لم تتم المزامنة من الصفحة بعد');
    return this.vacancyId()
      ? this.tx(`This vacancy was last synced ${this.ago(at)}`, `آخر مزامنة لهذه الوظيفة ${this.ago(at)}`)
      : this.tx(`Last synced ${this.ago(at)}`, `آخر مزامنة ${this.ago(at)}`);
  }

  /** Under it: the failure's reason, or the exact time (Kuwait time). */
  protected lastDetail(): string {
    const run = this.last();
    if (this.running()) return '';
    if (run?.state === 'failed') return run.error || '';
    const at = Date.parse(this.syncedAt() || run?.finishedAt || '');
    if (Number.isNaN(at)) return '';
    return new Date(at).toLocaleString(this.i18n.language() === 'ar' ? 'ar-KW' : 'en-GB', {
      day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kuwait',
    });
  }

  /** The day of Oracle's copy the last sync read: how fresh the data is. */
  protected asOfLine(): string {
    const asOf = dayLabel(this.last()?.report?.hrDataAsOf, this.i18n.language());
    return asOf ? this.tx(`Oracle data as of ${asOf}`, `بيانات Oracle حتى ${asOf}`) : '';
  }

  protected buttonTitle(): string {
    return this.vacancyId()
      ? this.tx("Bring this vacancy's applicants, their status in Oracle and their files from Oracle again", 'جلب متقدمي هذه الوظيفة وحالتهم في Oracle وملفاتهم من Oracle مجددًا')
      : this.tx('Bring the jobs, applicants, their status in Oracle and their files from Oracle again', 'جلب الوظائف والمتقدمين وحالتهم في Oracle وملفاتهم من Oracle مجددًا');
  }

  /** "5 min ago", "3 h ago", or the date. */
  private ago(iso: string | null): string {
    if (!iso) return '';
    const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
    const n = (v: number) => this.i18n.translateNumbers(v);
    if (minutes < 1) return this.tx('just now', 'الآن');
    if (minutes < 60) return this.tx(`${n(minutes)} min ago`, `قبل ${n(minutes)} دقيقة`);
    const hours = Math.round(minutes / 60);
    if (hours < 24) return this.tx(`${n(hours)} h ago`, `قبل ${n(hours)} ساعة`);
    return this.tx('on ', 'في ') + new Date(iso).toLocaleDateString(this.i18n.language() === 'ar' ? 'ar' : 'en-GB', { day: 'numeric', month: 'short' });
  }

  async start() {
    if (this.running()) return;
    this.running.set(true);
    try {
      // A vacancy is synced with its advert (none when its applications name none); nothing named syncs everything.
      const body = this.vacancyId()
        ? { advertId: this.advertId() || undefined, vacancyId: this.vacancyId() || undefined }
        : {};
      const res = await firstValueFrom(this.api.startHrSync(body));
      this.last.set(res.sync);
      if (!res.started) this.toast.show(this.tx('A sync is already running; showing it here.', 'هناك مزامنة قيد التشغيل؛ تظهر هنا.'), 'info');
      this.watch(res.sync.id);
    } catch (err) {
      this.running.set(false);
      this.toast.show(errorDetail(err) || this.tx('The sync could not start.', 'تعذر بدء المزامنة.'), 'error');
    }
  }

  /** Polls the sync until it ends, then reloads the lists and says what it brought. */
  private watch(id: string) {
    this.watching = id;
    this.running.set(true);
    clearTimeout(this.timer);
    const poll = async () => {
      let run: HrSyncRun | null = null;
      try {
        run = (await firstValueFrom(this.api.getLatestHrSync())).sync;
      } catch {
        // A failed poll tries again.
      }
      if (this.watching !== id) return;
      if (run && run.id === id && run.state === 'running') this.last.set(run); // its progress so far
      if (run && run.id === id && run.state !== 'running') {
        this.last.set(run);
        this.running.set(false);
        await this.finished(run);
        return;
      }
      this.timer = setTimeout(() => void poll(), POLL_MS);
    };
    this.timer = setTimeout(() => void poll(), POLL_MS);
  }

  private async finished(run: HrSyncRun) {
    if (run.state === 'failed') {
      this.toast.show(run.error || this.tx('The sync failed.', 'فشلت المزامنة.'), 'error');
      return;
    }
    await this.data.reloadNow();
    const r = run.report;
    const n = (v: number | undefined) => this.i18n.translateNumbers(v ?? 0);
    // Written again only because the agent's mapping changed: Oracle sent nothing new for them.
    const unchanged = (r?.applicantsUnchanged ?? 0) + (r?.applicantsRemapped ?? 0);
    const line = r
      ? this.tx(
          `Synced from Oracle: ${n(r.applicantsCreated)} new, ${n((r.applicantsUpdated ?? 0) + (r.applicantsKeptChecks ?? 0))} updated, ${n(unchanged)} unchanged, ${n(r.filesReceived)} files.`,
          `تمت المزامنة من Oracle: ${n(r.applicantsCreated)} جديد، ${n((r.applicantsUpdated ?? 0) + (r.applicantsKeptChecks ?? 0))} محدَّث، ${n(unchanged)} دون تغيير، ${n(r.filesReceived)} ملفات.`,
        )
      : this.tx('Synced from Oracle.', 'تمت المزامنة من Oracle.');
    this.toast.show(line, 'success');
  }
}
