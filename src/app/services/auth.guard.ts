import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';
import { PortalIntegrationService } from './portal-integration.service';

/** Only for people signed in: with the portal's token, or with a session of their own. */
export const authGuard: CanActivateFn = async (_route, state) => {
  const router = inject(Router);
  const auth = inject(AuthService);
  const portal = inject(PortalIntegrationService);

  await portal.tokenReady;
  if (portal.getToken()) return true;
  const user = await auth.load().catch(() => null);
  if (user) return true;
  if (auth.inPortal) return router.createUrlTree(['/lockdown']);
  return router.createUrlTree(['/login'], { queryParams: state.url === '/home' ? {} : { next: state.url } });
};

/** The sign-in page is for people who are not signed in yet. */
export const guestGuard: CanActivateFn = async () => {
  const router = inject(Router);
  const user = await inject(AuthService).load().catch(() => null);
  return user ? router.createUrlTree(['/home']) : true;
};
