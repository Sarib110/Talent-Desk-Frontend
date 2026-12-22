import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { apiRoot } from './services/api-root';
import { PortalIntegrationService } from './services/portal-integration.service';

/** Our API gets the portal's token, or else the session cookie. Signed file links must get neither. */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith(apiRoot())) return next(req);

  const portal = inject(PortalIntegrationService);
  const token = portal.getToken();
  const lang = localStorage.getItem('lang') || localStorage.getItem('app-language') || 'en';
  const headers = req.headers.set('Accept-Language', lang);
  return next(
    token
      ? req.clone({ headers: headers.set('Authorization', `Bearer ${token}`) })
      : req.clone({ headers, withCredentials: !portal.inPortal }),
  );
};
