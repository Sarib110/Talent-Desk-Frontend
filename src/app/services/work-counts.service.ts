import { Injectable, computed, inject } from '@angular/core';
import { RecruitmentDataService } from './recruitment-data.service';

/** How many people wait on the viewer in each part of the app: the numbers in the menu and on the Overview. */
@Injectable({ providedIn: 'root' })
export class WorkCountsService {
  private readonly data = inject(RecruitmentDataService);

  /** CVs read by the AI that nobody has confirmed yet. */
  readonly cvs = computed(() =>
    this.data.cvBatches().reduce((sum, b) => sum + b.cvsList.filter((cv) => cv.status === 'Needs Review').length, 0),
  );
  /** Applicants to screen, the ones a reviewer sent back included. */
  readonly screen = computed(() => {
    const actions = this.data.localHiringActions();
    return (actions.toScreen?.total ?? 0) + (actions.sentBack?.total ?? 0);
  });
  readonly review = computed(() => this.data.localHiringActions().toReview?.total ?? 0);
  readonly onboarding = computed(
    () => this.data.onboardingCandidates().filter((c) => c.status !== 'Completed' && !c.pushedAt).length,
  );
  readonly total = computed(() => this.cvs() + this.screen() + this.review() + this.onboarding());
}
