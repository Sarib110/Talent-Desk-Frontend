export interface AssistantPrompt {
  en: string;
  ar: string;
}

export const STARTER_PROMPTS: Record<string, AssistantPrompt[]> = {
  general: [
    { en: 'Summarize the current CV extraction batches', ar: 'لخص دفعات استخراج السير الذاتية الحالية' },
    { en: 'Which batches still need review?', ar: 'ما الدفعات التي لا تزال تحتاج مراجعة؟' },
    { en: 'Show top candidates across completed batches', ar: 'اعرض أفضل المرشحين في الدفعات المكتملة' },
    { en: 'What actions are pending right now?', ar: 'ما الإجراءات المعلقة حالياً؟' },
  ],
  'cv-extraction': [
    { en: 'Which CV extraction batches have items needing review?', ar: 'ما دفعات استخراج السير الذاتية التي تحتاج مراجعة؟' },
    { en: 'What is the average confidence across completed batches?', ar: 'ما متوسط الثقة عبر الدفعات المكتملة؟' },
    { en: 'Summarize the newest batch', ar: 'لخص أحدث دفعة' },
    { en: 'Which batches have failed CVs?', ar: 'ما الدفعات التي فيها سير ذاتية فاشلة؟' },
  ],
  'local-hiring': [
    { en: 'How many applicants are approved vs not matching?', ar: 'كم عدد المتقدمين المقبولين مقابل غير المطابقين؟' },
    { en: 'Which job posts have pending reviews?', ar: 'ما الوظائف التي لديها مراجعات معلقة؟' },
  ],
  onboarding: [
    { en: 'Which employee profiles are overdue for Oracle sync?', ar: 'ما ملفات الموظفين المتأخرة عن مزامنة Oracle؟' },
    { en: 'List all failed Oracle sync items', ar: 'اعرض جميع عناصر مزامنة Oracle الفاشلة' },
  ],
};
