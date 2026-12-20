import { HttpInterceptorFn } from '@angular/common/http';
import { inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { PortalIntegrationService } from './services/portal-integration.service';

/** Signed GCS URLs must not receive app JWT (breaks signature / CORS). */
function isGoogleCloudStorageUrl(url: string): boolean {
  if (!url.startsWith('http')) {
    return false;
  }
  try {
    const host = new URL(url).hostname;
    return host === 'storage.googleapis.com' || host.endsWith('.storage.googleapis.com');
  } catch {
    return false;
  }
}

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (isGoogleCloudStorageUrl(req.url)) {
    return next(req);
  }

  const portalService = inject(PortalIntegrationService);
  const platformId = inject(PLATFORM_ID);
  const isBrowser = isPlatformBrowser(platformId);

  const token = portalService.getToken()
    || (isBrowser ? localStorage.getItem('auth_token') : null);
  const lang = (isBrowser && (localStorage.getItem('lang') || localStorage.getItem('app-language'))) || 'en';

  let headers = req.headers.set('Accept-Language', lang);
  if (token) {
    headers = headers.set('Authorization', `Bearer ${token}`);
  }

  return next(req.clone({ headers }));
};
