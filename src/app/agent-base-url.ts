import { InjectionToken } from '@angular/core';

let _baseUrl: string = '/';

export function initAgentBaseUrl(metaUrl?: string): void {
  if (metaUrl) {
    try {
      const url = new URL(metaUrl);
      const lastSlash = url.pathname.lastIndexOf('/');
      _baseUrl = url.pathname.substring(0, lastSlash + 1);
    } catch {
      _baseUrl = '/';
    }
  }
}

export function getAgentBaseUrl(): string {
  return _baseUrl;
}

export const AGENT_BASE_URL = new InjectionToken<string>('AGENT_BASE_URL', {
  providedIn: 'root',
  factory: () => _baseUrl || 'http://localhost:8000',
});
