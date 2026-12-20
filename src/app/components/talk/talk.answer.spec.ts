import { citedPages, renderAnswer, withoutCitations } from './talk.answer';

/** The answer as a document, as the page shows it. */
function render(text: string, streaming = false): HTMLElement {
  const host = document.createElement('div');
  host.innerHTML = renderAnswer(text, streaming);
  return host;
}

describe('renderAnswer', () => {
  it('renders Markdown', () => {
    const html = render('**Delay** counted:\n\n- from the request\n- per Clause 5.2');
    expect(html.querySelector('strong')?.textContent).toBe('Delay');
    expect(html.querySelectorAll('li')).toHaveLength(2);
  });

  it('leaves the citations out of the text: the files and pages are listed under the answer', () => {
    const html = render('Clause 5.2 sets it (DOC2 | page 14).');
    expect(html.querySelector('button')).toBeNull();
    expect(html.textContent?.trim()).toBe('Clause 5.2 sets it.');
  });

  it('leaves out a citation the stream is still writing', () => {
    expect(render('Clause 5.2 sets it (DOC2 | pa', true).textContent?.trim()).toBe(
      'Clause 5.2 sets it',
    );
    expect(render('It is stated in DOC', true).textContent?.trim()).toBe('It is stated in');
  });

  it('sanitises the HTML', () => {
    const html = render('Hi <img src=x onerror="alert(1)"><script>alert(2)</script>');
    expect(html.querySelector('script')).toBeNull();
    expect(html.querySelector('img')?.getAttribute('onerror')).toBeNull();
  });
});

describe('withoutCitations', () => {
  it('takes out citations with their brackets, alone or in groups', () => {
    expect(withoutCitations('It counts from the request (DOC2 | page 14).')).toBe(
      'It counts from the request.',
    );
    expect(withoutCitations('See the agreement [DOC2 | pages 3-4; DOC3 | p. 7], too.')).toBe(
      'See the agreement, too.',
    );
    expect(
      withoutCitations('The Start Date is 31/Jul/2023 [DOC4 | page 4], [DOC5 | page 59] and [DOC6 | page 7].'),
    ).toBe('The Start Date is 31/Jul/2023.');
    expect(withoutCitations('انظر البند 5 (DOC2 | صفحة ١٤).')).toBe('انظر البند 5.');
  });

  it('keeps list indentation and text without citations as it is', () => {
    const text = '- first (DOC1 | page 2)\n  - nested point';
    expect(withoutCitations(text)).toBe('- first\n  - nested point');
    expect(withoutCitations('No sources  here (yes).')).toBe('No sources  here (yes).');
  });
});

describe('citedPages', () => {
  it('reads groups, page ranges and Arabic digits, each page once', () => {
    expect(
      citedPages('انظر [DOC2 | pages 3-4; DOC3 | صفحة ١٢] and again (DOC2 | page 3).'),
    ).toEqual([
      { ref: 'DOC2', page: 3, pages: '3-4' },
      { ref: 'DOC3', page: 12, pages: '12' },
    ]);
  });
});
