import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { firstValueFrom } from 'rxjs';
import { QUIET } from '../loading.interceptor';
import { CvRecruitmentApiService } from './cv-recruitment-api.service';

describe('CvRecruitmentApiService findings', () => {
  let api: CvRecruitmentApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    api = TestBed.inject(CvRecruitmentApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('posts a comment on one finding, quietly, and hands back the applicant', async () => {
    const reply = firstValueFrom(api.commentOnFinding('job 1', 'app/2', 'koc-major', 'Checked against the original.'));
    const req = http.expectOne((r) => r.url.endsWith('/local-hiring/jobs/job%201/applicants/app%2F2/findings/koc-major/comments'));
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ text: 'Checked against the original.' });
    expect(req.request.context.get(QUIET)).toBe(true);
    req.flush({ applicant: { id: 'app/2', findingReviews: { 'koc-major': { verified: null, comments: [] } } } });
    expect((await reply).applicant.findingReviews['koc-major'].verified).toBeNull();
  });

  it('marks a finding verified and takes the mark off', async () => {
    const on = firstValueFrom(api.verifyFinding('job-1', 'app-2', 'doc 1', true));
    const first = http.expectOne((r) => r.url.endsWith('/applicants/app-2/findings/doc%201/verify'));
    expect(first.request.method).toBe('POST');
    expect(first.request.body).toEqual({ verified: true });
    first.flush({ applicant: { id: 'app-2' } });
    await on;

    const off = firstValueFrom(api.verifyFinding('job-1', 'app-2', 'doc 1', false));
    const second = http.expectOne((r) => r.url.endsWith('/findings/doc%201/verify'));
    expect(second.request.body).toEqual({ verified: false });
    second.flush({ applicant: { id: 'app-2' } });
    expect((await off).applicant.id).toBe('app-2');
  });
});
