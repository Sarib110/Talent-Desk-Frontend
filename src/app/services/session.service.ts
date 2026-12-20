import { Injectable, signal } from '@angular/core';

/**
 * Whether the server refused this page's login. The portal gives the page a token when it loads and never renews
 * it, so once it expires only a reload brings a new one: the background reloads stop and the page says so.
 */
@Injectable({ providedIn: 'root' })
export class SessionService {
  readonly expired = signal(false);
}
