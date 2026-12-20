import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { TalkService } from '../../services/talk.service';
import { ToastService } from '../../services/toast.service';
import { TranslationService } from '../../services/translation.service';
import {
  SUMMARY_TARGET,
  TalkApplied,
  TalkContext,
  TalkEvent,
  TalkProposal,
  TalkRequest,
  TalkTargetRef,
  requirementTarget,
} from './talk.models';
import { TalkState } from './talk.state';

class FakeTalkService {
  readonly scopes: string[] = [];
  readonly requests: TalkRequest[] = [];
  events: TalkEvent[] = [];
  readonly conversations = vi.fn(() => of([]));
  readonly conversation = vi.fn();
  readonly deleteConversation = vi.fn();
  readonly applyProposal = vi.fn();
  readonly discardProposal = vi.fn();
  readonly versions = vi.fn();
  readonly restore = vi.fn();
  readonly attach = vi.fn();

  async *send(scope: string, request: TalkRequest): AsyncGenerator<TalkEvent> {
    this.scopes.push(scope);
    this.requests.push(request);
    for (const event of this.events) yield event;
  }
}

const APPLICANT = 'a-17';
const SCOPE = `applicants/${APPLICANT}`;
const CONVERSATION = 'c-1';
/** Lets a turn's stream run to its end. */
const settle = () => new Promise((resolve) => setTimeout(resolve));

const STATUS = requirementTarget('req-2');
const ROW: TalkContext = {
  section: 'requirements',
  row: 'req-2',
  label: 'Requirement: Minimum GPA 2.5',
  target: STATUS,
  focus: null,
  prompts: 'requirementRow',
};

function done(proposal: TalkProposal | null = null): TalkEvent {
  return {
    type: 'done',
    message_id: 'm1',
    conversation_id: CONVERSATION,
    title: 'Minimum GPA',
    reply: "I prepared the change to the requirement's status.",
    suggestions: ['Which documents still need review?'],
    proposal,
    sources: [],
  };
}

function statusProposal(): TalkProposal {
  return {
    id: 'p1',
    status: 'pending',
    explanation: 'The transcript shows a GPA of 3.1, above the 2.5 the posting asks for.',
    changes: [{ target: STATUS, label: 'Minimum GPA 2.5: status', before: 'Not met', after: 'Met' }],
  };
}

const STATUS_APPLIED: TalkApplied = {
  status: 'applied',
  changes: [
    {
      index: 0,
      target: STATUS,
      label: 'Minimum GPA 2.5: status',
      edited: false,
      version_id: 'v2',
      previous_text: 'Not met',
      updated_text: 'Met',
    },
  ],
};

describe('TalkState: Ask Gemini on the applicant page', () => {
  let talk: FakeTalkService;
  let state: TalkState;
  /** The targets of each time the page was asked to read the applicant again. */
  let saved: TalkTargetRef[][];

  beforeEach(() => {
    talk = new FakeTalkService();
    TestBed.configureTestingModule({
      providers: [
        TalkState,
        { provide: TalkService, useValue: talk },
        { provide: ToastService, useValue: { show: vi.fn() } },
        {
          provide: TranslationService,
          useValue: { translate: (key: string) => key, language: () => 'en' },
        },
      ],
    });
    state = TestBed.inject(TalkState);
    saved = [];
    state.onSaved = (targets) => {
      saved.push(targets);
    };
  });

  /** The applicant page with its applicant loaded, the chat focused on a requirement's row. */
  async function askAboutRow(...events: TalkEvent[]): Promise<void> {
    state.open(APPLICANT);
    state.ready.set(true);
    state.ask(ROW);
    talk.events = events;
    state.send('Mark this requirement as met');
    await settle();
  }

  it("talks to the applicant's endpoints", async () => {
    await askAboutRow(done());
    expect(talk.scopes).toEqual([SCOPE]);
  });

  it("sends a requirement's status as the target, with the row's label as a title-only focus", async () => {
    await askAboutRow(done());
    expect(state.panelOpen()).toBe(true);
    expect(talk.requests[0]).toMatchObject({
      target: STATUS,
      focus: { title: 'Requirement: Minimum GPA 2.5', text: '' },
      quote: null,
    });
    expect(state.conversationId()).toBe(CONVERSATION);
  });

  it('applies a status change at once, and the page reads the applicant again', async () => {
    await askAboutRow(done(statusProposal()));
    talk.applyProposal.mockReturnValue(of(STATUS_APPLIED));

    await state.apply('p1');

    expect(talk.applyProposal).toHaveBeenCalledWith(SCOPE, 'p1');
    expect(state.proposals()['p1']).toMatchObject({ status: 'applied', busy: null });
    expect(saved).toEqual([[STATUS]]);
    expect(state.canUndo('p1')).toBe(true);
  });

  it('shows why the backend refused an edit, and changes nothing', async () => {
    await askAboutRow(done(statusProposal()));
    const reason = 'Status: write Met, Not met or Needs review';
    talk.applyProposal.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 400, error: { detail: reason } })),
    );

    await state.apply('p1');

    const proposal = state.proposals()['p1'];
    expect(proposal).toMatchObject({ status: 'pending', busy: null });
    expect(proposal.problem).toEqual({ kind: 'error', message: reason });
    expect(saved).toEqual([]);
  });

  it('offers to ask again when the text changed since the edit was suggested', async () => {
    await askAboutRow(done(statusProposal()));
    talk.applyProposal.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 409,
            error: { detail: 'Minimum GPA 2.5: status changed since this was proposed. Ask the assistant again.' },
          }),
      ),
    );

    await state.apply('p1');

    expect(state.proposals()['p1'].problem).toEqual({ kind: 'changed', message: 'talk.editChanged' });
    expect(saved).toEqual([]);
  });

  it('reads the applicant again when saving stopped part way, so what was saved can be undone', async () => {
    await askAboutRow(done(statusProposal()));
    talk.applyProposal.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 500, error: { detail: 'Internal Server Error' } })),
    );

    await state.apply('p1');

    expect(state.proposals()['p1'].status).toBe('failed');
    expect(saved).toEqual([[]]);
  });

  it('says the assistant could not be reached instead of making an answer up', async () => {
    await askAboutRow({ type: 'error', message: '', status: 0 });

    const reply = state.messages().at(-1)!;
    expect(reply).toMatchObject({ role: 'agent', failed: true, text: 'talk.talkUnavailable' });
  });

  it('reopens a conversation focused where its latest question was asked', async () => {
    state.open(APPLICANT);
    state.ready.set(true);
    const resolver = vi.fn(() => ROW);
    state.focusResolver = resolver;
    talk.conversation.mockReturnValue(
      of({
        id: CONVERSATION,
        title: 'Minimum GPA',
        created_at: '2026-12-02T10:00:00Z',
        updated_at: '2026-12-02T10:01:00Z',
        messages: [
          {
            id: 'u1',
            role: 'user',
            content: 'Why is the match 86%?',
            created_at: '2026-12-02T10:00:00Z',
            target: SUMMARY_TARGET,
            quote: null,
            focus_title: 'AI summary',
            attachment_ids: [],
          },
          {
            id: 'u2',
            role: 'user',
            content: 'Mark this requirement as met',
            created_at: '2026-12-02T10:01:00Z',
            target: STATUS,
            quote: null,
            focus_title: 'Requirement: Minimum GPA 2.5',
            attachment_ids: [],
          },
        ],
      }),
    );

    state.openConversation(CONVERSATION);

    expect(resolver).toHaveBeenCalledWith({ target: STATUS, focusTitle: 'Requirement: Minimum GPA 2.5' });
    expect(state.context()).toEqual(ROW);
    expect(state.reveal()).toEqual(ROW);
    expect(state.panelOpen()).toBe(true);
  });

  it('closes the panel with its focus and unsent quote, and keeps the conversation', async () => {
    await askAboutRow(done());
    state.quote.set('GPA 3.1');

    state.closePanel();

    expect(state.panelOpen()).toBe(false);
    expect(state.context()).toBeNull();
    expect(state.quote()).toBeNull();
    expect(state.conversationId()).toBe(CONVERSATION);
  });
});
