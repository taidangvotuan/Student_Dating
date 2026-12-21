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
