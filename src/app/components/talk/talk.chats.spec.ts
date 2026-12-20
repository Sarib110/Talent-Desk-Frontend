import { daysAgo, filterChats, groupChats, latestFirst, plainPreview } from './talk.chats';
import { TalkConversationSummary } from './talk.models';

function chat(
  id: string,
  updated: Date,
  fields: Partial<TalkConversationSummary> = {},
): TalkConversationSummary {
  return {
    id,
    title: `Chat ${id}`,
    created_at: updated.toISOString(),
    updated_at: updated.toISOString(),
    question_count: 1,
    preview: '',
    ...fields,
  };
}

const ids = (chats: TalkConversationSummary[]) => chats.map((c) => c.id);

describe('Chats tab', () => {
  /** 20 October 2026, 15:00 on the laptop's clock. */
  const now = new Date(2026, 9, 20, 15, 0);

  it('counts calendar days back from today', () => {
    expect(daysAgo(new Date(2026, 9, 20, 0, 5).toISOString(), now)).toBe(0);
    expect(daysAgo(new Date(2026, 9, 19, 23, 55).toISOString(), now)).toBe(1);
    expect(daysAgo(new Date(2026, 8, 20, 12, 0).toISOString(), now)).toBe(30);
    expect(daysAgo('not a date', now)).toBe(Infinity);
  });

  it('groups the chats by when they were last active, latest first', () => {
    const chats = [
      chat('september', new Date(2026, 8, 1, 9, 0)),
      chat('morning', new Date(2026, 9, 20, 9, 30)),
      chat('six-days', new Date(2026, 9, 14, 18, 0)),
      chat('late-yesterday', new Date(2026, 9, 19, 23, 50)),
      chat('noon', new Date(2026, 9, 20, 12, 5)),
      chat('eight-days', new Date(2026, 9, 12, 8, 0)),
    ];

    const groups = groupChats(chats, now);

    expect(groups.map((g) => [g.label, ids(g.chats)])).toEqual([
      ['talk.chatsToday', ['noon', 'morning']],
      ['talk.chatsYesterday', ['late-yesterday']],
      ['talk.chatsLastWeek', ['six-days']],
      ['talk.chatsOlder', ['eight-days', 'september']],
    ]);
  });

  it('leaves out the groups with no chats', () => {
    const groups = groupChats([chat('a', new Date(2026, 9, 19, 8, 0))], now);

    expect(groups.map((g) => g.label)).toEqual(['talk.chatsYesterday']);
  });

  it('keeps the chats last active within the chosen period', () => {
    const chats = [
      chat('today', new Date(2026, 9, 20, 9, 0)),
      chat('five-days', new Date(2026, 9, 15, 9, 0)),
      chat('twenty-days', new Date(2026, 8, 30, 9, 0)),
      chat('two-months', new Date(2026, 7, 20, 9, 0)),
    ];

    expect(ids(filterChats(chats, '', 'all', now))).toEqual(ids(chats));
    expect(ids(filterChats(chats, '', 'today', now))).toEqual(['today']);
    expect(ids(filterChats(chats, '', 'week', now))).toEqual(['today', 'five-days']);
    expect(ids(filterChats(chats, '', 'month', now))).toEqual([
      'today',
      'five-days',
      'twenty-days',
    ]);
  });

  it('finds chats with every word of the search in the title or the answer', () => {
    const when = new Date(2026, 9, 20, 10, 0);
    const chats = [
      chat('delay', when, {
        title: 'Delay penalties',
        preview: 'The **delay** was counted (DOC2 | page 4) from the request date.',
      }),
      chat('scope', when, { title: 'Scope of work', preview: 'Licences renewed in ٢٠١٣.' }),
    ];

    expect(ids(filterChats(chats, '  ', 'all', now))).toEqual(['delay', 'scope']);
    expect(ids(filterChats(chats, 'DELAY request', 'all', now))).toEqual(['delay']);
    expect(ids(filterChats(chats, '2013', 'all', now))).toEqual(['scope']);
    expect(filterChats(chats, 'delay scope', 'all', now)).toEqual([]);
    // Citations are not part of what the list shows, so they are not searched.
    expect(filterChats(chats, 'doc2', 'all', now)).toEqual([]);
    expect(filterChats(chats, 'delay', 'today', new Date(2026, 9, 21, 9, 0))).toEqual([]);
  });

  it('lists the chat last active first, and an undated one last', () => {
    const chats = [
      chat('b', new Date(2026, 9, 18, 9, 0)),
      { ...chat('undated', now), updated_at: '' },
      chat('a', new Date(2026, 9, 20, 9, 0)),
      chat('c', new Date(2026, 9, 19, 9, 0)),
    ];

    expect(ids(latestFirst(chats))).toEqual(['a', 'c', 'b', 'undated']);
  });

  it('shows the start of an answer without Markdown marks or citations', () => {
    expect(plainPreview('**Two** penalties [DOC1 | page 3] apply.\n\n# Next')).toBe(
      'Two penalties apply. Next',
    );
  });
});
