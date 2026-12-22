export type CsvValue = string | number | boolean | null | undefined;
export type CsvRow = Record<string, CsvValue>;
export function csvCell(value: CsvValue): string;
export function toCsv(headers: string[], rows: CsvRow[]): string;
export function sanitizeSearchQuery(value: unknown): string;
