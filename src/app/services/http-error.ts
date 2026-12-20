import { HttpErrorResponse } from '@angular/common/http';

/**
 * The reason the backend gave for a failed request ({"detail": "..."}), also when the request asked for an
 * ArrayBuffer or a Blob and the error body came back in that form. Empty when there is none.
 */
export function errorDetail(err: unknown): string {
  if (!(err instanceof HttpErrorResponse)) return '';
  let body: unknown = err.error;
  if (body instanceof ArrayBuffer) body = new TextDecoder().decode(body);
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      return '';
    }
  }
  const detail = (body as { detail?: unknown } | null)?.detail;
  return typeof detail === 'string' ? detail : '';
}

/** As errorDetail, for a Blob error body (read asynchronously). */
export async function errorDetailAsync(err: unknown): Promise<string> {
  if (err instanceof HttpErrorResponse && err.error instanceof Blob) {
    try {
      const parsed = JSON.parse(await err.error.text());
      return typeof parsed?.detail === 'string' ? parsed.detail : '';
    } catch {
      return '';
    }
  }
  return errorDetail(err);
}
