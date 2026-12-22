import { Injectable, signal } from '@angular/core';

/**
 * Whether the server refused this page's login. The page gets its login (the portal's
 * token, or a session of its own) when it loads, so once it ends only a reload brings a new one: the background reloads stop and the page says so.
 */
@Injectable({ providedIn: 'root' })
export class SessionService {
  readonly expired = signal(false);
}
