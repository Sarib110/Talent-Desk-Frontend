/**
 * General Hiring (the former CV Extraction): pure helpers for the list page's drop zone and the batch page's
 * positions and candidate tables. No Angular here, so the spec runs them as they are.
 */
import type { BatchCvRecord, GeneralColumn, GeneralPosition, RequirementVerdict } from '../../services/recruitment-data.service';

/** What the drop zone takes: a workbook of candidates and CV files (PDF, Word, images, text). */
export const GENERAL_HIRING_EXTENSIONS = [
  '.xlsx', '.xlsm', '.xls',
  '.pdf', '.doc', '.docx', '.odt', '.rtf', '.txt',
  '.png', '.jpg', '.jpeg', '.jfif', '.gif', '.bmp', '.tif', '.tiff', '.webp', '.heic', '.heif', '.avif',
];
export const GENERAL_HIRING_ACCEPT = GENERAL_HIRING_EXTENSIONS.join(',');

export function extensionOf(name: string): string {
  const match = /\.[^.\\/]+$/.exec(name || '');
  return match ? match[0].toLowerCase() : '';
}

export function isWorkbookName(name: string): boolean {
  return ['.xlsx', '.xlsm', '.xls'].includes(extensionOf(name));
}

/** The files the drop zone sends, and the names of those it leaves out. */
export function acceptedFiles<T extends { name: string }>(files: T[]): { accepted: T[]; rejected: string[] } {
  const accepted: T[] = [];
  const rejected: string[] = [];
  for (const file of files) {
    if (GENERAL_HIRING_EXTENSIONS.includes(extensionOf(file.name))) accepted.push(file);
    else rejected.push(file.name);
  }
  return { accepted, rejected };
}

/** "Candidates.xlsx + 3 CVs", for the upload line. */
export function filesSummary(files: { name: string }[]): string {
  const book = files.find((f) => isWorkbookName(f.name));
  const cvs = files.length - (book ? 1 : 0);
  const parts = [book?.name, cvs ? `${cvs} CV${cvs === 1 ? '' : 's'}` : ''].filter(Boolean);
  return parts.join(' + ');
}

/** The columns a position's table shows: the workbook's own, less the ones the group already says. */
export function tableColumns(columns: GeneralColumn[] | undefined): GeneralColumn[] {
  const hidden = new Set(['designation', 'code', 'section', 'cv', 'remarks']);
  return (columns || []).filter((c) => !hidden.has(c.role));
}

/** A candidate's cell: the row's own value, else what the AI filled. */
export function cellValue(cv: BatchCvRecord, column: GeneralColumn): string {
  const own = cv.rowValues?.[column.key];
  if (own) return own;
  const filled = cv.values?.[column.key];
  if (filled) return filled;
  if (column.role === 'name') return cv.candidate || '';
  return '';
}

/** Whether a cell was filled by the AI (shown in its own colour) and whether it waits for a person. */
export function cellState(cv: BatchCvRecord, column: GeneralColumn): 'given' | 'filled' | 'warning' | 'missing' | 'empty' {
  if (cv.rowValues?.[column.key]) return 'given';
  const status = cv.fieldStatus?.[column.key];
  if (!cv.values?.[column.key]) return 'empty';
  if (status === 'warning') return 'warning';
  if (status === 'missing') return 'missing';
  return 'filled';
}

export interface PositionGroup {
  position: GeneralPosition | null;
  candidates: BatchCvRecord[];
}

/** The batch's candidates under their positions, in the positions' order; candidates under none come last. */
export function groupByPosition(positions: GeneralPosition[] | undefined, cvs: BatchCvRecord[]): PositionGroup[] {
  const groups: PositionGroup[] = (positions || []).map((position) => ({ position, candidates: [] }));
  const byId = new Map(groups.map((g) => [g.position!.id, g]));
  const loose: BatchCvRecord[] = [];
  for (const cv of cvs) {
    const group = cv.positionId ? byId.get(cv.positionId) : undefined;
    (group ? group.candidates : loose).push(cv);
  }
  if (loose.length) groups.push({ position: null, candidates: loose });
  return groups;
}

/** The candidate matches the search (name, any cell, remarks) and the chosen requirement verdict. */
export function candidateMatches(cv: BatchCvRecord, query: string, verdict: string): boolean {
  if (verdict !== 'all') {
    if (verdict === 'processing' ? cv.status !== 'Processing'
      : verdict === 'noCv' ? cv.status !== 'No CV'
      : verdict === 'failed' ? cv.status !== 'Failed'
      : (cv.requirement || '') !== verdict) {
      return false;
    }
  }
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const text = [cv.candidate, cv.cvName, cv.remarks, ...Object.values(cv.rowValues || {}), ...Object.values(cv.values || {})]
    .join(' ')
    .toLowerCase();
  return text.includes(q);
}

/** The locale key of a requirement verdict. */
export function verdictKey(verdict: RequirementVerdict | 'none' | undefined): string {
  switch (verdict) {
    case 'met': return 'generalHiring.verdict.met';
    case 'notMet': return 'generalHiring.verdict.notMet';
    case 'check': return 'generalHiring.verdict.check';
    case 'notEvaluated': return 'generalHiring.verdict.notEvaluated';
    default: return 'generalHiring.verdict.pending';
  }
}

/** The badge colours of a requirement verdict (the app's tone classes). */
export function verdictTone(verdict: RequirementVerdict | 'none' | undefined): string {
  switch (verdict) {
    case 'met': return 'tone-ok';
    case 'notMet': return 'tone-bad';
    case 'check': return 'tone-warn';
    default: return 'tone-muted';
  }
}

/** A candidate's value in a column of the batch, with its state (the row's own, filled by the AI, unsure...). */
export interface RoleValue {
  text: string;
  state: ReturnType<typeof cellState>;
}

/** The batch's columns by their role (gender, degree, totalExperience...). */
export function columnsByRole(columns: GeneralColumn[]): Map<string, GeneralColumn> {
  return new Map(columns.map((c) => [c.role, c] as const));
}

/** The candidate's value in the column of that role; null when the batch has no such column. */
export function roleValue(cv: BatchCvRecord, byRole: Map<string, GeneralColumn>, role: string): RoleValue | null {
  const column = byRole.get(role);
  return column ? { text: cellValue(cv, column), state: cellState(cv, column) } : null;
}

/** "Not Stated", as the workbook rules write it when a CV does not say. */
export function isNotStated(text: string | null | undefined): boolean {
  return (text || '').trim().toLowerCase() === 'not stated';
}

/** A value the CV states (not empty, not "Not Stated"). */
export function isStated(value: RoleValue | null): value is RoleValue {
  return !!value && !!value.text && !isNotStated(value.text);
}

/** "Male · Testland · 44 years old": what the CV states of these, in that order (ageLabel words a bare number). */
export function personLine(cv: BatchCvRecord, byRole: Map<string, GeneralColumn>, ageLabel: (years: string) => string): string {
  const parts = ['gender', 'nationality'].map((role) => roleValue(cv, byRole, role)).filter(isStated).map((v) => v.text);
  const age = roleValue(cv, byRole, 'age');
  if (isStated(age)) parts.push(/^\d+$/.test(age.text.trim()) ? ageLabel(age.text.trim()) : age.text);
  return parts.join(' · ');
}

/** "Sample City, Testland". */
export function placeLine(cv: BatchCvRecord, byRole: Map<string, GeneralColumn>): string {
  return ['currentCity', 'currentCountry'].map((role) => roleValue(cv, byRole, role)).filter(isStated).map((v) => v.text).join(', ');
}

/** "KI" for Kai Imaginary: the first and last words' first letters. */
export function initials(name: string): string {
  const words = (name || '').trim().split(/\s+/).filter(Boolean);
  return ((words[0]?.[0] || '') + (words.length > 1 ? words[words.length - 1][0] : '')).toUpperCase() || '?';
}

/** The colour of a requirement mark: ok (meets), bad (does not), warn (to check), none (not checked). */
export function markTone(verdict: RequirementVerdict | 'none' | null | undefined): 'ok' | 'bad' | 'warn' | 'none' {
  return verdict === 'met' ? 'ok' : verdict === 'notMet' ? 'bad' : verdict === 'check' ? 'warn' : 'none';
}

/** How a set of candidates did against their minimums. */
export function verdictCounts(cvs: BatchCvRecord[]): { total: number; met: number; check: number; notMet: number } {
  return {
    total: cvs.length,
    met: cvs.filter((c) => c.requirement === 'met').length,
    check: cvs.filter((c) => c.requirement === 'check').length,
    notMet: cvs.filter((c) => c.requirement === 'notMet').length,
  };
}

/** The candidates of a position ("none": those under no position the batch has). */
export function candidatesOf(positionId: string, positions: GeneralPosition[] | undefined, cvs: BatchCvRecord[]): BatchCvRecord[] {
  if (positionId !== 'none') return cvs.filter((c) => c.positionId === positionId);
  const ids = new Set((positions || []).map((p) => p.id));
  return cvs.filter((c) => !c.positionId || !ids.has(c.positionId));
}

/** The file name a download is saved under, from the server's Content-Disposition (UTF-8 name first). */
export function attachmentName(header: string | null, fallback: string): string {
  if (!header) return fallback;
  const utf = /filename\*=UTF-8''([^;]+)/i.exec(header);
  if (utf) {
    try {
      return decodeURIComponent(utf[1].trim());
    } catch {
      /* the plain name below */
    }
  }
  const plain = /filename="?([^";]+)"?/i.exec(header);
  return plain ? plain[1].trim() : fallback;
}
