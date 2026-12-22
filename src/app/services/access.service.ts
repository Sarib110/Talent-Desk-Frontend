import { Injectable, computed, inject } from '@angular/core';
import { CvBatchRecord, OnboardingCandidateRecord, RecruitmentDataService } from './recruitment-data.service';
import { actingRoles, mayEditIn } from '../utils/team';

/**
 * What the person logged in may do, for the pages to show or hide their actions. The server decides (it refuses with a
 * 403 whatever the page shows); this only keeps people from meeting buttons that would be refused.
 */
@Injectable({ providedIn: 'root' })
export class AccessService {
  private readonly data = inject(RecruitmentDataService);

  /** The team is read (or an older server sent none): what the person may do is settled. */
  readonly known = computed(() => this.data.hiringTeam() !== null || !this.data.loading());

  /** Nothing limits the person: access by team is off, or an older server sent no team. Not while the lists load. */
  private readonly open = computed(() => {
    const team = this.data.hiringTeam();
    return team ? !team.enforced : !this.data.loading();
  });

  /** Creates and deletes jobs, removes applicants and onboarding candidates, manages the team. */
  readonly isAdmin = computed(() => this.open() || !!this.data.hiringTeam()?.me.isAdmin);

  /** Makes new batches and starts a sync from Oracle: everyone on the team but those who only view. */
  readonly canContribute = computed(() => this.isAdmin() || !!this.data.hiringTeam()?.me.canContribute);

  /** Works on the job (adds applicants), or on one applicant of it: screens or reviews there, not only views. */
  mayEditJob(job: { id: string; hrAdvertId?: number | null; source?: string | null; campaignTitle?: string | null } | null | undefined, applicantId?: string): boolean {
    if (this.isAdmin()) return true;
    const team = this.data.hiringTeam();
    return !!team && !!job && mayEditIn(actingRoles(team, job, applicantId));
  }

  mayEditCandidate(candidate: Pick<OnboardingCandidateRecord, 'jobId' | 'applicantId'> | null | undefined): boolean {
    if (this.isAdmin()) return true;
    if (!candidate?.jobId || !candidate.applicantId) return false;
    return this.mayEditJob(this.data.localHiringJobs().find((j) => j.id === candidate.jobId), candidate.applicantId);
  }

  /** The batch's owner, an admin, or someone it is shared with as an editor. */
  mayEditBatch(batch: { myRole?: CvBatchRecord['myRole'] } | null | undefined): boolean {
    return !!batch && (batch.myRole ? batch.myRole !== 'viewer' : this.isAdmin());
  }

  /** Shares and deletes the batch: its owner, or an admin. */
  ownsBatch(batch: { myRole?: CvBatchRecord['myRole'] } | null | undefined): boolean {
    return !!batch && (batch.myRole ? batch.myRole === 'owner' : this.isAdmin());
  }
}
