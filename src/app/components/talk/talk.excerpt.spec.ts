import { partOf, reasoningPart, underHeading, wholeWith } from './talk.excerpt';

const REASONING = [
  '## Award Summary',
  'The best combination awards Package 1 and Package 4 to EASTERN UNITED and Package 2 and Package 3 to GOFSCO, for 25,002,058.650 KWD. No company may win more than two packages, so the cheapest prices alone do not decide it.',
  '',
  '## Award',
  '| Package | Company | Price (KWD) |',
  '|---|---|---|',
  '| Package 1 | EASTERN UNITED | 7,394,028.000 |',
  '| Package 2 | GOFSCO | 6,864,826.740 |',
  '| Package 3 | GOFSCO | 6,080,612.910 |',
  '| Package 4 | EASTERN UNITED | 4,662,591.000 |',
  '',
  '## Rules applied',
  '- A company may be awarded at most two packages.',
  '- Package 5 had no bids and is not awarded.',
  '- AJAL may quote Package 4 only.',
  '',
  '## Notes',
  'The bid files were read in full.',
].join('\n');

const replace = (from: string, to: string) => REASONING.replace(from, to);

describe("reasoningPart: the part of the AI Reasoning a suggested edit's card shows", () => {
  it('shows a shortened section alone, under its heading', () => {
    const after = replace(
      'The best combination awards Package 1 and Package 4 to EASTERN UNITED and Package 2 and Package 3 to GOFSCO, for 25,002,058.650 KWD. No company may win more than two packages, so the cheapest prices alone do not decide it.',
      'EASTERN UNITED wins Packages 1 and 4, GOFSCO Packages 2 and 3: 25,002,058.650 KWD.',
    );

    const part = reasoningPart(REASONING, after)!;

    expect(part.heading).toBe('## Award Summary');
    expect(part.before).toBe(
      'The best combination awards Package 1 and Package 4 to EASTERN UNITED and Package 2 and Package 3 to GOFSCO, for 25,002,058.650 KWD. No company may win more than two packages, so the cheapest prices alone do not decide it.',
    );
    expect(part.after).toBe(
      'EASTERN UNITED wins Packages 1 and 4, GOFSCO Packages 2 and 3: 25,002,058.650 KWD.',
    );
  });

  it('shows a reworded section heading with its section, and no other heading above it', () => {
    const after = replace('## Notes\nThe bid files were read in full.', '## Reading notes\nEvery bid file was read in full.');

    const part = reasoningPart(REASONING, after)!;

    expect(part.heading).toBeNull();
    expect(part.after).toBe('## Reading notes\nEvery bid file was read in full.');
  });

  it('shows one reworded line alone, under the heading of its section', () => {
    const after = replace('- Package 5 had no bids and is not awarded.', '- No company bid for Package 5.');

    const part = reasoningPart(REASONING, after)!;

    expect(part.heading).toBe('## Rules applied');
    expect(part.before).toBe('- Package 5 had no bids and is not awarded.');
    expect(part.after).toBe('- No company bid for Package 5.');
    expect(underHeading(part, part.after)).toBe('## Rules applied\n\n- No company bid for Package 5.');
  });

  it('shows a changed table row with the whole table, so it renders as one', () => {
    const after = replace('| Package 3 | GOFSCO | 6,080,612.910 |', '| Package 3 | GOFSCO | 6,080,612.900 |');

    const part = reasoningPart(REASONING, after)!;

    expect(part.heading).toBe('## Award');
    expect(part.after.split('\n')).toHaveLength(6);
    expect(part.after.startsWith('| Package | Company | Price (KWD) |')).toBe(true);
  });

  it('shows the whole text when most of it changes', () => {
    const rewritten = REASONING.split('\n')
      .map((line) => (line && !line.startsWith('#') ? `${line} (reworded)` : line))
      .join('\n');

    expect(reasoningPart(REASONING, rewritten)).toBeNull();
    expect(reasoningPart(REASONING, REASONING)).toBeNull();
  });

  it("puts the user's wording of the part back in the whole text, and reads it out again", () => {
    const after = replace('- Package 5 had no bids and is not awarded.', '- No company bid for Package 5.');
    const part = reasoningPart(REASONING, after)!;

    const whole = wholeWith(part, '- Nobody bid for Package 5.\n');

    expect(whole).toBe(replace('- Package 5 had no bids and is not awarded.', '- Nobody bid for Package 5.\n'));
    expect(partOf(part, whole)).toBe('- Nobody bid for Package 5.\n');
    expect(partOf(part, `${after}\n`)).toBe('- No company bid for Package 5.');
    expect(partOf(part, 'something else entirely')).toBeNull();
  });
});
