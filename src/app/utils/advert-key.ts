/** The key of a job's advert in the Local Hiring routes (/local-hiring/advert/:advertKey). */
export function advertKeyOf(job: { kocAdvertId?: number | null; source?: string | null; campaignTitle?: string | null }): string {
  if (job.kocAdvertId != null) return String(job.kocAdvertId);
  if ((job.source ?? 'local') === 'koc') return 'koc-none';
  return 'local-' + encodeURIComponent((job.campaignTitle ?? '').trim().toLowerCase() || 'untitled');
}
