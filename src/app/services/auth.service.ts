import { Injectable, inject, signal } from '@angular/core';
import { HttpClient, HttpContext, HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { QUIET } from '../loading.interceptor';
import { apiRoot } from './api-root';
import { PortalIntegrationService } from './portal-integration.service';

export interface AuthUser {
  email: string;
  name: string;
}

/** Who a one-time link is for; `reset` when they already had a password. */
export interface AccountLink extends AuthUser {
  reset: boolean;
}

interface SessionReply {
  user: AuthUser | null;
  /** Signed in with a TalentDesk password, not through the portal. */
  account: boolean;
}

/** A path of this app to open after signing in; the Overview for anything else (another site's address included). */
export function safeNext(next: string | null | undefined, origin = window.location.origin): string {
  try {
    const url = new URL(next || '/home', origin);
    const path = url.pathname + url.search + url.hash;
    return url.origin === origin && !/^\/(login|set-password)\b/.test(path) && !path.startsWith('//') ? path : '/home';
  } catch {
    return '/home';
  }
}

/** Which message a refused sign-in or password change shows (auth.error.*). */
export function authErrorKey(err: unknown): string {
  const status = err instanceof HttpErrorResponse ? err.status : -1;
  if (status === 401) return 'wrong';
  if (status === 403) return 'wrongCurrent';
  if (status === 404) return 'linkGone';
  if (status === 429) return 'wait';
  return status === 0 ? 'offline' : 'failed';
}

/** The person signed in. The session itself is a cookie the page cannot read; the server says whose it is. */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly quiet = { context: new HttpContext().set(QUIET, true) };

  readonly user = signal<AuthUser | null>(null);
  /** They have a password here, so they may change it and sign out. */
  readonly hasAccount = signal(false);
  /** Inside the company portal, which signs people in itself. */
  readonly inPortal = inject(PortalIntegrationService).inPortal;

  private post<T>(path: string, body: object = {}): Promise<T> {
    return firstValueFrom(this.http.post<T>(`${apiRoot()}/auth/${path}`, body, this.quiet));
  }

  private keep(reply: SessionReply): AuthUser | null {
    this.user.set(reply.user);
    this.hasAccount.set(reply.account);
    return reply.user;
  }

  /** Asks the server once who is signed in; afterwards the answer is kept. */
  async load(): Promise<AuthUser | null> {
    return this.user() ?? this.keep(await firstValueFrom(this.http.get<SessionReply>(`${apiRoot()}/auth/session`, this.quiet)));
  }

  async signIn(email: string, password: string, remember: boolean): Promise<void> {
    this.keep(await this.post<SessionReply>('sign-in', { email, password, remember }));
  }

  /** The page loads again afterwards, so nothing one person opened stays in memory for the next. */
  async signOut(): Promise<void> {
    await this.post('sign-out');
    window.location.assign('/login');
  }

  readLink(token: string): Promise<AccountLink> {
    return this.post('link', { token });
  }

  async setPassword(token: string, name: string, password: string): Promise<void> {
    this.keep(await this.post<SessionReply>('set-password', { token, name, password }));
  }

  changePassword(current: string, password: string): Promise<unknown> {
    return this.post('change-password', { current, password });
  }
}
