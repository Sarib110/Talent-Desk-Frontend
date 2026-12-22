import { HttpContextToken, HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { throwError } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { ToastService } from './services/toast.service';
import { SessionService } from './services/session.service';
import { TranslationService } from './services/translation.service';

/**
 * Set on a request whose failure the page shows itself (or, for background reloads, should not show at all), so the
 * interceptor does not add a second, technical toast.
 */
export const QUIET = new HttpContextToken<boolean>(() => false);

export const loadingInterceptor: HttpInterceptorFn = (req, next) => {
  const toastService = inject(ToastService);
  const session = inject(SessionService);
  const translation = inject(TranslationService);

  return next(req).pipe(
    catchError((err: HttpErrorResponse) => {
      // Our API refused the login: the page's bar says so once (a signed file link's refusal is not the login).
      if (err?.status === 401 && !req.url.includes('storage.googleapis.com') && !req.url.includes('/auth/')) {
        session.expired.set(true);
        return throwError(() => err);
      }
      // Files (PDF, image, download): the viewer or the caller says what went wrong, in words.
      if (req.context.get(QUIET) || req.responseType !== 'json') return throwError(() => err);
      const detail =
        (typeof err?.error === 'object' && err?.error !== null && (err.error.detail || err.error.message)) ||
        (typeof err?.error === 'string' && err.error) ||
        translation.translate(err?.status === 0 ? 'auth.error.offline' : 'auth.error.failed');
      toastService.show(String(detail), 'error');
      return throwError(() => err);
    })
  );
};
