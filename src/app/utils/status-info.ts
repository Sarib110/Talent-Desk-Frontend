import type { ReviewState } from '../services/recruitment-data.service';

/**
 * Every status the pages show, in one place: its label, the one sentence the hover shows (what it means exactly) and
 * its tone. "Sync" means only copying data from Oracle. A screener sends a screening verdict; another person reviews it
 * (Approve or Send back); "Review" is kept for that step.
 */

export type StatusTone = 'good' | 'wait' | 'bad' | 'plain' | 'info';

export interface StatusInfo {
  label: string;
  hint: string;
  tone: StatusTone;
}

interface Entry {
  en: string;
  ar: string;
  hintEn: string;
  hintAr: string;
  tone: StatusTone;
}

function pick(entry: Entry, lang: string): StatusInfo {
  const ar = lang === 'ar';
  return { label: ar ? entry.ar : entry.en, hint: ar ? entry.hintAr : entry.hintEn, tone: entry.tone };
}

/** The statuses a screening verdict proposes, in the pages' words ("Correct Personal Data" is "More information needed"). */
const VERDICTS: Record<string, Entry> = {
  suitable: {
    en: 'Suitable',
    ar: 'مناسب',
    hintEn: "The applicant meets the job's requirements.",
    hintAr: 'المتقدم يستوفي متطلبات الوظيفة.',
    tone: 'good',
  },
  unsuitable: {
    en: 'Unsuitable',
    ar: 'غير مناسب',
    hintEn: "The applicant does not meet the job's requirements; the reason comes from Oracle's list.",
    hintAr: 'المتقدم لا يستوفي متطلبات الوظيفة؛ السبب من قائمة Oracle.',
    tone: 'bad',
  },
  'correct personal data': {
    en: 'More information needed',
    ar: 'مطلوب معلومات إضافية',
    hintEn: 'The applicant\'s details need correcting or completing first (Oracle\'s status "Correct Personal Data").',
    hintAr: 'بيانات المتقدم تحتاج إلى تصحيح أو استكمال أولًا (حالة Oracle "تصحيح البيانات الشخصية").',
    tone: 'wait',
  },
};

function verdictEntry(status: string | null | undefined): Entry | undefined {
  return VERDICTS[(status || '').trim().toLowerCase()];
}

/** Whether an Oracle status is one a screening verdict proposes (Suitable, Unsuitable, Correct Personal Data). */
export function isVerdictStatus(status: string | null | undefined): boolean {
  return !!verdictEntry(status);
}

/** A screening verdict (or any Oracle status) in the pages' words. */
export function verdictInfo(status: string | null | undefined, lang: string): StatusInfo {
  const entry = verdictEntry(status);
  return entry ? pick(entry, lang) : oracleStatusInfo(status, lang);
}

/** Every applicant status Oracle's Oracle holds (the 23 in APPL_DTLS_V, December 2026), in the pages' words. The hover
 *  also names Oracle's own text, so a status read differently here is still plain. "Rec" is read as "recommended";
 *  Oracle has not said what UMC stands for, so it stays as written. */
const ORACLE_STATUSES: Record<string, Entry> = {
  'active application': {
    en: 'Active application', ar: 'طلب نشط',
    hintEn: 'The application is open in Oracle and waits for screening.',
    hintAr: 'الطلب مفتوح في Oracle وبانتظار الفرز.',
    tone: 'wait',
  },
  suitable: {
    en: 'Suitable', ar: 'مناسب',
    hintEn: "Screened as meeting the job's requirements.",
    hintAr: 'تم فرزه على أنه يستوفي متطلبات الوظيفة.',
    tone: 'good',
  },
  unsuitable: {
    en: 'Unsuitable', ar: 'غير مناسب',
    hintEn: "Screened as not meeting the job's requirements.",
    hintAr: 'تم فرزه على أنه لا يستوفي متطلبات الوظيفة.',
    tone: 'bad',
  },
  'correct personal data': {
    en: 'More information needed', ar: 'مطلوب معلومات إضافية',
    hintEn: "The applicant's details need correcting or completing first.",
    hintAr: 'بيانات المتقدم تحتاج إلى تصحيح أو استكمال أولًا.',
    tone: 'wait',
  },
  'not selected': {
    en: 'Not selected', ar: 'لم يتم اختياره',
    hintEn: 'Oracle did not select the applicant for this vacancy.',
    hintAr: 'لم تختر Oracle المتقدم لهذه الوظيفة.',
    tone: 'bad',
  },
  'english test passed': {
    en: 'English test passed', ar: 'اجتاز اختبار اللغة الإنجليزية',
    hintEn: 'The applicant passed the English test.',
    hintAr: 'اجتاز المتقدم اختبار اللغة الإنجليزية.',
    tone: 'good',
  },
  'english test failed': {
    en: 'English test failed', ar: 'لم يجتز اختبار اللغة الإنجليزية',
    hintEn: 'The applicant did not pass the English test.',
    hintAr: 'لم يجتز المتقدم اختبار اللغة الإنجليزية.',
    tone: 'bad',
  },
  'english test absent': {
    en: 'Absent from the English test', ar: 'غاب عن اختبار اللغة الإنجليزية',
    hintEn: 'The applicant did not attend the English test.',
    hintAr: 'لم يحضر المتقدم اختبار اللغة الإنجليزية.',
    tone: 'bad',
  },
  'technical test passed': {
    en: 'Technical test passed', ar: 'اجتاز الاختبار الفني',
    hintEn: 'The applicant passed the technical test.',
    hintAr: 'اجتاز المتقدم الاختبار الفني.',
    tone: 'good',
  },
  'technical test failed': {
    en: 'Technical test failed', ar: 'لم يجتز الاختبار الفني',
    hintEn: 'The applicant did not pass the technical test.',
    hintAr: 'لم يجتز المتقدم الاختبار الفني.',
    tone: 'bad',
  },
  'technical test absent': {
    en: 'Absent from the technical test', ar: 'غاب عن الاختبار الفني',
    hintEn: 'The applicant did not attend the technical test.',
    hintAr: 'لم يحضر المتقدم الاختبار الفني.',
    tone: 'bad',
  },
  'interview passed': {
    en: 'Interview passed', ar: 'اجتاز المقابلة',
    hintEn: 'The applicant passed the interview.',
    hintAr: 'اجتاز المتقدم المقابلة.',
    tone: 'good',
  },
  'rec suitable on interview': {
    en: 'Recommended at interview', ar: 'موصى به في المقابلة',
    hintEn: 'The interview found the applicant suitable and recommended them.',
    hintAr: 'وجدت المقابلة المتقدم مناسبًا وأوصت به.',
    tone: 'good',
  },
  'unsuitable after interview': {
    en: 'Unsuitable after interview', ar: 'غير مناسب بعد المقابلة',
    hintEn: 'The interview found the applicant unsuitable.',
    hintAr: 'وجدت المقابلة المتقدم غير مناسب.',
    tone: 'bad',
  },
  'rec medical fit': {
    en: 'Medically fit', ar: 'لائق طبيًا',
    hintEn: 'The medical check found the applicant fit and recommended them.',
    hintAr: 'وجد الفحص الطبي المتقدم لائقًا وأوصى به.',
    tone: 'good',
  },
  accepted: {
    en: 'Accepted', ar: 'مقبول',
    hintEn: 'Oracle accepted the applicant for the job.',
    hintAr: 'قبلت Oracle المتقدم للوظيفة.',
    tone: 'good',
  },
  'offer rejected/declined': {
    en: 'Offer declined', ar: 'رُفض العرض',
    hintEn: 'The job offer was declined.',
    hintAr: 'رُفض عرض العمل.',
    tone: 'bad',
  },
  'chge offer declined': {
    en: 'Changed offer declined', ar: 'رُفض العرض المعدّل',
    hintEn: 'A changed job offer was declined.',
    hintAr: 'رُفض عرض العمل بعد تعديله.',
    tone: 'bad',
  },
  'change applied vacancy': {
    en: 'Moved to another vacancy', ar: 'نُقل إلى وظيفة أخرى',
    hintEn: 'The application was moved to another vacancy.',
    hintAr: 'نُقل الطلب إلى وظيفة أخرى.',
    tone: 'info',
  },
  'terminate application': {
    en: 'Application ended', ar: 'أُنهي الطلب',
    hintEn: 'Oracle ended the application.',
    hintAr: 'أنهت Oracle الطلب.',
    tone: 'bad',
  },
  'withdrawn application': {
    en: 'Withdrawn', ar: 'مسحوب',
    hintEn: 'The applicant withdrew the application.',
    hintAr: 'سحب المتقدم الطلب.',
    tone: 'plain',
  },
  'blacklisted applicant': {
    en: 'Blacklisted', ar: 'محظور',
    hintEn: "The applicant is on Oracle's blacklist.",
    hintAr: 'المتقدم مدرج في قائمة الحظر لدى Oracle.',
    tone: 'bad',
  },
  'result cancelled umc': {
    en: 'Result cancelled (UMC)', ar: 'أُلغيت النتيجة (UMC)',
    hintEn: 'Oracle cancelled the result.',
    hintAr: 'ألغت Oracle النتيجة.',
    tone: 'bad',
  },
};

/** An applicant status from Oracle's Oracle in the pages' words, with a hover that also names Oracle's own text. A status
 *  missing from the list shows as Oracle writes it. */
export function oracleStatusInfo(status: string | null | undefined, lang: string): StatusInfo {
  const raw = (status || '').trim();
  const entry = ORACLE_STATUSES[raw.toLowerCase()];
  if (!entry) return { label: raw || '—', hint: '', tone: 'plain' };
  const info = pick(entry, lang);
  const own = lang === 'ar' ? ` الحالة في Oracle: "${raw}".` : ` Oracle's status: "${raw}".`;
  return { ...info, hint: info.hint + (info.label === raw ? '' : own) };
}

/** Whether `who` (an email from this app, or Oracle's requester of a verdict made in Oracle) is the person logged in as
 *  `email`: the same email ignoring case, or the part before the @ (as the backend's mapping.same_person). */
export function samePerson(email: string | null | undefined, who: string | null | undefined): boolean {
  const mine = (email || '').trim().toLowerCase();
  const theirs = (who || '').trim().toLowerCase();
  if (!mine || !theirs) return false;
  return theirs === mine || theirs === mine.split('@')[0];
}

/** An applicant added in this app (not in Oracle): the two statuses it can have. */
const APP_ONLY: Record<string, Entry> = {
  appOnly: {
    en: 'Added in this app',
    ar: 'أُضيف في هذا التطبيق',
    hintEn: "This applicant was added in this app and isn't in Oracle; nothing about them is sent to Oracle.",
    hintAr: 'أُضيف هذا المتقدم في هذا التطبيق وليس في Oracle؛ لا يُرسل عنه شيء إلى Oracle.',
    tone: 'plain',
  },
  appApproved: {
    en: 'Approved in the app',
    ar: 'معتمد في التطبيق',
    hintEn: "Approved in this app only; this applicant isn't in Oracle, so nothing was sent there.",
    hintAr: 'معتمد في هذا التطبيق فقط؛ هذا المتقدم ليس في Oracle، فلم يُرسل إليه شيء.',
    tone: 'good',
  },
};

/** Oracle statuses an applicant reaches only after screening was approved as Suitable (tests, interview, medical,
 *  offer): the status reads "Reviewed · Suitable", and the hover names where the applicant is now. */
const AFTER_SUITABLE = new Set([
  'english test passed', 'english test failed', 'english test absent',
  'technical test passed', 'technical test failed', 'technical test absent',
  'interview passed', 'rec suitable on interview', 'unsuitable after interview', 'rec medical fit',
  'accepted', 'offer rejected/declined', 'chge offer declined',
]);

/** Oracle statuses that close an application whatever its screening was (withdrawn, ended, blacklisted, not selected,
 *  moved, or a result Oracle cancelled): the status reads "Closed in Oracle". */
const CLOSED = new Set([
  'not selected', 'change applied vacancy', 'terminate application', 'withdrawn application', 'blacklisted applicant',
  'result cancelled umc',
]);

/** A request of this app that did not go through: the step does not move, and it can be sent again. */
const PROBLEMS: Record<string, Entry> = {
  refused: {
    en: 'Not accepted by Oracle',
    ar: 'لم يقبله Oracle',
    hintEn: 'Oracle checked the request and did not accept it, so nothing changed in Oracle. Send it again once the reason is fixed.',
    hintAr: 'تحقق Oracle من الطلب ولم يقبله، فلم يتغير شيء في Oracle. أرسله مرة أخرى بعد معالجة السبب.',
    tone: 'bad',
  },
  noAnswer: {
    en: 'No answer from Oracle',
    ar: 'لا رد من Oracle',
    hintEn: 'Oracle gave no clear answer; the next sync from Oracle shows whether it arrived. Sending it again is safe.',
    hintAr: 'لم يرد Oracle ردًا واضحًا؛ المزامنة التالية من Oracle تبيّن هل وصل. إرساله مرة أخرى آمن.',
    tone: 'wait',
  },
  notSent: {
    en: 'Not sent to Oracle',
    ar: 'لم يُرسل إلى Oracle',
    hintEn: 'The request never reached Oracle (for example, the connection failed), so nothing changed in Oracle. Send it again.',
    hintAr: 'لم يصل الطلب إلى Oracle (مثلًا بسبب انقطاع الاتصال)، فلم يتغير شيء في Oracle. أرسله مرة أخرى.',
    tone: 'bad',
  },
};

export function problemInfo(problem: ReviewState['problem'], lang: string): StatusInfo | undefined {
  if (!problem) return undefined;
  return pick(PROBLEMS[problem.kind] || PROBLEMS['refused'], lang);
}

export interface DecisionSource {
  source?: string;
  oracleSyncStatus?: string;
  reviewState?: ReviewState | null;
  /** The AI's match, for an applicant waiting for the screener ("AI matched · 82%"). */
  aiMatchPercent?: number | null;
  aiMatchStatus?: string | null;
}

export function isFromHr(app: DecisionSource): boolean {
  return app.source === 'hr';
}

/** Where an applicant stands, for the Status column and the applicant's page: one of a handful of statuses, with the
 *  details in the hover.
 *  - AI matched · 82%: waiting for the screener (green above 50%, red at 50% or less, or when a requirement is not met);
 *    No AI match when the job lists no requirements.
 *  - Screened · Suitable / Unsuitable / More information needed: the screener's verdict, waiting for the reviewer.
 *  - Reviewed · Suitable / Unsuitable / More information needed / Sent back: the reviewer's decision (in this app or
 *    in Oracle). An applicant past screening in Oracle (tests, interview, offer) was reviewed Suitable.
 *  - Closed in Oracle: withdrawn, ended, blacklisted, not selected or moved.
 *  `problem` when this app's last request did not go through; `mine` when the person logged in (`me`) sent the
 *  verdict that waits for review. */
export interface ScreeningStatus extends StatusInfo {
  problem?: StatusInfo;
  mine?: boolean;
}

export function screeningInfo(app: DecisionSource, lang: string, me?: string | null): ScreeningStatus {
  if (!isFromHr(app)) return pick(app.oracleSyncStatus === 'Synced' ? APP_ONLY['appApproved'] : APP_ONLY['appOnly'], lang);
  const ar = lang === 'ar';
  const tx = (en: string, arabic: string) => (ar ? arabic : en);
  const s = app.reviewState;
  const problem = problemInfo(s?.problem, lang);
  const who = (by: string | null | undefined, fallback: string) => {
    const name = (by || '').trim();
    if (!name) return fallback;
    return samePerson(me, name) ? tx('You', 'أنت') : name.split('@')[0];
  };
  const quoted = (label: string, text: string | null | undefined) => (text?.trim() ? ` ${label}: “${text.trim()}”` : '');

  // 1. Waiting for the screener: the AI's match.
  if (!s || s.stage === 'screening') {
    const held = (s?.oracleStatus || '').trim();
    const inOracle = held && held.toLowerCase() !== 'active application'
      ? tx(` In Oracle: ${oracleStatusInfo(held, lang).label}.`, ` في Oracle: ${oracleStatusInfo(held, lang).label}.`)
      : '';
    const waiting = tx(" Waiting for the screener's verdict.", ' بانتظار قرار الفاحص.');
    const pct = typeof app.aiMatchPercent === 'number' ? Math.round(app.aiMatchPercent) : null;
    if (!aiEvaluated(app.aiMatchStatus) || pct === null) {
      return {
        label: tx('No AI match', 'لا مطابقة بالذكاء الاصطناعي'),
        hint: tx('The job lists no requirements, so the AI gives no match percentage.', 'لا تذكر الوظيفة متطلبات، فلا يعطي الذكاء الاصطناعي نسبة مطابقة.') + waiting + inOracle,
        tone: 'plain',
        problem,
      };
    }
    const ai = aiVerdictInfo(app.aiMatchStatus, lang);
    const shown = ar ? `${new Intl.NumberFormat('ar-KW').format(pct)}٪` : `${pct}%`;
    return {
      label: tx(`AI matched · ${shown}`, `مطابقة الذكاء الاصطناعي · ${shown}`),
      hint: tx(`AI match ${shown}: ${ai.label}. ${ai.hint}`, `مطابقة الذكاء الاصطناعي ${shown}: ${ai.label}. ${ai.hint}`) + waiting + inOracle,
      tone: pct > 50 && app.aiMatchStatus !== 'Not matching' ? 'good' : 'bad',
      problem,
    };
  }

  // 2. The screener's verdict, waiting for the reviewer.
  if (s.stage === 'review') {
    const v = verdictInfo(s.verdict, lang);
    const mine = samePerson(me, s.screening?.by || s.screenedBy);
    const by = who(s.screening?.by || s.screenedBy, tx('The screener', 'الفاحص'));
    const where = s.screening?.inOracle ? tx(' in Oracle', ' في Oracle') : '';
    return {
      label: tx(`Screened · ${v.label}`, `تم الفرز · ${v.label}`),
      hint: tx(
        `${by} screened this applicant${where}: ${v.label}. Waiting for ${mine ? 'another person' : "the reviewer"} to approve it or send it back; the status in Oracle changes only after the review.`,
        `${by === 'أنت' ? 'فرزتَ' : `فرز ${by}`} هذا المتقدم${where}: ${v.label}. بانتظار ${mine ? 'شخص آخر' : 'المراجع'} ليعتمده أو يعيده؛ لا تتغير الحالة في Oracle إلا بعد المراجعة.`,
      ) + quoted(tx("Screener's comment", 'تعليق الفاحص'), s.screening?.comment),
      tone: v.tone,
      problem,
      mine,
    };
  }

  // 3. Sent back by the reviewer: waiting for a new screening verdict.
  if (s.stage === 'sentBack') {
    const v = verdictInfo(s.verdict, lang);
    const by = who(s.review?.by, tx('The reviewer', 'المراجع'));
    return {
      label: tx('Reviewed · Sent back', 'تمت المراجعة · أُعيد'),
      hint: tx(
        `${by} sent the screening verdict (${v.label}) back to the screener; waiting for a new screening verdict. Nothing changed in Oracle.`,
        `${by === 'أنت' ? 'أعدتَ' : `أعاد ${by}`} قرار الفرز (${v.label}) إلى الفاحص؛ بانتظار قرار فرز جديد. لم يتغير شيء في Oracle.`,
      ) + quoted(tx("Reviewer's comment", 'تعليق المراجع'), s.review?.comment),
      tone: 'bad',
      problem,
    };
  }

  // 4. Reviewed: the verdict approved, in this app or in Oracle itself.
  const approvedIn = s.review && !s.review.inOracle
    ? tx(`${who(s.review.by, 'The reviewer')} approved the screening verdict in this app`,
      who(s.review.by, 'المراجع') === 'أنت' ? 'اعتمدتَ قرار الفرز في هذا التطبيق' : `اعتمد ${who(s.review.by, 'المراجع')} قرار الفرز في هذا التطبيق`)
    : tx('Approved in Oracle itself (Oracle does not name the reviewer)', 'اعتُمد في Oracle نفسه (لا يذكر Oracle اسم المراجع)');
  const reason = s.reason ? tx(` Reason: ${s.reason}.`, ` السبب: ${s.reason}.`) : '';
  if (isVerdictStatus(s.outcome)) {
    const v = verdictInfo(s.outcome, lang);
    return {
      label: tx(`Reviewed · ${v.label}`, `تمت المراجعة · ${v.label}`),
      hint: tx(`${approvedIn}; Oracle now has "${v.label}".`, `${approvedIn}؛ وأصبحت الحالة في Oracle "${v.label}".`) + reason,
      tone: v.tone,
      problem,
    };
  }

  // Past screening in Oracle: reached tests, interview or an offer (so screening was approved Suitable), or closed.
  const raw = (s.outcome || '').trim();
  const now = oracleStatusInfo(raw, lang);
  if (AFTER_SUITABLE.has(raw.toLowerCase())) {
    const suitable = verdictInfo('Suitable', lang);
    return {
      label: tx(`Reviewed · ${suitable.label}`, `تمت المراجعة · ${suitable.label}`),
      hint: tx(
        `Screening was approved as suitable, so the application went on. Now in Oracle: ${now.label}. ${now.hint}`,
        `اعتُمد الفرز على أنه مناسب، فتقدّم الطلب. الآن في Oracle: ${now.label}. ${now.hint}`,
      ),
      tone: suitable.tone,
      problem,
    };
  }
  if (CLOSED.has(raw.toLowerCase())) {
    return {
      label: tx('Closed in Oracle', 'مغلق في Oracle'),
      hint: tx(`The application is closed in Oracle: ${now.label}. ${now.hint}`, `الطلب مغلق في Oracle: ${now.label}. ${now.hint}`),
      tone: 'plain',
      problem,
    };
  }
  // A status Oracle added since (not in the list): shown as Oracle writes it.
  return {
    label: tx(`In Oracle · ${now.label}`, `في Oracle · ${now.label}`),
    hint: tx(`The application's status in Oracle is "${raw}", which this app does not know yet.`, `حالة الطلب في Oracle هي "${raw}"، ولا يعرفها هذا التطبيق بعد.`),
    tone: 'plain',
    problem,
  };
}

/** The job page's tabs: each screening stage the server filters by (GET .../jobs/{id}?stage=). */
export type StageTab = 'screening' | 'review' | 'sentBack' | 'done';

const STAGE_TABS: Record<StageTab, Entry> = {
  screening: {
    en: 'To screen',
    ar: 'للفرز',
    hintEn: 'Applicants waiting for a screening verdict.',
    hintAr: 'متقدمون بانتظار قرار الفرز.',
    tone: 'info',
  },
  review: {
    en: 'To review',
    ar: 'للمراجعة',
    hintEn: 'Screening verdicts waiting for your review. Verdicts you sent are left out: another person reviews them.',
    hintAr: 'قرارات فرز بانتظار مراجعتك. القرارات التي أرسلتها لا تظهر هنا: يراجعها شخص آخر.',
    tone: 'wait',
  },
  sentBack: {
    en: 'Sent back',
    ar: 'أُعيدت',
    hintEn: 'Screening verdicts the reviewer sent back; each applicant waits for a new screening verdict.',
    hintAr: 'قرارات فرز أعادها المراجع؛ ينتظر كل متقدم قرار فرز جديدًا.',
    tone: 'bad',
  },
  done: {
    en: 'Reviewed',
    ar: 'تمت مراجعتها',
    hintEn: 'Applicants whose screening verdict was reviewed, or who are past screening in Oracle.',
    hintAr: 'متقدمون رُوجع قرار فرزهم، أو تجاوزوا مرحلة الفرز في Oracle.',
    tone: 'good',
  },
};

export function stageTabInfo(tab: StageTab, lang: string): StatusInfo {
  return pick(STAGE_TABS[tab], lang);
}

/** The AI's own verdict on an applicant (aiMatchStatus). */
const AI_VERDICTS: Record<string, Entry> = {
  Matching: {
    en: 'Matching',
    ar: 'مطابق',
    hintEn: "The AI checked the applicant against every requirement of the job and found them all met.",
    hintAr: 'قارن الذكاء الاصطناعي المتقدم بكل متطلبات الوظيفة ووجدها مستوفاة.',
    tone: 'good',
  },
  'Matching pending documents': {
    en: 'Matching pending documents',
    ar: 'مطابق بانتظار المستندات',
    hintEn: 'Nothing rules the applicant out, but some requirements or required documents are not confirmed yet.',
    hintAr: 'لا شيء يستبعد المتقدم، لكن بعض المتطلبات أو المستندات المطلوبة لم تتأكد بعد.',
    tone: 'wait',
  },
  'Not matching': {
    en: 'Not matching',
    ar: 'غير مطابق',
    hintEn: 'At least one requirement of the job is not met (for example the GPA or the age).',
    hintAr: 'متطلب واحد على الأقل من متطلبات الوظيفة غير مستوفى (مثل المعدل أو العمر).',
    tone: 'bad',
  },
  'Not evaluated': {
    en: 'Not evaluated',
    ar: 'لم يُقيَّم',
    hintEn: 'The job lists no requirements, so the AI had nothing to check this applicant against.',
    hintAr: 'لا تذكر الوظيفة أي متطلبات، فلم يكن لدى الذكاء الاصطناعي ما يقارن به المتقدم.',
    tone: 'plain',
  },
};

export function aiVerdictInfo(aiMatchStatus: string | null | undefined, lang: string): StatusInfo {
  return pick(AI_VERDICTS[aiMatchStatus || ''] || AI_VERDICTS['Matching pending documents'], lang);
}

/** The AI's verdict in a table cell under its percentage: the long "Matching pending documents" made short. */
export function aiVerdictShort(aiMatchStatus: string | null | undefined, lang: string): string {
  if ((aiMatchStatus || 'Matching pending documents') === 'Matching pending documents' || !AI_VERDICTS[aiMatchStatus || '']) {
    return lang === 'ar' ? 'بانتظار المستندات' : 'Pending documents';
  }
  return aiVerdictInfo(aiMatchStatus, lang).label;
}

/** Whether the AI gave a verdict (a percentage means something). */
export function aiEvaluated(aiMatchStatus: string | null | undefined): boolean {
  return aiMatchStatus !== 'Not evaluated';
}

/** The hover of Oracle's own status for an application (Oracle's applicant status). */
export function oracleApplicationStatusHint(lang: string): string {
  return lang === 'ar'
    ? 'حالة هذا الطلب لدى Oracle في Oracle: كما قرأتها آخر مزامنة، أو الحالة التي طبّقها Oracle عند قبول مراجعة أُرسلت من هذا التطبيق.'
    : "Oracle's status for this application in Oracle: as of the last sync from Oracle, or the status Oracle applied on accepting a review sent from this app.";
}

/** The applicant's status in Oracle: the status a review sent from this app made Oracle apply, or Oracle's copy. */
export function oracleStatusOf(
  app: DecisionSource & { hrState?: { applicantStatus?: string | null } | null },
): string {
  return (app.reviewState?.oracleStatus || app.hrState?.applicantStatus || '').trim();
}

/** The applicant's kind: from Oracle's Oracle or added in the app. */
export function applicantKindInfo(app: DecisionSource & { hrAssignmentId?: number | null }, lang: string): StatusInfo {
  const ar = lang === 'ar';
  if (isFromHr(app)) {
    const id = app.hrAssignmentId ? (ar ? ` · التعيين ${app.hrAssignmentId}` : ` · assignment ${app.hrAssignmentId}`) : '';
    return {
      label: (ar ? 'من Oracle' : 'From Oracle') + id,
      hint: ar
        ? 'هذا الطلب من Oracle لدى Oracle. يُرسل قرار الفرز ومراجعته إلى Oracle من اللوحة في هذه الصفحة.'
        : "This application comes from Oracle's Oracle. The screening verdict and its review go to Oracle from the panel on this page.",
      tone: 'info',
    };
  }
  return {
    label: ar ? 'أُضيف في هذا التطبيق' : 'Added in this app',
    hint: ar
      ? 'أُضيف هذا المتقدم في هذا التطبيق وليس في Oracle؛ الاعتماد لا يرسل شيئًا إلى Oracle.'
      : "This applicant was added in this app and isn't in Oracle; approving doesn't send anything to Oracle.",
    tone: 'plain',
  };
}

/** A job's status on the Local Hiring list. */
const JOB_STATUSES: Record<string, Entry> = {
  'In Progress': {
    en: 'In progress',
    ar: 'قيد التنفيذ',
    hintEn: "The job's applicants are still being screened.",
    hintAr: 'ما زال فحص المتقدمين لهذه الوظيفة جاريًا.',
    tone: 'wait',
  },
  Completed: {
    en: 'Completed',
    ar: 'مكتملة',
    hintEn: 'Screening of this job is finished.',
    hintAr: 'انتهى فحص المتقدمين لهذه الوظيفة.',
    tone: 'good',
  },
};

export function jobStatusHint(status: string | null | undefined, lang: string): string {
  return pick(JOB_STATUSES[status || ''] || JOB_STATUSES['In Progress'], lang).hint;
}

/** An onboarding candidate's status. */
const ONBOARDING_STATUSES: Record<string, Entry> = {
  'In Progress': {
    en: 'In progress',
    ar: 'قيد التنفيذ',
    hintEn: 'Some documents are not in or not read yet, or a difference is still open; the start date has not passed.',
    hintAr: 'بعض المستندات لم تصل أو لم تُقرأ بعد، أو ما زال فرق مفتوحًا؛ ولم يحن تاريخ المباشرة.',
    tone: 'info',
  },
  Overdue: {
    en: 'Overdue',
    ar: 'متأخر',
    hintEn: 'The start date has passed while documents are still missing, unread, or have an open difference.',
    hintAr: 'مضى تاريخ المباشرة وما زالت مستندات ناقصة أو غير مقروءة أو فيها فرق مفتوح.',
    tone: 'bad',
  },
  Completed: {
    en: 'Completed',
    ar: 'مكتمل',
    hintEn: 'Every document is in and read, and nothing differs from the records.',
    hintAr: 'وصلت كل المستندات وقُرئت، ولا يوجد أي فرق عن السجلات.',
    tone: 'good',
  },
};

export function onboardingStatusHint(status: string | null | undefined, lang: string): string {
  return pick(ONBOARDING_STATUSES[status || ''] || ONBOARDING_STATUSES['In Progress'], lang).hint;
}

/** A CV extraction batch's or CV's status. */
const CV_STATUSES: Record<string, Entry> = {
  Processing: {
    en: 'Processing',
    ar: 'قيد المعالجة',
    hintEn: 'The AI is still reading the CVs of this batch.',
    hintAr: 'ما زال الذكاء الاصطناعي يقرأ السير الذاتية في هذه الدفعة.',
    tone: 'wait',
  },
  'Needs Review': {
    en: 'Needs review',
    ar: 'بحاجة إلى مراجعة',
    hintEn: 'The AI read the CV, but some fields are missing or unsure and wait for a person to check them.',
    hintAr: 'قرأ الذكاء الاصطناعي السيرة الذاتية، لكن بعض الحقول ناقصة أو غير مؤكدة وتنتظر مراجعة شخص.',
    tone: 'wait',
  },
  Completed: {
    en: 'Completed',
    ar: 'مكتمل',
    hintEn: 'Every field was read and confirmed.',
    hintAr: 'قُرئت كل الحقول وتأكدت.',
    tone: 'good',
  },
  Failed: {
    en: 'Failed',
    ar: 'فشل',
    hintEn: 'The AI could not read this CV; upload it again or check the file.',
    hintAr: 'تعذر على الذكاء الاصطناعي قراءة هذه السيرة الذاتية؛ أعد رفعها أو تحقق من الملف.',
    tone: 'bad',
  },
  'No CV': {
    en: 'No CV',
    ar: 'لا توجد سيرة ذاتية',
    hintEn: 'No CV was found for this row of the workbook: add the CV file to the batch and it is read.',
    hintAr: 'لم يُعثر على سيرة ذاتية لهذا الصف من ملف Excel: أضف ملف السيرة الذاتية إلى الدفعة لتُقرأ.',
    tone: 'wait',
  },
};

export function cvStatusHint(status: string | null | undefined, lang: string): string {
  return pick(CV_STATUSES[status || ''] || CV_STATUSES['Needs Review'], lang).hint;
}

/** A CV extraction batch's status (from its CVs). */
const BATCH_STATUSES: Record<string, Entry> = {
  Processing: {
    en: 'Processing', ar: 'قيد المعالجة', tone: 'wait',
    hintEn: 'No CV of this batch has been read yet; the AI is still reading them.',
    hintAr: 'لم تُقرأ أي سيرة ذاتية في هذه الدفعة بعد؛ ما زال الذكاء الاصطناعي يقرؤها.',
  },
  'Needs Review': {
    en: 'Needs review', ar: 'بحاجة إلى مراجعة', tone: 'info',
    hintEn: 'Some CVs of this batch have missing or unsure fields that wait for a person to check them.',
    hintAr: 'في بعض السير الذاتية لهذه الدفعة حقول ناقصة أو غير مؤكدة تنتظر مراجعة شخص.',
  },
  Completed: {
    en: 'Completed', ar: 'مكتملة', tone: 'good',
    hintEn: 'Every CV of this batch was read and confirmed.',
    hintAr: 'قُرئت كل السير الذاتية في هذه الدفعة وتأكدت.',
  },
};

export function batchStatusHint(status: string | null | undefined, lang: string): string {
  return pick(BATCH_STATUSES[status || ''] || BATCH_STATUSES['Processing'], lang).hint;
}

/** The badge classes of a tone, as the tables color them. */
export function toneBadgeClass(tone: StatusTone): string {
  switch (tone) {
    case 'good':
      return 'bg-emerald-500/15 border-emerald-500/25 text-emerald-400';
    case 'wait':
      return 'bg-amber-500/15 border-amber-500/25 text-amber-400';
    case 'bad':
      return 'bg-rose-500/15 border-rose-500/25 text-rose-400';
    case 'info':
      return 'bg-sky-500/15 border-sky-500/25 text-sky-400';
    default:
      return 'bg-[var(--bg-pill)] border-[var(--border-card)] text-[var(--text-secondary)]';
  }
}
