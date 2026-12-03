import "server-only";
import ExcelJS from "exceljs";
import { Readable } from "node:stream";
import { neutralizeFormula } from "./security";

/** Exports stop here so one click can't exhaust server memory; narrow the filters to get the rest. */
export const MAX_EXPORT_ROWS = 50_000;

/** Column definition shared by report tables, exports and import templates. */
export type Column = { key: string; label: string; format?: "number" | "percent" | "currency" | "date" | "text" };
export type Table = { title: string; columns: Column[]; rows: Record<string, unknown>[] };

const NUM_FMT: Partial<Record<NonNullable<Column["format"]>, string>> = {
  number: "#,##0",
  percent: "0.0%",
  currency: "₹#,##0",
  date: "dd-mmm-yyyy",
};

/** Builds an .xlsx file: a header block with the filters, then the table. */
export async function toXlsx(table: Table, filters: string[] = []) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(table.title.slice(0, 31));
  sheet.addRow([table.title]).font = { bold: true, size: 14 };
  filters.forEach((f) => sheet.addRow([f]).font = { color: { argb: "FF666666" } });
  sheet.addRow([]);

  const header = sheet.addRow(table.columns.map((c) => c.label));
  header.font = { bold: true };
  header.eachCell((cell) => (cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEFF2F7" } }));

  for (const row of table.rows.slice(0, MAX_EXPORT_ROWS)) {
    sheet.addRow(table.columns.map((c) => cellValue(row[c.key], c.format)));
  }
  if (table.rows.length > MAX_EXPORT_ROWS) {
    sheet.addRow([`Only the first ${MAX_EXPORT_ROWS.toLocaleString("en-IN")} rows are included — narrow the filters to export the rest.`]);
  }
  table.columns.forEach((c, i) => {
    const column = sheet.getColumn(i + 1);
    column.width = Math.max(12, c.label.length + 4);
    if (c.format && NUM_FMT[c.format]) column.numFmt = NUM_FMT[c.format]!;
  });
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

export function toCsv(table: Table) {
  const escape = (v: unknown) => {
    const raw = v == null ? "" : v instanceof Date ? v.toISOString() : String(v);
    // Text Excel would run as a formula (=, +, -, @) gets a leading ' — real numbers stay numbers.
    const s = typeof v === "number" ? raw : neutralizeFormula(raw);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [table.columns.map((c) => escape(c.label)).join(",")];
  for (const row of table.rows.slice(0, MAX_EXPORT_ROWS)) lines.push(table.columns.map((c) => escape(cellValue(row[c.key], c.format))).join(","));
  return "﻿" + lines.join("\r\n"); // BOM so Excel opens UTF-8 correctly
}

function cellValue(value: unknown, format?: Column["format"]) {
  if (value == null) return "";
  if (format === "date") return new Date(value as string);
  return value as string | number;
}

/** Reads the first sheet of an .xlsx/.xls/.csv upload into objects keyed by header text. */
export async function readSpreadsheet(file: File): Promise<Record<string, string>[]> {
  const buffer = Buffer.from(await file.arrayBuffer());
  const workbook = new ExcelJS.Workbook();
  if (/\.csv$/i.test(file.name) || file.type === "text/csv") {
    await workbook.csv.read(Readable.from(buffer.toString("utf8").replace(/^﻿/, "")));
  } else {
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
  }
  const sheet = workbook.worksheets[0];
  if (!sheet) return [];

  const headers: string[] = [];
  const rows: Record<string, string>[] = [];
  sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    const values = (row.values as unknown[]).slice(1).map(cellText);
    if (rowNumber === 1) return headers.push(...values);
    if (values.every((v) => !v)) return;
    rows.push(Object.fromEntries(headers.map((h, i) => [h, values[i] ?? ""])));
  });
  return rows;
}

function cellText(value: unknown): string {
  if (value == null) return "";
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object") {
    const v = value as { text?: string; result?: unknown; hyperlink?: string; richText?: { text: string }[] };
    if (v.richText) return v.richText.map((r) => r.text).join("").trim();
    if (v.text) return String(v.text).trim();
    if (v.result != null) return String(v.result).trim();
    if (v.hyperlink) return v.hyperlink;
  }
  return String(value).trim();
}

/** Upload template: header in row 1 (so readSpreadsheet can read it back) plus example rows. */
export async function templateXlsx(sheetName: string, headers: string[], examples: string[][] = []) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(sheetName);
  const header = sheet.addRow(headers);
  header.font = { bold: true };
  header.eachCell((cell) => (cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEFF2F7" } }));
  examples.forEach((row) => sheet.addRow(row));
  headers.forEach((h, i) => (sheet.getColumn(i + 1).width = Math.max(16, h.length + 6)));
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

/** HTTP response that downloads a file. */
export function fileResponse(body: Buffer | string, fileName: string) {
  const type = fileName.endsWith(".csv") ? "text/csv; charset=utf-8" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  return new Response(typeof body === "string" ? body : new Uint8Array(body), {
    headers: { "Content-Type": type, "Content-Disposition": `attachment; filename="${fileName.replace(/[^\w.-]/g, "_")}"` },
  });
}
