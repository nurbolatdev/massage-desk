export type CsvCell = string | number;
export type CsvRow = readonly CsvCell[];

export const CSV_MIME = "text/csv;charset=utf-8";

const BOM = "﻿";
const SEPARATOR = ";";
const EOL = "\r\n";
const REVOKE_DELAY_MS = 1000;

const FORMULA_START = /^[=+\-@\t\r\n＝＋－＠]/;
const NEEDS_QUOTES = /[;"\r\n]/;

/**
 * One cell as text. Numbers are written as they are (pass whole numbers);
 * text that a spreadsheet could run as a formula gets a leading `'`;
 * quoting follows RFC 4180.
 */
export function csvCell(value: CsvCell): string {
  if (typeof value === "number") {
    return Number.isFinite(value) ? String(value) : "";
  }
  const safe = FORMULA_START.test(value) ? `'${value}` : value;
  return NEEDS_QUOTES.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/**
 * Rows as file text: UTF-8 BOM, `;` between cells and CRLF after every row,
 * so Excel with a Russian locale opens it as a table.
 */
export function toCsv(rows: readonly CsvRow[]): string {
  return BOM + rows.map((row) => row.map(csvCell).join(SEPARATOR) + EOL).join("");
}

/**
 * Saves the text as a file through a temporary link; the object URL is
 * released a second later.
 */
export function downloadCsv(fileName: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: CSV_MIME }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
}
