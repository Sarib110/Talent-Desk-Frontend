import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TalkCitation, TalkSource } from './talk.models';
import { TalkState } from './talk.state';
import { TranslationService } from '../../services/translation.service';
import { AnswerComponent } from './answer.component';

const SOURCES: TalkSource[] = [
  { ref: 'DOC1', document_id: 'd1', filename: 'Contract vol 1.pdf' },
  { ref: 'DOC2', document_id: 'd2', filename: 'Claim letter.pdf' },
];
const AGREEMENT =
  'Contract made this X6 -4 day of 0 CT , 2021 between Kuwait Oil Company and the Contractor.';
const PERIOD =
  '9.2 The Contract Period shall be forty eight (48) months starting from the Date for ' +
  'Commencement. 9.3 The Contractor shall complete the whole of the Works within the Contract ' +
  'Period, and each Section within the time stated for it in the Appendix, including any ' +
  'extension of time granted under Clause 10.';

function citation(fields: Partial<TalkCitation>): TalkCitation {
  return { ...SOURCES[0], page: 6, paragraph: AGREEMENT, quote: null, ...fields };
}

describe('AnswerComponent', () => {
  let openCitation: ReturnType<typeof vi.fn>;

  function render(citations: TalkCitation[]): ComponentFixture<AnswerComponent> {
    openCitation = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        { provide: TalkState, useValue: { openCitation } },
        {
          provide: TranslationService,
          useValue: {
            translate: (key: string, params?: Record<string, string>) =>
              key === 'talk.citationPage' ? `p. ${params?.['page']}` : key,
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(AnswerComponent);
    fixture.componentRef.setInput('text', 'The agreement dates it (DOC1 | page 6).');
    fixture.componentRef.setInput('sources', SOURCES);
    fixture.componentRef.setInput('citations', citations);
    fixture.detectChanges();
    return fixture;
  }

  const entries = (fixture: ComponentFixture<AnswerComponent>) =>
    Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('.answer-sources li'));
  const text = (element: Element | null | undefined) => element?.textContent?.trim();

  it('lists each cited passage under the answer: its file and page, and the paragraph', () => {
    const fixture = render([
      citation({}),
      citation({
        ref: 'DOC2',
        document_id: 'd2',
        filename: 'Claim letter.pdf',
        page: null,
        paragraph: '',
      }),
    ]);
    const element: HTMLElement = fixture.nativeElement;

    expect(text(element.querySelector('.answer-sources-title'))).toBe('talk.sources');
    const [agreement, letter] = entries(fixture);
    expect(text(agreement.querySelector('button.cite'))).toBe('Contract vol 1.pdf · p. 6');
    expect(text(agreement.querySelector('.answer-source-paragraph'))).toBe(AGREEMENT);
    expect(text(letter.querySelector('button.cite'))).toBe('Claim letter.pdf');
    expect(letter.querySelector('.answer-source-paragraph')).toBeNull();
    // The answer itself names no file: its citation is in Sources only.
    expect(text(element.querySelector('div > p'))).toBe('The agreement dates it.');
    expect(element.querySelector('div > p button')).toBeNull();
  });

  it('names a file without its storage prefix and keeps the page beside the name', () => {
    // UAT 2026-10-26: the prefix filled the chip, and the page was cut off.
    const stored = '9e01cad78d3344bbaf9fff6a03934e8a_1)_Double_Deduction_on_Allowance.pdf';
    const fixture = render([citation({ filename: stored, page: 203 })]);
    const chip = entries(fixture)[0].querySelector<HTMLButtonElement>('button.cite')!;

    expect(text(chip.querySelector('.cite-name'))).toBe('1)_Double_Deduction_on_Allowance.pdf');
    expect(text(chip.querySelector('.cite-page'))).toBe('· p. 203');
    expect(chip.title).toBe('1)_Double_Deduction_on_Allowance.pdf · p. 203');
  });

  it("leaves out a saved paragraph that is only a scanned table's empty cells", () => {
    const grid = '| | | | | | | | | | | | | | | | | | | | | | | | |'.repeat(8);
    const fixture = render([
      citation({ paragraph: grid }),
      citation({ page: 20, paragraph: `| | Annexure-I | | Engineer-III | BLOCKED | | 8 |` }),
    ]);
    const [blank, table] = entries(fixture);

    expect(blank.querySelector('.answer-source-paragraph')).toBeNull();
    expect(blank.querySelector('.answer-source-more')).toBeNull();
    expect(text(table.querySelector('.answer-source-paragraph'))).toBe(
      '| Annexure-I | Engineer-III | BLOCKED | 8 |',
    );
  });

  it('opens the cited document at the page from its entry', () => {
    const fixture = render([citation({ page: 20, paragraph: PERIOD })]);

    entries(fixture)[0].querySelector<HTMLButtonElement>('button.cite')!.click();

    expect(openCitation).toHaveBeenCalledWith('d1', 20);
  });

  it('shows a long paragraph in three lines until Show all', () => {
    const fixture = render([citation({}), citation({ page: 20, paragraph: PERIOD })]);
    const [short, long] = entries(fixture);
    expect(short.querySelector('.answer-source-more')).toBeNull();
    const more = long.querySelector<HTMLButtonElement>('.answer-source-more')!;
    expect(long.querySelector('.answer-source-paragraph')?.classList).toContain('is-clamped');
    expect([text(more), more.getAttribute('aria-expanded')]).toEqual([
      'talk.showAll',
      'false',
    ]);

    more.click();
    fixture.detectChanges();

    expect(long.querySelector('.answer-source-paragraph')?.classList).not.toContain('is-clamped');
    expect([text(more), more.getAttribute('aria-expanded')]).toEqual([
      'talk.showLess',
      'true',
    ]);
    expect(openCitation).not.toHaveBeenCalled();
  });

  it('lists a page the answer cites without a passage, by file and page only', () => {
    const fixture = render([]);
    const [entry] = entries(fixture);
    expect(text(entry.querySelector('button.cite'))).toBe('Contract vol 1.pdf · p. 6');
    expect(entry.querySelector('.answer-source-paragraph')).toBeNull();
    expect(text(fixture.nativeElement.querySelector('div > p'))).toBe('The agreement dates it.');
  });

  it("shows Shazam's cursor at the end of the answer while it streams in", () => {
    const fixture = render([]);
    const caret = () => fixture.nativeElement.querySelector('.answer-caret');
    expect(caret()).toBeNull();

    fixture.componentRef.setInput('streaming', true);
    fixture.detectChanges();
    expect(caret()).not.toBeNull();

    // Before the first words, the panel shows its waiting dots instead.
    fixture.componentRef.setInput('text', '');
    fixture.detectChanges();
    expect(caret()).toBeNull();
  });

  it('shows no Sources for an answer that cites nothing', () => {
    const fixture = render([]);
    fixture.componentRef.setInput('text', 'The agreement is dated 2021.');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.answer-sources')).toBeNull();
  });
});
