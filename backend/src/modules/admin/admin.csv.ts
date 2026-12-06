import { RosterRowSchema, type RosterRow } from './admin.schemas.js';

// RFC 4180 fields, including quoted commas, escaped quotes and CRLF.
export function parseCsv(input: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let closed = false;
  for (let index = 0; index < input.length; index++) {
    const char = input[index];
    if (quoted) {
      if (char === '"' && input[index + 1] === '"') {
        field += '"';
        index++;
      } else if (char === '"') {
        quoted = false;
        closed = true;
      } else field += char;
    } else if (char === '"') {
      if (field || closed) throw new Error('Unexpected quote in CSV.');
      quoted = true;
    } else if (char === ',' || char === '\n' || char === '\r') {
      row.push(field);
      field = '';
      closed = false;
      if (char !== ',') {
        if (row.some((value) => value !== '')) rows.push(row);
        row = [];
        if (char === '\r' && input[index + 1] === '\n') index++;
      }
    } else {
      if (closed) throw new Error('Unexpected characters after a quoted CSV field.');
      field += char;
    }
  }
  if (quoted) throw new Error('Unclosed CSV quote.');
  row.push(field);
  if (row.some((value) => value !== '')) rows.push(row);
  return rows;
}

export function validateRosterCsv(csv: string): {
  rows: RosterRow[];
  errors: { row: number; message: string }[];
} {
  const errors: { row: number; message: string }[] = [];
  const result: RosterRow[] = [];
  let data: string[][];
  try {
    data = parseCsv(csv.replace(/^\uFEFF/, ''));
  } catch (error) {
    return {
      rows: [],
      errors: [{ row: 1, message: error instanceof Error ? error.message : 'Invalid CSV.' }],
    };
  }
  const expected = [
    'studentNumber',
    'email',
    'fullName',
    'birthDate',
    'faculty',
    'className',
    'cohort',
  ];
  const header = data.shift()?.map((value) => value.trim());
  if (
    !header ||
    header.length !== expected.length ||
    expected.some((column) => !header.includes(column))
  )
    return { rows: [], errors: [{ row: 1, message: `Required columns: ${expected.join(',')}` }] };
  if (data.length > 5000)
    return { rows: [], errors: [{ row: 1, message: 'Import at most 5000 rows at a time.' }] };
  const numbers = new Set<string>();
  const emails = new Set<string>();
  data.forEach((values, index) => {
    const parsed = RosterRowSchema.safeParse(
      Object.fromEntries(header.map((column, field) => [column, values[field]]))
    );
    if (values.length !== header.length || !parsed.success) {
      errors.push({
        row: index + 2,
        message: parsed.success
          ? 'Column count does not match header.'
          : parsed.error.issues
              .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
              .join('; '),
      });
      return;
    }
    const row = parsed.data;
    if (numbers.has(row.studentNumber) || emails.has(row.email))
      errors.push({ row: index + 2, message: 'Duplicate student number or email in import.' });
    else {
      numbers.add(row.studentNumber);
      emails.add(row.email);
      result.push(row);
    }
  });
  if (!data.length) errors.push({ row: 2, message: 'At least one student is required.' });
  return { rows: result, errors };
}

export function csvCell(value: unknown): string {
  const raw =
    value === null || value === undefined
      ? ''
      : typeof value === 'object'
        ? JSON.stringify(value)
        : String(value);
  const safe = /^[\s]*[=+@-]|^[\t\r\n]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replaceAll('"', '""')}"`;
}
export function analyticsCsv(
  reports: readonly { key: string; title: string; rows: readonly Record<string, unknown>[] }[]
): string {
  const rows = [['report', 'record', 'field', 'value'].map(csvCell).join(',')];
  for (const report of reports)
    report.rows.forEach((row, index) => {
      for (const [key, value] of Object.entries(row))
        rows.push([report.key, index + 1, key, value].map(csvCell).join(','));
    });
  return '\uFEFF' + rows.join('\r\n') + '\r\n';
}
