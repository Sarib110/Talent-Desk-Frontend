import { environment } from '../../environments/environment';

/** Where the API is: the portal's API_BASE_URL, else its apiBaseUrl, else the environment's; then the API's prefix. */
export function apiRoot(): string {
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  const base = (
    win?.__AGENT_CONFIG__?.API_BASE_URL?.trim() ||
    win?.__NIBRAS_CONTEXT__?.apiBaseUrl ||
    environment.baseUrl ||
    ''
  ).replace(/\/$/, '');
  return `${base}${environment.apiPrefix || '/api'}`;
}
