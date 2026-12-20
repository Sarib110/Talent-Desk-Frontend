import type { BatchCvRecord, GeneralColumn, GeneralPosition } from '../../services/recruitment-data.service';
import {
  acceptedFiles,
  attachmentName,
  candidateMatches,
  cellState,
  cellValue,
  filesSummary,
  groupByPosition,
  tableColumns,
  verdictKey,
  verdictTone,
} from './general-hiring';

function cv(fields: Partial<BatchCvRecord>): BatchCvRecord {
  return {
    id: 'cv-1', cvName: 'cv.pdf', candidate: 'Made Up Person', status: 'Completed', confidence: 90,
    extractedFields: 10, totalFields: 12, foundCount: 1, interviewsCount: 0, title: '', experienceYears: 0,
    skills: '', cvUsed: false, ...fields,
  };
}

function position(id: string, designation: string): GeneralPosition {
  return { id, designation, code: '', section: '', minDegree: '', minExperience: '', source: 'key',
           counts: { total: 0, met: 0, notMet: 0, check: 0 } };
}

const COLUMNS: GeneralColumn[] = [
  { key: 'number', header: '#', role: 'number', letter: 'A' },
  { key: 'name', header: 'Name', role: 'name', letter: 'B' },
  { key: 'designation', header: 'Designation', role: 'designation', letter: 'C' },
  { key: 'code', header: 'Code', role: 'code', letter: 'D' },
  { key: 'gender', header: 'Gender', role: 'gender', letter: 'E' },
  { key: 'cv', header: 'CV', role: 'cv', letter: 'F' },
];

describe('General Hiring helpers', () => {
  it('takes workbooks and CV files and names the others', () => {
    const { accepted, rejected } = acceptedFiles([{ name: 'list.XLSX' }, { name: 'cv.pdf' }, { name: 'notes.zip' }]);
    expect(accepted.map((f) => f.name)).toEqual(['list.XLSX', 'cv.pdf']);
    expect(rejected).toEqual(['notes.zip']);
    expect(filesSummary([{ name: 'list.xlsx' }, { name: 'a.pdf' }, { name: 'b.docx' }])).toBe('list.xlsx + 2 CVs');
    expect(filesSummary([{ name: 'a.pdf' }])).toBe('1 CV');
  });

  it("shows the workbook's columns less those the position group already says", () => {
    expect(tableColumns(COLUMNS).map((c) => c.key)).toEqual(['number', 'name', 'gender']);
  });

  it("reads a cell from the row first, then from what the AI filled", () => {
    const person = cv({ rowValues: { name: 'Row Name' }, values: { gender: 'Female' }, fieldStatus: { gender: 'warning' } });
    expect(cellValue(person, COLUMNS[1])).toBe('Row Name');
    expect(cellValue(person, COLUMNS[4])).toBe('Female');
    expect(cellState(person, COLUMNS[1])).toBe('given');
    expect(cellState(person, COLUMNS[4])).toBe('warning');
    expect(cellState(cv({}), COLUMNS[4])).toBe('empty');
  });

  it('groups candidates under their positions, with the unplaced ones last', () => {
    const groups = groupByPosition([position('p1', 'Engineer'), position('p2', 'Technician')], [
      cv({ id: 'a', positionId: 'p2' }), cv({ id: 'b', positionId: 'p1' }), cv({ id: 'c', positionId: null }),
    ]);
    expect(groups.map((g) => [g.position?.id ?? null, g.candidates.map((c) => c.id)])).toEqual([
      ['p1', ['b']], ['p2', ['a']], [null, ['c']],
    ]);
  });

  it('filters by search text and by verdict or status', () => {
    const person = cv({ requirement: 'notMet', remarks: 'Does not meet the minimum experience', values: { agent: 'Demo Agency' } });
    expect(candidateMatches(person, 'demo agency', 'all')).toBe(true);
    expect(candidateMatches(person, '', 'notMet')).toBe(true);
    expect(candidateMatches(person, '', 'met')).toBe(false);
    expect(candidateMatches(cv({ status: 'No CV' }), '', 'noCv')).toBe(true);
    expect(candidateMatches(cv({ status: 'Processing' }), '', 'failed')).toBe(false);
  });

  it('words and colours each verdict', () => {
    expect(verdictKey('met')).toBe('generalHiring.verdict.met');
    expect(verdictKey(undefined)).toBe('generalHiring.verdict.pending');
    expect(verdictTone('notMet')).toBe('tone-bad');
    expect(verdictTone('check')).toBe('tone-warn');
  });

  it("saves a download under the server's file name", () => {
    const header = `attachment; filename="List _ filled.xlsx"; filename*=UTF-8''List%20%E2%80%93%20filled.xlsx`;
    expect(attachmentName(header, 'x.xlsx')).toBe('List – filled.xlsx');
    expect(attachmentName('attachment; filename="plain.xlsx"', 'x.xlsx')).toBe('plain.xlsx');
    expect(attachmentName(null, 'x.xlsx')).toBe('x.xlsx');
  });
});
