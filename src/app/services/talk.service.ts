import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import {
  TalkApplied,
  TalkApplyBody,
  TalkAttachment,
  TalkConversation,
  TalkConversationSummary,
  TalkEvent,
  TalkRequest,
  TalkRestore,
  TalkTargetRef,
  TalkVersion,
} from '../components/talk/talk.models';
import { environment } from '../../environments/environment';
import { PortalIntegrationService } from './portal-integration.service';

/** Where an applicant's chat endpoints are: /api/talk/applicants/{id}. */
export function applicantScope(applicantId: string): string {
  return `applicants/${encodeURIComponent(applicantId)}`;
}

// The other pages' chats, which answer only (the backend's page_talk.py): a page that lists has
// the one record "all"; a page about one item names it.
export const HOME_SCOPE = 'home/all';
export const CV_EXTRACTION_SCOPE = 'cv-extraction/all';
export const LOCAL_HIRING_SCOPE = 'local-hiring/all';
export const ONBOARDING_SCOPE = 'onboarding/all';

export function batchScope(batchId: string): string {
  return `batches/${encodeURIComponent(batchId)}`;
}

export function cvScope(cvId: string): string {
  return `cvs/${encodeURIComponent(cvId)}`;
}

/** An advert's page: its key (utils/advert-key.ts), as the backend's advert chat reads it (page_talk.advert_key). */
export function advertScope(advertKey: string): string {
  return `adverts/${encodeURIComponent(advertKey)}`;
}

export function jobScope(jobId: string): string {
  return `jobs/${encodeURIComponent(jobId)}`;
}

export function candidateScope(candidateId: string): string {
  return `candidates/${encodeURIComponent(candidateId)}`;
}

/**
 * Ask Gemini on the applicant page: the backend's chat endpoints under
 * /api/talk/<scope>. The auth interceptor signs every call but the message
 * stream, which goes by fetch and is signed here the same way.
 */
@Injectable({ providedIn: 'root' })
export class TalkService {
  private readonly http = inject(HttpClient);
  private readonly portal = inject(PortalIntegrationService);

  /**
   * Sends a message and yields the reply as it streams. The last event is `done` or `error`;
   * a failed connection is an `error` with status 0. Nothing is yielded once `signal` aborts.
   */
  async *send(
    scope: string,
    request: TalkRequest,
    signal?: AbortSignal,
  ): AsyncGenerator<TalkEvent> {
    let response: Response;
    try {
      // A POST stream, so fetch rather than EventSource; fetch skips the HTTP interceptors.
      const token = this.token();
      response = await fetch(this.talkUrl(scope, '/messages'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept-Language': request.lang,
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(request),
        signal,
      });
    } catch {
      if (!signal?.aborted) yield { type: 'error', message: '', status: 0 };
      return;
    }
    if (!response.ok || !response.body) {
      yield { type: 'error', message: await errorDetail(response), status: response.status };
      return;
    }
    let finished = false;
    try {
      for await (const event of readEvents(response.body)) {
        finished ||= event.type === 'done' || event.type === 'error';
        yield event;
      }
    } catch {
      // The connection dropped or was aborted; reported below.
    }
    if (!finished && !signal?.aborted) yield { type: 'error', message: '', status: 0 };
  }

  /** The user's conversations in the scope, latest first. */
  conversations(scope: string): Observable<TalkConversationSummary[]> {
    return this.http
      .get<{
        conversations: TalkConversationSummary[];
      }>(this.talkUrl(scope, '/conversations'))
      .pipe(map((response) => response.conversations ?? []));
  }

  /** One conversation with its messages, oldest first. */
  conversation(scope: string, conversationId: string): Observable<TalkConversation> {
    return this.http.get<TalkConversation>(
      this.talkUrl(scope, `/conversations/${encodeURIComponent(conversationId)}`),
    );
  }

  /** Deletes a conversation, its messages and its proposals; applied edits stay. */
  deleteConversation(scope: string, conversationId: string): Observable<void> {
    return this.http.delete<void>(
      this.talkUrl(scope, `/conversations/${encodeURIComponent(conversationId)}`),
    );
  }

  /**
   * Saves a proposal's changes: all of them as proposed, or with a body only those chosen, each
   * in the user's own wording if given. 409 when it was resolved or a chosen text moved on since;
   * 400 when a text cannot change (a document without a file, an applicant from KOC's form data);
   * 422 with `detail.problems` when the user's wording fails the fact check.
   */
  applyProposal(
    scope: string,
    proposalId: string,
    body: TalkApplyBody = {},
  ): Observable<TalkApplied> {
    return this.http.post<TalkApplied>(
      this.talkUrl(scope, `/proposals/${encodeURIComponent(proposalId)}/apply`),
      body,
    );
  }

  discardProposal(scope: string, proposalId: string): Observable<{ status: 'discarded' }> {
    return this.http.post<{ status: 'discarded' }>(
      this.talkUrl(scope, `/proposals/${encodeURIComponent(proposalId)}/discard`),
      {},
    );
  }

  /** Uploads a PDF, Word or text file for the next message to use. */
  attach(scope: string, file: File): Observable<TalkAttachment> {
    const form = new FormData();
    form.append('file', file);
    return this.http.post<TalkAttachment>(this.talkUrl(scope, '/attachments'), form);
  }

  /** A target's saved texts, newest first. */
  versions(scope: string, target: TalkTargetRef): Observable<TalkVersion[]> {
    let params = new HttpParams().set('target_key', target.key);
    if (target.ref) params = params.set('target_ref', target.ref);
    return this.http
      .get<{ versions: TalkVersion[] }>(this.talkUrl(scope, '/versions'), { params })
      .pipe(map((response) => response.versions ?? []));
  }

  /** Puts a saved text back; a status put back changes what follows from it too. */
  restore(scope: string, versionId: string): Observable<TalkRestore> {
    return this.http.post<TalkRestore>(
      this.talkUrl(scope, `/versions/${encodeURIComponent(versionId)}/restore`),
      {},
    );
  }

  /** The words of a WebM/Opus recording. */
  transcribe(audio: Blob, lang: 'en' | 'ar'): Observable<string> {
    const form = new FormData();
    form.append('audio', audio, 'speech.webm');
    form.append('lang', lang);
    return this.http
      .post<{ text: string }>(`${this.apiRoot}/talk/speech-to-text`, form)
      .pipe(map((response) => response.text ?? ''));
  }

  /** The API root, as CvRecruitmentApiService builds it (the portal's API_BASE_URL, else its apiBaseUrl, else the environment's). */
  private get apiRoot(): string {
    const win = typeof window !== 'undefined' ? (window as any) : undefined;
    const base = (
      win?.__AGENT_CONFIG__?.API_BASE_URL?.trim() ||
      win?.__NIBRAS_CONTEXT__?.apiBaseUrl ||
      environment.baseUrl ||
      ''
    ).replace(/\/$/, '');
    const prefix = environment.apiPrefix || '/api';
    return `${base}${prefix}`;
  }

  private talkUrl(scope: string, path: string): string {
    return `${this.apiRoot}/talk/${scope}${path}`;
  }

  /** The token the auth interceptor would send (auth.interceptor.ts). */
  private token(): string | null {
    const stored = typeof localStorage !== 'undefined' ? localStorage.getItem('auth_token') : null;
    return this.portal.getToken() || stored;
  }
}

/** The events of a server-sent event stream: one JSON object per `data:` line. */
export async function* readEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<TalkEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      const lines = buffer.split('\n');
      buffer = done ? '' : (lines.pop() ?? '');
      for (const line of lines) {
        const event = parseEvent(line);
        if (event) yield event;
      }
      if (done) return;
    }
  } finally {
    // Closes the connection when the reader stops early.
    reader.cancel().catch(() => undefined);
  }
}

function parseEvent(line: string): TalkEvent | null {
  const data = line.trim();
  if (!data.startsWith('data:')) return null;
  try {
    return JSON.parse(data.slice(5)) as TalkEvent;
  } catch {
    return null;
  }
}

async function errorDetail(response: Response): Promise<string> {
  try {
    const body = await response.json();
    return typeof body?.detail === 'string' ? body.detail : '';
  } catch {
    return '';
  }
}
