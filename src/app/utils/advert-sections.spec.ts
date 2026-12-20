import { advertSections, documentState, evidenceKinds, matchDocuments, matchRequirements } from './advert-sections';
import type { AttachmentCheckRow, JobRequiredDocument, JobRequirementRule, RequirementMatchRow } from '../services/recruitment-data.service';

const rule = (id: string, label: string, category = 'other'): JobRequirementRule => ({
  id, label, category, rule: label, required: true,
});
const row = (id: string | undefined, label: string, passed = true, severity: 'ok' | 'warning' | 'critical' = 'ok'): RequirementMatchRow => ({
  id, label, value: `${label} value`, passed, severity,
});
const doc = (id: string, title: string, docType: JobRequiredDocument['docType'], required = true): JobRequiredDocument => ({
  id, title, docType, description: '', required,
});
const att = (over: Partial<AttachmentCheckRow>): AttachmentCheckRow => ({
  title: 'Document', aiNote: '', status: 'Missing', ...over,
});

describe('matchRequirements: the applicant row of each advert requirement', () => {
  it('takes the row with the same id, in the advert order', () => {
    const rules = [rule('koc-min-gpa', 'Minimum GPA 2.5'), rule('koc-max-age', 'Age must not exceed 36 years')];
    const rows = [row('koc-max-age', 'Age'), row('__identity_consistency__', 'Identity'), row('koc-min-gpa', 'GPA')];
    expect(matchRequirements(rules, rows).map((m) => m.rowIndex)).toEqual([2, 0]);
  });

  it('falls back to the label when the AI changed the id', () => {
    const rules = [rule('req-1', 'Minimum GPA 3.0'), rule('req-2', 'Kuwaiti nationality')];
    const rows = [row('r2', 'kuwaiti  nationality'), row('r1', 'Minimum GPA 3.0')];
    expect(matchRequirements(rules, rows).map((m) => m.rowIndex)).toEqual([1, 0]);
  });

  it('pairs the rows left over in order only when as many are left as requirements', () => {
    const rules = [rule('req-1', 'One'), rule('req-2', 'Two')];
    expect(matchRequirements(rules, [row('x', 'A'), row('y', 'B')]).map((m) => m.rowIndex)).toEqual([0, 1]);
    expect(matchRequirements(rules, [row('x', 'A')]).map((m) => m.rowIndex)).toEqual([-1, -1]);
  });

  it('never gives the identity check to a requirement', () => {
    const rules = [rule('req-1', 'One')];
    expect(matchRequirements(rules, [row('__identity_consistency__', 'Identity')])[0].row).toBeNull();
  });
});

describe('matchDocuments: the applicant row of each advert document', () => {
  it('takes the same id, else the same kind, else the same title', () => {
    const docs = [doc('koc-civil_id', 'Civil ID', 'civil_id'), doc('d2', 'Transcript', 'transcript'), doc('d3', 'Letter', 'other')];
    const atts = [att({ id: 'x', title: 'letter', docType: 'other' }), att({ id: 'y', docType: 'transcript' }), att({ id: 'koc-civil_id' })];
    expect(matchDocuments(docs, atts)).toEqual([2, 1, 0]);
  });
});

describe('documentState: what the applicant sent for an advert document', () => {
  const checked = new Set(['koc-transcript']);

  it('tells a missing required document from a missing optional one', () => {
    expect(documentState(null, true, checked)).toBe('missing');
    expect(documentState(att({ status: 'Missing' }), false, checked)).toBe('optional');
  });

  it('tells a file Oracle sent that the AI has not read from one it flagged', () => {
    expect(documentState(att({ id: 'koc-civil_id', fileUri: 'u', oracleFile: true, status: 'Needs review' }), true, checked)).toBe('received');
    expect(documentState(att({ id: 'koc-transcript', fileUri: 'u', oracleFile: true, status: 'Needs review' }), true, checked)).toBe('flagged');
    expect(documentState(att({ fileUri: 'u', status: 'Intact' }), true, checked)).toBe('checked');
  });

  it('shows a listed file that has not come, and a conflict first', () => {
    expect(documentState(att({ fileName: 'civil.pdf', status: 'Needs review' }), true, checked)).toBe('listed');
    expect(documentState(att({ fileUri: 'u', status: 'Intact', hasConflict: true }), true, checked)).toBe('conflict');
  });
});

describe('advertSections: the two sections, numbered over both', () => {
  it('numbers the documents after the requirements and gives each tile its tone', () => {
    const sections = advertSections(
      [rule('a', 'A'), rule('b', 'B')],
      [doc('d1', 'Civil ID', 'civil_id'), doc('d2', 'Passport', 'passport', false)],
      [row('a', 'A', true), row('b', 'B', false, 'critical')],
      [att({ id: 'd1', fileUri: 'u', status: 'Intact' })],
      new Set(),
    );
    expect(sections.requirements.map((t) => [t.number, t.tone])).toEqual([[1, 'good'], [2, 'bad']]);
    expect(sections.documents.map((t) => [t.number, t.state, t.tone])).toEqual([[3, 'checked', 'good'], [4, 'optional', 'neutral']]);
  });
});

describe('evidenceKinds: where a requirement is read', () => {
  it('reads a GPA from the transcript and an age from the civil ID', () => {
    expect(evidenceKinds({ id: 'koc-min-gpa', category: 'gpa' })[0]).toBe('transcript');
    expect(evidenceKinds({ id: 'req-4', category: 'age' })[0]).toBe('civil_id');
    expect(evidenceKinds({ id: 'req-9', category: 'other' })).toEqual([]);
  });
});
