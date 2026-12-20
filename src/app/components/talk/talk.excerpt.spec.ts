import { partOf, reasoningPart, underHeading, wholeWith } from './talk.excerpt';

const REASONING = [
  '## Shortlist Summary',
  'The panel shortlists Ahmad Saleh for Posts 1 and 4 and Mariam Yousef for Posts 2 and 3, with an average score of 86.5. No candidate may hold more than two posts, so the top scores alone do not decide it.',
  '',
  '## Shortlist',
  '| Post | Candidate | Score |',
  '|---|---|---|',
  '| Post 1 | AHMAD SALEH | 7,394,028.000 |',
  '| Post 2 | MARIAM YOUSEF | 6,864,826.740 |',
  '| Post 3 | MARIAM YOUSEF | 6,080,612.910 |',
  '| Post 4 | AHMAD SALEH | 4,662,591.000 |',
  '',
  '## Rules applied',
  '- A candidate may hold at most two posts.',
  '- Post 5 had no applicants and stays open.',
  '- KHALID NASSER may apply for Post 4 only.',
  '',
  '## Notes',
  'The CV files were read in full.',
].join('\n');

const replace = (from: string, to: string) => REASONING.replace(from, to);

describe("reasoningPart: the part of the AI Reasoning a suggested edit's card shows", () => {
  it('shows a shortened section alone, under its heading', () => {
    const after = replace(
      'The panel shortlists Ahmad Saleh for Posts 1 and 4 and Mariam Yousef for Posts 2 and 3, with an average score of 86.5. No candidate may hold more than two posts, so the top scores alone do not decide it.',
      'Ahmad Saleh takes Posts 1 and 4, Mariam Yousef Posts 2 and 3: average 86.5.',
    );

    const part = reasoningPart(REASONING, after)!;

    expect(part.heading).toBe('## Shortlist Summary');
    expect(part.before).toBe(
      'The panel shortlists Ahmad Saleh for Posts 1 and 4 and Mariam Yousef for Posts 2 and 3, with an average score of 86.5. No candidate may hold more than two posts, so the top scores alone do not decide it.',
    );
    expect(part.after).toBe(
      'Ahmad Saleh takes Posts 1 and 4, Mariam Yousef Posts 2 and 3: average 86.5.',
    );
  });

  it('shows a reworded section heading with its section, and no other heading above it', () => {
    const after = replace('## Notes\nThe CV files were read in full.', '## Reading notes\nEvery CV file was read in full.');

    const part = reasoningPart(REASONING, after)!;

    expect(part.heading).toBeNull();
    expect(part.after).toBe('## Reading notes\nEvery CV file was read in full.');
  });

  it('shows one reworded line alone, under the heading of its section', () => {
    const after = replace('- Post 5 had no applicants and stays open.', '- No company bid for Post 5.');

    const part = reasoningPart(REASONING, after)!;

    expect(part.heading).toBe('## Rules applied');
    expect(part.before).toBe('- Post 5 had no applicants and stays open.');
    expect(part.after).toBe('- No company bid for Post 5.');
    expect(underHeading(part, part.after)).toBe('## Rules applied\n\n- No company bid for Post 5.');
  });

  it('shows a changed table row with the whole table, so it renders as one', () => {
    const after = replace('| Post 3 | MARIAM YOUSEF | 6,080,612.910 |', '| Post 3 | MARIAM YOUSEF | 6,080,612.900 |');

    const part = reasoningPart(REASONING, after)!;

    expect(part.heading).toBe('## Shortlist');
    expect(part.after.split('\n')).toHaveLength(6);
    expect(part.after.startsWith('| Post | Candidate | Score |')).toBe(true);
  });

  it('shows the whole text when most of it changes', () => {
    const rewritten = REASONING.split('\n')
      .map((line) => (line && !line.startsWith('#') ? `${line} (reworded)` : line))
      .join('\n');

    expect(reasoningPart(REASONING, rewritten)).toBeNull();
    expect(reasoningPart(REASONING, REASONING)).toBeNull();
  });

  it("puts the user's wording of the part back in the whole text, and reads it out again", () => {
    const after = replace('- Post 5 had no applicants and stays open.', '- No company bid for Post 5.');
    const part = reasoningPart(REASONING, after)!;

    const whole = wholeWith(part, '- Nobody bid for Post 5.\n');

    expect(whole).toBe(replace('- Post 5 had no applicants and stays open.', '- Nobody bid for Post 5.\n'));
    expect(partOf(part, whole)).toBe('- Nobody bid for Post 5.\n');
    expect(partOf(part, `${after}\n`)).toBe('- No company bid for Post 5.');
    expect(partOf(part, 'something else entirely')).toBeNull();
  });
});
