import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { TalkService } from '../../services/talk.service';
import { ToastService } from '../../services/toast.service';
import { TranslationService } from '../../services/translation.service';
import { TalkContext, requirementTarget } from './talk.models';
import { TalkPanelComponent } from './talk-panel.component';
import { TalkState } from './talk.state';

describe('TalkPanelComponent', () => {
  let state: TalkState;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        TalkState,
        { provide: TalkService, useValue: { conversations: () => of([]) } },
        { provide: ToastService, useValue: { show: vi.fn() } },
        {
          provide: TranslationService,
          useValue: {
            translate: (key: string, params?: Record<string, string>) =>
              params?.['label'] ? `${key}:${params['label']}` : key,
            language: () => 'en',
          },
        },
      ],
    });
    state = TestBed.inject(TalkState);
    state.open('app-1');
    state.ready.set(true);
  });

  function render(): HTMLElement {
    const fixture = TestBed.createComponent(TalkPanelComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('closes from its close button, the first in its header', () => {
    state.newConversation();
    const close = render().querySelector<HTMLButtonElement>('.head button')!;

    expect(close.getAttribute('aria-label')).toBe('talk.close');
    close.click();

    expect(state.panelOpen()).toBe(false);
  });

  it("opens on Gemini's greeting with the starter questions under it", () => {
    state.newConversation();
    const panel = render();

    expect(panel.querySelector('.greeting')!.textContent!.trim()).toBe('talk.greeting');
    expect(panel.querySelectorAll('app-prompt-chips .chip')).toHaveLength(4);
    expect(panel.querySelector('.focus')).toBeNull();
  });

  it('shows what the chat is focused on in the banner, and clears it from there', () => {
    const row: TalkContext = {
      section: 'requirements',
      row: 'req-1',
      label: 'Requirement: Minimum GPA 2.5',
      target: requirementTarget('req-1'),
      focus: null,
      prompts: 'requirementRow',
    };
    state.ask(row);
    const panel = render();

    expect(panel.querySelector('.focus-label')!.textContent!.trim()).toBe('Requirement: Minimum GPA 2.5');
    expect(panel.querySelector('.greeting')!.textContent!.trim()).toBe(
      'talk.greetingFocused:Requirement: Minimum GPA 2.5',
    );
    panel.querySelector<HTMLButtonElement>('.focus-clear')!.click();

    expect(state.context()).toBeNull();
    expect(state.panelOpen()).toBe(true);
  });
});
