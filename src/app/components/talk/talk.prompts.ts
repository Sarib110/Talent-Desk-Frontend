import { PromptSet } from './talk.models';

/**
 * Starter prompts of Ask Gemini, four for every focus. They show before the first message of a
 * conversation: the general ones when nothing is in focus, otherwise the focused item's own set.
 * After an answer, the follow-up questions come from the backend, and these fill in when it
 * gives fewer than four (MIN_FOLLOW_UPS).
 */
export interface StarterPrompt {
  en: string;
  ar: string;
}

/** Questions offered under the latest answer, at least. */
export const MIN_FOLLOW_UPS = 4;

export const STARTER_PROMPTS: Record<PromptSet, StarterPrompt[]> = {
  general: [
    { en: 'Summarise this applicant in three points', ar: 'لخّص هذا المتقدم في ثلاث نقاط' },
    {
      en: 'Which posting requirements does the applicant not meet?',
      ar: 'ما متطلبات الإعلان التي لا يستوفيها المتقدم؟',
    },
    {
      en: 'Which documents are missing or need review?',
      ar: 'ما المستندات الناقصة أو التي تحتاج إلى مراجعة؟',
    },
    { en: 'Is the applicant ready to approve?', ar: 'هل المتقدم جاهز للاعتماد؟' },
  ],
  summary: [
    {
      en: 'Reword the AI summary to be more concise',
      ar: 'أعد صياغة ملخص الذكاء الاصطناعي ليكون أكثر إيجازاً',
    },
    { en: 'What does the AI summary rest on?', ar: 'على ماذا يستند ملخص الذكاء الاصطناعي؟' },
    {
      en: 'Explain the AI summary in plain terms',
      ar: 'اشرح ملخص الذكاء الاصطناعي بعبارات بسيطة',
    },
    {
      en: 'Add the missing documents to the AI summary',
      ar: 'أضف المستندات الناقصة إلى ملخص الذكاء الاصطناعي',
    },
  ],
  requirements: [
    { en: 'Which requirements are not met, and why?', ar: 'ما المتطلبات غير المستوفاة، ولماذا؟' },
    {
      en: 'Which requirements still need review?',
      ar: 'ما المتطلبات التي ما زالت تحتاج إلى مراجعة؟',
    },
    {
      en: 'Where does each result come from in the documents?',
      ar: 'من أين تأتي كل نتيجة في المستندات؟',
    },
    { en: 'How was the AI match calculated?', ar: 'كيف حُسبت نسبة المطابقة؟' },
  ],
  requirementRow: [
    { en: 'Where does this result come from?', ar: 'من أين تأتي هذه النتيجة؟' },
    { en: 'Why is this requirement marked this way?', ar: 'لماذا صُنّف هذا المتطلب بهذا الشكل؟' },
    { en: 'Which document confirms it?', ar: 'أي مستند يؤكد ذلك؟' },
    { en: 'Mark this requirement as met', ar: 'اعتبر هذا المتطلب مستوفى' },
  ],
  attachments: [
    { en: 'Which documents are missing?', ar: 'ما المستندات الناقصة؟' },
    {
      en: 'Which documents need review, and why?',
      ar: 'ما المستندات التي تحتاج إلى مراجعة، ولماذا؟',
    },
    { en: 'Are the documents consistent with each other?', ar: 'هل المستندات متسقة فيما بينها؟' },
    { en: 'Which documents have expired?', ar: 'ما المستندات المنتهية الصلاحية؟' },
  ],
  documentRow: [
    { en: 'What does this document show?', ar: 'ماذا يُظهر هذا المستند؟' },
    { en: 'Why does this document need review?', ar: 'لماذا يحتاج هذا المستند إلى مراجعة؟' },
    { en: 'Does it match the other documents?', ar: 'هل يتطابق مع المستندات الأخرى؟' },
    { en: 'Mark this document as intact', ar: 'اعتبر هذا المستند سليماً' },
  ],
  form: [
    {
      en: 'Does the form data match the documents?',
      ar: 'هل تتطابق بيانات النموذج مع المستندات؟',
    },
    { en: 'Where does the GPA come from?', ar: 'من أين يأتي المعدل التراكمي؟' },
    {
      en: 'How old was the applicant when they applied?',
      ar: 'كم كان عمر المتقدم عند التقديم؟',
    },
    { en: 'Which form values are missing?', ar: 'ما قيم النموذج الناقصة؟' },
  ],

  // The pages that answer only (page-talk.ts).
  home: [
    { en: 'What needs my attention today?', ar: 'ما الذي يحتاج إلى اهتمامي اليوم؟' },
    { en: 'Which applications are waiting for review?', ar: 'ما الطلبات التي تنتظر المراجعة؟' },
    { en: 'Which new hires are overdue?', ar: 'من هم الموظفون الجدد المتأخرون؟' },
    { en: 'Summarise the CV extraction batches', ar: 'لخّص دفعات استخراج السير الذاتية' },
  ],
  homeAgent: [
    { en: "Summarise this agent's work", ar: 'لخّص عمل هذا الوكيل' },
    { en: 'What needs my attention here?', ar: 'ما الذي يحتاج إلى اهتمامي هنا؟' },
    { en: 'What do these numbers mean?', ar: 'ماذا تعني هذه الأرقام؟' },
    { en: 'What should I do next here?', ar: 'ما الخطوة التالية هنا؟' },
  ],
  homeList: [
    { en: 'Summarise this list', ar: 'لخّص هذه القائمة' },
    { en: 'What should I do first here?', ar: 'بماذا أبدأ هنا؟' },
    { en: 'Why is each item on this list?', ar: 'لماذا يظهر كل عنصر في هذه القائمة؟' },
    { en: 'Which of these are most urgent?', ar: 'أيّها الأكثر إلحاحاً؟' },
  ],
  homeRow: [
    { en: 'Why is this item here?', ar: 'لماذا يظهر هذا العنصر هنا؟' },
    { en: 'What do I need to do for it?', ar: 'ما الذي يجب أن أفعله بشأنه؟' },
    { en: 'What is missing?', ar: 'ما الذي ينقص؟' },
    { en: 'Summarise it', ar: 'لخّصه' },
  ],
  batches: [
    { en: 'Which batches need review?', ar: 'ما الدفعات التي تحتاج إلى مراجعة؟' },
    { en: 'Which batch has the lowest confidence?', ar: 'ما الدفعة ذات أدنى نسبة ثقة؟' },
    { en: 'Summarise the batches by status', ar: 'لخّص الدفعات حسب الحالة' },
    { en: 'How many CVs were extracted in total?', ar: 'كم سيرة ذاتية استُخرجت إجمالاً؟' },
  ],
  batchRow: [
    { en: 'Summarise this batch', ar: 'لخّص هذه الدفعة' },
    { en: 'Why is its confidence at this level?', ar: 'لماذا نسبة الثقة فيها بهذا المستوى؟' },
    { en: 'How does it compare with the other batches?', ar: 'كيف تُقارن بالدفعات الأخرى؟' },
    { en: 'What is its success rate based on?', ar: 'على ماذا تستند نسبة النجاح فيها؟' },
  ],
  batch: [
    { en: 'Which CVs need review?', ar: 'ما السير الذاتية التي تحتاج إلى مراجعة؟' },
    { en: 'Which CV has the lowest confidence?', ar: 'ما السيرة الذاتية ذات أدنى نسبة ثقة؟' },
    { en: 'Summarise the candidates in this batch', ar: 'لخّص المرشحين في هذه الدفعة' },
    { en: 'Who has the most experience?', ar: 'من لديه أكبر خبرة؟' },
  ],
  cvRow: [
    { en: 'Summarise this candidate', ar: 'لخّص هذا المرشح' },
    { en: 'Why does this CV need review?', ar: 'لماذا تحتاج هذه السيرة الذاتية إلى مراجعة؟' },
    { en: 'Which fields were not extracted?', ar: 'ما الحقول التي لم تُستخرج؟' },
    { en: "What are this candidate's skills?", ar: 'ما مهارات هذا المرشح؟' },
  ],
  cv: [
    { en: 'Summarise this CV', ar: 'لخّص هذه السيرة الذاتية' },
    { en: 'Which fields need checking?', ar: 'ما الحقول التي تحتاج إلى تحقق؟' },
    { en: 'Which fields were not found in the CV?', ar: 'ما الحقول التي لم تُوجد في السيرة الذاتية؟' },
    { en: 'Is the profile ready to confirm?', ar: 'هل الملف جاهز للتأكيد؟' },
  ],
  cvSection: [
    { en: 'Summarise this section', ar: 'لخّص هذا القسم' },
    { en: 'Which fields here need checking?', ar: 'ما الحقول هنا التي تحتاج إلى تحقق؟' },
    { en: 'Which fields were not found?', ar: 'ما الحقول التي لم تُوجد؟' },
    { en: 'Explain this section in plain terms', ar: 'اشرح هذا القسم بعبارات بسيطة' },
  ],
  cvField: [
    { en: 'What does this field say?', ar: 'ماذا يقول هذا الحقل؟' },
    { en: 'Why is this field marked this way?', ar: 'لماذا صُنّف هذا الحقل بهذا الشكل؟' },
    { en: 'What should I check here?', ar: 'ما الذي يجب أن أتحقق منه هنا؟' },
    { en: 'Is this value complete?', ar: 'هل هذه القيمة مكتملة؟' },
  ],
  jobs: [
    {
      en: 'Which job posts have applicants to review?',
      ar: 'ما إعلانات الوظائف التي لديها متقدمون للمراجعة؟',
    },
    { en: 'Summarise the job posts', ar: 'لخّص إعلانات الوظائف' },
    {
      en: 'Which job post has the most candidates?',
      ar: 'ما إعلان الوظيفة الذي لديه أكبر عدد من المرشحين؟',
    },
    { en: 'Which job posts are open now?', ar: 'ما إعلانات الوظائف المفتوحة الآن؟' },
  ],
  jobRow: [
    { en: 'Summarise this job post', ar: 'لخّص إعلان الوظيفة هذا' },
    { en: 'How many candidates are in each status?', ar: 'كم عدد المرشحين في كل حالة؟' },
    { en: 'When does the application period end?', ar: 'متى تنتهي فترة التقديم؟' },
    { en: 'Is this job post still open?', ar: 'هل ما زال إعلان الوظيفة هذا مفتوحاً؟' },
  ],
  adverts: [
    {
      en: 'Which adverts have applicants waiting for screening?',
      ar: 'ما الإعلانات التي لديها متقدمون بانتظار الفرز؟',
    },
    { en: 'Summarise the adverts and their jobs', ar: 'لخّص الإعلانات ووظائفها' },
    { en: 'Which advert has the most applicants?', ar: 'ما الإعلان الذي لديه أكبر عدد من المتقدمين؟' },
    { en: 'Which adverts are open now?', ar: 'ما الإعلانات المفتوحة الآن؟' },
  ],
  advertRow: [
    { en: 'Summarise this advert', ar: 'لخّص هذا الإعلان' },
    { en: 'Which of its jobs has the most applicants?', ar: 'أي وظائفه لديها أكبر عدد من المتقدمين؟' },
    { en: 'How much work is waiting in it?', ar: 'كم من العمل ينتظر فيه؟' },
    { en: 'When does its application period end?', ar: 'متى تنتهي فترة التقديم فيه؟' },
  ],
  advert: [
    { en: 'Which jobs have applicants to screen?', ar: 'ما الوظائف التي لديها متقدمون للفرز؟' },
    { en: "Summarise this advert's jobs", ar: 'لخّص وظائف هذا الإعلان' },
    { en: 'Which job has the most applicants?', ar: 'ما الوظيفة التي لديها أكبر عدد من المتقدمين؟' },
    { en: 'Which jobs are still open?', ar: 'ما الوظائف التي ما زالت مفتوحة؟' },
  ],
  job: [
    { en: 'Which applicants match best?', ar: 'أي المتقدمين الأكثر مطابقة؟' },
    { en: 'Which applicants need review, and why?', ar: 'أي المتقدمين يحتاجون إلى مراجعة، ولماذا؟' },
    { en: 'Which applicants are waiting for Oracle sync?', ar: 'أي المتقدمين بانتظار مزامنة Oracle؟' },
    { en: "Summarise this job post's requirements", ar: 'لخّص متطلبات إعلان الوظيفة هذا' },
  ],
  jobPost: [
    { en: 'Summarise the requirements', ar: 'لخّص المتطلبات' },
    { en: 'Which documents are required?', ar: 'ما المستندات المطلوبة؟' },
    { en: 'When does the application period end?', ar: 'متى تنتهي فترة التقديم؟' },
    {
      en: 'Which requirements do most applicants not meet?',
      ar: 'ما المتطلبات التي لا يستوفيها معظم المتقدمين؟',
    },
  ],
  applicantRow: [
    { en: 'Summarise this applicant', ar: 'لخّص هذا المتقدم' },
    {
      en: 'Which requirements does the applicant not meet?',
      ar: 'ما المتطلبات التي لا يستوفيها المتقدم؟',
    },
    { en: 'Which attachments are missing?', ar: 'ما المرفقات الناقصة؟' },
    { en: 'Is the applicant ready to approve?', ar: 'هل المتقدم جاهز للاعتماد؟' },
  ],
  onboarding: [
    { en: 'Which new hires are overdue?', ar: 'من هم الموظفون الجدد المتأخرون؟' },
    { en: 'Who has not been pushed to Oracle yet?', ar: 'من لم يُرسل إلى Oracle بعد؟' },
    { en: 'Which candidates are missing documents?', ar: 'أي المرشحين تنقصهم مستندات؟' },
    { en: 'Summarise onboarding by status', ar: 'لخّص التهيئة حسب الحالة' },
  ],
  candidateRow: [
    { en: 'Summarise this candidate', ar: 'لخّص هذا المرشح' },
    { en: 'Which documents are missing?', ar: 'ما المستندات الناقصة؟' },
    { en: 'What is left before the start date?', ar: 'ما المتبقي قبل تاريخ المباشرة؟' },
    { en: 'Is the profile ready to push to Oracle?', ar: 'هل الملف جاهز للإرسال إلى Oracle؟' },
  ],
  candidate: [
    { en: 'Which documents are missing?', ar: 'ما المستندات الناقصة؟' },
    { en: 'Are there discrepancies with Oracle?', ar: 'هل توجد اختلافات مع بيانات Oracle؟' },
    { en: 'Is the profile ready to push to Oracle?', ar: 'هل الملف جاهز للإرسال إلى Oracle؟' },
    { en: 'Summarise this new hire', ar: 'لخّص هذا الموظف الجديد' },
  ],
  candidateOracle: [
    { en: 'Summarise the data from Oracle', ar: 'لخّص البيانات الواردة من Oracle' },
    { en: 'Does it match the documents?', ar: 'هل تتطابق مع المستندات؟' },
    { en: 'Which values differ from the documents?', ar: 'ما القيم التي تختلف عن المستندات؟' },
    { en: 'Which values are still missing?', ar: 'ما القيم التي ما زالت ناقصة؟' },
  ],
  candidateDocs: [
    { en: 'Which documents are still missing?', ar: 'ما المستندات التي ما زالت ناقصة؟' },
    { en: 'What did the AI read from the documents?', ar: 'ماذا قرأ الذكاء الاصطناعي من المستندات؟' },
    { en: 'Which values differ from Oracle?', ar: 'ما القيم التي تختلف عن Oracle؟' },
    { en: 'Which document should I upload next?', ar: 'ما المستند الذي يجب أن أرفعه بعد ذلك؟' },
  ],
  candidateDocRow: [
    { en: 'What did the AI read from this document?', ar: 'ماذا قرأ الذكاء الاصطناعي من هذا المستند؟' },
    { en: 'Does it match Oracle?', ar: 'هل يتطابق مع Oracle؟' },
    { en: 'Is this document complete?', ar: 'هل هذا المستند مكتمل؟' },
    { en: 'What is missing from it?', ar: 'ما الذي ينقصه؟' },
  ],
};

/**
 * The questions under the latest answer: the backend's follow-ups, then the focus's starter
 * prompts, until there are MIN_FOLLOW_UPS, leaving out what was already asked.
 */
export function followUps(
  suggestions: readonly string[],
  starters: readonly string[],
  asked: readonly string[],
): string[] {
  const seen = new Set(asked.map(key));
  const out: string[] = [];
  for (const question of [...suggestions, ...starters]) {
    const text = question.trim();
    if (!text || seen.has(key(text))) continue;
    if (out.length >= MIN_FOLLOW_UPS && !suggestions.includes(question)) break;
    seen.add(key(text));
    out.push(text);
  }
  return out;
}

function key(question: string): string {
  return question.trim().toLowerCase().replace(/[\s?؟.!]+/g, ' ').trim();
}
