import { applyFocusBlur, clearFocusBlur } from './talk.focus';

describe("Focus mode, with Shazam's blur", () => {
  let root: HTMLElement;

  beforeEach(() => {
    document.body.innerHTML = `
      <div class="main">
        <div class="talk-keep" id="header"></div>
        <div class="results">
          <div id="kpis" data-section="kpis"></div>
          <div id="matrix" data-section="matrix">
            <div class="talk-keep" id="matrix-head">Company</div>
            <div id="row-1" data-row="ALPHA CO">ALPHA CO</div>
            <div id="row-2" data-row="BETA LLC">BETA LLC</div>
          </div>
          <div id="reasoning" data-section="reasoning">
            <div id="reasoning-head"></div>
            <div id="reasoning-text"></div>
          </div>
          <app-ask-bar id="ask-bar"></app-ask-bar>
        </div>
      </div>
    `;
    root = document.querySelector<HTMLElement>('.main')!;
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  const element = (id: string) => document.getElementById(id)!;
  const blurred = () => Array.from(document.querySelectorAll('.focus-dim')).map((el) => el.id);

  it("blurs every sibling on the way up from a company's row, but not its table's header", () => {
    const dimmed = applyFocusBlur(element('row-1'), root);

    expect(blurred()).toEqual(['kpis', 'row-2', 'reasoning']);
    expect(dimmed).toHaveLength(3);
    expect(element('matrix-head').classList).not.toContain('focus-dim');
  });

  it('keeps a section, the header and the ask bar sharp, and blurs the other sections', () => {
    applyFocusBlur(element('reasoning'), root);

    expect(blurred()).toEqual(['kpis', 'matrix']);
    expect(element('header').classList).not.toContain('focus-dim');
    expect(element('ask-bar').classList).not.toContain('focus-dim');
  });

  it('clears what it set', () => {
    clearFocusBlur(applyFocusBlur(element('row-2'), root));

    expect(document.querySelectorAll('.focus-dim')).toHaveLength(0);
  });
});
