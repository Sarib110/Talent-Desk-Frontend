import { TalkConversationSummary } from './talk.models';

/** A group of the Chats list: the conversations last active in one stretch of time. */
export interface ChatGroup {
  /** Translation key of the group's heading. */
  label: string;
  chats: TalkConversationSummary[];
}

/** How recently a chat was last active: any time, today, or within the last 7 or 30 days. */
export type ChatPeriod = 'all' | 'today' | 'week' | 'month';

const DAY_MS = 24 * 60 * 60 * 1000;
const ARABIC_INDIC_DIGIT = /[٠-٩]/g;
const PERIOD_DAYS: Record<ChatPeriod, number> = { all: Infinity, today: 0, week: 7, month: 30 };

/**
 * The conversations by when they were last active, latest first: today, yesterday, the seven
 * days before, then older. Empty groups are left out.
 */
export function groupChats(chats: TalkConversationSummary[], now = new Date()): ChatGroup[] {
  const groups: ChatGroup[] = [
    { label: 'talk.chatsToday', chats: [] },
    { label: 'talk.chatsYesterday', chats: [] },
    { label: 'talk.chatsLastWeek', chats: [] },
    { label: 'talk.chatsOlder', chats: [] },
  ];
  for (const chat of latestFirst(chats)) {
    const days = daysAgo(chat.updated_at, now);
    groups[days <= 0 ? 0 : days === 1 ? 1 : days <= 7 ? 2 : 3].chats.push(chat);
  }
  return groups.filter((group) => group.chats.length > 0);
}

/**
 * The conversations last active within the period whose title or answer has every word of the
 * query.
 */
export function filterChats(
  chats: TalkConversationSummary[],
  query: string,
  period: ChatPeriod = 'all',
  now = new Date(),
): TalkConversationSummary[] {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  return chats.filter((chat) => {
    if (daysAgo(chat.updated_at, now) > PERIOD_DAYS[period]) return false;
    const text = normalize(`${chat.title} ${plainPreview(chat.preview ?? '')}`);
    return words.every((word) => text.includes(word));
  });
}

/** The conversations, the one last active first. */
export function latestFirst(chats: TalkConversationSummary[]): TalkConversationSummary[] {
  return [...chats].sort((a, b) => time(b.updated_at) - time(a.updated_at));
}

/** Calendar days from the day of `iso` to today: 0 today, 1 yesterday, Infinity when invalid. */
export function daysAgo(iso: string, now = new Date()): number {
  const value = new Date(iso);
  if (Number.isNaN(value.getTime())) return Infinity;
  // Rounded, so a day with a clock change still counts as one.
  return Math.round((startOfDay(now) - startOfDay(value)) / DAY_MS);
}

/** The preview is the start of an answer: without its Markdown marks and citations. */
export function plainPreview(text: string): string {
  return text
    .replace(/\s*[(\[]\s*DOC\s?\d+[^)\]]*[)\]]/gi, '')
    .replace(/[*#`>]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Lower-cased, with Arabic-Indic digits as Latin ones. */
function normalize(text: string): string {
  return text
    .replace(ARABIC_INDIC_DIGIT, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .toLocaleLowerCase();
}

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function time(iso: string): number {
  const value = new Date(iso).getTime();
  return Number.isNaN(value) ? 0 : value;
}
