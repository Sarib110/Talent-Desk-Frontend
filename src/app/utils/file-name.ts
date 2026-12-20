/** The 32 hex characters and underscore storage puts before every uploaded file's name. */
const STORAGE_PREFIX = /^[0-9a-f]{32}_/i;

/**
 * A file's name as the user knows it. A file downloaded from Falcon and uploaded again keeps the
 * prefix storage gave it ('ca57a73e…_Claim-4.pdf'), and in a narrow list the prefix is all that
 * shows (UAT 2026-10-26 and 2026-10-27). The viewers and the Sources chips show, and save, the
 * name without it.
 */
export function displayFileName(name: string | null | undefined): string {
  const full = name ?? '';
  return full.replace(STORAGE_PREFIX, '') || full;
}
