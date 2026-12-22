import { Component, inject, OnInit, ChangeDetectorRef, computed, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { Router, NavigationEnd } from '@angular/router';
import { filter } from 'rxjs/operators';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { ToastService } from '../../services/toast.service';
import { SessionService } from '../../services/session.service';
import { TranslationService } from '../../services/translation.service';
import { WorkspaceHeaderService } from '../../services/workspace-header.service';
import { RecruitmentDataService } from '../../services/recruitment-data.service';
import { errorDetail, errorDetailAsync } from '../../services/http-error';
import { CsvRow, saveBlob, saveCsv } from '../../services/file-save';
import { TalentDeskApiService } from '../../services/talentdesk-api.service';
import { firstValueFrom } from 'rxjs';
import { AccessService } from '../../services/access.service';
import { PageCrumbsComponent } from '../../components/page-crumbs/page-crumbs.component';
import { UI } from '../../components/ui';
import { TopBandComponent } from '../top-band/top-band.component';

@Component({
  selector: 'app-workspace-header',
  standalone: true,
  imports: [NgTemplateOutlet, TranslatePipe, PageCrumbsComponent, TopBandComponent, ...UI],
  templateUrl: './workspace-header.component.html',
})
export class WorkspaceHeaderComponent implements OnInit {
  private router = inject(Router);
  private cdr = inject(ChangeDetectorRef);
  private toastService = inject(ToastService);
  private translationService = inject(TranslationService);
  headerService = inject(WorkspaceHeaderService);
  private session = inject(SessionService);
  private dataService = inject(RecruitmentDataService);
  private api = inject(TalentDeskApiService);

  activeTab: 'cv-extraction' | 'local-hiring' | 'onboarding' = 'cv-extraction';

  ngOnInit() {
    this.syncTabFromUrl(this.router.url);
    this.router.events
      .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
      .subscribe(evt => {
        this.syncTabFromUrl(evt.urlAfterRedirects || evt.url);
      });
  }

  /** The page's path segments, e.g. ['local-hiring', 'job-1']. */
  private pathParts: string[] = [];

  /** A tab's own list page (not a job, applicant, batch or candidate): the list actions belong there only. */
  get isListPage(): boolean {
    return this.pathParts.length <= 1;
  }

  /** Failed CVs of the open batch: Re-run failed shows only when there are some. */
  readonly failedInBatch = computed(() => {
    this.routeVersion();
    const batch = this.dataService.cvBatches().find((b) => b.id === this.batchIdFromUrl);
    return (batch?.cvsList || []).filter((c) => c.status === 'Failed').length;
  });
  private readonly routeVersion = signal(0);

  private syncTabFromUrl(url: string) {
    this.pathParts = url.split(/[?#]/)[0].split('/').filter(Boolean);
    this.routeVersion.update((v) => v + 1);
    if (url.includes('/local-hiring')) {
      this.activeTab = 'local-hiring';
    } else if (url.includes('/onboarding')) {
      this.activeTab = 'onboarding';
    } else {
      this.activeTab = 'cv-extraction';
    }
    this.cdr.markForCheck();
  }

  get titleKey(): string {
    if (this.activeTab === 'local-hiring') return 'workspace.tabs.localHiring';
    if (this.activeTab === 'onboarding') return 'workspace.tabs.onboarding';
    return 'workspace.tabs.cvExtraction';
  }

  get subtitleKey(): string {
    if (this.activeTab === 'local-hiring') return 'workspace.subtitles.localHiring';
    if (this.activeTab === 'onboarding') return 'workspace.subtitles.onboarding';
    return 'workspace.subtitles.cvExtraction';
  }

  get actionMode(): 'default' | 'batch-detail' {
    return this.headerService.override()?.mode ?? 'default';
  }

  private get isAr(): boolean {
    return this.translationService.language() === 'ar';
  }

  /** The batch the batch-detail page shows: /cv-extraction/<id>. */
  private get batchIdFromUrl(): string {
    const parts = this.router.url.split(/[?#]/)[0].split('/').filter(Boolean);
    const at = parts.indexOf('cv-extraction');
    return at >= 0 && parts[at + 1] ? decodeURIComponent(parts[at + 1]) : '';
  }

  protected readonly access = inject(AccessService);

  /** Adds and re-reads CVs on the batch shown. */
  mayEditBatch(): boolean {
    const id = this.batchIdFromUrl;
    return this.access.mayEditBatch(this.dataService.cvBatches().find((b) => b.id === id));
  }

  rerunning = signal(false);
  refreshing = signal(false);

  /** When the lists were last loaded, as the refresh button shows it. */
  readonly lastLoadedLabel = computed(() => {
    const at = this.dataService.lastLoadedAt();
    if (!at) return this.isAr ? 'تحديث' : 'Refresh';
    const time = at.toLocaleTimeString(this.isAr ? 'ar-KW' : 'en-GB', { hour: '2-digit', minute: '2-digit' });
    return this.isAr ? `آخر تحديث ${time}` : `Updated ${time}`;
  });

  exporting = signal(false);

  /**
   * Saves the list as a CSV file (opens in Excel, Arabic included). Local Hiring's applicants are written by the
   * server, every job's, as it reads them (the page never holds them all).
   */
  async exportCurrent() {
    if (this.activeTab === 'local-hiring') {
      if (this.exporting()) return;
      this.exporting.set(true);
      try {
        const blob = await firstValueFrom(this.api.exportLocalHiringApplicants());
        saveBlob(blob, 'local-hiring-applicants.csv');
      } catch (err) {
        this.toastService.show((await errorDetailAsync(err)) || (this.isAr ? 'تعذر التصدير' : 'The export failed'), 'error');
      } finally {
        this.exporting.set(false);
      }
      return;
    }
    let rows: CsvRow[] = [];
    let name = 'export';
    if (this.activeTab === 'onboarding') {
      name = 'onboarding-candidates';
      rows = [
        ['Candidate', 'Position', 'Department', 'Oracle no.', 'Approved as', 'Approved', 'Start date', 'Documents received', 'Documents', 'Status'],
        ...this.dataService.onboardingCandidates().map((c) => [
          c.nameEn, c.position, c.department, c.oracleId, c.approvedAs || '', c.hiredAt, c.startDate,
          c.docsReceived ?? (c.documents || []).filter((d) => d.state !== 'missing').length,
          c.docsTotal ?? (c.documents || []).length, c.status,
        ]),
      ];
    }
    if (rows.length < 2) return this.toastService.show(this.isAr ? 'لا توجد بيانات للتصدير' : 'Nothing to export', 'info');
    saveCsv(name, rows);
  }

  /** Reads the batch's Failed CVs again from their stored files. */
  async rerunFailed() {
    const batchId = this.batchIdFromUrl;
    if (!batchId || this.rerunning()) return;
    this.rerunning.set(true);
    try {
      const { tried, read, queued } = await this.dataService.rerunFailedCvs(batchId);
      if (queued !== undefined && tried > 0) {
        // General Hiring: the failed candidates are read again in the background; the page shows them Processing.
        this.toastService.show(
          this.isAr ? `تُقرأ ${queued} من ${tried} سير ذاتية فاشلة من جديد` : `${queued} of ${tried} failed CVs are being read again`,
          'info'
        );
        return;
      }
      this.toastService.show(
        tried === 0
          ? (this.isAr ? 'لا توجد سير ذاتية فاشلة في هذه الدفعة' : 'This batch has no failed CVs')
          : (this.isAr ? `قُرئت ${read} من ${tried} سير ذاتية فاشلة` : `${read} of ${tried} failed CVs read this time`),
        tried && read < tried ? 'info' : 'success'
      );
    } catch (err) {
      this.toastService.show(errorDetail(err) || (this.isAr ? 'تعذرت إعادة التشغيل' : 'The re-run failed'), 'error');
    } finally {
      this.rerunning.set(false);
    }
  }

  /** Loads every list again from the server (onboarding candidates follow the approvals). */
  async refresh() {
    if (this.refreshing()) return;
    this.refreshing.set(true);
    try {
      await this.dataService.refreshAll();
      if (this.dataService.error() && !this.session.expired()) this.toastService.show(this.translationService.translate('home.loadFailed'), 'error');
    } finally {
      this.refreshing.set(false);
    }
  }
}
