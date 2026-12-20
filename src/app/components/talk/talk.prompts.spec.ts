import { MIN_FOLLOW_UPS, STARTER_PROMPTS, followUps } from './talk.prompts';

describe('Ask Gemini prompts', () => {
  it('offers four starter questions for every focus, in both languages', () => {
    for (const prompts of Object.values(STARTER_PROMPTS)) {
      expect(prompts).toHaveLength(MIN_FOLLOW_UPS);
      prompts.forEach((prompt) => expect(prompt.en && prompt.ar).toBeTruthy());
    }
  });

  it("keeps the backend's follow-ups and fills in from the starters to four", () => {
    expect(followUps(['Why?', 'How much?'], ['Summarise', 'Why?', 'Explain', 'More'], [])).toEqual([
      'Why?',
      'How much?',
      'Summarise',
      'Explain',
    ]);
    expect(followUps(['A', 'B', 'C', 'D'], ['E'], [])).toEqual(['A', 'B', 'C', 'D']);
  });

  it('leaves out what was already asked', () => {
    expect(
      followUps([], ['Summarise this', 'Explain it', 'Shorten it', 'Rewrite it'], [
        'summarise this?',
      ]),
    ).toEqual(['Explain it', 'Shorten it', 'Rewrite it']);
  });
});
