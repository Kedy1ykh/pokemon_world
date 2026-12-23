import { stripTypeScriptTypes } from 'node:module';

export type CsvRow = Readonly<Record<string, string>>;

function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let index = 0;
  while (index < text.length) {
    const character = text[index]!;
    if (inQuotes) {
      if (character === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index += 2;
          continue;
        }
        inQuotes = false;
        index += 1;
        continue;
      }
      field += character;
      index += 1;
      continue;
    }
    if (character === '"') {
      inQuotes = true;
      index += 1;
      continue;
    }
    if (character === ',') {
      row.push(field);
      field = '';
      index += 1;
      continue;
    }
    if (character === '\r' || character === '\n') {
      if (character === '\r' && text[index + 1] === '\n') index += 1;
      row.push(field);
      field = '';
      rows.push(row);
      row = [];
      index += 1;
      continue;
    }
    field += character;
    index += 1;
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((candidate) => !(candidate.length === 1 && candidate[0] === ''));
}

export function parseCsv(textInput: string): CsvRow[] {
  const text = textInput.charCodeAt(0) === 0xfeff ? textInput.slice(1) : textInput;
  const rows = parseCsvRows(text);
  if (rows.length === 0) return [];
  const header = rows[0]!;
  return rows.slice(1).map((row) => {
    const record: Record<string, string> = {};
    header.forEach((column, columnIndex) => {
      record[column] = row[columnIndex] ?? '';
    });
    return record;
  });
}

/**
 * Parse a pinned Showdown data table without executing callbacks.
 * Types are stripped, the top-level export is turned into a local const, and
 * only the table value is returned.
 */
export function parseShowdownTable(source: string, exportName: string): unknown {
  const stripped = stripTypeScriptTypes(source, { mode: 'strip' });
  const declaration = new RegExp(`export\\s+const\\s+${exportName}\\b`);
  if (!declaration.test(stripped)) {
    throw new Error(`Showdown source does not declare ${exportName}.`);
  }
  const executable = stripped.replace(declaration, `const ${exportName}`);
  return new Function(`${executable}\nreturn ${exportName};`)() as unknown;
}
