import { statSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { CsvError, parse } from 'csv-parse/sync';
import { z } from 'zod';
import { KitError } from '../errors.js';
import { resolveDataFile } from './dataPath.js';
import { defineTool } from './types.js';

type Row = Record<string, string>;

const DECIMAL = /^[+-]?(\d+\.?\d*|\.\d+)$/;

const inputSchema = z.object({
  file: z.string().min(1).describe('Path of the CSV file relative to the data directory, e.g. "sample.csv".'),
  select: z
    .array(z.string())
    .min(1)
    .optional()
    .describe('Columns to return, in this order. Defaults to every column. Cannot be combined with groupBy.'),
  filters: z
    .array(
      z.object({
        column: z.string().describe('Column to test.'),
        op: z
          .enum(['equals', 'contains'])
          .describe('"equals": exact, case-sensitive match. "contains": case-insensitive substring match.'),
        value: z.string().describe('Value to compare with. Every CSV value is text, so pass numbers as strings.'),
      }),
    )
    .optional()
    .describe('Row filters. A row is kept only when it passes all of them.'),
  groupBy: z
    .object({
      column: z.string().describe('Column whose distinct values form the groups.'),
      aggregate: z
        .enum(['count', 'sum'])
        .describe('"count": rows per group. "sum": rows per group plus the total of sumColumn.'),
      sumColumn: z
        .string()
        .optional()
        .describe('Numeric column to total; required when aggregate is "sum". Empty values are skipped.'),
    })
    .optional()
    .describe('Summarize the filtered rows: one result per distinct value of the column, sorted by that value.'),
  limit: z
    .number()
    .int()
    .min(1)
    .optional()
    .describe('Maximum number of rows (or groups) to return. The server caps it at its own limit.'),
});

type Args = z.infer<typeof inputSchema>;

/** Reads and parses the file; the header row becomes the column list. */
async function readCsv(path: string, file: string, maxBytes: number): Promise<{ columns: string[]; rows: Row[] }> {
  const info = await stat(path);
  if (!info.isFile()) throw new KitError('invalid_input', `"${file}" is not a file`);
  if (info.size > maxBytes) {
    throw new KitError('invalid_input', `"${file}" is ${info.size} bytes; the limit is ${maxBytes}`);
  }

  let columns: string[] = [];
  try {
    const rows = parse<Row>(await readFile(path), {
      bom: true,
      skip_empty_lines: true,
      columns: (header) => (columns = header),
    });
    return { columns, rows };
  } catch (err) {
    if (err instanceof CsvError) {
      throw new KitError('invalid_input', `Could not parse "${file}": ${err.message}`, { cause: err });
    }
    throw err;
  }
}

function checkColumn(columns: readonly string[], column: string): void {
  if (!columns.includes(column)) {
    throw new KitError('invalid_input', `Unknown column "${column}". Available columns: ${columns.join(', ')}`);
  }
}

function applyFilters(rows: Row[], filters: NonNullable<Args['filters']>): Row[] {
  return rows.filter((row) =>
    filters.every(({ column, op, value }) => {
      const cell = row[column] ?? '';
      return op === 'equals' ? cell === value : cell.toLowerCase().includes(value.toLowerCase());
    }),
  );
}

/** Groups rows by one column; with `sumColumn`, also totals it, rounded to the input's precision. */
function summarize(rows: Row[], allRows: Row[], column: string, sumColumn: string | undefined) {
  const groups = new Map<string, { count: number; sum: number }>();
  let decimals = 0;
  for (const row of rows) {
    const key = row[column] ?? '';
    const group = groups.get(key) ?? { count: 0, sum: 0 };
    group.count += 1;
    const raw = sumColumn === undefined ? '' : (row[sumColumn] ?? '').trim();
    if (raw !== '') {
      if (!DECIMAL.test(raw)) {
        // Data row numbers are 1-based and exclude the header, as a spreadsheet user counts them.
        const at = allRows.indexOf(row) + 1;
        throw new KitError('invalid_input', `Column "${sumColumn}" has a non-numeric value in data row ${at}`);
      }
      group.sum += Number(raw);
      decimals = Math.max(decimals, raw.split('.')[1]?.length ?? 0);
    }
    groups.set(key, group);
  }

  // Binary floating point turns 0.1 + 0.2 into 0.30000000000000004; the inputs never had
  // more decimals than `decimals`, so neither does a correct total.
  return [...groups.keys()].sort().map((key) => {
    const { count, sum } = groups.get(key) ?? { count: 0, sum: 0 };
    return sumColumn === undefined ? { group: key, count } : { group: key, count, sum: Number(sum.toFixed(decimals)) };
  });
}

/** `process_csv`: select, filter and group rows of a CSV file from the data directory. */
export const processCsv = defineTool({
  name: 'process_csv',
  title: 'Process CSV',
  description:
    'Reads a CSV file from the server data directory (first row = column names) and returns its rows as JSON. ' +
    'Optionally keeps only some columns, filters rows, or groups them with a count or sum.',
  inputSchema,
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  isEnabled(config) {
    const isDir = statSync(config.csv.dataDir, { throwIfNoEntry: false })?.isDirectory() === true;
    return isDir ? true : `DATA_DIR "${config.csv.dataDir}" is not a directory`;
  },
  async handler(args, { config }) {
    const { file, select, filters = [], groupBy } = args;
    if (select !== undefined && groupBy !== undefined) {
      throw new KitError('invalid_input', 'select cannot be combined with groupBy');
    }
    if (groupBy?.aggregate === 'sum' && groupBy.sumColumn === undefined) {
      throw new KitError('invalid_input', 'groupBy.sumColumn is required when aggregate is "sum"');
    }

    const path = await resolveDataFile(config.csv.dataDir, file, '.csv');
    const { columns, rows } = await readCsv(path, file, config.csv.maxBytes);
    for (const column of [...(select ?? []), ...filters.map((f) => f.column)]) checkColumn(columns, column);
    if (groupBy !== undefined) {
      checkColumn(columns, groupBy.column);
      if (groupBy.sumColumn !== undefined) checkColumn(columns, groupBy.sumColumn);
    }

    const matched = applyFilters(rows, filters);
    const limit = Math.min(args.limit ?? config.csv.maxRows, config.csv.maxRows);

    if (groupBy !== undefined) {
      const sumColumn = groupBy.aggregate === 'sum' ? groupBy.sumColumn : undefined;
      const groups = summarize(matched, rows, groupBy.column, sumColumn);
      return {
        file,
        groupBy: groupBy.column,
        aggregate: groupBy.aggregate,
        ...(sumColumn !== undefined && { sumColumn }),
        matchedRows: matched.length,
        truncated: groups.length > limit,
        groups: groups.slice(0, limit),
      };
    }

    const selected = select ?? columns;
    return {
      file,
      columns: selected,
      matchedRows: matched.length,
      truncated: matched.length > limit,
      rows: matched.slice(0, limit).map((row) => Object.fromEntries(selected.map((column) => [column, row[column]]))),
    };
  },
});
