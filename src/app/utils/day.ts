/** A day (YYYY-MM-DD) or an ISO time as "3 Dec 2026", in Arabic as Kuwait writes it; any other text as it is. A bare
 *  day is read as that calendar day (UTC), so it never moves by a time zone. */
export function dayLabel(value: string | null | undefined, lang: string): string {
  const text = (value || '').trim();
  if (!text) return '';
  const bare = /^\d{4}-\d{2}-\d{2}$/.test(text);
  const date = bare ? new Date(`${text}T00:00:00Z`) : new Date(text);
  if (isNaN(date.getTime())) return text;
  return date.toLocaleDateString(lang === 'ar' ? 'ar-KW' : 'en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...(bare ? { timeZone: 'UTC' } : { timeZone: 'Asia/Kuwait' }),
  });
}

/** How long ago an ISO time was ("1 hour ago", "قبل ساعة واحدة"); from a day on, the day itself. */
export function agoLabel(value: string | null | undefined, lang: string): string {
  const at = Date.parse(value || '');
  if (Number.isNaN(at)) return '';
  const minutes = Math.max(0, Math.round((Date.now() - at) / 60000));
  if (minutes >= 24 * 60) return dayLabel(value, lang);
  const words = new Intl.RelativeTimeFormat(lang === 'ar' ? 'ar-KW' : 'en-GB', { numeric: 'auto' });
  if (minutes < 1) return lang === 'ar' ? 'الآن' : 'just now';
  if (minutes < 60) return words.format(-minutes, 'minute');
  return words.format(-Math.round(minutes / 60), 'hour');
}

/** A day without its year ("3 Dec"), for the dates close to today. */
export function shortDay(value: string | null | undefined, lang: string): string {
  const text = (value || '').trim();
  const bare = /^\d{4}-\d{2}-\d{2}$/.test(text);
  const date = bare ? new Date(`${text}T00:00:00Z`) : new Date(text);
  if (!text || isNaN(date.getTime())) return '';
  return date.toLocaleDateString(lang === 'ar' ? 'ar-KW' : 'en-GB', {
    day: 'numeric',
    month: 'short',
    ...(bare ? { timeZone: 'UTC' } : {}),
  });
}

/** The calendar day (YYYY-MM-DD) a date field names, as an ISO day or as text ("Nov 23, 2026"); null when it names none. */
export function isoDay(value: string | null | undefined): string | null {
  const text = (value || '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10);
  const date = new Date(text);
  if (!text || isNaN(date.getTime())) return null;
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** The calendar day it is in Kuwait (YYYY-MM-DD). */
export function kuwaitToday(now = new Date()): string {
  return now.toLocaleDateString('en-CA', { timeZone: 'Asia/Kuwait' });
}
