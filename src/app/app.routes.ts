import { Routes } from '@angular/router';
import { LayoutComponent } from './layout/layout.component';
import { WorkspaceLayoutComponent } from './layout/workspace-layout/workspace-layout.component';
import { HomePage } from './pages/home/home.page';
import { CvExtractionPage } from './pages/cv-extraction/cv-extraction.page';
import { CvExtractionBatchPage } from './pages/cv-extraction/cv-extraction-batch.page';
import { CvExtractionPositionPage } from './pages/cv-extraction/cv-extraction-position.page';
import { CvReviewPage } from './pages/cv-extraction/cv-review.page';
import { LocalHiringPage } from './pages/local-hiring/local-hiring.page';
import { LocalHiringCreatePage } from './pages/local-hiring/local-hiring-create.page';
import { LocalHiringJobPage } from './pages/local-hiring/local-hiring-job.page';
import { LocalHiringAdvertPage } from './pages/local-hiring/local-hiring-advert.page';
import { LocalHiringTeamPage } from './pages/local-hiring/local-hiring-team.page';
import { LocalHiringApplicantPage } from './pages/local-hiring/local-hiring-applicant.page';
import { OnboardingPage } from './pages/onboarding/onboarding.page';
import { OnboardingCandidatePage } from './pages/onboarding/onboarding-candidate.page';
import { LockdownScreenComponent } from './pages/lockdown/lockdown-page';
import { SetPasswordPage } from './pages/sign-in/set-password.page';
import { SignInPage } from './pages/sign-in/sign-in.page';
import { authGuard, guestGuard } from './services/auth.guard';

export const routes: Routes = [
  { path: 'login', component: SignInPage, canActivate: [guestGuard], title: 'Sign in · TalentDesk' },
  { path: 'set-password', component: SetPasswordPage, title: 'Choose a password · TalentDesk' },
  {
    path: 'lockdown',
    component: LockdownScreenComponent,
    title: 'TalentDesk',
  },
  {
    path: '',
    redirectTo: 'home',
    pathMatch: 'full',
  },
  {
    path: 'home',
    component: LayoutComponent,
    canActivate: [authGuard],
    children: [
      { path: '', component: HomePage },
    ],
  },
  {
    path: '',
    component: WorkspaceLayoutComponent,
    canActivate: [authGuard],
    children: [
      { path: 'cv-extraction', component: CvExtractionPage },
      { path: 'cv-extraction/:id', component: CvExtractionBatchPage },
      // A General Hiring batch's position and its candidates ("none": the candidates under no position).
      { path: 'cv-extraction/:id/positions/:positionId', component: CvExtractionPositionPage },
      { path: 'local-hiring', component: LocalHiringPage },
      { path: 'local-hiring/create', component: LocalHiringCreatePage },
      // An advert's jobs (utils/advert-key.ts names the advert).
      { path: 'local-hiring/advert/:advertKey', component: LocalHiringAdvertPage },
      { path: 'local-hiring/team', component: LocalHiringTeamPage },
      { path: 'local-hiring/:id', component: LocalHiringJobPage },
      { path: 'onboarding', component: OnboardingPage },
    ],
  },
  {
    path: 'cv-extraction/:id/review',
    component: CvReviewPage,
    canActivate: [authGuard],
  },
  {
    path: 'local-hiring/:id/applicant/:applicantId',
    component: LocalHiringApplicantPage,
    canActivate: [authGuard],
  },
  {
    path: 'onboarding/:id',
    component: OnboardingCandidatePage,
    canActivate: [authGuard],
  },
  {
    path: '**',
    redirectTo: 'home',
  },
];
