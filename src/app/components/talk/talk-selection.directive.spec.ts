import { askFor, buttonPlace, spotAt } from './talk-selection.directive';

describe('TalkSelectionDirective: where the Ask Gemini button goes', () => {
  const rect = (left: number, top: number, width: number, height: number) =>
    ({ left, top, width, height, bottom: top + height, right: left + width }) as DOMRect;

  it('centres it 40px above the words, or 8px below them near the top, as Shazam does', () => {
    expect(buttonPlace(rect(200, 300, 100, 20), 1200)).toEqual({ top: 260, left: 250 });
    expect(buttonPlace(rect(200, 48, 100, 20), 1200)).toEqual({ top: 76, left: 250 });
  });

  it('keeps it clear of the window sides', () => {
    expect(buttonPlace(rect(0, 300, 20, 20), 1200).left).toBe(60);
    expect(buttonPlace(rect(1180, 300, 20, 20), 1200).left).toBe(1140);
  });
});

describe('TalkSelectionDirective: where a selection is', () => {
  let host: HTMLElement;

  beforeEach(() => {
    document.body.innerHTML = `
      <div id="main">
        <header><h1 id="title">Evaluation Details</h1></header>
        <div data-section="kpis">
          <span id="label">Best Combination Total Price</span>
          <span id="total">29,671,695.024 KWD</span>
        </div>
        <div data-section="matrix">
          <div data-row="ALPHA CO">
            <div id="first">ALPHA CO</div>
            <div><button id="ask">Ask</button></div>
          </div>
          <div data-row="BETA LLC"><div id="second">BETA LLC</div></div>
        </div>
      </div>
    `;
    host = document.getElementById('main')!;
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  const text = (id: string) => document.getElementById(id)!.firstChild!;

  function range(start: Node, startOffset: number, end: Node, endOffset: number): Range {
    const selected = document.createRange();
    selected.setStart(start, startOffset);
    selected.setEnd(end, endOffset);
    return selected;
  }

  it("finds the section and the company's row that hold a node", () => {
    expect(spotAt(text('first'), host)).toEqual({ section: 'matrix', row: 'ALPHA CO' });
    expect(spotAt(document.getElementById('label')!, host)).toEqual({ section: 'kpis', row: null });
    expect(spotAt(text('title'), host)).toBeNull();
  });

  it('asks about words in one row with that row', () => {
    expect(askFor(range(text('first'), 0, text('first'), 5), host)).toEqual({
      section: 'matrix',
      row: 'ALPHA CO',
      quote: 'ALPHA',
    });
  });

  it('asks about words across rows with their section, and across sections with no focus', () => {
    expect(askFor(range(text('first'), 6, text('second'), 4), host)).toMatchObject({
      section: 'matrix',
      row: null,
    });
    expect(askFor(range(text('total'), 0, text('first'), 5), host)).toMatchObject({
      section: null,
      row: null,
    });
  });

  it('keeps a triple-click in its section, though it ends at the start of the next one', () => {
    const next = document.querySelector('[data-section="matrix"]')!;

    expect(askFor(range(document.getElementById('total')!, 0, next, 0), host)).toEqual({
      section: 'kpis',
      row: null,
      quote: '29,671,695.024 KWD',
    });
  });

  it('does not ask about the header, controls or blank space', () => {
    expect(askFor(range(text('title'), 0, text('label'), 3), host)).toBeNull();
    expect(askFor(range(text('ask'), 0, text('ask'), 3), host)).toBeNull();
    expect(askFor(range(text('first'), 5, text('first'), 6), host)).toBeNull();
  });
});
