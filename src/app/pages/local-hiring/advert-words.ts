import { TranslationService } from '../../services/translation.service';
import { StagePart, advertDial } from './adverts';

type Words = Pick<TranslationService, 'translate' | 'translateNumbers'>;

/** What each colour of a job's bar stands for. */
export const PART_LABEL: Record<StagePart['key'], string> = {
  toScreen: 'localHiring.table.toScreen',
  toReview: 'localHiring.table.toReview',
  sentBack: 'localHiring.kpi.sentBack',
  decided: 'localHiring.kpi.decided',
  other: 'localHiring.kpi.other',
};

/** "1 job", "7 jobs". */
export function countOf(t: Words, count: number, what: 'advert' | 'job' | 'applicant'): string {
  return t.translate(`localHiring.count.${what}${count === 1 ? 'One' : ''}`, { n: t.translateNumbers(count) });
}

/** The words in an advert's ring. */
export function dialLabel(dial: ReturnType<typeof advertDial>, t: Words) {
  const days = dial.state === 'days';
  return {
    ...dial,
    text: days ? t.translateNumbers(dial.days) : t.translate(`localHiring.dial.${dial.state}`),
    caption: days ? t.translate(dial.days === 1 ? 'localHiring.dial.dayLeft' : 'localHiring.dial.daysLeft') : '',
  };
}
