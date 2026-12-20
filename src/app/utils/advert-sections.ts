import type {
  AttachmentCheckRow,
  JobRequiredDocument,
  JobRequirementRule,
  RequirementMatchRow,
} from '../services/recruitment-data.service';

/**
 * The applicant page shows the job's advert sections, exactly as the advert lists them: "Requirements" (one tile per
 * job requirement, with the applicant's result) and "Documents to submit" (one tile per document the advert asks
 * for, with what the applicant sent). These helpers tie the applicant's rows to the advert's items.
 */

/** One colour language for the whole page: met (green), to check (amber), not met (red), nothing yet (grey). */
export type Tone = 'good' | 'check' | 'bad' | 'neutral';

export interface RequirementTile {
  /** The item's number, counted over both sections in the advert's order. */
  number: number;
  rule: JobRequirementRule;
  /** The applicant's result for it; null when nothing was checked for it yet. */
  row: RequirementMatchRow | null;
  /** The row's place in the applicant's requirements (the chat names rows by it); -1 without one. */
  rowIndex: number;
  tone: Tone;
}

/** What the applicant sent for a document the advert asks for. */
export type DocumentState =
  | 'checked' // received, and the AI found nothing wrong
  | 'received' // received from Oracle, not checked by the AI yet
  | 'flagged' // received, and the AI asks for a check (expired, unreadable, a different document...)
  | 'conflict' // received, and its details contradict another document
  | 'listed' // Oracle lists it, the file has not come yet
  | 'missing' // a required document that did not come
  | 'optional'; // an optional document that did not come

export interface DocumentTile {
  number: number;
  doc: JobRequiredDocument;
  att: AttachmentCheckRow | null;
  /** The row's place in the applicant's attachments (uploads and the chat name rows by it); -1 without one. */
  attIndex: number;
  required: boolean;
  state: DocumentState;
  tone: Tone;
}

export interface AdvertSections {
  requirements: RequirementTile[];
  documents: DocumentTile[];
}

const normal = (text: string | null | undefined) => (text || '').trim().toLowerCase().replace(/\s+/g, ' ');

/** Rows the app adds itself (the cross-document identity check): they are no advert item. */
export function isInternalRow(row: { id?: string | null }): boolean {
  return (row.id || '').startsWith('__');
}

export function requirementTone(row: RequirementMatchRow | null): Tone {
  if (!row) return 'neutral';
  if (row.passed) return 'good';
  return row.severity === 'critical' ? 'bad' : 'check';
}

/**
 * Each job requirement with the applicant's row for it, in the advert's order: the row with the requirement's id,
 * else the row with its label (the AI is asked to keep both). When the rows left over are as many as the
 * requirements left over, they are paired in order; otherwise a requirement without a row shows as not checked.
 */
export function matchRequirements(rules: JobRequirementRule[], rows: RequirementMatchRow[]): Array<{ row: RequirementMatchRow | null; rowIndex: number }> {
  const used = new Set<number>();
  const found: number[] = rules.map(() => -1);
  const take = (i: number, test: (row: RequirementMatchRow) => boolean) => {
    const index = rows.findIndex((row, j) => !used.has(j) && !isInternalRow(row) && test(row));
    if (index >= 0) {
      used.add(index);
      found[i] = index;
    }
  };
  rules.forEach((rule, i) => rule.id && take(i, (row) => row.id === rule.id));
  rules.forEach((rule, i) => {
    if (found[i] >= 0) return;
    const labels = [normal(rule.label), normal(rule.labelAr), normal(rule.rule)].filter(Boolean);
    take(i, (row) => labels.includes(normal(row.label)) || (!!row.labelAr && labels.includes(normal(row.labelAr))));
  });
  const openRules = found.map((f, i) => (f < 0 ? i : -1)).filter((i) => i >= 0);
  const openRows = rows.map((row, j) => (!used.has(j) && !isInternalRow(row) ? j : -1)).filter((j) => j >= 0);
  if (openRules.length && openRules.length === openRows.length) {
    openRules.forEach((i, k) => (found[i] = openRows[k]));
  }
  return found.map((index) => ({ row: index >= 0 ? rows[index] : null, rowIndex: index }));
}

/** What the applicant sent for one advert document; `checkedIds` are the documents the AI has read. */
export function documentState(att: AttachmentCheckRow | null, required: boolean, checkedIds: Set<string>): DocumentState {
  if (!att) return required ? 'missing' : 'optional';
  if (att.hasConflict || att.severity === 'critical') return 'conflict';
  if (att.fileUri) {
    if (att.status === 'Intact') return 'checked';
    if (att.oracleFile && !(att.id && checkedIds.has(att.id))) return 'received';
    return 'flagged';
  }
  if (att.fileName) return 'listed';
  return required ? 'missing' : 'optional';
}

export function documentTone(state: DocumentState): Tone {
  switch (state) {
    case 'checked':
      return 'good';
    case 'received':
    case 'flagged':
    case 'listed':
      return 'check';
    case 'conflict':
    case 'missing':
      return 'bad';
    default:
      return 'neutral';
  }
}

/**
 * Each advert document with the applicant's row for it, in the advert's order: the row with the document's id, else
 * the row of the same kind (not "other"), else the row with its title.
 */
export function matchDocuments(docs: JobRequiredDocument[], atts: AttachmentCheckRow[]): number[] {
  const used = new Set<number>();
  const found: number[] = docs.map(() => -1);
  const take = (i: number, test: (att: AttachmentCheckRow) => boolean) => {
    const index = atts.findIndex((att, j) => !used.has(j) && test(att));
    if (index >= 0) {
      used.add(index);
      found[i] = index;
    }
  };
  docs.forEach((doc, i) => doc.id && take(i, (att) => att.id === doc.id));
  docs.forEach((doc, i) => found[i] < 0 && doc.docType && doc.docType !== 'other' && take(i, (att) => att.docType === doc.docType));
  docs.forEach((doc, i) => found[i] < 0 && take(i, (att) => normal(att.title) === normal(doc.title)));
  return found;
}

/** The advert's two sections for one applicant. */
export function advertSections(
  rules: JobRequirementRule[],
  docs: JobRequiredDocument[],
  rows: RequirementMatchRow[],
  atts: AttachmentCheckRow[],
  checkedIds: Set<string>,
): AdvertSections {
  const matched = matchRequirements(rules, rows);
  const requirements = rules.map((rule, i) => ({
    number: i + 1,
    rule,
    row: matched[i].row,
    rowIndex: matched[i].rowIndex,
    tone: requirementTone(matched[i].row),
  }));
  const placed = matchDocuments(docs, atts);
  const documents = docs.map((doc, i) => {
    const att = placed[i] >= 0 ? atts[placed[i]] : null;
    const required = doc.required ?? (att as { required?: boolean } | null)?.required ?? true;
    const state = documentState(att, required, checkedIds);
    return { number: rules.length + i + 1, doc, att, attIndex: placed[i], required, state, tone: documentTone(state) };
  });
  return { requirements, documents };
}

/** Where a requirement's evidence is read: the document kinds to open for it, most likely first. */
export function evidenceKinds(rule: Pick<JobRequirementRule, 'category' | 'id'>): string[] {
  const category = (rule.category || '').toLowerCase();
  const id = rule.id || '';
  if (category === 'gpa' || id === 'koc-min-gpa') return ['transcript', 'certificate'];
  if (category === 'age' || id === 'koc-max-age') return ['civil_id', 'passport', 'birth_certificate'];
  if (category === 'nationality' || id === 'koc-nationality') return ['civil_id', 'passport'];
  if (category === 'education' || id === 'koc-major' || id === 'koc-min-qualification') return ['certificate', 'transcript'];
  if (category === 'experience' || id === 'koc-experience') return ['experience_certificate', 'salary_certificate'];
  if (category === 'validity') return ['civil_id', 'passport'];
  return [];
}

/** The value read from a document that a requirement rests on (the highlights name it "GPA: 3.20", "Name: ..."). */
export function evidenceLabel(rule: Pick<JobRequirementRule, 'category' | 'id'>): RegExp | null {
  const kinds = evidenceKinds(rule);
  if (!kinds.length) return null;
  const category = (rule.category || '').toLowerCase();
  if (category === 'gpa' || rule.id === 'koc-min-gpa') return /^gpa\b/i;
  if (category === 'education' || rule.id === 'koc-major' || rule.id === 'koc-min-qualification') return /^specialization\b/i;
  if (category === 'age' || category === 'nationality' || category === 'validity' || rule.id === 'koc-max-age' || rule.id === 'koc-nationality') {
    return /^(civil id|expiry date)\b/i;
  }
  return null;
}
