import { HttpErrorResponse } from '@angular/common/http';
import { describe, expect, it } from 'vitest';
import { authErrorKey, safeNext } from './auth.service';

describe('safeNext', () => {
  const next = (path: string | null) => safeNext(path, 'https://app.test');

  it('opens a page of the app', () => {
    expect(next('/local-hiring/job-1?stage=review#top')).toBe('/local-hiring/job-1?stage=review#top');
  });

  it('never leaves the app', () => {
    for (const bad of ['https://evil.test/home', '//evil.test', '/\\evil.test', 'javascript:alert(1)', '/.//evil.test']) {
      expect(next(bad), bad).toBe('/home');
    }
  });

  it('goes to the Overview when there is nowhere else to go', () => {
    for (const none of [null, '', '/login?next=/home', '/set-password']) expect(next(none)).toBe('/home');
  });
});

describe('authErrorKey', () => {
  it('names each refusal', () => {
    const key = (status: number) => authErrorKey(new HttpErrorResponse({ status }));
    expect([401, 403, 404, 429, 0, 500].map(key)).toEqual(['wrong', 'wrongCurrent', 'linkGone', 'wait', 'offline', 'failed']);
    expect(authErrorKey(new Error('x'))).toBe('failed');
  });
});
