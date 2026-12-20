import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { TalkService } from '../../services/talk.service';
import { ToastService } from '../../services/toast.service';
import { TranslationService } from '../../services/translation.service';
import { EditActionsComponent } from './edit-actions.component';
import { TalkApplied, requirementTarget } from './talk.models';
import { ProposalView, TalkState } from './talk.state';

/** A requirement's status, set to Met in the chat, as its card shows it. */
function statusView(patch: Partial<ProposalView> = {}): ProposalView {
  return {
    id: 'p1',
    status: 'pending',
    explanation: 'The transcript shows a GPA of 3.1, above the 2.5 the posting asks for.',
    changes: [
      {
        target: requirementTarget('req-1'),
        label: 'Minimum GPA 2.5: status',
        before: 'Not met',
        after: 'Met',
      },
    ],
    messageId: 1,
    index: 0,
    mode: 'changes',
    busy: null,
    problem: null,
    skipped: [],
    edits: {},
    editing: [],
    warnings: null,
    ...patch,
  };
}

const APPLIED: TalkApplied = {
  status: 'applied',
  changes: [
    {
      index: 0,
      target: requirementTarget('req-1'),
      label: 'Minimum GPA 2.5: status',
      edited: false,
      version_id: 'v1',
      previous_text: 'Not met',
      updated_text: 'Met',
    },
  ],
};

describe('EditActionsComponent: applying an edit to the applicant', () => {
  let state: TalkState;
  let applyProposal: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    applyProposal = vi.fn(() => of(APPLIED));
    TestBed.configureTestingModule({
      providers: [
        TalkState,
        { provide: TalkService, useValue: { conversations: () => of([]), applyProposal } },
        { provide: ToastService, useValue: { show: vi.fn() } },
        {
          provide: TranslationService,
          useValue: {
            translate: (key: string, params?: Record<string, string>) =>
              params ? `${key}:${Object.values(params).join('/')}` : key,
            language: () => 'en',
          },
        },
      ],
    });
    state = TestBed.inject(TalkState);
    state.open('app-1');
  });

  function render(view: ProposalView) {
    state.proposals.set({ [view.id]: view });
    const fixture = TestBed.createComponent(EditActionsComponent);
    fixture.componentRef.setInput('proposalId', view.id);
    fixture.detectChanges();
    return fixture;
  }

  const labels = (host: HTMLElement) =>
    Array.from(host.querySelectorAll('button')).map((button) => button.textContent!.trim());

  it('saves on Apply, with no step to confirm, and the page reads the applicant again', async () => {
    const onSaved = vi.fn(async () => true);
    state.onSaved = onSaved;
    const fixture = render(statusView());
    const host = fixture.nativeElement as HTMLElement;

    expect(labels(host).slice(0, 2)).toEqual(['talk.apply', 'talk.discard']);
    host.querySelector<HTMLButtonElement>('button.primary')!.click();
    await vi.waitFor(() => expect(state.proposals()['p1'].status).toBe('applied'));
    fixture.detectChanges();

    expect(applyProposal).toHaveBeenCalledTimes(1);
    expect(applyProposal).toHaveBeenCalledWith('applicants/app-1', 'p1');
    expect(onSaved).toHaveBeenCalledWith([requirementTarget('req-1')]);
    expect(host.querySelector('.note')!.textContent).toContain('talk.applied');
  });

  it("shows the chat's dots and no buttons while it saves", () => {
    const host = render(statusView({ busy: 'apply' })).nativeElement as HTMLElement;

    expect(host.querySelector('.applying')!.textContent).toContain('talk.applying');
    expect(host.querySelector('.applying app-typing-dots')).not.toBeNull();
    expect(host.querySelector('button')).toBeNull();
  });

  it('applies only the changes kept: "Apply 1 of 2" when one is left out', () => {
    const view = statusView({ skipped: [1] });
    view.changes = [
      ...view.changes,
      {
        target: { key: 'requirement_result', ref: 'req-1' },
        label: 'Minimum GPA 2.5: result',
        before: 'GPA not found',
        after: 'GPA 3.1 (transcript)',
      },
    ];
    const host = render(view).nativeElement as HTMLElement;

    expect(labels(host)[0]).toBe('talk.applySome:1/2');
  });
});
