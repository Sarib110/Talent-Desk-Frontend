import { Component, inject, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, Router, NavigationEnd } from '@angular/router';
import { filter } from 'rxjs/operators';
import { WorkspaceHeaderComponent } from '../workspace-header/workspace-header.component';
import { ScrollToTopComponent } from '../../components/scroll-to-top/scroll-to-top.component';
import { SessionExpiredComponent } from '../../components/session-expired/session-expired.component';
import { CreateJobModalComponent } from '../../components/create-job-modal/create-job-modal.component';
import { WorkspaceHeaderService } from '../../services/workspace-header.service';
import { JobAnnouncementDraft, RecruitmentDataService } from '../../services/recruitment-data.service';

@Component({
  selector: 'app-workspace-layout',
  standalone: true,
  imports: [
    CommonModule,
    RouterModule,
    WorkspaceHeaderComponent,
    ScrollToTopComponent,
    SessionExpiredComponent,
    CreateJobModalComponent,
  ],
  templateUrl: './workspace-layout.component.html',
})
export class WorkspaceLayoutComponent implements OnInit {
  private router = inject(Router);
  private dataService = inject(RecruitmentDataService);
  headerService = inject(WorkspaceHeaderService);
  activeTab = 'cv-extraction';

  ngOnInit() {
    this.syncTab(this.router.url);
    this.router.events
      .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
      .subscribe(evt => this.syncTab(evt.urlAfterRedirects || evt.url));
  }

  private syncTab(url: string) {
    if (url.includes('/local-hiring')) {
      this.activeTab = 'local-hiring';
    } else if (url.includes('/onboarding')) {
      this.activeTab = 'onboarding';
    } else {
      this.activeTab = 'cv-extraction';
    }
  }

  onJobAnnouncementExtracted(draft: JobAnnouncementDraft) {
    this.dataService.pendingJobDraft.set(draft);
    this.headerService.closeCreateJobModal();
    this.router.navigate(['/local-hiring/create']);
  }
}
