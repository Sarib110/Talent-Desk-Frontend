import { inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { CanActivateFn, Router } from '@angular/router';
import { PortalIntegrationService } from './portal-integration.service';
import { environment } from '../../environments/environment';

export const authGuard: CanActivateFn = async () => {
  const router = inject(Router);
  const platformId = inject(PLATFORM_ID);
  const portalService = inject(PortalIntegrationService);

  if (environment.enableAuthGuard === false) {
    return true;
  }

  if (isPlatformBrowser(platformId)) {
    await portalService.tokenReady;

    const token = portalService.getToken();
    if (token) {
      return true;
    }
    return router.createUrlTree(['/lockdown']);
  }

  return true;
};
