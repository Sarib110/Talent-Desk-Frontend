/** The key of a job's advert in the Local Hiring routes (/local-hiring/advert/:advertKey). */
export function advertKeyOf(job: { hrAdvertId?: number | null; source?: string | null; campaignTitle?: string | null }): string {
  if (job.hrAdvertId != null) return String(job.hrAdvertId);
  if ((job.source ?? 'local') === 'hr') return 'hr-none';
  return 'local-' + encodeURIComponent((job.campaignTitle ?? '').trim().toLowerCase() || 'untitled');
}
